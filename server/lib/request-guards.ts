import { createHash } from "node:crypto";
import { and, gt, inArray, lt, sql } from "drizzle-orm";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { db, rateLimitBucketsTable } from "../db/index.ts";

export interface RateLimitOptions {
  name: string;
  maxAttempts: number;
  windowMs: number;
  identity?: (req: Request, res: Response) => string | null | undefined;
}

let requestsSinceCleanup = 0;

function requestIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || "unknown").slice(0, 100);
}

function normalizeIdentity(value: string | null | undefined): string | null {
  const normalized = value?.trim().toLowerCase();
  return normalized ? normalized.slice(0, 254) : null;
}

function bucketKeysFor(
  req: Request,
  res: Response,
  options: RateLimitOptions,
): string[] {
  const identity = normalizeIdentity(options.identity?.(req, res));
  const rawKeys = [
    `${options.name}:ip:${requestIp(req)}`,
    ...(identity ? [`${options.name}:identity:${identity}`] : []),
  ];
  return rawKeys.map((key) => createHash("sha256").update(key).digest("hex"));
}

async function cleanupExpiredBuckets(now: Date): Promise<void> {
  requestsSinceCleanup += 1;
  if (requestsSinceCleanup >= 1000) {
    requestsSinceCleanup = 0;
    try {
      await db
        .delete(rateLimitBucketsTable)
        .where(lt(rateLimitBucketsTable.expiresAt, now));
    } catch {
      // Best-effort cleanup
    }
  }
}

export async function checkRateLimit(
  req: Request,
  res: Response,
  options: RateLimitOptions,
): Promise<boolean> {
  const now = new Date();
  const bucketKeys = bucketKeysFor(req, res, options);
  let retryAfterMs = 0;

  try {
    const activeBuckets = await db
      .select({
        attempts: rateLimitBucketsTable.attempts,
        expiresAt: rateLimitBucketsTable.expiresAt,
      })
      .from(rateLimitBucketsTable)
      .where(
        and(
          inArray(rateLimitBucketsTable.bucketKey, bucketKeys),
          gt(rateLimitBucketsTable.expiresAt, now),
        ),
      );

    for (const bucket of activeBuckets) {
      if (bucket.attempts >= options.maxAttempts) {
        retryAfterMs = Math.max(
          retryAfterMs,
          bucket.expiresAt.getTime() - now.getTime(),
        );
      }
    }
    await cleanupExpiredBuckets(now);
  } catch {
    res.status(503).json({
      error: "The request could not be checked. Please try again shortly.",
    });
    return false;
  }

  if (retryAfterMs > 0) {
    res.setHeader(
      "Retry-After",
      String(Math.max(1, Math.ceil(retryAfterMs / 1000))),
    );
    res.status(429).json({
      error: "Too many attempts. Please wait and try again.",
    });
    return false;
  }

  return true;
}

export async function recordRateLimitAttempt(
  req: Request,
  res: Response,
  options: RateLimitOptions,
): Promise<void> {
  const now = new Date();
  const bucketKeys = bucketKeysFor(req, res, options);
  const nextExpiry = new Date(now.getTime() + options.windowMs);

  try {
    for (const bucketKey of bucketKeys) {
      await db
        .insert(rateLimitBucketsTable)
        .values({ bucketKey, attempts: 1, expiresAt: nextExpiry })
        .onConflictDoUpdate({
          target: rateLimitBucketsTable.bucketKey,
          set: {
            attempts: sql`CASE WHEN ${rateLimitBucketsTable.expiresAt} <= ${now} THEN 1 ELSE ${rateLimitBucketsTable.attempts} + 1 END`,
            expiresAt: sql`CASE WHEN ${rateLimitBucketsTable.expiresAt} <= ${now} THEN ${nextExpiry} ELSE ${rateLimitBucketsTable.expiresAt} END`,
          },
        });
    }
    await cleanupExpiredBuckets(now);
  } catch {
    // Do not mask primary auth response if tracking write fails.
  }
}

export function rateLimit(options: RateLimitOptions): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const now = new Date();
    const bucketKeys = bucketKeysFor(req, res, options);
    let retryAfterMs = 0;

    try {
      for (const bucketKey of bucketKeys) {
        const nextExpiry = new Date(now.getTime() + options.windowMs);
        const [bucket] = await db
          .insert(rateLimitBucketsTable)
          .values({ bucketKey, attempts: 1, expiresAt: nextExpiry })
          .onConflictDoUpdate({
            target: rateLimitBucketsTable.bucketKey,
            set: {
              attempts: sql`CASE WHEN ${rateLimitBucketsTable.expiresAt} <= ${now} THEN 1 ELSE ${rateLimitBucketsTable.attempts} + 1 END`,
              expiresAt: sql`CASE WHEN ${rateLimitBucketsTable.expiresAt} <= ${now} THEN ${nextExpiry} ELSE ${rateLimitBucketsTable.expiresAt} END`,
            },
          })
          .returning({
            attempts: rateLimitBucketsTable.attempts,
            expiresAt: rateLimitBucketsTable.expiresAt,
          });
        if (bucket.attempts > options.maxAttempts) {
          retryAfterMs = Math.max(
            retryAfterMs,
            bucket.expiresAt.getTime() - now.getTime(),
          );
        }
      }
      await cleanupExpiredBuckets(now);
    } catch {
      res.status(503).json({
        error: "The request could not be checked. Please try again shortly.",
      });
      return;
    }

    if (retryAfterMs > 0) {
      res.setHeader(
        "Retry-After",
        String(Math.max(1, Math.ceil(retryAfterMs / 1000))),
      );
      res.status(429).json({
        error: "Too many attempts. Please wait and try again.",
      });
      return;
    }

    next();
  };
}

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export function csrfProtection(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.path.startsWith("/api")) {
    next();
    return;
  }
  if (safeMethods.has(req.method.toUpperCase())) {
    next();
    return;
  }
  const origin = req.get("origin");
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
      const rawHost = req.get("host")?.trim();
      const allowedHosts = [forwardedHost, rawHost]
        .filter((h): h is string => Boolean(h))
        .map((h) => h.toLowerCase());
      const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
      const allowedProtocols = new Set(
        [
          `${req.protocol}:`,
          forwardedProto ? `${forwardedProto}:` : undefined,
        ].filter((p): p is string => Boolean(p)),
      );
      if (
        allowedHosts.length === 0 ||
        !allowedHosts.includes(parsedOrigin.host.toLowerCase()) ||
        !allowedProtocols.has(parsedOrigin.protocol)
      ) {
        res.status(403).json({ error: "This request could not be verified." });
        return;
      }
    } catch {
      res.status(403).json({ error: "This request could not be verified." });
      return;
    }
  } else {
    const fetchSite = req.get("sec-fetch-site")?.toLowerCase();
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
      res.status(403).json({ error: "This request could not be verified." });
      return;
    }
  }
  next();
}
