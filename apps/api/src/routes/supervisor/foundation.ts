import { Hono } from "hono";
import { db, id, nowIso } from "../../db/index.js";
import { sqlInClause } from "../../middleware/supervisor-scope.js";
import { auditExtended } from "../../services/audit.js";
import { computeSiteOperationalMetrics, resolveSiteScopeIds } from "./helpers.js";

export const supervisorFoundationRoutes = new Hono();

// Coalesce simultaneous dashboard reads without caching authorization.
const dashboardInFlight = new Map<string, Promise<Record<string, unknown>>>();

async function coalesceDashboard(
  key: string,
  load: () => Promise<Record<string, unknown>>
): Promise<Record<string, unknown>> {
  const existing = dashboardInFlight.get(key);
  if (existing) return existing;

  if (dashboardInFlight.size >= 256) return load();

  const pending = load();
  dashboardInFlight.set(key, pending);

  try {
    return await pending;
  } finally {
    if (dashboardInFlight.get(key) === pending) {
      dashboardInFlight.delete(key);
    }
  }
}

supervisorFoundationRoutes.get("/session", async (c) => {
  const ctx = c.get("supervisorCtx");
  const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
  const siteSql = ctx.authorizedSiteIds.length > 0
    ? `(SELECT COALESCE(json_agg(q ORDER BY q.name), '[]'::json)
        FROM (
          SELECT s.id, s.site_code, s.name, s.city, s.state,
                 s.status, cl.name as client_name
          FROM client_sites s
          JOIN clients cl ON cl.id = s.client_id
          WHERE s.id IN ${clause}
        ) q)`
    : "'[]'::json";

  const session = await db.prepare(`
    SELECT
      ${siteSql} AS sites,
      (
        SELECT row_to_json(q)
        FROM (
          SELECT e.id, e.employee_code, e.full_name,
                 e.designation, e.photo_url, e.phone, e.status,
                 b.name as branch_name, b.phone as branch_phone
          FROM employees e
          LEFT JOIN branches b
            ON b.id = COALESCE(e.branch_id, ?)
          WHERE e.id = ?
        ) q
      ) AS employee
  `).get(
    ...(ctx.authorizedSiteIds.length > 0 ? params : []),
    ctx.user.branch_id || null,
    ctx.supervisorEmployeeId || null
  );

  if (!session) throw new Error("Supervisor session unavailable");

  const sites = session.sites ?? [];
  const emp = session.employee ?? null;

  return c.json({
    user: {
      id: ctx.user.id,
      email: ctx.user.email,
      fullName: ctx.user.full_name,
      role: ctx.user.role,
      locale: ctx.user.locale || "en",
      employeeId: ctx.supervisorEmployeeId,
    },
    employee: emp,
    sites,
    permissions: ctx.permissions,
    canSwitchToEmployee: ctx.canSwitchToEmployee,
  });
});

