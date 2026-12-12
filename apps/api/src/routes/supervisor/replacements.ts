import { Hono } from "hono";
import { db, id, nowIso } from "../../db/index.js";
import {
  assertSiteInScope,
  requireSupervisorPerm,
  sqlInClause,
} from "../../middleware/supervisor-scope.js";
import { auditExtended } from "../../services/audit.js";
import { notifyRole } from "../../services/notifications.js";
import { resolveSiteScopeIds } from "./helpers.js";

export const supervisorReplacementRoutes = new Hono();

// ─── MODULE 07: REPLACEMENTS ──────────────────────────────────────────────────

supervisorReplacementRoutes.get("/replacements", requireSupervisorPerm("supervisor.replacements.request"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ replacements: [], uncoveredShifts: [] });
  const { clause, params } = sqlInClause(scopedSites);
  const today = new Date().toISOString().slice(0, 10);

  const uncoveredShifts = await db
    .prepare(
      `SELECT sh.id, sh.site_id, sh.shift_date, sh.start_time, sh.end_time, sh.status,
              s.name as site_name, cl.name as client_name
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       WHERE sh.site_id IN ${clause} AND sh.uncovered = 1 AND sh.shift_date >= ?
       ORDER BY sh.shift_date ASC`,
    )
    .all(...params, today);

  const replacements = await db
    .prepare(
      `SELECT rr.*, s.name as site_name,
              orig.full_name as original_employee_name,
              sug.full_name as suggested_name, sug.employee_code as suggested_code,
              asg.full_name as assigned_name, asg.employee_code as assigned_code,
              sh.shift_date as linked_shift_date, sh.start_time as linked_shift_start, sh.end_time as linked_shift_end,
              (SELECT a.type FROM attendance a WHERE a.employee_id = rr.assigned_employee_id AND a.site_id = rr.site_id AND substr(a.recorded_at, 1, 10) >= substr(rr.created_at, 1, 10) ORDER BY a.recorded_at DESC LIMIT 1) as assigned_att_type
       FROM replacement_requests rr
       JOIN client_sites s ON s.id = rr.site_id
       LEFT JOIN employees orig ON orig.id = rr.original_employee_id
       LEFT JOIN employees sug ON sug.id = rr.suggested_employee_id
       LEFT JOIN employees asg ON asg.id = rr.assigned_employee_id
       LEFT JOIN shifts sh ON sh.id = rr.shift_id
       WHERE rr.site_id IN ${clause}
       ORDER BY rr.created_at DESC LIMIT 80`,
    )
    .all(...params) as any[];

  return c.json({
    uncoveredShifts,
    replacements: replacements.map((r) => ({
      ...r,
      workflow_stage:
        r.assigned_att_type === "check_out"
          ? "completed"
          : r.assigned_att_type === "check_in"
            ? "checked_in"
            : r.status === "open"
              ? "submitted"
              : r.status,
    })),
  });
});

supervisorReplacementRoutes.post("/replacements", requireSupervisorPerm("supervisor.replacements.request"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const body = (await c.req.json().catch(() => ({}))) as {
    siteId: string;
    shiftId?: string | null;
    originalEmployeeId?: string | null;
    requiredDesignation?: string;
    shiftDate?: string;
    shiftStart?: string;
    shiftEnd?: string;
    reason: string;
    priority?: "low" | "medium" | "high" | "urgent";
    instructions?: string;
  };
  if (!body.siteId || !body.reason?.trim()) {
    return c.json({ error: "siteId and reason are required" }, 400);
  }
  if (!assertSiteInScope(ctx, body.siteId)) {
    return c.json({ error: "Forbidden: site outside assigned supervisor scope" }, 403);
  }

  // Prevent duplicate active replacement request for the same shift
  if (body.shiftId) {
    const existing = await db
      .prepare(
        `SELECT id FROM replacement_requests
         WHERE shift_id = ? AND status IN ('open', 'submitted', 'under_review', 'candidate_identified', 'approved')`,
      )
      .get(body.shiftId);
    if (existing) {
      return c.json({ error: "Active replacement request already exists for this shift" }, 409);
    }
  }

  const reqId = id("rep_");
  await db.prepare(
    `INSERT INTO replacement_requests (
       id, site_id, shift_id, original_employee_id, required_designation,
       shift_date, shift_start, shift_end, priority, instructions, requested_by, reason, status, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?)`,
  ).run(
    reqId,
    body.siteId,
    body.shiftId || null,
    body.originalEmployeeId || null,
    body.requiredDesignation || "Security Guard",
    body.shiftDate || new Date().toISOString().slice(0, 10),
    body.shiftStart || "08:00",
    body.shiftEnd || "20:00",
    body.priority || "medium",
    body.instructions || null,
    ctx.user.id,
    body.reason.trim(),
    nowIso(),
  );

  await notifyRole("operations_manager", {
    title: "Replacement request submitted",
    body: `${body.requiredDesignation || "Guard"} needed (${body.shiftDate || "Today"}): ${body.reason.trim()}`,
    category: "replacement",
    meta: { replacementId: reqId, siteId: body.siteId },
  }, c.get("supervisorCtx").user.organization_id);

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_replacement_requested",
    entityType: "replacement_request",
    entityId: reqId,
    newValue: { siteId: body.siteId, shiftId: body.shiftId, priority: body.priority || "medium" },
  });

  return c.json({ id: reqId, status: "submitted" }, 201);
});

