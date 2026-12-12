import { Hono } from "hono";
import {
  supervisorObservationSchema,
  supervisorShiftChangeSchema,
  supervisorSiteIssueSchema,
} from "@sentricore/shared";
import { db, id, nowIso } from "../../db/index.js";
import {
  assertSiteInScope,
  employeeInSupervisorScope,
  requireSupervisorPerm,
  sqlInClause,
} from "../../middleware/supervisor-scope.js";
import { auditExtended } from "../../services/audit.js";
import { notifyRole } from "../../services/notifications.js";
import { resolveSiteScopeIds } from "./helpers.js";

export const supervisorWorkforceShiftRoutes = new Hono();

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function intervalsOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  const start1 = toMinutes(s1);
  let end1 = toMinutes(e1);
  if (end1 <= start1) end1 += 1440;
  const start2 = toMinutes(s2);
  let end2 = toMinutes(e2);
  if (end2 <= start2) end2 += 1440;
  return start1 < end2 && start2 < end1;
}

// ─── MODULE 02: ASSIGNED SITES ────────────────────────────────────────────────

supervisorWorkforceShiftRoutes.get("/sites", requireSupervisorPerm("supervisor.sites.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const today = new Date().toISOString().slice(0, 10);
  if (ctx.authorizedSiteIds.length === 0) return c.json({ sites: [] });

  const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
  const rows = await db
    .prepare(
      `SELECT s.id, s.site_code, s.name, s.address, s.city, s.state, s.pincode,
              s.latitude, s.longitude, s.geofence_radius_m, s.required_guards, s.required_supervisors,
              s.security_instructions, s.emergency_contacts, s.status,
              cl.name as client_name,
              (SELECT COUNT(DISTINCT d.employee_id) FROM deployments d WHERE d.site_id = s.id AND d.status = 'active') as assigned_workforce,
              (SELECT COUNT(DISTINCT a.employee_id) FROM attendance a
                 WHERE a.site_id = s.id AND substr(a.recorded_at, 1, 10) = ? AND a.type = 'check_in'
                   AND NOT EXISTS (SELECT 1 FROM attendance co WHERE co.employee_id = a.employee_id AND co.site_id = s.id AND co.type = 'check_out' AND NULLIF(co.recorded_at, '')::timestamptz >= NULLIF(a.recorded_at, '')::timestamptz)
              ) as on_duty_workforce,
              (SELECT COUNT(*) FROM shifts sh WHERE sh.site_id = s.id AND sh.shift_date >= ? AND sh.uncovered = 1) as uncovered_shifts,
              (SELECT status FROM site_inspections si WHERE si.site_id = s.id ORDER BY si.created_at DESC LIMIT 1) as latest_inspection_status,
              (SELECT created_at FROM site_inspections si WHERE si.site_id = s.id ORDER BY si.created_at DESC LIMIT 1) as latest_inspection_at,
              (SELECT COUNT(*) FROM incidents i WHERE i.site_id = s.id AND i.status NOT IN ('resolved', 'closed')) as open_incidents
       FROM client_sites s
       JOIN clients cl ON cl.id = s.client_id
       WHERE s.id IN ${clause}
       ORDER BY s.name`,
    )
    .all(today, today, ...params) as Array<any>;

  const sites = rows.map((r) => {
    const reqGuards = Math.max(1, Number(r.required_guards || r.assigned_workforce || 1));
    const coveragePct = Math.min(100, Math.round(((r.assigned_workforce || 0) / reqGuards) * 100));
    return {
      ...r,
      coverage_percentage: coveragePct,
      inspection_status: r.latest_inspection_status || (r.latest_inspection_at ? "completed" : "pending"),
    };
  });

  return c.json({ sites });
});

