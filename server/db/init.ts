import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import {
  campaignApplicationsTable,
  campaignSubmissionsTable,
  campaignsTable,
  creatorProfilesTable,
  db,
  emailLogTable,
  invoicesTable,
  rawExecutor,
  storedFilesTable,
  usersTable,
} from "./index.ts";
import { logger } from "../lib/logger.ts";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tech_sponsor_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('CREATOR', 'ADMIN')),
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tech_sponsor_user_created_at_idx ON tech_sponsor_users (created_at);
CREATE INDEX IF NOT EXISTS tech_sponsor_user_role_created_at_idx ON tech_sponsor_users (role, created_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tech_sponsor_session_user_idx ON tech_sponsor_sessions (user_id);
CREATE INDEX IF NOT EXISTS tech_sponsor_session_expiry_idx ON tech_sponsor_sessions (expires_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_verification_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tech_sponsor_verification_user_idx ON tech_sponsor_verification_tokens (user_id);
CREATE INDEX IF NOT EXISTS tech_sponsor_verification_expiry_idx ON tech_sponsor_verification_tokens (expires_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tech_sponsor_password_reset_user_idx ON tech_sponsor_password_reset_tokens (user_id);
CREATE INDEX IF NOT EXISTS tech_sponsor_password_reset_expiry_idx ON tech_sponsor_password_reset_tokens (expires_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_creator_profiles (
  user_id UUID PRIMARY KEY REFERENCES tech_sponsor_users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  niche TEXT NOT NULL DEFAULT 'Technology',
  proof_code TEXT NOT NULL UNIQUE,
  approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  rejection_reason TEXT,
  campaign_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  campaign_alerts_token_version UUID NOT NULL DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tech_sponsor_creator_profile_approval_created_idx ON tech_sponsor_creator_profiles (approval_status, created_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_creator_platforms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  url TEXT NOT NULL,
  followers INTEGER NOT NULL CHECK (followers >= 0),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tech_sponsor_creator_platform_unique UNIQUE (user_id, platform)
);

CREATE TABLE IF NOT EXISTS tech_sponsor_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  organizer_name TEXT NOT NULL,
  short_description TEXT NOT NULL,
  objectives TEXT NOT NULL,
  content_requirements TEXT NOT NULL,
  reward_amount NUMERIC(12, 2) NOT NULL CHECK (reward_amount > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  deadline DATE NOT NULL,
  accepted_platforms TEXT[] NOT NULL,
  allowed_countries TEXT[] NOT NULL,
  minimum_followers INTEGER NOT NULL DEFAULT 0 CHECK (minimum_followers >= 0),
  niches TEXT[] NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  created_by UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tech_sponsor_campaign_countries_valid CHECK (cardinality(allowed_countries) > 0 AND NOT ('Any' = ANY(allowed_countries) AND cardinality(allowed_countries) > 1))
);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_status_deadline_idx ON tech_sponsor_campaigns (status, deadline);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_status_created_idx ON tech_sponsor_campaigns (status, created_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_campaign_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES tech_sponsor_campaigns(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE CASCADE,
  personal_message TEXT NOT NULL CHECK (char_length(personal_message) >= 20 AND char_length(personal_message) <= 1000),
  payment_rule_acknowledged BOOLEAN NOT NULL DEFAULT FALSE CHECK (payment_rule_acknowledged = TRUE),
  status TEXT NOT NULL DEFAULT 'UNDER_REVIEW',
  decision_reason TEXT,
  decision_note TEXT,
  decided_by UUID REFERENCES tech_sponsor_users(id) ON DELETE RESTRICT,
  decided_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tech_sponsor_campaign_application_creator_campaign_unique UNIQUE (creator_id, campaign_id),
  CONSTRAINT tech_sponsor_campaign_application_reason_matches_status CHECK ((status = 'NOT_SELECTED' AND decision_reason IS NOT NULL) OR (status <> 'NOT_SELECTED' AND decision_reason IS NULL)),
  CONSTRAINT tech_sponsor_campaign_application_other_reason_has_note CHECK (decision_reason <> 'OTHER' OR length(trim(coalesce(decision_note, ''))) > 0),
  CONSTRAINT tech_sponsor_campaign_application_decision_metadata_matches_status CHECK ((status = 'UNDER_REVIEW' AND decided_by IS NULL AND decided_at IS NULL) OR (status <> 'UNDER_REVIEW' AND decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_application_creator_created_idx ON tech_sponsor_campaign_applications (creator_id, created_at);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_application_campaign_created_idx ON tech_sponsor_campaign_applications (campaign_id, created_at);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_application_status_created_idx ON tech_sponsor_campaign_applications (status, created_at);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_application_campaign_status_created_idx ON tech_sponsor_campaign_applications (campaign_id, status, created_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_campaign_application_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES tech_sponsor_campaign_applications(id) ON DELETE CASCADE,
  previous_status TEXT NOT NULL,
  status TEXT NOT NULL,
  rejection_reason TEXT,
  decision_note TEXT,
  change_reason TEXT,
  decided_by UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE RESTRICT,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tech_sponsor_campaign_application_decision_reason_matches_status CHECK ((status = 'NOT_SELECTED' AND rejection_reason IS NOT NULL) OR (status <> 'NOT_SELECTED' AND rejection_reason IS NULL)),
  CONSTRAINT tech_sponsor_campaign_application_decision_other_reason_has_note CHECK (rejection_reason <> 'OTHER' OR length(trim(coalesce(decision_note, ''))) > 0),
  CONSTRAINT tech_sponsor_campaign_application_decision_change_has_reason CHECK (previous_status = 'UNDER_REVIEW' OR length(trim(coalesce(change_reason, ''))) > 0)
);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_application_decisions_application_idx ON tech_sponsor_campaign_application_decisions (application_id, decided_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_campaign_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES tech_sponsor_campaign_applications(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE CASCADE,
  attempt INTEGER NOT NULL CHECK (attempt IN (1, 2)),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  project_url TEXT NOT NULL CHECK (project_url ~ '^https://'),
  cover_object_path TEXT,
  cover_content_type TEXT,
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'SUBMITTED',
  rejection_reason TEXT,
  reviewed_by UUID REFERENCES tech_sponsor_users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tech_sponsor_campaign_submission_application_attempt_unique UNIQUE (application_id, attempt),
  CONSTRAINT tech_sponsor_campaign_submission_cover_metadata_matches CHECK ((cover_object_path IS NULL AND cover_content_type IS NULL) OR (cover_object_path IS NOT NULL AND cover_content_type IN ('image/jpeg', 'image/png'))),
  CONSTRAINT tech_sponsor_campaign_submission_review_metadata_matches CHECK ((status = 'SUBMITTED' AND reviewed_by IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL) OR (status = 'SUBMISSION_ACCEPTED' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NULL) OR (status = 'SUBMISSION_REJECTED' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND length(trim(coalesce(rejection_reason, ''))) > 0))
);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_submission_application_attempt_idx ON tech_sponsor_campaign_submissions (application_id, attempt);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_submission_status_submitted_idx ON tech_sponsor_campaign_submissions (status, submitted_at);
CREATE INDEX IF NOT EXISTS tech_sponsor_campaign_submission_creator_submitted_idx ON tech_sponsor_campaign_submissions (creator_id, submitted_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES tech_sponsor_campaign_applications(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES tech_sponsor_users(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  invoice_date DATE NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 300),
  work_url TEXT NOT NULL,
  work_photo_object_path TEXT,
  work_photo_content_type TEXT,
  invoice_object_path TEXT NOT NULL,
  invoice_content_type TEXT NOT NULL DEFAULT 'application/pdf',
  confirmed BOOLEAN NOT NULL DEFAULT TRUE CHECK (confirmed = TRUE),
  status TEXT NOT NULL DEFAULT 'PENDING',
  paid_date DATE,
  paid_note TEXT,
  paid_by UUID REFERENCES tech_sponsor_users(id) ON DELETE RESTRICT,
  paid_recorded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tech_sponsor_invoice_application_unique UNIQUE (application_id),
  CONSTRAINT tech_sponsor_invoice_paid_metadata_matches_status CHECK ((status = 'PENDING' AND paid_date IS NULL AND paid_by IS NULL AND paid_recorded_at IS NULL) OR (status = 'PAID' AND paid_date IS NOT NULL AND paid_by IS NOT NULL AND paid_recorded_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS tech_sponsor_invoice_creator_created_idx ON tech_sponsor_invoices (creator_id, created_at);
CREATE INDEX IF NOT EXISTS tech_sponsor_invoice_status_created_idx ON tech_sponsor_invoices (status, created_at);

CREATE TABLE IF NOT EXISTS email_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email TEXT NOT NULL,
  type TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_html TEXT,
  status TEXT NOT NULL CHECK (status IN ('sent', 'preview', 'failed', 'skipped')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS body_html TEXT;
CREATE INDEX IF NOT EXISTS email_log_created_at_idx ON email_log (created_at);
CREATE INDEX IF NOT EXISTS email_log_recipient_created_at_idx ON email_log (to_email, created_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL CHECK (attempts > 0),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS tech_sponsor_rate_limit_expiry_idx ON tech_sponsor_rate_limit_buckets (expires_at);

CREATE TABLE IF NOT EXISTS tech_sponsor_stored_files (
  object_path TEXT PRIMARY KEY,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 1 AND size_bytes <= 5242880),
  data BYTEA NOT NULL,
  is_staging BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tech_sponsor_stored_files_staging_created_idx ON tech_sponsor_stored_files (is_staging, created_at);

-- Idempotent schema repairs for databases created with earlier table versions
ALTER TABLE tech_sponsor_users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tech_sponsor_users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT '';
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS niche TEXT NOT NULL DEFAULT 'Technology';
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS proof_code TEXT;
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL';
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS campaign_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS campaign_alerts_token_version UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE tech_sponsor_creator_profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE tech_sponsor_creator_platforms ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tech_sponsor_creator_platforms ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE tech_sponsor_creator_platforms ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE tech_sponsor_campaigns ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE tech_sponsor_campaigns ADD COLUMN IF NOT EXISTS minimum_followers INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tech_sponsor_campaigns ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'DRAFT';
ALTER TABLE tech_sponsor_campaigns ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE tech_sponsor_campaigns ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE tech_sponsor_campaign_applications ADD COLUMN IF NOT EXISTS decision_reason TEXT;
ALTER TABLE tech_sponsor_campaign_applications ADD COLUMN IF NOT EXISTS decision_note TEXT;
ALTER TABLE tech_sponsor_campaign_applications ADD COLUMN IF NOT EXISTS decided_by UUID REFERENCES tech_sponsor_users(id) ON DELETE RESTRICT;
ALTER TABLE tech_sponsor_campaign_applications ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ;
ALTER TABLE tech_sponsor_campaign_applications ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
ALTER TABLE tech_sponsor_campaign_applications ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE tech_sponsor_campaign_application_decisions ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE tech_sponsor_campaign_application_decisions ADD COLUMN IF NOT EXISTS decision_note TEXT;
ALTER TABLE tech_sponsor_campaign_application_decisions ADD COLUMN IF NOT EXISTS change_reason TEXT;
ALTER TABLE tech_sponsor_campaign_application_decisions ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE tech_sponsor_campaign_submissions ADD COLUMN IF NOT EXISTS cover_object_path TEXT;
ALTER TABLE tech_sponsor_campaign_submissions ADD COLUMN IF NOT EXISTS cover_content_type TEXT;
ALTER TABLE tech_sponsor_campaign_submissions ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE tech_sponsor_campaign_submissions ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES tech_sponsor_users(id) ON DELETE RESTRICT;
ALTER TABLE tech_sponsor_campaign_submissions ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE tech_sponsor_campaign_submissions ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS work_url TEXT NOT NULL DEFAULT 'https://example.com';
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS work_photo_object_path TEXT;
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS work_photo_content_type TEXT;
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS invoice_content_type TEXT NOT NULL DEFAULT 'application/pdf';
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS confirmed BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS paid_date DATE;
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS paid_note TEXT;
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS paid_by UUID REFERENCES tech_sponsor_users(id) ON DELETE RESTRICT;
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS paid_recorded_at TIMESTAMPTZ;
ALTER TABLE tech_sponsor_invoices ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE email_log ADD COLUMN IF NOT EXISTS error_message TEXT;
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE email_log DROP CONSTRAINT IF EXISTS email_log_status_check;
ALTER TABLE email_log DROP CONSTRAINT IF EXISTS email_log_valid_status;
ALTER TABLE email_log ADD CONSTRAINT email_log_valid_status CHECK (status IN ('sent', 'preview', 'failed', 'skipped'));
`;

let initialized = false;

export async function initializeDatabase(): Promise<void> {
  if (initialized) return;
  await rawExecutor(SCHEMA_SQL);
  await migrateLocalPrivateObjectsToDatabase();
  await seedDatabase();
  initialized = true;
}

const MAX_MIGRATED_FILE_SIZE = 5 * 1024 * 1024;
const VALID_OBJECT_KEY_PATTERN = /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/;

function detectMigratedContentType(bytes: Buffer): string {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  return "application/octet-stream";
}

function collectLocalFiles(rootDir: string, currentDir: string, results: string[]): void {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const resolved = path.resolve(currentDir, entry.name);
    if (!resolved.startsWith(rootDir + path.sep)) continue;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      collectLocalFiles(rootDir, resolved, results);
    } else if (entry.isFile()) {
      results.push(resolved);
    }
  }
}

function removeEmptyDirsBottomUp(rootDir: string, currentDir: string): void {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const resolved = path.resolve(currentDir, entry.name);
    if (!resolved.startsWith(rootDir + path.sep)) continue;
    removeEmptyDirsBottomUp(rootDir, resolved);
  }
  if (fs.readdirSync(currentDir).length === 0) {
    fs.rmdirSync(currentDir);
  }
}

export async function migrateLocalPrivateObjectsToDatabase(): Promise<number> {
  const objectRoot = path.resolve(process.cwd(), ".data", "private-objects");
  if (!fs.existsSync(objectRoot)) return 0;

  const files: string[] = [];
  collectLocalFiles(objectRoot, objectRoot, files);
  if (files.length === 0) {
    try {
      removeEmptyDirsBottomUp(objectRoot, objectRoot);
    } catch {
      // Ignore cleanup failure
    }
    return 0;
  }

  let migrated = 0;
  for (const filePath of files) {
    const relKey = path.relative(objectRoot, filePath).split(path.sep).join("/");
    if (!relKey || relKey.includes("..") || !VALID_OBJECT_KEY_PATTERN.test(relKey)) {
      logger.warn({ relKey }, "Skipped invalid local upload key during DB migration");
      continue;
    }
    const stat = fs.statSync(filePath);
    if (stat.size < 1 || stat.size > MAX_MIGRATED_FILE_SIZE) {
      logger.warn(
        { relKey, sizeBytes: stat.size },
        "Skipped local upload outside 1 byte..5 MB limit during DB migration",
      );
      continue;
    }
    const bytes = fs.readFileSync(filePath);
    const objectPath = `/objects/${relKey}`;
    const isStaging =
      relKey.startsWith("invoice-staging/") ||
      relKey.startsWith("submission-staging/");

    await db
      .insert(storedFilesTable)
      .values({
        objectPath,
        contentType: detectMigratedContentType(bytes),
        sizeBytes: bytes.length,
        data: bytes,
        isStaging,
      })
      .onConflictDoNothing({ target: storedFilesTable.objectPath });

    fs.unlinkSync(filePath);
    migrated += 1;
  }

  try {
    removeEmptyDirsBottomUp(objectRoot, objectRoot);
  } catch {
    // Ignore cleanup failure if non-migrated files remain
  }

  if (migrated > 0) {
    logger.info(
      { migrated },
      "Migrated local private upload files into PostgreSQL bytea storage",
    );
  }
  return migrated;
}

async function normalizeProofCodes(): Promise<void> {
  const profiles = await db
    .select({
      userId: creatorProfilesTable.userId,
      proofCode: creatorProfilesTable.proofCode,
    })
    .from(creatorProfilesTable);

  const used = new Set(
    profiles
      .map((p) => p.proofCode)
      .filter((code) => typeof code === "string" && /^TSN-[0-9]{4}$/.test(code)),
  );

  for (const profile of profiles) {
    if (profile.proofCode && /^TSN-[0-9]{4}$/.test(profile.proofCode)) {
      continue;
    }
    const trailingDigits = profile.proofCode?.match(/([0-9]{4})$/)?.[1];
    let candidate = trailingDigits ? `TSN-${trailingDigits}` : "";
    while (!candidate || used.has(candidate)) {
      candidate = `TSN-${String(randomInt(0, 10000)).padStart(4, "0")}`;
    }
    used.add(candidate);
    await db
      .update(creatorProfilesTable)
      .set({ proofCode: candidate })
      .where(eq(creatorProfilesTable.userId, profile.userId));
  }
}

async function removeDummySeedData(): Promise<void> {
  const dummyUsers = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(
      inArray(usersTable.email, [
        "maya.chen@studio-example.com",
        "alex.rivera@devmedia.io",
      ]),
    );
  const dummyUserIds = dummyUsers.map((u) => u.id);

  // Remove the seeded sample invoice PDF and row
  const dummyInvoices = await db
    .select({
      id: invoicesTable.id,
      invoiceObjectPath: invoicesTable.invoiceObjectPath,
    })
    .from(invoicesTable)
    .where(
      and(
        eq(invoicesTable.invoiceNumber, "TSN-2026-0104"),
        eq(invoicesTable.workUrl, "https://youtube.com/watch?v=tsn-passkey-architecture"),
      ),
    );
  for (const inv of dummyInvoices) {
    if (inv.invoiceObjectPath.startsWith("/objects/")) {
      await db
        .delete(storedFilesTable)
        .where(eq(storedFilesTable.objectPath, inv.invoiceObjectPath));
    }
    await db.delete(invoicesTable).where(eq(invoicesTable.id, inv.id));
  }

  // Remove the seeded submission
  await db
    .delete(campaignSubmissionsTable)
    .where(
      and(
        eq(
          campaignSubmissionsTable.projectUrl,
          "https://youtube.com/watch?v=tsn-passkey-architecture",
        ),
        eq(
          campaignSubmissionsTable.title,
          "Multi-Tenant Passkey Authentication in Production",
        ),
      ),
    );

  // Remove seeded applications & dummy campaigns (only exact seed title+organizer pairs)
  if (dummyUserIds.length > 0) {
    await db
      .delete(campaignApplicationsTable)
      .where(inArray(campaignApplicationsTable.creatorId, dummyUserIds));
  }

  const dummyCampaignPairs = [
    ["Cloud Native Observability Deep-Dive", "TraceLayer Systems"],
    ["Local-First AI Agent Benchmarks", "VectorForge Labs"],
    ["Zero-Trust Passkey Auth Architecture", "VaultKey Security"],
    ["Edge Database Replication Series", "LatticeDB"],
  ] as const;

  for (const [title, organizerName] of dummyCampaignPairs) {
    await db
      .delete(campaignsTable)
      .where(
        and(
          eq(campaignsTable.title, title),
          eq(campaignsTable.organizerName, organizerName),
        ),
      );
  }

  await db
    .delete(emailLogTable)
    .where(
      inArray(emailLogTable.toEmail, [
        "maya.chen@studio-example.com",
        "alex.rivera@devmedia.io",
      ]),
    );

  if (dummyUserIds.length > 0) {
    await db.delete(usersTable).where(inArray(usersTable.id, dummyUserIds));
  }
}

async function seedDatabase(): Promise<void> {
  await removeDummySeedData();
  await normalizeProofCodes();
}
