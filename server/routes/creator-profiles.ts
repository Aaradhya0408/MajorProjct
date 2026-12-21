import { randomInt, randomUUID } from "node:crypto";
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { Router, type IRouter, type Response } from "express";
import {
  GetCreatorProfileResponse,
  ListAdminCreatorProfilesResponse,
  UpdateCreatorApprovalBody,
  UpdateCreatorApprovalParams,
  UpdateCreatorApprovalResponse,
  UpdateCreatorPlatformVerificationBody,
  UpdateCreatorPlatformVerificationParams,
  UpdateCreatorPlatformVerificationResponse,
  UpdateCreatorProfileBody,
  UpdateCreatorProfileResponse,
} from "../../shared/api-zod/index.ts";
import {
  CREATOR_PLATFORMS,
  creatorPlatformsTable,
  creatorProfilesTable,
  db,
  usersTable,
} from "../db/index.ts";
import { asyncHandler } from "../lib/async-handler.ts";
import { escapeLike, LIST_PAGE_SIZE, paginationFor, readListQuery } from "../lib/list-query.ts";
import { sanitizePlainText } from "../lib/sanitize-text.ts";
import { requireRole } from "./auth.ts";

const router: IRouter = Router();
type UserRecord = typeof usersTable.$inferSelect;
type ProfileRecord = typeof creatorProfilesTable.$inferSelect;
type PlatformRecord = typeof creatorPlatformsTable.$inferSelect;

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const nonCountryRegionCodes = new Set([
  "AC", "AN", "CP", "CQ", "CS", "DD", "DG", "EA", "EU", "EZ", "FX",
  "IC", "NT", "QO", "SU", "TA", "TP", "UK", "UN", "YU", "ZR", "ZZ",
]);

function isCountryCode(value: string): boolean {
  if (!/^[A-Z]{2}$/.test(value) || nonCountryRegionCodes.has(value)) {
    return false;
  }
  if (value.startsWith("X") && value !== "XK") return false;
  const name = regionNames.of(value);
  return Boolean(name && name !== value && name !== "Unknown Region");
}

function error(res: Response, status: number, message: string): void {
  res.status(status).json({ error: message });
}

function creatorCompleteness(
  profile: ProfileRecord,
  platforms: PlatformRecord[],
): number {
  const completedFields = [
    Boolean(profile.displayName.trim()),
    Boolean(profile.bio.trim()),
    isCountryCode(profile.country),
    Boolean(profile.niche),
    platforms.length > 0,
  ].filter(Boolean).length;
  return completedFields * 20;
}

function profileResponse(
  profile: ProfileRecord,
  platforms: PlatformRecord[],
) {
  const platformOrder = new Map(
    CREATOR_PLATFORMS.map((platform, index) => [platform, index]),
  );
  const sortedPlatforms = [...platforms].sort(
    (left, right) =>
      (platformOrder.get(left.platform) ?? 0) -
      (platformOrder.get(right.platform) ?? 0),
  );
  return {
    userId: profile.userId,
    displayName: profile.displayName,
    bio: profile.bio,
    country: profile.country,
    niche: profile.niche,
    proofCode: profile.proofCode,
    approvalStatus: profile.approvalStatus,
    rejectionReason: profile.rejectionReason,
    campaignAlertsEnabled: profile.campaignAlertsEnabled,
    completeness: creatorCompleteness(profile, platforms),
    platforms: sortedPlatforms.map((platform) => ({
      platform: platform.platform,
      url: platform.url,
      followers: platform.followers,
      verified: platform.verified,
    })),
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

function authenticatedUser(res: Response): UserRecord {
  return res.locals.authUser as UserRecord;
}

function generateProofCode(): string {
  return `TSN-${String(randomInt(0, 10000)).padStart(4, "0")}`;
}

const VALID_PROOF_CODE = /^TSN-[0-9]{4}$/;

async function ensureValidProofCode(profile: ProfileRecord): Promise<ProfileRecord> {
  if (VALID_PROOF_CODE.test(profile.proofCode)) return profile;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const nextCode = generateProofCode();
    try {
      const [updated] = await db
        .update(creatorProfilesTable)
        .set({ proofCode: nextCode })
        .where(eq(creatorProfilesTable.userId, profile.userId))
        .returning();
      if (updated) return updated;
    } catch {
      // retry on unique conflict
    }
  }
  return profile;
}

async function ensureCreatorProfile(user: UserRecord): Promise<ProfileRecord> {
  const [existing] = await db
    .select()
    .from(creatorProfilesTable)
    .where(eq(creatorProfilesTable.userId, user.id))
    .limit(1);
  if (existing) return ensureValidProofCode(existing);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const [inserted] = await db
      .insert(creatorProfilesTable)
      .values({
        userId: user.id,
        displayName: user.name,
        bio: "",
        country: "",
        niche: "Technology",
        proofCode: generateProofCode(),
        approvalStatus: "PENDING_APPROVAL",
      })
      .onConflictDoNothing()
      .returning();
    if (inserted) return inserted;

    const [raced] = await db
      .select()
      .from(creatorProfilesTable)
      .where(eq(creatorProfilesTable.userId, user.id))
      .limit(1);
    if (raced) return raced;
  }
  throw new Error("Could not initialize creator profile.");
}

