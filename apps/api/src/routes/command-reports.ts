import { Hono } from "hono";
import { db, id } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";

export const commandRoutes = new Hono();
export const reportsAdminRoutes = new Hono();

commandRoutes.use("*", requireAuth, requireAdmin);
reportsAdminRoutes.use("*", requireAuth, requireAdmin);

commandRoutes.get("/overview", requirePermission("command_center", "view"), async (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const overview = await db.prepare(`
SELECT
    (SELECT COUNT(*) as c FROM employees) AS "totalEmployees",
    (SELECT COUNT(*) as c FROM employees WHERE status = 'active') AS "activeEmployees",
    (SELECT COUNT(DISTINCT employee_id) as c FROM deployments WHERE status = 'active') AS "deployedWorkforce",
    (SELECT COUNT(*) as c FROM clients WHERE status = 'active') AS "activeClients",
    (SELECT COUNT(*) as c FROM contracts WHERE status IN ('approved','active')) AS "activeContracts",
    (SELECT COUNT(*) as c FROM client_sites) AS "activeSites",
    (SELECT COUNT(DISTINCT employee_id) as c FROM attendance WHERE substr(recorded_at, 1, 10) = ? AND type = 'check_in') AS "guardsOnDuty",
    (SELECT COUNT(*) as c FROM shifts WHERE uncovered = 1) AS "uncoveredShifts",
    (SELECT COUNT(*) as c FROM leave_requests WHERE status = 'pending') AS "pendingLeave",
    (SELECT COUNT(*) as c FROM replacement_requests WHERE status = 'open') AS "pendingReplacements",
    (SELECT COUNT(*) as c FROM incidents WHERE status NOT IN ('resolved','closed')) AS "openIncidents",
    (SELECT COUNT(*) as c FROM incidents WHERE severity = 'critical' AND status NOT IN ('resolved','closed')) AS "criticalIncidents",
    (SELECT COALESCE(SUM(amount + gst_amount), 0) as v FROM invoices) AS "totalInvoiced",
    (SELECT COALESCE(SUM(amount), 0) as v FROM payments) AS "paymentsReceived",
    (SELECT COALESCE(SUM(total_amount), 0) as v FROM payroll_runs WHERE status IN ('approved','finalized')) AS "payrollCosts",
    (SELECT COUNT(*) as c FROM contracts WHERE end_date <= date('now','+60 days') AND status IN ('approved','active')) AS "upcomingRenewals",
    (SELECT COUNT(*) as c FROM compliance_records WHERE expires_at IS NOT NULL AND expires_at <= date('now','+90 days')) AS "expiringCompliance",
    (SELECT COALESCE(json_agg(q), '[]'::json) FROM (SELECT b.name,
         COUNT(DISTINCT e.id) as employees,
         COUNT(DISTINCT d.id) as deployments
       FROM branches b
       LEFT JOIN employees e ON e.branch_id = b.id AND e.status = 'active'
       LEFT JOIN deployments d ON d.employee_id = e.id AND d.status = 'active'
       GROUP BY b.id) q) AS "branchPerformance",
    (SELECT COALESCE(json_agg(q), '[]'::json) FROM (SELECT severity, COUNT(*) as count FROM incidents GROUP BY severity) q) AS "incidentTrends"
  `).get(today);

  if (!overview) throw new Error("Overview unavailable");

  const totalEmployees = Number(overview.totalEmployees ?? 0);
  const activeEmployees = Number(overview.activeEmployees ?? 0);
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