supervisorWorkforceShiftRoutes.get("/sites/:id", requireSupervisorPerm("supervisor.sites.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.param("id");
  if (!assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden: site is not assigned to your supervisor account" }, 403);
  }

  const today = new Date().toISOString().slice(0, 10);
  // Explicitly omit contract financial rates or billing terms
  const site = await db
    .prepare(
      `SELECT s.id, s.site_code, s.name, s.address, s.city, s.state, s.pincode,
              s.latitude, s.longitude, s.geofence_radius_m, s.required_guards, s.required_supervisors,
              s.security_instructions, s.emergency_contacts, s.status,
              cl.id as client_id, cl.name as client_name,
              (SELECT cc.name FROM client_contacts cc WHERE cc.client_id = cl.id AND cc.is_primary = 1 LIMIT 1) as site_contact_name,
              (SELECT cc.phone FROM client_contacts cc WHERE cc.client_id = cl.id AND cc.is_primary = 1 LIMIT 1) as site_contact_phone
       FROM client_sites s
       JOIN clients cl ON cl.id = s.client_id
       WHERE s.id = ?`,
    )
    .get(siteId) as any;

  if (!site) return c.json({ error: "Site not found" }, 404);

  const shiftRequirements = await db
    .prepare(
      `SELECT id, code, name, start_time, end_time, is_overnight, break_minutes, grace_minutes
       FROM shift_templates WHERE site_id = ? OR site_id IS NULL ORDER BY name`,
    )
    .all(siteId);

  const workforce = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.phone, e.status,
              e.training_status, e.verification_status, d.shift_start, d.shift_end, d.start_date
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       WHERE d.site_id = ? AND d.status = 'active'
       ORDER BY e.full_name`,
    )
    .all(siteId);

  const shifts = await db
    .prepare(
      `SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, sh.status, sh.uncovered,
              e.id as employee_id, e.full_name as employee_name, e.employee_code
       FROM shifts sh
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE sh.site_id = ? AND sh.shift_date >= (NULLIF(?, '')::date - interval '2 days')::date::text AND sh.status != 'draft'
       ORDER BY sh.shift_date ASC, sh.start_time ASC LIMIT 50`,
    )
    .all(siteId, today);

  const attendance = await db
    .prepare(
      `SELECT a.id, a.employee_id, e.full_name, e.employee_code, a.type, a.recorded_at,
              a.validation_status, a.qr_verified, a.late_minutes, a.flagged, a.source
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       WHERE a.site_id = ?
       ORDER BY a.recorded_at DESC LIMIT 40`,
    )
    .all(siteId);

  const patrolCheckpoints = await db
    .prepare(`SELECT id, name, sequence_no FROM patrol_checkpoints WHERE site_id = ? ORDER BY sequence_no`)
    .all(siteId);

  const patrolLogs = await db
    .prepare(
      `SELECT pl.id, pl.checkpoint_id, pc.name as checkpoint_name, pl.employee_id, e.full_name as employee_name, pl.scanned_at, pl.notes
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       JOIN employees e ON e.id = pl.employee_id
       WHERE pc.site_id = ?
       ORDER BY pl.scanned_at DESC LIMIT 30`,
    )
    .all(siteId);

  const inspections = await db
    .prepare(
      `SELECT si.id, si.inspection_code, si.inspection_date, si.inspection_type, si.findings,
              si.overall_result, si.status, si.uniform_compliant, si.equipment_compliant, si.created_at,
              e.full_name as supervisor_name
       FROM site_inspections si
       LEFT JOIN employees e ON e.id = si.supervisor_id
       WHERE si.site_id = ?
       ORDER BY si.created_at DESC LIMIT 20`,
    )
    .all(siteId);

  const incidents = await db
    .prepare(
      `SELECT i.id, i.incident_code, i.category, i.severity, i.description, i.status, i.is_emergency, i.created_at
       FROM incidents i WHERE i.site_id = ? ORDER BY i.created_at DESC LIMIT 25`,
    )
    .all(siteId);

  const dailyReports = await db
    .prepare(
      `SELECT id, report_code, report_date, status, submitted_at, review_notes
       FROM daily_site_reports WHERE site_id = ? ORDER BY report_date DESC LIMIT 20`,
    )
    .all(siteId);

  const issues = await db
    .prepare(
      `SELECT id, issue_code, issue_type, priority, description, status, ops_response, created_at
       FROM site_issue_reports WHERE site_id = ? ORDER BY created_at DESC LIMIT 20`,
    )
    .all(siteId);

  const equipmentRequirements = await db
    .prepare(
      `SELECT DISTINCT ii.name, ii.category, COUNT(*) as issued_count
       FROM equipment_assignments ea
       JOIN inventory_items ii ON ii.id = ea.inventory_item_id
       JOIN deployments d ON d.employee_id = ea.employee_id AND d.site_id = ? AND d.status = 'active'
       WHERE ea.status = 'issued'
       GROUP BY ii.id`,
    )
    .all(siteId);

  return c.json({
    site,
    shiftRequirements,
    workforce,
    shifts,
    attendance,
    patrols: { checkpoints: patrolCheckpoints, logs: patrolLogs },
    inspections,
    incidents,
    dailyReports,
    issues,
    equipmentRequirements,
  });
});

supervisorWorkforceShiftRoutes.post(
  "/sites/:id/issues",
  requireSupervisorPerm("supervisor.sites.report_issue"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const siteId = c.req.param("id");
    if (!assertSiteInScope(ctx, siteId)) {
      return c.json({ error: "Forbidden: site outside assigned supervisor scope" }, 403);
    }

    const parsed = supervisorSiteIssueSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

    const issueId = id("sis_");
    const issueCode = `ISS-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    await db.prepare(
      `INSERT INTO site_issue_reports (id, issue_code, site_id, supervisor_user_id, issue_type, priority, description, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
    ).run(
      issueId,
      issueCode,
      siteId,
      ctx.user.id,
      parsed.data.issueType,
      parsed.data.priority,
      parsed.data.description,
    );

    const site = await db.prepare(`SELECT name FROM client_sites WHERE id = ?`).get(siteId) as { name: string } | undefined;
    await notifyRole("operations_manager", {
      title: `Site issue reported (${issueCode})`,
      body: `${site?.name || siteId}: ${parsed.data.issueType.replace(/_/g, " ")} — ${parsed.data.description}`,
      category: "operations",
      meta: { issueId, siteId, issueType: parsed.data.issueType },
    }, c.get("supervisorCtx").user.organization_id);

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "supervisor_site_issue_reported",
      entityType: "site_issue_report",
      entityId: issueId,
      organizationId: ctx.user.organization_id,
      newValue: { siteId, issueCode, issueType: parsed.data.issueType },
    });

    return c.json({ id: issueId, issue_code: issueCode, status: "open" }, 201);
  },
);

// ─── MODULE 03: MY WORKFORCE ──────────────────────────────────────────────────

supervisorWorkforceShiftRoutes.get("/workforce", requireSupervisorPerm("supervisor.workforce.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  const statusFilter = c.req.query("status");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden: site outside scope" }, 403);
  }

  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ workforce: [] });

  const today = new Date().toISOString().slice(0, 10);
  const { clause, params } = sqlInClause(scopedSites);

  // Explicit safe projection — excludes salary, bank account, IFSC, UAN, ESIC, private address, Aadhaar
  const rows = await db
    .prepare(
      `SELECT DISTINCT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.phone,
              e.training_status, e.verification_status, e.status,
              d.site_id, s.name as site_name, d.shift_start, d.shift_end,
              (SELECT a.type FROM attendance a WHERE a.employee_id = e.id AND a.site_id = d.site_id AND substr(a.recorded_at, 1, 10) = ? ORDER BY a.recorded_at DESC LIMIT 1) as latest_att_type,
              (SELECT a.validation_status FROM attendance a WHERE a.employee_id = e.id AND a.site_id = d.site_id AND substr(a.recorded_at, 1, 10) = ? ORDER BY a.recorded_at DESC LIMIT 1) as latest_att_status,
              (SELECT COUNT(*) FROM leave_requests lr WHERE lr.employee_id = e.id AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?) as on_leave_today,
              (SELECT COUNT(*) FROM shifts sh WHERE sh.employee_id = e.id AND sh.site_id = d.site_id AND sh.shift_date = ? AND sh.status != 'cancelled') as scheduled_today
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       WHERE d.site_id IN ${clause} AND d.status = 'active'
       ORDER BY s.name, e.full_name`,
    )
    .all(today, today, today, today, today, ...params) as Array<any>;

  const enriched = rows
    .map((r) => {
      const dutyStatus =
        r.on_leave_today > 0
          ? "on_leave"
          : r.latest_att_type === "check_in"
            ? "on_duty"
            : r.latest_att_type === "check_out"
              ? "off_duty"
              : "off_duty";
      const attendanceStatus =
        r.on_leave_today > 0
          ? "on_leave"
          : r.latest_att_type
            ? "present"
            : r.scheduled_today > 0
              ? "absent"
              : "unscheduled";
      return {
        ...r,
        duty_status: dutyStatus,
        attendance_status: attendanceStatus,
      };
    })
    .filter((r) => {
      if (!statusFilter || statusFilter === "all") return true;
      return r.duty_status === statusFilter || r.attendance_status === statusFilter;
    });

  return c.json({ workforce: enriched });
});

supervisorWorkforceShiftRoutes.get("/workforce/:id", requireSupervisorPerm("supervisor.workforce.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const empId = c.req.param("id") || "";
  if (!empId || !await employeeInSupervisorScope(ctx, empId)) {
    return c.json({ error: "Forbidden: employee is not assigned to your authorized sites" }, 403);
  }

  const today = new Date().toISOString().slice(0, 10);
  // Safe operational projection — ZERO confidential fields
  const employee = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.phone,
              e.training_status, e.verification_status, e.status, e.hire_date,
              b.name as branch_name
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.id = ?`,
    )
    .get(empId);
  if (!employee) return c.json({ error: "Employee not found" }, 404);

  const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
  const currentAssignments = await db
    .prepare(
      `SELECT d.id, d.site_id, s.name as site_name, d.designation, d.shift_start, d.shift_end, d.start_date
       FROM deployments d JOIN client_sites s ON s.id = d.site_id
       WHERE d.employee_id = ? AND d.site_id IN ${clause} AND d.status = 'active'`,
    )
    .all(empId, ...params);

  const upcomingShifts = await db
    .prepare(
      `SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, sh.status, s.name as site_name
       FROM shifts sh JOIN client_sites s ON s.id = sh.site_id
       WHERE sh.employee_id = ? AND sh.site_id IN ${clause} AND sh.shift_date >= ?
       ORDER BY sh.shift_date ASC LIMIT 20`,
    )
    .all(empId, ...params, today);

  const attendanceHistory = await db
    .prepare(
      `SELECT a.id, a.site_id, s.name as site_name, a.type, a.recorded_at, a.validation_status, a.late_minutes, a.qr_verified
       FROM attendance a JOIN client_sites s ON s.id = a.site_id
       WHERE a.employee_id = ? AND a.site_id IN ${clause}
       ORDER BY a.recorded_at DESC LIMIT 30`,
    )
    .all(empId, ...params);

  // Relevant leave status only (medical details/notes omitted cleanly where sensitive)
  const leaveStatus = await db
    .prepare(
      `SELECT lr.id, lt.name as leave_type, lr.start_date, lr.end_date, lr.status, lr.supervisor_recommendation
       FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.employee_id = ? ORDER BY lr.created_at DESC LIMIT 10`,
    )
    .all(empId);

  const trainings = await db
    .prepare(`SELECT id, title, completed_at, status FROM training_records WHERE employee_id = ?`)
    .all(empId);

  const tasks = await db
    .prepare(
      `SELECT id, title, instructions, due_time, status, completed_at, created_at
       FROM employee_tasks WHERE employee_id = ? AND (site_id IS NULL OR site_id IN ${clause})
       ORDER BY created_at DESC LIMIT 20`,
    )
    .all(empId, ...params);

  const patrolCompletion = await db
    .prepare(
      `SELECT pl.id, pc.name as checkpoint_name, s.name as site_name, pl.scanned_at
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       JOIN client_sites s ON s.id = pc.site_id
       WHERE pl.employee_id = ? AND pc.site_id IN ${clause}
       ORDER BY pl.scanned_at DESC LIMIT 20`,
    )
    .all(empId, ...params);

  const observations = await db
    .prepare(
      `SELECT wo.*, s.name as site_name
       FROM workforce_observations wo
       JOIN client_sites s ON s.id = wo.site_id
       WHERE wo.employee_id = ? AND wo.site_id IN ${clause}
       ORDER BY wo.created_at DESC LIMIT 25`,
    )
    .all(empId, ...params);

  return c.json({
    employee,
    currentAssignments,
    upcomingShifts,
    attendanceHistory,
    leaveStatus,
    trainings,
    tasks,
    patrolCompletion,
    observations,
  });
});

