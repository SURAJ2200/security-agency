import { Hono } from "hono";
import { db, id, nowIso } from "../../db/index.js";
import {
  assertSiteInScope,
  employeeInSupervisorScope,
  requireSupervisorPerm,
  sqlInClause,
} from "../../middleware/supervisor-scope.js";
import { auditExtended } from "../../services/audit.js";
import { notify, notifyRole } from "../../services/notifications.js";
import { resolveSiteScopeIds } from "./helpers.js";

export const supervisorOperationRoutes = new Hono();

// ─── MODULE 08: PATROLS, TASKS, SITE INSPECTIONS & CORRECTIVE ACTIONS ────────

supervisorOperationRoutes.get("/patrols", requireSupervisorPerm("supervisor.patrols.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  const date = c.req.query("date") || new Date().toISOString().slice(0, 10);
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ checkpoints: [], logs: [], flags: [], summary: {} });

  const { clause, params } = sqlInClause(scopedSites);
  // Explicitly omit raw qr_token secrets from supervisor list view
  const checkpoints = await db
    .prepare(
      `SELECT pc.id, pc.site_id, pc.name, pc.sequence_no, s.name as site_name,
              (SELECT pl.scanned_at FROM patrol_logs pl WHERE pl.checkpoint_id = pc.id AND substr(pl.scanned_at, 1, 10) = ? ORDER BY pl.scanned_at DESC LIMIT 1) as last_scanned_at,
              (SELECT e.full_name FROM patrol_logs pl JOIN employees e ON e.id = pl.employee_id WHERE pl.checkpoint_id = pc.id AND substr(pl.scanned_at, 1, 10) = ? ORDER BY pl.scanned_at DESC LIMIT 1) as last_scanned_by
       FROM patrol_checkpoints pc
       JOIN client_sites s ON s.id = pc.site_id
       WHERE pc.site_id IN ${clause}
       ORDER BY s.name, pc.sequence_no`,
    )
    .all(date, date, ...params) as any[];

  const logs = await db
    .prepare(
      `SELECT pl.id, pl.checkpoint_id, pc.name as checkpoint_name, pc.sequence_no, pc.site_id, s.name as site_name,
              pl.employee_id, e.full_name as employee_name, e.employee_code, pl.scanned_at, pl.notes
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       JOIN client_sites s ON s.id = pc.site_id
       JOIN employees e ON e.id = pl.employee_id
       WHERE pc.site_id IN ${clause}
       ORDER BY pl.scanned_at DESC LIMIT 60`,
    )
    .all(...params);

  const flags = await db
    .prepare(
      `SELECT pfe.*, s.name as site_name, pc.name as checkpoint_name, e.full_name as employee_name
       FROM patrol_flag_exceptions pfe
       JOIN client_sites s ON s.id = pfe.site_id
       LEFT JOIN patrol_checkpoints pc ON pc.id = pfe.checkpoint_id
       LEFT JOIN employees e ON e.id = pfe.employee_id
       WHERE pfe.site_id IN ${clause}
       ORDER BY pfe.created_at DESC LIMIT 30`,
    )
    .all(...params);

  const completed = checkpoints.filter((cp) => Boolean(cp.last_scanned_at)).length;
  return c.json({
    date,
    checkpoints,
    logs,
    flags,
    summary: {
      expectedCheckpoints: checkpoints.length,
      completedCheckpoints: completed,
      missedCheckpoints: Math.max(0, checkpoints.length - completed),
    },
  });
});

supervisorOperationRoutes.get("/patrols/:id", requireSupervisorPerm("supervisor.patrols.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const cp = await db
    .prepare(
      `SELECT pc.id, pc.site_id, pc.name, pc.sequence_no, s.name as site_name
       FROM patrol_checkpoints pc JOIN client_sites s ON s.id = pc.site_id WHERE pc.id = ?`,
    )
    .get(c.req.param("id")) as any;
  if (!cp) return c.json({ error: "Checkpoint not found" }, 404);
  if (!assertSiteInScope(ctx, cp.site_id)) return c.json({ error: "Forbidden" }, 403);
  const logs = await db
    .prepare(
      `SELECT pl.*, e.full_name as employee_name FROM patrol_logs pl JOIN employees e ON e.id = pl.employee_id WHERE pl.checkpoint_id = ? ORDER BY pl.scanned_at DESC LIMIT 30`,
    )
    .all(cp.id);
  return c.json({ checkpoint: cp, logs });
});

