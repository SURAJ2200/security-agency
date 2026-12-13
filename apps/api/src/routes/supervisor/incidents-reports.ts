import { Hono } from "hono";
import { incidentSchema, supervisorDailyReportSchema } from "@sentricore/shared";
import { db, id, nowIso } from "../../db/index.js";
import {
  assertSiteInScope,
  requireSupervisorPerm,
  sqlInClause,
} from "../../middleware/supervisor-scope.js";
import { auditExtended } from "../../services/audit.js";
import { notify, notifyRole } from "../../services/notifications.js";
import { computeSiteOperationalMetrics, resolveSiteScopeIds } from "./helpers.js";

export const supervisorIncidentReportRoutes = new Hono();

// ─── MODULE 09: INCIDENT REPORTS & EMERGENCY ACKNOWLEDGEMENTS ─────────────────

supervisorIncidentReportRoutes.get("/incidents", requireSupervisorPerm("supervisor.incidents.update"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) return c.json({ error: "Forbidden" }, 403);
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ incidents: [], emergencies: [] });

  const { clause, params } = sqlInClause(scopedSites);
  const incidents = await db
    .prepare(
      `SELECT i.*, s.name as site_name,
              u.full_name as reporter_name, u.phone as reporter_phone, u.role as reporter_role,
              ack.full_name as acknowledged_by_name,
              resp.full_name as responder_name
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       LEFT JOIN users u ON u.id = i.reporter_user_id
       LEFT JOIN users ack ON ack.id = i.acknowledged_by
       LEFT JOIN users resp ON resp.id = i.assigned_responder
       WHERE i.site_id IN ${clause}
       ORDER BY i.is_emergency DESC, i.created_at DESC LIMIT 80`,
    )
    .all(...params) as any[];

  return c.json({
    incidents: incidents.map((i) => ({ ...i, evidence: JSON.parse(i.evidence_paths || "[]") })),
    emergencies: incidents.filter((i) => i.is_emergency === 1),
  });
});

supervisorIncidentReportRoutes.post("/incidents", requireSupervisorPerm("supervisor.incidents.create"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const raw = (await c.req.json().catch(() => ({}))) as any;
  const parsed = incidentSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  if (!assertSiteInScope(ctx, parsed.data.siteId)) {
    return c.json({ error: "Forbidden: site outside assigned supervisor scope" }, 403);
  }

  const rowId = id("inc_");
  const code = `INC-${id("").slice(0, 8).toUpperCase()}`;
  const now = nowIso();
  await db.prepare(
    `INSERT INTO incidents (
       id, incident_code, site_id, reporter_user_id, category, severity, description,
       occurrence_at, immediate_action, employee_id, evidence_paths,
       status, is_emergency, assigned_responder, delivery_status, client_visible, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', ?, ?, 'queued', 1, ?, ?)`,
  ).run(
    rowId,
    code,
    parsed.data.siteId,
    ctx.user.id,
    parsed.data.category,
    parsed.data.severity,
    parsed.data.description,
    raw.occurrenceAt || now,
    raw.immediateAction || null,
    raw.employeeId || null,
    JSON.stringify(Array.isArray(raw.evidencePaths) ? raw.evidencePaths : []),
    parsed.data.isEmergency ? 1 : 0,
    ctx.user.id,
    now,
    now,
  );

  await notifyRole("operations_manager", {
    title: parsed.data.isEmergency ? `EMERGENCY ${code}` : `Supervisor incident report ${code}`,
    body: `${parsed.data.category} (${parsed.data.severity}): ${parsed.data.description}`,
    category: "incident",
    meta: { id: rowId, siteId: parsed.data.siteId, emergency: parsed.data.isEmergency },
    channels: parsed.data.isEmergency ? ["in_app", "email", "sms", "whatsapp"] : ["in_app", "email"],
  }, c.get("supervisorCtx").user.organization_id);

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_incident_created",
    entityType: "incident",
    entityId: rowId,
    newValue: { code, siteId: parsed.data.siteId, severity: parsed.data.severity },
  });

  return c.json(
    {
      id: rowId,
      incident_code: code,
      status: "reported",
      delivery_status: "queued",
      disclaimer:
        "RajCommando notifications alert designated Operations Managers. This system does not automatically contact public emergency services — dial 112 in India for immediate emergency response.",
    },
    201,
  );
});

