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
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
      return c.json({ error: "Invalid payroll period" }, 400);
    }

    const periodRow = (await db
      .prepare(`SELECT status FROM attendance_periods WHERE period_month = ?`)
      .get(period)) as { status: string } | undefined;
    if (!periodRow || periodRow.status !== "finalized") {
      return c.json(
        { error: `Attendance period ${period} must be finalized before generating payroll` },
        409,
      );
    }

    const existingRun = (await db
      .prepare(
        `SELECT id, status FROM payroll_runs WHERE organization_id = ? AND period_month = ? AND status != 'rejected'`,
      )
      .get(user.organization_id, period)) as { id: string; status: string } | undefined;
    if (existingRun) {
      return c.json(
        { error: `Payroll run already exists for ${period} (status: ${existingRun.status})` },
        409,
      );
    }

    const runId = id("pay_");
    const defaultBaseSalary = 18000;
    let total = 0;

    await db.transaction(async () => {
      const employees = await db.prepare(`
        SELECT e.id, e.designation,
          COUNT(DISTINCT CASE
            WHEN a.type = 'check_in'
              AND a.validation_status = 'validated'
            THEN substr(a.recorded_at, 1, 10)
          END) AS attendance_days,
          COALESCE(SUM(CASE WHEN a.validation_status = 'validated' THEN a.overtime_minutes ELSE 0 END), 0) AS overtime_minutes
        FROM employees e
        LEFT JOIN attendance a
          ON a.employee_id = e.id
          AND substr(a.recorded_at, 1, 7) = ?
        WHERE e.status = 'active'
          AND e.organization_id = ?
        GROUP BY e.id, e.designation
      `).all(period, user.organization_id) as Array<{
        id: string;
        designation: string | null;
        attendance_days: number;
        overtime_minutes: number;
      }>;

      const structures = (await db
        .prepare(`SELECT * FROM salary_structures WHERE status = 'active' ORDER BY effective_from DESC`)
        .all()) as Array<Record<string, any>>;

      await db.prepare(`
        INSERT INTO payroll_runs
          (id, organization_id, period_month, status, total_amount, created_at)
        VALUES (?, ?, ?, 'draft', 0, ?)
      `).run(runId, user.organization_id, period, nowIso());

      const rows: any[][] = [];

      for (const emp of employees) {
        const structure = structures.find(
          (st) => emp.designation && String(st.designation).toLowerCase() === String(emp.designation).toLowerCase(),
        );
        const baseSalary = structure
          ? Number(structure.basic_salary || 0) +
            Number(structure.hra || 0) +
            Number(structure.conveyance || 0) +
            Number(structure.special_allowance || 0)
          : defaultBaseSalary;
        const epfRate = structure ? Number(structure.epf_rate ?? 12) / 100 : 0.12;
        const esiRate = structure ? Number(structure.esi_rate ?? 0.75) / 100 : 0.0075;
        const otPerMin = structure ? Number(structure.overtime_hourly_rate ?? 120) / 60 : 2;

        const days = Number(emp.attendance_days || 0);
        const overtime = Number(emp.overtime_minutes || 0);
        const presentFactor = Math.min(1, days / 26);
        const gross = Math.round(
          baseSalary * Math.max(presentFactor, 0.5) + overtime * otPerMin
        );
        const epf = Math.round(gross * epfRate);
        const esi = Math.round(gross * esiRate);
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