supervisorOperationRoutes.post("/patrols/:id/flag", requireSupervisorPerm("supervisor.patrols.flag"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const cpId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    reason: string;
    employeeId?: string;
    escalate?: boolean;
  };
  if (!body.reason?.trim()) return c.json({ error: "Flag reason required" }, 400);

  const cp = await db.prepare(`SELECT id, site_id, name FROM patrol_checkpoints WHERE id = ?`).get(cpId) as
    | { id: string; site_id: string; name: string }
    | undefined;
  if (!cp) return c.json({ error: "Checkpoint not found" }, 404);
  if (!assertSiteInScope(ctx, cp.site_id)) return c.json({ error: "Forbidden" }, 403);

  const flagId = id("pf_");
  await db.prepare(
    `INSERT INTO patrol_flag_exceptions (id, site_id, employee_id, checkpoint_id, supervisor_user_id, reason, escalated_to_ops, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'flagged')`,
  ).run(flagId, cp.site_id, body.employeeId || null, cp.id, ctx.user.id, body.reason.trim(), body.escalate ? 1 : 0);

  if (body.escalate) {
    await notifyRole("operations_manager", {
      title: `Missed patrol escalated (${cp.name})`,
      body: body.reason.trim(),
      category: "operations",
      meta: { flagId, siteId: cp.site_id, checkpointId: cp.id },
    }, c.get("supervisorCtx").user.organization_id);
  }

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_patrol_flagged",
    entityType: "patrol_flag_exception",
    entityId: flagId,
    newValue: { checkpointId: cp.id, siteId: cp.site_id, escalated: Boolean(body.escalate) },
    reason: body.reason.trim(),
  });

  return c.json({ id: flagId, status: "flagged" }, 201);
});

// Assigned Operational Tasks (integrated directly with Employee Portal Duty Shifts / Tasks)
supervisorOperationRoutes.get("/tasks", requireSupervisorPerm("supervisor.patrols.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ tasks: [] });
  const { clause, params } = sqlInClause(scopedSites);

  const tasks = await db
    .prepare(
      `SELECT et.*, e.full_name as employee_name, e.employee_code, s.name as site_name
       FROM employee_tasks et
       JOIN employees e ON e.id = et.employee_id
       LEFT JOIN client_sites s ON s.id = et.site_id
       WHERE et.site_id IN ${clause}
       ORDER BY et.created_at DESC LIMIT 80`,
    )
    .all(...params);
  return c.json({ tasks });
});

