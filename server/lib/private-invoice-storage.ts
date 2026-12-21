import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq, lt } from "drizzle-orm";
import type { Response } from "express";
import { db, storedFilesTable } from "../db/index.ts";
import { getSessionSecret } from "./config.ts";

export const MAX_PRIVATE_FILE_SIZE = 5 * 1024 * 1024;
const STAGING_TTL_MS = 60 * 60 * 1000;
const VALID_OBJECT_KEY_PATTERN = /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/;

let stagingWritesSinceCleanup = 0;

function sanitizeContentType(value: string | undefined): string {
  const mime = value?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime)) {
    return mime.slice(0, 120);
  }
  return "application/octet-stream";
}

function validateObjectKey(key: string): string {
  const normalized = key.replace(/^\/+/, "");
  if (
    !normalized ||
    normalized.includes("..") ||
    normalized.includes("\\") ||
    !VALID_OBJECT_KEY_PATTERN.test(normalized)
  ) {
    throw new Error("Invalid private object path.");
  }
  return normalized;
}

function objectPathForKey(key: string): string {
  return `/objects/${validateObjectKey(key)}`;
}

function validateObjectPath(objectPath: string): string {
  if (!objectPath.startsWith("/objects/")) {
    throw new Error("Invalid private object path.");
  }
  const key = validateObjectKey(objectPath.slice("/objects/".length));
  return `/objects/${key}`;
}

async function cleanupExpiredStagingObjects(): Promise<void> {
  stagingWritesSinceCleanup += 1;
  if (stagingWritesSinceCleanup < 50) return;
  stagingWritesSinceCleanup = 0;
  try {
    const cutoff = new Date(Date.now() - STAGING_TTL_MS);
    await db
      .delete(storedFilesTable)
      .where(
        and(
          eq(storedFilesTable.isStaging, true),
          lt(storedFilesTable.createdAt, cutoff),
        ),
      );
  } catch {
    // Best-effort cleanup of expired staging uploads.
  }
}

