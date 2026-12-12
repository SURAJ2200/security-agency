import { validateManualAttendance } from "../services/attendance-integrity.js";
import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const operationsAdminRoutes = new Hono();

operationsAdminRoutes.use("*", requireAuth, requireAdmin);

// --- Field Operations ---
operationsAdminRoutes.get("/supervisors", requirePermission("operations", "view"), async (c) => {
  const supervisors = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.phone, e.status, b.name as branch_name,
         (SELECT COUNT(DISTINCT d.site_id) FROM deployments d WHERE d.supervisor_id = e.id AND d.status = 'active') as assigned_sites,
         (SELECT COUNT(*) FROM site_inspections si WHERE si.supervisor_id = e.id) as total_inspections
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE lower(e.designation) LIKE '%supervisor%' AND e.status = 'active'
       ORDER BY e.full_name`,
    )
    .all();
  return c.json({ supervisors });
});

operationsAdminRoutes.get("/checkpoints", requirePermission("operations", "view"), async (c) => {
  const checkpoints = await db
    .prepare(
      `SELECT pc.*, s.name as site_name
       FROM patrol_checkpoints pc
       JOIN client_sites s ON s.id = pc.site_id
       ORDER BY s.name, pc.name`,
    )
    .all();
  return c.json({ checkpoints });
});

operationsAdminRoutes.post("/checkpoints", requirePermission("operations", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { siteId: string; name: string; qrToken?: string };
  if (!body.siteId || !body.name) return c.json({ error: "siteId and name required" }, 400);
  const cpId = id("cp_");
  const qr = body.qrToken?.trim() || `CP-${id("").slice(0, 8).toUpperCase()}`;
  await db.prepare(`INSERT INTO patrol_checkpoints (id, site_id, name, qr_token) VALUES (?, ?, ?, ?)`).run(
    cpId,
    body.siteId,
    body.name,
    qr,
  );
  return c.json({ id: cpId, qrToken: qr }, 201);
});

operationsAdminRoutes.get("/patrols", requirePermission("operations", "view"), async (c) => {
  const logs = await db
    .prepare(
      `SELECT pl.*, pc.name as checkpoint_name, s.name as site_name, e.full_name as guard_name
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       JOIN client_sites s ON s.id = pc.site_id
       JOIN employees e ON e.id = pl.employee_id
       ORDER BY pl.scanned_at DESC LIMIT 100`,
    )
    .all();
  return c.json({ logs });
});

operationsAdminRoutes.get("/inspections", requirePermission("operations", "view"), async (c) => {
  const inspections = await db
    .prepare(
      `SELECT si.*, si.uniform_compliant as uniform_ok, si.equipment_compliant as equipment_ok,
              si.findings as notes, si.created_at as inspected_at,
              s.name as site_name, e.full_name as supervisor_name
       FROM site_inspections si
       JOIN client_sites s ON s.id = si.site_id
       LEFT JOIN employees e ON e.id = si.supervisor_id
       ORDER BY si.created_at DESC`,
    )
    .all();
  return c.json({ inspections });
});

operationsAdminRoutes.post("/inspections", requirePermission("operations", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    siteId: string;
    supervisorId?: string;
    uniformOk?: boolean;
    equipmentOk?: boolean;
    notes?: string;
    generateCorrectiveAction?: boolean;
    issueText?: string;
  };
  if (!body.siteId) return c.json({ error: "siteId required" }, 400);

  const fallbackSup =
    body.supervisorId ||
    (await db.prepare(`SELECT id FROM employees LIMIT 1`).get() as { id: string } | undefined)?.id ||
    user.employee_id;
  if (!fallbackSup) return c.json({ error: "supervisorId required" }, 400);

  const inspId = id("insp_");
  let actionId: string | null = null;
  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO site_inspections (id, site_id, supervisor_id, findings, uniform_compliant, equipment_compliant, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      inspId,
      body.siteId,
      fallbackSup,
      body.notes || "Routine site inspection",
      body.uniformOk === false ? 0 : 1,
      body.equipmentOk === false ? 0 : 1,
      nowIso(),
    );

    if (body.generateCorrectiveAction || body.uniformOk === false || body.equipmentOk === false) {
      actionId = id("ca_");
      const code = `CA-${id("").slice(0, 6).toUpperCase()}`;
      await db.prepare(
        `INSERT INTO corrective_actions (id, action_code, source_type, source_id, site_id, issue, priority, status)
         VALUES (?, ?, 'inspection', ?, ?, ?, 'high', 'open')`,
      ).run(
        actionId,
        code,
        inspId,
        body.siteId,
        body.issueText || body.notes || "Inspection compliance finding requires remediation",
      );
    }
  })();

  return c.json({ id: inspId, correctiveActionId: actionId }, 201);
});

operationsAdminRoutes.get("/corrective-actions", requirePermission("operations", "view"), async (c) => {
  const actions = await db
    .prepare(
      `SELECT ca.*, s.name as site_name, e.full_name as assigned_name
       FROM corrective_actions ca
       LEFT JOIN client_sites s ON s.id = ca.site_id
       LEFT JOIN employees e ON e.id = ca.assigned_to
       ORDER BY ca.created_at DESC`,
    )
    .all();
  return c.json({ actions });
});

operationsAdminRoutes.post("/corrective-actions/:id/close", requirePermission("operations", "approve"), async (c) => {
  const user = c.get("user");
  const { resolutionNotes } = (await c.req.json().catch(() => ({}))) as { resolutionNotes?: string };
  await db.prepare(
    `UPDATE corrective_actions SET status = 'verified_closed', resolution_notes = ?, verified_by = ? WHERE id = ?`,
  ).run(resolutionNotes ?? "Verified and closed", user.id, c.req.param("id"));
  return c.json({ ok: true });
});

// --- Incidents, Emergencies, Complaints, Tickets, Escalation Rules ---
operationsAdminRoutes.get("/incidents", requirePermission("incidents", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT i.*, s.name as site_name, u.full_name as reporter_name
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       LEFT JOIN users u ON u.id = i.reporter_user_id
       ORDER BY i.created_at DESC`,
    )
    .all();
  return c.json({ incidents: rows });
});