async function listPlatforms(userId: string): Promise<PlatformRecord[]> {
  return db
    .select()
    .from(creatorPlatformsTable)
    .where(eq(creatorPlatformsTable.userId, userId));
}

router.get(
  "/creator/profile",
  requireRole("CREATOR"),
  asyncHandler(async (_req, res): Promise<void> => {
    const user = authenticatedUser(res);
    const profile = await ensureCreatorProfile(user);
    const platforms = await listPlatforms(user.id);
    res.json(GetCreatorProfileResponse.parse(profileResponse(profile, platforms)));
  }),
);

router.put(
  "/creator/profile",
  requireRole("CREATOR"),
  asyncHandler(async (req, res): Promise<void> => {
    const parsed = UpdateCreatorProfileBody.safeParse(req.body);
    if (!parsed.success) {
      error(res, 400, "Check the required profile fields and platform URLs.");
      return;
    }

    const displayName = sanitizePlainText(parsed.data.displayName, 120);
    const bio = sanitizePlainText(parsed.data.bio, 300);
    if (!displayName || !bio) {
      error(res, 400, "Display name and short bio are required.");
      return;
    }
    if (!isCountryCode(parsed.data.country)) {
      error(res, 400, "Choose a valid country.");
      return;
    }

    const usedPlatforms = new Set<string>();
    for (const item of parsed.data.platforms) {
      if (usedPlatforms.has(item.platform)) {
        error(res, 400, `Duplicate ${item.platform} link is not allowed.`);
        return;
      }
      usedPlatforms.add(item.platform);
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(item.url);
      } catch {
        error(res, 400, `Enter a valid ${item.platform} profile link.`);
        return;
      }
      if (
        !["http:", "https:"].includes(parsedUrl.protocol) ||
        !parsedUrl.hostname ||
        parsedUrl.username ||
        parsedUrl.password
      ) {
        error(res, 400, `Enter a valid ${item.platform} profile link.`);
        return;
      }
    }

    const user = authenticatedUser(res);
    const currentProfile = await ensureCreatorProfile(user);

    await db.transaction(async (tx) => {
      await tx
        .update(creatorProfilesTable)
        .set({
          displayName,
          bio,
          country: parsed.data.country,
          niche: parsed.data.niche,
          campaignAlertsEnabled: parsed.data.campaignAlertsEnabled,
          ...(parsed.data.campaignAlertsEnabled &&
          !currentProfile.campaignAlertsEnabled
            ? { campaignAlertsTokenVersion: randomUUID() }
            : {}),
          ...(currentProfile.approvalStatus === "REJECTED"
            ? {
                approvalStatus: "PENDING_APPROVAL" as const,
                rejectionReason: null,
              }
            : {}),
        })
        .where(eq(creatorProfilesTable.userId, user.id));

      for (const item of parsed.data.platforms) {
        await tx
          .insert(creatorPlatformsTable)
          .values({
            userId: user.id,
            platform: item.platform,
            url: item.url,
            followers: item.followers,
            verified: false,
          })
          .onConflictDoUpdate({
            target: [
              creatorPlatformsTable.userId,
              creatorPlatformsTable.platform,
            ],
            set: {
              url: item.url,
              followers: item.followers,
              verified: sql`${creatorPlatformsTable.url} = ${item.url} AND ${creatorPlatformsTable.verified}`,
              updatedAt: new Date(),
            },
          });
      }

      if (parsed.data.platforms.length === 0) {
        await tx
          .delete(creatorPlatformsTable)
          .where(eq(creatorPlatformsTable.userId, user.id));
      } else {
        await tx
          .delete(creatorPlatformsTable)
          .where(
            and(
              eq(creatorPlatformsTable.userId, user.id),
              notInArray(
                creatorPlatformsTable.platform,
                parsed.data.platforms.map((item) => item.platform),
              ),
            ),
          );
      }
    });

    const [profile] = await db
      .select()
      .from(creatorProfilesTable)
      .where(eq(creatorProfilesTable.userId, user.id))
      .limit(1);
    const platforms = await listPlatforms(user.id);
    res.json(
      UpdateCreatorProfileResponse.parse(
        profileResponse(profile ?? currentProfile, platforms),
      ),
    );
  }),
);