export function signStagingUploadToken(
  key: string,
  expiresAtMs = Date.now() + 15 * 60 * 1000,
): string {
  const safeKey = validateObjectKey(key);
  const payload = Buffer.from(
    JSON.stringify({ key: safeKey, expiresAtMs }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyStagingUploadToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expectedSig = createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  const expectedBuf = Buffer.from(expectedSig);
  const actualBuf = Buffer.from(sig);
  if (
    expectedBuf.length !== actualBuf.length ||
    !timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { key?: unknown; expiresAtMs?: unknown };
    if (
      typeof parsed.key !== "string" ||
      typeof parsed.expiresAtMs !== "number" ||
      parsed.expiresAtMs <= Date.now()
    ) {
      return null;
    }
    return validateObjectKey(parsed.key);
  } catch {
    return null;
  }
}

export async function writeStagingObjectByKey(
  key: string,
  bytes: Buffer,
  contentType?: string,
): Promise<void> {
  if (bytes.length < 1 || bytes.length > MAX_PRIVATE_FILE_SIZE) {
    throw new Error("The uploaded file must be between 1 byte and 5 MB.");
  }
  const objectPath = objectPathForKey(key);
  const mime = sanitizeContentType(contentType);
  await db
    .insert(storedFilesTable)
    .values({
      objectPath,
      contentType: mime,
      sizeBytes: bytes.length,
      data: bytes,
      isStaging: true,
    })
    .onConflictDoUpdate({
      target: storedFilesTable.objectPath,
      set: {
        contentType: mime,
        sizeBytes: bytes.length,
        data: bytes,
        isStaging: true,
        createdAt: new Date(),
      },
    });
  await cleanupExpiredStagingObjects();
}

export async function createStagingUpload(
  creatorId: string,
  applicationId: string,
  fileKind: "INVOICE" | "WORK_PHOTO",
): Promise<{ uploadURL: string; objectPath: string }> {
  const pathKind = fileKind === "WORK_PHOTO" ? "work-photo" : "invoice";
  const key = `invoice-staging/${creatorId}/${applicationId}/${pathKind}/${randomUUID()}`;
  const token = signStagingUploadToken(key);
  return {
    uploadURL: `/api/storage/upload/${encodeURIComponent(token)}`,
    objectPath: objectPathForKey(key),
  };
}

export async function createSubmissionCoverStagingUpload(
  creatorId: string,
  applicationId: string,
): Promise<{ uploadURL: string; objectPath: string }> {
  const key = `submission-staging/${creatorId}/${applicationId}/${randomUUID()}`;
  const token = signStagingUploadToken(key);
  return {
    uploadURL: `/api/storage/upload/${encodeURIComponent(token)}`,
    objectPath: objectPathForKey(key),
  };
}

export function isSubmissionCoverStagingPath(
  objectPath: string,
  creatorId: string,
  applicationId: string,
): boolean {
  return (
    new RegExp(
      `^/objects/submission-staging/${creatorId}/${applicationId}/[a-f0-9-]{36}$`,
    ).test(objectPath) && !objectPath.includes("..")
  );
}

export function isCreatorStagingPath(
  objectPath: string,
  creatorId: string,
  applicationId: string,
  fileKind: "invoice" | "work-photo",
): boolean {
  return (
    new RegExp(
      `^/objects/invoice-staging/${creatorId}/${applicationId}/${fileKind}/[a-f0-9-]{36}$`,
    ).test(objectPath) && !objectPath.includes("..")
  );
}

export async function readPrivateObject(
  objectPath: string,
): Promise<{ bytes: Buffer; size: number; contentType: string }> {
  const safePath = validateObjectPath(objectPath);
  const [row] = await db
    .select({
      data: storedFilesTable.data,
      sizeBytes: storedFilesTable.sizeBytes,
      contentType: storedFilesTable.contentType,
    })
    .from(storedFilesTable)
    .where(eq(storedFilesTable.objectPath, safePath))
    .limit(1);

  if (!row) {
    throw new Error("The private upload is missing or could not be read.");
  }
  const bytes = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
  if (bytes.length < 1 || bytes.length > MAX_PRIVATE_FILE_SIZE) {
    throw new Error("The uploaded file must be no larger than 5 MB.");
  }
  return { bytes, size: bytes.length, contentType: row.contentType };
}

export async function storeVerifiedPrivateObject(
  destinationKey: string,
  bytes: Buffer,
  contentType: string,
): Promise<string> {
  if (bytes.length < 1 || bytes.length > MAX_PRIVATE_FILE_SIZE) {
    throw new Error("The uploaded file must be between 1 byte and 5 MB.");
  }
  const objectPath = objectPathForKey(destinationKey);
  const mime = sanitizeContentType(contentType);
  await db
    .insert(storedFilesTable)
    .values({
      objectPath,
      contentType: mime,
      sizeBytes: bytes.length,
      data: bytes,
      isStaging: false,
    })
    .onConflictDoUpdate({
      target: storedFilesTable.objectPath,
      set: {
        contentType: mime,
        sizeBytes: bytes.length,
        data: bytes,
        isStaging: false,
        createdAt: new Date(),
      },
    });
  return objectPath;
}

export async function deletePrivateObject(objectPath: string): Promise<void> {
  try {
    const safePath = validateObjectPath(objectPath);
    await db
      .delete(storedFilesTable)
      .where(eq(storedFilesTable.objectPath, safePath));
  } catch {
    // Ignore invalid or missing object entries during cleanup.
  }
}

export async function streamPrivateObject(
  objectPath: string,
  response: Response,
  contentType: string,
  filename: string,
): Promise<void> {
  const { bytes } = await readPrivateObject(objectPath);
  response.setHeader("Content-Type", contentType);
  response.setHeader(
    "Content-Disposition",
    `inline; filename="${filename.replace(/["\\\r\n]/g, "_")}"`,
  );
  response.setHeader("Cache-Control", "private, no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.end(bytes);
}

export async function removeStagingObject(objectPath: string): Promise<void> {
  await deletePrivateObject(objectPath);
}
