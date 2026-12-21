import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt } from "drizzle-orm";
import {
  Router,
  type IRouter,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import {
  GetAdminDashboardResponse,
  GetCreatorDashboardResponse,
  GetCurrentUserResponse,
  LogInBody,
  LogInResponse,
  LogOutResponse,
  RequestPasswordResetBody,
  RequestPasswordResetResponse,
  ResendVerificationLinkBody,
  ResetPasswordBody,
  ResetPasswordResponse,
  SignUpBody,
  SignUpResponse,
  VerifyEmailBody,
  VerifyEmailResponse,
} from "../../shared/api-zod/index.ts";
import {
  db,
  passwordResetTokensTable,
  sessionsTable,
  usersTable,
  verificationTokensTable,
} from "../db/index.ts";
import { asyncHandler } from "../lib/async-handler.ts";
import {
  getAdminEmails,
  getEmailBaseUrl,
  getSessionSecret,
  shouldExposeDevLinks,
} from "../lib/config.ts";
import { sendEmail } from "../lib/email.ts";
import { renderTransactionalEmail } from "../lib/email-template.ts";
import { checkRateLimit, rateLimit, recordRateLimitAttempt } from "../lib/request-guards.ts";
import { sanitizePlainText } from "../lib/sanitize-text.ts";

const router: IRouter = Router();
const SESSION_COOKIE = "tsn_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const scryptAsync = promisify(scrypt);
const LOGIN_RATE_LIMIT = {
  name: "login",
  maxAttempts: 15,
  windowMs: 15 * 60 * 1000,
  identity: (req: Request) =>
    typeof req.body?.email === "string" ? req.body.email : null,
};

type UserRecord = typeof usersTable.$inferSelect;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<boolean> {
  const [algorithm, salt, savedHash] = encodedHash.split("$");
  if (algorithm !== "scrypt" || !salt || !savedHash) return false;
  const expected = Buffer.from(savedHash, "hex");
  if (expected.length !== 64) return false;
  const actual = (await scryptAsync(password, salt, expected.length)) as Buffer;
  return timingSafeEqual(expected, actual);
}

function userResponse(user: UserRecord) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt.toISOString(),
  };
}

function signBearerSessionToken(sessionToken: string): string {
  const sig = createHmac("sha256", getSessionSecret())
    .update(`bearer:${sessionToken}`)
    .digest("base64url");
  return `${sessionToken}.${sig}`;
}

