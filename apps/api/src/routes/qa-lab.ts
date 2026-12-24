import { Hono, type MiddlewareHandler } from "hono";
import { db } from "../db/index.js";
import { requirePermission } from "../middleware/auth.js";
import {
  assertLocalQaLabEnvironment,
  clearAllQaHistory,
  compareQaRuns,
  createOrUpdateQaRun,
  evaluateQaRunResults,
  executeQaSafeCleanup,
  executeQaVerifyAction,
  executeQaWorkflowStep,
  getQaMatrixData,
  getQaPreflightReport,
  getQaResetPreview,
  getQaRunDetails,
  getQaSafeCleanupPreview,
  listQaHistoryAndSaved,
  prepareQaTestData,
  rejectQaPayrollRun,
  removeQaRun,
  repeatQaRun,
  resetAllActiveQaRuns,
  resetAndStartNewQaRun,
  resetQaRun,
  runAllQaScenarios,
  runCompleteQaFlow,
  saveQaScenarioTemplate,
  updateQaRunVirtualClock,
  type QaCellConfig,
  type QaWorkflowStepKey,
} from "../services/qa-testing-lab.js";

export const qaLabRoutes = new Hono();

/**
 * Public-status endpoint (authenticated Admin) so UI knows cleanly whether QA Testing Lab is enabled
 * for the current Super Admin & local database without throwing errors on normal production views.
 */
qaLabRoutes.get("/status", async (c) => {
  const user = c.get("user");
  const isSuperAdmin = user?.role === "super_admin";
  if (!isSuperAdmin) {
    return c.json({ enabled: false, roleAllowed: false, reason: "Super Admin access required" });
  }
  const guard = await assertLocalQaLabEnvironment();
  return c.json({
    enabled: guard.ok,
    roleAllowed: true,
    databaseName: guard.ok ? guard.databaseName : undefined,
    serverAddr: guard.ok ? guard.serverAddr : undefined,
    reason: guard.ok ? undefined : guard.reason,
  });
});

const requireQaLabGuard: MiddlewareHandler = async (c, next) => {
  const user = c.get("user");
  if (!user || user.role !== "super_admin") {
    return c.json({ error: "Forbidden: QA Testing Lab is restricted to Super Admin" }, 403);
  }
  const guard = await assertLocalQaLabEnvironment();
  if (!guard.ok) {
    return c.json({ error: guard.reason }, guard.statusCode as 403 | 500);
  }
  await next();
};

qaLabRoutes.use("/*", requirePermission("administration", "view"), requireQaLabGuard);

qaLabRoutes.get("/matrix", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const fromDate = c.req.query("fromDate") || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const toDate = c.req.query("toDate") || fromDate;
  const shiftType = (c.req.query("shiftType") || "all") as "all" | "day" | "night";

  const data = await getQaMatrixData({
    organizationId: user.organization_id,
    clientId: c.req.query("clientId") || undefined,
    siteId: c.req.query("siteId") || undefined,
    contractId: c.req.query("contractId") || undefined,
    employeeId: c.req.query("employeeId") || undefined,
    shiftType,
    fromDate,
    toDate,
    qaRunId: c.req.query("qaRunId") || undefined,
  });
  return c.json(data);
});

qaLabRoutes.get("/history", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const data = await listQaHistoryAndSaved(user.organization_id);
  return c.json(data);
});

qaLabRoutes.get("/runs/:id", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const run = await getQaRunDetails(c.req.param("id"), user.organization_id);
  if (!run) return c.json({ error: "QA Run not found" }, 404);
  return c.json({ run });
});

qaLabRoutes.post("/runs", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    qaRunId?: string;
    clientId?: string;
    siteId?: string;
    contractId?: string;
    title?: string;
    periodFrom: string;
    periodTo: string;
    shiftFilter?: "all" | "day" | "night";
    virtualClockAt?: string;
    scenarios: QaCellConfig[];
  };
  if (!body.periodFrom || !body.periodTo || !Array.isArray(body.scenarios)) {
    return c.json({ error: "periodFrom, periodTo, and scenarios[] are required" }, 400);
  }
  const run = await createOrUpdateQaRun({
    qaRunId: body.qaRunId,
    organizationId: user.organization_id,
    userId: user.id,
    clientId: body.clientId ?? null,
    siteId: body.siteId ?? null,
    contractId: body.contractId ?? null,
    title: body.title,
    periodFrom: body.periodFrom,
    periodTo: body.periodTo,
    shiftFilter: body.shiftFilter || "all",
    virtualClockAt: body.virtualClockAt,
    scenarios: body.scenarios,
  });
  return c.json({ run });
});

