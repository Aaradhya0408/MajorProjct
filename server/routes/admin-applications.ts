import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { Router, type IRouter, type Response } from "express";
import {
  ListAdminCampaignApplicationsResponse,
  UpdateAdminCampaignApplicationDecisionBody,
  UpdateAdminCampaignApplicationDecisionParams,
  UpdateAdminCampaignApplicationDecisionResponse,
} from "../../shared/api-zod/index.ts";
import {
  CAMPAIGN_APPLICATION_REJECTION_REASONS,
  CAMPAIGN_APPLICATION_STATUSES,
  campaignApplicationDecisionsTable,
  campaignApplicationsTable,
  campaignsTable,
  creatorPlatformsTable,
  creatorProfilesTable,
  db,
  usersTable,
} from "../db/index.ts";
import { asyncHandler } from "../lib/async-handler.ts";
import { notifyApplicationDecision } from "../lib/email-events.ts";
import { escapeLike, LIST_PAGE_SIZE, paginationFor, readListQuery } from "../lib/list-query.ts";
import { sanitizePlainText } from "../lib/sanitize-text.ts";
import { requireRole } from "./auth.ts";

const router: IRouter = Router();
type UserRecord = typeof usersTable.$inferSelect;

function error(res: Response, status: number, message: string): void {
  res.status(status).json({ error: message });
}

function adminFrom(res: Response): UserRecord {
  return res.locals.authUser as UserRecord;
}