function verifyBearerSessionToken(token: string): string | null {
  const dotIdx = token.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const sessionToken = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!sessionToken || !sig) return null;
  const expected = createHmac("sha256", getSessionSecret())
    .update(`bearer:${sessionToken}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length) return null;
  return timingSafeEqual(sigBuf, expectedBuf) ? sessionToken : null;
}

function buildEmailLink(req: Request, path: string, paramName: string, token: string): string | null {
  const baseUrl = getEmailBaseUrl(req);
  if (!baseUrl) return null;
  const link = new URL(path, baseUrl);
  link.searchParams.set(paramName, token);
  return link.toString();
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return req.secure || forwardedProto === "https";
}

function cookieOptions(req: Request) {
  const https = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: https,
    sameSite: (https ? "none" : "lax") as "none" | "lax",
    ...(https ? { partitioned: true } : {}),
    signed: true,
    path: "/api",
    maxAge: SESSION_TTL_MS,
  };
}

function extractSessionToken(req: Request): string | null {
  const signedCookie = req.signedCookies?.[SESSION_COOKIE];
  if (typeof signedCookie === "string" && signedCookie.length > 0) {
    return signedCookie;
  }
  const authHeader = req.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const rawBearer = authHeader.slice(7).trim();
    return verifyBearerSessionToken(rawBearer);
  }
  return null;
}

async function getSessionUser(req: Request): Promise<UserRecord | null> {
  const sessionToken = extractSessionToken(req);
  if (!sessionToken) return null;
  const [session] = await db
    .select({ user: usersTable })
    .from(sessionsTable)
    .innerJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
    .where(
      and(
        eq(sessionsTable.tokenHash, hashToken(sessionToken)),
        gt(sessionsTable.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!session?.user) return null;

  const expectedRole = getAdminEmails().has(
    session.user.email.trim().toLowerCase(),
  )
    ? "ADMIN"
    : "CREATOR";
  if (session.user.role !== expectedRole) {
    const [updatedRole] = await db
      .update(usersTable)
      .set({ role: expectedRole })
      .where(eq(usersTable.id, session.user.id))
      .returning();
    if (updatedRole) return updatedRole;
  }
  return session.user;
}

export function requireRole(role: "CREATOR" | "ADMIN") {
  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const user = await getSessionUser(req);
      if (!user) {
        res.status(401).json({ error: "Please log in to continue." });
        return;
      }
      if (user.role !== role) {
        res.status(403).json({ error: `${role} access is required.` });
        return;
      }
      res.locals.authUser = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

router.post(
  "/auth/signup",
  rateLimit({
    name: "signup",
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    identity: (req) => (typeof req.body?.email === "string" ? req.body.email : null),
  }),
  asyncHandler(async (req, res): Promise<void> => {
    const parsed = SignUpBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Enter a name, valid email, and password of at least 10 characters.",
      });
      return;
    }
    const name = sanitizePlainText(parsed.data.name, 120);
    const email = parsed.data.email.trim().toLowerCase();
    if (!name) {
      res.status(400).json({ error: "Name is required." });
      return;
    }
    const passwordHash = await hashPassword(parsed.data.password);
    const verificationToken = randomBytes(32).toString("base64url");
    const role = getAdminEmails().has(email) ? "ADMIN" : "CREATOR";
    const verificationExpiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

    const createdUser = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(usersTable)
        .values({ name, email, passwordHash, role })
        .onConflictDoNothing({ target: usersTable.email })
        .returning();
      if (!user) return null;
      await tx.insert(verificationTokensTable).values({
        tokenHash: hashToken(verificationToken),
        userId: user.id,
        expiresAt: verificationExpiresAt,
      });
      return user;
    });

    if (!createdUser) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }

    const verificationUrl = buildEmailLink(req, "/verify-email", "token", verificationToken);

    await sendEmail({
      to: email,
      type: "EMAIL_VERIFICATION",
      subject: "Verify your email",
      allowUnverified: true,
      html: renderTransactionalEmail({
        title: "Verify your email",
        paragraphs: [
          `Hello ${name},`,
          "Confirm your email address to activate your Tech Sponsor Network account.",
        ],
        buttonLabel: "Verify email",
        buttonUrl: verificationUrl ?? "/verify-email",
        expiryNotice: "This link expires in 24 hours.",
        ignoreNotice: "If you didn't request this, ignore this email.",
      }),
    }).catch(() => ({ id: null, status: "failed" as const }));

    const exposeDevLinks = shouldExposeDevLinks();
    res.status(201).json(
      SignUpResponse.parse({
        message:
          "Account created. We've sent a verification link to your email. Please check your inbox and your spam folder.",
        ...(exposeDevLinks && verificationUrl ? { verificationUrl } : {}),
      }),
    );
  }),
);

router.post(
  "/auth/login",
  asyncHandler(async (req, res): Promise<void> => {
    const allowed = await checkRateLimit(req, res, LOGIN_RATE_LIMIT);
    if (!allowed) return;

    const parsed = LogInBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email and password." });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, email))
      .limit(1);

    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      await recordRateLimitAttempt(req, res, LOGIN_RATE_LIMIT);
      res.status(401).json({ error: "Email or password is incorrect." });
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: "Verify your email before signing in." });
      return;
    }

    let authenticatedUser = user;
    const expectedRole = getAdminEmails().has(user.email.trim().toLowerCase())
      ? "ADMIN"
      : "CREATOR";
    if (user.role !== expectedRole) {
      const [updatedRole] = await db
        .update(usersTable)
        .set({ role: expectedRole })
        .where(eq(usersTable.id, user.id))
        .returning();
      if (updatedRole) authenticatedUser = updatedRole;
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await db.insert(sessionsTable).values({
      tokenHash: hashToken(sessionToken),
      userId: authenticatedUser.id,
      expiresAt,
    });

    res.cookie(SESSION_COOKIE, sessionToken, cookieOptions(req));
    res.setHeader("X-Session-Token", signBearerSessionToken(sessionToken));
    res.json(LogInResponse.parse(userResponse(authenticatedUser)));
  }),
);

router.post(
  "/auth/resend-verification",
  rateLimit({
    name: "resend-verification",
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    identity: (req) => (typeof req.body?.email === "string" ? req.body.email : null),
  }),
  asyncHandler(async (req, res): Promise<void> => {
    const parsed = ResendVerificationLinkBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const genericMessage =
      "If an account exists for that email and needs verification, we've sent a verification link. Please check your inbox and your spam folder.";
    let verificationUrl: string | null = null;

    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, email))
      .limit(1);

    if (user && !user.emailVerified) {
      const verificationToken = randomBytes(32).toString("base64url");
      const verificationExpiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);
      await db.transaction(async (tx) => {
        await tx
          .delete(verificationTokensTable)
          .where(eq(verificationTokensTable.userId, user.id));
        await tx.insert(verificationTokensTable).values({
          tokenHash: hashToken(verificationToken),
          userId: user.id,
          expiresAt: verificationExpiresAt,
        });
      });

      verificationUrl = buildEmailLink(req, "/verify-email", "token", verificationToken);

      await sendEmail({
        to: email,
        type: "EMAIL_VERIFICATION",
        subject: "Verify your email",
        allowUnverified: true,
        html: renderTransactionalEmail({
          title: "Verify your email",
          paragraphs: [
            `Hello ${user.name},`,
            "Confirm your email address to activate your Tech Sponsor Network account.",
          ],
          buttonLabel: "Verify email",
          buttonUrl: verificationUrl ?? "/verify-email",
          expiryNotice: "This link expires in 24 hours.",
          ignoreNotice: "If you didn't request this, ignore this email.",
        }),
      }).catch(() => ({ id: null, status: "failed" as const }));
    }

    const exposeDevLinks = shouldExposeDevLinks();
    res.json(
      SignUpResponse.parse({
        message: genericMessage,
        ...(exposeDevLinks && verificationUrl ? { verificationUrl } : {}),
      }),
    );
  }),
);

router.post(
  "/auth/password-reset/request",
  rateLimit({
    name: "password-reset-request",
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    identity: (req) => (typeof req.body?.email === "string" ? req.body.email : null),
  }),
  asyncHandler(async (req, res): Promise<void> => {
    const parsed = RequestPasswordResetBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const genericMessage =
      "If an account exists for that email, we've sent a password reset link. Please check your inbox and your spam folder.";
    let resetUrl: string | null = null;

    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, email))
      .limit(1);

    if (user && user.emailVerified) {
      const resetToken = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
      await db.transaction(async (tx) => {
        await tx
          .delete(passwordResetTokensTable)
          .where(eq(passwordResetTokensTable.userId, user.id));
        await tx.insert(passwordResetTokensTable).values({
          tokenHash: hashToken(resetToken),
          userId: user.id,
          expiresAt,
        });
      });
      resetUrl = buildEmailLink(req, "/reset-password", "token", resetToken);

      await sendEmail({
        to: email,
        type: "PASSWORD_RESET",
        subject: "Reset your Tech Sponsor Network password",
        allowUnverified: true,
        html: renderTransactionalEmail({
          title: "Reset your password",
          paragraphs: [
            `Hello ${user.name},`,
            "We received a request to reset the password for your Tech Sponsor Network account.",
          ],
          buttonLabel: "Reset password",
          buttonUrl: resetUrl ?? "/reset-password",
          expiryNotice: "This link expires in 30 minutes.",
          ignoreNotice: "If you didn't request this, ignore this email.",
        }),
      }).catch(() => ({ id: null, status: "failed" as const }));
    }

    const exposeDevLinks = shouldExposeDevLinks();
    res.json(
      RequestPasswordResetResponse.parse({
        message: genericMessage,
        ...(exposeDevLinks && resetUrl ? { resetUrl } : {}),
      }),
    );
  }),
);

router.post(
  "/auth/password-reset/confirm",
  rateLimit({
    name: "password-reset-confirm",
    maxAttempts: 8,
    windowMs: 15 * 60 * 1000,
  }),
  asyncHandler(async (req, res): Promise<void> => {
    const parsed = ResetPasswordBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Enter a valid reset link and a password of at least 10 characters.",
      });
      return;
    }
    const tokenHash = hashToken(parsed.data.token);
    const newPasswordHash = await hashPassword(parsed.data.newPassword);

    const reset = await db.transaction(async (tx) => {
      const [resetToken] = await tx
        .delete(passwordResetTokensTable)
        .where(eq(passwordResetTokensTable.tokenHash, tokenHash))
        .returning({
          userId: passwordResetTokensTable.userId,
          expiresAt: passwordResetTokensTable.expiresAt,
        });
      if (!resetToken || resetToken.expiresAt <= new Date()) return false;
      const [updatedUser] = await tx
        .update(usersTable)
        .set({ passwordHash: newPasswordHash })
        .where(eq(usersTable.id, resetToken.userId))
        .returning({ id: usersTable.id });
      if (!updatedUser) return false;
      await tx
        .delete(passwordResetTokensTable)
        .where(eq(passwordResetTokensTable.userId, updatedUser.id));
      await tx
        .delete(sessionsTable)
        .where(eq(sessionsTable.userId, updatedUser.id));
      return true;
    });

    if (!reset) {
      res.status(400).json({ error: "This password reset link is invalid or expired." });
      return;
    }

    res.json(
      ResetPasswordResponse.parse({
        message: "Your password has been updated. Sign in with your new password.",
      }),
    );
  }),
);

router.post(
  "/auth/logout",
  asyncHandler(async (req, res): Promise<void> => {
    const sessionToken = extractSessionToken(req);
    if (sessionToken) {
      await db
        .delete(sessionsTable)
        .where(eq(sessionsTable.tokenHash, hashToken(sessionToken)));
    }
    const { maxAge: _maxAge, ...clearOpts } = cookieOptions(req);
    res.clearCookie(SESSION_COOKIE, clearOpts);
    res.json(LogOutResponse.parse({ message: "You are logged out." }));
  }),
);

router.post(
  "/auth/verify",
  rateLimit({
    name: "verify-email",
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000,
  }),
  asyncHandler(async (req, res): Promise<void> => {
    const parsed = VerifyEmailBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "This verification link is invalid or expired." });
      return;
    }
    const tokenHash = hashToken(parsed.data.token);
    const verified = await db.transaction(async (tx) => {
      const [verification] = await tx
        .delete(verificationTokensTable)
        .where(
          and(
            eq(verificationTokensTable.tokenHash, tokenHash),
            gt(verificationTokensTable.expiresAt, new Date()),
          ),
        )
        .returning({ userId: verificationTokensTable.userId });
      if (!verification) return false;
      const [updated] = await tx
        .update(usersTable)
        .set({ emailVerified: true })
        .where(
          and(
            eq(usersTable.id, verification.userId),
            eq(usersTable.emailVerified, false),
          ),
        )
        .returning({ id: usersTable.id });
      return Boolean(updated);
    });

    if (!verified) {
      res.status(400).json({ error: "This verification link is invalid or expired." });
      return;
    }
    res.json(
      VerifyEmailResponse.parse({
        message: "Your email is verified. You can now sign in.",
      }),
    );
  }),
);

router.get(
  "/auth/me",
  asyncHandler(async (req, res): Promise<void> => {
    const user = await getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: "Please log in to continue." });
      return;
    }
    res.json(GetCurrentUserResponse.parse(userResponse(user)));
  }),
);

router.get(
  "/auth/creator/dashboard",
  requireRole("CREATOR"),
  (_req, res): void => {
    res.json(
      GetCreatorDashboardResponse.parse(
        userResponse(res.locals.authUser as UserRecord),
      ),
    );
  },
);

router.get(
  "/auth/admin/dashboard",
  requireRole("ADMIN"),
  (_req, res): void => {
    res.json(
      GetAdminDashboardResponse.parse(
        userResponse(res.locals.authUser as UserRecord),
      ),
    );
  },
);

export default router;