supervisorIncidentReportRoutes.get("/incidents/:id", requireSupervisorPerm("supervisor.incidents.update"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const inc = await db
    .prepare(
      `SELECT i.*, s.name as site_name, u.full_name as reporter_name, u.phone as reporter_phone
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       LEFT JOIN users u ON u.id = i.reporter_user_id
       WHERE i.id = ?`,
    )
    .get(c.req.param("id")) as any;
  if (!inc) return c.json({ error: "Incident not found" }, 404);
  if (!assertSiteInScope(ctx, inc.site_id)) return c.json({ error: "Forbidden" }, 403);

  const updates = await db
    .prepare(
      `SELECT iu.*, u.full_name as author_name, u.role as author_role
       FROM incident_updates iu
       JOIN users u ON u.id = iu.author_user_id
       WHERE iu.incident_id = ?
       ORDER BY iu.created_at ASC`,
    )
    .all(inc.id);

  const acknowledgements = await db
    .prepare(
      `SELECT ea.*, u.full_name as user_name, u.role as user_role
       FROM emergency_acknowledgements ea
       JOIN users u ON u.id = ea.user_id
       WHERE ea.incident_id = ?
       ORDER BY ea.acknowledged_at DESC`,
    )
    .all(inc.id);

  return c.json({
    incident: { ...inc, evidence: JSON.parse(inc.evidence_paths || "[]") },
    updates,
    acknowledgements,
  });
});

supervisorIncidentReportRoutes.post("/incidents/:id/acknowledge", requireSupervisorPerm("supervisor.incidents.update"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const incId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { notes?: string };
  const inc = await db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(incId) as any;
  if (!inc) return c.json({ error: "Incident not found" }, 404);
  if (!assertSiteInScope(ctx, inc.site_id)) return c.json({ error: "Forbidden" }, 403);

  const now = nowIso();
  await db.transaction(async () => {
    await db.prepare(
      `UPDATE incidents
       SET acknowledged_by = COALESCE(acknowledged_by, ?), acknowledged_at = COALESCE(acknowledged_at, ?),
           status = CASE WHEN status = 'reported' THEN 'investigating' ELSE status END,
           assigned_responder = COALESCE(assigned_responder, ?),
           updated_at = ?
       WHERE id = ?`,
    ).run(ctx.user.id, now, ctx.user.id, now, incId);

    await db.prepare(
      `INSERT INTO incident_updates (id, incident_id, author_user_id, update_type, notes, is_client_visible)
       VALUES (?, ?, ?, 'acknowledgement', ?, 1)`,
    ).run(id("incu_"), incId, ctx.user.id, body.notes?.trim() || "Incident acknowledged by field supervisor");
  })();

  if (inc.reporter_user_id && inc.reporter_user_id !== ctx.user.id) {
    await notify({
      userId: inc.reporter_user_id,
      title: `Incident acknowledged (${inc.incident_code})`,
      body: body.notes?.trim() || "Your supervisor acknowledged this incident report.",
      category: "incident",
      meta: { incidentId: incId },
    });
  }

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_incident_acknowledged",
    entityType: "incident",
    entityId: incId,
  });

  return c.json({ ok: true, acknowledgedAt: now });
});

