import { and, asc, count, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import { Router, type IRouter, type Response } from "express";
import {
  GetCreatorCampaignParams,
  GetCreatorCampaignResponse,
  ListCreatorCampaignsResponse,
} from "../../shared/api-zod/index.ts";
import {
  CREATOR_NICHES,
  CREATOR_PLATFORMS,
  campaignApplicationsTable,
  campaignsTable,
  creatorProfilesTable,
  db,
} from "../db/index.ts";
import { asyncHandler } from "../lib/async-handler.ts";
import { escapeLike, LIST_PAGE_SIZE, paginationFor, readListQuery } from "../lib/list-query.ts";
import { CAMPAIGN_PAYMENT_RULE } from "./admin-campaigns.ts";
import { requireRole } from "./auth.ts";

const router: IRouter = Router();

function error(res: Response, status: number, message: string): void {
  res.status(status).json({ error: message });
}

function campaignResponse(
  campaign: typeof campaignsTable.$inferSelect,
  hasApplied = false,
) {
  return {
    id: campaign.id,
    title: campaign.title,
    organizerName: campaign.organizerName,
    shortDescription: campaign.shortDescription,
    objectives: campaign.objectives,
    contentRequirements: campaign.contentRequirements,
    rewardAmount: Number(campaign.rewardAmount),
    currency: campaign.currency,
    deadline: campaign.deadline,
    acceptedPlatforms: campaign.acceptedPlatforms,
    allowedCountries: campaign.allowedCountries,
    minimumFollowers: campaign.minimumFollowers,
    niches: campaign.niches,
    status: campaign.status,
    hasApplied,
    paymentRule: CAMPAIGN_PAYMENT_RULE,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
  };
}

function currentUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

router.get(
  "/creator/campaigns",
  requireRole("CREATOR"),
  asyncHandler(async (req, res): Promise<void> => {
    const list = readListQuery(req, res);
    if (!list) return;

    const nicheFilter =
      typeof req.query.niche === "string" &&
      CREATOR_NICHES.includes(req.query.niche as (typeof CREATOR_NICHES)[number])
        ? req.query.niche
        : null;
    const platformFilter =
      typeof req.query.platform === "string" &&
      CREATOR_PLATFORMS.includes(
        req.query.platform as (typeof CREATOR_PLATFORMS)[number],
      )
        ? req.query.platform
        : null;
    const sortParam = typeof req.query.sort === "string" ? req.query.sort : "newest";

    const conditions = [
      eq(campaignsTable.status, "PUBLISHED"),
      gte(campaignsTable.deadline, currentUtcDate()),
    ];

    if (nicheFilter) {
      conditions.push(sql`${nicheFilter} = ANY(${campaignsTable.niches})`);
    }
    if (platformFilter) {
      conditions.push(
        sql`${platformFilter} = ANY(${campaignsTable.acceptedPlatforms})`,
      );
    }

    const search = list.search ? `%${escapeLike(list.search)}%` : null;
    const where = search
      ? and(
          ...conditions,
          or(
            ilike(campaignsTable.title, search),
            ilike(campaignsTable.organizerName, search),
            ilike(campaignsTable.shortDescription, search),
          ),
        )
      : and(...conditions);

    const [{ total }] = await db
      .select({ total: count() })
      .from(campaignsTable)
      .where(where);

    const orderByClause =
      sortParam === "reward_desc"
        ? desc(campaignsTable.rewardAmount)
        : sortParam === "deadline_asc"
          ? asc(campaignsTable.deadline)
          : desc(campaignsTable.createdAt);

    const campaigns = await db
      .select()
      .from(campaignsTable)
      .where(where)
      .orderBy(orderByClause)
      .limit(LIST_PAGE_SIZE)
      .offset(list.offset);

    const campaignIds = campaigns.map((campaign) => campaign.id);
    const applicationRows =
      campaignIds.length > 0
        ? await db
            .select({ campaignId: campaignApplicationsTable.campaignId })
            .from(campaignApplicationsTable)
            .where(
              and(
                eq(campaignApplicationsTable.creatorId, res.locals.authUser.id),
                inArray(campaignApplicationsTable.campaignId, campaignIds),
              ),
            )
        : [];
    const appliedIds = new Set(applicationRows.map((row) => row.campaignId));

    res.json(
      ListCreatorCampaignsResponse.parse({
        campaigns: campaigns.map((campaign) =>
          campaignResponse(campaign, appliedIds.has(campaign.id)),
        ),
        pagination: paginationFor(list.page, total),
      }),
    );
  }),
);

router.get(
  "/creator/campaigns/:campaignId",
  requireRole("CREATOR"),
  asyncHandler(async (req, res): Promise<void> => {
    const params = GetCreatorCampaignParams.safeParse(req.params);
    if (!params.success) {
      error(res, 400, "Campaign identifier is invalid.");
      return;
    }

    const [campaign] = await db
      .select()
      .from(campaignsTable)
      .where(
        and(
          eq(campaignsTable.id, params.data.campaignId),
          eq(campaignsTable.status, "PUBLISHED"),
          gte(campaignsTable.deadline, currentUtcDate()),
        ),
      )
      .limit(1);
    if (!campaign) {
      error(res, 404, "Campaign not found.");
      return;
    }

    const [application] = await db
      .select({ id: campaignApplicationsTable.id })
      .from(campaignApplicationsTable)
      .where(
        and(
          eq(campaignApplicationsTable.campaignId, campaign.id),
          eq(campaignApplicationsTable.creatorId, res.locals.authUser.id),
        ),
      )
      .limit(1);

    const winnerAwardedAtExpr = sql<Date>`COALESCE(
      (
        SELECT MAX(d.decided_at)
        FROM tech_sponsor_campaign_application_decisions d
        WHERE d.application_id = ${campaignApplicationsTable.id}
          AND d.status = 'WINNER'
      ),
      ${campaignApplicationsTable.decidedAt},
      ${campaignApplicationsTable.createdAt}
    )`;

    const winnerRows = await db
      .select({
        id: campaignApplicationsTable.id,
        creatorName: creatorProfilesTable.displayName,
        status: campaignApplicationsTable.status,
        awardedAt: winnerAwardedAtExpr,
      })
      .from(campaignApplicationsTable)
      .innerJoin(
        creatorProfilesTable,
        eq(campaignApplicationsTable.creatorId, creatorProfilesTable.userId),
      )
      .where(
        and(
          eq(campaignApplicationsTable.campaignId, campaign.id),
          or(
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
          ),
        ),
      )
      .orderBy(desc(winnerAwardedAtExpr), desc(campaignApplicationsTable.createdAt))
      .limit(LIST_PAGE_SIZE);

    res.json(
      GetCreatorCampaignResponse.parse({
        ...campaignResponse(campaign, Boolean(application)),
        winners: winnerRows.map((row) => ({
          id: row.id,
          creatorName: row.creatorName,
          status: row.status === "PAID" ? "PAID" : "WINNER",
          awardedAt: new Date(row.awardedAt).toISOString(),
        })),
      }),
    );
  }),
);

router.get(
  "/creator/campaigns/:campaignId/winners",
  requireRole("CREATOR"),
  asyncHandler(async (req, res): Promise<void> => {
    const params = GetCreatorCampaignParams.safeParse(req.params);
    if (!params.success) {
      error(res, 400, "Campaign identifier is invalid.");
      return;
    }
    const list = readListQuery(req, res);
    if (!list) return;

    const [campaign] = await db
      .select({ id: campaignsTable.id })
      .from(campaignsTable)
      .where(
        and(
          eq(campaignsTable.id, params.data.campaignId),
          eq(campaignsTable.status, "PUBLISHED"),
          gte(campaignsTable.deadline, currentUtcDate()),
        ),
      )
      .limit(1);
    if (!campaign) {
      error(res, 404, "Campaign not found.");
      return;
    }

    const winnerCriteria = and(
      eq(campaignApplicationsTable.campaignId, campaign.id),
      or(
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
      ),
    );

    const [{ total }] = await db
      .select({ total: count() })
      .from(campaignApplicationsTable)
      .where(winnerCriteria);

    const winnerAwardedAtExpr = sql<Date>`COALESCE(
      (
        SELECT MAX(d.decided_at)
        FROM tech_sponsor_campaign_application_decisions d
        WHERE d.application_id = ${campaignApplicationsTable.id}
          AND d.status = 'WINNER'
      ),
      ${campaignApplicationsTable.decidedAt},
      ${campaignApplicationsTable.createdAt}
    )`;

    const winnerRows = await db
      .select({
        id: campaignApplicationsTable.id,
        creatorName: creatorProfilesTable.displayName,
        status: campaignApplicationsTable.status,
        awardedAt: winnerAwardedAtExpr,
      })
      .from(campaignApplicationsTable)
      .innerJoin(
        creatorProfilesTable,
        eq(campaignApplicationsTable.creatorId, creatorProfilesTable.userId),
      )
      .where(winnerCriteria)
      .orderBy(desc(winnerAwardedAtExpr), desc(campaignApplicationsTable.createdAt))
      .limit(LIST_PAGE_SIZE)
      .offset(list.offset);

    res.json({
      winners: winnerRows.map((row) => ({
        id: row.id,
        creatorName: row.creatorName,
        status: row.status === "PAID" ? "PAID" : "WINNER",
        awardedAt: new Date(row.awardedAt).toISOString(),
      })),
      pagination: paginationFor(list.page, total),
    });
  }),
);

export default router;
