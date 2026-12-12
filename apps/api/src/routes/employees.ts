import { Hono } from "hono";
import { db } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { employeeAdminRoutes } from "./employees-admin.js";

export const employeeRoutes = new Hono();

employeeRoutes.use("*", requireAuth);
employeeRoutes.route("/admin", employeeAdminRoutes);

employeeRoutes.get("/me", async (c) => {
  const user = c.get("user");
  if (!user.employee_id) return c.json({ error: "Not an employee account" }, 403);
  const employee = await db.prepare(`SELECT * FROM employees WHERE id = ?`).get(user.employee_id);
  const deployment = await db
    .prepare(
      `SELECT d.*, s.name as site_name, s.address, s.qr_token, s.latitude, s.longitude, s.geofence_radius_m,
              sup.full_name as supervisor_name
       FROM deployments d
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       WHERE d.employee_id = ? AND d.status = 'active'
       ORDER BY d.created_at DESC LIMIT 1`,
    )
    .get(user.employee_id);
  const today = new Date().toISOString().slice(0, 10);
  const shift = await db
    .prepare(
      `SELECT * FROM shifts WHERE employee_id = ? AND shift_date = ? ORDER BY start_time LIMIT 1`,
    )
    .get(user.employee_id, today);
  const balances = await db
    .prepare(
      `SELECT lb.balance_days, lt.name, lt.code, lt.id as leave_type_id
       FROM leave_balances lb JOIN leave_types lt ON lt.id = lb.leave_type_id
       WHERE lb.employee_id = ?`,
    )
    .all(user.employee_id);
  const notifications = await db
    .prepare(
      `SELECT id, title, body, category, read_at, created_at FROM notifications
       WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
    )
    .all(user.id);
  return c.json({ employee, deployment, shift, balances, notifications, locale: user.locale });
});

employeeRoutes.get("/", requireAuth, async (c) => {
  const user = c.get("user");
  if (
    ![
      "super_admin",
      "branch_admin",
      "operations_manager",
      "hr_manager",
      "field_supervisor",
    ].includes(user.role)
  ) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const employees = await db
    .prepare(
      `SELECT id, employee_code, full_name, designation, status, training_status, verification_status, phone, branch_id
       FROM employees ORDER BY full_name`,
    )
    .all();
  return c.json({ employees });
});

employeeRoutes.get("/:id/payslips", async (c) => {
  const user = c.get("user");
  const employeeId = c.req.param("id");
  if (user.employee_id !== employeeId && !["super_admin", "finance_manager", "hr_manager"].includes(user.role)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const payslips = await db
    .prepare(
      `SELECT p.*, r.period_month FROM payslips p
       JOIN payroll_runs r ON r.id = p.payroll_run_id
       WHERE p.employee_id = ? ORDER BY r.period_month DESC`,
    )
    .all(employeeId);
  return c.json({ payslips });
});
