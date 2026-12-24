import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { isOrgWideUser, requireAdmin, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import {
  computeNextRunIso,
  executeAutomationJob,
  getOrCreateAutomationSettings,
  type CronJobType,
} from "../services/cron-automation.js";
import { resolveDataScope } from "../services/data-isolation.js";
import { dispatchNotifications } from "../services/notifications.js";
import { fromPaise, toPaise } from "../services/payroll-engine.js";
import { buildPaginationMeta, parsePagination } from "../lib/timezone-and-pagination.js";

export const payrollAdminRoutes = new Hono();

payrollAdminRoutes.use("*", requireAdmin);

// ─── Salary Structures ────────────────────────────────────────────────────────
payrollAdminRoutes.get("/structures", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  const structures = await db
    .prepare(
      `SELECT ss.*, e.full_name as employee_name, e.employee_code
       FROM salary_structures ss
       LEFT JOIN employees e ON e.id = ss.employee_id
       WHERE ss.organization_id IS NULL OR ss.organization_id = ?
       ORDER BY ss.effective_from DESC, ss.created_at DESC`,
    )
    .all(user.organization_id);
  return c.json({ structures });
});

export type SalaryStructureCreateInput = {
  name: string;
  designation: string;
  employeeId?: string | null;
  basicSalary: number;
  hra?: number;
  conveyance?: number;
  specialAllowance?: number;
  otherEarnings?: number;
  epfRate?: number;
  esiRate?: number;
  overtimeHourlyRate?: number;
  overtimeEligible?: boolean;
  calculationMethod?: "hourly_prorated_monthly" | "hourly" | "daily_wage";
  wageFloor?: number;
  ptAmount?: number;
  tdsRate?: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
};