operationsAdminRoutes.post("/incidents/:id/status", requirePermission("incidents", "edit"), async (c) => {
  const user = c.get("user");
  const incId = c.req.param("id");
  const { status, resolution } = (await c.req.json().catch(() => ({}))) as {
    status: string;
    resolution?: string;
  };
  await db.prepare(
    `UPDATE incidents SET status = ?, resolution_notes = COALESCE(?, resolution_notes), updated_at = ? WHERE id = ?`,
  ).run(status, resolution ?? null, nowIso(), incId);
  await auditExtended({
    actorUserId: user.id,
    action: `incident_${status}`,
    entityType: "incident",
    entityId: incId,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true });
});

operationsAdminRoutes.get("/emergencies", requirePermission("incidents", "view"), async (c) => {
  const emergencies = await db
    .prepare(
      `SELECT i.*, s.name as site_name
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       WHERE i.is_emergency = 1
       ORDER BY i.created_at DESC`,
    )
    .all();
  const deliveries = await db
    .prepare(
      `SELECT nd.* FROM notification_deliveries nd
       ORDER BY nd.created_at DESC LIMIT 50`,
    )
    .all();
  return c.json({
    emergencies,
    deliveries,
    notice: "Delivery statuses reflect actual adapter execution (development adapter or live gateway). No unverified external dispatch claims are made.",
  });
});

operationsAdminRoutes.get("/complaints", requirePermission("incidents", "view"), async (c) => {
  const complaints = await db
    .prepare(
      `SELECT cmp.*, cl.name as client_name, s.name as site_name
       FROM complaints cmp
       JOIN clients cl ON cl.id = cmp.client_id
       LEFT JOIN client_sites s ON s.id = cmp.site_id
       ORDER BY cmp.created_at DESC`,
    )
    .all();
  return c.json({ complaints });
});

operationsAdminRoutes.post("/complaints/:id/resolve", requirePermission("incidents", "edit"), async (c) => {
  await db.prepare(`UPDATE complaints SET status = 'resolved' WHERE id = ?`).run(c.req.param("id"));
  return c.json({ ok: true });
});

