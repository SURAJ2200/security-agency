import { editRecurringGroup, groupEditSchema, GroupEditError } from "../services/edit-recurring-group.js";
import { shiftSupervisorSql } from "../services/shift-reporting.js";
import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { enqueueTimesheetRecalculation } from "../services/attendance-timesheet-engine.js";
import { resolveDataScope } from "../services/data-isolation.js";
import { dispatchNotifications, notify, type NotifyInput } from "../services/notifications.js";
import {
  absoluteIntervalsOverlap,
  addDaysIso,
  computeShiftDurationMinutes,
  intervalsOverlap,
  isOvernightShift,
  toMinutes,
  validateAndCreateShiftGroups,
  type ShiftGroupInput,
} from "../services/shift-scheduler.js";
import {
  addDaysIsoDate,
  buildPaginationMeta,
  parsePagination,
  resolveOperationalShiftStatus,
  todayInTimezone,
} from "../lib/timezone-and-pagination.js";

function isNightOrOvernightShift(startTime: string, endTime: string): boolean {
  return endTime <= startTime || startTime >= "18:00" || startTime < "05:00";
}

function getMonthDateBounds(monthParam?: string | null): { month: string; monthStart: string; monthEnd: string } {
  const fallback = todayInTimezone().slice(0, 7);
  const candidate = String(monthParam || "").trim();
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(candidate) ? candidate : fallback;
  const [y, m] = valid.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    month: valid,
    monthStart: `${valid}-01`,
    monthEnd: `${valid}-${String(lastDay).padStart(2, "0")}`,
  };
}

export const deploymentRoutes = new Hono();
export const rosterRoutes = new Hono();

class TxAbortError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409,
    public readonly body: { error: string },
  ) {
    super(body.error);
  }
}

deploymentRoutes.use("*", requireAuth, requireAdmin);
rosterRoutes.use("*", requireAuth, requireAdmin);

// --- Deployment Plans ---
deploymentRoutes.get("/plans", requirePermission("deployments", "view"), async (c) => {
  const plans = await db
    .prepare(
      `WITH deployment_counts AS (
         SELECT contract_id, site_id, COUNT(*) AS active_count
         FROM deployments
         WHERE status = 'active'
         GROUP BY contract_id, site_id
       )
       SELECT dp.*, cl.name as client_name, s.name as site_name, ctr.contract_code,
              sup.full_name as supervisor_name,
              COALESCE(dc.active_count, 0) as assigned_count
       FROM deployment_plans dp
       JOIN clients cl ON cl.id = dp.client_id
       JOIN client_sites s ON s.id = dp.site_id
       JOIN contracts ctr ON ctr.id = dp.contract_id
       LEFT JOIN deployment_counts dc ON dc.contract_id = dp.contract_id AND dc.site_id = dp.site_id
       LEFT JOIN employees sup ON sup.id = dp.supervisor_id
       ORDER BY dp.created_at DESC`,
    )
    .all() as Array<any>;

  return c.json({
    plans: plans.map((p) => ({
      ...p,
      vacancies: Math.max(0, (p.required_guards || 0) - (p.assigned_count || 0)),
    })),
  });
});

deploymentRoutes.post("/plans", requirePermission("deployments", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    contractId: string;
    siteId: string;
    requiredGuards: number;
    requiredSupervisors?: number;
    supervisorId?: string;
    startDate: string;
    endDate?: string;
  };
  if (!body.contractId || !body.siteId || !body.startDate) {
    return c.json({ error: "contractId, siteId, and startDate are required" }, 400);
  }
  const ctr = await db.prepare(`SELECT * FROM contracts WHERE id = ?`).get(body.contractId) as
    | { id: string; client_id: string; status: string; end_date: string }
    | undefined;
  if (!ctr) return c.json({ error: "Contract not found" }, 404);
  if (!["approved", "active"].includes(ctr.status) || ctr.end_date < new Date().toISOString().slice(0, 10)) {
    return c.json({ error: "Contract is not active or has expired" }, 400);
  }

  const planId = id("dp_");
  const planCode = `DEP-${id("").slice(0, 6).toUpperCase()}`;
  await db.prepare(
    `INSERT INTO deployment_plans (id, plan_code, contract_id, client_id, site_id, required_guards, required_supervisors, supervisor_id, start_date, end_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'partial_staffing')`,
  ).run(
    planId,
    planCode,
    ctr.id,
    ctr.client_id,
    body.siteId,
    body.requiredGuards ?? 1,
    body.requiredSupervisors ?? 0,
    body.supervisorId ?? null,
    body.startDate,
    body.endDate ?? ctr.end_date,
  );
  await auditExtended({
    actorUserId: user.id,
    action: "deployment_plan_created",
    entityType: "deployment_plan",
    entityId: planId,
    organizationId: user.organization_id,
    newValue: { planCode, siteId: body.siteId, requiredGuards: body.requiredGuards },
  });
  return c.json({ id: planId, planCode }, 201);
});

// --- Site Assignments ---
deploymentRoutes.get("/assignments", requirePermission("deployments", "view"), async (c) => {
  const assignments = await db
    .prepare(
      `SELECT d.*, e.full_name, e.employee_code, s.name as site_name, cl.name as client_name, ctr.contract_code
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       JOIN clients cl ON cl.id = d.client_id
       LEFT JOIN contracts ctr ON ctr.id = d.contract_id
       ORDER BY d.created_at DESC`,
    )
    .all();
  return c.json({ assignments });
});

deploymentRoutes.post("/assignments", requirePermission("deployments", "assign"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    contractId: string;
    siteId: string;
    employeeId: string;
    supervisorId?: string;
    shiftStart?: string;
    shiftEnd?: string;
    startDate?: string;
  };
  if (!body.contractId || !body.siteId || !body.employeeId) {
    return c.json({ error: "contractId, siteId, and employeeId are required" }, 400);
  }
  const ctr = await db.prepare(
    `SELECT ctr.*, cl.data_scope as client_scope FROM contracts ctr JOIN clients cl ON cl.id = ctr.client_id WHERE ctr.id = ?`,
  ).get(body.contractId) as
    | { id: string; client_id: string; status: string; end_date: string; start_date: string; data_scope?: string; client_scope?: string }
    | undefined;
  if (!ctr || !["approved", "active"].includes(ctr.status) || ctr.end_date < new Date().toISOString().slice(0, 10)) {
    return c.json({ error: "Cannot assign to an inactive or expired contract" }, 400);
  }

  const emp = await db.prepare(`SELECT * FROM employees WHERE id = ?`).get(body.employeeId) as
    | { id: string; status: string; designation: string; user_id: string | null; data_scope?: string }
    | undefined;
  if (!emp) return c.json({ error: "Employee not found" }, 404);
  if (emp.status !== "active") {
    return c.json({ error: "Inactive or draft employees cannot be deployed" }, 400);
  }
  const targetScope = resolveDataScope(ctr.data_scope || ctr.client_scope);
  if (resolveDataScope(emp.data_scope) !== targetScope) {
    return c.json({ error: "Cross-scope deployment rejected: cannot mix genuine production and synthetic test data" }, 403);
  }

  const dup = await db
    .prepare(`SELECT id FROM deployments WHERE employee_id = ? AND site_id = ? AND status = 'active'`)
    .get(emp.id, body.siteId);
  if (dup) return c.json({ error: "Employee already has an active assignment at this site" }, 409);

  const assignmentStart = body.startDate ||
    [ctr.start_date, new Date().toISOString().slice(0, 10)]
      .map(value => String(value).slice(0, 10))
      .sort()[1];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(assignmentStart) ||
      assignmentStart < String(ctr.start_date).slice(0, 10) ||
      assignmentStart > String(ctr.end_date).slice(0, 10)) {
    return c.json({
      error: "Assignment date must be within the contract period"
    }, 400);
  }

  const depId = id("dep_");
  await db.prepare(
    `INSERT INTO deployments (id, contract_id, client_id, site_id, employee_id, supervisor_id, designation, shift_start, shift_end, start_date, status, data_scope)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
  ).run(
    depId,
    ctr.id,
    ctr.client_id,
    body.siteId,
    emp.id,
    body.supervisorId ?? null,
    emp.designation,
    body.shiftStart || "08:00",
    body.shiftEnd || "20:00",
    assignmentStart,
    targetScope,
  );

  // Update deployment plan status if fully staffed
  const plan = await db
    .prepare(`SELECT id, required_guards FROM deployment_plans WHERE contract_id = ? AND site_id = ?`)
    .get(ctr.id, body.siteId) as { id: string; required_guards: number } | undefined;
  if (plan) {
    const count = (
      await db
        .prepare(`SELECT COUNT(DISTINCT d.employee_id)::int as c FROM deployments d
                    JOIN employees e ON e.id = d.employee_id
                    WHERE d.contract_id = ? AND d.site_id = ? AND d.status = 'active'
                      AND UPPER(COALESCE(e.designation, d.designation, '')) NOT LIKE '%SUPERVISOR%'`)
        .get(ctr.id, body.siteId) as { c: number }
    ).c;
    await db.prepare(`UPDATE deployment_plans SET status = ? WHERE id = ?`).run(
      count >= plan.required_guards ? "active" : "partial_staffing",
      plan.id,
    );
  }

  if (emp.user_id) {
    await notify({
      userId: emp.user_id,
      title: "Deployment assigned",
      body: "You have been assigned to a client site.",
      category: "deployment",
      meta: { depId, siteId: body.siteId },
    });
  }
  await auditExtended({
    actorUserId: user.id,
    action: "workforce_assigned",
    entityType: "deployment",
    entityId: depId,
    organizationId: user.organization_id,
    newValue: { employeeId: emp.id, siteId: body.siteId },
  });
  return c.json({ id: depId }, 201);
});

deploymentRoutes.post("/assignments/:id/release", requirePermission("deployments", "edit"), async (c) => {
  const user = c.get("user");
  const depId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { reason?: string };
  const today = new Date().toISOString().slice(0, 10);

  const dep = (await db
    .prepare(
      `SELECT d.*, cl.organization_id, e.user_id as employee_user_id, e.full_name as employee_name, s.name as site_name
       FROM deployments d
       JOIN clients cl ON cl.id = d.client_id
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       WHERE d.id = ? AND cl.organization_id = ?`,
    )
    .get(depId, user.organization_id)) as Record<string, any> | undefined;

  if (!dep) return c.json({ error: "Assignment not found" }, 404);
  if (dep.status !== "active") return c.json({ error: "Assignment is already closed" }, 409);

  await db.transaction(async () => {
    await db
      .prepare(
        `UPDATE deployments
         SET status = 'released', end_date = ?, termination_reason = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(today, String(body.reason || "").trim() || null, nowIso(), depId);

    // Cancel only future scheduled shifts; preserve historical/past shifts and attendance
    await db
      .prepare(
        `UPDATE shifts
         SET status = 'cancelled', updated_at = ?
         WHERE deployment_id = ? AND shift_date >= ? AND status = 'scheduled'
             AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.shift_id = shifts.id)`,
      )
      .run(nowIso(), depId, today);
  })();

  await auditExtended({
    actorUserId: user.id,
    action: "deployment_released",
    entityType: "deployment",
    entityId: depId,
    organizationId: user.organization_id,
    reason: body.reason,
  });

  if (dep.employee_user_id) {
    await dispatchNotifications([
      {
        userId: dep.employee_user_id,
        title: "Site assignment ended",
        body: `Your deployment at ${dep.site_name} ended effective ${today}.`,
        category: "deployment",
        meta: { depId, siteId: dep.site_id, path: "/app/employee/duty" },
        dedupeKey: `dep_release:${depId}`,
      },
    ]);
  }

  return c.json({ ok: true });
});

deploymentRoutes.patch("/assignments/:id", requirePermission("deployments", "edit"), async (c) => {
  const user = c.get("user");
  const depId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    supervisorId?: string | null;
    siteId?: string;
    startDate?: string;
    endDate?: string;
  };

  const dep = (await db
    .prepare(
      `SELECT d.*, cl.organization_id, ctr.start_date as contract_start, ctr.end_date as contract_end,
              e.user_id as employee_user_id, e.full_name as employee_name
       FROM deployments d
       JOIN clients cl ON cl.id = d.client_id
       JOIN employees e ON e.id = d.employee_id
       LEFT JOIN contracts ctr ON ctr.id = d.contract_id
       WHERE d.id = ? AND cl.organization_id = ?`,
    )
    .get(depId, user.organization_id)) as Record<string, any> | undefined;
  if (!dep) return c.json({ error: "Assignment not found" }, 404);
  if (dep.status !== "active") return c.json({ error: "Only active assignments can be modified" }, 409);

  const nextSiteId = body.siteId || dep.site_id;
  if (body.siteId) {
    const validSite = await db
      .prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`)
      .get(body.siteId, dep.client_id);
    if (!validSite) return c.json({ error: "Site does not belong to this client" }, 400);
  }

  const nextStart = String(body.startDate || dep.start_date).slice(0, 10);
  const nextEnd = String(body.endDate || dep.end_date || dep.contract_end || "").slice(0, 10) || null;
  if (dep.contract_start && nextStart < String(dep.contract_start).slice(0, 10)) {
    return c.json({ error: "Start date cannot precede contract start date" }, 400);
  }
  if (dep.contract_end && nextEnd && nextEnd > String(dep.contract_end).slice(0, 10)) {
    return c.json({ error: "End date cannot exceed contract end date" }, 400);
  }
  if (nextEnd && nextStart > nextEnd) {
    return c.json({ error: "Start date cannot be after end date" }, 400);
  }

  let nextSupervisorId: string | null = dep.supervisor_id ?? null;
  if (body.supervisorId !== undefined) {
    if (!body.supervisorId) {
      nextSupervisorId = null;
    } else {
      const sup = (await db
        .prepare(`SELECT id, user_id, full_name, status FROM employees WHERE id = ? AND organization_id = ?`)
        .get(body.supervisorId, user.organization_id)) as { id: string; user_id: string | null; full_name: string; status: string } | undefined;
      if (!sup || sup.status !== "active") return c.json({ error: "Selected supervisor is not active" }, 400);
      nextSupervisorId = sup.id;
    }
  }

  await db
    .prepare(
      `UPDATE deployments
       SET site_id = ?, supervisor_id = ?, start_date = ?, end_date = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(nextSiteId, nextSupervisorId, nextStart, nextEnd, nowIso(), depId);

  if (nextSupervisorId !== dep.supervisor_id) {
    const today = new Date().toISOString().slice(0, 10);
    await db
      .prepare(`UPDATE shifts SET supervisor_id = ?, updated_at = ? WHERE deployment_id = ? AND shift_date >= ? AND status = 'scheduled'`)
      .run(nextSupervisorId, nowIso(), depId, today);
  }

  await auditExtended({
    actorUserId: user.id,
    action: "deployment_updated",
    entityType: "deployment",
    entityId: depId,
    organizationId: user.organization_id,
    newValue: { siteId: nextSiteId, supervisorId: nextSupervisorId, startDate: nextStart, endDate: nextEnd },
  });

  return c.json({ ok: true });
});