export async function createSalaryStructureRecord(
  organizationId: string,
  body: SalaryStructureCreateInput,
): Promise<{ id: string }> {
  const sId = id("sal_");
  await db
    .prepare(
      `INSERT INTO salary_structures (
         id, organization_id, employee_id, name, designation, basic_salary, hra, conveyance,
         special_allowance, other_earnings, epf_rate, esi_rate, overtime_hourly_rate,
         overtime_eligible, calculation_method, wage_floor, pt_amount, tds_rate,
         effective_from, effective_to
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      sId,
      organizationId,
      body.employeeId ?? null,
      body.name,
      body.designation,
      body.basicSalary,
      body.hra ?? 0,
      body.conveyance ?? 0,
      body.specialAllowance ?? 0,
      body.otherEarnings ?? 0,
      body.epfRate ?? 12,
      body.esiRate ?? 0.75,
      body.overtimeHourlyRate ?? 0,
      body.overtimeEligible === false ? 0 : 1,
      body.calculationMethod ?? "hourly_prorated_monthly",
      body.wageFloor ?? 0,
      body.ptAmount ?? 0,
      body.tdsRate ?? 0,
      body.effectiveFrom,
      body.effectiveTo ?? null,
    );
  return { id: sId };
}

payrollAdminRoutes.post("/structures", requirePermission("payroll", "create"), async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as Partial<SalaryStructureCreateInput>;
  if (!body.name || !body.designation || body.basicSalary == null || !body.effectiveFrom) {
    return c.json({ error: "name, designation, basicSalary, and effectiveFrom are required" }, 400);
  }
  const created = await createSalaryStructureRecord(user.organization_id, body as SalaryStructureCreateInput);
  return c.json(created, 201);
});

// ─── Payroll Policies & Statutory Configuration ──────────────────────────────
payrollAdminRoutes.get("/policies", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  const policies = await db
    .prepare(
      `SELECT pp.*, u.full_name as validated_by_name
       FROM payroll_policies pp
       LEFT JOIN users u ON u.id = pp.validated_by
       WHERE pp.organization_id = ?
       ORDER BY pp.policy_version DESC`,
    )
    .all(user.organization_id);
  return c.json({ policies });
});

payrollAdminRoutes.post("/policies", requirePermission("payroll", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);

  const latest = (await db
    .prepare(`SELECT COALESCE(MAX(policy_version), 0) as max_v FROM payroll_policies WHERE organization_id = ?`)
    .get(user.organization_id)) as { max_v: number };
  const nextVersion = Number(latest?.max_v || 0) + 1;
  const polId = id("pol_");
  const now = nowIso();

  await db.transaction(async () => {
    await db
      .prepare(`UPDATE payroll_policies SET status = 'superseded', updated_at = ? WHERE organization_id = ? AND status = 'active'`)
      .run(now, user.organization_id);
    await db
      .prepare(
        `INSERT INTO payroll_policies (
           id, organization_id, policy_version, calculation_method, standard_monthly_hours,
           overtime_multiplier, minimum_wage_floor, epf_enabled, epf_employee_rate, epf_employer_rate,
           epf_wage_ceiling, esi_enabled, esi_employee_rate, esi_employer_rate, esi_wage_ceiling,
           pt_enabled, pt_rules_json, tds_enabled, rounding_mode, overnight_attribution,
           paid_weekly_off_policy, paid_holiday_policy, maker_checker_required, grace_window_minutes,
           is_validated, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)`,
      )
      .run(
        polId,
        user.organization_id,
        nextVersion,
        body.calculationMethod || "hourly_prorated_monthly",
        body.standardMonthlyHours ?? null,
        body.overtimeMultiplier ?? null,
        body.minimumWageFloor ?? 0,
        body.epfEnabled === false ? 0 : 1,
        body.epfEmployeeRate ?? 12,
        body.epfEmployerRate ?? 12,
        body.epfWageCeiling ?? 15000,
        body.esiEnabled === false ? 0 : 1,
        body.esiEmployeeRate ?? 0.75,
        body.esiEmployerRate ?? 3.25,
        body.esiWageCeiling ?? 21000,
        body.ptEnabled ? 1 : 0,
        JSON.stringify(body.ptRules || []),
        body.tdsEnabled ? 1 : 0,
        body.roundingMode || "nearest_rupee",
        body.overnightAttribution || "scheduled_duty_date",
        body.paidWeeklyOffPolicy === false ? 0 : 1,
        body.paidHolidayPolicy === false ? 0 : 1,
        body.makerCheckerRequired === false ? 0 : 1,
        body.graceWindowMinutes ?? 120,
        now,
        now,
      );
  })();

  return c.json({ id: polId, policyVersion: nextVersion }, 201);
});

payrollAdminRoutes.post("/policies/:id/validate", requirePermission("payroll", "approve"), async (c) => {
  const user = c.get("user");
  const polId = c.req.param("id");
  const res = await db
    .prepare(
      `UPDATE payroll_policies SET is_validated = 1, validated_by = ?, validated_at = ?, updated_at = ?
       WHERE id = ? AND organization_id = ?`,
    )
    .run(user.id, nowIso(), nowIso(), polId, user.organization_id);
  if (res.changes !== 1) return c.json({ error: "Policy not found" }, 404);
  await auditExtended({
    actorUserId: user.id,
    organizationId: user.organization_id,
    action: "payroll_policy_validated",
    entityType: "payroll_policy",
    entityId: polId,
  });
  return c.json({ ok: true, validated: true });
});

// ─── Salary Adjustments ───────────────────────────────────────────────────────
payrollAdminRoutes.get("/adjustments", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  const rows = await db
    .prepare(
      `SELECT sa.*, e.full_name, e.employee_code, e.data_scope
       FROM salary_adjustments sa
       JOIN employees e ON e.id = sa.employee_id
       WHERE e.organization_id = ?
       ORDER BY sa.created_at DESC`,
    )
    .all(user.organization_id);
  return c.json({ adjustments: rows });
});

payrollAdminRoutes.post("/adjustments", requirePermission("payroll", "create"), async (c) => {
  const user = c.get("user");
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
  const emp = (await db
    .prepare(`SELECT id, data_scope FROM employees WHERE id = ? AND organization_id = ?`)
    .get(body.employeeId, user.organization_id)) as { id: string; data_scope: string } | undefined;
  if (!emp) return c.json({ error: "Employee not found in organization" }, 404);

  const aId = id("adj_");
  await db
    .prepare(
      `INSERT INTO salary_adjustments (id, employee_id, period_month, adjustment_type, amount, reason, data_scope, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
    )
    .run(aId, body.employeeId, body.periodMonth, body.adjustmentType, body.amount, body.reason, emp.data_scope || "production");
  return c.json({ id: aId }, 201);
});

payrollAdminRoutes.post("/adjustments/:id/approve", requirePermission("payroll", "approve"), async (c) => {
  const user = c.get("user");
  const row = (await db
    .prepare(`SELECT sa.id FROM salary_adjustments sa JOIN employees e ON e.id = sa.employee_id WHERE sa.id = ? AND e.organization_id = ?`)
    .get(c.req.param("id"), user.organization_id)) as { id: string } | undefined;
  if (!row) return c.json({ error: "Adjustment not found" }, 404);
  await db.prepare(`UPDATE salary_adjustments SET status = 'approved', approved_by = ? WHERE id = ?`).run(
    user.id,
    row.id,
  );
  return c.json({ ok: true });
});