qaLabRoutes.post("/runs/:id/clock", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { virtualClockAt?: string };
  if (!body.virtualClockAt) return c.json({ error: "virtualClockAt is required" }, 400);
  const res = await updateQaRunVirtualClock({
    qaRunId: c.req.param("id"),
    organizationId: user.organization_id,
    virtualClockAt: body.virtualClockAt,
  });
  return c.json(res);
});

qaLabRoutes.post("/runs/:id/step", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    stepKey?: QaWorkflowStepKey;
    virtualClockAt?: string;
    remarks?: string;
    paymentPercent?: number;
  };
  if (!body.stepKey) return c.json({ error: "stepKey is required" }, 400);
  const res = await executeQaWorkflowStep({
    qaRunId: c.req.param("id"),
    organizationId: user.organization_id,
    actorUserId: user.id,
    stepKey: body.stepKey,
    virtualClockAt: body.virtualClockAt,
    remarks: body.remarks,
    paymentPercent: body.paymentPercent,
  });
  if (!res.ok) return c.json({ error: (res as { error?: string }).error || "Step failed" }, res.statusCode as 400 | 403 | 404 | 409 | 500);
  return c.json(res);
});

qaLabRoutes.post("/runs/:id/run-complete", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { remarks?: string };
  const res = await runCompleteQaFlow({
    qaRunId: c.req.param("id"),
    organizationId: user.organization_id,
    actorUserId: user.id,
    remarks: body.remarks,
  });
  if (!res.ok) return c.json({ error: (res as { error?: string }).error || "Step failed" }, res.statusCode as 400 | 403 | 404 | 409 | 500);
  return c.json({ ok: true, run: res.run });
});

qaLabRoutes.post("/runs/:id/verify-action", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    actorUserId?: string;
    mode?: "supervisor" | "admin";
    attendanceId?: string;
    correctionId?: string;
    overtimeId?: string;
    decision?: "approved" | "rejected";
    remarks?: string;
    approvedHours?: number;
  };
  const outcome = await executeQaVerifyAction({
    qaRunId: c.req.param("id"),
    organizationId: user.organization_id,
    actorUserId: body.actorUserId || user.id,
    mode: body.mode || "admin",
    attendanceId: body.attendanceId,
    correctionId: body.correctionId,
    overtimeId: body.overtimeId,
    decision: body.decision || "approved",
    remarks: body.remarks,
    approvedHours: body.approvedHours,
  });
  const run = await evaluateQaRunResults(c.req.param("id"), user.organization_id);
  if (!outcome.ok) {
    return c.json({ ok: false, error: outcome.message, run }, outcome.statusCode as 400 | 403 | 404 | 409);
  }
  return c.json({ ok: true, message: outcome.message, run });
});

qaLabRoutes.get("/runs/:id/reset-preview", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const preview = await getQaResetPreview(c.req.param("id"), user.organization_id);
  if (!preview) return c.json({ error: "QA Run not found" }, 404);
  return c.json({ preview });
});

qaLabRoutes.post("/runs/:id/reset", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const res = await resetQaRun(c.req.param("id"), user.organization_id, user.id);
  if (!res.ok) return c.json({ error: res.error }, res.statusCode as 403 | 404 | 409 | 500);
  return c.json(res);
});

qaLabRoutes.delete("/runs/:id", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const res = await removeQaRun(c.req.param("id"), user.organization_id, user.id);
  if (!res.ok) return c.json({ error: res.error }, res.statusCode as 403 | 404 | 409 | 500);
  return c.json(res);
});

qaLabRoutes.post("/history/reset-all", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const res = await resetAllActiveQaRuns(user.organization_id, user.id);
  if (!res.ok) return c.json({ error: res.error, failedRunId: (res as any).failedRunId }, res.statusCode as 403 | 404 | 409 | 500);
  return c.json(res);
});

