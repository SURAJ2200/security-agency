import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import { clientAdminRoutes } from "./clients-admin.js";
import { clientFoundationRoutes } from "./client/foundation.js";
import { clientCommercialRoutes } from "./client/commercial.js";
import { clientWorkforceRoutes } from "./client/workforce.js";
import { clientAttendanceServiceRoutes } from "./client/attendance-services.js";
import { clientOperationsIncidentRoutes } from "./client/operations-incidents.js";
import { clientBillingDocumentRoutes } from "./client/billing-documents.js";
import { clientSupportNotificationRoutes } from "./client/support-notifications.js";
import { clientDashboardReportRoutes } from "./client/dashboard-reports.js";

export const clientRoutes = new Hono();

clientRoutes.use("*", requireAuth);
clientRoutes.route("/admin", clientAdminRoutes);
clientRoutes.route("/", clientFoundationRoutes);
clientRoutes.route("/", clientCommercialRoutes);
clientRoutes.route("/", clientWorkforceRoutes);
clientRoutes.route("/", clientAttendanceServiceRoutes);
clientRoutes.route("/", clientOperationsIncidentRoutes);
clientRoutes.route("/", clientBillingDocumentRoutes);
clientRoutes.route("/", clientSupportNotificationRoutes);
clientRoutes.route("/", clientDashboardReportRoutes);
