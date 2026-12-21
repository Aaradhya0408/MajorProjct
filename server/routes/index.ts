import { Router, type IRouter } from "express";
import adminApplicationsRouter from "./admin-applications.ts";
import adminCampaignsRouter from "./admin-campaigns.ts";
import adminEmailRouter from "./admin-email.ts";
import adminSubmissionsRouter from "./admin-submissions.ts";
import authRouter from "./auth.ts";
import creatorApplicationsRouter from "./creator-applications.ts";
import creatorCampaignsRouter from "./creator-campaigns.ts";
import creatorProfilesRouter from "./creator-profiles.ts";
import creatorSubmissionsRouter from "./creator-submissions.ts";
import healthRouter from "./health.ts";
import invoicesRouter from "./invoices.ts";
import overviewRouter from "./overview.ts";
import storageRouter from "./storage.ts";

const router: IRouter = Router();

router.use(healthRouter);
router.use(storageRouter);
router.use(authRouter);
router.use(overviewRouter);
router.use(creatorProfilesRouter);
router.use(adminCampaignsRouter);
router.use(creatorCampaignsRouter);
router.use(creatorApplicationsRouter);
router.use(adminApplicationsRouter);
router.use(creatorSubmissionsRouter);
router.use(adminSubmissionsRouter);
router.use(invoicesRouter);
router.use(adminEmailRouter);

export default router;
