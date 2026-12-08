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
    const org = await db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string };
    const runId = id("pay_");

    const employees = await db
      .prepare(`SELECT * FROM employees WHERE status = 'active'`)
      .all() as Array<{ id: string }>;

    let total = 0;
    const baseSalary = 18000;
    const insertPayslip = db.prepare(
      `INSERT INTO payslips (id, payroll_run_id, employee_id, gross, deductions, net, epf, esi, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    const tx = db.transaction(async () => {
      await db.prepare(
        `INSERT INTO payroll_runs (id, organization_id, period_month, status, total_amount, created_at)
         VALUES (?, ?, ?, 'draft', 0, ?)`,
      ).run(runId, org.id, period, nowIso());

      for (const emp of employees) {
        const attendanceDays = (await db
          .prepare(
            `SELECT COUNT(DISTINCT substr(recorded_at, 1, 10)) as c FROM attendance
             WHERE employee_id = ? AND type = 'check_in' AND validation_status = 'validated'
               AND substr(recorded_at, 1, 7) = ?`,
          )
          .get(emp.id, period)) as { c: number };
        const overtime = await db
          .prepare(
            `SELECT COALESCE(SUM(overtime_minutes),0) as m FROM attendance
             WHERE employee_id = ? AND substr(recorded_at, 1, 7) = ?`,
          )
          .get(emp.id, period) as { m: number };

        const presentFactor = Math.min(1, (attendanceDays.c || 0) / 26);
        const gross = Math.round(baseSalary * Math.max(presentFactor, 0.5) + overtime.m * 2);
        const epf = Math.round(gross * 0.12);
        const esi = Math.round(gross * 0.0075);
        const deductions = epf + esi;
        const net = gross - deductions;
        total += net;
        await insertPayslip.run(
          id("ps_"),
          runId,
          emp.id,
          gross,
          deductions,
          net,
          epf,
          esi,
          JSON.stringify({
            baseSalary,
            attendanceDays: attendanceDays.c,
            overtimeMinutes: overtime.m,
          }),
          nowIso(),
        );
      }

      await db.prepare(`UPDATE payroll_runs SET total_amount = ? WHERE id = ?`).run(total, runId);
    });
    await tx();

    await notifyRole("finance_manager", {
      title: "Payroll draft ready",
      body: `Payroll ${period} awaiting finance review`,
      category: "payroll",
      meta: { runId },
    });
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
