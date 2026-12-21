import { and, count, eq, gt, sql } from "drizzle-orm";
import { db, emailLogTable, usersTable } from "../db/index.ts";
import { getEmailBaseUrl } from "./config.ts";
import { logger } from "./logger.ts";

export type EmailLogStatus = "sent" | "preview" | "failed" | "skipped";

export interface SendEmailInput {
  to: string;
  type: string;
  subject: string;
  html: string;
  allowUnverified?: boolean;
}

export interface SendEmailResult {
  id: string | null;
  status: EmailLogStatus;
  errorMessage?: string | null;
}

const EMAIL_TIMEOUT_MS = 10_000;
const MAX_EMAILS_PER_RECIPIENT_PER_HOUR = 10;

function safeErrorMessage(message: string): string {
  return message.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 300);
}

async function createEmailLog(
  input: SendEmailInput,
  toEmail: string,
  status: EmailLogStatus,
  errorMessage: string | null,
): Promise<{ id: string }> {
  const [entry] = await db
    .insert(emailLogTable)
    .values({
      toEmail,
      type: input.type,
      subject: input.subject.slice(0, 255),
      bodyHtml: input.html,
      status,
      errorMessage,
    })
    .returning({ id: emailLogTable.id });
  return entry;
}

async function reserveEmailAttempt(
  input: SendEmailInput,
  toEmail: string,
): Promise<{ id: string; allowed: boolean }> {
  return db.transaction(async (tx) => {
    try {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${toEmail}))`,
      );
    } catch {
      // Single-process PGlite transactions serialize writes cleanly without advisory locks.
    }
    const cutoff = new Date(Date.now() - 60 * 60 * 1000);
    const [recent] = await tx
      .select({ attempts: count() })
      .from(emailLogTable)
      .where(
        and(
          eq(emailLogTable.toEmail, toEmail),
          gt(emailLogTable.createdAt, cutoff),
        ),
      );
    if ((recent?.attempts ?? 0) >= MAX_EMAILS_PER_RECIPIENT_PER_HOUR) {
      const [entry] = await tx
        .insert(emailLogTable)
        .values({
          toEmail,
          type: input.type,
          subject: input.subject.slice(0, 255),
          bodyHtml: input.html,
          status: "skipped",
          errorMessage: "Recipient rate limit exceeded: maximum 10 emails per hour.",
        })
        .returning({ id: emailLogTable.id });
      return { id: entry.id, allowed: false };
    }
    const [entry] = await tx
      .insert(emailLogTable)
      .values({
        toEmail,
        type: input.type,
        subject: input.subject.slice(0, 255),
        bodyHtml: input.html,
        status: "failed",
        errorMessage: "Delivery pending confirmation.",
      })
      .returning({ id: emailLogTable.id });
    return { id: entry.id, allowed: true };
  });
}

async function sendThroughProvider(
  input: SendEmailInput,
  toEmail: string,
): Promise<{ status: "sent" | "preview" | "failed"; errorMessage: string | null }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    logger.info(
      { toEmail, type: input.type, subject: input.subject },
      "Transactional email recorded as preview (RESEND_API_KEY not set)",
    );
    return {
      status: "preview",
      errorMessage: "Not delivered, email service not configured",
    };
  }

  const from = process.env.EMAIL_FROM?.trim();
  if (!from) {
    logger.error(
      { toEmail, type: input.type, subject: input.subject },
      "EMAIL_FROM is not configured",
    );
    return {
      status: "failed",
      errorMessage: "EMAIL_FROM is not configured",
    };
  }

  const payload = {
    from,
    to: toEmail,
    subject: input.subject,
    html: input.html,
  };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "User-Agent": "TechSponsorNetwork/1.0",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
  });
  if (response.ok) return { status: "sent", errorMessage: null };

  const responseText = await response.text().catch(() => "");
  let detail = responseText;
  try {
    const parsed = JSON.parse(responseText) as {
      message?: unknown;
      name?: unknown;
    };
    if (typeof parsed.message === "string") detail = parsed.message;
    else if (typeof parsed.name === "string") detail = parsed.name;
  } catch {
    // Plain text error response
  }
  return {
    status: "failed",
    errorMessage: safeErrorMessage(
      `Resend rejected the email (HTTP ${response.status})${detail ? `: ${detail}` : "."}`,
    ),
  };
}

export async function sendEmail(
  input: SendEmailInput,
): Promise<SendEmailResult> {
  const toEmail = input.to.trim().toLowerCase();
  let reservedId: string | null = null;

  try {
    if (!getEmailBaseUrl()) {
      logger.error(
        { toEmail, type: input.type, subject: input.subject },
        "APP_BASE_URL is not configured",
      );
      const entry = await createEmailLog(
        input,
        toEmail,
        "failed",
        "APP_BASE_URL is not configured",
      );
      return {
        id: entry.id,
        status: "failed",
        errorMessage: "APP_BASE_URL is not configured",
      };
    }

    const [recipient] = await db
      .select({ emailVerified: usersTable.emailVerified })
      .from(usersTable)
      .where(sql`lower(${usersTable.email}) = ${toEmail}`)
      .limit(1);

    if (!recipient || (!recipient.emailVerified && !input.allowUnverified)) {
      const entry = await createEmailLog(
        input,
        toEmail,
        "skipped",
        "Recipient account does not have a verified email address.",
      );
      return { id: entry.id, status: "skipped" };
    }

    const reservation = await reserveEmailAttempt(input, toEmail);
    reservedId = reservation.id;
    if (!reservation.allowed) {
      return { id: reservation.id, status: "skipped" };
    }

    let status: EmailLogStatus = "failed";
    let errorMessage: string | null = "Delivery could not be confirmed.";
    try {
      const delivery = await sendThroughProvider(input, toEmail);
      status = delivery.status;
      errorMessage = delivery.errorMessage;
    } catch (err) {
      errorMessage =
        err instanceof Error
          ? safeErrorMessage(err.message)
          : "Email provider request failed.";
    }

    await db
      .update(emailLogTable)
      .set({ status, errorMessage })
      .where(eq(emailLogTable.id, reservation.id));

    return { id: reservation.id, status, errorMessage };
  } catch {
    if (reservedId) {
      return { id: reservedId, status: "failed" };
    }
    try {
      const entry = await createEmailLog(
        input,
        toEmail,
        "failed",
        "Email service or email log is temporarily unavailable.",
      );
      return { id: entry.id, status: "failed" };
    } catch {
      return { id: null, status: "failed" };
    }
  }
}
