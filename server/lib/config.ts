import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

let cachedSessionSecret: string | null = null;

export function getSessionSecret(): string {
  if (cachedSessionSecret) return cachedSessionSecret;

  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    cachedSessionSecret = envSecret;
    return cachedSessionSecret;
  }

  // Persist a deterministic dev secret locally so cookies survive server restarts
  const secretPath = path.resolve(process.cwd(), ".data", ".session-secret");
  try {
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, "utf8").trim();
      if (saved.length >= 32) {
        cachedSessionSecret = saved;
        return cachedSessionSecret;
      }
    }
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    const generated = randomBytes(32).toString("hex");
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    cachedSessionSecret = generated;
    return cachedSessionSecret;
  } catch {
    cachedSessionSecret = randomBytes(32).toString("hex");
    return cachedSessionSecret;
  }
}

export function getAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS?.trim();
  if (!raw) return new Set();
  const list = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set(list);
}

export function shouldExposeDevLinks(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.ALLOW_DEV_LINKS === "true"
  );
}

interface RequestOriginLike {
  get(name: string): string | undefined;
  secure?: boolean;
}

function normalizeHttpOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.startsWith("MY_")) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getConfiguredAppBaseUrl(): string | null {
  return normalizeHttpOrigin(process.env.APP_BASE_URL);
}

function extractRequestOrigin(req: RequestOriginLike): string | null {
  const origin = normalizeHttpOrigin(req.get("origin"));
  if (origin) return origin;
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.get("host")?.trim();
  if (host) {
    const proto =
      req.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (req.secure ? "https" : "http");
    return normalizeHttpOrigin(`${proto}://${host}`);
  }
  return null;
}

export function getEmailBaseUrl(req?: RequestOriginLike): string | null {
  const configured = getConfiguredAppBaseUrl();
  if (configured) return configured;

  if (shouldExposeDevLinks()) {
    if (req) {
      const requestOrigin = extractRequestOrigin(req);
      if (requestOrigin) return requestOrigin;
    }
    return "http://localhost:3000";
  }

  return null;
}