payrollAdminRoutes.get("/statutory", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  const policy = (await db
    .prepare(`SELECT * FROM payroll_policies WHERE organization_id = ? AND status = 'active' ORDER BY policy_version DESC LIMIT 1`)
    .get(user.organization_id)) as Record<string, any> | undefined;

  return c.json({
    policy: policy || null,
    components: [
      {
        code: "EPF",
        name: "Employees' Provident Fund",
        enabled: policy ? Boolean(policy.epf_enabled) : true,
        employeeRate: policy?.epf_employee_rate ?? 12,
        employerRate: policy?.epf_employer_rate ?? 12,
        wageCeiling: policy?.epf_wage_ceiling ?? 15000,
      },
      {
        code: "ESI",
        name: "Employees' State Insurance",
        enabled: policy ? Boolean(policy.esi_enabled) : true,
        employeeRate: policy?.esi_employee_rate ?? 0.75,
        employerRate: policy?.esi_employer_rate ?? 3.25,
        wageCeiling: policy?.esi_wage_ceiling ?? 21000,
      },
      {
        code: "PT",
        name: "Professional Tax",
        enabled: policy ? Boolean(policy.pt_enabled) : false,
        employeeRate: 0,
        employerRate: 0,
        wageCeiling: 0,
      },
    ],
    notice:
      policy && policy.is_validated
        ? `Validated Payroll Policy v${policy.policy_version} active.`
        : "Statutory configurations require authorized HR/Finance validation before enabling automated production payroll.",
  });
});

// ─── Payroll Lifecycle (Inspect, Submit, Approve/Finalize, Reject, Close) ───
payrollAdminRoutes.get("/runs/:id/details", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  const runId = c.req.param("id");
  const run = (await db
    .prepare(`SELECT * FROM payroll_runs WHERE id = ? AND organization_id = ?`)
    .get(runId, user.organization_id)) as Record<string, any> | undefined;
  if (!run) return c.json({ error: "Payroll run not found" }, 404);

  const payslips = await db
    .prepare(
      `SELECT p.*, e.full_name, e.employee_code, e.designation, e.data_scope
       FROM payslips p
       JOIN employees e ON e.id = p.employee_id
       WHERE p.payroll_run_id = ?
       ORDER BY e.full_name ASC`,
    )
    .all(runId);
  return c.json({ run, payslips });
});

payrollAdminRoutes.post("/runs/:id/submit-approval", requirePermission("payroll", "create"), async (c) => {
  const user = c.get("user");
  const runId = c.req.param("id");
  const res = await db
    .prepare(`UPDATE payroll_runs SET status = 'pending_approval' WHERE id = ? AND organization_id = ? AND status = 'draft'`)
    .run(runId, user.organization_id);
  if (res.changes !== 1) return c.json({ error: "Only draft payroll runs can be submitted for approval" }, 409);
  return c.json({ ok: true, status: "pending_approval" });
});

payrollAdminRoutes.post("/runs/:id/reject", requirePermission("payroll", "approve"), async (c) => {
  const user = c.get("user");
  const runId = c.req.param("id");
  const { reason } = (await c.req.json().catch(() => ({}))) as { reason?: string };
  if (!reason?.trim()) return c.json({ error: "Rejection reason is required" }, 400);

  const outcome = await db.transaction(async () => {
    const run = (await db
      .prepare(`SELECT * FROM payroll_runs WHERE id = ? AND organization_id = ? FOR UPDATE`)
      .get(runId, user.organization_id)) as Record<string, any> | undefined;
    if (!run) return { statusCode: 404 as const, error: "Payroll run not found" };
    if (!["draft", "pending_approval"].includes(run.status)) {
      return { statusCode: 409 as const, error: `Cannot reject payroll run in status ${run.status}` };
    }
    const rejectedAt = nowIso();
    await db
      .prepare(`UPDATE payroll_runs SET status = 'rejected', rejected_by = ?, rejected_at = ?, rejection_reason = ? WHERE id = ?`)
      .run(user.id, rejectedAt, reason.trim(), runId);
    await db
      .prepare(`UPDATE salary_adjustments SET payroll_run_id = NULL, applied_at = NULL WHERE payroll_run_id = ?`)
      .run(runId);
    await auditExtended({
      actorUserId: user.id,
      organizationId: user.organization_id,
      action: "payroll_rejected",
      entityType: "payroll_run",
      entityId: runId,
      reason: reason.trim(),
    });
    return { statusCode: 200 as const };
  })();

  if ("error" in outcome) return c.json({ error: outcome.error }, outcome.statusCode);
  return c.json({ ok: true, status: "rejected" });
});

payrollAdminRoutes.post("/runs/:id/finalize", requirePermission("payroll", "finalize"), async (c) => {
  const user = c.get("user");
  const runId = c.req.param("id");
  const outcome = await db.transaction(async () => {
    const run = (await db
      .prepare(`SELECT * FROM payroll_runs WHERE id = ? AND organization_id = ? FOR UPDATE`)
      .get(runId, user.organization_id)) as { id: string; status: string; data_scope: string; period_month: string } | undefined;
    if (!run) return { statusCode: 404 as const, error: "Payroll run not found" };
    if (["finalized", "closed", "paid"].includes(run.status)) {
      return { statusCode: 409 as const, error: "Payroll run is already finalized/closed and immutable" };
    }
    if (run.status === "rejected") {
      return { statusCode: 409 as const, error: "Rejected payroll run cannot be finalized" };
    }

    const finAt = nowIso();
    await db
      .prepare(`UPDATE payroll_runs SET status = 'approved', approved_by = ?, approved_at = ?, reviewed_by = ? WHERE id = ?`)
      .run(user.id, finAt, user.id, runId);
    await db.prepare(`UPDATE payslips SET is_draft = 0 WHERE payroll_run_id = ?`).run(runId);

    await auditExtended({
      actorUserId: user.id,
      action: "payroll_finalized",
      entityType: "payroll_run",
      entityId: runId,
      organizationId: user.organization_id,
    });
    return { statusCode: 200 as const, status: "approved" };
  })();

  if ("error" in outcome) return c.json({ error: outcome.error }, outcome.statusCode);
  return c.json({ ok: true, status: outcome.status });
});

