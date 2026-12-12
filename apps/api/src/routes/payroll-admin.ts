import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const payrollAdminRoutes = new Hono();

payrollAdminRoutes.use("*", requireAdmin);

payrollAdminRoutes.get("/structures", requirePermission("payroll", "view"), async (c) => {
  return c.json({ structures: await db.prepare(`SELECT * FROM salary_structures ORDER BY effective_from DESC`).all() });
});

payrollAdminRoutes.post("/structures", requirePermission("payroll", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    name: string;
    designation: string;
    basicSalary: number;
    hra?: number;
    conveyance?: number;
    specialAllowance?: number;
    epfRate?: number;
    esiRate?: number;
    overtimeHourlyRate?: number;
    effectiveFrom: string;
  };
  if (!body.name || !body.designation || !body.basicSalary || !body.effectiveFrom) {
    return c.json({ error: "name, designation, basicSalary, and effectiveFrom are required" }, 400);
  }
  const sId = id("sal_");
  await db.prepare(
    `INSERT INTO salary_structures (id, name, designation, basic_salary, hra, conveyance, special_allowance, epf_rate, esi_rate, overtime_hourly_rate, effective_from)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sId,
    body.name,
    body.designation,
    body.basicSalary,
    body.hra ?? 0,
    body.conveyance ?? 0,
    body.specialAllowance ?? 0,
    body.epfRate ?? 12,
    body.esiRate ?? 0.75,
    body.overtimeHourlyRate ?? 120,
    body.effectiveFrom,
  );
  return c.json({ id: sId }, 201);
});

payrollAdminRoutes.get("/adjustments", requirePermission("payroll", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT sa.*, e.full_name, e.employee_code
       FROM salary_adjustments sa
       JOIN employees e ON e.id = sa.employee_id
       ORDER BY sa.created_at DESC`,
    )
    .all();
  return c.json({ adjustments: rows });
});

payrollAdminRoutes.post("/adjustments", requirePermission("payroll", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    periodMonth: string;
    adjustmentType: "bonus" | "arrears" | "reimbursement" | "deduction";
    amount: number;
    reason: string;
  };
  if (!body.employeeId || !body.periodMonth || !body.adjustmentType || !body.amount || !body.reason) {
    return c.json({ error: "All fields are required" }, 400);
  }
  const aId = id("adj_");
  await db.prepare(
    `INSERT INTO salary_adjustments (id, employee_id, period_month, adjustment_type, amount, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(aId, body.employeeId, body.periodMonth, body.adjustmentType, body.amount, body.reason);
  return c.json({ id: aId }, 201);
});

payrollAdminRoutes.post("/adjustments/:id/approve", requirePermission("payroll", "approve"), async (c) => {
  await db.prepare(`UPDATE salary_adjustments SET status = 'approved', approved_by = ? WHERE id = ?`).run(
    c.get("user").id,
    c.req.param("id"),
  );
  return c.json({ ok: true });
});

payrollAdminRoutes.get("/statutory", requirePermission("payroll", "view"), async (c) => {
  return c.json({
    components: [
      { code: "EPF", name: "Employees' Provident Fund", employeeRate: 12, employerRate: 12, wageCeiling: 15000 },
      { code: "ESI", name: "Employees' State Insurance", employeeRate: 0.75, employerRate: 3.25, wageCeiling: 21000 },
    ],
    notice: "Statutory configurations require legal and compliance review before production payroll execution.",
  });
});

payrollAdminRoutes.post("/runs/:id/finalize", requirePermission("payroll", "finalize"), async (c) => {
  const user = c.get("user");
  const runId = c.req.param("id");
  const run = await db.prepare(`SELECT * FROM payroll_runs WHERE id = ?`).get(runId) as
    | { id: string; status: string }
    | undefined;
  if (!run) return c.json({ error: "Payroll run not found" }, 404);
  if (run.status === "finalized") {
    return c.json({ error: "Payroll run is already finalized and immutable" }, 409);
  }

  await db.prepare(`UPDATE payroll_runs SET status = 'finalized', approved_by = ?, approved_at = ? WHERE id = ?`).run(
    user.id,
    nowIso(),
    runId,
  );
  await auditExtended({
    actorUserId: user.id,
    action: "payroll_finalized",
    entityType: "payroll_run",
    entityId: runId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true, status: "finalized" });
});

payrollAdminRoutes.get("/payslips", requirePermission("payroll", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT p.*, e.full_name, e.employee_code, e.designation, r.period_month, r.status as run_status
       FROM payslips p
       JOIN employees e ON e.id = p.employee_id
       JOIN payroll_runs r ON r.id = p.payroll_run_id
       ORDER BY r.period_month DESC, e.full_name ASC`,
    )
    .all();
  return c.json({ payslips: rows });
});

payrollAdminRoutes.get("/payments", requirePermission("payroll", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT sp.*, e.full_name, e.employee_code, r.period_month
       FROM salary_payments sp
       JOIN employees e ON e.id = sp.employee_id
       JOIN payroll_runs r ON r.id = sp.payroll_run_id
       ORDER BY sp.payment_date DESC`,
    )
    .all();
  return c.json({ payments: rows });
});

payrollAdminRoutes.post("/payments", requirePermission("payroll", "approve"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    payslipId: string;
    paymentDate?: string;
    method?: string;
    reference?: string;
  };
  if (!body.payslipId) return c.json({ error: "payslipId is required" }, 400);
  const ps = await db
    .prepare(`SELECT p.*, r.status as run_status FROM payslips p JOIN payroll_runs r ON r.id = p.payroll_run_id WHERE p.id = ?`)
    .get(body.payslipId) as
    | { id: string; payroll_run_id: string; employee_id: string; net: number; run_status: string }
    | undefined;
  if (!ps) return c.json({ error: "Payslip not found" }, 404);
  if (ps.run_status !== "finalized" && ps.run_status !== "approved") {
    return c.json({ error: "Payroll run must be finalized/approved before recording salary disbursement" }, 409);
  }
  const dup = await db.prepare(`SELECT id FROM salary_payments WHERE payslip_id = ?`).get(ps.id);
  if (dup) return c.json({ error: "Salary payment already recorded for this payslip" }, 409);

  const spId = id("sp_");
  await db.prepare(
    `INSERT INTO salary_payments (id, payroll_run_id, payslip_id, employee_id, amount, payment_date, method, reference, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid')`,
  ).run(
    spId,
    ps.payroll_run_id,
    ps.id,
    ps.employee_id,
    ps.net,
    body.paymentDate || new Date().toISOString().slice(0, 10),
    body.method || "bank_transfer",
    body.reference || `SAL-${id("").slice(0, 6).toUpperCase()}`,
  );
  return c.json({ id: spId }, 201);
});