router.get(
  "/admin/applications",
  requireRole("ADMIN"),
  asyncHandler(async (req, res): Promise<void> => {
    const list = readListQuery(req, res);
    if (!list) return;

    const rawStatus =
      typeof req.query.status === "string" &&
      CAMPAIGN_APPLICATION_STATUSES.includes(
        req.query.status as (typeof CAMPAIGN_APPLICATION_STATUSES)[number],
      )
        ? (req.query.status as (typeof CAMPAIGN_APPLICATION_STATUSES)[number])
        : null;

    const conditions = [];
    if (rawStatus) {
      conditions.push(eq(campaignApplicationsTable.status, rawStatus));
    }
    if (list.search) {
      const search = `%${escapeLike(list.search)}%`;
      conditions.push(
        or(
          ilike(campaignsTable.title, search),
          ilike(creatorProfilesTable.displayName, search),
          ilike(creatorProfilesTable.country, search),
          ilike(creatorProfilesTable.niche, search),
          ilike(campaignApplicationsTable.personalMessage, search),
          ilike(campaignApplicationsTable.status, search),
        )!,
      );
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const countQuery = db
      .select({ total: count() })
      .from(campaignApplicationsTable)
      .innerJoin(
        campaignsTable,
        eq(campaignApplicationsTable.campaignId, campaignsTable.id),
      )
      .innerJoin(
        creatorProfilesTable,
        eq(campaignApplicationsTable.creatorId, creatorProfilesTable.userId),
      );
    const [{ total }] = where ? await countQuery.where(where) : await countQuery;

    const selection = db
      .select({
        application: campaignApplicationsTable,
        campaignTitle: campaignsTable.title,
        creatorName: creatorProfilesTable.displayName,
        creatorCountry: creatorProfilesTable.country,
        creatorNiche: creatorProfilesTable.niche,
      })
      .from(campaignApplicationsTable)
      .innerJoin(
        campaignsTable,
        eq(campaignApplicationsTable.campaignId, campaignsTable.id),
      )
      .innerJoin(
        creatorProfilesTable,
        eq(campaignApplicationsTable.creatorId, creatorProfilesTable.userId),
      );

    const rows = where
      ? await selection
          .where(where)
          .orderBy(asc(campaignsTable.title), desc(campaignApplicationsTable.createdAt))
          .limit(LIST_PAGE_SIZE)
          .offset(list.offset)
      : await selection
          .orderBy(asc(campaignsTable.title), desc(campaignApplicationsTable.createdAt))
          .limit(LIST_PAGE_SIZE)
          .offset(list.offset);

    const applicationIds = rows.map(({ application }) => application.id);
    const creatorIds = [
      ...new Set(rows.map(({ application }) => application.creatorId)),
    ];

    const [decisionRows, platformRows] =
      applicationIds.length > 0
        ? await Promise.all([
            db
              .select({
                decision: campaignApplicationDecisionsTable,
                decidedByName: usersTable.name,
              })
              .from(campaignApplicationDecisionsTable)
              .innerJoin(
                usersTable,
                eq(campaignApplicationDecisionsTable.decidedBy, usersTable.id),
              )
              .where(
                inArray(
                  campaignApplicationDecisionsTable.applicationId,
                  applicationIds,
                ),
              )
              .orderBy(asc(campaignApplicationDecisionsTable.decidedAt)),
            db
              .select()
              .from(creatorPlatformsTable)
              .where(inArray(creatorPlatformsTable.userId, creatorIds)),
          ])
        : [[], []];

    const decisionsByApplication = new Map<
      string,
      Array<{
        id: string;
        previousStatus: (typeof CAMPAIGN_APPLICATION_STATUSES)[number];
        status: (typeof CAMPAIGN_APPLICATION_STATUSES)[number];
        rejectionReason:
          | (typeof CAMPAIGN_APPLICATION_REJECTION_REASONS)[number]
          | null;
        note: string | null;
        changeReason: string | null;
        decidedByName: string;
        decidedAt: Date;
      }>
    >();

    for (const { decision, decidedByName } of decisionRows) {
      const history = decisionsByApplication.get(decision.applicationId) ?? [];
      history.push({
        id: decision.id,
        previousStatus: decision.previousStatus,
        status: decision.status,
        rejectionReason: decision.rejectionReason,
        note: decision.decisionNote,
        changeReason: decision.changeReason,
        decidedByName,
        decidedAt: decision.decidedAt,
      });
      decisionsByApplication.set(decision.applicationId, history);
    }

    const platformsByCreator = new Map<
      string,
      Array<{
        platform: (typeof creatorPlatformsTable.$inferSelect)["platform"];
        url: string;
        followers: number;
        verified: boolean;
      }>
    >();

    for (const platform of platformRows) {
      const profilePlatforms = platformsByCreator.get(platform.userId) ?? [];
      profilePlatforms.push({
        platform: platform.platform,
        url: platform.url,
        followers: platform.followers,
        verified: platform.verified,
      });
      platformsByCreator.set(platform.userId, profilePlatforms);
    }

    res.json(
      ListAdminCampaignApplicationsResponse.parse({
        applications: rows.map(
          ({
            application,
            campaignTitle,
            creatorName,
            creatorCountry,
            creatorNiche,
          }) => {
            const history = decisionsByApplication.get(application.id) ?? [];
            const latestDecision = history.at(-1);
            return {
              id: application.id,
              campaignId: application.campaignId,
              campaignTitle,
              creatorName,
              creatorCountry,
              creatorNiche,
              platforms: platformsByCreator.get(application.creatorId) ?? [],
              personalMessage: application.personalMessage,
              paymentRuleAcknowledged: application.paymentRuleAcknowledged,
              rejectionReason: application.decisionReason,
              decisionNote: application.decisionNote,
              decidedByName: latestDecision?.decidedByName ?? null,
              decidedAt: application.decidedAt?.toISOString() ?? null,
              decisionHistory: history.map((decision) => ({
                ...decision,
                decidedAt: decision.decidedAt.toISOString(),
              })),
              status: application.status,
              appliedAt: application.createdAt.toISOString(),
            };
          },
        ),
        pagination: paginationFor(list.page, total),
      }),
    );
  }),
);

const ALLOWED_TRANSITIONS: Record<
  string,
  ReadonlyArray<(typeof CAMPAIGN_APPLICATION_STATUSES)[number]>
> = {
  UNDER_REVIEW: ["ACCEPTED", "NOT_SELECTED"],
  ACCEPTED: ["NOT_SELECTED"],
  NOT_SELECTED: ["ACCEPTED"],
  SUBMISSION_ACCEPTED: ["WINNER"],
  WINNER: ["SUBMISSION_ACCEPTED"],
};

router.get(
  "/admin/winners",
  requireRole("ADMIN"),
  asyncHandler(async (req, res): Promise<void> => {
    const list = readListQuery(req, res);
    if (!list) return;

    const winnerCriteria = or(
      eq(campaignApplicationsTable.status, "WINNER"),
      and(
        eq(campaignApplicationsTable.status, "PAID"),
        sql`EXISTS (
          SELECT 1
          FROM tech_sponsor_campaign_application_decisions d
          WHERE d.application_id = ${campaignApplicationsTable.id}
            AND d.status = 'WINNER'
        )`,
      ),
    )!;

    const conditions = [winnerCriteria];
    if (list.search) {
      const search = `%${escapeLike(list.search)}%`;
      conditions.push(
        or(
          ilike(campaignsTable.title, search),
          ilike(campaignsTable.organizerName, search),
          ilike(creatorProfilesTable.displayName, search),
          ilike(creatorProfilesTable.niche, search),
          ilike(campaignApplicationsTable.status, search),
        )!,
      );
    }

    const where = and(...conditions);

    const [{ total }] = await db
      .select({ total: count() })
      .from(campaignApplicationsTable)
      .innerJoin(
        campaignsTable,
        eq(campaignApplicationsTable.campaignId, campaignsTable.id),
      )
      .innerJoin(
        creatorProfilesTable,
        eq(campaignApplicationsTable.creatorId, creatorProfilesTable.userId),
      )
      .where(where);

    const awardedAtExpr = sql<Date>`COALESCE(
      (
        SELECT MAX(d.decided_at)
        FROM tech_sponsor_campaign_application_decisions d
        WHERE d.application_id = ${campaignApplicationsTable.id}
          AND d.status = 'WINNER'
      ),
      ${campaignApplicationsTable.decidedAt},
      ${campaignApplicationsTable.createdAt}
    )`;

    const rows = await db
      .select({
        id: campaignApplicationsTable.id,
        campaignId: campaignsTable.id,
        campaignTitle: campaignsTable.title,
        organizerName: campaignsTable.organizerName,
        creatorId: campaignApplicationsTable.creatorId,
        creatorName: creatorProfilesTable.displayName,
        creatorNiche: creatorProfilesTable.niche,
        creatorCountry: creatorProfilesTable.country,
        status: campaignApplicationsTable.status,
        awardedAt: awardedAtExpr,
        rewardAmount: campaignsTable.rewardAmount,
        currency: campaignsTable.currency,
      })
      .from(campaignApplicationsTable)
      .innerJoin(
        campaignsTable,
        eq(campaignApplicationsTable.campaignId, campaignsTable.id),
      )
      .innerJoin(
        creatorProfilesTable,
        eq(campaignApplicationsTable.creatorId, creatorProfilesTable.userId),
      )
      .where(where)
      .orderBy(desc(awardedAtExpr), desc(campaignApplicationsTable.createdAt))
      .limit(LIST_PAGE_SIZE)
      .offset(list.offset);

    res.json({
      winners: rows.map((row) => ({
        id: row.id,
        campaignId: row.campaignId,
        campaignTitle: row.campaignTitle,
        organizerName: row.organizerName,
        creatorId: row.creatorId,
        creatorName: row.creatorName,
        creatorNiche: row.creatorNiche,
        creatorCountry: row.creatorCountry,
        status: row.status === "PAID" ? "PAID" : "WINNER",
        awardedAt: new Date(row.awardedAt).toISOString(),
        rewardAmount: Number(row.rewardAmount),
        currency: row.currency,
      })),
      pagination: paginationFor(list.page, total),
    });
  }),
);

router.patch(
  "/admin/applications/:applicationId/decision",
  requireRole("ADMIN"),
  asyncHandler(async (req, res): Promise<void> => {
    const params = UpdateAdminCampaignApplicationDecisionParams.safeParse(
      req.params,
    );
    const body = UpdateAdminCampaignApplicationDecisionBody.safeParse(req.body);
    if (!params.success || !body.success) {
      error(res, 400, "Choose a valid decision, reason, and note.");
      return;
    }

    const admin = adminFrom(res);
    const status = body.data.status;
    const rejectionReason =
      status === "NOT_SELECTED" ? (body.data.rejectionReason ?? null) : null;
    const note = sanitizePlainText(body.data.note ?? "", 500);
    const changeReason = sanitizePlainText(body.data.changeReason ?? "", 500);

    if (status === "NOT_SELECTED" && !rejectionReason) {
      error(res, 400, "Choose a reason when an application is not selected.");
      return;
    }
    if (rejectionReason === "OTHER" && !note) {
      error(res, 400, "Add a short note when choosing Other.");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(campaignApplicationsTable)
        .where(eq(campaignApplicationsTable.id, params.data.applicationId))
        .limit(1);

      if (!current) {
        return {
          ok: false as const,
          error: { status: 404, message: "Application not found." },
        };
      }

      const allowedTargets = ALLOWED_TRANSITIONS[current.status];
      if (!allowedTargets || !allowedTargets.includes(status)) {
        return {
          ok: false as const,
          error: {
            status: 409,
            message:
              current.status === "SUBMISSION_ACCEPTED"
                ? "Accepted submissions can only be marked as Winner here."
                : current.status === "WINNER"
                  ? "Winner status can only be reverted to Submission accepted here."
                  : "This application cannot move to the selected status from its current stage.",
          },
        };
      }

      const requiresExplicitChangeReason =
        current.status === "ACCEPTED" || current.status === "NOT_SELECTED";
      if (requiresExplicitChangeReason && !changeReason) {
        return {
          ok: false as const,
          error: {
            status: 400,
            message: "A reason is required when changing an existing decision.",
          },
        };
      }

      const effectiveChangeReason =
        current.status === "UNDER_REVIEW"
          ? null
          : changeReason ||
            (status === "WINNER"
              ? "Selected as campaign winner."
              : "Reverted from winner to submission accepted.");

      const decidedAt = new Date();
      const [updated] = await tx
        .update(campaignApplicationsTable)
        .set({
          status,
          decisionReason: status === "NOT_SELECTED" ? rejectionReason : null,
          decisionNote: note || null,
          decidedBy: admin.id,
          decidedAt,
        })
        .where(
          and(
            eq(campaignApplicationsTable.id, current.id),
            eq(campaignApplicationsTable.status, current.status),
          ),
        )
        .returning();

      if (!updated) {
        return {
          ok: false as const,
          error: {
            status: 409,
            message: "Another administrator updated this application first.",
          },
        };
      }

      await tx.insert(campaignApplicationDecisionsTable).values({
        applicationId: current.id,
        previousStatus: current.status,
        status,
        rejectionReason: status === "NOT_SELECTED" ? rejectionReason : null,
        decisionNote: note || null,
        changeReason: effectiveChangeReason,
        decidedBy: admin.id,
        decidedAt,
      });

      return { ok: true as const, updated };
    });

    if (!result.ok) {
      error(res, result.error.status, result.error.message);
      return;
    }

    res.json(
      UpdateAdminCampaignApplicationDecisionResponse.parse({
        id: result.updated.id,
        status: result.updated.status,
        rejectionReason: result.updated.decisionReason,
        note: result.updated.decisionNote,
        decidedByName: admin.name,
        decidedAt: result.updated.decidedAt,
      }),
    );

    void notifyApplicationDecision(
      result.updated.id,
      result.updated.status,
      result.updated.decisionReason,
      result.updated.decisionNote,
    ).catch(() => {});
  }),
);

export default router;