deploymentRoutes.post("/assignments/:id/replace", requirePermission("deployments", "edit"), async (c) => {
  const user = c.get("user");
  const depId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    newEmployeeId?: string;
    effectiveDate?: string;
    reason?: string;
    transferFutureShifts?: boolean;
  };

  if (!body.newEmployeeId) return c.json({ error: "newEmployeeId is required" }, 400);
  const effectiveDate = String(body.effectiveDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const transferShifts = body.transferFutureShifts !== false;

  const notificationsToSend: NotifyInput[] = [];
  const result = await db.transaction(async () => {
    const oldDep = (await db
      .prepare(
        `SELECT d.*, cl.organization_id, cl.data_scope as client_scope, s.name as site_name,
                e.full_name as old_name, e.user_id as old_user_id, e.data_scope as old_emp_scope
         FROM deployments d
         JOIN clients cl ON cl.id = d.client_id
         JOIN client_sites s ON s.id = d.site_id
         JOIN employees e ON e.id = d.employee_id
         WHERE d.id = ? AND cl.organization_id = ?
         FOR UPDATE OF d`,
      )
      .get(depId, user.organization_id)) as Record<string, any> | undefined;
    if (!oldDep) return { status: 404 as const, body: { error: "Deployment not found" } };
    if (oldDep.status !== "active") return { status: 409 as const, body: { error: "Only active deployments can be replaced" } };
    if (oldDep.employee_id === body.newEmployeeId) {
      return { status: 400 as const, body: { error: "Replacement employee must differ from current employee" } };
    }

    const newEmp = (await db
      .prepare(
        `SELECT id, full_name, designation, status, verification_status, training_status, user_id, data_scope
         FROM employees
         WHERE id = ? AND organization_id = ?`,
      )
      .get(body.newEmployeeId, user.organization_id)) as Record<string, any> | undefined;
    if (!newEmp) return { status: 404 as const, body: { error: "Replacement employee not found" } };
    const replaceScope = resolveDataScope(oldDep.data_scope || oldDep.client_scope || oldDep.old_emp_scope);
    if (resolveDataScope(newEmp.data_scope) !== replaceScope) {
      return { status: 403 as const, body: { error: "Cross-scope replacement rejected: cannot mix genuine production and synthetic test data" } };
    }
    const verOk =
      replaceScope === "test"
        ? ["verified", "synthetic_bypass"].includes(newEmp.verification_status)
        : newEmp.verification_status === "verified";
    const trnOk =
      replaceScope === "test"
        ? ["completed", "synthetic_bypass"].includes(newEmp.training_status)
        : newEmp.training_status === "completed";
    if (newEmp.status !== "active" || !verOk || !trnOk) {
      return { status: 400 as const, body: { error: `${newEmp.full_name} is not eligible for deployment` } };
    }

    const dup = await db
      .prepare(`SELECT id FROM deployments WHERE employee_id = ? AND contract_id = ? AND site_id = ? AND status = 'active'`)
      .get(newEmp.id, oldDep.contract_id, oldDep.site_id);
    if (dup) {
      return { status: 409 as const, body: { error: `${newEmp.full_name} already has an active assignment at this site` } };
    }

    const futureShifts = transferShifts
      ? ((await db
          .prepare(
            `SELECT * FROM shifts
             WHERE deployment_id = ? AND shift_date >= ? AND status = 'scheduled'`,
          )
          .all(depId, effectiveDate)) as Array<Record<string, any>>)
      : [];

    for (const fs of futureShifts) {
      const leave = await db
        .prepare(`SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?`)
        .get(newEmp.id, fs.shift_date, fs.shift_date);
      if (leave) {
        return { status: 409 as const, body: { error: `${newEmp.full_name} has approved leave on ${fs.shift_date}` } };
      }
      const prevDate = addDaysIso(String(fs.shift_date).slice(0, 10), -1);
      const nextDate = addDaysIso(String(fs.shift_date).slice(0, 10), 1);
      const existing = (await db
        .prepare(
          `SELECT shift_date, start_time, end_time FROM shifts
           WHERE employee_id = ? AND status != 'cancelled' AND shift_date >= ? AND shift_date <= ?`,
        )
        .all(newEmp.id, prevDate, nextDate)) as Array<{ shift_date: string; start_time: string; end_time: string }>;
      for (const ex of existing) {
        if (absoluteIntervalsOverlap(String(fs.shift_date).slice(0, 10), fs.start_time, fs.end_time, String(ex.shift_date).slice(0, 10), ex.start_time, ex.end_time)) {
          return { status: 409 as const, body: { error: `Shift overlap conflict for ${newEmp.full_name} on ${fs.shift_date}` } };
        }
      }
    }

    const newDepId = id("dep_");
    const hasTransferredShifts = futureShifts.length > 0;
    await db
      .prepare(
        `INSERT INTO deployments (
           id, contract_id, client_id, site_id, employee_id, supervisor_id, designation,
           shift_start, shift_end, start_date, end_date, status, organization_id, assignment_source, pending_shift_assignment, data_scope
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 'replacement', ?, ?)`,
      )
      .run(
        newDepId,
        oldDep.contract_id,
        oldDep.client_id,
        oldDep.site_id,
        newEmp.id,
        oldDep.supervisor_id ?? null,
        newEmp.designation,
        oldDep.shift_start || "08:00",
        oldDep.shift_end || "20:00",
        effectiveDate,
        oldDep.end_date ?? null,
        user.organization_id,
        hasTransferredShifts ? 0 : 1,
        replaceScope,
      );

    await db
      .prepare(
        `UPDATE deployments
         SET status = 'replaced', end_date = ?, replaced_by_deployment_id = ?, termination_reason = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(effectiveDate, newDepId, String(body.reason || "Employee replaced").trim(), nowIso(), depId);

    if (hasTransferredShifts) {
      await db
        .prepare(
          `UPDATE shifts
           SET employee_id = ?, deployment_id = ?, updated_at = ?
           WHERE deployment_id = ? AND shift_date >= ? AND status = 'scheduled'`,
        )
        .run(newEmp.id, newDepId, nowIso(), depId, effectiveDate);
    }

    if (oldDep.old_user_id) {
      notificationsToSend.push({
        userId: oldDep.old_user_id,
        title: "Assignment replaced",
        body: `Your assignment at ${oldDep.site_name} has been replaced effective ${effectiveDate}.`,
        category: "replacement",
        meta: { depId, newDepId, siteId: oldDep.site_id, path: "/app/employee/duty" },
        dedupeKey: `dep_replaced_old:${depId}:${newDepId}`,
      });
    }
    if (newEmp.user_id) {
      notificationsToSend.push({
        userId: newEmp.user_id,
        title: "New replacement assignment",
        body: `You have been assigned to ${oldDep.site_name} effective ${effectiveDate}.`,
        category: "deployment",
        meta: { depId: newDepId, siteId: oldDep.site_id, path: "/app/employee/duty" },
        dedupeKey: `dep_replaced_new:${newDepId}`,
      });
    }
    if (oldDep.supervisor_id) {
      const supUser = (await db.prepare(`SELECT user_id FROM employees WHERE id = ?`).get(oldDep.supervisor_id)) as { user_id: string | null } | undefined;
      if (supUser?.user_id) {
        notificationsToSend.push({
          userId: supUser.user_id,
          title: "Guard replacement updated",
          body: `${newEmp.full_name} replaced ${oldDep.old_name} at ${oldDep.site_name} (${effectiveDate}).`,
          category: "replacement",
          meta: { siteId: oldDep.site_id, path: "/app/supervisor/workforce" },
          dedupeKey: `dep_replaced_sup:${depId}:${newDepId}`,
        });
      }
    }

    await auditExtended({
      actorUserId: user.id,
      action: "deployment_employee_replaced",
      entityType: "deployment",
      entityId: newDepId,
      organizationId: user.organization_id,
      previousValue: { deploymentId: depId, employeeId: oldDep.employee_id },
      newValue: { deploymentId: newDepId, employeeId: newEmp.id, transferredShifts: futureShifts.length },
      reason: body.reason,
    });

    return { status: 201 as const, body: { ok: true, newDeploymentId: newDepId, transferredShifts: futureShifts.length } };
  })();

  if (result.status !== 201) return c.json(result.body, result.status);
  const notificationDelivery = await dispatchNotifications(notificationsToSend);
  return c.json({ ...result.body, notificationDelivery }, 201);
});

deploymentRoutes.get("/availability", requirePermission("deployments", "view"), async (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const employees = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.status, e.verification_status, e.training_status,
         b.name as branch_name,
         (SELECT COUNT(*) FROM deployments d WHERE d.employee_id = e.id AND d.status = 'active') as active_assignments,
         (SELECT COUNT(*) FROM leave_requests lr WHERE lr.employee_id = e.id AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?) as on_leave_today
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.status = 'active'
       ORDER BY active_assignments ASC, e.full_name ASC`,
    )
    .all(today, today);
  return c.json({ workforce: employees });
});

deploymentRoutes.get("/changes", requirePermission("deployments", "view"), async (c) => {
  const changes = await db.prepare(`SELECT * FROM deployment_change_requests ORDER BY created_at DESC`).all();
  return c.json({ changes });
});

// --- Shift Templates & Duty Roster ---
rosterRoutes.get("/templates", requirePermission("rosters", "view"), async (c) => {
  const templates = await db
    .prepare(
      `SELECT t.*, s.name as site_name FROM shift_templates t LEFT JOIN client_sites s ON s.id = t.site_id ORDER BY t.name`,
    )
    .all();
  return c.json({ templates });
});

rosterRoutes.post("/templates", requirePermission("rosters", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    code: string;
    name: string;
    siteId?: string;
    startTime: string;
    endTime: string;
    breakMinutes?: number;
    graceMinutes?: number;
  };
  if (!body.code || !body.name || !body.startTime || !body.endTime) {
    return c.json({ error: "code, name, startTime, and endTime are required" }, 400);
  }
  const tplId = id("stpl_");
  const isOvernight = toMinutes(body.endTime) <= toMinutes(body.startTime) ? 1 : 0;
  await db.prepare(
    `INSERT INTO shift_templates (id, site_id, code, name, start_time, end_time, is_overnight, break_minutes, grace_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    tplId,
    body.siteId ?? null,
    body.code.toUpperCase(),
    body.name,
    body.startTime,
    body.endTime,
    isOvernight,
    body.breakMinutes ?? 30,
    body.graceMinutes ?? 15,
  );
  return c.json({ id: tplId, isOvernight: isOvernight === 1 }, 201);
});

rosterRoutes.get("/calendar-summary", requirePermission("rosters", "view"), async (c) => {
  const user = c.get("user");
  const { month, monthStart, monthEnd } = getMonthDateBounds(c.req.query("month"));
  const clientId = c.req.query("clientId") || "";
  const siteId = c.req.query("siteId") || "";
  const supervisorId = c.req.query("supervisorId") || "";
  const employeeId = c.req.query("employeeId") || "";
  const statusFilter = c.req.query("status") || "";
  const search = (c.req.query("search") || "").trim();

  // 1. Compact Client / Site Staffing & Vacancy Summary (active approved contracts & active sites)
  let siteWhereSql = ` WHERE cl.organization_id = ? AND cl.status = 'active' AND s.status = 'active'`;
  const siteParams: unknown[] = [user.organization_id];
  if (clientId && clientId !== "all") {
    siteWhereSql += ` AND cl.id = ?`;
    siteParams.push(clientId);
  }
  if (siteId && siteId !== "all") {
    siteWhereSql += ` AND s.id = ?`;
    siteParams.push(siteId);
  }
  if (search) {
    const pat = `%${search}%`;
    siteWhereSql += ` AND (LOWER(cl.name) LIKE LOWER(?) OR LOWER(COALESCE(cl.client_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?) OR LOWER(COALESCE(ctr.contract_code, '')) LIKE LOWER(?))`;
    siteParams.push(pat, pat, pat, pat);
  }

  const rawSites = (await db
    .prepare(
      `SELECT cl.id as client_id, cl.client_code, cl.name as client_name, cl.status as client_status,
              s.id as site_id, s.name as site_name, s.address as site_address,
              s.required_guards as site_required_guards, s.required_supervisors as site_required_supervisors,
              ctr.id as contract_id, ctr.contract_code, ctr.start_date as contract_start, ctr.end_date as contract_end,
              COALESCE(NULLIF(ctr.guards_count, 0), dr.guards_required, 0) as contract_required_guards,
              COALESCE(NULLIF(ctr.supervisors_count, 0), dr.supervisors_required, 0) as contract_required_supervisors,
              (SELECT COUNT(*) FROM client_sites s2 WHERE s2.client_id = cl.id AND s2.status = 'active') as client_site_count
       FROM client_sites s
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN contracts ctr ON ctr.id = (
         SELECT c2.id FROM contracts c2
         WHERE c2.client_id = cl.id AND c2.status = 'active' AND c2.approval_status = 'approved'
         ORDER BY c2.end_date DESC, c2.created_at DESC
         LIMIT 1
       )
       LEFT JOIN deployment_requests dr ON dr.id = ctr.deployment_request_id
       ${siteWhereSql}
       ORDER BY cl.name ASC, s.name ASC`,
    )
    .all(...siteParams)) as Array<Record<string, any>>;

  const siteIds = rawSites.map((r) => String(r.site_id));
  const siteInClause = siteIds.map(() => "?").join(", ");
  const depRows = siteIds.length
    ? ((await db
        .prepare(
          `SELECT d.site_id, d.employee_id, d.supervisor_id, d.pending_shift_assignment,
                  e.designation, COALESCE(d.designation, '') as dep_designation
           FROM deployments d
           JOIN employees e ON e.id = d.employee_id
           WHERE d.status = 'active' AND d.site_id IN (${siteInClause})`,
        )
        .all(...siteIds)) as Array<Record<string, any>>)
    : [];

  const supAssignRows = siteIds.length
    ? ((await db
        .prepare(
          `SELECT ssa.site_id, ssa.supervisor_employee_id, sup.full_name as supervisor_name, sup.employee_code as supervisor_code
           FROM supervisor_site_assignments ssa
           JOIN employees sup ON sup.id = ssa.supervisor_employee_id
           WHERE ssa.status = 'active' AND sup.status = 'active' AND ssa.site_id IN (${siteInClause})`,
        )
        .all(...siteIds)) as Array<Record<string, any>>)
    : [];

  const guardsBySite = new Map<string, Set<string>>();
  const pendingGuardsBySite = new Map<string, number>();
  const supsBySite = new Map<string, Set<string>>();
  const supNamesBySite = new Map<string, Map<string, string>>();

  for (const r of depRows) {
    const sid = String(r.site_id);
    const isSup = String(r.designation || r.dep_designation || "").toUpperCase().includes("SUPERVISOR");
    if (isSup) {
      if (!supsBySite.has(sid)) supsBySite.set(sid, new Set());
      supsBySite.get(sid)!.add(String(r.employee_id));
    } else {
      if (!guardsBySite.has(sid)) guardsBySite.set(sid, new Set());
      guardsBySite.get(sid)!.add(String(r.employee_id));
      if (Number(r.pending_shift_assignment || 0) === 1) {
        pendingGuardsBySite.set(sid, (pendingGuardsBySite.get(sid) || 0) + 1);
      }
    }
    if (r.supervisor_id) {
      if (!supsBySite.has(sid)) supsBySite.set(sid, new Set());
      supsBySite.get(sid)!.add(String(r.supervisor_id));
    }
  }
  for (const ssa of supAssignRows) {
    const sid = String(ssa.site_id);
    const supId = String(ssa.supervisor_employee_id);
    if (!supsBySite.has(sid)) supsBySite.set(sid, new Set());
    supsBySite.get(sid)!.add(supId);
    if (!supNamesBySite.has(sid)) supNamesBySite.set(sid, new Map());
    supNamesBySite.get(sid)!.set(supId, `${ssa.supervisor_name} (${ssa.supervisor_code})`);
  }

  // Filter sites by supervisorId or employeeId if provided
  const employeeActiveSites =
    employeeId && employeeId !== "all"
      ? new Set(depRows.filter((r) => String(r.employee_id) === employeeId).map((r) => String(r.site_id)))
      : null;

  const contractTotalsSeen = new Set<string>();
  let totalRequiredGuards = 0;
  let totalRequiredSupervisors = 0;
  let totalAssignedGuards = 0;
  const countedSupervisors = new Set<string>();
  let totalPendingShifts = 0;

  const siteSummaries = rawSites
    .filter((row) => {
      const sid = String(row.site_id);
      if (supervisorId && supervisorId !== "all") {
        if (supervisorId === "admin_managed") {
          if ((supsBySite.get(sid)?.size || 0) > 0) return false;
        } else if (!supsBySite.get(sid)?.has(supervisorId)) {
          return false;
        }
      }
      if (employeeActiveSites && !employeeActiveSites.has(sid)) return false;
      return true;
    })
    .map((row) => {
      const sid = String(row.site_id);
      const siteCount = Math.max(1, Number(row.client_site_count || 1));
      const siteReqGuards = Number(row.site_required_guards || 0);
      const ctrReqGuards = Number(row.contract_required_guards || 0);
      const requiredGuards =
        siteReqGuards > 0 ? siteReqGuards : siteCount === 1 ? ctrReqGuards : Math.ceil(ctrReqGuards / siteCount);
      const siteReqSups = Number(row.site_required_supervisors || 0);
      const ctrReqSups = Number(row.contract_required_supervisors || 0);
      const requiredSupervisors =
        siteReqSups > 0 ? siteReqSups : siteCount === 1 ? ctrReqSups : Math.ceil(ctrReqSups / siteCount);

      const assignedGuards = guardsBySite.get(sid)?.size || 0;
      const assignedSupervisors = supsBySite.get(sid)?.size || 0;
      const guardVacancies = Math.max(0, requiredGuards - assignedGuards);
      const supervisorVacancies = Math.max(0, requiredSupervisors - assignedSupervisors);
      const pendingShiftCount = pendingGuardsBySite.get(sid) || 0;

      // Accurate org/filtered totals without double-counting multi-site contracts when site requirements fallback to contract level
      const ctrKey = row.contract_id ? String(row.contract_id) : `site:${sid}`;
      if (siteId && siteId !== "all") {
        totalRequiredGuards += requiredGuards;
        totalRequiredSupervisors += requiredSupervisors;
      } else if (!contractTotalsSeen.has(ctrKey)) {
        contractTotalsSeen.add(ctrKey);
        totalRequiredGuards += row.contract_id ? ctrReqGuards : siteReqGuards;
        totalRequiredSupervisors += row.contract_id ? ctrReqSups : siteReqSups;
      }
      totalAssignedGuards += assignedGuards;
      for (const supId of supsBySite.get(sid) ?? []) countedSupervisors.add(supId);
      totalPendingShifts += pendingShiftCount;

      return {
        client_id: row.client_id,
        client_code: row.client_code,
        client_name: row.client_name,
        site_id: sid,
        site_name: row.site_name,
        site_address: row.site_address,
        contract_id: row.contract_id,
        contract_code: row.contract_code,
        contract_start: row.contract_start ? String(row.contract_start).slice(0, 10) : null,
        contract_end: row.contract_end ? String(row.contract_end).slice(0, 10) : null,
        required_guards: requiredGuards,
        assigned_guards: assignedGuards,
        guard_vacancies: guardVacancies,
        required_supervisors: requiredSupervisors,
        assigned_supervisors: assignedSupervisors,
        supervisor_vacancies: supervisorVacancies,
        total_vacancies: guardVacancies + supervisorVacancies,
        pending_shift_count: pendingShiftCount,
        supervisors: Array.from(supNamesBySite.get(sid)?.entries() || []).map(([id, label]) => ({ id, label })),
      };
    });

  // 2. Aggregated Monthly Calendar Counts (IST duty dates)
  let calWhereSql = ` WHERE cl.organization_id = ? AND sh.shift_date >= ? AND sh.shift_date <= ?`;
  const calParams: unknown[] = [user.organization_id, monthStart, monthEnd];
  if (clientId && clientId !== "all") {
    calWhereSql += ` AND s.client_id = ?`;
    calParams.push(clientId);
  }
  if (siteId && siteId !== "all") {
    calWhereSql += ` AND sh.site_id = ?`;
    calParams.push(siteId);
  }
  if (supervisorId && supervisorId !== "all") {
    if (supervisorId === "admin_managed") {
      calWhereSql += ` AND ${shiftSupervisorSql} IS NULL`;
    } else {
      calWhereSql += ` AND ${shiftSupervisorSql} = ?`;
      calParams.push(supervisorId);
    }
  }
  if (employeeId && employeeId !== "all") {
    calWhereSql += ` AND sh.employee_id = ?`;
    calParams.push(employeeId);
  }
  if (statusFilter && statusFilter !== "all") {
    calWhereSql += ` AND sh.status = ?`;
    calParams.push(statusFilter);
  } else {
    calWhereSql += ` AND sh.status != 'cancelled'`;
  }
  if (search) {
    const pat = `%${search}%`;
    calWhereSql += ` AND (LOWER(COALESCE(e.full_name, '')) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?) OR LOWER(cl.name) LIKE LOWER(?) OR LOWER(COALESCE(sh.name, '')) LIKE LOWER(?))`;
    calParams.push(pat, pat, pat, pat, pat);
  }

  const dayRows = (await db
    .prepare(
      `SELECT sh.shift_date as date,
              COUNT(*)::int as total_shifts,
              COUNT(CASE WHEN NOT (sh.end_time <= sh.start_time OR sh.start_time >= '18:00' OR sh.start_time < '05:00') THEN 1 END)::int as day_shifts,
              COUNT(CASE WHEN (sh.end_time <= sh.start_time OR sh.start_time >= '18:00' OR sh.start_time < '05:00') THEN 1 END)::int as night_shifts,
              COUNT(CASE WHEN sh.end_time <= sh.start_time THEN 1 END)::int as overnight_shifts,
              COUNT(CASE WHEN sh.uncovered = 1 OR sh.employee_id IS NULL THEN 1 END)::int as uncovered_shifts,
              COUNT(DISTINCT CASE WHEN UPPER(COALESCE(e.designation,'')) NOT LIKE '%SUPERVISOR%' THEN sh.employee_id END)::int as unique_guards,
              COUNT(DISTINCT CASE WHEN UPPER(e.designation) LIKE '%SUPERVISOR%' THEN sh.employee_id ELSE ${shiftSupervisorSql} END)::int as unique_supervisors
       FROM shifts sh
       LEFT JOIN employees e ON e.id = sh.employee_id
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN deployments d ON d.id = sh.deployment_id
       ${calWhereSql}
       GROUP BY sh.shift_date
       ORDER BY sh.shift_date ASC`,
    )
    .all(...calParams)) as Array<Record<string, any>>;

  // 3. Compact supervisor directory for filter & Assign Supervisor modal action (never hundreds of guard rows)
  const supervisorsDirectory = (await db
    .prepare(
      `SELECT id, employee_code, full_name, designation, COALESCE(data_scope, 'production') as data_scope
       FROM employees
       WHERE organization_id = ? AND status = 'active'
         AND UPPER(COALESCE(designation, '')) LIKE '%SUPERVISOR%'
       ORDER BY full_name ASC
       LIMIT 100`,
    )
    .all(user.organization_id)) as Array<Record<string, any>>;

  return c.json({
    month,
    monthStart,
    monthEnd,
    today: todayInTimezone(),
    totals: {
      sites: siteSummaries.length,
      requiredGuards: totalRequiredGuards,
      assignedGuards: totalAssignedGuards,
      guardVacancies: Math.max(0, totalRequiredGuards - totalAssignedGuards),
      requiredSupervisors: totalRequiredSupervisors,
      assignedSupervisors: countedSupervisors.size,
      supervisorVacancies: Math.max(0, totalRequiredSupervisors - countedSupervisors.size),
      totalVacancies: Math.max(0, totalRequiredGuards - totalAssignedGuards) + Math.max(0, totalRequiredSupervisors - countedSupervisors.size),
      pendingShiftCount: totalPendingShifts,
    },
    siteSummaries,
    days: dayRows,
    supervisors: supervisorsDirectory,
  });
});

rosterRoutes.get("/shifts", requirePermission("rosters", "view"), async (c) => {
  const user = c.get("user");
  const date = c.req.query("date");
  const from = c.req.query("from");
  const to = c.req.query("to");
  const clientId = c.req.query("clientId");
  const siteId = c.req.query("siteId");
  const supervisorId = c.req.query("supervisorId");
  const employeeId = c.req.query("employeeId");
  const statusFilter = c.req.query("status");
  const shiftType = c.req.query("shiftType"); // 'day' | 'overnight'
  const isExport = c.req.query("export") === "true" || c.req.query("export") === "1";
  const pagination = parsePagination(c.req.query(), {
    defaultPageSize: 25,
    maxPageSize: isExport ? 5000 : 200,
    sortAllowlist: ["shift_date", "start_time", "employee_name", "site_name"],
    defaultSortBy: "shift_date",
    defaultSortDir: "asc",
  });

  const effectiveSupSql = shiftSupervisorSql;
  const effectiveModeSql = `(CASE
    WHEN ${effectiveSupSql} IS NOT NULL THEN 'supervisor'
    WHEN COALESCE(NULLIF(sh.management_mode, 'unassigned'), d.management_mode, 'unassigned') = 'admin_managed' THEN 'admin_managed'
    ELSE 'unassigned'
  END)`;

  const fromJoin = `
    FROM shifts sh
    LEFT JOIN employees e ON e.id = sh.employee_id
    JOIN client_sites s ON s.id = sh.site_id
    JOIN clients cl ON cl.id = s.client_id
    LEFT JOIN deployments d ON d.id = sh.deployment_id
    LEFT JOIN contracts ctr ON ctr.id = d.contract_id
    LEFT JOIN employees sup ON sup.id = ${effectiveSupSql}
  `;

  let whereSql = ` WHERE cl.organization_id = ?`;
  const params: unknown[] = [user.organization_id];
  if (date) {
    whereSql += ` AND sh.shift_date = ?`;
    params.push(date);
  }
  if (from) {
    whereSql += ` AND sh.shift_date >= ?`;
    params.push(from);
  }
  if (to) {
    whereSql += ` AND sh.shift_date <= ?`;
    params.push(to);
  }
  if (clientId && clientId !== "all") {
    whereSql += ` AND s.client_id = ?`;
    params.push(clientId);
  }
  if (siteId && siteId !== "all") {
    whereSql += ` AND sh.site_id = ?`;
    params.push(siteId);
  }
  if (supervisorId && supervisorId !== "all") {
    if (supervisorId === "admin_managed") {
      whereSql += ` AND ${effectiveModeSql} = 'admin_managed'`;
    } else {
      whereSql += ` AND ${effectiveSupSql} = ?`;
      params.push(supervisorId);
    }
  }
  if (employeeId && employeeId !== "all") {
    whereSql += ` AND sh.employee_id = ?`;
    params.push(employeeId);
  }
  if (c.req.query("excludeCancelled") === "1") whereSql += " AND sh.status != 'cancelled'";
  if (statusFilter && statusFilter !== "all") {
    whereSql += ` AND sh.status = ?`;
    params.push(statusFilter);
  }
  if (shiftType === "overnight") {
    whereSql += ` AND sh.end_time <= sh.start_time`;
  } else if (shiftType === "night") {
    whereSql += ` AND (sh.end_time <= sh.start_time OR sh.start_time >= '18:00' OR sh.start_time < '05:00')`;
  } else if (shiftType === "day") {
    whereSql += ` AND NOT (sh.end_time <= sh.start_time OR sh.start_time >= '18:00' OR sh.start_time < '05:00')`;
  }
  if (pagination.search) {
    whereSql += ` AND (LOWER(COALESCE(e.full_name, '')) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?) OR LOWER(cl.name) LIKE LOWER(?) OR LOWER(COALESCE(sh.name, '')) LIKE LOWER(?))`;
    const pat = `%${pagination.search}%`;
    params.push(pat, pat, pat, pat, pat);
  }

  const countRow = (await db.prepare(`SELECT COUNT(*) as c ${fromJoin} ${whereSql}`).get(...params)) as { c: number } | undefined;
  const total = Number(countRow?.c || 0);

  const sortMap: Record<string, string> = {
    shift_date: "sh.shift_date",
    start_time: "sh.start_time",
    employee_name: "e.full_name",
    site_name: "s.name",
  };
  const sortCol = sortMap[pagination.sortBy] || "sh.shift_date";
  const orderSql = `ORDER BY ${sortCol} ${pagination.sortDir.toUpperCase()}, sh.start_time ASC, s.name ASC`;

  const rawShifts = (await db
    .prepare(
      `SELECT sh.*,
              e.full_name as employee_name, e.employee_code, e.designation, e.photo_url as employee_photo_url,
              s.name as site_name, s.address as site_address, s.client_id,
              cl.name as client_name,
              d.contract_id, ctr.contract_code,
              ${effectiveSupSql} as supervisor_id,
              ${effectiveModeSql} as reporting_mode,
              sup.full_name as supervisor_name, sup.employee_code as supervisor_code
       ${fromJoin}
       ${whereSql}
       ${orderSql}
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pagination.limit, pagination.offset)) as Array<Record<string, any>>;

  const shiftIdsList = rawShifts.map((sh) => String(sh.id)).filter(Boolean);
  const shiftInClause = shiftIdsList.map(() => "?").join(", ");
  const attRows = shiftIdsList.length
    ? ((await db
        .prepare(
          `SELECT a.shift_id, a.type, a.recorded_at, a.validation_status
           FROM attendance a
           WHERE a.shift_id IN (${shiftInClause})
           ORDER BY a.recorded_at ASC`,
        )
        .all(...shiftIdsList)) as Array<{ shift_id: string; type: string; recorded_at: string; validation_status: string | null }>)
    : [];
  const attByShift = new Map<string, { checkInIso?: string; checkOutIso?: string; checkInVer?: string | null; checkOutVer?: string | null }>();
  for (const a of attRows) {
    const sid = String(a.shift_id);
    const cur = attByShift.get(sid) || {};
    if (a.type === "check_in" && !cur.checkInIso) {
      cur.checkInIso = a.recorded_at;
      cur.checkInVer = a.validation_status;
    } else if (a.type === "check_out") {
      cur.checkOutIso = a.recorded_at;
      cur.checkOutVer = a.validation_status;
    }
    attByShift.set(sid, cur);
  }

  let incomingOvernightCount = 0;
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const prevDutyDate = addDaysIsoDate(date, -1);
    const carryRow = (await db
      .prepare(
        `SELECT COUNT(*)::int as c
         FROM shifts sh
         JOIN client_sites s ON s.id = sh.site_id
         JOIN clients cl ON cl.id = s.client_id
         WHERE cl.organization_id = ? AND sh.shift_date = ? AND sh.status != 'cancelled' AND sh.end_time <= sh.start_time
           ${clientId && clientId !== "all" ? "AND s.client_id = ?" : ""}
           ${siteId && siteId !== "all" ? "AND sh.site_id = ?" : ""}`,
      )
      .get(
        user.organization_id,
        prevDutyDate,
        ...(clientId && clientId !== "all" ? [clientId] : []),
        ...(siteId && siteId !== "all" ? [siteId] : []),
      )) as { c: number } | undefined;
    incomingOvernightCount = Number(carryRow?.c || 0);
  }

  const now = new Date();
  const shifts = rawShifts.map((sh) => {
    const overnight = isOvernightShift(sh.start_time, sh.end_time);
    const att = attByShift.get(String(sh.id));
    const opStatus =
      sh.uncovered || !sh.employee_id
        ? { operationalStatus: "unscheduled", operationalLabel: "Uncovered" }
        : resolveOperationalShiftStatus({
            dutyDate: String(sh.shift_date).slice(0, 10),
            startTime: sh.start_time,
            endTime: sh.end_time,
            shiftStatus: sh.status,
            checkInIso: att?.checkInIso || null,
            checkOutIso: att?.checkOutIso || null,
            checkInVerificationStatus: att?.checkInVer || null,
            checkOutVerificationStatus: att?.checkOutVer || null,
            now,
          });
    return {
      ...sh,
      duration_minutes: computeShiftDurationMinutes(sh.start_time, sh.end_time),
      is_overnight: overnight,
      is_night_shift: isNightOrOvernightShift(sh.start_time, sh.end_time),
      ends_on_date: overnight ? addDaysIsoDate(String(sh.shift_date).slice(0, 10), 1) : String(sh.shift_date).slice(0, 10),
      check_in_at: att?.checkInIso || null,
      check_out_at: att?.checkOutIso || null,
      duty_status: opStatus.operationalStatus,
      duty_status_label: opStatus.operationalLabel,
    };
  });

  // Collapsed recurring shift-groups summary (BUG-013) computed efficiently in SQL
  const shiftGroups = (await db
    .prepare(
      `SELECT COALESCE(NULLIF(sh.shift_group_id, ''), COALESCE(sh.employee_id, 'uncovered') || ':' || sh.site_id || ':' || sh.start_time || ':' || sh.end_time) as group_key,
              MAX(sh.name) as shift_name,
              sh.site_id,
              MAX(s.name) as site_name,
              MAX(s.client_id) as client_id,
              MAX(cl.name) as client_name,
              sh.employee_id,
              MAX(e.full_name) as employee_name,
              MAX(e.employee_code) as employee_code,
              MAX(e.designation) as designation,
              ${effectiveSupSql} as supervisor_id,
              MAX(sup.full_name) as supervisor_name,
              sh.start_time,
              sh.end_time,
              MIN(sh.shift_date) as effective_start_date,
              MAX(sh.shift_date) as effective_end_date,
              COUNT(*) as occurrence_count,
              COUNT(CASE WHEN sh.status = 'scheduled' THEN 1 END) as scheduled_count,
              COUNT(CASE WHEN sh.status = 'completed' THEN 1 END) as completed_count,
              COUNT(CASE WHEN sh.status = 'cancelled' THEN 1 END) as cancelled_count
       ${fromJoin}
       ${whereSql}
       GROUP BY COALESCE(NULLIF(sh.shift_group_id, ''), COALESCE(sh.employee_id, 'uncovered') || ':' || sh.site_id || ':' || sh.start_time || ':' || sh.end_time),
                sh.site_id, sh.employee_id, ${effectiveSupSql}, sh.start_time, sh.end_time
       ORDER BY MIN(sh.shift_date) ASC, sh.start_time ASC
       LIMIT 200`,
    )
    .all(...params)) as Array<Record<string, any>>;

  let pendingSql = `
    SELECT d.id, d.contract_id, d.client_id, d.site_id, d.employee_id, d.supervisor_id,
           d.start_date, d.end_date, d.shift_delegated_to_supervisor, d.assignment_source,
           e.full_name, e.employee_code, e.designation, e.photo_url,
           s.name as site_name, cl.name as client_name, ctr.contract_code,
           sup.full_name as supervisor_name
    FROM deployments d
    JOIN employees e ON e.id = d.employee_id
    JOIN client_sites s ON s.id = d.site_id
    JOIN clients cl ON cl.id = s.client_id
    LEFT JOIN contracts ctr ON ctr.id = d.contract_id
    LEFT JOIN employees sup ON sup.id = d.supervisor_id
    WHERE cl.organization_id = ? AND d.status = 'active' AND d.pending_shift_assignment = 1
  `;
  const pendingParams: unknown[] = [user.organization_id];
  if (clientId && clientId !== "all") {
    pendingSql += ` AND d.client_id = ?`;
    pendingParams.push(clientId);
  }
  if (siteId && siteId !== "all") {
    pendingSql += ` AND d.site_id = ?`;
    pendingParams.push(siteId);
  }
  if (supervisorId && supervisorId !== "all" && supervisorId !== "admin_managed") {
    pendingSql += ` AND d.supervisor_id = ?`;
    pendingParams.push(supervisorId);
  }
  if (employeeId && employeeId !== "all") {
    pendingSql += ` AND d.employee_id = ?`;
    pendingParams.push(employeeId);
  }
  pendingSql += ` ORDER BY cl.name ASC, s.name ASC, e.full_name ASC`;
  const pendingDeployments = await db.prepare(pendingSql).all(...pendingParams);

  return c.json({
    shifts,
    shiftGroups: shiftGroups.map((g) => ({
      ...g,
      duration_minutes: computeShiftDurationMinutes(g.start_time, g.end_time),
      is_overnight: isOvernightShift(g.start_time, g.end_time),
      is_night_shift: isNightOrOvernightShift(g.start_time, g.end_time),
    })),
    pendingDeployments,
    incomingOvernightCount,
    pagination: buildPaginationMeta(total, pagination.page, pagination.pageSize),
  });
});

