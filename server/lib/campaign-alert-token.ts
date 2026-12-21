import { createHmac, timingSafeEqual } from "node:crypto";
import { getSessionSecret } from "./config.ts";

function makeToken(userId: string, version: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(`${userId}:${version}`)
    .digest("base64url");
}

export function campaignAlertUnsubscribeToken(
  userId: string,
  version: string,
): string {
  return makeToken(userId, version);
}

export function isValidCampaignAlertToken(
  userId: string,
  version: string,
  candidate: string,
): boolean {
  if (!/^[A-Za-z0-9_-]{40,48}$/.test(candidate)) return false;
  const expected = Buffer.from(makeToken(userId, version));
  const actual = Buffer.from(candidate);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
