import { and, count, eq, gte, inArray, sql } from "drizzle-orm";
import { Router, type IRouter, type Response } from "express";
import {
  campaignApplicationsTable,
  campaignSubmissionsTable,
  campaignsTable,
  creatorProfilesTable,
  db,
  invoicesTable,
  usersTable,
} from "../db/index.ts";
import { asyncHandler } from "../lib/async-handler.ts";
import { requireRole } from "./auth.ts";

const router: IRouter = Router();

router.get(
  "/overview/creator",
  requireRole("CREATOR"),
  asyncHandler(async (_req, res: Response): Promise<void> => {
    const creator = res.locals.authUser as typeof usersTable.$inferSelect;
    const today = new Date().toISOString().slice(0, 10);

    const [
      [{ openCampaigns }],
      [{ totalApplications }],
      [{ activeProjects }],
      [{ pendingInvoicesCount, pendingAmount }],
      [{ paidInvoicesCount, paidAmount }],
    ] = await Promise.all([
      db
        .select({ openCampaigns: count() })
        .from(campaignsTable)
        .where(
          and(
            eq(campaignsTable.status, "PUBLISHED"),
            gte(campaignsTable.deadline, today),
          ),
        ),
      db
        .select({ totalApplications: count() })
        .from(campaignApplicationsTable)
        .where(eq(campaignApplicationsTable.creatorId, creator.id)),
      db
        .select({ activeProjects: count() })
        .from(campaignApplicationsTable)
        .where(
          and(
            eq(campaignApplicationsTable.creatorId, creator.id),
            inArray(campaignApplicationsTable.status, [
              "ACCEPTED",
              "IN_PROGRESS",
              "SUBMITTED",
              "SUBMISSION_ACCEPTED",
              "WINNER",
            ]),
          ),
        ),
      db
        .select({
          pendingInvoicesCount: count(),
          pendingAmount: sql<string>`COALESCE(SUM(${invoicesTable.amount}), 0)`,
        })
        .from(invoicesTable)
        .where(
          and(
            eq(invoicesTable.creatorId, creator.id),
            eq(invoicesTable.status, "PENDING"),
          ),
        ),
      db
        .select({
          paidInvoicesCount: count(),
          paidAmount: sql<string>`COALESCE(SUM(${invoicesTable.amount}), 0)`,
        })
        .from(invoicesTable)
        .where(
          and(
            eq(invoicesTable.creatorId, creator.id),
            eq(invoicesTable.status, "PAID"),
          ),
        ),
    ]);

    res.json({
      openCampaigns,
      totalApplications,
      activeProjects,
      pendingInvoicesCount,
      pendingAmount: Number(pendingAmount),
      paidInvoicesCount,
      paidAmount: Number(paidAmount),
    });
  }),
);

router.get(
  "/overview/admin",
  requireRole("ADMIN"),
  asyncHandler(async (_req, res: Response): Promise<void> => {
    const [
      [{ pendingCreators }],
      [{ approvedCreators }],
      [{ publishedCampaigns }],
      [{ pendingApplications }],
      [{ pendingSubmissions }],
      [{ pendingInvoicesCount, pendingPayoutAmount }],
      [{ paidInvoicesCount, paidPayoutAmount }],
    ] = await Promise.all([
      db
        .select({ pendingCreators: count() })
        .from(creatorProfilesTable)
        .where(eq(creatorProfilesTable.approvalStatus, "PENDING_APPROVAL")),
      db
        .select({ approvedCreators: count() })
        .from(creatorProfilesTable)
        .where(eq(creatorProfilesTable.approvalStatus, "APPROVED")),
      db
        .select({ publishedCampaigns: count() })
        .from(campaignsTable)
        .where(eq(campaignsTable.status, "PUBLISHED")),
      db
        .select({ pendingApplications: count() })
        .from(campaignApplicationsTable)
        .where(eq(campaignApplicationsTable.status, "UNDER_REVIEW")),
      db
        .select({ pendingSubmissions: count() })
        .from(campaignSubmissionsTable)
        .where(eq(campaignSubmissionsTable.status, "SUBMITTED")),
      db
        .select({
          pendingInvoicesCount: count(),
          pendingPayoutAmount: sql<string>`COALESCE(SUM(${invoicesTable.amount}), 0)`,
        })
        .from(invoicesTable)
        .where(eq(invoicesTable.status, "PENDING")),
      db
        .select({
          paidInvoicesCount: count(),
          paidPayoutAmount: sql<string>`COALESCE(SUM(${invoicesTable.amount}), 0)`,
        })
        .from(invoicesTable)
        .where(eq(invoicesTable.status, "PAID")),
    ]);

    res.json({
      pendingCreators,
      approvedCreators,
      publishedCampaigns,
      pendingApplications,
      pendingSubmissions,
      pendingInvoicesCount,
      pendingPayoutAmount: Number(pendingPayoutAmount),
      paidInvoicesCount,
      paidPayoutAmount: Number(paidPayoutAmount),
    });
  }),
);

export default router;