rosterRoutes.get("/eligible-employees", requirePermission("rosters", "view"), async (c) => {
  const user = c.get("user");
  const contractId = c.req.query("contractId") || "";
  const siteId = c.req.query("siteId") || "";
  const clientId = c.req.query("clientId") || "";
  const search = (c.req.query("search") || "").trim().slice(0, 100);
  const today = todayInTimezone();
  const effectiveStart = (c.req.query("effectiveStart") || today).slice(0, 10);
  const effectiveEnd = (c.req.query("effectiveEnd") || effectiveStart).slice(0, 10);

  if (!siteId && !contractId && !clientId) {
    return c.json({ error: "siteId, contractId, or clientId is required" }, 400);
  }

  // Determine target data_scope from contract / site / client so production & test pools never mix
  let targetScope = "production";
  if (contractId) {
    const ctrMeta = (await db
      .prepare(
        `SELECT COALESCE(ctr.data_scope, cl.data_scope, 'production') as scope
         FROM contracts ctr JOIN clients cl ON cl.id = ctr.client_id
         WHERE ctr.id = ? AND cl.organization_id = ?`,
      )
      .get(contractId, user.organization_id)) as { scope?: string } | undefined;
    if (ctrMeta?.scope) targetScope = resolveDataScope(ctrMeta.scope);
  } else if (siteId) {
    const siteMeta = (await db
      .prepare(
        `SELECT COALESCE(s.data_scope, cl.data_scope, 'production') as scope
         FROM client_sites s JOIN clients cl ON cl.id = s.client_id
         WHERE s.id = ? AND cl.organization_id = ?`,
      )
      .get(siteId, user.organization_id)) as { scope?: string } | undefined;
    if (siteMeta?.scope) targetScope = resolveDataScope(siteMeta.scope);
  }

  const onboardingClause =
    targetScope === "test"
      ? "AND e.verification_status IN ('verified', 'synthetic_bypass') AND e.training_status IN ('completed', 'synthetic_bypass')"
      : "AND e.verification_status = 'verified' AND e.training_status = 'completed'";

  let sql = `
    SELECT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.status,
           e.verification_status, e.training_status, e.data_scope,
           COALESCE(e.availability_status, 'available') as availability_status,
           d_here.id as deployment_id, d_here.contract_id, d_here.site_id,
           d_here.supervisor_id, d_here.management_mode, d_here.pending_shift_assignment,
           d_here.start_date as dep_start, d_here.end_date as dep_end,
           s_here.name as site_name,
           sup_here.full_name as supervisor_name,
           (d_here.id IS NOT NULL) as already_assigned,
           EXISTS (SELECT 1 FROM leave_requests lr WHERE lr.employee_id = e.id AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?) as on_leave_today,
           (SELECT COUNT(*) FROM deployments d2 WHERE d2.employee_id = e.id AND d2.status = 'active') as active_assignments,
           (SELECT c2.name FROM deployments d2 JOIN client_sites s2 ON s2.id = d2.site_id JOIN clients c2 ON c2.id = s2.client_id WHERE d2.employee_id = e.id AND d2.status = 'active' ORDER BY d2.created_at DESC LIMIT 1) as existing_client,
           (SELECT s2.name FROM deployments d2 JOIN client_sites s2 ON s2.id = d2.site_id WHERE d2.employee_id = e.id AND d2.status = 'active' ORDER BY d2.created_at DESC LIMIT 1) as existing_site
    FROM employees e
    LEFT JOIN deployments d_here ON d_here.employee_id = e.id
      AND d_here.status = 'active'
      AND (CAST(? AS TEXT) = '' OR d_here.contract_id = ?)
      AND (CAST(? AS TEXT) = '' OR d_here.site_id = ?)
    LEFT JOIN client_sites s_here ON s_here.id = d_here.site_id
    LEFT JOIN employees sup_here ON sup_here.id = d_here.supervisor_id
    WHERE e.organization_id = ?
      AND e.status = 'active'
      AND COALESCE(e.data_scope, 'production') = ?
      ${onboardingClause}
  `;
  const joinAdjustedParams: unknown[] = [
    today,
    today,
    contractId || "",
    contractId || "",
    siteId || "",
    siteId || "",
    user.organization_id,
    targetScope,
  ];
  if (search) {
    sql += ` AND (LOWER(e.full_name) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?))`;
    const pat = `%${search}%`;
    joinAdjustedParams.push(pat, pat);
  }
  sql += ` ORDER BY (CASE WHEN d_here.id IS NOT NULL THEN 0 ELSE 1 END) ASC, active_assignments ASC, e.full_name ASC LIMIT 300`;

  const eligible = (await db.prepare(sql).all(...joinAdjustedParams)) as Array<Record<string, any>>;

  const prevDate = addDaysIso(effectiveStart, -1);
  const nextDate = addDaysIso(effectiveEnd, 1);

  const enriched = await Promise.all(
    eligible.map(async (row) => {
      const existingShifts = (await db
        .prepare(
          `SELECT id, shift_date, start_time, end_time, name, site_id
           FROM shifts
           WHERE employee_id = ? AND status != 'cancelled' AND shift_date >= ? AND shift_date <= ?
           ORDER BY shift_date ASC, start_time ASC
           LIMIT 30`,
        )
        .all(row.id, prevDate, nextDate)) as Array<Record<string, any>>;
      const isSupervisor = String(row.designation || "").toUpperCase().includes("SUPERVISOR");
      const firstShift = existingShifts[0];
      return {
        ...row,
        is_supervisor: isSupervisor,
        already_assigned: Boolean(row.already_assigned),
        existing_shifts: existingShifts,
        existing_duty_timing: firstShift ? `${firstShift.shift_date} ${firstShift.start_time}–${firstShift.end_time}` : null,
      };
    }),
  );

  return c.json({ employees: enriched });
});