supervisorIncidentReportRoutes.post("/incidents/:id/updates", requireSupervisorPerm("supervisor.incidents.update"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const incId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    notes: string;
    evidencePath?: string;
    status?: "investigating" | "resolution_recommended" | "closed";
    isClientVisible?: boolean;
  };
  if (!body.notes?.trim()) return c.json({ error: "Update notes are required" }, 400);

  const inc = await db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(incId) as any;
  if (!inc) return c.json({ error: "Incident not found" }, 404);
  if (!assertSiteInScope(ctx, inc.site_id)) return c.json({ error: "Forbidden" }, 403);

  if (body.status === "closed" && !ctx.permissions.includes("supervisor.incidents.close_final")) {
    return c.json(
      { error: "Forbidden: closing incidents requires explicit permission. Submit resolution_recommended instead." },
      403,
    );
  }

  const now = nowIso();
  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO incident_updates (id, incident_id, author_user_id, update_type, notes, evidence_path, is_client_visible)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id("incu_"),
      incId,
      ctx.user.id,
      body.status === "resolution_recommended" ? "resolution_recommendation" : "update",
      body.notes.trim(),
      body.evidencePath || null,
      body.isClientVisible ? 1 : 0,
    );

    if (body.evidencePath) {
      const prevPaths = JSON.parse(inc.evidence_paths || "[]") as string[];
      prevPaths.push(body.evidencePath);
      await db.prepare(`UPDATE incidents SET evidence_paths = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify(prevPaths),
        now,
        incId,
      );
    }

    if (body.status === "resolution_recommended") {
      await db.prepare(`UPDATE incidents SET resolution_notes = ?, status = 'investigating', updated_at = ? WHERE id = ?`).run(
        body.notes.trim(),
        now,
        incId,
      );
      await notifyRole("operations_manager", {
        title: `Incident resolution recommended (${inc.incident_code})`,
        body: body.notes.trim(),
        category: "incident",
        meta: { incidentId: incId },
      }, c.get("supervisorCtx").user.organization_id);
    } else if (body.status === "closed") {
      await db.prepare(`UPDATE incidents SET status = 'closed', resolution_notes = ?, updated_at = ? WHERE id = ?`).run(
        body.notes.trim(),
        now,
        incId,
      );
    }
  })();

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_incident_updated",
    entityType: "incident",
    entityId: incId,
    newValue: { status: body.status || inc.status },
  });

  return c.json({ ok: true });
});

supervisorIncidentReportRoutes.post("/incidents/:id/escalate", requireSupervisorPerm("supervisor.incidents.escalate"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const incId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { reason?: string };
  const inc = await db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(incId) as any;
  if (!inc) return c.json({ error: "Incident not found" }, 404);
  if (!assertSiteInScope(ctx, inc.site_id)) return c.json({ error: "Forbidden" }, 403);

  const reason = body.reason?.trim() || "Escalated to Operations Desk by field supervisor";
  const now = nowIso();
  await db.transaction(async () => {
    await db.prepare(
      `UPDATE incidents SET escalated_to_ops = 1, escalated_at = ?, escalated_reason = ?, status = 'escalated', updated_at = ? WHERE id = ?`,
    ).run(now, reason, now, incId);
    await db.prepare(
      `INSERT INTO incident_updates (id, incident_id, author_user_id, update_type, notes, is_client_visible)
       VALUES (?, ?, ?, 'escalation', ?, 0)`,
    ).run(id("incu_"), incId, ctx.user.id, reason);
  })();

  await notifyRole("operations_manager", {
    title: `ESCALATED Incident (${inc.incident_code})`,
    body: reason,
    category: "incident",
    meta: { incidentId: incId, siteId: inc.site_id },
  }, c.get("supervisorCtx").user.organization_id);

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_incident_escalated",
    entityType: "incident",
    entityId: incId,
    reason,
  });

  return c.json({ ok: true, status: "escalated" });
});

supervisorIncidentReportRoutes.get("/emergencies", requireSupervisorPerm("supervisor.emergencies.acknowledge"), async (c) => {
  const ctx = c.get("supervisorCtx");
  if (ctx.authorizedSiteIds.length === 0) return c.json({ emergencies: [] });
  const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
  const emergencies = await db
    .prepare(
      `SELECT i.*, s.name as site_name, u.full_name as reporter_name, u.phone as reporter_phone,
              (SELECT acknowledged_at FROM emergency_acknowledgements ea WHERE ea.incident_id = i.id AND ea.user_id = ? LIMIT 1) as my_acknowledged_at
       FROM incidents i
       JOIN client_sites s ON s.id = i.site_id
       LEFT JOIN users u ON u.id = i.reporter_user_id
       WHERE i.site_id IN ${clause} AND i.is_emergency = 1
       ORDER BY i.created_at DESC LIMIT 40`,
    )
    .all(ctx.user.id, ...params);
  return c.json({
    emergencies,
    notice: "Alert status reflects real RajCommando notification queue records; call 112 (India) for emergency services.",
  });
});

supervisorIncidentReportRoutes.post(
  "/emergencies/:id/acknowledge",
  requireSupervisorPerm("supervisor.emergencies.acknowledge"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const incId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as { notes?: string };
    const inc = await db.prepare(`SELECT * FROM incidents WHERE id = ? AND is_emergency = 1`).get(incId) as any;
    if (!inc) return c.json({ error: "Emergency alert not found" }, 404);
    if (!assertSiteInScope(ctx, inc.site_id)) return c.json({ error: "Forbidden" }, 403);

    const now = nowIso();
    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO emergency_acknowledgements (id, incident_id, user_id, response_notes, acknowledged_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(incident_id, user_id) DO UPDATE SET response_notes = COALESCE(excluded.response_notes, emergency_acknowledgements.response_notes)`,
      ).run(id("emack_"), incId, ctx.user.id, body.notes?.trim() || "Emergency alert acknowledged", now);

      await db.prepare(
        `UPDATE incidents
         SET acknowledged_by = COALESCE(acknowledged_by, ?), acknowledged_at = COALESCE(acknowledged_at, ?),
             status = CASE WHEN status = 'reported' THEN 'investigating' ELSE status END, updated_at = ?
         WHERE id = ?`,
      ).run(ctx.user.id, now, now, incId);
    })();

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "supervisor_emergency_acknowledged",
      entityType: "incident",
      entityId: incId,
    });

    return c.json({ ok: true, acknowledgedAt: now });
  },
);