supervisorFoundationRoutes.get("/dashboard", async (c) => {
  const ctx = c.get("supervisorCtx");
  const requestedSite = c.req.query("siteId");
  if (requestedSite && requestedSite !== "all" && !ctx.authorizedSiteIds.includes(requestedSite)) {
    return c.json({ error: "Forbidden: site outside assigned supervisor scope" }, 403);
  }

  const scopedSiteIds = resolveSiteScopeIds(ctx, requestedSite);
  const today = new Date().toISOString().slice(0, 10);
  const cacheKey = JSON.stringify([
    ctx.user.organization_id,
    ctx.user.id,
    ctx.user.branch_id,
    ctx.user.role,
    today,
    [...scopedSiteIds].sort(),
    [...ctx.authorizedSiteIds].sort(),
    [...ctx.permissions].sort()
  ]);

  const result = await coalesceDashboard(cacheKey, async () => {
  const metrics = await computeSiteOperationalMetrics(
    scopedSiteIds,
    today,
    ctx.isOpsOrAdmin ? null : ctx.supervisorEmployeeId,
  );
  const { clause, params } = sqlInClause(scopedSiteIds);

  const sitesSql = scopedSiteIds.length > 0
    ? `(SELECT COALESCE(json_agg(q ORDER BY q.name), '[]'::json) FROM (SELECT s.id, s.site_code, s.name, s.address, s.city, s.state, s.status,
                    s.required_guards, cl.name as client_name,
                    (SELECT COUNT(DISTINCT d.employee_id) FROM deployments d WHERE d.site_id = s.id AND d.status = 'active') as assigned_count,
                    (SELECT COUNT(DISTINCT a.employee_id) FROM attendance a WHERE a.site_id = s.id AND a.type = 'check_in' AND substr(a.recorded_at, 1, 10) = ?
                       AND NOT EXISTS (SELECT 1 FROM attendance co WHERE co.employee_id = a.employee_id AND co.site_id = a.site_id AND co.type = 'check_out' AND NULLIF(co.recorded_at, '')::timestamptz >= NULLIF(a.recorded_at, '')::timestamptz)
                    ) as on_duty_count,
                    (SELECT COUNT(*) FROM incidents i WHERE i.site_id = s.id AND i.status NOT IN ('resolved', 'closed')) as open_incidents
             FROM client_sites s
             JOIN clients cl ON cl.id = s.client_id
             WHERE s.id IN ${clause}
             ORDER BY s.name) q)`
    : "'[]'::json";

  const upcomingShiftsSql = scopedSiteIds.length > 0
    ? `(SELECT COALESCE(json_agg(q ORDER BY q.shift_date ASC, q.start_time ASC), '[]'::json) FROM (SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, sh.status, sh.uncovered,
                    s.id as site_id, s.name as site_name,
                    e.id as employee_id, e.full_name as employee_name, e.employee_code
             FROM shifts sh
             JOIN client_sites s ON s.id = sh.site_id
             LEFT JOIN employees e ON e.id = sh.employee_id
             WHERE sh.site_id IN ${clause} AND sh.shift_date >= ? AND sh.status != 'cancelled'
             ORDER BY sh.shift_date ASC, sh.start_time ASC LIMIT 10) q)`
    : "'[]'::json";

  const recentIncidentsSql = scopedSiteIds.length > 0
    ? `(SELECT COALESCE(json_agg(q ORDER BY q.created_at DESC), '[]'::json) FROM (SELECT i.id, i.incident_code, i.site_id, s.name as site_name, i.category, i.severity, i.status, i.is_emergency, i.acknowledged_at, i.created_at
             FROM incidents i
             JOIN client_sites s ON s.id = i.site_id
             WHERE i.site_id IN ${clause}
             ORDER BY i.created_at DESC LIMIT 8) q)`
    : "'[]'::json";

  const dailyReportStatusSql = scopedSiteIds.length > 0
    ? `(SELECT COALESCE(json_agg(q ORDER BY q.site_name), '[]'::json) FROM (SELECT dsr.site_id, s.name as site_name, dsr.id as report_id, dsr.status, dsr.submitted_at
             FROM client_sites s
             LEFT JOIN daily_site_reports dsr ON dsr.site_id = s.id AND dsr.report_date = ? AND dsr.supervisor_user_id = ?
             WHERE s.id IN ${clause}
             ORDER BY s.name) q)`
    : "'[]'::json";

  const dashboard = await db.prepare(`
  SELECT
    ${sitesSql} AS "sites",
    ${upcomingShiftsSql} AS "upcomingShifts",
    ${recentIncidentsSql} AS "recentIncidents",
    ${dailyReportStatusSql} AS "dailyReportStatus",
    (SELECT COALESCE(json_agg(q ORDER BY q.created_at DESC), '[]'::json) FROM (SELECT id, title, body, category, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 6) q) AS "notifications",
    (SELECT COALESCE(json_agg(q ORDER BY q.full_name), '[]'::json) FROM (SELECT id, full_name, email, phone, role FROM users WHERE organization_id = ?
      AND role IN ('operations_manager', 'branch_admin')
      AND is_active = 1 ORDER BY full_name LIMIT 5) q) AS "opsManagers"
  `).get(
    ...(scopedSiteIds.length > 0 ? [today, ...params] : []),
    ...(scopedSiteIds.length > 0 ? [...params, today] : []),
    ...(scopedSiteIds.length > 0 ? [...params] : []),
    ...(scopedSiteIds.length > 0 ? [today, ctx.user.id, ...params] : []),
    ctx.user.id,
    ctx.user.organization_id
  );

  if (!dashboard) throw new Error("Supervisor dashboard unavailable");

  const sites = dashboard.sites ?? [];
  const upcomingShifts = dashboard.upcomingShifts ?? [];
  const recentIncidents = dashboard.recentIncidents ?? [];
  const dailyReportStatus = dashboard.dailyReportStatus ?? [];
  const notifications = dashboard.notifications ?? [];
  const opsManagers = dashboard.opsManagers ?? [];

  return {
    today,
    emptyState: ctx.authorizedSiteIds.length === 0,
    metrics,
    sites,
    upcomingShifts,
    recentIncidents,
    dailyReportStatus,
    notifications,
    opsManagers,
  };
  });

  return c.json(result);
});