payrollAdminRoutes.post("/runs/:id/close", requirePermission("payroll", "finalize"), async (c) => {
  const user = c.get("user");
  const runId = c.req.param("id");
  const run = (await db
    .prepare(`SELECT * FROM payroll_runs WHERE id = ? AND organization_id = ?`)
    .get(runId, user.organization_id)) as { id: string; status: string } | undefined;
  if (!run) return c.json({ error: "Payroll run not found" }, 404);
  if (!["paid", "finalized"].includes(run.status)) {
    return c.json({ error: `Cannot close payroll run until fully paid (current status: ${run.status})` }, 409);
  }
  await db.prepare(`UPDATE payroll_runs SET status = 'closed', closed_at = ? WHERE id = ?`).run(nowIso(), runId);
  return c.json({ ok: true, status: "closed" });
});

// ─── Payslips & Salary Payments (Idempotent, Partial/Failed/Retry safe) ──────
payrollAdminRoutes.get("/payslips", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  const runId = c.req.query("runId");
  const scopeParam = c.req.query("scope");
  const month = c.req.query("month");
  const statusFilter = c.req.query("status");
  const branchId = c.req.query("branchId");
  const isExport = c.req.query("export") === "1" || c.req.query("export") === "true";
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: isExport ? 5000 : 200 });

  let whereSql = ` WHERE r.organization_id = ?`;
  const params: unknown[] = [user.organization_id];
  if (runId) {
    whereSql += ` AND p.payroll_run_id = ?`;
    params.push(runId);
  }
  if (scopeParam && scopeParam !== "all") {
    whereSql += ` AND r.data_scope = ?`;
    params.push(resolveDataScope(scopeParam));
  }
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    whereSql += ` AND r.period_month = ?`;
    params.push(month);
  }
  if (statusFilter && statusFilter !== "all") {
    whereSql += ` AND (p.payment_status = ? OR r.status = ?)`;
    params.push(statusFilter, statusFilter);
  }
  if (branchId && branchId !== "all") {
    whereSql += ` AND e.branch_id = ?`;
    params.push(branchId);
  }
  if (pagination.search) {
    whereSql += ` AND (LOWER(e.full_name) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(COALESCE(e.designation, '')) LIKE LOWER(?))`;
    const pat = `%${pagination.search}%`;
    params.push(pat, pat, pat);
  }

  const countRow = (await db
    .prepare(
      `SELECT COUNT(*) as c
       FROM payslips p
       JOIN employees e ON e.id = p.employee_id
       JOIN payroll_runs r ON r.id = p.payroll_run_id
       ${whereSql}`,
    )
    .get(...params)) as { c: number } | undefined;

  const rows = await db
    .prepare(
      `SELECT p.*, e.full_name, e.employee_code, e.designation, e.branch_id, e.data_scope,
              r.period_month, r.status as run_status
       FROM payslips p
       JOIN employees e ON e.id = p.employee_id
       JOIN payroll_runs r ON r.id = p.payroll_run_id
       ${whereSql}
       ORDER BY r.period_month DESC, e.full_name ASC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pagination.limit, pagination.offset);
  return c.json({
    payslips: rows,
    pagination: buildPaginationMeta(Number(countRow?.c || 0), pagination.page, pagination.pageSize),
  });
});

payrollAdminRoutes.get("/payments", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  const scopeParam = c.req.query("scope");
  const month = c.req.query("month");
  const statusFilter = c.req.query("status");
  const isExport = c.req.query("export") === "1" || c.req.query("export") === "true";
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: isExport ? 5000 : 200 });

  let whereSql = ` WHERE r.organization_id = ?`;
  const params: unknown[] = [user.organization_id];
  if (scopeParam && scopeParam !== "all") {
    whereSql += ` AND sp.data_scope = ?`;
    params.push(resolveDataScope(scopeParam));
  }
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    whereSql += ` AND r.period_month = ?`;
    params.push(month);
  }
  if (statusFilter && statusFilter !== "all") {
    whereSql += ` AND sp.status = ?`;
    params.push(statusFilter);
  }
  if (pagination.search) {
    whereSql += ` AND (LOWER(e.full_name) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(COALESCE(sp.reference, '')) LIKE LOWER(?))`;
    const pat = `%${pagination.search}%`;
    params.push(pat, pat, pat);
  }

  const countRow = (await db
    .prepare(
      `SELECT COUNT(*) as c
       FROM salary_payments sp
       JOIN employees e ON e.id = sp.employee_id
       JOIN payroll_runs r ON r.id = sp.payroll_run_id
       ${whereSql}`,
    )
    .get(...params)) as { c: number } | undefined;

  const rows = await db
    .prepare(
      `SELECT sp.*, e.full_name, e.employee_code, r.period_month
       FROM salary_payments sp
       JOIN employees e ON e.id = sp.employee_id
       JOIN payroll_runs r ON r.id = sp.payroll_run_id
       ${whereSql}
       ORDER BY sp.payment_date DESC, sp.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pagination.limit, pagination.offset);
  return c.json({
    payments: rows,
    pagination: buildPaginationMeta(Number(countRow?.c || 0), pagination.page, pagination.pageSize),
  });
});