supervisorReplacementRoutes.get(
  "/replacements/eligible-workforce",
  requireSupervisorPerm("supervisor.replacements.recommend"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const siteId = c.req.query("siteId");
    const targetDate = c.req.query("date") || new Date().toISOString().slice(0, 10);
    if (!siteId || !assertSiteInScope(ctx, siteId)) {
      return c.json({ error: "Valid authorized siteId is required" }, 403);
    }

    // Safe operational projection — omits salary, bank, private address
    const candidates = await db
      .prepare(
        `SELECT e.id, e.employee_code, e.full_name, e.designation, e.training_status, e.verification_status,
                b.name as branch_name,
                (SELECT COUNT(*) FROM deployments d WHERE d.employee_id = e.id AND d.status = 'active') as active_deployments
         FROM employees e
         LEFT JOIN branches b ON b.id = e.branch_id
         WHERE e.status = 'active'
           AND e.verification_status = 'verified'
           AND e.training_status = 'completed'
           AND e.id NOT IN (SELECT employee_id FROM leave_requests WHERE status = 'approved' AND start_date <= ? AND end_date >= ? AND employee_id IS NOT NULL)
           AND e.id NOT IN (SELECT employee_id FROM shifts WHERE shift_date = ? AND status != 'cancelled' AND employee_id IS NOT NULL)
           AND e.id NOT IN (SELECT employee_id FROM deployments WHERE site_id = ? AND status = 'active' AND employee_id IS NOT NULL)
         ORDER BY active_deployments ASC, e.full_name ASC LIMIT 30`,
      )
      .all(targetDate, targetDate, targetDate, siteId);

    return c.json({ candidates, date: targetDate });
  },
);

supervisorReplacementRoutes.get("/replacements/:id", requireSupervisorPerm("supervisor.replacements.request"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const row = await db
    .prepare(
      `SELECT rr.*, s.name as site_name, sug.full_name as suggested_name, asg.full_name as assigned_name
       FROM replacement_requests rr
       JOIN client_sites s ON s.id = rr.site_id
       LEFT JOIN employees sug ON sug.id = rr.suggested_employee_id
       LEFT JOIN employees asg ON asg.id = rr.assigned_employee_id
       WHERE rr.id = ?`,
    )
    .get(c.req.param("id")) as any;
  if (!row) return c.json({ error: "Replacement request not found" }, 404);
  if (!assertSiteInScope(ctx, row.site_id)) return c.json({ error: "Forbidden" }, 403);
  return c.json({ replacement: row });
});

supervisorReplacementRoutes.post(
  "/replacements/:id/recommend",
  requireSupervisorPerm("supervisor.replacements.recommend"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const repId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as { employeeId: string; notes?: string };
    if (!body.employeeId) return c.json({ error: "employeeId is required" }, 400);

    const rep = await db.prepare(`SELECT * FROM replacement_requests WHERE id = ?`).get(repId) as any;
    if (!rep) return c.json({ error: "Replacement request not found" }, 404);
    if (!assertSiteInScope(ctx, rep.site_id)) return c.json({ error: "Forbidden" }, 403);
    if (!["open", "submitted", "under_review", "candidate_identified"].includes(rep.status)) {
      return c.json({ error: "Replacement request is no longer awaiting candidate selection" }, 409);
    }

    const emp = await db
      .prepare(`SELECT id, full_name, status, verification_status FROM employees WHERE id = ?`)
      .get(body.employeeId) as { id: string; full_name: string; status: string; verification_status: string } | undefined;
    if (!emp || emp.status !== "active") {
      return c.json({ error: "Recommended employee is not active" }, 400);
    }

    const checkDate = rep.shift_date || new Date().toISOString().slice(0, 10);
    const leaveConflict = await db
      .prepare(`SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?`)
      .get(emp.id, checkDate, checkDate);
    if (leaveConflict) {
      return c.json({ error: "Recommended candidate is on approved leave" }, 409);
    }

    const shiftConflict = await db
      .prepare(`SELECT id FROM shifts WHERE employee_id = ? AND shift_date = ? AND status != 'cancelled'`)
      .get(emp.id, checkDate);
    if (shiftConflict) {
      return c.json({ error: "Recommended candidate already has an overlapping shift on this date" }, 409);
    }

    await db.prepare(
      `UPDATE replacement_requests SET suggested_employee_id = ?, status = 'candidate_identified' WHERE id = ?`,
    ).run(emp.id, repId);

    await notifyRole("operations_manager", {
      title: "Replacement candidate recommended",
      body: `Supervisor recommended ${emp.full_name} for replacement ${repId}`,
      category: "replacement",
      meta: { replacementId: repId, suggestedEmployeeId: emp.id },
    }, c.get("supervisorCtx").user.organization_id);

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "supervisor_replacement_candidate_recommended",
      entityType: "replacement_request",
      entityId: repId,
      newValue: { suggestedEmployeeId: emp.id },
      reason: body.notes,
    });

    return c.json({ ok: true, status: "candidate_identified", suggestedEmployeeId: emp.id });
  },
);