rosterRoutes.post("/shifts", requirePermission("rosters", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    deploymentId: string;
    siteId: string;
    employeeId?: string | null;
    shiftDate: string;
    startTime: string;
    endTime: string;
    name?: string;
    breakMinutes?: number;
    instructions?: string;
  };
  if (!body.deploymentId || !body.siteId || !body.shiftDate || !body.startTime || !body.endTime) {
    return c.json({ error: "deploymentId, siteId, shiftDate, startTime, and endTime are required" }, 400);
  }
  if (toMinutes(body.startTime) === toMinutes(body.endTime)) {
    return c.json({ error: "Shift cannot have zero duration" }, 400);
  }

  let depScope: "production" | "test" = "production";
  if (body.employeeId) {
    const emp = (await db
      .prepare(`SELECT status, data_scope FROM employees WHERE id = ?`)
      .get(body.employeeId)) as { status: string; data_scope?: string } | undefined;
    if (!emp || emp.status !== "active") {
      return c.json({ error: "Cannot schedule inactive employee" }, 400);
    }
    depScope = resolveDataScope(emp.data_scope);
    const depRow = (await db
      .prepare(`SELECT COALESCE(d.data_scope, cl.data_scope, 'production') as d_scope FROM deployments d JOIN clients cl ON cl.id = d.client_id WHERE d.id = ?`)
      .get(body.deploymentId)) as { d_scope?: string } | undefined;
    if (depRow && resolveDataScope(depRow.d_scope) !== depScope) {
      return c.json({ error: "Cross-scope shift assignment rejected" }, 403);
    }

    const leaveConflict = await db
      .prepare(
        `SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?`,
      )
      .get(body.employeeId, body.shiftDate, body.shiftDate);
    if (leaveConflict) {
      return c.json({ error: "Employee is on approved leave on this date" }, 409);
    }

    const prevDate = addDaysIso(body.shiftDate, -1);
    const nextDate = addDaysIso(body.shiftDate, 1);
    const existingShifts = (await db
      .prepare(
        `SELECT shift_date, start_time, end_time FROM shifts WHERE employee_id = ? AND shift_date >= ? AND shift_date <= ? AND status != 'cancelled'`,
      )
      .all(body.employeeId, prevDate, nextDate)) as Array<{ shift_date: string; start_time: string; end_time: string }>;

    for (const s of existingShifts) {
      if (absoluteIntervalsOverlap(body.shiftDate, body.startTime, body.endTime, String(s.shift_date).slice(0, 10), s.start_time, s.end_time)) {
        return c.json({ error: "Overlapping shift conflict detected for employee" }, 409);
      }
    }
  }

  const shiftId = id("sh_");
  const uncovered = body.employeeId ? 0 : 1;
  await db
    .prepare(
      `INSERT INTO shifts (id, deployment_id, site_id, employee_id, shift_date, start_time, end_time, status, uncovered, name, break_minutes, instructions, data_scope)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?, ?)`,
    )
    .run(
      shiftId,
      body.deploymentId,
      body.siteId,
      body.employeeId ?? null,
      body.shiftDate,
      body.startTime,
      body.endTime,
      uncovered,
      body.name || `${body.startTime}–${body.endTime}`,
      Number(body.breakMinutes ?? 0),
      body.instructions || null,
      depScope,
    );
  return c.json({ id: shiftId, uncovered: uncovered === 1 }, 201);
});

rosterRoutes.patch("/shift-groups/:id", requirePermission("rosters", "edit"), async (c) => {
  const user = c.get("user");
  const input = groupEditSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: "Provide valid dates, times and at least one working day" }, 400);
  try {
    return c.json(await editRecurringGroup(c.req.param("id")!, user.organization_id!, user.id, input.data));
  } catch (err) {
    if (err instanceof GroupEditError) return c.json({ error: err.message }, err.status);
    throw err;
  }
});

