import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { adminFoundationRoutes } from "./admin-foundation.js";
import { qaLabRoutes } from "./qa-lab.js";

export const adminRoutes = new Hono();

adminRoutes.use(
  "*",
  requireAuth,
  requireRoles(
    "super_admin",
    "branch_admin",
    "operations_manager",
    "hr_manager",
    "finance_manager",
    "sales_manager",
  ),
);

adminRoutes.get("/dashboard", async (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const [
    totalActiveEmployees,
    totalActiveClients,
    totalDeploymentSites,
    guardsOnDuty,
    uncoveredShifts,
    pendingLeaveRequests,
    openIncidents,
    activeContracts,
    monthlyRevenue,
    outstandingInvoices,
    upcomingRenewals,
  ] = await Promise.all([
    db.prepare(`SELECT COUNT(*) as c FROM employees WHERE status = 'active'`).get().then((r: any) => r?.c || 0),
    db.prepare(`SELECT COUNT(*) as c FROM clients WHERE status = 'active'`).get().then((r: any) => r?.c || 0),
    db.prepare(`SELECT COUNT(*) as c FROM client_sites`).get().then((r: any) => r?.c || 0),
    db
      .prepare(
        `SELECT COUNT(DISTINCT employee_id) as c FROM attendance
         WHERE substr(recorded_at, 1, 10) = ? AND type = 'check_in' AND validation_status = 'validated'`,
      )
      .get(today)
      .then((r: any) => r?.c || 0),
    db.prepare(`SELECT COUNT(*) as c FROM shifts WHERE shift_date = ? AND uncovered = 1`).get(today).then((r: any) => r?.c || 0),
    db.prepare(`SELECT COUNT(*) as c FROM leave_requests WHERE status = 'pending'`).get().then((r: any) => r?.c || 0),
    db
      .prepare(`SELECT COUNT(*) as c FROM incidents WHERE status NOT IN ('resolved','closed')`)
      .get()
      .then((r: any) => r?.c || 0),
    db.prepare(`SELECT COUNT(*) as c FROM contracts WHERE status = 'approved'`).get().then((r: any) => r?.c || 0),
    db
      .prepare(
        `SELECT COALESCE(SUM(amount + gst_amount),0) as c FROM invoices
         WHERE substr(created_at,1,7) = ?`,
      )
      .get(today.slice(0, 7))
      .then((r: any) => r?.c || 0),
    db
      .prepare(
        `SELECT COALESCE(SUM(amount + gst_amount),0) as c FROM invoices WHERE status != 'paid'`,
      )
      .get()
      .then((r: any) => r?.c || 0),
    db
      .prepare(
        `SELECT COUNT(*) as c FROM contracts WHERE end_date <= date('now','+60 days') AND status = 'approved'`,
      )
      .get()
      .then((r: any) => r?.c || 0),
  ]);

  const metrics = {
    totalActiveEmployees,
    totalActiveClients,
    totalDeploymentSites,
    guardsOnDuty,
    uncoveredShifts,
    pendingLeaveRequests,
    openIncidents,
    activeContracts,
    monthlyRevenue,
    outstandingInvoices,
    upcomingRenewals,
  };

  const branchPerformance = await db
    .prepare(
      `SELECT b.name, COUNT(DISTINCT e.id) as employees, COUNT(DISTINCT d.id) as deployments
       FROM branches b
       LEFT JOIN employees e ON e.branch_id = b.id
       LEFT JOIN deployments d ON d.employee_id = e.id AND d.status = 'active'
       GROUP BY b.id`,
    )
    .all();

  return c.json({ metrics, branchPerformance });
});

adminRoutes.get("/inventory", async (c) => {
  const items = await db.prepare(`SELECT * FROM inventory_items ORDER BY name`).all();
  const assignments = await db
    .prepare(
      `SELECT ea.*, e.full_name, i.name as item_name FROM equipment_assignments ea
       JOIN employees e ON e.id = ea.employee_id
       JOIN inventory_items i ON i.id = ea.inventory_item_id
       ORDER BY ea.assigned_at DESC LIMIT 50`,
    )
    .all();
  return c.json({ items, assignments });
});

adminRoutes.post("/inventory/assign", async (c) => {
  const body = await c.req.json();
  const assignmentId = id("eq_");
  await db.prepare(
    `INSERT INTO equipment_assignments (id, inventory_item_id, employee_id, assigned_at, status)
     VALUES (?, ?, ?, ?, 'issued')`,
  ).run(assignmentId, body.inventoryItemId, body.employeeId, nowIso());
  await db.prepare(`UPDATE inventory_items SET quantity = quantity - 1 WHERE id = ? AND quantity > 0`).run(
    body.inventoryItemId,
  );
  return c.json({ id: assignmentId }, 201);
});

adminRoutes.get("/jobs", async (c) => {
  const jobs = await db.prepare(`SELECT * FROM job_listings ORDER BY created_at DESC`).all();
  const applications = await db
    .prepare(
      `SELECT a.*, j.title FROM job_applications a JOIN job_listings j ON j.id = a.job_listing_id
       ORDER BY a.created_at DESC`,
    )
    .all();
  return c.json({ jobs, applications });
});

adminRoutes.post("/jobs", async (c) => {
  const body = await c.req.json();
  const org = await db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string };
  const jobId = id("job_");
  await db.prepare(
    `INSERT INTO job_listings (id, organization_id, title, location, description, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'open', ?)`,
  ).run(jobId, org.id, body.title, body.location, body.description, nowIso());
  return c.json({ id: jobId }, 201);
});

adminRoutes.post("/jobs/:id/apply", async (c) => {
  // Public-ish via admin mount? We'll also expose public apply on leads; keep here for portal
  const body = await c.req.json();
  const appId = id("app_");
  await db.prepare(
    `INSERT INTO job_applications (id, job_listing_id, applicant_name, email, phone, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'submitted', ?)`,
  ).run(appId, c.req.param("id"), body.applicantName, body.email, body.phone, nowIso());
  return c.json({ id: appId }, 201);
});

adminRoutes.get("/compliance", async (c) => {
  const records = await db
    .prepare(`SELECT * FROM compliance_records ORDER BY expires_at ASC`)
    .all();
  return c.json({
    records,
    notice:
      "Compliance records are tracked for operational awareness. The software does not automatically guarantee regulatory compliance.",
  });
});

adminRoutes.get("/audit", async (c) => {
  const logs = await db.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100`).all();
  return c.json({ logs });
});

adminRoutes.route("/qa-lab", qaLabRoutes);

adminRoutes.route("/", adminFoundationRoutes);