supervisorWorkforceShiftRoutes.post(
  "/workforce/:id/observations",
  requireSupervisorPerm("supervisor.workforce.observe"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const empId = c.req.param("id") || "";
    if (!empId || !await employeeInSupervisorScope(ctx, empId)) {
      return c.json({ error: "Forbidden: employee outside authorized scope" }, 403);
    }

    const parsed = supervisorObservationSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    if (!assertSiteInScope(ctx, parsed.data.siteId)) {
      return c.json({ error: "Forbidden: site outside authorized scope" }, 403);
    }

    const obsId = id("obs_");
    await db.prepare(
      `INSERT INTO workforce_observations (
         id, employee_id, site_id, supervisor_employee_id, supervisor_user_id,
         category, observation_date, severity, description, evidence_path, escalated_to_ops, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recorded')`,
    ).run(
      obsId,
      empId,
      parsed.data.siteId,
      ctx.supervisorEmployeeId,
      ctx.user.id,
      parsed.data.category,
      parsed.data.observationDate,
      parsed.data.severity,
      parsed.data.description,
      parsed.data.evidencePath ?? null,
      parsed.data.escalateToOps || parsed.data.severity === "serious" ? 1 : 0,
    );

    if (parsed.data.escalateToOps || parsed.data.severity === "serious") {
      await notifyRole("operations_manager", {
        title: "Serious workforce observation escalated",
        body: `${parsed.data.category}: ${parsed.data.description}`,
        category: "operations",
        meta: { observationId: obsId, employeeId: empId, siteId: parsed.data.siteId },
      }, c.get("supervisorCtx").user.organization_id);
      await notifyRole("hr_manager", {
        title: "Workforce conduct observation for review",
        body: `${parsed.data.category}: ${parsed.data.description}`,
        category: "hr",
        meta: { observationId: obsId, employeeId: empId },
      }, c.get("supervisorCtx").user.organization_id);
    }

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "workforce_observation_recorded",
      entityType: "workforce_observation",
      entityId: obsId,
      newValue: { employeeId: empId, siteId: parsed.data.siteId, severity: parsed.data.severity },
    });

    return c.json({ id: obsId, status: "recorded" }, 201);
  },
);

