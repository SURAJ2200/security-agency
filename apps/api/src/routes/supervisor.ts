import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import { attachSupervisorScope } from "../middleware/supervisor-scope.js";
import { supervisorFoundationRoutes } from "./supervisor/foundation.js";
import { supervisorWorkforceShiftRoutes } from "./supervisor/sites-workforce-shifts.js";
import { supervisorAttendanceLeaveRoutes } from "./supervisor/attendance-leave.js";
import { supervisorReplacementRoutes } from "./supervisor/replacements.js";
import { supervisorOperationRoutes } from "./supervisor/operations.js";
import { supervisorIncidentReportRoutes } from "./supervisor/incidents-reports.js";

export const supervisorRoutes = new Hono();

supervisorRoutes.use("*", requireAuth, attachSupervisorScope);

supervisorRoutes.route("/", supervisorFoundationRoutes);
supervisorRoutes.route("/", supervisorWorkforceShiftRoutes);
supervisorRoutes.route("/", supervisorAttendanceLeaveRoutes);
supervisorRoutes.route("/", supervisorReplacementRoutes);
supervisorRoutes.route("/", supervisorOperationRoutes);
supervisorRoutes.route("/", supervisorIncidentReportRoutes);
