import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { Router, type IRouter, type Response } from "express";
import {
  ListAdminEmailLogResponse,
  SendAdminTestEmailResponse,
  UnsubscribeFromCampaignAlertsQueryParams,
} from "../../shared/api-zod/index.ts";
import { creatorProfilesTable, db, emailLogTable } from "../db/index.ts";
import { asyncHandler } from "../lib/async-handler.ts";
import { isValidCampaignAlertToken } from "../lib/campaign-alert-token.ts";
import { sendEmail } from "../lib/email.ts";
import {
  appUrl,
  renderTransactionalEmail,
  renderUnsubscribeResult,
} from "../lib/email-template.ts";
import { escapeLike, LIST_PAGE_SIZE, paginationFor, readListQuery } from "../lib/list-query.ts";
import { requireRole } from "./auth.ts";

const router: IRouter = Router();

function wantsJson(req: { query?: Record<string, unknown>; get(name: string): string | undefined }): boolean {
  return (
    req.query?.format === "json" ||
    Boolean(req.get("accept")?.includes("application/json"))
  );
}

function invalidUnsubscribe(res: Response, asJson = false): void {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (asJson) {
    res.status(400).json({
      ok: false,
      error: "This unsubscribe link is invalid or expired.",
    });
    return;
  }
  res.status(400).type("html").send(renderUnsubscribeResult(false));
}

router.get(
  "/admin/email-log",
  requireRole("ADMIN"),
  asyncHandler(async (req, res): Promise<void> => {
    const list = readListQuery(req, res);
    if (!list) return;

    const search = list.search ? `%${escapeLike(list.search)}%` : null;
    const where = search
      ? or(
          ilike(emailLogTable.toEmail, search),
          ilike(emailLogTable.type, search),
          ilike(emailLogTable.subject, search),
          ilike(emailLogTable.status, search),
        )
      : undefined;

    const [{ total }] = where
      ? await db.select({ total: count() }).from(emailLogTable).where(where)
      : await db.select({ total: count() }).from(emailLogTable);

    const rows = where
      ? await db
          .select()
          .from(emailLogTable)
          .where(where)
          .orderBy(desc(emailLogTable.createdAt))
          .limit(LIST_PAGE_SIZE)
          .offset(list.offset)
      : await db
          .select()
          .from(emailLogTable)
          .orderBy(desc(emailLogTable.createdAt))
          .limit(LIST_PAGE_SIZE)
          .offset(list.offset);

    const parsed = ListAdminEmailLogResponse.parse({
      emails: rows.map((row) => ({
        id: row.id,
        toEmail: row.toEmail,
        type: row.type,
        subject: row.subject,
        status: row.status,
        errorMessage: row.errorMessage,
        createdAt: row.createdAt,
      })),
      pagination: paginationFor(list.page, total),
    });

    res.json({
      ...parsed,
      emails: parsed.emails.map((email, index) => ({
        ...email,
        bodyHtml: rows[index]?.bodyHtml ?? null,
      })),
    });
  }),
);

router.post(
  "/admin/email-log/test",
  requireRole("ADMIN"),
  asyncHandler(async (_req, res): Promise<void> => {
    const admin = res.locals.authUser as { email: string; name: string };
    const result = await sendEmail({
      to: admin.email,
      type: "TEST",
      subject: "Tech Sponsor Network email test",
      html: renderTransactionalEmail({
        title: "Your email setup is connected",
        paragraphs: [
          `Hello ${admin.name},`,
          "This is a test message from Tech Sponsor Network. Transactional email templates and logging are working as expected.",
        ],
        buttonLabel: "Open dashboard",
        buttonUrl: appUrl("/admin/dashboard"),
      }),
    });

    res.json(
      SendAdminTestEmailResponse.parse({
        id: result.id,
        status: result.status,
        message:
          result.status === "sent"
            ? "The test email was sent via Resend."
            : result.status === "preview"
              ? "Not delivered, email service not configured. Saved to the email log as a preview."
              : result.errorMessage
                ? result.errorMessage
                : `The test email was ${result.status}. Check the email log for details.`,
      }),
    );
  }),
);

router.get(
  "/email/campaign-alerts/unsubscribe",
  asyncHandler(async (req, res): Promise<void> => {
    const asJson = wantsJson(req);
    const parsed = UnsubscribeFromCampaignAlertsQueryParams.safeParse(
      req.query,
    );
    if (!parsed.success) {
      invalidUnsubscribe(res, asJson);
      return;
    }

    const [profile] = await db
      .select({
        userId: creatorProfilesTable.userId,
        enabled: creatorProfilesTable.campaignAlertsEnabled,
        tokenVersion: creatorProfilesTable.campaignAlertsTokenVersion,
      })
      .from(creatorProfilesTable)
      .where(eq(creatorProfilesTable.userId, parsed.data.userId))
      .limit(1);

    if (
      !profile ||
      !isValidCampaignAlertToken(
        profile.userId,
        profile.tokenVersion,
        parsed.data.token,
      )
    ) {
      invalidUnsubscribe(res, asJson);
      return;
    }

    if (profile.enabled) {
      const [updated] = await db
        .update(creatorProfilesTable)
        .set({ campaignAlertsEnabled: false })
        .where(
          and(
            eq(creatorProfilesTable.userId, profile.userId),
            eq(
              creatorProfilesTable.campaignAlertsTokenVersion,
              profile.tokenVersion,
            ),
            eq(creatorProfilesTable.campaignAlertsEnabled, true),
          ),
        )
        .returning({ userId: creatorProfilesTable.userId });
      if (!updated) {
        invalidUnsubscribe(res, asJson);
        return;
      }
    }

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (asJson) {
      res.status(200).json({
        ok: true,
        message:
          "You have been unsubscribed from new campaign alerts. You can turn them back on anytime in your creator profile.",
      });
      return;
    }
    res.status(200).type("html").send(renderUnsubscribeResult(true));
  }),
);

export default router;