qaLabRoutes.post("/history/clear-all", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { confirmClearAll?: boolean };
  const res = await clearAllQaHistory({
    organizationId: user.organization_id,
    actorUserId: user.id,
    confirmClearAll: Boolean(body.confirmClearAll),
  });
  if (!res.ok) return c.json({ error: res.error }, res.statusCode as 400 | 403 | 404 | 409 | 500);
  return c.json(res);
});

qaLabRoutes.post("/runs/:id/reset-and-new", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const res = await resetAndStartNewQaRun({
    qaRunId: c.req.param("id"),
    organizationId: user.organization_id,
    userId: user.id,
  });
  if (!res.ok) return c.json({ error: (res as any).error || "Failed" }, res.statusCode as 403 | 404 | 409 | 500);
  return c.json(res);
});

qaLabRoutes.post("/runs/:id/reject-payroll", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { reason?: string };
  if (!body.reason?.trim()) return c.json({ error: "Rejection reason required" }, 400);
  const res = await rejectQaPayrollRun({
    qaRunId: c.req.param("id"),
    organizationId: user.organization_id,
    actorUserId: user.id,
    reason: body.reason.trim(),
  });
  if (!res.ok) return c.json({ error: (res as any).error }, res.statusCode as 403 | 404 | 409 | 500);
  return c.json(res);
});

qaLabRoutes.post("/run-all-scenarios", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    clientId?: string;
    siteId?: string;
    periodFrom: string;
    periodTo: string;
  };
  if (!body.periodFrom || !body.periodTo) return c.json({ error: "periodFrom and periodTo are required" }, 400);
  const res = await runAllQaScenarios({
    organizationId: user.organization_id,
    userId: user.id,
    clientId: body.clientId,
    siteId: body.siteId,
    periodFrom: body.periodFrom,
    periodTo: body.periodTo,
  });
  if (!res.ok) return c.json({ error: (res as any).error }, res.statusCode as 400 | 403 | 500);
  return c.json(res);
});

qaLabRoutes.get("/preflight", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const fromDate = c.req.query("fromDate") || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const toDate = c.req.query("toDate") || fromDate;
  const res = await getQaPreflightReport({
    organizationId: user.organization_id,
    clientId: c.req.query("clientId") || undefined,
    siteId: c.req.query("siteId") || undefined,
    contractId: c.req.query("contractId") || undefined,
    periodFrom: fromDate,
    periodTo: toDate,
    qaRunId: c.req.query("qaRunId") || undefined,
  });
  if (!res.ok) return c.json({ error: (res as any).error }, res.statusCode as 403 | 500);
  return c.json(res);
});

qaLabRoutes.post("/prepare-test-data", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    periodMonth?: string;
    previewOnly?: boolean;
    validatePolicyIfMissing?: boolean;
    defaultsByDesignation?: Record<string, { basicSalary?: number; hra?: number; conveyance?: number; specialAllowance?: number; overtimeHourlyRate?: number }>;
  };
  const periodMonth = body.periodMonth || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
  const res = await prepareQaTestData({
    organizationId: user.organization_id,
    actorUserId: user.id,
    periodMonth,
    previewOnly: body.previewOnly,
    validatePolicyIfMissing: body.validatePolicyIfMissing,
    defaultsByDesignation: body.defaultsByDesignation,
  });
  if (!res.ok) return c.json({ error: (res as any).error }, res.statusCode as 400 | 403 | 500);
  return c.json(res);
});

qaLabRoutes.get("/cleanup-preview", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const periodMonth = c.req.query("periodMonth") || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
  const res = await getQaSafeCleanupPreview({
    organizationId: user.organization_id,
    periodMonth,
  });
  if (!res.ok) return c.json({ error: (res as any).error }, res.statusCode as 403 | 500);
  return c.json(res);
});