supervisorFoundationRoutes.get("/profile", async (c) => {
  const ctx = c.get("supervisorCtx");
  const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
  const employee = ctx.supervisorEmployeeId
    ? await db
        .prepare(
          `SELECT e.id, e.employee_code, e.full_name, e.designation, e.phone, e.photo_url, e.status, e.hire_date,
                  b.name as branch_name, b.phone as branch_phone, b.city as branch_city,
                  mgr.full_name as reporting_manager_name, mgr.email as reporting_manager_email, mgr.phone as reporting_manager_phone
           FROM employees e
           LEFT JOIN branches b ON b.id = COALESCE(e.branch_id, ?)
           LEFT JOIN users mgr ON mgr.id = COALESCE(e.reporting_manager_id, ?)
           WHERE e.id = ?`,
        )
        .get(ctx.user.branch_id || null, ctx.user.reporting_manager_id || null, ctx.supervisorEmployeeId)
    : null;

  const assignedSites =
    ctx.authorizedSiteIds.length > 0
      ? await db
          .prepare(
            `SELECT s.id, s.site_code, s.name, s.address, s.city, cl.name as client_name, s.status
             FROM client_sites s
             JOIN clients cl ON cl.id = s.client_id
             WHERE s.id IN ${clause}
             ORDER BY s.name`,
          )
          .all(...params)
      : [];

  const prefs = await db
    .prepare(`SELECT * FROM supervisor_notification_preferences WHERE user_id = ?`)
    .get(ctx.user.id) || {
    in_app: 1,
    email: 1,
    sms: 0,
    push: 1,
    daily_report_reminder: 1,
    date_format: "dd/MM/yyyy",
    theme: "light",
  };

  const opsContacts = await db
    .prepare(`SELECT id, full_name, email, phone, role
      FROM users WHERE organization_id = ?
      AND role IN ('operations_manager', 'branch_admin')
      AND is_active = 1 LIMIT 5`)
    .all(ctx.user.organization_id);

  const changeRequests = ctx.supervisorEmployeeId
    ? await db
        .prepare(`SELECT id, requested_fields_json, reason, status, created_at FROM employee_profile_change_requests WHERE employee_id = ? ORDER BY created_at DESC LIMIT 10`)
        .all(ctx.supervisorEmployeeId)
    : [];

  return c.json({
    user: {
      id: ctx.user.id,
      email: ctx.user.email,
      full_name: ctx.user.full_name,
      phone: ctx.user.phone,
      role: ctx.user.role,
      locale: ctx.user.locale || "en",
      is_active: ctx.user.is_active === 1,
    },
    employee,
    assignedSites,
    preferences: prefs,
    opsContacts,
    changeRequests,
    canSwitchToEmployee: ctx.canSwitchToEmployee,
  });
});

