import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notifyRole } from "../services/notifications.js";
import { payrollAdminRoutes } from "./payroll-admin.js";

export const payrollRoutes = new Hono();
payrollRoutes.route("/admin", payrollAdminRoutes);

payrollRoutes.post(
  "/run",
  requireAuth,
  requireRoles("hr_manager", "finance_manager", "super_admin"),
  async (c) => {
    const body = await c.req.json();
    const period = body.periodMonth || new Date().toISOString().slice(0, 7);
    const user = c.get("user");

    if (!user.organization_id) {
      return c.json({ error: "Organization required" }, 403);
    }

    if (typeof period !== "string" ||
        !/^\\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
      return c.json({ error: "Invalid payroll period" }, 400);
    }

    const runId = id("pay_");
    const baseSalary = 18000;
    let total = 0;

    await db.transaction(async () => {
      const employees = await db.prepare(`
        SELECT e.id,
          COUNT(DISTINCT CASE
            WHEN a.type = 'check_in'
              AND a.validation_status = 'validated'
            THEN substr(a.recorded_at, 1, 10)
          END) AS attendance_days,
          COALESCE(SUM(a.overtime_minutes), 0) AS overtime_minutes
        FROM employees e
        LEFT JOIN attendance a
          ON a.employee_id = e.id
          AND substr(a.recorded_at, 1, 7) = ?
        WHERE e.status = 'active'
          AND e.organization_id = ?
        GROUP BY e.id
      `).all(period, user.organization_id) as Array<{
        id: string;
        attendance_days: number;
        overtime_minutes: number;
      }>;

      await db.prepare(`
        INSERT INTO payroll_runs
          (id, organization_id, period_month, status, total_amount, created_at)
        VALUES (?, ?, ?, 'draft', 0, ?)
      `).run(runId, user.organization_id, period, nowIso());

      const rows: any[][] = [];

      for (const emp of employees) {
        const days = Number(emp.attendance_days || 0);
        const overtime = Number(emp.overtime_minutes || 0);
        const presentFactor = Math.min(1, days / 26);
        const gross = Math.round(
          baseSalary * Math.max(presentFactor, 0.5) + overtime * 2
        );
        const epf = Math.round(gross * 0.12);
        const esi = Math.round(gross * 0.0075);
        const deductions = epf + esi;
        const net = gross - deductions;

        total += net;

        rows.push([
          id("ps_"), runId, emp.id, gross,
          deductions, net, epf, esi,
          JSON.stringify({
            baseSalary,
            attendanceDays: days,
            overtimeMinutes: overtime
          }),
          nowIso()
        ]);
      }

      for (let i = 0; i < rows.length; i += 1000) {
        const batch = rows.slice(i, i + 1000);
        const placeholders = batch
          .map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .join(", ");

        await db.prepare(`
          INSERT INTO payslips
            (id, payroll_run_id, employee_id, gross,
             deductions, net, epf, esi, details, created_at)
          VALUES ${placeholders}
        `).run(...batch.flat());
      }

      await db.prepare(`
        UPDATE payroll_runs SET total_amount = ? WHERE id = ?
      `).run(total, runId);
    })();

    await notifyRole("finance_manager", {
      title: "Payroll draft ready",
      body: `Payroll ${period} awaiting finance review`,
      category: "payroll",
      meta: { runId },
    }, c.get("user").organization_id);
    await audit(c.get("user").id, "create_draft", "payroll_run", runId);
    return c.json({ runId, period, total, status: "draft" }, 201);
  },
);

payrollRoutes.post(
  "/:id/approve",
  requireAuth,
  requireRoles("finance_manager", "super_admin"),
  async (c) => {
    await db.prepare(
      `UPDATE payroll_runs SET status = 'approved', reviewed_by = ? WHERE id = ?`,
    ).run(c.get("user").id, c.req.param("id"));
    await audit(c.get("user").id, "approve", "payroll_run", c.req.param("id"));
    return c.json({ ok: true, status: "approved" });
  },
);

payrollRoutes.get(
  "/",
  requireAuth,
  requireRoles("hr_manager", "finance_manager", "super_admin"),
  async (c) => {
    const runs = await db.prepare(`SELECT * FROM payroll_runs ORDER BY created_at DESC`).all();
    return c.json({ runs });
  },
);

payrollRoutes.get(
  "/:id/payslips",
  requireAuth,
  requireRoles("hr_manager", "finance_manager", "super_admin"),
  async (c) => {
    const payslips = await db
      .prepare(
        `SELECT p.*, e.full_name, e.employee_code FROM payslips p
         JOIN employees e ON e.id = p.employee_id WHERE p.payroll_run_id = ?`,
      )
      .all(c.req.param("id"));
    return c.json({ payslips });
  },
);