router.get(
  "/admin/creator-profiles",
  requireRole("ADMIN"),
  asyncHandler(async (req, res): Promise<void> => {
    const list = readListQuery(req, res);
    if (!list) return;

    const rawStatus = req.query.approvalStatus ?? req.query.status;
    const approvalStatuses = [
      "PENDING_APPROVAL",
      "APPROVED",
      "REJECTED",
    ] as const;
    if (
      rawStatus !== undefined &&
      (typeof rawStatus !== "string" ||
        !approvalStatuses.includes(rawStatus as (typeof approvalStatuses)[number]))
    ) {
      error(res, 400, "Choose a valid approval status.");
      return;
    }

    const conditions = [];
    if (rawStatus) {
      conditions.push(
        eq(
          creatorProfilesTable.approvalStatus,
          rawStatus as (typeof approvalStatuses)[number],
        ),
      );
    }
    if (list.search) {
      const search = `%${escapeLike(list.search)}%`;
      conditions.push(
        or(
          ilike(creatorProfilesTable.displayName, search),
          ilike(creatorProfilesTable.niche, search),
          ilike(creatorProfilesTable.country, search),
          ilike(usersTable.email, search),
          ilike(creatorProfilesTable.proofCode, search),
        )!,
      );
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const countQuery = db
      .select({ total: count() })
      .from(creatorProfilesTable)
      .innerJoin(usersTable, eq(creatorProfilesTable.userId, usersTable.id));
    const [{ total }] = where ? await countQuery.where(where) : await countQuery;

    const selection = db
      .select({
        profile: creatorProfilesTable,
        userName: usersTable.name,
        userEmail: usersTable.email,
        emailVerified: usersTable.emailVerified,
      })
      .from(creatorProfilesTable)
      .innerJoin(usersTable, eq(creatorProfilesTable.userId, usersTable.id));

    const rows = where
      ? await selection
          .where(where)
          .orderBy(asc(creatorProfilesTable.createdAt))
          .limit(LIST_PAGE_SIZE)
          .offset(list.offset)
      : await selection
          .orderBy(asc(creatorProfilesTable.createdAt))
          .limit(LIST_PAGE_SIZE)
          .offset(list.offset);

    const userIds = rows.map((row) => row.profile.userId);
    const platformRows =
      userIds.length > 0
        ? await db
            .select()
            .from(creatorPlatformsTable)
            .where(inArray(creatorPlatformsTable.userId, userIds))
        : [];
    const platformsByUser = new Map<string, PlatformRecord[]>();
    for (const platform of platformRows) {
      const listForUser = platformsByUser.get(platform.userId) ?? [];
      listForUser.push(platform);
      platformsByUser.set(platform.userId, listForUser);
    }

    res.json(
      ListAdminCreatorProfilesResponse.parse({
        creators: rows.map((row) => ({
          ...profileResponse(
            row.profile,
            platformsByUser.get(row.profile.userId) ?? [],
          ),
          userName: row.userName,
          email: row.userEmail,
          emailVerified: row.emailVerified,
        })),
        pagination: paginationFor(list.page, total),
      }),
    );
  }),
);

router.patch(
  "/admin/creator-profiles/:userId/approval",
  requireRole("ADMIN"),
  asyncHandler(async (req, res): Promise<void> => {
    const params = UpdateCreatorApprovalParams.safeParse(req.params);
    const body = UpdateCreatorApprovalBody.safeParse(req.body);
    if (!params.success || !body.success) {
      error(res, 400, "Choose Approved or Rejected with an optional reason.");
      return;
    }

    const reason = sanitizePlainText(body.data.reason ?? "", 500);
    if (body.data.status === "REJECTED" && !reason) {
      error(res, 400, "Please include a reason when rejecting a creator.");
      return;
    }

    const [updated] = await db
      .update(creatorProfilesTable)
      .set({
        approvalStatus: body.data.status,
        rejectionReason: body.data.status === "REJECTED" ? reason : null,
      })
      .where(eq(creatorProfilesTable.userId, params.data.userId))
      .returning();

    if (!updated) {
      error(res, 404, "Creator profile not found.");
      return;
    }

    res.json(
      UpdateCreatorApprovalResponse.parse({
        userId: updated.userId,
        approvalStatus: updated.approvalStatus,
        rejectionReason: updated.rejectionReason,
        message:
          updated.approvalStatus === "APPROVED"
            ? `${updated.displayName} has been approved.`
            : `${updated.displayName} was marked as rejected.`,
      }),
    );
  }),
);

router.patch(
  "/admin/creator-profiles/:userId/platforms/:platform/verification",
  requireRole("ADMIN"),
  asyncHandler(async (req, res): Promise<void> => {
    const params = UpdateCreatorPlatformVerificationParams.safeParse(req.params);
    const body = UpdateCreatorPlatformVerificationBody.safeParse(req.body);
    if (!params.success || !body.success) {
      error(res, 400, "Choose a valid creator and platform.");
      return;
    }

    const [platform] = await db
      .select()
      .from(creatorPlatformsTable)
      .where(
        and(
          eq(creatorPlatformsTable.userId, params.data.userId),
          eq(creatorPlatformsTable.platform, params.data.platform),
        ),
      )
      .limit(1);

    if (!platform) {
      error(res, 404, "Creator platform link not found.");
      return;
    }

    await db
      .update(creatorPlatformsTable)
      .set({ verified: body.data.verified })
      .where(eq(creatorPlatformsTable.id, platform.id));

    res.json(
      UpdateCreatorPlatformVerificationResponse.parse({
        message: body.data.verified
          ? `${params.data.platform} link marked verified.`
          : `${params.data.platform} verification removed.`,
      }),
    );
  }),
);

export default router;
