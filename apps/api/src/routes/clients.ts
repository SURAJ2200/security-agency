import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import { clientAdminRoutes } from "./clients-admin.js";
import { clientStage1Routes } from "./client/stage1-foundation.js";
import { clientStage2Routes } from "./client/stage2-commercial.js";
import { clientStage3Routes } from "./client/stage3-workforce.js";
import { clientStage4Routes } from "./client/stage4-attendance-services.js";
import { clientStage5Routes } from "./client/stage5-operations-incidents.js";
import { clientStage6Routes } from "./client/stage6-billing-documents.js";
import { clientStage7Routes } from "./client/stage7-support-notifications.js";
import { clientStage8Routes } from "./client/stage8-dashboard-reports.js";

export const clientRoutes = new Hono();

clientRoutes.use("*", requireAuth);
clientRoutes.route("/admin", clientAdminRoutes);
clientRoutes.route("/", clientStage1Routes);
clientRoutes.route("/", clientStage2Routes);
clientRoutes.route("/", clientStage3Routes);
clientRoutes.route("/", clientStage4Routes);
clientRoutes.route("/", clientStage5Routes);
clientRoutes.route("/", clientStage6Routes);
clientRoutes.route("/", clientStage7Routes);
clientRoutes.route("/", clientStage8Routes);