// ─── MODULE 04: DUTY SHIFTS & CHANGE REQUESTS ─────────────────────────────────

supervisorWorkforceShiftRoutes.get("/shifts", requireSupervisorPerm("supervisor.rosters.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  const dateFrom = c.req.query("from");
  const dateTo = c.req.query("to");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden: site outside scope" }, 403);
  }

  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ shifts: [], changeRequests: [] });

  const today = new Date().toISOString().slice(0, 10);
  const { clause, params } = sqlInClause(scopedSites);
  let sql = `
    SELECT sh.id, sh.deployment_id, sh.site_id, sh.employee_id, sh.shift_date,
           sh.start_time, sh.end_time, sh.status, sh.uncovered,
           s.name as site_name, s.security_instructions,
           e.full_name as employee_name, e.employee_code, e.designation,
           (SELECT a.type FROM attendance a WHERE a.employee_id = sh.employee_id AND a.site_id = sh.site_id AND substr(a.recorded_at, 1, 10) = sh.shift_date ORDER BY a.recorded_at DESC LIMIT 1) as latest_att_type,
           (SELECT a.validation_status FROM attendance a WHERE a.employee_id = sh.employee_id AND a.site_id = sh.site_id AND substr(a.recorded_at, 1, 10) = sh.shift_date ORDER BY a.recorded_at DESC LIMIT 1) as att_validation_status,
           (SELECT rr.status FROM replacement_requests rr WHERE rr.shift_id = sh.id ORDER BY rr.created_at DESC LIMIT 1) as replacement_status
    FROM shifts sh
    JOIN client_sites s ON s.id = sh.site_id
    LEFT JOIN employees e ON e.id = sh.employee_id
    WHERE sh.site_id IN ${clause} AND sh.status != 'draft'
  `;
  const sqlParams: unknown[] = [...params];
  if (dateFrom) {
    sql += ` AND sh.shift_date >= ?`;
    sqlParams.push(dateFrom);
  } else {
    sql += ` AND sh.shift_date >= (NULLIF(?, '')::date - interval '7 days')::date::text`;
    sqlParams.push(today);
  }
  if (dateTo) {
    sql += ` AND sh.shift_date <= ?`;
    sqlParams.push(dateTo);
  }
  sql += ` ORDER BY sh.shift_date ASC, sh.start_time ASC LIMIT 300`;

  const shifts = await db.prepare(sql).all(...sqlParams);

  const changeRequests = await db
    .prepare(
      `SELECT scr.*, sh.shift_date, sh.start_time, sh.end_time, s.name as site_name,
              emp.full_name as target_employee_name, ne.full_name as replacement_employee_name
       FROM shift_change_requests scr
       JOIN shifts sh ON sh.id = scr.shift_id
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN employees emp ON emp.id = COALESCE(scr.employee_id, sh.employee_id)
       LEFT JOIN employees ne ON ne.id = scr.new_employee_id
       WHERE sh.site_id IN ${clause}
       ORDER BY scr.created_at DESC LIMIT 50`,
    )
    .all(...params);

  return c.json({ shifts, changeRequests });
});

