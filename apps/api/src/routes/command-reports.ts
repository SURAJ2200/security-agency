import { Hono } from "hono";
import { db, id } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission, isOrgWideUser } from "../middleware/auth.js";

export const commandRoutes = new Hono();
export const reportsAdminRoutes = new Hono();

commandRoutes.use("*", requireAuth, requireAdmin);
reportsAdminRoutes.use("*", requireAuth, requireAdmin);

// Short-lived aggregate cache; authorization is checked before every lookup.
// Never cache sessions, permissions, errors or branch-scoped responses.
type OverviewRow = Record<string, unknown>;
const overviewCache = new Map<string, { expires: number; value: Promise<OverviewRow | undefined> }>();
async function loadOverview(org: string, branch: string | null, today: string, tomorrow: string) {
  return db.prepare(`
WITH scope AS (SELECT ?::text AS org, ?::text AS branch, ?::text AS day_start, ?::text AS day_end),
scoped_employees AS (SELECT e.* FROM employees e, scope x WHERE e.organization_id=x.org AND (x.branch IS NULL OR e.branch_id=x.branch)),
scoped_clients AS (SELECT c.* FROM clients c, scope x WHERE c.organization_id=x.org AND (x.branch IS NULL OR c.branch_id=x.branch)),
scoped_client_sites AS (SELECT s.* FROM client_sites s JOIN clients c ON c.id=s.client_id CROSS JOIN scope x WHERE c.organization_id=x.org AND (x.branch IS NULL OR s.branch_id=x.branch)),
scoped_contracts AS (SELECT c.* FROM contracts c JOIN scoped_clients cl ON cl.id=c.client_id),
scoped_deployments AS (SELECT d.* FROM deployments d JOIN scoped_employees e ON e.id=d.employee_id JOIN scoped_client_sites s ON s.id=d.site_id),
scoped_attendance AS (SELECT a.* FROM attendance a JOIN scoped_employees e ON e.id=a.employee_id JOIN scoped_client_sites s ON s.id=a.site_id CROSS JOIN scope x WHERE a.recorded_at>=x.day_start AND a.recorded_at<x.day_end AND a.type='check_in'),
scoped_shifts AS (SELECT sh.* FROM shifts sh JOIN scoped_client_sites s ON s.id=sh.site_id),
scoped_leave_requests AS (SELECT l.* FROM leave_requests l JOIN scoped_employees e ON e.id=l.employee_id),
scoped_replacement_requests AS (SELECT r.* FROM replacement_requests r JOIN scoped_client_sites s ON s.id=r.site_id),
scoped_incidents AS (SELECT i.* FROM incidents i JOIN scoped_client_sites s ON s.id=i.site_id),
scoped_invoices AS (SELECT i.* FROM invoices i JOIN scoped_clients c ON c.id=i.client_id),
scoped_payments AS (SELECT p.* FROM payments p JOIN scoped_invoices i ON i.id=p.invoice_id),
scoped_payroll_runs AS (SELECT p.* FROM payroll_runs p, scope x WHERE p.organization_id=x.org AND x.branch IS NULL),
scoped_compliance_records AS (SELECT r.* FROM compliance_records r, scope x WHERE r.organization_id=x.org AND x.branch IS NULL),
scoped_branches AS (SELECT b.* FROM branches b, scope x WHERE b.organization_id=x.org AND (x.branch IS NULL OR b.id=x.branch))
SELECT
    (SELECT COUNT(*) as c FROM scoped_employees) AS "totalEmployees",
    (SELECT COUNT(*) as c FROM scoped_employees WHERE status = 'active') AS "activeEmployees",
    (SELECT COUNT(*) as c FROM scoped_employees WHERE status = 'active' AND UPPER(COALESCE(designation, '')) NOT LIKE '%SUPERVISOR%') AS "activeGuards",
    (SELECT COUNT(DISTINCT d.employee_id) as c FROM scoped_deployments d JOIN scoped_employees e ON e.id = d.employee_id WHERE d.status = 'active' AND UPPER(COALESCE(e.designation, '')) NOT LIKE '%SUPERVISOR%') AS "deployedGuards",
    (SELECT COUNT(*) as c FROM scoped_employees WHERE status = 'active' AND UPPER(COALESCE(designation, '')) LIKE '%SUPERVISOR%') AS "activeSupervisors",
    (SELECT COUNT(DISTINCT d.employee_id) as c FROM scoped_deployments d JOIN scoped_employees e ON e.id = d.employee_id WHERE d.status = 'active' AND UPPER(COALESCE(e.designation, '')) LIKE '%SUPERVISOR%') AS "deployedSupervisors",
    (SELECT COUNT(DISTINCT employee_id) as c FROM scoped_deployments WHERE status = 'active') AS "deployedWorkforce",
    (SELECT COUNT(*) as c FROM scoped_clients WHERE status = 'active') AS "activeClients",
    (SELECT COUNT(*) as c FROM scoped_contracts WHERE status IN ('approved','active')) AS "activeContracts",
    (SELECT COUNT(*) as c FROM scoped_client_sites) AS "activeSites",
    (SELECT COUNT(DISTINCT employee_id) as c FROM scoped_attendance WHERE recorded_at >= (SELECT day_start FROM scope) AND recorded_at < (SELECT day_end FROM scope) AND type = 'check_in') AS "guardsOnDuty",
    (SELECT COUNT(*) as c FROM scoped_shifts WHERE uncovered = 1) AS "uncoveredShifts",
    (SELECT COUNT(*) as c FROM scoped_leave_requests WHERE status = 'pending') AS "pendingLeave",
    (SELECT COUNT(*) as c FROM scoped_replacement_requests WHERE status = 'open') AS "pendingReplacements",
    (SELECT COUNT(*) as c FROM scoped_incidents WHERE status NOT IN ('resolved','closed')) AS "openIncidents",
    (SELECT COUNT(*) as c FROM scoped_incidents WHERE severity = 'critical' AND status NOT IN ('resolved','closed')) AS "criticalIncidents",
    (SELECT COALESCE(SUM(amount + gst_amount), 0) as v FROM scoped_invoices) AS "totalInvoiced",
    (SELECT COALESCE(SUM(amount), 0) as v FROM scoped_payments) AS "paymentsReceived",
    (SELECT COALESCE(SUM(total_amount), 0) as v FROM scoped_payroll_runs WHERE status IN ('approved','finalized')) AS "payrollCosts",
    (SELECT COUNT(*) as c FROM scoped_contracts WHERE end_date <= date('now','+60 days') AND status IN ('approved','active')) AS "upcomingRenewals",
    (SELECT COUNT(*) as c FROM scoped_compliance_records WHERE expires_at IS NOT NULL AND expires_at <= date('now','+90 days')) AS "expiringCompliance",
    (SELECT COALESCE(json_agg(q), '[]'::json) FROM (SELECT b.name,
         COUNT(DISTINCT e.id) as employees,
         COUNT(DISTINCT d.id) as deployments
       FROM scoped_branches b
       LEFT JOIN scoped_employees e ON e.branch_id = b.id AND e.status = 'active'
       LEFT JOIN scoped_deployments d ON d.employee_id = e.id AND d.status = 'active'
       GROUP BY b.id, b.name) q) AS "branchPerformance",
    (SELECT COALESCE(json_agg(q), '[]'::json) FROM (SELECT severity, COUNT(*) as count FROM scoped_incidents GROUP BY severity) q) AS "incidentTrends"
  `).get(org, branch, today, tomorrow);
}