operationsAdminRoutes.get("/tickets", requirePermission("incidents", "view"), async (c) => {
  const tickets = await db
    .prepare(
      `SELECT t.*, cl.name as client_name, u.full_name as requester_name
       FROM support_tickets t
       JOIN clients cl ON cl.id = t.client_id
       LEFT JOIN users u ON u.id = t.raised_by
       ORDER BY t.created_at DESC`,
    )
    .all();
  return c.json({ tickets });
});

operationsAdminRoutes.post("/tickets/:id/reply", requirePermission("incidents", "edit"), async (c) => {
  const user = c.get("user");
  const ticketId = c.req.param("id");
  const { message, closeTicket } = (await c.req.json().catch(() => ({}))) as {
    message: string;
    closeTicket?: boolean;
  };
  if (!message?.trim()) return c.json({ error: "message is required" }, 400);
  await db.prepare(
    `INSERT INTO ticket_messages (id, ticket_id, sender_user_id, message) VALUES (?, ?, ?, ?)`,
  ).run(id("tmsg_"), ticketId, user.id, message.trim());
  if (closeTicket) {
    await db.prepare(`UPDATE support_tickets SET status = 'closed' WHERE id = ?`).run(ticketId);
  }
  return c.json({ ok: true }, 201);
});

operationsAdminRoutes.get("/escalation-rules", requirePermission("incidents", "view"), async (c) => {
  return c.json({ rules: await db.prepare(`SELECT * FROM escalation_rules ORDER BY severity`).all() });
});