rosterRoutes.patch("/shifts/:id", requirePermission("rosters", "edit"), async (c) => {
  const user = c.get("user");
  const shiftId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    startTime?: string;
    endTime?: string;
    breakMinutes?: number;
    instructions?: string | null;
    employeeId?: string | null;
  };

  const existing = (await db
    .prepare(
      `SELECT sh.*, s.name as site_name, cl.organization_id, e.user_id as employee_user_id
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE sh.id = ? AND cl.organization_id = ?`,
    )
    .get(shiftId, user.organization_id)) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "Shift not found" }, 404);

  const today = todayInTimezone();
  if (String(existing.shift_date).slice(0, 10) < today || ["completed", "cancelled"].includes(String(existing.status))) {
    return c.json({ error: "Completed, cancelled, or historical shifts cannot be modified" }, 409);
  }
  const hasAtt = await db.prepare(`SELECT id FROM attendance WHERE shift_id = ? LIMIT 1`).get(shiftId);
  if (hasAtt) {
    return c.json({ error: "Shift already has recorded attendance and cannot be silently rewritten" }, 409);
  }

  const nextStart = String(body.startTime || existing.start_time).trim();
  const nextEnd = String(body.endTime || existing.end_time).trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(nextStart) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(nextEnd)) {
    return c.json({ error: "Invalid start or end time" }, 400);
  }
  const dur = computeShiftDurationMinutes(nextStart, nextEnd);
  if (dur <= 0 || dur > 960) return c.json({ error: "Shift duration must be between 1 minute and 16 hours" }, 400);

  const nextBreak = body.breakMinutes !== undefined ? Number(body.breakMinutes) : Number(existing.break_minutes || 0);
  if (!Number.isInteger(nextBreak) || nextBreak < 0 || nextBreak >= dur) {
    return c.json({ error: "Invalid break duration" }, 400);
  }

  const targetEmpId = body.employeeId !== undefined ? body.employeeId : existing.employee_id;
  if (targetEmpId) {
    const prevDate = addDaysIso(String(existing.shift_date).slice(0, 10), -1);
    const nextDate = addDaysIso(String(existing.shift_date).slice(0, 10), 1);
    const others = (await db
      .prepare(
        `SELECT id, shift_date, start_time, end_time FROM shifts
         WHERE employee_id = ? AND id != ? AND status != 'cancelled' AND shift_date >= ? AND shift_date <= ?`,
      )
      .all(targetEmpId, shiftId, prevDate, nextDate)) as Array<{ id: string; shift_date: string; start_time: string; end_time: string }>;
    for (const o of others) {
      if (absoluteIntervalsOverlap(String(existing.shift_date).slice(0, 10), nextStart, nextEnd, String(o.shift_date).slice(0, 10), o.start_time, o.end_time)) {
        return c.json({ error: "Updated timing conflicts with another scheduled shift" }, 409);
      }
    }
  }

  const nextName = String(body.name ?? existing.name ?? `${nextStart}–${nextEnd}`).trim().slice(0, 100);
  await db
    .prepare(
      `UPDATE shifts
       SET name = ?, start_time = ?, end_time = ?, break_minutes = ?, instructions = ?,
           employee_id = ?, uncovered = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      nextName,
      nextStart,
      nextEnd,
      nextBreak,
      body.instructions !== undefined ? body.instructions : existing.instructions,
      targetEmpId ?? null,
      targetEmpId ? 0 : 1,
      nowIso(),
      shiftId,
    );

  await auditExtended({
    actorUserId: user.id,
    action: "shift_updated",
    entityType: "shift",
    entityId: shiftId,
    organizationId: user.organization_id,
    previousValue: {
      startTime: existing.start_time,
      endTime: existing.end_time,
      name: existing.name,
      employeeId: existing.employee_id,
      breakMinutes: existing.break_minutes,
    },
    newValue: { startTime: nextStart, endTime: nextEnd, name: nextName, employeeId: targetEmpId, breakMinutes: nextBreak },
  });

  if (targetEmpId) {
    const empRow = (await db
      .prepare(`SELECT user_id, branch_id, data_scope FROM employees WHERE id = ?`)
      .get(targetEmpId)) as { user_id: string | null; branch_id?: string | null; data_scope?: string } | undefined;
    await enqueueTimesheetRecalculation({
      organizationId: user.organization_id!,
      branchId: empRow?.branch_id ?? null,
      dataScope: resolveDataScope(empRow?.data_scope),
      employeeId: targetEmpId,
      shiftId,
      dutyDate: String(existing.shift_date).slice(0, 10),
      sourceEvent: "shift_updated",
      sourceEntityId: shiftId,
    });
    if (empRow?.user_id) {
      await dispatchNotifications([
        {
          userId: empRow.user_id,
          title: "Shift timing updated",
          body: `${existing.site_name} (${existing.shift_date}): ${nextName} ${nextStart}–${nextEnd}`,
          category: "shift",
          meta: { shiftId, siteId: existing.site_id, path: "/app/employee/duty" },
          dedupeKey: `shift_edit:${shiftId}:${nextStart}:${nextEnd}:${targetEmpId}`,
        },
      ]);
    }
  }

  return c.json({ ok: true });
});

rosterRoutes.post("/shifts/:id/cancel", requirePermission("rosters", "edit"), async (c) => {
  const user = c.get("user");
  const shiftId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { reason?: string };

  const existing = (await db
    .prepare(
      `SELECT sh.*, s.name as site_name, cl.organization_id, e.user_id as employee_user_id
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE sh.id = ? AND cl.organization_id = ?`,
    )
    .get(shiftId, user.organization_id)) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "Shift not found" }, 404);

  const today = todayInTimezone();
  if (String(existing.shift_date).slice(0, 10) < today || existing.status === "completed") {
    return c.json({ error: "Historical or completed shifts cannot be cancelled" }, 409);
  }
  const hasAtt = await db.prepare(`SELECT id FROM attendance WHERE shift_id = ? LIMIT 1`).get(shiftId);
  if (hasAtt) {
    return c.json({ error: "Cannot cancel a shift with recorded attendance" }, 409);
  }

  await db.prepare(`UPDATE shifts SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(nowIso(), shiftId);
  await auditExtended({
    actorUserId: user.id,
    action: "shift_cancelled",
    entityType: "shift",
    entityId: shiftId,
    organizationId: user.organization_id,
    reason: body.reason,
  });

  if (existing.employee_id) {
    await enqueueTimesheetRecalculation({
      organizationId: user.organization_id!,
      dataScope: resolveDataScope(existing.data_scope),
      employeeId: existing.employee_id,
      shiftId,
      dutyDate: String(existing.shift_date).slice(0, 10),
      sourceEvent: "shift_cancelled",
      sourceEntityId: shiftId,
    });
  }

  if (existing.employee_user_id) {
    await dispatchNotifications([
      {
        userId: existing.employee_user_id,
        title: "Duty shift cancelled",
        body: `Your shift at ${existing.site_name} on ${existing.shift_date} (${existing.start_time}–${existing.end_time}) has been cancelled.`,
        category: "shift",
        meta: { shiftId, siteId: existing.site_id, path: "/app/employee/duty" },
        dedupeKey: `shift_cancel:${shiftId}`,
      },
    ]);
  }
  return c.json({ ok: true });
});

rosterRoutes.post("/shifts/:id/replace-guard", requirePermission("rosters", "edit"), async (c) => {
  const user = c.get("user");
  const shiftId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { employeeId?: string };
  if (!body.employeeId) return c.json({ error: "employeeId is required" }, 400);

  const shift = (await db
    .prepare(
      `SELECT sh.*, s.name as site_name, cl.organization_id, old_e.user_id as old_user_id, old_e.full_name as old_name
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN employees old_e ON old_e.id = sh.employee_id
       WHERE sh.id = ? AND cl.organization_id = ?`,
    )
    .get(shiftId, user.organization_id)) as Record<string, any> | undefined;
  if (!shift) return c.json({ error: "Shift not found" }, 404);
  if (shift.status !== "scheduled") return c.json({ error: "Only scheduled shifts can replace guards" }, 409);

  const newDep = (await db
    .prepare(
      `SELECT d.id as deployment_id, e.id, e.full_name, e.user_id, e.status
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       WHERE d.employee_id = ? AND d.site_id = ? AND d.status = 'active' AND e.organization_id = ? AND e.status = 'active'
       LIMIT 1`,
    )
    .get(body.employeeId, shift.site_id, user.organization_id)) as Record<string, any> | undefined;
  if (!newDep) return c.json({ error: "Replacement guard must have an active deployment at this site" }, 400);

  const leave = await db
    .prepare(`SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?`)
    .get(newDep.id, shift.shift_date, shift.shift_date);
  if (leave) return c.json({ error: `${newDep.full_name} is on approved leave on ${shift.shift_date}` }, 409);

  const prevDate = addDaysIso(String(shift.shift_date).slice(0, 10), -1);
  const nextDate = addDaysIso(String(shift.shift_date).slice(0, 10), 1);
  const others = (await db
    .prepare(
      `SELECT shift_date, start_time, end_time FROM shifts
       WHERE employee_id = ? AND id != ? AND status != 'cancelled' AND shift_date >= ? AND shift_date <= ?`,
    )
    .all(newDep.id, shiftId, prevDate, nextDate)) as Array<{ shift_date: string; start_time: string; end_time: string }>;
  for (const o of others) {
    if (absoluteIntervalsOverlap(String(shift.shift_date).slice(0, 10), shift.start_time, shift.end_time, String(o.shift_date).slice(0, 10), o.start_time, o.end_time)) {
      return c.json({ error: `${newDep.full_name} has an overlapping shift conflict` }, 409);
    }
  }

  await db
    .prepare(
      `UPDATE shifts SET employee_id = ?, deployment_id = ?, uncovered = 0, updated_at = ? WHERE id = ?`,
    )
    .run(newDep.id, newDep.deployment_id, nowIso(), shiftId);
  await db
    .prepare(`UPDATE deployments SET pending_shift_assignment = 0, updated_at = ? WHERE id = ?`)
    .run(nowIso(), newDep.deployment_id);

  const notifications: NotifyInput[] = [];
  if (shift.old_user_id) {
    notifications.push({
      userId: shift.old_user_id,
      title: "Shift reassigned",
      body: `Your shift at ${shift.site_name} on ${shift.shift_date} (${shift.start_time}–${shift.end_time}) was reassigned.`,
      category: "shift",
      meta: { shiftId, siteId: shift.site_id, path: "/app/employee/duty" },
      dedupeKey: `shift_replace_old:${shiftId}:${newDep.id}`,
    });
  }
  if (newDep.user_id) {
    notifications.push({
      userId: newDep.user_id,
      title: "New duty shift assigned",
      body: `${shift.site_name} on ${shift.shift_date} (${shift.start_time}–${shift.end_time}).`,
      category: "shift",
      meta: { shiftId, siteId: shift.site_id, path: "/app/employee/duty" },
      dedupeKey: `shift_replace_new:${shiftId}:${newDep.id}`,
    });
  }
  const notificationDelivery = await dispatchNotifications(notifications);
  return c.json({ ok: true, notificationDelivery });
});

rosterRoutes.post("/shifts/:id/assign-supervisor", requirePermission("rosters", "edit"), async (c) => {
  const user = c.get("user");
  const shiftId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    mode?: "supervisor" | "admin_managed" | "unassigned";
    supervisorId?: string | null;
    applyToDeploymentShifts?: boolean;
  };
  const rawSup = body.supervisorId ? String(body.supervisorId).trim() : "";
  const isAdminManaged = body.mode === "admin_managed" || rawSup === "admin_managed";
  const nextSupId = !isAdminManaged && rawSup ? rawSup : null;
  if (body.mode === "supervisor" && !nextSupId) {
    return c.json({ error: "Select a reporting supervisor" }, 400);
  }
  const nextShiftMode = isAdminManaged ? "admin_managed" : nextSupId ? "supervisor" : "not_assigned";
  const nextDepMode = isAdminManaged ? "admin_managed" : nextSupId ? "supervisor" : "unassigned";
  const applyToDeployment = Boolean(body.applyToDeploymentShifts);

  const shift = (await db
    .prepare(
      `SELECT sh.*, s.name as site_name, s.client_id, cl.organization_id, cl.name as client_name,
              COALESCE(s.data_scope, cl.data_scope, 'production') as site_scope,
              d.contract_id, d.supervisor_id as deployment_supervisor_id
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN deployments d ON d.id = sh.deployment_id
       WHERE sh.id = ? AND cl.organization_id = ?`,
    )
    .get(shiftId, user.organization_id)) as Record<string, any> | undefined;
  if (!shift) return c.json({ error: "Shift not found" }, 404);

  const today = todayInTimezone();
  if (String(shift.shift_date).slice(0, 10) < today || ["completed", "cancelled"].includes(String(shift.status))) {
    return c.json({ error: "Completed, cancelled, or historical shifts cannot be modified" }, 409);
  }
  if (await db.prepare("SELECT id FROM attendance WHERE shift_id = ? LIMIT 1").get(shiftId)) {
    return c.json({ error: "Cannot change reporting after attendance has been recorded" }, 409);
  }
  if (nextSupId && shift.employee_id && nextSupId === shift.employee_id) {
    return c.json({ error: "Guard cannot be assigned as their own reporting supervisor" }, 400);
  }

  const targetScope = resolveDataScope(shift.data_scope || shift.site_scope);
  let supEmp: Record<string, any> | undefined;
  if (nextSupId) {
    supEmp = (await db
      .prepare(
        `SELECT id, user_id, employee_code, full_name, designation, status, verification_status, training_status,
                COALESCE(data_scope, 'production') as data_scope
         FROM employees
         WHERE id = ? AND organization_id = ?`,
      )
      .get(nextSupId, user.organization_id)) as Record<string, any> | undefined;
    if (!supEmp || supEmp.status !== "active") {
      return c.json({ error: "Supervisor not found or inactive" }, 400);
    }
    if (!String(supEmp.designation || "").toUpperCase().includes("SUPERVISOR")) {
      return c.json({ error: "Selected employee is not designated as a Supervisor" }, 400);
    }
    if (resolveDataScope(supEmp.data_scope) !== targetScope) {
      return c.json({ error: `Cannot assign ${supEmp.data_scope} supervisor to ${targetScope} site shift` }, 409);
    }
    const onboardingValid =
      targetScope === "test"
        ? ["verified", "synthetic_bypass"].includes(supEmp.verification_status) && ["completed", "synthetic_bypass"].includes(supEmp.training_status)
        : supEmp.verification_status === "verified" && supEmp.training_status === "completed";
    if (!onboardingValid) {
      return c.json({ error: `${supEmp.full_name} has not completed required onboarding verification/training` }, 400);
    }
  }

  try {
    await db.transaction(async () => {
      const now = nowIso();
      if (applyToDeployment && shift.deployment_id) {
        await db
          .prepare(
            `UPDATE shifts SET supervisor_id = ?, management_mode = ?, updated_at = ?
             WHERE deployment_id = ? AND shift_date >= ? AND status = 'scheduled'`,
          )
          .run(nextSupId, nextShiftMode, now, shift.deployment_id, today);
      } else {
        await db
          .prepare(`UPDATE shifts SET supervisor_id = ?, management_mode = ?, updated_at = ? WHERE id = ?`)
          .run(nextSupId, nextShiftMode, now, shiftId);
      }

      if (applyToDeployment && shift.deployment_id) {
        await db
          .prepare(`UPDATE deployments SET supervisor_id = ?, management_mode = ?, updated_at = ? WHERE id = ?`)
          .run(nextSupId, nextDepMode, now, shift.deployment_id);
      }

      if (nextSupId) {
        // Ensure active site assignment & active supervisor deployment if contract permits without creating any personal duty shift
        const existingSsa = (await db
          .prepare(`SELECT id FROM supervisor_site_assignments WHERE supervisor_employee_id = ? AND site_id = ?`)
          .get(nextSupId, shift.site_id)) as { id: string } | undefined;
        if (existingSsa) {
          await db
            .prepare(`UPDATE supervisor_site_assignments SET status = 'active', effective_from = COALESCE(effective_from, ?) WHERE id = ?`)
            .run(today, existingSsa.id);
        } else {
          await db
            .prepare(
              `INSERT INTO supervisor_site_assignments (id, supervisor_employee_id, site_id, effective_from, status)
               VALUES (?, ?, ?, ?, 'active')`,
            )
            .run(id("ssa_"), nextSupId, shift.site_id, today);
        }

        if (shift.contract_id) {
          const existingSupDep = (await db
            .prepare(`SELECT id FROM deployments WHERE contract_id = ? AND site_id = ? AND employee_id = ? AND status = 'active' LIMIT 1`)
            .get(shift.contract_id, shift.site_id, nextSupId)) as { id: string } | undefined;
          if (!existingSupDep) {
            const ctr = (await db
              .prepare(`SELECT start_date, end_date, supervisors_count FROM contracts WHERE id = ?`)
              .get(shift.contract_id)) as { start_date: string; end_date: string; supervisors_count: number | null } | undefined;
            const currentSupsRow = (await db
              .prepare(
                `SELECT COUNT(DISTINCT d.employee_id)::int as c FROM deployments d JOIN employees e ON e.id = d.employee_id
                 WHERE d.contract_id = ? AND d.status = 'active' AND UPPER(COALESCE(e.designation, d.designation, '')) LIKE '%SUPERVISOR%'`,
              )
              .get(shift.contract_id)) as { c: number } | undefined;
            const cap = Number(ctr?.supervisors_count || 0);
            if (ctr && (cap === 0 || Number(currentSupsRow?.c || 0) < cap)) {
              await db
                .prepare(
                  `INSERT INTO deployments (id, client_id, contract_id, site_id, employee_id, supervisor_id, designation, shift_start, shift_end, start_date, end_date, status, organization_id, created_at, data_scope, pending_shift_assignment, assignment_source)
                   VALUES (?, ?, ?, ?, ?, NULL, ?, '09:00', '18:00', ?, ?, 'active', ?, ?, ?, 0, 'direct_shift_supervisor')`,
                )
                .run(
                  id("dep_"),
                  shift.client_id,
                  shift.contract_id,
                  shift.site_id,
                  nextSupId,
                  supEmp!.designation,
                  String(ctr.start_date).slice(0, 10) > today ? String(ctr.start_date).slice(0, 10) : today,
                  String(ctr.end_date).slice(0, 10),
                  user.organization_id,
                  now,
                  targetScope,
                );
            }
          }
        }
      }

      await auditExtended({
        actorUserId: user.id,
        action: "shift_supervisor_assigned",
        entityType: "shift",
        entityId: shiftId,
        organizationId: user.organization_id,
        previousValue: { supervisorId: shift.supervisor_id ?? shift.deployment_supervisor_id ?? null },
        newValue: { supervisorId: nextSupId, mode: nextDepMode, applyToDeployment },
      });
    })();
  } catch (err) {
    if (err instanceof TxAbortError) return c.json(err.body, err.status);
    throw err;
  }

  let notificationDelivery: { sentCount: number; failedCount: number } = { sentCount: 0, failedCount: 0 };
  if (supEmp?.user_id) {
    notificationDelivery = await dispatchNotifications([
      {
        userId: supEmp.user_id,
        title: "Reporting supervision assigned",
        body: `You are assigned as reporting supervisor at ${shift.site_name} (${shift.shift_date} ${shift.start_time}–${shift.end_time}).`,
        category: "workforce",
        meta: { shiftId, siteId: shift.site_id, path: "/app/supervisor/workforce" },
        dedupeKey: `sup_shift_assign:${shiftId}:${nextSupId}`,
      },
    ]);
  }

  return c.json({ ok: true, supervisorId: nextSupId, reportingMode: nextDepMode, supervisorName: supEmp?.full_name || null, notificationDelivery });
});