export async function processSalaryDisbursement(params: {
  organizationId: string;
  actorUserId: string;
  payslipId: string;
  amount?: number;
  paymentDate?: string;
  method?: string;
  reference?: string;
  status?: "paid" | "failed";
  failureReason?: string;
  idempotencyKey?: string;
}) {
  if (params.idempotencyKey) {
    const dupKey = (await db
      .prepare(`SELECT id, status, amount, reference FROM salary_payments WHERE idempotency_key = ? LIMIT 1`)
      .get(params.idempotencyKey)) as any;
    if (dupKey) {
      return { ok: true as const, alreadyProcessed: true, id: dupKey.id, status: dupKey.status, amount: dupKey.amount, reference: dupKey.reference };
    }
  }

  return await db.transaction(async () => {
    const ps = (await db
      .prepare(
        `SELECT p.*, r.status as run_status, r.organization_id, r.data_scope, r.period_month,
                e.user_id as employee_user_id, e.full_name
         FROM payslips p
         JOIN payroll_runs r ON r.id = p.payroll_run_id
         JOIN employees e ON e.id = p.employee_id
         WHERE p.id = ? AND r.organization_id = ?
         FOR UPDATE OF p`,
      )
      .get(params.payslipId, params.organizationId)) as any;

    if (!ps) return { ok: false as const, statusCode: 404, error: "Payslip not found" };
    if (!["approved", "finalized", "payment_pending", "partially_paid"].includes(ps.run_status)) {
      return {
        ok: false as const,
        statusCode: 409,
        error: `Payroll run must be approved before salary payment (current status: ${ps.run_status})`,
      };
    }

    const netPaise = toPaise(ps.net);
    const paidSoFarPaise = toPaise(ps.paid_amount || 0);
    const outstandingPaise = Math.max(0, netPaise - paidSoFarPaise);
    if (outstandingPaise <= 0 || ps.payment_status === "paid") {
      return { ok: false as const, statusCode: 409, error: "Payslip is already paid in full" };
    }

    const payAmountPaise = params.amount != null ? toPaise(params.amount) : outstandingPaise;
    if (payAmountPaise <= 0 || payAmountPaise > outstandingPaise) {
      return { ok: false as const, statusCode: 400, error: `Invalid payment amount. Remaining balance is ₹${fromPaise(outstandingPaise)}` };
    }

    const safeMethod = ps.data_scope === "test" ? "synthetic_simulation" : params.method || "bank_transfer";
    const spId = id("sp_");
    const payStatus = params.status === "failed" ? "failed" : "paid";
    const payRef = params.reference || `SAL-${spId.slice(-6).toUpperCase()}`;
    const payDate = params.paymentDate || new Date().toISOString().slice(0, 10);

    await db
      .prepare(
        `INSERT INTO salary_payments (
           id, payroll_run_id, payslip_id, employee_id, amount, payment_date,
           method, reference, status, idempotency_key, data_scope, failure_reason,
           attempt_count, reconciled_at, recorded_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        spId,
        ps.payroll_run_id,
        ps.id,
        ps.employee_id,
        fromPaise(payAmountPaise),
        payDate,
        safeMethod,
        payRef,
        payStatus,
        params.idempotencyKey ?? null,
        ps.data_scope || "production",
        params.failureReason ?? null,
        payStatus === "paid" ? nowIso() : null,
        params.actorUserId,
      );

    let nextPsStatus = ps.payment_status || "unpaid";
    if (payStatus === "paid") {
      const nextPaidPaise = paidSoFarPaise + payAmountPaise;
      const nextOutPaise = Math.max(0, netPaise - nextPaidPaise);
      nextPsStatus = nextOutPaise === 0 ? "paid" : "partially_paid";
      await db
        .prepare(`UPDATE payslips SET payment_status = ?, paid_amount = ?, outstanding_amount = ? WHERE id = ?`)
        .run(nextPsStatus, fromPaise(nextPaidPaise), fromPaise(nextOutPaise), ps.id);
    } else {
      nextPsStatus = "failed";
      await db.prepare(`UPDATE payslips SET payment_status = 'failed' WHERE id = ?`).run(ps.id);
    }

    const stats = (await db
      .prepare(
        `SELECT COUNT(*) as total,
                COUNT(CASE WHEN payment_status = 'paid' THEN 1 END) as paid_cnt,
                COUNT(CASE WHEN payment_status IN ('paid','partially_paid') THEN 1 END) as any_paid
         FROM payslips WHERE payroll_run_id = ?`,
      )
      .get(ps.payroll_run_id)) as { total: number; paid_cnt: number; any_paid: number };

    const nextRunStatus =
      stats.paid_cnt === stats.total && stats.total > 0
        ? "paid"
        : stats.any_paid > 0
          ? "partially_paid"
          : ps.run_status;

    await db.prepare(`UPDATE payroll_runs SET status = ? WHERE id = ?`).run(nextRunStatus, ps.payroll_run_id);

    await auditExtended({
      actorUserId: params.actorUserId,
      organizationId: params.organizationId,
      action: payStatus === "paid" ? "salary_payment_recorded" : "salary_payment_failed",
      entityType: "salary_payment",
      entityId: spId,
      newValue: { payslipId: ps.id, amount: fromPaise(payAmountPaise), reference: payRef, status: payStatus, dataScope: ps.data_scope },
    });

    return {
      ok: true as const,
      alreadyProcessed: false,
      id: spId,
      status: payStatus,
      amount: fromPaise(payAmountPaise),
      reference: payRef,
      payslipStatus: nextPsStatus,
      runStatus: nextRunStatus,
      notifyUser:
        payStatus === "paid" && ps.data_scope === "production" && ps.employee_user_id
          ? {
              userId: ps.employee_user_id as string,
              title: `Salary payment confirmed (${ps.period_month})`,
              body: `₹${fromPaise(payAmountPaise).toLocaleString("en-IN")} recorded (Ref: ${payRef}).`,
              category: "payroll",
              meta: { paymentId: spId, payslipId: ps.id, path: "/app/employee/salary" },
              dedupeKey: `sal_paid:${spId}`,
            }
          : null,
    };
  })();
}

payrollAdminRoutes.post("/payments", requirePermission("payroll", "approve"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    payslipId?: string;
    amount?: number;
    paymentDate?: string;
    method?: string;
    reference?: string;
    status?: "paid" | "failed";
    failureReason?: string;
    idempotencyKey?: string;
  };
  if (!body.payslipId) return c.json({ error: "payslipId is required" }, 400);
  const res = await processSalaryDisbursement({
    organizationId: user.organization_id!,
    actorUserId: user.id,
    payslipId: body.payslipId,
    amount: body.amount,
    paymentDate: body.paymentDate,
    method: body.method,
    reference: body.reference,
    status: body.status,
    failureReason: body.failureReason,
    idempotencyKey: body.idempotencyKey,
  });
  if (!res.ok) return c.json({ error: res.error }, res.statusCode as any);
  if ("notifyUser" in res && res.notifyUser) {
    await dispatchNotifications([res.notifyUser]);
  }
  return c.json(res, res.alreadyProcessed ? 200 : 201);
});

payrollAdminRoutes.post("/payments/bulk", requirePermission("payroll", "approve"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    payslipIds?: string[];
    paymentDate?: string;
    method?: string;
    referencePrefix?: string;
    idempotencyKey?: string;
  };
  const ids = Array.from(new Set((body.payslipIds || []).map(String).filter(Boolean)));
  if (!ids.length) return c.json({ error: "Select at least one payslip" }, 400);

  const succeeded: string[] = [];
  const failed: Array<{ payslipId: string; error: string }> = [];
  const toNotify: any[] = [];

  for (const pid of ids) {
    const r = await processSalaryDisbursement({
      organizationId: user.organization_id!,
      actorUserId: user.id,
      payslipId: pid,
      paymentDate: body.paymentDate,
      method: body.method,
      reference: body.referencePrefix ? `${body.referencePrefix}-${pid.slice(-4).toUpperCase()}` : undefined,
      idempotencyKey: body.idempotencyKey ? `${body.idempotencyKey}:${pid}` : undefined,
    });
    if (r.ok) {
      succeeded.push(r.id);
      if ("notifyUser" in r && r.notifyUser) toNotify.push(r.notifyUser);
    } else {
      failed.push({ payslipId: pid, error: r.error });
    }
  }
  if (toNotify.length) await dispatchNotifications(toNotify);
  return c.json({ ok: true, succeeded, failed });
});

payrollAdminRoutes.post("/payments/:id/retry", requirePermission("payroll", "approve"), async (c) => {
  const user = c.get("user");
  const spId = String(c.req.param("id") || "");
  if (!spId) return c.json({ error: "Payment ID required" }, 400);
  const prev = (await db
    .prepare(
      `SELECT sp.* FROM salary_payments sp
       JOIN payroll_runs r ON r.id = sp.payroll_run_id
       WHERE sp.id = ? AND r.organization_id = ?`,
    )
    .get(spId, user.organization_id)) as any;
  if (!prev) return c.json({ error: "Payment record not found" }, 404);
  if (prev.status !== "failed") return c.json({ error: "Only failed payments can be retried" }, 409);

  const r = await processSalaryDisbursement({
    organizationId: user.organization_id!,
    actorUserId: user.id,
    payslipId: prev.payslip_id,
    amount: prev.amount,
    method: prev.method,
    reference: `RETRY-${prev.reference || spId.slice(-5).toUpperCase()}`,
  });
  if (!r.ok) return c.json({ error: r.error }, r.statusCode as any);
  return c.json(r, 201);
});

// ─── Super Admin Cron & Automation Configuration / Execution ──────────────────
payrollAdminRoutes.get("/automation/settings", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const settings = await getOrCreateAutomationSettings(user.organization_id);
  const runs = await db
    .prepare(`SELECT * FROM cron_job_runs WHERE organization_id = ? ORDER BY started_at DESC LIMIT 30`)
    .all(user.organization_id);
  const lastSuccess = (runs as any[]).find((r) => ["completed", "completed_with_exceptions"].includes(r.status)) || null;
  const lastRun = (runs as any[])[0] || null;
  const outboxPending = (await db
    .prepare(`SELECT COUNT(*) as c FROM notification_outbox WHERE organization_id = ? AND status IN ('pending', 'failed')`)
    .get(user.organization_id)) as { c: number } | undefined;

  return c.json({
    settings,
    nextScheduledExecution: computeNextRunIso(settings),
    lastExecution: lastRun,
    lastSuccessfulExecution: lastSuccess,
    runs,
    pendingOutboxNotifications: Number(outboxPending?.c || 0),
  });
});

payrollAdminRoutes.put("/automation/settings", async (c) => {
  const user = c.get("user");
  if (user.role !== "super_admin") {
    return c.json({ error: "Forbidden: Super Admin authorization required to modify automation settings" }, 403);
  }
  const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
  const prev = await getOrCreateAutomationSettings(user.organization_id!);

  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  const morningTime = String(body.morningTime ?? prev.morning_time).trim();
  const nightTime = String(body.nightTime ?? prev.night_time).trim();
  if (!timeRe.test(morningTime) || !timeRe.test(nightTime)) {
    return c.json({ error: "morningTime and nightTime must be valid HH:MM (24h)" }, 400);
  }
  const tz = String(body.timezone ?? prev.timezone).trim();
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  } catch {
    return c.json({ error: `Invalid IANA timezone: ${tz}` }, 400);
  }

  const next = {
    automation_enabled: body.automationEnabled !== undefined ? (body.automationEnabled ? 1 : 0) : prev.automation_enabled,
    morning_enabled: body.morningEnabled !== undefined ? (body.morningEnabled ? 1 : 0) : prev.morning_enabled,
    morning_time: morningTime,
    night_enabled: body.nightEnabled !== undefined ? (body.nightEnabled ? 1 : 0) : prev.night_enabled,
    night_time: nightTime,
    timezone: tz,
    payroll_cycle: String(body.payrollCycle ?? prev.payroll_cycle),
    month_end_preview_days_before: Math.max(0, Math.min(7, Number(body.monthEndPreviewDaysBefore ?? prev.month_end_preview_days_before))),
    verification_cutoff_hours: Math.max(1, Math.min(120, Number(body.verificationCutoffHours ?? prev.verification_cutoff_hours))),
    offline_grace_minutes: Math.max(0, Math.min(720, Number(body.offlineGraceMinutes ?? prev.offline_grace_minutes))),
    auto_finalization_enabled:
      body.autoFinalizationEnabled !== undefined ? (body.autoFinalizationEnabled ? 1 : 0) : prev.auto_finalization_enabled,
    auto_payroll_enabled: body.autoPayrollEnabled !== undefined ? (body.autoPayrollEnabled ? 1 : 0) : prev.auto_payroll_enabled,
    max_retries: Math.max(0, Math.min(10, Number(body.maxRetries ?? prev.max_retries))),
    retry_delay_seconds: Math.max(5, Math.min(3600, Number(body.retryDelaySeconds ?? prev.retry_delay_seconds))),
    execution_timeout_seconds: Math.max(5, Math.min(300, Number(body.executionTimeoutSeconds ?? prev.execution_timeout_seconds))),
    catch_up_limit_days: Math.max(1, Math.min(31, Number(body.catchUpLimitDays ?? prev.catch_up_limit_days))),
    process_production_scope:
      body.processProductionScope !== undefined ? (body.processProductionScope ? 1 : 0) : prev.process_production_scope,
    process_test_scope: body.processTestScope !== undefined ? (body.processTestScope ? 1 : 0) : prev.process_test_scope,
  };

  const updatedAt = nowIso();
  await db
    .prepare(
      `UPDATE automation_settings
       SET automation_enabled = ?, morning_enabled = ?, morning_time = ?,
           night_enabled = ?, night_time = ?, timezone = ?, payroll_cycle = ?,
           month_end_preview_days_before = ?, verification_cutoff_hours = ?,
           offline_grace_minutes = ?, auto_finalization_enabled = ?, auto_payroll_enabled = ?,
           max_retries = ?, retry_delay_seconds = ?, execution_timeout_seconds = ?,
           catch_up_limit_days = ?, process_production_scope = ?, process_test_scope = ?,
           updated_by = ?, updated_at = ?
       WHERE organization_id = ?`,
    )
    .run(
      next.automation_enabled,
      next.morning_enabled,
      next.morning_time,
      next.night_enabled,
      next.night_time,
      next.timezone,
      next.payroll_cycle,
      next.month_end_preview_days_before,
      next.verification_cutoff_hours,
      next.offline_grace_minutes,
      next.auto_finalization_enabled,
      next.auto_payroll_enabled,
      next.max_retries,
      next.retry_delay_seconds,
      next.execution_timeout_seconds,
      next.catch_up_limit_days,
      next.process_production_scope,
      next.process_test_scope,
      user.id,
      updatedAt,
      user.organization_id,
    );

  await auditExtended({
    actorUserId: user.id,
    organizationId: user.organization_id,
    action: "automation_settings_updated",
    entityType: "automation_settings",
    entityId: prev.id,
    previousValue: prev,
    newValue: next,
  });

  const updated = await getOrCreateAutomationSettings(user.organization_id!);
  const isCustomSchedule = updated.morning_time !== "09:30" || updated.night_time !== "23:30" || updated.timezone !== "Asia/Kolkata";
  const hasDynamicDispatcher = process.env.SENTRICORE_DYNAMIC_CRON_DISPATCHER === "1";
  const schedulerSyncWarning =
    isCustomSchedule && !hasDynamicDispatcher
      ? "Schedule saved to database. Note: Native vercel.json crons fire only at 09:30 AM & 11:30 PM IST; point an external/Pro dispatcher (e.g. every 15 min) to /api/cron/dispatch so custom timings trigger automatically."
      : null;

  return c.json({
    ok: true,
    settings: updated,
    nextScheduledExecution: computeNextRunIso(updated),
    dynamicDispatcherActive: hasDynamicDispatcher,
    schedulerSyncWarning,
  });
});

payrollAdminRoutes.post("/automation/run-now", async (c) => {
  const user = c.get("user");
  if (user.role !== "super_admin") {
    return c.json({ error: "Forbidden: Super Admin access required" }, 403);
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    jobType?: CronJobType;
    scope?: string;
    periodMonth?: string;
  };
  const orgWide = await isOrgWideUser(user);
  const res = await executeAutomationJob({
    organizationId: user.organization_id!,
    jobType: body.jobType || "night",
    executionSource: "manual",
    dataScope: resolveDataScope(body.scope),
    branchId: orgWide ? null : user.branch_id ?? null,
    periodMonth: body.periodMonth,
    triggeredBy: user.id,
    dryRun: false,
  });
  return c.json(res);
});

payrollAdminRoutes.post("/automation/dry-run", requirePermission("payroll", "view"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    jobType?: CronJobType;
    scope?: string;
    periodMonth?: string;
  };
  const orgWide = await isOrgWideUser(user);
  const res = await executeAutomationJob({
    organizationId: user.organization_id!,
    jobType: body.jobType || "preview",
    executionSource: "dry_run",
    dataScope: resolveDataScope(body.scope),
    branchId: orgWide ? null : user.branch_id ?? null,
    periodMonth: body.periodMonth,
    triggeredBy: user.id,
    dryRun: true,
  });
  return c.json(res);
});

payrollAdminRoutes.post("/automation/runs/:id/retry", async (c) => {
  const user = c.get("user");
  if (user.role !== "super_admin") {
    return c.json({ error: "Forbidden: Super Admin access required" }, 403);
  }
  const prev = (await db
    .prepare(`SELECT * FROM cron_job_runs WHERE id = ? AND organization_id = ?`)
    .get(c.req.param("id"), user.organization_id)) as any;
  if (!prev) return c.json({ error: "Automation run not found" }, 404);

  const res = await executeAutomationJob({
    organizationId: user.organization_id!,
    jobType: (prev.job_type as CronJobType) || "retry",
    executionSource: "retry",
    dataScope: resolveDataScope(prev.data_scope),
    branchId: prev.branch_id ?? null,
    periodMonth: prev.period_month,
    triggeredBy: user.id,
    attemptNumber: Number(prev.attempt_number || 1) + 1,
    dryRun: false,
  });
  return c.json(res);
});
