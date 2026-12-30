import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { initSchema, pool, verifyDatabasePrepared } from "./db/index.js";
import { seedIfEmpty } from "./db/seed.js";
import { seedFoundationData } from "./db/seed-foundation.js";
import { ensureCmsContentSyncedOnce } from "./db/sync-cms-content.js";
import {
  rateLimit,
  postgresRateCounter, redisRateCounter
} from "./middleware/rate-limit.js";
import { requireAuthByDefault } from "./middleware/require-auth-default.js";
import { maintenanceGate } from "./middleware/maintenance.js";
import { getMaintenanceSettings } from "./services/maintenance.js";
import { adminRoutes } from "./routes/admin.js";
import { attendanceRoutes } from "./routes/attendance.js";
import { authRoutes } from "./routes/auth.js";
import { clientRoutes } from "./routes/clients.js";
import { cmsRoutes } from "./routes/cms.js";
import { cmsAdminRoutes, commAdminRoutes } from "./routes/cms-comm-admin.js";
import { commandRoutes, reportsAdminRoutes } from "./routes/command-reports.js";
import { cronRoutes } from "./routes/cron.js";
import { crmRoutes } from "./routes/crm.js";
import { emailAdminRoutes } from "./routes/email-admin.js";
import { siteUpdateRoutes } from "./routes/site-updates.js";
import { deploymentRoutes, rosterRoutes } from "./routes/deployments.js";
import { deploymentRequestRoutes } from "./routes/deployment-requests.js";
import { employeeRoutes } from "./routes/employees.js";
import { employeePortalRoutes } from "./routes/employee-portal.js";
import { rbacAdminRoutes } from "./routes/rbac-admin.js";
import { ensureDefaultRbacRoles } from "./services/rbac.js";
import { financeRoutes } from "./routes/finance.js";
import { hrAdminRoutes } from "./routes/hr-admin.js";
import { complianceAdminRoutes, inventoryAdminRoutes } from "./routes/inventory-compliance.js";
import { incidentRoutes } from "./routes/incidents.js";
import { leadRoutes } from "./routes/leads.js";
import { leaveRoutes } from "./routes/leave.js";
import { notificationRoutes } from "./routes/notifications.js";
import { operationsAdminRoutes } from "./routes/operations-admin.js";
import { organizationRoutes } from "./routes/organization.js";
import { payrollRoutes } from "./routes/payroll.js";
import { publicRoutes } from "./routes/public.js";
import { recruitmentRoutes } from "./routes/recruitment.js";
import { replacementRoutes } from "./routes/replacements.js";
import { reportRoutes } from "./routes/reports.js";
import { supervisorRoutes } from "./routes/supervisor.js";
import { uploadRoutes } from "./routes/uploads.js";

let initPromise: Promise<void> | null = null;

async function ensureAppInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      if (process.env.SENTRICORE_DB_INIT_MODE === "external") {
        // Verify database preparation before serving requests.
        await verifyDatabasePrepared();
        return;
      }

      // Preserve existing initialization for local development
      // and deployments that have not migrated yet.
      await initSchema();
      await seedIfEmpty();
      await seedFoundationData();
      await ensureDefaultRbacRoles();
      await ensureCmsContentSyncedOnce();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

const allowedOrigins = new Set(
  [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    process.env.WEB_ORIGIN,
    process.env.FRONTEND_URL,
  ].filter((v): v is string => Boolean(v)),
);

export const app = new Hono().basePath("/api");

if (process.env.NODE_ENV !== "test") {
  app.use("*", logger());
}
app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return "*";
      if (allowedOrigins.has(origin) || origin.endsWith(".vercel.app")) {
        return origin;
      }
      return allowedOrigins.values().next().value ?? "http://localhost:5173";
    },
    allowHeaders: ["Content-Type", "Authorization", "x-client-id"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);