commandRoutes.get("/overview", requirePermission("command_center", "view"), async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const wide = await isOrgWideUser(user);
  const branch = wide ? null : user.branch_id;
  if (!wide && !branch) return c.json({ error: "Branch required" }, 403);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const key = JSON.stringify([user.organization_id, today]);
  let overview: OverviewRow | undefined;
  if (user.role === "super_admin" && c.get("access")?.isSuperAdmin && wide) {
    let entry = overviewCache.get(key);
    if (!entry || entry.expires <= Date.now()) {
      if (overviewCache.size >= 128) {
        const oldest = overviewCache.keys().next().value;
        if (oldest !== undefined) overviewCache.delete(oldest);
      }
      const value = loadOverview(user.organization_id, null, today, tomorrow);
      entry = { expires: Date.now() + 5000, value };
      overviewCache.set(key, entry);
      void value.catch(() => { if (overviewCache.get(key)?.value === value) overviewCache.delete(key); });
    }
    overview = await entry.value;
  } else {
    overview = await loadOverview(user.organization_id, branch, today, tomorrow);
  }
  c.header("Cache-Control", "private, no-store");
  if (!overview) throw new Error("Overview unavailable");

  const totalEmployees = Number(overview.totalEmployees ?? 0);
  const activeEmployees = Number(overview.activeEmployees ?? 0);
  const activeGuards = Number(overview.activeGuards ?? 0);
  const deployedGuards = Number(overview.deployedGuards ?? 0);
  const activeSupervisors = Number(overview.activeSupervisors ?? 0);
  const deployedSupervisors = Number(overview.deployedSupervisors ?? 0);
  const deployedWorkforce = Number(overview.deployedWorkforce ?? 0);
  const activeClients = Number(overview.activeClients ?? 0);
  const activeContracts = Number(overview.activeContracts ?? 0);
  const activeSites = Number(overview.activeSites ?? 0);
  const guardsOnDuty = Number(overview.guardsOnDuty ?? 0);
  const uncoveredShifts = Number(overview.uncoveredShifts ?? 0);
  const pendingLeave = Number(overview.pendingLeave ?? 0);
  const pendingReplacements = Number(overview.pendingReplacements ?? 0);
  const openIncidents = Number(overview.openIncidents ?? 0);
  const criticalIncidents = Number(overview.criticalIncidents ?? 0);
  const totalInvoiced = Number(overview.totalInvoiced ?? 0);
  const paymentsReceived = Number(overview.paymentsReceived ?? 0);
  const payrollCosts = Number(overview.payrollCosts ?? 0);
  const upcomingRenewals = Number(overview.upcomingRenewals ?? 0);
  const expiringCompliance = Number(overview.expiringCompliance ?? 0);
  const branchPerformance = overview.branchPerformance ?? [];
  const incidentTrends = overview.incidentTrends ?? [];

  return c.json({
    kpis: {
      totalEmployees,
      activeEmployees,
      activeGuards,
      deployedGuards,
      availableGuards: Math.max(0, activeGuards - deployedGuards),
      activeSupervisors,
      deployedSupervisors,
      availableSupervisors: Math.max(0, activeSupervisors - deployedSupervisors),
      inactiveEmployees: Math.max(0, totalEmployees - activeEmployees),
      availableWorkforce: Math.max(0, activeEmployees - deployedWorkforce),
      deployedWorkforce,
      activeClients,
      activeContracts,
      activeSites,
      guardsOnDuty,
      uncoveredShifts,
      pendingLeave,
      pendingReplacements,
      openIncidents,
      criticalIncidents,
      totalInvoiced,
      paymentsReceived,
      outstandingReceivables: Math.max(0, totalInvoiced - paymentsReceived),
      payrollCosts,
      upcomingRenewals,
      expiringCompliance,
    },
    charts: {
      branchPerformance,
      incidentTrends,
    },
  });
});