qaLabRoutes.post("/cleanup-execute", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    periodMonth?: string;
    confirmCleanup?: boolean;
    restoreCompletedShifts?: boolean;
  };
  const periodMonth = body.periodMonth || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
  const res = await executeQaSafeCleanup({
    organizationId: user.organization_id,
    actorUserId: user.id,
    periodMonth,
    confirmCleanup: Boolean(body.confirmCleanup),
    restoreCompletedShifts: body.restoreCompletedShifts,
  });
  if (!res.ok) return c.json({ error: (res as any).error }, res.statusCode as 400 | 403 | 500);
  return c.json(res);
});

qaLabRoutes.post("/runs/:id/repeat", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const run = await repeatQaRun({
    sourceRunId: c.req.param("id"),
    organizationId: user.organization_id,
    userId: user.id,
  });
  if (!run) return c.json({ error: "Source QA run not found" }, 404);
  return c.json({ run });
});

qaLabRoutes.get("/compare", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const runAId = c.req.query("runA") || "";
  const runBId = c.req.query("runB") || "";
  if (!runAId || !runBId) return c.json({ error: "runA and runB query params are required" }, 400);
  const data = await compareQaRuns({ organizationId: user.organization_id, runAId, runBId });
  if (!data) return c.json({ error: "One or both QA runs not found" }, 404);
  return c.json(data);
});

qaLabRoutes.post("/saved-scenarios", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    description?: string;
    config?: Record<string, any>;
  };
  if (!body.name?.trim() || !body.config) {
    return c.json({ error: "name and config are required" }, 400);
  }
  const saved = await saveQaScenarioTemplate({
    organizationId: user.organization_id,
    userId: user.id,
    name: body.name.trim(),
    description: body.description,
    config: body.config,
  });
  return c.json(saved, 201);
});

qaLabRoutes.get("/runs/:id/actors", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const actors = await db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.role, e.id as employee_id, e.employee_code
       FROM users u
       LEFT JOIN employees e ON e.user_id = u.id
       WHERE u.organization_id = ? AND u.is_active = 1
         AND u.role IN ('super_admin', 'admin', 'hr_manager', 'ops_manager', 'finance_manager', 'supervisor')
       ORDER BY u.role ASC, u.full_name ASC
       LIMIT 100`,
    )
    .all(user.organization_id);
  return c.json({ actors });
});

qaLabRoutes.get("/runs/:id/report", async (c) => {
  const user = c.get("user");
  if (!user.organization_id) return c.json({ error: "Organization required" }, 403);
  const run = await evaluateQaRunResults(c.req.param("id"), user.organization_id);
  if (!run) return c.json({ error: "QA Run not found" }, 404);
  const format = c.req.query("format") || "json";
  if (format === "csv") {
    const header = [
      "Employee Code",
      "Employee Name",
      "Duty Date",
      "Shift",
      "Scenario",
      "Scheduled Min",
      "Actual Work Min",
      "Late Min",
      "Short Min",
      "Potential OT Min",
      "Approved OT Min",
      "Actual Status",
      "Verification",
      "Payable Units",
      "Salary Net",
      "Evaluation",
      "Error",
    ].join(",");
    const lines = (run.scenarios || []).map((sc: any) =>
      [
        sc.employee_code || "",
        `"${String(sc.employee_name || "").replace(/"/g, '""')}"`,
        sc.duty_date,
        `"${String(sc.shift_name || "").replace(/"/g, '""')}"`,
        sc.scenario_type,
        sc.actual?.scheduledMinutes ?? 0,
        sc.actual?.actualWorkingMinutes ?? 0,
        sc.actual?.lateMinutes ?? 0,
        sc.actual?.shortMinutes ?? 0,
        sc.actual?.potentialOvertimeMinutes ?? 0,
        sc.actual?.approvedOvertimeMinutes ?? 0,
        sc.actual?.attendanceStatus ?? "",
        sc.actual?.verificationStatus ?? "",
        sc.actual?.payableDutyUnits ?? 0,
        sc.actual?.salaryImpactNet ?? "",
        sc.evaluation_status,
        `"${String(sc.evaluation_error || "").replace(/"/g, '""')}"`,
      ].join(","),
    );
    return new Response([header, ...lines].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="qa-report-${run.id}.csv"`,
      },
    });
  }
  return c.json({
    exportedAt: new Date().toISOString(),
    run,
  });
});