// ─── MODULE 10: DAILY OPERATIONAL REPORTS & EXPORTS ───────────────────────────

supervisorIncidentReportRoutes.get("/daily-reports/preview", requireSupervisorPerm("supervisor.reports.create"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  const reportDate = c.req.query("date") || new Date().toISOString().slice(0, 10);
  if (!siteId || !assertSiteInScope(ctx, siteId)) return c.json({ error: "Forbidden: valid assigned siteId required" }, 403);

  const metrics = await computeSiteOperationalMetrics([siteId], reportDate);
  const existing = await db
    .prepare(`SELECT * FROM daily_site_reports WHERE site_id = ? AND supervisor_user_id = ? AND report_date = ?`)
    .get(siteId, ctx.user.id, reportDate);

  return c.json({ siteId, reportDate, metrics, existingReport: existing || null });
});

supervisorIncidentReportRoutes.get("/daily-reports", requireSupervisorPerm("supervisor.reports.create"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) return c.json({ error: "Forbidden" }, 403);
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ reports: [] });

  const { clause, params } = sqlInClause(scopedSites);
  const reports = await db
    .prepare(
      `SELECT dsr.*, s.name as site_name, rev.full_name as reviewer_name
       FROM daily_site_reports dsr
       JOIN client_sites s ON s.id = dsr.site_id
       LEFT JOIN users rev ON rev.id = dsr.reviewed_by
       WHERE dsr.site_id IN ${clause}
       ORDER BY dsr.report_date DESC, dsr.created_at DESC LIMIT 60`,
    )
    .all(...params) as any[];

  return c.json({
    reports: reports.map((r) => ({
      ...r,
      metrics: JSON.parse(r.metrics_json || "{}"),
      photos: JSON.parse(r.photo_paths || "[]"),
    })),
  });
});

supervisorIncidentReportRoutes.post("/daily-reports", requireSupervisorPerm("supervisor.reports.create"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const parsed = supervisorDailyReportSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  if (!assertSiteInScope(ctx, parsed.data.siteId)) {
    return c.json({ error: "Forbidden: site outside assigned supervisor scope" }, 403);
  }

  const dup = await db
    .prepare(`SELECT id, status FROM daily_site_reports WHERE site_id = ? AND supervisor_user_id = ? AND report_date = ?`)
    .get(parsed.data.siteId, ctx.user.id, parsed.data.reportDate) as { id: string; status: string } | undefined;
  if (dup) {
    return c.json({ error: "A daily report already exists for this site and date", existingReportId: dup.id, status: dup.status }, 409);
  }

  const metrics = await computeSiteOperationalMetrics([parsed.data.siteId], parsed.data.reportDate);
  const reportId = id("dsr_");
  const reportCode = `DSR-${parsed.data.reportDate.replace(/-/g, "")}-${id("").slice(0, 4).toUpperCase()}`;

  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO daily_site_reports (
         id, report_code, site_id, supervisor_employee_id, supervisor_user_id, report_date,
         metrics_json, observations, problems, actions_taken, equipment_issues,
         manpower_requirements, instructions, recommendations, pending_followup, photo_paths, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')`,
    ).run(
      reportId,
      reportCode,
      parsed.data.siteId,
      ctx.supervisorEmployeeId,
      ctx.user.id,
      parsed.data.reportDate,
      JSON.stringify(metrics),
      parsed.data.observations,
      parsed.data.problems,
      parsed.data.actionsTaken,
      parsed.data.equipmentIssues,
      parsed.data.manpowerRequirements,
      parsed.data.instructions,
      parsed.data.recommendations,
      parsed.data.pendingFollowup,
      JSON.stringify(parsed.data.photoPaths),
    );

    await db.prepare(
      `INSERT INTO daily_site_report_versions (id, report_id, version_number, snapshot_json, status, actor_user_id)
       VALUES (?, ?, 1, ?, 'draft', ?)`,
    ).run(id("dsrv_"), reportId, JSON.stringify({ ...parsed.data, metrics }), ctx.user.id);
  })();

  return c.json({ id: reportId, report_code: reportCode, status: "draft", metrics }, 201);
});