supervisorFoundationRoutes.post("/profile/change-requests", async (c) => {
  const ctx = c.get("supervisorCtx");
  const body = (await c.req.json().catch(() => ({}))) as { phone?: string; email?: string; reason?: string };
  if (!body.phone && !body.email) return c.json({ error: "Provide updated phone or email" }, 400);
  if (!ctx.supervisorEmployeeId) return c.json({ error: "Supervisor employee record required" }, 400);

  const reqId = id("epcr_");
  await db.prepare(
    `INSERT INTO employee_profile_change_requests (id, employee_id, user_id, requested_fields_json, reason, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
  ).run(reqId, ctx.supervisorEmployeeId, ctx.user.id, JSON.stringify({ phone: body.phone, email: body.email }), body.reason || "Supervisor contact update request");

  return c.json({ id: reqId, status: "pending" }, 201);
});

supervisorFoundationRoutes.patch("/preferences", async (c) => {
  const ctx = c.get("supervisorCtx");
  const body = (await c.req.json().catch(() => ({}))) as {
    locale?: "en" | "hi";
    in_app?: boolean;
    email?: boolean;
    sms?: boolean;
    push?: boolean;
    daily_report_reminder?: boolean;
    theme?: "light" | "dark";
  };

  if (body.locale && ["en", "hi"].includes(body.locale)) {
    await db.prepare(`UPDATE users SET locale = ? WHERE id = ?`).run(body.locale, ctx.user.id);
  }

  await db.prepare(
    `INSERT INTO supervisor_notification_preferences (user_id, in_app, email, sms, push, daily_report_reminder, theme, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       in_app = COALESCE(?, supervisor_notification_preferences.in_app),
       email = COALESCE(?, supervisor_notification_preferences.email),
       sms = COALESCE(?, supervisor_notification_preferences.sms),
       push = COALESCE(?, supervisor_notification_preferences.push),
       daily_report_reminder = COALESCE(?, supervisor_notification_preferences.daily_report_reminder),
       theme = COALESCE(?, supervisor_notification_preferences.theme),
       updated_at = excluded.updated_at`,
  ).run(
    ctx.user.id,
    body.in_app === false ? 0 : 1,
    body.email === false ? 0 : 1,
    body.sms === true ? 1 : 0,
    body.push === false ? 0 : 1,
    body.daily_report_reminder === false ? 0 : 1,
    body.theme || "light",
    nowIso(),
    typeof body.in_app === "boolean" ? (body.in_app ? 1 : 0) : null,
    typeof body.email === "boolean" ? (body.email ? 1 : 0) : null,
    typeof body.sms === "boolean" ? (body.sms ? 1 : 0) : null,
    typeof body.push === "boolean" ? (body.push ? 1 : 0) : null,
    typeof body.daily_report_reminder === "boolean" ? (body.daily_report_reminder ? 1 : 0) : null,
    body.theme || null,
  );

  return c.json({ ok: true });
});

supervisorFoundationRoutes.get("/notifications", async (c) => {
  const ctx = c.get("supervisorCtx");
  const rows = await db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`)
    .all(ctx.user.id) as Array<Record<string, unknown>>;
  return c.json({
    notifications: rows.map((r) => ({ ...r, meta: JSON.parse(String(r.meta || "{}")) })),
  });
});

supervisorFoundationRoutes.patch("/notifications/:id/read", async (c) => {
  const ctx = c.get("supervisorCtx");
  const res = await db
    .prepare(`UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?`)
    .run(nowIso(), c.req.param("id"), ctx.user.id);
  if (res.changes === 0) return c.json({ error: "Notification not found" }, 404);
  return c.json({ ok: true });
});

supervisorFoundationRoutes.post("/notifications/:id/acknowledge", async (c) => {
  const ctx = c.get("supervisorCtx");
  const now = nowIso();
  const res = await db
    .prepare(`UPDATE notifications SET acknowledged_at = COALESCE(acknowledged_at, ?), read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?`)
    .run(now, now, c.req.param("id"), ctx.user.id);
  if (res.changes === 0) return c.json({ error: "Notification not found" }, 404);
  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_notification_acknowledged",
    entityType: "notification",
    entityId: c.req.param("id"),
  });
  return c.json({ ok: true });
});

supervisorFoundationRoutes.post("/notifications/read-all", async (c) => {
  const ctx = c.get("supervisorCtx");
  await db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`).run(nowIso(), ctx.user.id);
  return c.json({ ok: true });
});