supervisorOperationRoutes.post("/tasks", requireSupervisorPerm("supervisor.tasks.assign"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const body = (await c.req.json().catch(() => ({}))) as {
    siteId: string;
    employeeId: string;
    shiftId?: string | null;
    title: string;
    instructions?: string;
    dueTime?: string;
    priority?: "low" | "medium" | "high" | "urgent";
    requiredEvidence?: boolean;
  };
  if (!body.siteId || !body.employeeId || !body.title?.trim()) {
    return c.json({ error: "siteId, employeeId, and title required" }, 400);
  }
  if (!assertSiteInScope(ctx, body.siteId)) return c.json({ error: "Forbidden" }, 403);
  if (!await employeeInSupervisorScope(ctx, body.employeeId)) {
    return c.json({ error: "Forbidden: employee not assigned to authorized sites" }, 403);
  }

  const taskId = id("tsk_");
  await db.prepare(
    `INSERT INTO employee_tasks (id, employee_id, site_id, shift_id, assigned_by_user_id, title, instructions, due_time, priority, required_evidence, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(
    taskId,
    body.employeeId,
    body.siteId,
    body.shiftId || null,
    ctx.user.id,
    body.title.trim(),
    body.instructions?.trim() || null,
    body.dueTime || null,
    body.priority || "medium",
    body.requiredEvidence ? 1 : 0,
  );

  const emp = await db.prepare(`SELECT user_id FROM employees WHERE id = ?`).get(body.employeeId) as
    | { user_id: string | null }
    | undefined;
  if (emp?.user_id) {
    await notify({
      userId: emp.user_id,
      title: "New duty task assigned",
      body: body.title.trim(),
      category: "task",
      meta: { taskId, siteId: body.siteId },
    });
  }

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_task_assigned",
    entityType: "employee_task",
    entityId: taskId,
    newValue: { employeeId: body.employeeId, siteId: body.siteId, title: body.title.trim() },
  });

  return c.json({ id: taskId, status: "pending" }, 201);
});

// Site Inspections
supervisorOperationRoutes.get("/inspection-templates", requireSupervisorPerm("supervisor.patrols.read"), async (c) => {
  const templates = await db.prepare(`SELECT * FROM inspection_templates WHERE status = 'active' ORDER BY is_default DESC`).all() as any[];
  return c.json({
    templates: templates.map((t) => ({ ...t, checklist: JSON.parse(t.checklist_json || "[]") })),
  });
});

supervisorOperationRoutes.get("/inspections", requireSupervisorPerm("supervisor.patrols.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) return c.json({ error: "Forbidden" }, 403);
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ inspections: [], scheduledRequests: [] });
  const { clause, params } = sqlInClause(scopedSites);

  const inspections = await db
    .prepare(
      `SELECT si.*, s.name as site_name, e.full_name as supervisor_name
       FROM site_inspections si
       JOIN client_sites s ON s.id = si.site_id
       LEFT JOIN employees e ON e.id = si.supervisor_id
       WHERE si.site_id IN ${clause}
       ORDER BY si.created_at DESC LIMIT 60`,
    )
    .all(...params) as any[];

  const scheduledRequests = await db
    .prepare(
      `SELECT cir.*, s.name as site_name
       FROM client_inspection_requests cir
       JOIN client_sites s ON s.id = cir.site_id
       WHERE cir.site_id IN ${clause} AND cir.status IN ('submitted', 'scheduled')
       ORDER BY cir.created_at DESC`,
    )
    .all(...params);

  return c.json({
    inspections: inspections.map((i) => ({
      ...i,
      checklist: JSON.parse(i.checklist_json || "[]"),
      photos: JSON.parse(i.photo_paths || "[]"),
    })),
    scheduledRequests,
  });
});

supervisorOperationRoutes.post("/inspections", requireSupervisorPerm("supervisor.inspections.create"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const body = (await c.req.json().catch(() => ({}))) as {
    siteId: string;
    shiftId?: string;
    inspectionDate?: string;
    inspectionType?: string;
    checklist?: Array<{ key: string; label: string; status: "satisfactory" | "unsatisfactory" | "na"; remarks?: string }>;
    findings?: string;
    photoPaths?: string[];
    submitNow?: boolean;
    createCorrectiveActions?: boolean;
    requestId?: string;
  };
  if (!body.siteId) return c.json({ error: "siteId required" }, 400);
  if (!assertSiteInScope(ctx, body.siteId)) return c.json({ error: "Forbidden: site outside scope" }, 403);
  if (!ctx.supervisorEmployeeId) return c.json({ error: "Supervisor employee profile required" }, 400);

  const checklist = Array.isArray(body.checklist) ? body.checklist : [];
  const failedItems = checklist.filter((i) => i.status === "unsatisfactory");
  if (body.submitNow && failedItems.some((f) => !f.remarks?.trim()) && !body.findings?.trim()) {
    return c.json({ error: "Observations or remarks are required for unsatisfactory inspection items" }, 400);
  }

  const inspId = id("insp_");
  const inspCode = `INS-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const uniformItem = checklist.find((i) => i.key === "uniform_condition");
  const equipmentItem = checklist.find((i) => i.key === "required_equipment");
  const uniformOk = uniformItem ? uniformItem.status !== "unsatisfactory" : true;
  const equipmentOk = equipmentItem ? equipmentItem.status !== "unsatisfactory" : true;
  const overallResult = failedItems.length > 0 ? "action_required" : "satisfactory";
  const status = body.submitNow ? "submitted" : "draft";

  const createdActions: string[] = [];
  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO site_inspections (
         id, inspection_code, site_id, supervisor_id, shift_id, inspection_date, inspection_type,
         checklist_json, findings, uniform_compliant, equipment_compliant, photo_paths,
         overall_result, status, client_visible, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      inspId,
      inspCode,
      body.siteId,
      ctx.supervisorEmployeeId,
      body.shiftId || null,
      body.inspectionDate || new Date().toISOString().slice(0, 10),
      body.inspectionType || "routine",
      JSON.stringify(checklist),
      body.findings?.trim() || (failedItems.length ? `${failedItems.length} failed item(s)` : "All checklist items satisfactory"),
      uniformOk ? 1 : 0,
      equipmentOk ? 1 : 0,
      JSON.stringify(body.photoPaths || []),
      overallResult,
      status,
      status === "submitted" ? 1 : 0,
      nowIso(),
    );

    if (status === "submitted" && (failedItems.length > 0 || body.createCorrectiveActions)) {
      const itemsToCreate =
        failedItems.length > 0
          ? failedItems
          : [{ key: "general", label: "Site inspection finding", remarks: body.findings || "Requires remediation" }];
      for (const fi of itemsToCreate) {
        const caId = id("ca_");
        createdActions.push(caId);
        await db.prepare(
          `INSERT INTO corrective_actions (id, action_code, source_type, source_id, site_id, issue, priority, status)
           VALUES (?, ?, 'inspection', ?, ?, ?, 'high', 'open')`,
        ).run(
          caId,
          `CA-${id("").slice(0, 6).toUpperCase()}`,
          inspId,
          body.siteId,
          `${fi.label}: ${fi.remarks || body.findings || "Unsatisfactory inspection observation"}`,
        );
      }
    }

    if (status === "submitted" && body.requestId) {
      await db.prepare(`UPDATE client_inspection_requests SET status = 'completed', inspection_id = ? WHERE id = ? AND site_id = ?`).run(
        inspId,
        body.requestId,
        body.siteId,
      );
    }
  })();

  if (status === "submitted") {
    await notifyRole("operations_manager", {
      title: `Site inspection submitted (${inspCode})`,
      body: `${overallResult === "action_required" ? `${failedItems.length} failed item(s) raised corrective actions.` : "Inspection satisfactory."}`,
      category: "operations",
      meta: { inspectionId: inspId, siteId: body.siteId },
    }, c.get("supervisorCtx").user.organization_id);
  }

  await auditExtended({
    actorUserId: ctx.user.id,
    action: status === "submitted" ? "supervisor_inspection_submitted" : "supervisor_inspection_draft_created",
    entityType: "site_inspection",
    entityId: inspId,
    newValue: { siteId: body.siteId, overallResult, correctiveActionCount: createdActions.length },
  });

  return c.json({ id: inspId, inspection_code: inspCode, status, correctiveActionIds: createdActions }, 201);
});