supervisorIncidentReportRoutes.patch("/daily-reports/:id", requireSupervisorPerm("supervisor.reports.create"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const reportId = c.req.param("id");
  const existing = await db.prepare(`SELECT * FROM daily_site_reports WHERE id = ?`).get(reportId) as any;
  if (!existing) return c.json({ error: "Daily report not found" }, 404);
  if (!assertSiteInScope(ctx, existing.site_id)) return c.json({ error: "Forbidden" }, 403);
  if (!["draft", "returned_for_correction"].includes(existing.status)) {
    return c.json({ error: "Submitted/accepted reports cannot be edited directly" }, 409);
  }

  const body = (await c.req.json().catch(() => ({}))) as any;
  const freshMetrics = await computeSiteOperationalMetrics([existing.site_id], existing.report_date);
  const verCount = (
    await db.prepare(`SELECT COUNT(*) as c FROM daily_site_report_versions WHERE report_id = ?`).get(reportId) as { c: number }
  ).c;

  await db.transaction(async () => {
    await db.prepare(
      `UPDATE daily_site_reports
       SET metrics_json = ?, observations = COALESCE(?, observations), problems = COALESCE(?, problems),
           actions_taken = COALESCE(?, actions_taken), equipment_issues = COALESCE(?, equipment_issues),
           manpower_requirements = COALESCE(?, manpower_requirements), instructions = COALESCE(?, instructions),
           recommendations = COALESCE(?, recommendations), pending_followup = COALESCE(?, pending_followup),
           photo_paths = COALESCE(?, photo_paths), updated_at = ?
       WHERE id = ?`,
    ).run(
      JSON.stringify(freshMetrics),
      body.observations ?? null,
      body.problems ?? null,
      body.actionsTaken ?? null,
      body.equipmentIssues ?? null,
      body.manpowerRequirements ?? null,
      body.instructions ?? null,
      body.recommendations ?? null,
      body.pendingFollowup ?? null,
      body.photoPaths ? JSON.stringify(body.photoPaths) : null,
      nowIso(),
      reportId,
    );

    await db.prepare(
      `INSERT INTO daily_site_report_versions (id, report_id, version_number, snapshot_json, status, actor_user_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id("dsrv_"), reportId, verCount + 1, JSON.stringify({ ...body, metrics: freshMetrics }), existing.status, ctx.user.id);
  })();

  return c.json({ ok: true, metrics: freshMetrics });
});

supervisorIncidentReportRoutes.post("/daily-reports/:id/submit", requireSupervisorPerm("supervisor.reports.submit"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const reportId = c.req.param("id");
  const existing = await db.prepare(`SELECT * FROM daily_site_reports WHERE id = ?`).get(reportId) as any;
  if (!existing) return c.json({ error: "Daily report not found" }, 404);
  if (!assertSiteInScope(ctx, existing.site_id)) return c.json({ error: "Forbidden" }, 403);
  if (!["draft", "returned_for_correction"].includes(existing.status)) {
    return c.json({ error: "Report has already been submitted" }, 409);
  }

  const now = nowIso();
  const verCount = (
    await db.prepare(`SELECT COUNT(*) as c FROM daily_site_report_versions WHERE report_id = ?`).get(reportId) as { c: number }
  ).c;

  await db.transaction(async () => {
    await db.prepare(`UPDATE daily_site_reports SET status = 'submitted', submitted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      reportId,
    );
    await db.prepare(
      `INSERT INTO daily_site_report_versions (id, report_id, version_number, snapshot_json, status, actor_user_id)
       VALUES (?, ?, ?, ?, 'submitted', ?)`,
    ).run(id("dsrv_"), reportId, verCount + 1, existing.metrics_json || "{}", ctx.user.id);
  })();

  await notifyRole("operations_manager", {
    title: `Daily report submitted (${existing.report_code})`,
    body: `Daily report for ${existing.report_date} awaiting review.`,
    category: "report",
    meta: { reportId, siteId: existing.site_id },
  }, c.get("supervisorCtx").user.organization_id);

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_daily_report_submitted",
    entityType: "daily_site_report",
    entityId: reportId,
    newValue: { status: "submitted", siteId: existing.site_id, reportDate: existing.report_date },
  });

  return c.json({ ok: true, status: "submitted", submittedAt: now });
});