commandRoutes.get("/overview/details", requirePermission("command_center", "view"), async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const wide = await isOrgWideUser(user);
  const branch = wide ? null : user.branch_id;
  if (!wide && !branch) return c.json({ error: "Branch required" }, 403);

  const type = c.req.query("type");
  if (type === "guards") {
    const rows = await db
      .prepare(
        `SELECT e.id, e.employee_code, e.full_name, e.designation, e.phone, e.status,
                b.name as branch_name,
                cl.name as assigned_client,
                s.name as assigned_site,
                sup.full_name as supervisor_name,
                CASE WHEN d.shift_start IS NOT NULL THEN d.shift_start || '–' || COALESCE(d.shift_end, '') ELSE NULL END as shift_timing
         FROM employees e
         LEFT JOIN branches b ON b.id = e.branch_id
         LEFT JOIN deployments d ON d.id = (
           SELECT d2.id FROM deployments d2
           WHERE d2.employee_id = e.id AND d2.status = 'active'
           ORDER BY d2.created_at DESC LIMIT 1
         )
         LEFT JOIN client_sites s ON s.id = d.site_id
         LEFT JOIN clients cl ON cl.id = s.client_id
         LEFT JOIN employees sup ON sup.id = d.supervisor_id
         WHERE e.organization_id = ?
           ${branch ? "AND e.branch_id = ?" : ""}
           AND UPPER(COALESCE(e.designation, '')) NOT LIKE '%SUPERVISOR%'
         ORDER BY CASE WHEN e.status = 'active' THEN 0 ELSE 1 END, e.full_name ASC
         LIMIT 250`,
      )
      .all(user.organization_id, ...(branch ? [branch] : []));
    return c.json({ type: "guards", rows });
  }

  if (type === "supervisors") {
    const rows = await db
      .prepare(
        `SELECT e.id, e.employee_code, e.full_name, e.designation, e.phone, e.status,
                b.name as branch_name,
                (SELECT STRING_AGG(DISTINCT s.name, ', ')
                 FROM deployments d
                 JOIN client_sites s ON s.id = d.site_id
                 WHERE (d.employee_id = e.id OR d.supervisor_id = e.id) AND d.status = 'active') as assigned_sites,
                (SELECT COUNT(DISTINCT d.employee_id)
                 FROM deployments d
                 WHERE d.supervisor_id = e.id AND d.status = 'active') as guards_count
         FROM employees e
         LEFT JOIN branches b ON b.id = e.branch_id
         WHERE e.organization_id = ?
           ${branch ? "AND e.branch_id = ?" : ""}
           AND UPPER(COALESCE(e.designation, '')) LIKE '%SUPERVISOR%'
         ORDER BY CASE WHEN e.status = 'active' THEN 0 ELSE 1 END, e.full_name ASC
         LIMIT 250`,
      )
      .all(user.organization_id, ...(branch ? [branch] : []));
    return c.json({ type: "supervisors", rows });
  }

  if (type === "clients") {
    const rows = await db
      .prepare(
        `SELECT cl.id, cl.client_code, cl.name, cl.status,
                (SELECT COUNT(*) FROM client_sites s WHERE s.client_id = cl.id) as sites_count,
                (SELECT COUNT(*) FROM contracts c WHERE c.client_id = cl.id AND c.status IN ('active', 'approved')) as active_contracts,
                (SELECT COUNT(DISTINCT d.employee_id)
                 FROM deployments d
                 JOIN employees e ON e.id = d.employee_id
                 WHERE d.client_id = cl.id AND d.status = 'active'
                   AND UPPER(COALESCE(e.designation, '')) NOT LIKE '%SUPERVISOR%') as assigned_guards,
                (SELECT COUNT(DISTINCT d.employee_id)
                 FROM deployments d
                 JOIN employees e ON e.id = d.employee_id
                 WHERE d.client_id = cl.id AND d.status = 'active'
                   AND UPPER(COALESCE(e.designation, '')) LIKE '%SUPERVISOR%') as assigned_supervisors
         FROM clients cl
         WHERE cl.organization_id = ?
           ${branch ? "AND cl.branch_id = ?" : ""}
         ORDER BY CASE WHEN cl.status = 'active' THEN 0 ELSE 1 END, cl.name ASC
         LIMIT 250`,
      )
      .all(user.organization_id, ...(branch ? [branch] : []));
    return c.json({ type: "clients", rows });
  }

  return c.json({ error: "Invalid detail type; expected guards, supervisors, or clients" }, 400);
});