supervisorWorkforceShiftRoutes.get("/shifts/:id", requireSupervisorPerm("supervisor.rosters.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const shift = await db
    .prepare(
      `SELECT sh.*, s.name as site_name, s.security_instructions,
              e.full_name as employee_name, e.employee_code, e.designation
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE sh.id = ? AND sh.status != 'draft'`,
    )
    .get(c.req.param("id")) as any;
  if (!shift) return c.json({ error: "Shift not found" }, 404);
  if (!assertSiteInScope(ctx, shift.site_id)) return c.json({ error: "Forbidden" }, 403);
  return c.json({ shift });
});

supervisorWorkforceShiftRoutes.post(
  "/shift-change-requests",
  requireSupervisorPerm("supervisor.rosters.request_change"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const parsed = supervisorShiftChangeSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    if (!assertSiteInScope(ctx, parsed.data.siteId)) {
      return c.json({ error: "Forbidden: site outside assigned supervisor scope" }, 403);
    }

    const shift = await db.prepare(`SELECT * FROM shifts WHERE id = ? AND site_id = ?`).get(
      parsed.data.shiftId,
      parsed.data.siteId,
    ) as any;
    if (!shift) return c.json({ error: "Shift not found at authorized site" }, 404);

    // Validate new employee availability, overlapping shifts, and approved leave if swapping/reassigning
    if (parsed.data.newEmployeeId) {
      const targetEmp = await db
        .prepare(`SELECT id, status, verification_status FROM employees WHERE id = ?`)
        .get(parsed.data.newEmployeeId) as { id: string; status: string; verification_status: string } | undefined;
      if (!targetEmp || targetEmp.status !== "active") {
        return c.json({ error: "Replacement/target employee is not active" }, 400);
      }

      const leaveConflict = await db
        .prepare(
          `SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?`,
        )
        .get(targetEmp.id, parsed.data.effectiveDate, parsed.data.effectiveDate);
      if (leaveConflict) {
        return c.json({ error: "Employee has approved leave on the requested date" }, 409);
      }

      const checkStart = parsed.data.requestedStartTime || shift.start_time;
      const checkEnd = parsed.data.requestedEndTime || shift.end_time;
      const existingShifts = await db
        .prepare(
          `SELECT id, start_time, end_time FROM shifts WHERE employee_id = ? AND shift_date = ? AND status != 'cancelled' AND id != ?`,
        )
        .all(targetEmp.id, parsed.data.effectiveDate, shift.id) as Array<{
        id: string;
        start_time: string;
        end_time: string;
      }>;

      for (const s of existingShifts) {
        if (intervalsOverlap(checkStart, checkEnd, s.start_time, s.end_time)) {
          return c.json({ error: "Overlapping shift conflict detected for requested employee" }, 409);
        }
      }
    }

    const reqId = id("scr_");
    await db.prepare(
      `INSERT INTO shift_change_requests (
         id, shift_id, site_id, employee_id, new_employee_id, requested_by,
         change_type, effective_date, requested_start_time, requested_end_time,
         additional_manpower, reason, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    ).run(
      reqId,
      shift.id,
      parsed.data.siteId,
      parsed.data.employeeId ?? shift.employee_id ?? null,
      parsed.data.newEmployeeId ?? null,
      ctx.user.id,
      parsed.data.changeType,
      parsed.data.effectiveDate,
      parsed.data.requestedStartTime ?? null,
      parsed.data.requestedEndTime ?? null,
      parsed.data.additionalManpower ?? 0,
      parsed.data.reason,
    );

    await notifyRole("operations_manager", {
      title: "Shift change request awaiting approval",
      body: `${parsed.data.changeType.replace(/_/g, " ")} requested for ${parsed.data.effectiveDate}: ${parsed.data.reason}`,
      category: "roster",
      meta: { shiftChangeRequestId: reqId, siteId: parsed.data.siteId },
    }, c.get("supervisorCtx").user.organization_id);

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "supervisor_shift_change_requested",
      entityType: "shift_change_request",
      entityId: reqId,
      newValue: { siteId: parsed.data.siteId, shiftId: shift.id, changeType: parsed.data.changeType },
    });

    return c.json({ id: reqId, status: "pending" }, 201);
  },
);