supervisorOperationRoutes.get("/inspections/:id", requireSupervisorPerm("supervisor.patrols.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const insp = await db
    .prepare(
      `SELECT si.*, s.name as site_name, e.full_name as supervisor_name
       FROM site_inspections si
       JOIN client_sites s ON s.id = si.site_id
       LEFT JOIN employees e ON e.id = si.supervisor_id
       WHERE si.id = ?`,
    )
    .get(c.req.param("id")) as any;
  if (!insp) return c.json({ error: "Inspection not found" }, 404);
  if (!assertSiteInScope(ctx, insp.site_id)) return c.json({ error: "Forbidden" }, 403);
  return c.json({
    inspection: {
      ...insp,
      checklist: JSON.parse(insp.checklist_json || "[]"),
      photos: JSON.parse(insp.photo_paths || "[]"),
    },
  });
});

supervisorOperationRoutes.post(
  "/inspections/:id/submit",
  requireSupervisorPerm("supervisor.inspections.submit"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const inspId = c.req.param("id");
    const insp = await db.prepare(`SELECT * FROM site_inspections WHERE id = ?`).get(inspId) as any;
    if (!insp) return c.json({ error: "Inspection not found" }, 404);
    if (!assertSiteInScope(ctx, insp.site_id)) return c.json({ error: "Forbidden" }, 403);
    if (insp.status === "submitted") return c.json({ error: "Inspection already submitted" }, 409);

    const checklist = JSON.parse(insp.checklist_json || "[]") as any[];
    const failedItems = checklist.filter((i) => i.status === "unsatisfactory");

    await db.transaction(async () => {
      await db.prepare(`UPDATE site_inspections SET status = 'submitted', client_visible = 1 WHERE id = ?`).run(inspId);
      for (const fi of failedItems) {
        await db.prepare(
          `INSERT INTO corrective_actions (id, action_code, source_type, source_id, site_id, issue, priority, status)
           VALUES (?, ?, 'inspection', ?, ?, ?, 'high', 'open')`,
        ).run(
          id("ca_"),
          `CA-${id("").slice(0, 6).toUpperCase()}`,
          inspId,
          insp.site_id,
          `${fi.label}: ${fi.remarks || insp.findings}`,
        );
      }
    })();

    await notifyRole("operations_manager", {
      title: `Site inspection submitted (${insp.inspection_code || inspId})`,
      body: insp.findings,
      category: "operations",
      meta: { inspectionId: inspId, siteId: insp.site_id },
    }, c.get("supervisorCtx").user.organization_id);

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "supervisor_inspection_submitted",
      entityType: "site_inspection",
      entityId: inspId,
    });

    return c.json({ ok: true, status: "submitted" });
  },
);