app.use("*", async (c, next) => {
  const path = c.req.path;
  if (path === "/api/public/robots.txt") {
    await next();
    return;
  }
  if (path === "/api/public/sitemap.xml" || path === "/api/public/page-html") {
    await ensureAppInitialized().catch(() => undefined);
    await next();
    return;
  }
  await ensureAppInitialized();
  await next();
});
const sharedCounter =
  process.env.SENTRICORE_RATE_LIMIT_STORE === "redis" ? redisRateCounter :
  process.env.SENTRICORE_RATE_LIMIT_STORE === "postgres" ||
  (process.env.NODE_ENV === "production" &&
   process.env.SENTRICORE_RATE_LIMIT_STORE !== "memory") ||
  (process.env.VERCEL === "1" &&
   process.env.SENTRICORE_RATE_LIMIT_STORE !== "memory")
    ? postgresRateCounter
    : undefined;

const publicRateLimit = rateLimit({
  namespace: "public",
  sharedCounter,
  limit: 300,
  windowMs: 60_000,
  scope: "ip",
});

const authenticatedUserRateLimit = rateLimit({
  namespace: "authenticated",
  sharedCounter,
  limit: 300,
  windowMs: 60_000,
  scope: "user",
});

const invalidSessionRateLimit = rateLimit({
  namespace: "invalid-session",
  sharedCounter,
  limit: 300,
  windowMs: 60_000,
  scope: "ip",
});

app.use("*", async (c, next) => {
  const sensitive = c.req.path.startsWith("/api/auth/");
  const authorization = c.req.header("Authorization");

  if (sensitive || !authorization) {
    return publicRateLimit(c, next);
  }

  await next();
});

app.use("*", async (c, next) => {
  const response = await requireAuthByDefault(c, next);

  if (response instanceof Response && response.status === 401) {
    return invalidSessionRateLimit(c, async () => {
      c.res = response;
    });
  }

  return response;
});

// Maintenance Mode enforcement (backend): when enabled, everything except
// the allowlist (health, SEO files, auth recovery, maintenance settings)
// and Super Admins is blocked with HTTP 503 + Retry-After. Registered
// after the auth gate so protected routes already carry the session user.
app.use("*", maintenanceGate);

app.use("*", async (c, next) => {
  if (c.get("user")?.id) {
    return authenticatedUserRateLimit(c, next);
  }

  if (
    c.req.header("Authorization") &&
    !c.req.path.startsWith("/api/auth/")
  ) {
    return publicRateLimit(c, next);
  }

  await next();
});

app.get("/health", async (c) => {
  await pool.query("SELECT 1");
  const maintenance = await getMaintenanceSettings();
  return c.json({
    ok: true,
    service: "sentricore-api",
    database: "postgresql",
    maintenance: maintenance.enabled,
    time: new Date().toISOString(),
  });
});

app.route("/auth", authRoutes);
app.route("/cms", cmsRoutes);
app.route("/cms/admin", cmsAdminRoutes);
app.route("/communications/admin", commAdminRoutes);
app.route("/leads", leadRoutes);
app.route("/deployment-requests", deploymentRequestRoutes);
app.route("/crm", crmRoutes);
app.route("/clients", clientRoutes);
app.route("/client", clientRoutes);
app.route("/employees", employeeRoutes);
app.route("/recruitment", recruitmentRoutes);
app.route("/deployments", deploymentRoutes);
app.route("/rosters", rosterRoutes);
app.route("/attendance", attendanceRoutes);
app.route("/leave", leaveRoutes);
app.route("/hr/admin", hrAdminRoutes);
app.route("/inventory/admin", inventoryAdminRoutes);
app.route("/compliance/admin", complianceAdminRoutes);
app.route("/replacements", replacementRoutes);
app.route("/incidents", incidentRoutes);
app.route("/operations/admin", operationsAdminRoutes);
app.route("/supervisor", supervisorRoutes);
app.route("/payroll", payrollRoutes);
app.route("/cron", cronRoutes);
app.route("/finance", financeRoutes);
app.route("/admin/rbac", rbacAdminRoutes);
app.route("/employee", employeePortalRoutes);
app.route("/admin", adminRoutes);
app.route("/notifications", notificationRoutes);
app.route("/email", emailAdminRoutes);
app.route("/site-updates", siteUpdateRoutes);
app.route("/reports", reportRoutes);
app.route("/command", commandRoutes);
app.route("/reports/admin", reportsAdminRoutes);
app.route("/public", publicRoutes);
app.route("/uploads", uploadRoutes);
app.route("/", organizationRoutes);

export default app;
