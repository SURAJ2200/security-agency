import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import { attachSupervisorScope } from "../middleware/supervisor-scope.js";
import { supervisorStage1Routes } from "./supervisor/stage1-foundation.js";
import { supervisorStage2Routes } from "./supervisor/stage2-sites-workforce-shifts.js";
import { supervisorStage3Routes } from "./supervisor/stage3-attendance-leave.js";
import { supervisorStage4Routes } from "./supervisor/stage4-replacements.js";
import { supervisorStage5Routes } from "./supervisor/stage5-operations.js";
import { supervisorStage6Routes } from "./supervisor/stage6-incidents-reports.js";

export const supervisorRoutes = new Hono();

supervisorRoutes.use("*", requireAuth, attachSupervisorScope);

supervisorRoutes.route("/", supervisorStage1Routes);
supervisorRoutes.route("/", supervisorStage2Routes);
supervisorRoutes.route("/", supervisorStage3Routes);
supervisorRoutes.route("/", supervisorStage4Routes);
supervisorRoutes.route("/", supervisorStage5Routes);
supervisorRoutes.route("/", supervisorStage6Routes);