supervisorOperationRoutes.get("/corrective-actions", requireSupervisorPerm("supervisor.patrols.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) return c.json({ error: "Forbidden" }, 403);
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ actions: [] });
  const { clause, params } = sqlInClause(scopedSites);

  const actions = await db
    .prepare(
      `SELECT ca.*, s.name as site_name, e.full_name as assigned_name
       FROM corrective_actions ca
       JOIN client_sites s ON s.id = ca.site_id
       LEFT JOIN employees e ON e.id = ca.assigned_to
       WHERE ca.site_id IN ${clause}
       ORDER BY ca.created_at DESC LIMIT 60`,
    )
    .all(...params);
  return c.json({ actions });
});

supervisorOperationRoutes.post(
  "/corrective-actions/:id/update",
  requireSupervisorPerm("supervisor.corrective_actions.update"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const caId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as {
      status?: "in_progress" | "pending_verification" | "verified_closed";
      evidenceNotes?: string;
      resolutionNotes?: string;
    };

    const ca = await db.prepare(`SELECT * FROM corrective_actions WHERE id = ?`).get(caId) as any;
    if (!ca) return c.json({ error: "Corrective action not found" }, 404);
    if (!assertSiteInScope(ctx, ca.site_id)) return c.json({ error: "Forbidden" }, 403);

    // Prevent field_supervisor from closing corrective action directly without admin verification
    if (body.status === "verified_closed" && !ctx.isOpsOrAdmin) {
      return c.json(
        { error: "Forbidden: final closure of corrective actions requires Admin/Operations verification" },
        403,
      );
    }

    const nextStatus = body.status || "pending_verification";
    await db.prepare(
      `UPDATE corrective_actions
       SET status = ?, evidence_notes = COALESCE(?, evidence_notes), resolution_notes = COALESCE(?, resolution_notes)
       WHERE id = ?`,
    ).run(nextStatus, body.evidenceNotes || null, body.resolutionNotes || null, caId);

    await notifyRole("operations_manager", {
      title: `Corrective action updated (${ca.action_code})`,
      body: `Status: ${nextStatus} — ${body.resolutionNotes || body.evidenceNotes || ca.issue}`,
      category: "operations",
      meta: { correctiveActionId: caId, siteId: ca.site_id },
    }, c.get("supervisorCtx").user.organization_id);

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "supervisor_corrective_action_updated",
      entityType: "corrective_action",
      entityId: caId,
      previousValue: { status: ca.status },
      newValue: { status: nextStatus },
    });

    return c.json({ ok: true, status: nextStatus });
  },
);