commandRoutes.get("/live", requirePermission("command_center", "view"), async (c) => {
  const activeShifts = await db
    .prepare(
      `SELECT sh.*, s.name as site_name, e.full_name as employee_name
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       ORDER BY sh.shift_date DESC LIMIT 25`,
    )
    .all();
  const openIncidents = await db
    .prepare(
      `SELECT i.*, s.name as site_name FROM incidents i JOIN client_sites s ON s.id = i.site_id WHERE i.status NOT IN ('resolved','closed') ORDER BY i.created_at DESC LIMIT 20`,
    )
    .all();
  return c.json({ activeShifts, openIncidents });
});

commandRoutes.get("/tasks", requirePermission("command_center", "view"), async (c) => {
  const tasks = await db
    .prepare(
      `SELECT t.*, u.full_name as assigned_to_name
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assigned_to
       ORDER BY t.created_at DESC`,
    )
    .all();
  return c.json({ tasks });
});

commandRoutes.post("/tasks", requirePermission("command_center", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    title: string;
    description?: string;
    relatedModule?: string;
    priority?: string;
    dueDate?: string;
  };
  if (!body.title) return c.json({ error: "title is required" }, 400);
  const tId = id("tsk_");
  const code = `TSK-${id("").slice(0, 6).toUpperCase()}`;
  await db.prepare(
    `INSERT INTO tasks (id, task_code, title, description, related_module, assigned_to, assigned_by, priority, due_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
  ).run(tId, code, body.title, body.description ?? null, body.relatedModule ?? null, user.id, user.id, body.priority ?? "medium", body.dueDate ?? null);
  return c.json({ id: tId, taskCode: code }, 201);
});

commandRoutes.post("/tasks/:id/complete", requirePermission("command_center", "edit"), async (c) => {
  const { notes } = (await c.req.json().catch(() => ({}))) as { notes?: string };
  await db.prepare(`UPDATE tasks SET status = 'completed', completion_notes = ? WHERE id = ?`).run(
    notes ?? "Completed",
    c.req.param("id"),
  );
  return c.json({ ok: true });
});

commandRoutes.get("/approvals", requirePermission("command_center", "view"), async (c) => {
  const quotations = await db
    .prepare(`SELECT id, quote_code as code, 'Quotation' as module, amount as value, created_at FROM quotations WHERE approval_status = 'pending'`)
    .all();
  const leave = await db
    .prepare(`SELECT lr.id, e.full_name as code, 'Leave Request' as module, 0 as value, lr.created_at FROM leave_requests lr JOIN employees e ON e.id = lr.employee_id WHERE lr.status = 'pending'`)
    .all();
  const corrections = await db
    .prepare(`SELECT ac.id, e.full_name as code, 'Attendance Correction' as module, 0 as value, ac.requested_at as created_at FROM attendance_corrections ac JOIN employees e ON e.id = ac.employee_id WHERE ac.status = 'pending'`)
    .all();
  const payroll = await db
    .prepare(`SELECT id, period_month as code, 'Payroll Run' as module, total_amount as value, created_at FROM payroll_runs WHERE status = 'draft'`)
    .all();

  return c.json({
    approvals: [...quotations, ...leave, ...corrections, ...payroll],
  });
});

commandRoutes.get("/activity", requirePermission("command_center", "view"), async (c) => {
  const events = await db
    .prepare(
      `SELECT a.*, u.full_name as actor_name
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id
       ORDER BY a.created_at DESC LIMIT 100`,
    )
    .all();
  return c.json({ events });
});

// --- Reports & Analytics ---
reportsAdminRoutes.get("/data", requirePermission("reports", "view"), async (c) => {
  const type = c.req.query("type") || "attendance";
  if (type === "attendance") {
    return c.json({
      rows: await db
        .prepare(
          `SELECT e.employee_code, e.full_name, COUNT(a.id) as total_events,
             SUM(CASE WHEN a.source = 'admin_manual' THEN 1 ELSE 0 END) as manual_entries
           FROM employees e LEFT JOIN attendance a ON a.employee_id = e.id
           GROUP BY e.id`,
        )
        .all(),
    });
  }
  if (type === "deployments") {
    return c.json({
      rows: await db
        .prepare(
          `SELECT dp.plan_code, cl.name as client_name, s.name as site_name, dp.required_guards,
             (SELECT COUNT(*) FROM deployments d WHERE d.site_id = dp.site_id AND d.status = 'active') as assigned_guards,
             dp.status
           FROM deployment_plans dp
           JOIN clients cl ON cl.id = dp.client_id
           JOIN client_sites s ON s.id = dp.site_id`,
        )
        .all(),
    });
  }
  if (type === "employees") {
    return c.json({
      rows: await db
        .prepare(`SELECT employee_code, full_name, designation, status, verification_status, training_status FROM employees`)
        .all(),
    });
  }
  if (type === "clients") {
    return c.json({
      rows: await db
        .prepare(
          `SELECT c.client_code, c.name, c.industry, c.status,
             (SELECT COUNT(*) FROM client_sites s WHERE s.client_id = c.id) as sites,
             (SELECT COUNT(*) FROM contracts ctr WHERE ctr.client_id = c.id) as contracts
           FROM clients c`,
        )
        .all(),
    });
  }
  if (type === "financial") {
    return c.json({
      rows: await db
        .prepare(
          `SELECT inv.invoice_code, c.name as client_name, inv.amount, inv.gst_amount, inv.status, inv.due_date
           FROM invoices inv JOIN clients c ON c.id = inv.client_id`,
        )
        .all(),
    });
  }
  // branch performance
  return c.json({
    rows: await db
      .prepare(
        `SELECT b.code, b.name, b.city, b.state,
           (SELECT COUNT(*) FROM employees e WHERE e.branch_id = b.id AND e.status = 'active') as active_employees
         FROM branches b`,
      )
      .all(),
  });
});

reportsAdminRoutes.get("/exports", requirePermission("reports", "view"), async (c) => {
  const exports = await db
    .prepare(
      `SELECT eh.*, u.full_name as requested_by_name
       FROM export_history eh
       LEFT JOIN users u ON u.id = eh.requested_by
       ORDER BY eh.created_at DESC LIMIT 50`,
    )
    .all();
  return c.json({ exports });
});

reportsAdminRoutes.post("/exports", requirePermission("reports", "export"), async (c) => {
  const user = c.get("user");
  const { reportName, format = "csv" } = (await c.req.json().catch(() => ({}))) as {
    reportName: string;
    format?: string;
  };
  const exId = id("expj_");
  await db.prepare(`INSERT INTO export_history (id, report_name, requested_by, format, status) VALUES (?, ?, ?, ?, 'completed')`).run(
    exId,
    reportName || "Report Export",
    user.id,
    format,
  );
  return c.json({ id: exId }, 201);
});