supervisorIncidentReportRoutes.post("/exports", requireSupervisorPerm("supervisor.reports.export"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const body = (await c.req.json().catch(() => ({}))) as {
    reportType: "daily_attendance" | "monthly_attendance" | "workforce" | "replacements" | "patrols" | "inspections" | "incidents" | "corrective_actions" | "daily_reports";
    siteId?: string;
    date?: string;
    month?: string;
    format?: "csv" | "pdf";
  };
  if (body.siteId && body.siteId !== "all" && !assertSiteInScope(ctx, body.siteId)) {
    return c.json({ error: "Forbidden: cannot export unassigned site records" }, 403);
  }

  const scopedSites = resolveSiteScopeIds(ctx, body.siteId);
  if (scopedSites.length === 0) return c.json({ headers: [], rows: [], csv: "" });
  const { clause, params } = sqlInClause(scopedSites);
  const date = body.date || new Date().toISOString().slice(0, 10);
  const month = body.month || date.slice(0, 7);

  let headers: string[] = [];
  let rows: Array<Array<string | number>> = [];

  switch (body.reportType) {
    case "daily_attendance": {
      headers = ["Employee ID", "Employee Name", "Site", "Type", "Recorded At", "Status", "Late Minutes", "Source"];
      const recs = await db
        .prepare(
          `SELECT e.employee_code, e.full_name, s.name as site_name, a.type, a.recorded_at, a.validation_status, a.late_minutes, a.source
           FROM attendance a JOIN employees e ON e.id = a.employee_id JOIN client_sites s ON s.id = a.site_id
           WHERE a.site_id IN ${clause} AND substr(a.recorded_at, 1, 10) = ? ORDER BY a.recorded_at DESC`,
        )
        .all(...params, date) as any[];
      rows = recs.map((r) => [r.employee_code, r.full_name, r.site_name, r.type, r.recorded_at, r.validation_status, r.late_minutes, r.source]);
      break;
    }
    case "monthly_attendance": {
      headers = ["Employee ID", "Employee Name", "Site", "Present Shifts", "Late Arrivals", "Overtime Minutes"];
      const recs = await db
        .prepare(
          `SELECT e.employee_code, e.full_name, s.name as site_name,
                  COUNT(DISTINCT CASE WHEN a.type = 'check_in' THEN substr(a.recorded_at, 1, 10) END) as present_shifts,
                  COUNT(DISTINCT CASE WHEN a.type = 'check_in' AND a.late_minutes > 0 THEN substr(a.recorded_at, 1, 10) END) as late_arrivals,
                  COALESCE(SUM(a.overtime_minutes), 0) as overtime_minutes
           FROM deployments d JOIN employees e ON e.id = d.employee_id JOIN client_sites s ON s.id = d.site_id
           LEFT JOIN attendance a ON a.employee_id = e.id AND a.site_id = d.site_id AND substr(a.recorded_at, 1, 7) = ?
           WHERE d.site_id IN ${clause} AND d.status = 'active' GROUP BY e.id, s.id`,
        )
        .all(month, ...params) as any[];
      rows = recs.map((r) => [r.employee_code, r.full_name, r.site_name, r.present_shifts, r.late_arrivals, r.overtime_minutes]);
      break;
    }
    case "workforce": {
      headers = ["Employee ID", "Employee Name", "Designation", "Site", "Shift", "Verification", "Training"];
      const recs = await db
        .prepare(
          `SELECT e.employee_code, e.full_name, e.designation, s.name as site_name, d.shift_start, d.shift_end, e.verification_status, e.training_status
           FROM deployments d JOIN employees e ON e.id = d.employee_id JOIN client_sites s ON s.id = d.site_id
           WHERE d.site_id IN ${clause} AND d.status = 'active'`,
        )
        .all(...params) as any[];
      rows = recs.map((r) => [r.employee_code, r.full_name, r.designation, r.site_name, `${r.shift_start}-${r.shift_end}`, r.verification_status, r.training_status]);
      break;
    }
    case "replacements": {
      headers = ["Request ID", "Site", "Reason", "Priority", "Status", "Created At"];
      const recs = await db
        .prepare(
          `SELECT rr.id, s.name as site_name, rr.reason, rr.priority, rr.status, rr.created_at
           FROM replacement_requests rr JOIN client_sites s ON s.id = rr.site_id
           WHERE rr.site_id IN ${clause} ORDER BY rr.created_at DESC`,
        )
        .all(...params) as any[];
      rows = recs.map((r) => [r.id, r.site_name, r.reason, r.priority || "medium", r.status, r.created_at]);
      break;
    }
    case "patrols": {
      headers = ["Site", "Checkpoint", "Employee", "Scanned At", "Notes"];
      const recs = await db
        .prepare(
          `SELECT s.name as site_name, pc.name as checkpoint_name, e.full_name, pl.scanned_at, COALESCE(pl.notes, '') as notes
           FROM patrol_logs pl JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
           JOIN client_sites s ON s.id = pc.site_id JOIN employees e ON e.id = pl.employee_id
           WHERE pc.site_id IN ${clause} ORDER BY pl.scanned_at DESC LIMIT 200`,
        )
        .all(...params) as any[];
      rows = recs.map((r) => [r.site_name, r.checkpoint_name, r.full_name, r.scanned_at, r.notes]);
      break;
    }
    case "inspections": {
      headers = ["Code", "Site", "Date", "Overall Result", "Status", "Findings"];
      const recs = await db
        .prepare(
          `SELECT COALESCE(si.inspection_code, si.id) as code, s.name as site_name, COALESCE(si.inspection_date, substr(si.created_at,1,10)) as d, si.overall_result, si.status, si.findings
           FROM site_inspections si JOIN client_sites s ON s.id = si.site_id
           WHERE si.site_id IN ${clause} ORDER BY si.created_at DESC`,
        )
        .all(...params) as any[];
      rows = recs.map((r) => [r.code, r.site_name, r.d, r.overall_result || "satisfactory", r.status || "submitted", r.findings]);
      break;
    }
    case "incidents": {
      headers = ["Incident Code", "Site", "Category", "Severity", "Status", "Reported At"];
      const recs = await db
        .prepare(
          `SELECT i.incident_code, s.name as site_name, i.category, i.severity, i.status, i.created_at
           FROM incidents i JOIN client_sites s ON s.id = i.site_id
           WHERE i.site_id IN ${clause} ORDER BY i.created_at DESC`,
        )
        .all(...params) as any[];
      rows = recs.map((r) => [r.incident_code, r.site_name, r.category, r.severity, r.status, r.created_at]);
      break;
    }
    case "corrective_actions": {
      headers = ["Code", "Site", "Issue", "Priority", "Status"];
      const recs = await db
        .prepare(
          `SELECT ca.action_code, s.name as site_name, ca.issue, ca.priority, ca.status
           FROM corrective_actions ca JOIN client_sites s ON s.id = ca.site_id
           WHERE ca.site_id IN ${clause} ORDER BY ca.created_at DESC`,
        )
        .all(...params) as any[];
      rows = recs.map((r) => [r.action_code, r.site_name, r.issue, r.priority, r.status]);
      break;
    }
    default: {
      headers = ["Report Code", "Site", "Report Date", "Status", "Observations"];
      const recs = await db
        .prepare(
          `SELECT dsr.report_code, s.name as site_name, dsr.report_date, dsr.status, dsr.observations
           FROM daily_site_reports dsr JOIN client_sites s ON s.id = dsr.site_id
           WHERE dsr.site_id IN ${clause} ORDER BY dsr.report_date DESC`,
        )
        .all(...params) as any[];
      rows = recs.map((r) => [r.report_code, r.site_name, r.report_date, r.status, r.observations]);
    }
  }

  const escapeCsv = (val: unknown) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.map(escapeCsv).join(","), ...rows.map((r) => r.map(escapeCsv).join(","))].join("\n");

  await db.prepare(`INSERT INTO export_history (id, report_name, requested_by, format, status) VALUES (?, ?, ?, ?, 'completed')`).run(
    id("exp_"),
    `supervisor_${body.reportType}`,
    ctx.user.id,
    body.format || "csv",
  );

  return c.json({ reportType: body.reportType, headers, rows, csv });
});