rosterRoutes.get("/uncovered", requirePermission("rosters", "view"), async (c) => {
  const shifts = await db
    .prepare(
      `SELECT sh.*, s.name as site_name, cl.name as client_name
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       WHERE sh.uncovered = 1
       ORDER BY sh.shift_date ASC`,
    )
    .all();
  return c.json({ uncoveredShifts: shifts });
});

rosterRoutes.get("/changes", requirePermission("rosters", "view"), async (c) => {
  const changes = await db
    .prepare(
      `SELECT scr.*, sh.shift_date, sh.start_time, sh.end_time
       FROM shift_change_requests scr
       JOIN shifts sh ON sh.id = scr.shift_id
       ORDER BY scr.created_at DESC`,
    )
    .all();
  return c.json({ changes });
});

deploymentRoutes.post("/wizard/assign", requirePermission("deployments", "assign"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    contractId?: string;
    siteId?: string;
    guardIds?: string[];
    supervisorIds?: string[];
    withSupervisor?: boolean;
    supervisorAssignments?: Record<string, string | null>;
    startDate?: string;
    endDate?: string;
    idempotencyKey?: string;
    assignmentMode?: "now" | "delegate" | "later";
    groups?: ShiftGroupInput[];
  };

  const contractId = String(body.contractId || "").trim();
  const siteId = String(body.siteId || "").trim();
  const guardIds = [...new Set((body.guardIds || []).map(String).filter(Boolean))];
  const supervisorIds = [...new Set((body.supervisorIds || []).map(String).filter(Boolean))];
  const assignmentMode = body.assignmentMode === "delegate" || body.assignmentMode === "later" ? body.assignmentMode : "now";
  if (!contractId || !siteId) return c.json({ error: "contractId and siteId are required" }, 400);
  if (!guardIds.length && !supervisorIds.length) return c.json({ error: "Select at least one guard or supervisor" }, 400);

  const key = String(body.idempotencyKey || "").trim();
  if (key) {
    const prior = (await db
      .prepare(`SELECT response_json FROM operational_idempotency WHERE scope = 'manpower_assignment' AND idempotency_key = ? AND actor_user_id = ?`)
      .get(key, user.id)) as { response_json: string } | undefined;
    if (prior) return c.json(JSON.parse(prior.response_json));
  }

  const notificationsQueue: NotifyInput[] = [];
  const result = await db.transaction(async () => {
    const ctr = (await db
      .prepare(
        `SELECT ctr.*, cl.name as client_name, cl.data_scope as client_scope, dr.guards_required, dr.supervisors_required
         FROM contracts ctr
         LEFT JOIN deployment_requests dr ON dr.id = ctr.deployment_request_id
         JOIN clients cl ON cl.id = ctr.client_id
         WHERE ctr.id = ? AND cl.organization_id = ?
         FOR UPDATE OF ctr`,
      )
      .get(contractId, user.organization_id)) as Record<string, any> | undefined;
    if (!ctr) return { status: 404 as const, body: { error: "Contract not found in your organization" } };
    if (!["approved", "active"].includes(String(ctr.status))) return { status: 400 as const, body: { error: "Contract is not active" } };

    const site = (await db
      .prepare(`SELECT id, client_id, name, data_scope FROM client_sites WHERE id = ? AND client_id = ?`)
      .get(siteId, ctr.client_id)) as { id: string; client_id: string; name: string; data_scope?: string } | undefined;
    if (!site) return { status: 400 as const, body: { error: "Site does not belong to this contract" } };
    const targetScope = resolveDataScope(ctr.data_scope || ctr.client_scope || site.data_scope);

    const contractStart = String(ctr.start_date).slice(0, 10);
    const contractEnd = String(ctr.end_date).slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const startDate = String(body.startDate || (today >= contractStart ? today : contractStart)).slice(0, 10);
    const endDate = String(body.endDate || contractEnd).slice(0, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
      startDate < contractStart ||
      endDate > contractEnd ||
      startDate > endDate
    ) {
      return { status: 400 as const, body: { error: "Assignment dates must remain within the active contract period" } };
    }

    const requiredGuards = Math.max(0, Number(ctr.guards_count || ctr.guards_required || 0));
    const requiredSupervisors = Math.max(0, Number(ctr.supervisors_count || ctr.supervisors_required || 0));

    const existingGuardRow = (await db
      .prepare(
        `SELECT COUNT(*)::int as c FROM deployments d
         JOIN employees e ON e.id = d.employee_id
         WHERE d.contract_id = ? AND d.status = 'active'
           AND UPPER(COALESCE(e.designation, d.designation, '')) NOT LIKE '%SUPERVISOR%'`,
      )
      .get(contractId)) as { c: number };
    const existingSups = await db.prepare(`
      SELECT DISTINCT d.employee_id FROM deployments d JOIN employees e ON e.id = d.employee_id
      WHERE d.contract_id = ? AND d.status = 'active' AND UPPER(e.designation) LIKE '%SUPERVISOR%'
    `).all(contractId) as Array<{ employee_id: string }>;
    const defaultSup = await siteOversight(contractId, siteId, user.organization_id!, targetScope);
    if (body.withSupervisor !== false && !supervisorIds.length && guardIds.length && defaultSup) {
      supervisorIds.push(defaultSup.id);
    }
    const contractSupervisors = new Set(existingSups.map(row => row.employee_id));
    const existingGuards = Number(existingGuardRow?.c ?? 0);
    const existingSupervisors = contractSupervisors.size;
    for (const sid of supervisorIds) contractSupervisors.add(sid);

    if (requiredGuards > 0 && guardIds.length + existingGuards > requiredGuards) {
      return { status: 409 as const, body: { error: `Guard manpower limit exceeded (${existingGuards} already assigned of ${requiredGuards} required)` } };
    }
    if (requiredSupervisors > 0 && contractSupervisors.size > requiredSupervisors) {
      return { status: 409 as const, body: { error: `Supervisor manpower limit exceeded (${existingSupervisors} already assigned of ${requiredSupervisors} required)` } };
    }
    if (requiredSupervisors > 0 && supervisorIds.length === 0 && existingSupervisors === 0) {
      return { status: 400 as const, body: { error: "This contract requires at least one supervisor assignment" } };
    }

    // Load active supervisors already on this contract+site so guards can also be grouped under them
    const existingSiteSups = (await db
      .prepare(
        `SELECT d.employee_id FROM deployments d
         JOIN employees e ON e.id = d.employee_id
         WHERE d.contract_id = ? AND d.site_id = ? AND d.status = 'active'
           AND UPPER(COALESCE(e.designation, '')) LIKE '%SUPERVISOR%'`,
      )
      .all(contractId, siteId)) as Array<{ employee_id: string }>;
    const validSupervisorPool = new Set([...supervisorIds, ...existingSiteSups.map((s) => s.employee_id)]);
    if (defaultSup) validSupervisorPool.add(defaultSup.id);

    if (assignmentMode === "delegate" && validSupervisorPool.size === 0) {
      return { status: 400 as const, body: { error: "Select at least one supervisor to delegate shift assignment" } };
    }

    const deploymentIds: string[] = [];
    const guardsPerSupervisor = new Map<string, string[]>();
    const empRecords = new Map<string, Record<string, any>>();

    // Validate and create supervisor deployments first, then guard deployments
    const orderedIds = [...supervisorIds, ...guardIds];
    for (const employeeId of orderedIds) {
      const emp = (await db
        .prepare(
          `SELECT id, employee_code, full_name, designation, status, verification_status, training_status, organization_id, user_id, data_scope
           FROM employees WHERE id = ? AND organization_id = ?`,
        )
        .get(employeeId, user.organization_id)) as Record<string, any> | undefined;
      if (!emp) return { status: 404 as const, body: { error: `Employee ${employeeId} not found` } };
      if (emp.status !== "active") return { status: 400 as const, body: { error: `${emp.full_name} is not active` } };
      const empScope = resolveDataScope(emp.data_scope);
      if (empScope !== targetScope) {
        return {
          status: 403 as const,
          body: { error: `${emp.full_name} (${empScope}) cannot be assigned to a ${targetScope} contract or site` },
        };
      }
      const verOk =
        targetScope === "test"
          ? ["verified", "synthetic_bypass"].includes(emp.verification_status)
          : emp.verification_status === "verified";
      const trnOk =
        targetScope === "test"
          ? ["completed", "synthetic_bypass"].includes(emp.training_status)
          : emp.training_status === "completed";
      if (!verOk || !trnOk) {
        return { status: 400 as const, body: { error: `${emp.full_name} is not eligible for deployment (verification/training incomplete)` } };
      }

      const dup = await db
        .prepare(`SELECT id FROM deployments WHERE employee_id = ? AND contract_id = ? AND site_id = ? AND status = 'active'`)
        .get(employeeId, contractId, siteId);
      if (supervisorIds.includes(employeeId) !== String(emp.designation).toUpperCase().includes("SUPERVISOR")) {
        return { status: 400 as const, body: { error: "Invalid guard or supervisor designation" } };
      }
      if (dup && supervisorIds.includes(employeeId)) {
        deploymentIds.push((dup as { id: string }).id);
        continue;
      }
      if (dup) {
        return { status: 409 as const, body: { error: `${emp.full_name} already has an active assignment for this contract and site` } };
      }

      empRecords.set(employeeId, emp);
      const isSupervisor = supervisorIds.includes(employeeId);

      let assignedSupervisorId: string | null = null;
      if (!isSupervisor) {
        const mappedSup = body.supervisorAssignments?.[employeeId];
        if (mappedSup) {
          if (!validSupervisorPool.has(mappedSup)) {
            return { status: 400 as const, body: { error: `Assigned supervisor for ${emp.full_name} is not assigned to this contract and site` } };
          }
          assignedSupervisorId = mappedSup;
        } else if (body.withSupervisor !== false && supervisorIds.length === 1) {
          assignedSupervisorId = supervisorIds[0];
        }
        if (assignedSupervisorId) {
          const arr = guardsPerSupervisor.get(assignedSupervisorId) || [];
          arr.push(emp.full_name);
          guardsPerSupervisor.set(assignedSupervisorId, arr);
        }
      }

      const depId = id("dep_");
      await db
        .prepare(
          `INSERT INTO deployments (
             id, contract_id, client_id, site_id, employee_id, supervisor_id, designation,
             shift_start, shift_end, start_date, end_date, status, organization_id,
             assignment_source, pending_shift_assignment, shift_delegated_to_supervisor, updated_at, data_scope, management_mode
           ) VALUES (?, ?, ?, ?, ?, ?, ?, '08:00', '20:00', ?, ?, 'active', ?, 'wizard', ?, ?, ?, ?, ?)`,
        )
        .run(
          depId,
          contractId,
          ctr.client_id,
          siteId,
          employeeId,
          assignedSupervisorId,
          emp.designation,
          startDate,
          endDate,
          user.organization_id,
          isSupervisor ? 0 : 1,
          !isSupervisor && assignmentMode === "delegate" && assignedSupervisorId ? 1 : 0,
          nowIso(),
          targetScope,
          assignedSupervisorId ? "supervisor" : isSupervisor || body.withSupervisor === false ? "admin_managed" : "unassigned",
        );
      deploymentIds.push(depId);

      if (emp.user_id) {
        notificationsQueue.push({
          userId: emp.user_id,
          title: isSupervisor ? "New supervisor site assignment" : "New site assignment",
          body: `You have been assigned to ${ctr.client_name} — ${site.name} (${startDate} to ${endDate}).`,
          category: "deployment",
          meta: {
            depId,
            siteId,
            contractId,
            path: isSupervisor ? "/app/supervisor/workforce" : "/app/employee/duty",
          },
          dedupeKey: `dep_assign:${depId}`,
        });
      }
      await auditExtended({
        actorUserId: user.id,
        action: "workforce_assigned",
        entityType: "deployment",
        entityId: depId,
        organizationId: user.organization_id,
        newValue: { employeeId: emp.id, siteId, supervisorId: assignedSupervisorId },
      });
    }

    // Notify supervisors about guards assigned under them (and delegated shift action if applicable)
    for (const [supEmpId, guardNames] of guardsPerSupervisor.entries()) {
      const supUser =
        empRecords.get(supEmpId)?.user_id ||
        ((await db.prepare(`SELECT user_id FROM employees WHERE id = ?`).get(supEmpId)) as { user_id: string | null } | undefined)?.user_id;
      if (supUser) {
        notificationsQueue.push({
          userId: supUser,
          title: assignmentMode === "delegate" ? "Guards assigned — shifts pending" : "New guards assigned under your supervision",
          body: `${site.name}: ${guardNames.length} guard(s) assigned (${guardNames.slice(0, 4).join(", ")}${guardNames.length > 4 ? ` +${guardNames.length - 4}` : ""}).`,
          category: assignmentMode === "delegate" ? "roster" : "workforce",
          meta: {
            siteId,
            contractId,
            path: assignmentMode === "delegate" ? "/app/supervisor/duty-shifts" : "/app/supervisor/workforce",
          },
          dedupeKey: `sup_guards:${contractId}:${siteId}:${supEmpId}:${key || deploymentIds[0]}`,
        });
      }
    }

    let shiftIds: string[] = [];
    let scheduledEmployeeIds: string[] = [];
    if (assignmentMode === "now" && (body.groups || []).length > 0) {
      const shiftRes = await validateAndCreateShiftGroups(
        {
          organizationId: user.organization_id!,
          contractId,
          clientId: ctr.client_id,
          siteId,
          siteName: site.name,
          dataScope: targetScope,
          contractStart,
          contractEnd,
          actorUserId: user.id,
          actorRole: user.role,
          allowSupervisorScheduling: true,
        },
        body.groups!,
      );
      if (shiftRes.status !== 201) {
        return shiftRes;
      }
      shiftIds = shiftRes.body.shiftIds;
      scheduledEmployeeIds = shiftRes.body.scheduledEmployeeIds;
      notificationsQueue.push(...shiftRes.notifications);
    }

    // Notify employees left pending shift assignment (for 'later' or partial assignment)
    const scheduledSet = new Set(scheduledEmployeeIds);
    const pendingEmployeeIds = guardIds.filter((eid) => !scheduledSet.has(eid));
    for (const empId of pendingEmployeeIds) {
      const emp = empRecords.get(empId);
      if (emp?.user_id && assignmentMode !== "delegate") {
        notificationsQueue.push({
          userId: emp.user_id,
          title: "Pending shift assignment",
          body: `You are assigned to ${site.name}. Your duty shift timing will be published shortly.`,
          category: "shift",
          meta: { siteId, contractId, path: "/app/employee/duty" },
          dedupeKey: `pending_shift:${contractId}:${siteId}:${empId}:${key || deploymentIds[0]}`,
        });
      }
    }

    const plan = (await db
      .prepare(`SELECT id, required_guards FROM deployment_plans WHERE contract_id = ? AND site_id = ?`)
      .get(contractId, siteId)) as { id: string; required_guards: number } | undefined;
    if (plan) {
      const cnt = (
        await db
          .prepare(`SELECT COUNT(DISTINCT d.employee_id)::int as c FROM deployments d
                    JOIN employees e ON e.id = d.employee_id
                    WHERE d.contract_id = ? AND d.site_id = ? AND d.status = 'active'
                      AND UPPER(COALESCE(e.designation, d.designation, '')) NOT LIKE '%SUPERVISOR%'`)
          .get(contractId, siteId)
      ) as { c: number };
      await db
        .prepare(`UPDATE deployment_plans SET status = ? WHERE id = ?`)
        .run(Number(cnt?.c ?? 0) >= plan.required_guards ? "active" : "partial_staffing", plan.id);
    }

    const responseBody = {
      ok: true,
      ids: deploymentIds,
      shiftIds,
      scheduledEmployeeIds,
      pendingEmployeeIds,
      assignmentMode,
    };

    if (key) {
      await db
        .prepare(
          `INSERT INTO operational_idempotency (id, scope, idempotency_key, actor_user_id, response_json)
           VALUES (?, 'manpower_assignment', ?, ?, ?)
           ON CONFLICT (scope, idempotency_key) DO NOTHING`,
        )
        .run(id("idem_"), key, user.id, JSON.stringify(responseBody));
    }

    return { status: 201 as const, body: responseBody };
  })();

  if (result.status !== 201) return c.json(result.body, result.status);

  // Dispatch notifications only AFTER atomic transaction commit
  const notificationDelivery = await dispatchNotifications(notificationsQueue);
  return c.json({ ...result.body, notificationDelivery }, 201);
});