operationsAdminRoutes.post("/escalation-rules", requirePermission("incidents", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    eventType: string;
    severity: string;
    responsibleRole: string;
    responseDeadlineMinutes: number;
    escalationTargetRole: string;
  };
  if (!body.eventType || !body.severity || !body.responsibleRole || !body.escalationTargetRole) {
    return c.json({ error: "All fields are required" }, 400);
  }
  const rId = id("esc_");
  await db.prepare(
    `INSERT INTO escalation_rules (id, event_type, severity, responsible_role, response_deadline_minutes, escalation_target_role)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(rId, body.eventType, body.severity, body.responsibleRole, body.responseDeadlineMinutes ?? 30, body.escalationTargetRole);
  return c.json({ id: rId }, 201);
});

// --- Supervisor Site Assignments, Shift Changes, Manual Attendance & Daily Report Reviews ---
operationsAdminRoutes.get("/site-assignments", requirePermission("operations", "view"), async (_c) => {
  const assignments = await db
    .prepare(
      `SELECT ssa.*, e.employee_code, e.full_name as supervisor_name, s.name as site_name, s.site_code
       FROM supervisor_site_assignments ssa
       JOIN employees e ON e.id = ssa.supervisor_employee_id
       JOIN client_sites s ON s.id = ssa.site_id
       ORDER BY ssa.created_at DESC`,
    )
    .all();
  return _c.json({ assignments });
});

operationsAdminRoutes.post("/site-assignments", requirePermission("operations", "assign"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    supervisorEmployeeId: string;
    siteId: string;
    effectiveFrom?: string;
    effectiveTo?: string | null;
  };
  if (!body.supervisorEmployeeId || !body.siteId) {
    return c.json({ error: "supervisorEmployeeId and siteId are required" }, 400);
  }
  const aId = id("ssa_");
  await db.prepare(
    `INSERT INTO supervisor_site_assignments (id, supervisor_employee_id, site_id, effective_from, effective_to, status, assigned_by)
     VALUES (?, ?, ?, ?, ?, 'active', ?)
     ON CONFLICT(supervisor_employee_id, site_id) DO UPDATE SET
       effective_from = excluded.effective_from,
       effective_to = excluded.effective_to,
       status = 'active',
       assigned_by = excluded.assigned_by,
       updated_at = datetime('now')`,
  ).run(
    aId,
    body.supervisorEmployeeId,
    body.siteId,
    body.effectiveFrom || new Date().toISOString().slice(0, 10),
    body.effectiveTo || null,
    user.id,
  );
  await db.prepare(`UPDATE client_sites SET supervisor_id = ? WHERE id = ?`).run(body.supervisorEmployeeId, body.siteId);
  await auditExtended({
    actorUserId: user.id,
    action: "supervisor_site_assigned",
    entityType: "supervisor_site_assignment",
    entityId: aId,
    newValue: { supervisorEmployeeId: body.supervisorEmployeeId, siteId: body.siteId },
  });
  return c.json({ id: aId, status: "active" }, 201);
});

operationsAdminRoutes.post("/site-assignments/:id/revoke", requirePermission("operations", "assign"), async (c) => {
  const user = c.get("user");
  const aId = c.req.param("id");
  const row = await db.prepare(`SELECT * FROM supervisor_site_assignments WHERE id = ?`).get(aId) as
    | { id: string; supervisor_employee_id: string; site_id: string }
    | undefined;
  if (!row) return c.json({ error: "Assignment not found" }, 404);
  await db.prepare(`UPDATE supervisor_site_assignments SET status = 'revoked', effective_to = date('now'), updated_at = datetime('now') WHERE id = ?`).run(
    aId,
  );
  await auditExtended({
    actorUserId: user.id,
    action: "supervisor_site_revoked",
    entityType: "supervisor_site_assignment",
    entityId: aId,
    newValue: { supervisorEmployeeId: row.supervisor_employee_id, siteId: row.site_id, status: "revoked" },
  });
  return c.json({ ok: true, status: "revoked" });
});

operationsAdminRoutes.get("/daily-reports", requirePermission("operations", "view"), async (_c) => {
  const reports = await db
    .prepare(
      `SELECT dsr.*, s.name as site_name, u.full_name as supervisor_name
       FROM daily_site_reports dsr
       JOIN client_sites s ON s.id = dsr.site_id
       JOIN users u ON u.id = dsr.supervisor_user_id
       ORDER BY dsr.report_date DESC, dsr.created_at DESC`,
    )
    .all();
  return _c.json({ reports });
});

operationsAdminRoutes.post("/daily-reports/:id/review", requirePermission("operations", "approve"), async (c) => {
  const user = c.get("user");
  const reportId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    decision: "accepted" | "returned_for_correction";
    reviewNotes?: string;
  };
  if (!["accepted", "returned_for_correction"].includes(body.decision)) {
    return c.json({ error: "decision must be accepted or returned_for_correction" }, 400);
  }
  const rep = await db.prepare(`SELECT * FROM daily_site_reports WHERE id = ?`).get(reportId) as any;
  if (!rep) return c.json({ error: "Daily report not found" }, 404);

  const now = nowIso();
  await db.prepare(
    `UPDATE daily_site_reports SET status = ?, reviewed_by = ?, reviewed_at = ?, review_notes = ?, updated_at = ? WHERE id = ?`,
  ).run(body.decision, user.id, now, body.reviewNotes || null, now, reportId);

  await db.prepare(
    `INSERT INTO notifications (id, user_id, title, body, category, meta)
     VALUES (?, ?, ?, ?, 'report', ?)`,
  ).run(
    id("not_"),
    rep.supervisor_user_id,
    `Daily report ${body.decision === "accepted" ? "accepted" : "returned for correction"}`,
    `${rep.report_code}: ${body.reviewNotes || body.decision}`,
    JSON.stringify({ reportId, status: body.decision }),
  );
  await auditExtended({
    actorUserId: user.id,
    action: `daily_report_${body.decision}`,
    entityType: "daily_site_report",
    entityId: reportId,
    reason: body.reviewNotes,
  });
  return c.json({ ok: true, status: body.decision });
});

operationsAdminRoutes.get("/manual-attendance", requirePermission("attendance", "view"), async (_c) => {
  const requests = await db
    .prepare(
      `SELECT amr.*, e.full_name, e.employee_code, s.name as site_name
       FROM attendance_manual_requests amr
       JOIN employees e ON e.id = amr.employee_id
       JOIN client_sites s ON s.id = amr.site_id
       ORDER BY amr.created_at DESC`,
    )
    .all();
  return _c.json({ requests });
});

operationsAdminRoutes.post("/manual-attendance/:id/review", requirePermission("attendance", "approve"), async (c) => {
  const user = c.get("user");
  const reqId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { status: "approved" | "rejected"; notes?: string };
  const row = await db.prepare(`SELECT * FROM attendance_manual_requests WHERE id = ?`).get(reqId) as any;
  if (!row) return c.json({ error: "Manual request not found" }, 404);
  if (row.status !== "pending") return c.json({ error: "Already reviewed" }, 409);

  if (!["approved", "rejected"].includes(body.status)) {
    return c.json({ error: "Invalid review status" }, 400);
  }

  let validationError: string | undefined;
  let attId: string | null = null;
  const applied = await db.transaction(async () => {
    const locked = await db.prepare(`
      SELECT amr.id
      FROM attendance_manual_requests amr
      JOIN employees e ON e.id = amr.employee_id
      WHERE amr.id = ?
        AND e.organization_id = ?
        AND amr.status = 'pending'
      FOR UPDATE OF amr
    `).get(reqId, user.organization_id);

    if (!locked) return false;

    await db.prepare(`
      SELECT id FROM employees WHERE id = ? FOR UPDATE
    `).get(row.employee_id);

    if (body.status === "approved") {
      const validation = await validateManualAttendance(
        row.employee_id, row.site_id, row.type,
        row.reported_at, user.organization_id
      );

      if (validation.error) {
        validationError = validation.error;
        return false;
      }

      attId = id("att_");
      await db.prepare(
        `INSERT INTO attendance (
           id, employee_id, site_id, shift_id, type, recorded_at, server_validated, validation_status,
           source, manual_reason, entered_by, verified_by, verified_at, notes, check_in_id
         ) VALUES (?, ?, ?, ?, ?, ?, 1, 'validated', 'supervisor_manual_approved', ?, ?, ?, ?, ?, ?)`,
      ).run(
        attId,
        row.employee_id,
        row.site_id,
        row.shift_id,
        row.type,
        row.reported_at,
        row.reason,
        row.requested_by,
        user.id,
        nowIso(),
        row.notes,
        validation.checkInId ?? null,
      );
    }
    await db.prepare(
      `UPDATE attendance_manual_requests SET status = ?, reviewed_by = ?, reviewed_at = ?, review_notes = ?, attendance_id = ? WHERE id = ?`,
    ).run(body.status, user.id, nowIso(), body.notes || null, attId, reqId);
    return true;
  })();

  if (!applied) {
    return c.json({ error: validationError || "Request already reviewed or outside authorized organization" }, 409);
  }

  return c.json({ ok: true, status: body.status, attendanceId: attId });
});

operationsAdminRoutes.post("/shift-changes/:id/review", requirePermission("rosters", "edit"), async (c) => {
  const user = c.get("user");
  const reqId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { status: "approved" | "rejected"; notes?: string };
  const scr = await db.prepare(`SELECT * FROM shift_change_requests WHERE id = ?`).get(reqId) as any;
  if (!scr) return c.json({ error: "Shift change request not found" }, 404);
  if (scr.status !== "pending") return c.json({ error: "Already reviewed" }, 409);

  await db.transaction(async () => {
    await db.prepare(
      `UPDATE shift_change_requests SET status = ?, reviewed_by = ?, reviewed_at = ?, review_notes = ? WHERE id = ?`,
    ).run(body.status, user.id, nowIso(), body.notes || null, reqId);

    if (body.status === "approved") {
      await db.prepare(
        `UPDATE shifts
         SET employee_id = COALESCE(?, employee_id),
             start_time = COALESCE(?, start_time),
             end_time = COALESCE(?, end_time),
             uncovered = CASE WHEN COALESCE(?, employee_id) IS NULL THEN 1 ELSE 0 END
         WHERE id = ?`,
      ).run(scr.new_employee_id, scr.requested_start_time, scr.requested_end_time, scr.new_employee_id, scr.shift_id);
    }
  })();

  return c.json({ ok: true, status: body.status });
});