// A personal duty alone is not a reporting assignment.
async function siteOversight(contractId: string, siteId: string, orgId: string, scope: string) {
  const today = todayInTimezone();
  const candidates = await db.prepare(`
    SELECT DISTINCT e.id, e.full_name, e.employee_code,
      CASE WHEN s.supervisor_id = e.id THEN 1 WHEN p.supervisor_id = e.id THEN 2 ELSE 3 END AS priority
    FROM client_sites s
    LEFT JOIN deployment_plans p ON p.site_id = s.id AND p.contract_id = ? AND p.status != 'archived'
    JOIN employees e ON e.organization_id = ? AND e.status = 'active'
      AND UPPER(e.designation) LIKE '%SUPERVISOR%' AND COALESCE(e.data_scope, 'production') = ?
    LEFT JOIN supervisor_site_assignments a ON a.site_id = s.id AND a.supervisor_employee_id = e.id
    WHERE s.id = ? AND (a.id IS NULL OR (a.status = 'active' AND a.effective_from <= ?
      AND (a.effective_to IS NULL OR a.effective_to >= ?)))
      AND (e.id = s.supervisor_id OR e.id = p.supervisor_id OR a.id IS NOT NULL OR EXISTS (
        SELECT 1 FROM deployments d WHERE d.contract_id = ? AND d.site_id = s.id AND d.status = 'active'
        AND (d.supervisor_id = e.id OR (d.employee_id = e.id AND d.assignment_source = 'wizard'))
      ))
    ORDER BY priority
  `).all(contractId, orgId, scope, siteId, today, today, contractId) as Array<{ id: string; full_name: string; priority: number }>;
  // Never pick an arbitrary supervisor when several share the same priority.
  return candidates.length && candidates[0].priority !== candidates[1]?.priority ? candidates[0] : null;
}

deploymentRoutes.get("/wizard/context", requirePermission("deployments", "view"), async (c) => {
  const user = c.get("user");
  const contractId = c.req.query("contractId") || "";
  const siteId = c.req.query("siteId") || "";
  const clientId = c.req.query("clientId") || "";

  if (!contractId && !clientId) return c.json({ error: "contractId or clientId is required" }, 400);

  const resolvedClientId = clientId || ((await db.prepare(`SELECT client_id FROM contracts WHERE id = ?`).get(contractId)) as { client_id: string } | undefined)?.client_id || "";
  const contracts = resolvedClientId
    ? ((await db
        .prepare(
          `SELECT ctr.*, cl.name as client_name, cl.client_code, cl.data_scope as client_scope, dr.guards_required, dr.supervisors_required
           FROM contracts ctr
           JOIN clients cl ON cl.id = ctr.client_id
           LEFT JOIN deployment_requests dr ON dr.id = ctr.deployment_request_id
           WHERE cl.id = ? AND cl.organization_id = ? AND ctr.status IN ('approved','active')
           ORDER BY ctr.start_date DESC`,
        )
        .all(resolvedClientId, user.organization_id)) as Array<Record<string, any>>)
    : [];

  const ctr = contractId
    ? contracts.find((x) => x.id === contractId) ||
      (await db
        .prepare(
          `SELECT ctr.*, cl.name as client_name, cl.client_code, cl.data_scope as client_scope, dr.guards_required, dr.supervisors_required
           FROM contracts ctr
           JOIN clients cl ON cl.id = ctr.client_id
           LEFT JOIN deployment_requests dr ON dr.id = ctr.deployment_request_id
           WHERE ctr.id = ? AND cl.organization_id = ?`,
        )
        .get(contractId, user.organization_id))
    : contracts[0];
  if (!ctr) return c.json({ error: "Eligible contract not found" }, 404);

  const clientContract = ctr as Record<string, any>;
  const sites = (await db
    .prepare(`SELECT * FROM client_sites WHERE client_id = ? ORDER BY name`)
    .all(clientContract.client_id)) as Array<Record<string, any>>;
  const selectedSiteId = siteId && sites.some((s) => s.id === siteId) ? siteId : sites.length === 1 ? String(sites[0].id) : String(sites[0]?.id || "");
  const active = (await db
    .prepare(
      `SELECT d.*, e.full_name, e.employee_code, e.designation, e.photo_url, sup.full_name as supervisor_name
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       WHERE d.contract_id = ? AND d.status = 'active'${selectedSiteId ? " AND d.site_id = ?" : ""}
       ORDER BY e.full_name`,
    )
    .all(clientContract.id, ...(selectedSiteId ? [selectedSiteId] : []))) as Array<Record<string, any>>;

  // Contract-level totals for limit checks
  const contractActive = (await db
    .prepare(
      `SELECT d.employee_id AS id, e.designation FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       WHERE d.contract_id = ? AND d.status = 'active'`,
    )
    .all(clientContract.id)) as Array<{ id: string; designation: string }>;

  const requiredGuards = Number(clientContract.guards_count || clientContract.guards_required || 0);
  const requiredSupervisors = Number(clientContract.supervisors_count || clientContract.supervisors_required || 0);
  const assignedGuards = contractActive.filter((d) => !String(d.designation || "").toUpperCase().includes("SUPERVISOR")).length;
  const assignedSupervisorIds = [...new Set(contractActive.filter((d) => String(d.designation || "").toUpperCase().includes("SUPERVISOR")).map(d => d.id))];
  const assignedSupervisors = assignedSupervisorIds.length;
  const siteSupervisor = selectedSiteId ? await siteOversight(clientContract.id, selectedSiteId, user.organization_id!,
    resolveDataScope(clientContract.data_scope || clientContract.client_scope)) : null;

  return c.json({
    contract: clientContract,
    contracts,
    clientId: clientContract.client_id,
    clientCode: clientContract.client_code,
    clientName: clientContract.client_name,
    sites,
    selectedSiteId,
    requiredGuards,
    requiredSupervisors,
    supervisorRequired: requiredSupervisors > 0,
    assignedGuards,
    assignedSupervisors,
    remainingGuardVacancies: Math.max(0, requiredGuards - assignedGuards),
    remainingSupervisorVacancies: Math.max(0, requiredSupervisors - assignedSupervisors),
    existingManpower: active,
    siteSupervisor,
    assignedSupervisorIds,
  });
});

deploymentRoutes.get("/wizard/eligible", requirePermission("deployments", "view"), async (c) => {
  const user = c.get("user");
  const contractId = c.req.query("contractId") || "";
  const siteId = c.req.query("siteId") || "";
  const type = c.req.query("type") === "supervisor" ? "supervisor" : "guard";
  const search = (c.req.query("search") || "").trim().slice(0, 100);
  if (!contractId || !siteId) return c.json({ error: "contractId and siteId are required" }, 400);

  const ctr = (await db
    .prepare(
      `SELECT ctr.id, ctr.client_id, COALESCE(ctr.data_scope, cl.data_scope, 'production') as target_scope
       FROM contracts ctr JOIN clients cl ON cl.id = ctr.client_id
       WHERE ctr.id = ? AND cl.organization_id = ?`,
    )
    .get(contractId, user.organization_id)) as { id: string; client_id: string; target_scope: string } | undefined;
  if (!ctr) return c.json({ error: "Contract not found" }, 404);
  const targetScope = resolveDataScope(ctr.target_scope);

  const today = todayInTimezone();
  const params: unknown[] = [today, contractId, siteId, today, today, user.organization_id, targetScope];
  let sql = `
    SELECT e.id, e.employee_code, e.full_name, e.designation, e.status, e.verification_status, e.training_status,
           COALESCE(e.availability_status, 'available') as availability_status, e.photo_url, e.data_scope,
      (SELECT COUNT(*) FROM deployments d WHERE d.employee_id = e.id AND d.status = 'active') as active_assignments,
      (SELECT c.name FROM deployments d JOIN client_sites s ON s.id = d.site_id JOIN clients c ON c.id = s.client_id WHERE d.employee_id = e.id AND d.status = 'active' ORDER BY d.created_at DESC LIMIT 1) as existing_client,
      (SELECT s.name FROM deployments d JOIN client_sites s ON s.id = d.site_id WHERE d.employee_id = e.id AND d.status = 'active' ORDER BY d.created_at DESC LIMIT 1) as existing_site,
      (SELECT sh.start_time || '-' || sh.end_time FROM shifts sh WHERE sh.employee_id = e.id AND sh.status != 'cancelled' AND sh.shift_date >= ? ORDER BY sh.shift_date ASC LIMIT 1) as existing_duty_timing,
      EXISTS (SELECT 1 FROM deployments d WHERE d.employee_id = e.id AND d.contract_id = ? AND d.site_id = ? AND d.status = 'active') as already_assigned,
      EXISTS (SELECT 1 FROM leave_requests lr WHERE lr.employee_id = e.id AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?) as on_leave_today
    FROM employees e
    WHERE e.organization_id = ? AND e.status = 'active'
      AND COALESCE(e.data_scope, 'production') = ?
      ${targetScope === "test"
        ? "AND e.verification_status IN ('verified', 'synthetic_bypass') AND e.training_status IN ('completed', 'synthetic_bypass')"
        : "AND e.verification_status = 'verified' AND e.training_status = 'completed'"}
  `;
  if (type === "supervisor") {
    sql += ` AND UPPER(COALESCE(e.designation, '')) LIKE '%SUPERVISOR%'`;
  } else {
    sql += ` AND UPPER(COALESCE(e.designation, '')) NOT LIKE '%SUPERVISOR%'`;
  }
  if (search) {
    sql += ` AND (STRPOS(LOWER(e.full_name), LOWER(?)) > 0 OR STRPOS(LOWER(e.employee_code), LOWER(?)) > 0)`;
    params.push(search, search);
  }
  sql += ` ORDER BY already_assigned ASC, active_assignments ASC, e.full_name ASC LIMIT 200`;

  const employees = await db.prepare(sql).all(...params);
  return c.json({ employees });
});

rosterRoutes.post("/bulk-shifts", requirePermission("rosters", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    contractId?: string;
    siteId?: string;
    reportingSupervisorId?: string | null;
    managementMode?: "supervisor" | "admin_managed" | "unassigned";
    assignmentMode?: "now" | "delegate" | "later";
    supervisorIds?: string[];
    idempotencyKey?: string;
    groups?: (ShiftGroupInput & { reportingSupervisorId?: string })[];
  };

  const contractId = String(body.contractId || "").trim();
  const siteId = String(body.siteId || "").trim();
  const rawSupInput = body.reportingSupervisorId ? String(body.reportingSupervisorId).trim() : "";
  const isExplicitAdminManaged = rawSupInput === "admin_managed" || body.managementMode === "admin_managed";
  const requestedSupervisorId = !isExplicitAdminManaged && rawSupInput ? rawSupInput : null;
  if (body.managementMode === "supervisor" && !requestedSupervisorId) {
    return c.json({ error: "Select a reporting supervisor" }, 400);
  }
  const key = String(body.idempotencyKey || "").trim();
  if (!contractId || !siteId) return c.json({ error: "contractId and siteId are required" }, 400);
  if (body.assignmentMode === "later" || body.assignmentMode === "delegate") {
    return c.json({ ok: true, shiftIds: [], pendingShiftAssignment: true }, 201);
  }
  const inputGroups = body.groups || [];
  if (inputGroups.some(g => g.recurring !== false && (!g.effectiveStart || !g.effectiveEnd))) {
    return c.json({ error: "Select a start and end date for each recurring group" }, 400);
  }
  if (inputGroups.length === 0) {
    return c.json({ error: "At least one shift group is required" }, 400);
  }

  if (key) {
    const prior = (await db
      .prepare(`SELECT response_json FROM operational_idempotency WHERE scope = 'bulk_shift_assignment' AND idempotency_key = ? AND actor_user_id = ?`)
      .get(key, user.id)) as { response_json: string } | undefined;
    if (prior) return c.json(JSON.parse(prior.response_json));
  }

  const today = todayInTimezone();
  let notificationsQueue: NotifyInput[] = [];
  let resultBody: Record<string, any> | null = null;
  try {
    resultBody = await db.transaction(async () => {
      const contract = (await db
        .prepare(
          `SELECT ctr.*, cl.name as client_name, cl.organization_id, cl.data_scope as client_scope,
                  dr.guards_required, dr.supervisors_required
           FROM contracts ctr
           JOIN clients cl ON cl.id = ctr.client_id
           LEFT JOIN deployment_requests dr ON dr.id = ctr.deployment_request_id
           WHERE ctr.id = ? AND cl.organization_id = ?
           FOR UPDATE OF ctr`,
        )
        .get(contractId, user.organization_id)) as Record<string, any> | undefined;
      if (!contract) throw new TxAbortError(404, { error: "Contract not found in your organization" });
      if (!["approved", "active"].includes(String(contract.status))) {
        throw new TxAbortError(400, { error: "Contract is not active or approved for duty scheduling" });
      }

      const site = (await db
        .prepare(`SELECT id, client_id, name, required_guards, required_supervisors, data_scope FROM client_sites WHERE id = ? AND client_id = ?`)
        .get(siteId, contract.client_id)) as Record<string, any> | undefined;
      if (!site) throw new TxAbortError(400, { error: "Site does not belong to this contract" });

      const targetScope = resolveDataScope(contract.data_scope || contract.client_scope || site.data_scope);
      const contractStart = String(contract.start_date).slice(0, 10);
      const contractEnd = String(contract.end_date).slice(0, 10);

      const inherit = !isExplicitAdminManaged && !requestedSupervisorId && body.managementMode !== "unassigned";
      const groupManagers = inputGroups.map(g => String(g.reportingSupervisorId || "").trim() || undefined);
      const inherited = inherit && inputGroups.some((g, i) => g.employeeIds?.length && !groupManagers[i])
        ? await siteOversight(contractId, siteId, user.organization_id!, targetScope) : null;
      const defaultManager = requestedSupervisorId || inherited?.id || null;
      const selectedManagers = new Set<string>();
      const managerByGuard = new Map<string, string>();
      for (const [index, group] of inputGroups.entries()) {
        const manager = groupManagers[index];
        if (!manager) continue;
        if (!group.employeeIds?.length) throw new TxAbortError(400, { error: "Select guards for the supervisor" });
        selectedManagers.add(manager);
        for (const guard of group.employeeIds) {
          if (!managerByGuard.has(guard)) managerByGuard.set(guard, manager);
        }
      }
      if (requestedSupervisorId) selectedManagers.add(requestedSupervisorId);
      const managers = new Set(selectedManagers);
      if (defaultManager) managers.add(defaultManager);
      const reportingSupervisorId = managers.size === 1 ? [...managers][0] : null;
      const reportingMode = isExplicitAdminManaged ? "admin_managed" : reportingSupervisorId ? "supervisor" : "unassigned";

      // 1. Auto-create or reuse deployment plan for (contractId, siteId) so manual plan creation is NEVER required
      let plan = (await db
        .prepare(`SELECT id, required_guards, status FROM deployment_plans WHERE contract_id = ? AND site_id = ? FOR UPDATE`)
        .get(contractId, siteId)) as { id: string; required_guards: number; status: string } | undefined;

      const reqGuards = Math.max(0, Number(contract.guards_count || contract.guards_required || site.required_guards || 0));
      const reqSups = Math.max(0, Number(contract.supervisors_count || contract.supervisors_required || site.required_supervisors || 0));

      if (!plan) {
        const planId = id("dp_");
        const planCode = `DEP-${id("").slice(0, 6).toUpperCase()}`;
        await db
          .prepare(
            `INSERT INTO deployment_plans (
               id, plan_code, contract_id, client_id, site_id, required_guards, required_supervisors,
               supervisor_id, start_date, end_date, status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'partial_staffing')`,
          )
          .run(
            planId,
            planCode,
            contractId,
            contract.client_id,
            siteId,
            Math.max(1, reqGuards),
            reqSups,
            reportingSupervisorId ?? null,
            contractStart,
            contractEnd,
          );
        plan = { id: planId, required_guards: Math.max(1, reqGuards), status: "partial_staffing" };
      } else if (reportingSupervisorId) {
        await db.prepare(`UPDATE deployment_plans SET supervisor_id = COALESCE(supervisor_id, ?) WHERE id = ?`).run(reportingSupervisorId, plan.id);
      }

      // 2. Determine all target employees across groups (and optional reporting supervisor)
      const firstTimingByEmp = new Map<string, { startTime: string; endTime: string; startDate: string }>();
      const groupGuardIds = new Set<string>();
      const groupSupIds = new Set<string>();
      let minEffectiveStart = contractEnd;
      for (const g of inputGroups) {
        const gStart = String(g.effectiveStart || (today >= contractStart ? today : contractStart)).slice(0, 10);
        if (gStart < minEffectiveStart) minEffectiveStart = gStart;
        for (const eid of g.employeeIds || []) {
          if (!eid) continue;
          const idStr = String(eid);
          groupGuardIds.add(idStr);
          if (!firstTimingByEmp.has(idStr)) {
            firstTimingByEmp.set(idStr, {
              startTime: String(g.startTime || "08:00").slice(0, 5),
              endTime: String(g.endTime || "20:00").slice(0, 5),
              startDate: gStart,
            });
          }
        }
        for (const sid of g.supervisorIds || []) {
          if (!sid) continue;
          const idStr = String(sid);
          groupSupIds.add(idStr);
          if (!firstTimingByEmp.has(idStr)) {
            firstTimingByEmp.set(idStr, {
              startTime: String(g.startTime || "08:00").slice(0, 5),
              endTime: String(g.endTime || "20:00").slice(0, 5),
              startDate: gStart,
            });
          }
        }
      }

      // Load active deployments on this contract to enforce vacancy limits and reuse existing deployments
      const activeContractDeps = (await db
        .prepare(
          `SELECT d.id, d.employee_id, d.site_id, d.supervisor_id, e.designation
           FROM deployments d
           JOIN employees e ON e.id = d.employee_id
           WHERE d.contract_id = ? AND d.status = 'active'`,
        )
        .all(contractId)) as Array<{ id: string; employee_id: string; site_id: string; supervisor_id: string | null; designation: string }>;

      const existingOnSiteByEmp = new Map<string, string>();
      let existingContractGuardCount = 0;
      const contractSupIds = new Set<string>();
      for (const d of activeContractDeps) {
        if (d.site_id === siteId) existingOnSiteByEmp.set(d.employee_id, d.id);
        if (String(d.designation || "").toUpperCase().includes("SUPERVISOR")) contractSupIds.add(d.employee_id);
        else existingContractGuardCount += 1;
      }

      const createdDeploymentIds: string[] = [];
      const reusedDeploymentIds: string[] = [];
      const newGuardsByManager = new Map<string, string[]>();

      // 2a. Validate & ensure reporting supervisor deployment + supervisor_site_assignments (oversight only, NO personal shift created)
      const effectiveSupervisorIds = new Set([...groupSupIds, ...managers]);

      for (const supEmpId of effectiveSupervisorIds) {
        const supEmp = (await db
          .prepare(
            `SELECT id, full_name, designation, status, verification_status, training_status, organization_id, user_id, data_scope
             FROM employees WHERE id = ? AND organization_id = ?`,
          )
          .get(supEmpId, user.organization_id)) as Record<string, any> | undefined;
        if (!supEmp || supEmp.status !== "active") {
          throw new TxAbortError(400, { error: "Selected supervisor is not active in this organization" });
        }
        if (!String(supEmp.designation || "").toUpperCase().includes("SUPERVISOR")) {
          throw new TxAbortError(400, { error: `${supEmp.full_name} is not designated as a supervisor` });
        }
        if (resolveDataScope(supEmp.data_scope) !== targetScope) {
          throw new TxAbortError(403, { error: `${supEmp.full_name} scope does not match contract scope` });
        }
        const verOk = targetScope === "test" ? ["verified", "synthetic_bypass"].includes(supEmp.verification_status) : supEmp.verification_status === "verified";
        const trnOk = targetScope === "test" ? ["completed", "synthetic_bypass"].includes(supEmp.training_status) : supEmp.training_status === "completed";
        if (!verOk || !trnOk) {
          throw new TxAbortError(400, { error: `${supEmp.full_name} onboarding/verification is incomplete` });
        }

        if (existingOnSiteByEmp.has(supEmpId)) {
          reusedDeploymentIds.push(existingOnSiteByEmp.get(supEmpId)!);
        } else {
          if (reqSups > 0 && !contractSupIds.has(supEmpId) && contractSupIds.size >= reqSups) {
            throw new TxAbortError(409, { error: `Supervisor vacancy limit exceeded (${contractSupIds.size} of ${reqSups} required already assigned)` });
          }
          contractSupIds.add(supEmpId);
          const supDepId = id("dep_");
          const supTiming = firstTimingByEmp.get(supEmpId);
          const depStartDate = supTiming?.startDate && supTiming.startDate >= contractStart ? supTiming.startDate : today >= contractStart ? today : contractStart;
          await db
            .prepare(
              `INSERT INTO deployments (
                 id, contract_id, client_id, site_id, employee_id, supervisor_id, management_mode, designation,
                 shift_start, shift_end, start_date, end_date, status, organization_id,
                 assignment_source, pending_shift_assignment, shift_delegated_to_supervisor, updated_at, data_scope
               ) VALUES (?, ?, ?, ?, ?, NULL, 'admin_managed', ?, ?, ?, ?, ?, 'active', ?, 'direct_shift', 0, 0, ?, ?)`,
            )
            .run(
              supDepId,
              contractId,
              contract.client_id,
              siteId,
              supEmpId,
              supEmp.designation,
              supTiming?.startTime || "09:00",
              supTiming?.endTime || "18:00",
              depStartDate <= contractEnd ? depStartDate : contractStart,
              contractEnd,
              user.organization_id,
              nowIso(),
              targetScope,
            );
          createdDeploymentIds.push(supDepId);
          existingOnSiteByEmp.set(supEmpId, supDepId);
          if (supEmp.user_id) {
            notificationsQueue.push({
              userId: supEmp.user_id,
              title: "New supervisor site assignment",
              body: `You have been assigned as ${managers.has(supEmpId) ? "reporting supervisor" : "duty supervisor"} at ${contract.client_name} — ${site.name}.`,
              category: "workforce",
              meta: { siteId, contractId, path: "/app/supervisor/workforce" },
              dedupeKey: `sup_site_assign:${siteId}:${supEmpId}:${key || supDepId}`,
            });
          }
        }

        if (!selectedManagers.has(supEmpId)) continue;
        await db
          .prepare(
            `INSERT INTO supervisor_site_assignments (id, supervisor_employee_id, site_id, effective_from, status, assigned_by, updated_at)
             VALUES (?, ?, ?, ?, 'active', ?, ?)
             ON CONFLICT (supervisor_employee_id, site_id)
             DO UPDATE SET status = 'active', effective_to = NULL, assigned_by = EXCLUDED.assigned_by, updated_at = EXCLUDED.updated_at`,
          )
          .run(id("ssa_"), supEmpId, siteId, today, user.id, nowIso());
      }

      // 2b. Validate & create/reuse guard deployments (respecting contract vacancies)
      for (const guardId of groupGuardIds) {
        const emp = (await db
          .prepare(
            `SELECT id, full_name, designation, status, verification_status, training_status, organization_id, user_id, data_scope
             FROM employees WHERE id = ? AND organization_id = ?`,
          )
          .get(guardId, user.organization_id)) as Record<string, any> | undefined;
        if (!emp || emp.status !== "active") {
          throw new TxAbortError(400, { error: `Employee ${emp?.full_name || guardId} is not active` });
        }
        if (resolveDataScope(emp.data_scope) !== targetScope) {
          throw new TxAbortError(403, { error: `${emp.full_name} belongs to another data scope (${emp.data_scope})` });
        }
        const verOk = targetScope === "test" ? ["verified", "synthetic_bypass"].includes(emp.verification_status) : emp.verification_status === "verified";
        const trnOk = targetScope === "test" ? ["completed", "synthetic_bypass"].includes(emp.training_status) : emp.training_status === "completed";
        if (!verOk || !trnOk) {
          throw new TxAbortError(400, { error: `${emp.full_name} verification/training is incomplete` });
        }

        const managerId = managerByGuard.get(guardId) || defaultManager;
        const mode = managerId ? "supervisor" : isExplicitAdminManaged ? "admin_managed" : "unassigned";
        const timing = firstTimingByEmp.get(guardId) || { startTime: "08:00", endTime: "20:00", startDate: today >= contractStart ? today : contractStart };

        if (existingOnSiteByEmp.has(guardId)) {
          const existingDepId = existingOnSiteByEmp.get(guardId)!;
          reusedDeploymentIds.push(existingDepId);
          if (mode !== "unassigned") {
            await db
              .prepare(`UPDATE deployments SET supervisor_id = ?, management_mode = ?, updated_at = ? WHERE id = ?
                        AND (? = 0 OR (supervisor_id IS NULL AND COALESCE(management_mode, 'unassigned') = 'unassigned'))`)
              .run(managerId, mode, nowIso(), existingDepId, inherit && !managerByGuard.has(guardId) ? 1 : 0);
          }
        } else {
          if (reqGuards > 0 && existingContractGuardCount + 1 > reqGuards) {
            throw new TxAbortError(409, {
              error: `Guard vacancy limit exceeded (${existingContractGuardCount} of ${reqGuards} required guards already assigned)`,
            });
          }
          existingContractGuardCount += 1;
          const depId = id("dep_");
          const depStartDate = timing.startDate >= contractStart && timing.startDate <= contractEnd ? timing.startDate : today >= contractStart ? today : contractStart;
          await db
            .prepare(
              `INSERT INTO deployments (
                 id, contract_id, client_id, site_id, employee_id, supervisor_id, management_mode, designation,
                 shift_start, shift_end, start_date, end_date, status, organization_id,
                 assignment_source, pending_shift_assignment, shift_delegated_to_supervisor, updated_at, data_scope
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 'direct_shift', 0, 0, ?, ?)`,
            )
            .run(
              depId,
              contractId,
              contract.client_id,
              siteId,
              guardId,
              managerId,
              mode,
              emp.designation,
              timing.startTime,
              timing.endTime,
              depStartDate,
              contractEnd,
              user.organization_id,
              nowIso(),
              targetScope,
            );
          createdDeploymentIds.push(depId);
          existingOnSiteByEmp.set(guardId, depId);
          if (managerId) {
            const names = newGuardsByManager.get(managerId) ?? [];
            names.push(emp.full_name);
            newGuardsByManager.set(managerId, names);
          }

          if (emp.user_id) {
            notificationsQueue.push({
              userId: emp.user_id,
              title: "New site assignment",
              body: `You have been assigned to ${contract.client_name} — ${site.name} (${depStartDate} to ${contractEnd}).`,
              category: "deployment",
              meta: { depId, siteId, contractId, path: "/app/employee/duty" },
              dedupeKey: `dep_assign:${depId}`,
            });
          }
        }
      }

      for (const [reportingSupervisorId, newlyAssignedGuardNames] of newGuardsByManager) {
        const supUser = (await db.prepare(`SELECT user_id FROM employees WHERE id = ?`).get(reportingSupervisorId)) as { user_id?: string | null } | undefined;
        if (supUser?.user_id) {
          notificationsQueue.push({
            userId: supUser.user_id,
            title: "New guards assigned under your supervision",
            body: `${site.name}: ${newlyAssignedGuardNames.slice(0, 4).join(", ")}${newlyAssignedGuardNames.length > 4 ? ` +${newlyAssignedGuardNames.length - 4}` : ""} assigned.`,
            category: "workforce",
            meta: { siteId, contractId, path: "/app/supervisor/workforce" },
            dedupeKey: `sup_guards_direct:${contractId}:${siteId}:${reportingSupervisorId}:${key || createdDeploymentIds[0] || "batch"}`,
          });
        }
      }

      // 3. Validate and create all shift groups (throws TxAbortError on any overlap/boundary failure to roll back all writes)
      const res = await validateAndCreateShiftGroups(
        {
          organizationId: user.organization_id!,
          contractId,
          clientId: contract.client_id,
          siteId,
          siteName: site.name,
          dataScope: targetScope,
          contractStart,
          contractEnd,
          actorUserId: user.id,
          actorRole: user.role,
          allowSupervisorScheduling: true,
          groupManagers,
        },
        inputGroups,
      );

      if (res.status !== 201) {
        throw new TxAbortError(res.status, res.body);
      }
      notificationsQueue.push(...res.notifications);

      // 4. Refresh deployment plan coverage status
      const siteGuardCountRow = (await db
        .prepare(
          `SELECT COUNT(*)::int as c FROM deployments d
           JOIN employees e ON e.id = d.employee_id
           WHERE d.contract_id = ? AND d.site_id = ? AND d.status = 'active'
             AND UPPER(COALESCE(e.designation, d.designation, '')) NOT LIKE '%SUPERVISOR%'`,
        )
        .get(contractId, siteId)) as { c: number } | undefined;
      await db
        .prepare(`UPDATE deployment_plans SET status = ? WHERE id = ?`)
        .run(Number(siteGuardCountRow?.c ?? 0) >= plan.required_guards ? "active" : "partial_staffing", plan.id);

      await auditExtended({
        actorUserId: user.id,
        organizationId: user.organization_id,
        action: "direct_shift_assignment",
        entityType: "deployment_plan",
        entityId: plan.id,
        newValue: {
          contractId,
          siteId,
          reportingSupervisorId,
          createdDeploymentIds,
          reusedDeploymentIds,
          shiftIds: res.body.shiftIds,
        },
      });

      const responseBody = {
        ok: true,
        ...res.body,
        deploymentPlanId: plan.id,
        deploymentIds: [...createdDeploymentIds, ...reusedDeploymentIds],
        createdDeploymentCount: createdDeploymentIds.length,
        reusedDeploymentCount: reusedDeploymentIds.length,
        reportingSupervisorId,
        managementMode: reportingMode,
      };
      if (key) {
        await db
          .prepare(
            `INSERT INTO operational_idempotency (id, scope, idempotency_key, actor_user_id, response_json)
             VALUES (?, 'bulk_shift_assignment', ?, ?, ?)
             ON CONFLICT (scope, idempotency_key) DO NOTHING`,
          )
          .run(id("idem_"), key, user.id, JSON.stringify(responseBody));
      }
      return responseBody;
    })();
  } catch (err) {
    if (err instanceof TxAbortError) {
      return c.json(err.body, err.status);
    }
    throw err;
  }

  const notificationDelivery = await dispatchNotifications(notificationsQueue);
  return c.json({ ...resultBody, notificationDelivery }, 201);
});
