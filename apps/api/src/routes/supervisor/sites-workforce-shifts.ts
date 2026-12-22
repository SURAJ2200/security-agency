import { shiftSupervisorSql } from "../../services/shift-reporting.js";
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
import { dispatchNotifications, notifyRole, type NotifyInput } from "../../services/notifications.js";
import {
  absoluteIntervalsOverlap,
  addDaysIso,
  computeShiftDurationMinutes,
  intervalsOverlap,
  isOvernightShift,
  validateAndCreateShiftGroups,
  type ShiftGroupInput,
} from "../../services/shift-scheduler.js";
import { resolveSiteScopeIds } from "./helpers.js";
import {
  buildPaginationMeta,
  paginateArray,
  parsePagination,
  pgIstDateExpr,
  resolveOperationalShiftStatus,
  todayInTimezone,
} from "../../lib/timezone-and-pagination.js";

export const supervisorWorkforceShiftRoutes = new Hono();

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

  const today = todayInTimezone();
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
              e.training_status, e.verification_status,
              COALESCE(sh.start_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_start END) as shift_start,
              COALESCE(sh.end_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_end END) as shift_end,
              sh.id as active_shift_id, sh.name as active_shift_name, sh.shift_date as active_shift_date,
              d.pending_shift_assignment, d.start_date
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       LEFT JOIN LATERAL (
         SELECT sh1.id, sh1.name, sh1.shift_date, sh1.start_time, sh1.end_time
         FROM shifts sh1
         WHERE sh1.employee_id = d.employee_id AND sh1.site_id = d.site_id
           AND sh1.shift_date >= ? AND sh1.status != 'cancelled'
         ORDER BY sh1.shift_date ASC, sh1.start_time ASC
         LIMIT 1
       ) sh ON true
       WHERE d.site_id = ? AND d.status = 'active'
       ORDER BY e.full_name`,
    )
    .all(today, siteId);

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
  const shiftFilter = c.req.query("shiftTiming");
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 200 });
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden: site outside scope" }, 403);
  }

  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ workforce: [], pagination: buildPaginationMeta(0, 1, pagination.pageSize) });

  const today = todayInTimezone();
  const { clause, params } = sqlInClause(scopedSites);
  const dutyDateExpr = `COALESCE(NULLIF(a.duty_date, ''), ${pgIstDateExpr("a.recorded_at")})`;
  const supFilterSql = !ctx.isOpsOrAdmin && ctx.supervisorEmployeeId
    ? " AND (d.supervisor_id = ? OR EXISTS (SELECT 1 FROM shifts shx WHERE shx.employee_id = e.id AND shx.site_id = d.site_id AND shx.supervisor_id = ? AND shx.status != 'cancelled'))"
    : "";
  const supParams = !ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? [ctx.supervisorEmployeeId, ctx.supervisorEmployeeId] : [];
  const searchSql = pagination.search
    ? " AND (LOWER(e.full_name) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?))"
    : "";
  const searchParams = pagination.search
    ? [`%${pagination.search}%`, `%${pagination.search}%`, `%${pagination.search}%`]
    : [];

  // Explicit safe projection — excludes salary, bank account, IFSC, UAN, ESIC, private address, Aadhaar
  // BUG-001: Resolve today's / next scheduled shift from authoritative shifts table instead of stale deployment defaults
  const rows = await db
    .prepare(
      `SELECT DISTINCT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.phone,
              e.training_status, e.verification_status, e.status,
              d.id as deployment_id, d.contract_id, ctr.contract_code, d.site_id, s.name as site_name,
              COALESCE(sh.start_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_start END) as shift_start,
              COALESCE(sh.end_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_end END) as shift_end,
              d.shift_start as deployment_shift_start, d.shift_end as deployment_shift_end,
              sh.id as active_shift_id, sh.name as active_shift_name, sh.shift_date as active_shift_date,
              sh.status as active_shift_status,
              d.start_date, d.end_date, d.pending_shift_assignment,
              ci.recorded_at as today_check_in_at, ci.validation_status as today_check_in_status,
              co.recorded_at as today_check_out_at, co.validation_status as today_check_out_status,
              ci.type as latest_att_type,
              COALESCE(co.validation_status, ci.validation_status) as latest_att_status,
              (SELECT COUNT(*) FROM leave_requests lr WHERE lr.employee_id = e.id AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?) as on_leave_today,
              (SELECT COUNT(*) FROM shifts shc WHERE shc.employee_id = e.id AND shc.site_id = d.site_id AND shc.shift_date = ? AND shc.status != 'cancelled') as scheduled_today,
              (SELECT COALESCE(shn.name, shn.start_time || '-' || shn.end_time) || ' (' || shn.start_time || '-' || shn.end_time || ')' FROM shifts shn WHERE shn.employee_id = e.id AND shn.site_id = d.site_id AND shn.shift_date >= ? AND shn.status != 'cancelled' ORDER BY shn.shift_date ASC, shn.start_time ASC LIMIT 1) as upcoming_shift_label
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN contracts ctr ON ctr.id = d.contract_id
       LEFT JOIN LATERAL (
         SELECT sh1.id, sh1.name, sh1.shift_date, sh1.start_time, sh1.end_time, sh1.status
         FROM shifts sh1
         WHERE sh1.employee_id = e.id AND sh1.site_id = d.site_id
           AND sh1.shift_date >= ? AND sh1.status != 'cancelled'
         ORDER BY CASE WHEN sh1.shift_date = ? THEN 0 ELSE 1 END, sh1.shift_date ASC, sh1.start_time ASC
         LIMIT 1
       ) sh ON true
       LEFT JOIN LATERAL (
         SELECT a.id, a.type, a.recorded_at, a.validation_status
         FROM attendance a
         WHERE a.employee_id = e.id AND a.site_id = d.site_id AND a.type = 'check_in'
           AND ${dutyDateExpr} = ?
           AND (sh.id IS NULL OR a.shift_id IS NULL OR a.shift_id = sh.id)
         ORDER BY a.recorded_at DESC
         LIMIT 1
       ) ci ON true
       LEFT JOIN LATERAL (
         SELECT a.id, a.recorded_at, a.validation_status
         FROM attendance a
         WHERE a.employee_id = e.id AND a.site_id = d.site_id AND a.type = 'check_out'
           AND ((ci.id IS NOT NULL AND a.check_in_id = ci.id) OR (${dutyDateExpr} = ? AND (sh.id IS NULL OR a.shift_id = sh.id)))
         ORDER BY a.recorded_at DESC
         LIMIT 1
       ) co ON true
       WHERE d.site_id IN ${clause} AND d.status = 'active'${supFilterSql}${searchSql}
       ORDER BY s.name, e.full_name`,
    )
    .all(today, today, today, today, today, today, today, today, ...params, ...supParams, ...searchParams) as Array<any>;

  const nowDate = new Date();
  const enriched = rows
    .map((r) => {
      const op = resolveOperationalShiftStatus({
        dutyDate: r.active_shift_date || (r.scheduled_today > 0 ? today : null),
        startTime: r.shift_start,
        endTime: r.shift_end,
        shiftStatus: r.active_shift_status,
        checkInIso: r.today_check_in_at,
        checkOutIso: r.today_check_out_at,
        checkInVerificationStatus: r.today_check_in_status,
        checkOutVerificationStatus: r.today_check_out_status,
        leaveStatus: r.on_leave_today > 0 ? "approved_paid" : null,
        now: nowDate,
      });

      const dutyStatus =
        r.on_leave_today > 0
          ? "on_leave"
          : op.isOnDuty
            ? "on_duty"
            : op.operationalStatus === "upcoming" || op.operationalStatus === "awaiting_checkin"
              ? "upcoming"
              : "off_duty";

      return {
        ...r,
        is_overnight: r.shift_start && r.shift_end ? isOvernightShift(r.shift_start, r.shift_end) : false,
        duty_status: dutyStatus,
        attendance_status: op.operationalStatus,
        operational_status: op.operationalStatus,
        operational_label: op.operationalLabel,
        is_on_duty: op.isOnDuty,
        is_late: op.isLate,
        late_minutes: op.lateMinutes,
      };
    })
    .filter((r) => {
      if (shiftFilter && shiftFilter !== "all" && `${r.shift_start || ""}-${r.shift_end || ""}` !== shiftFilter) {
        return false;
      }
      if (!statusFilter || statusFilter === "all") return true;
      return r.duty_status === statusFilter || r.attendance_status === statusFilter || r.operational_status === statusFilter;
    });

  const paged = paginateArray(enriched, pagination);
  return c.json({
    workforce: pagination.hasExplicitPagination ? paged.items : enriched,
    pagination: paged.pagination,
    today,
  });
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
  const employeeId = c.req.query("employeeId");
  const shiftStatus = c.req.query("status");
  const dateFrom = c.req.query("from");
  const dateTo = c.req.query("to");
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 250 });
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden: site outside scope" }, 403);
  }

  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) {
    return c.json({ shifts: [], shiftGroups: [], changeRequests: [], pendingGuards: [], pagination: buildPaginationMeta(0, 1, pagination.pageSize) });
  }

  const today = todayInTimezone();
  const dutyDateExpr = `COALESCE(NULLIF(a.duty_date, ''), ${pgIstDateExpr("a.recorded_at")})`;
  const { clause, params } = sqlInClause(scopedSites);
  const supFilterSql = !ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? ` AND ${shiftSupervisorSql} = ?` : "";
  const supParams = !ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? [ctx.supervisorEmployeeId] : [];

  let whereSql = ` WHERE sh.site_id IN ${clause} AND sh.status != 'draft'${supFilterSql}`;
  const sqlParams: unknown[] = [...params, ...supParams];
  if (dateFrom) {
    whereSql += ` AND sh.shift_date >= ?`;
    sqlParams.push(dateFrom);
  } else {
    whereSql += ` AND sh.shift_date >= (NULLIF(?, '')::date - interval '7 days')::date::text`;
    sqlParams.push(today);
  }
  if (dateTo) {
    whereSql += ` AND sh.shift_date <= ?`;
    sqlParams.push(dateTo);
  }
  if (employeeId && employeeId !== "all") {
    whereSql += ` AND sh.employee_id = ?`;
    sqlParams.push(employeeId);
  }
  if (shiftStatus && shiftStatus !== "all") {
    whereSql += ` AND sh.status = ?`;
    sqlParams.push(shiftStatus);
  }
  if (pagination.search) {
    whereSql += ` AND (LOWER(COALESCE(e.full_name, '')) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?))`;
    const pat = `%${pagination.search}%`;
    sqlParams.push(pat, pat, pat);
  }

  const fromJoin = `
    FROM shifts sh
    JOIN client_sites s ON s.id = sh.site_id
    JOIN clients cl ON cl.id = s.client_id
    LEFT JOIN deployments d ON d.id = sh.deployment_id
    LEFT JOIN contracts ctr ON ctr.id = d.contract_id
    LEFT JOIN employees e ON e.id = sh.employee_id
    LEFT JOIN employees sup ON sup.id = ${shiftSupervisorSql}
  `;

  const countRow = (await db.prepare(`SELECT COUNT(*) as c ${fromJoin} ${whereSql}`).get(...sqlParams)) as { c: number } | undefined;
  const total = Number(countRow?.c || 0);

  const rawShifts = (await db
    .prepare(
      `SELECT sh.id, sh.deployment_id, sh.site_id, sh.employee_id, sh.shift_date,
              sh.start_time, sh.end_time, sh.status, sh.uncovered,
              sh.shift_group_id, sh.name, sh.effective_start_date, sh.effective_end_date,
              sh.recurring, sh.working_days, sh.break_minutes, sh.instructions,
              d.contract_id, ctr.contract_code,
              s.name as site_name, s.security_instructions, cl.name as client_name,
              e.full_name as employee_name, e.employee_code, e.designation, e.photo_url as employee_photo_url,
              sup.full_name as supervisor_name,
              (SELECT a.type FROM attendance a WHERE a.employee_id = sh.employee_id AND a.site_id = sh.site_id AND ${dutyDateExpr} = sh.shift_date ORDER BY a.recorded_at DESC LIMIT 1) as latest_att_type,
              (SELECT a.validation_status FROM attendance a WHERE a.employee_id = sh.employee_id AND a.site_id = sh.site_id AND ${dutyDateExpr} = sh.shift_date ORDER BY a.recorded_at DESC LIMIT 1) as att_validation_status,
              (SELECT rr.status FROM replacement_requests rr WHERE rr.shift_id = sh.id ORDER BY rr.created_at DESC LIMIT 1) as replacement_status
       ${fromJoin}
       ${whereSql}
       ORDER BY sh.shift_date ASC, sh.start_time ASC
       LIMIT ? OFFSET ?`,
    )
    .all(...sqlParams, pagination.limit, pagination.offset)) as Array<Record<string, any>>;

  const shifts = rawShifts.map((sh) => ({
    ...sh,
    duration_minutes: computeShiftDurationMinutes(sh.start_time, sh.end_time),
    is_overnight: isOvernightShift(sh.start_time, sh.end_time),
  }));

  const shiftGroups = (await db
    .prepare(
      `SELECT COALESCE(NULLIF(sh.shift_group_id, ''), COALESCE(sh.employee_id, 'uncovered') || ':' || sh.site_id || ':' || sh.start_time || ':' || sh.end_time) as group_key,
              MAX(sh.name) as shift_name,
              sh.site_id, MAX(s.name) as site_name,
              sh.employee_id, MAX(e.full_name) as employee_name, MAX(e.employee_code) as employee_code,
              sh.start_time, sh.end_time,
              MIN(sh.shift_date) as effective_start_date,
              MAX(sh.shift_date) as effective_end_date,
              COUNT(*) as occurrence_count
       ${fromJoin}
       ${whereSql}
       GROUP BY COALESCE(NULLIF(sh.shift_group_id, ''), COALESCE(sh.employee_id, 'uncovered') || ':' || sh.site_id || ':' || sh.start_time || ':' || sh.end_time),
                sh.site_id, sh.employee_id, sh.start_time, sh.end_time
       ORDER BY MIN(sh.shift_date) ASC, sh.start_time ASC
       LIMIT 150`,
    )
    .all(...sqlParams)) as Array<Record<string, any>>;

  const pendingSql = `
    SELECT d.id, d.contract_id, d.site_id, d.employee_id, d.start_date, d.end_date,
           e.full_name, e.employee_code, e.designation, e.photo_url,
           s.name as site_name, ctr.contract_code, ctr.start_date as contract_start, ctr.end_date as contract_end
    FROM deployments d
    JOIN employees e ON e.id = d.employee_id
    JOIN client_sites s ON s.id = d.site_id
    LEFT JOIN contracts ctr ON ctr.id = d.contract_id
    WHERE d.site_id IN ${clause} AND d.status = 'active' AND d.pending_shift_assignment = 1
      ${!ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? "AND d.supervisor_id = ?" : ""}
    ORDER BY s.name ASC, e.full_name ASC
  `;
  const pendingGuards = await db
    .prepare(pendingSql)
    .all(...params, ...(!ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? [ctx.supervisorEmployeeId] : []));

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

  return c.json({
    shifts,
    shiftGroups: shiftGroups.map((g) => ({
      ...g,
      duration_minutes: computeShiftDurationMinutes(g.start_time, g.end_time),
      is_overnight: isOvernightShift(g.start_time, g.end_time),
    })),
    pendingGuards,
    changeRequests,
    pagination: buildPaginationMeta(total, pagination.page, pagination.pageSize),
  });
});

supervisorWorkforceShiftRoutes.get("/shifts/eligible", requireSupervisorPerm("supervisor.rosters.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId") || "";
  if (!siteId || !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden: valid assigned siteId is required" }, 403);
  }
  const effectiveStart = (c.req.query("effectiveStart") || todayInTimezone()).slice(0, 10);
  const effectiveEnd = (c.req.query("effectiveEnd") || effectiveStart).slice(0, 10);

  const supFilterSql = !ctx.isOpsOrAdmin && ctx.supervisorEmployeeId
    ? " AND (d.supervisor_id = ? OR EXISTS (SELECT 1 FROM shifts shx WHERE shx.employee_id = e.id AND shx.site_id = d.site_id AND shx.supervisor_id = ? AND shx.status != 'cancelled'))"
    : "";
  const supParams = !ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? [ctx.supervisorEmployeeId, ctx.supervisorEmployeeId] : [];

  const assigned = (await db
    .prepare(
      `SELECT d.id as deployment_id, d.contract_id, d.site_id, d.supervisor_id, d.pending_shift_assignment,
              d.start_date as dep_start, d.end_date as dep_end,
              ctr.contract_code, ctr.start_date as contract_start, ctr.end_date as contract_end,
              e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.status,
              s.name as site_name, sup.full_name as supervisor_name
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN contracts ctr ON ctr.id = d.contract_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       WHERE d.site_id = ? AND d.status = 'active' AND e.status = 'active'
         AND UPPER(COALESCE(e.designation, '')) NOT LIKE '%SUPERVISOR%'${supFilterSql}
       ORDER BY e.full_name ASC`,
    )
    .all(siteId, ...supParams)) as Array<Record<string, any>>;

  const prevDate = addDaysIso(effectiveStart, -1);
  const nextDate = addDaysIso(effectiveEnd, 1);

  const employees = await Promise.all(
    assigned.map(async (row) => {
      const existingShifts = (await db
        .prepare(
          `SELECT id, shift_date, start_time, end_time, name, site_id
           FROM shifts
           WHERE employee_id = ? AND status != 'cancelled' AND shift_date >= ? AND shift_date <= ?
           ORDER BY shift_date ASC, start_time ASC
           LIMIT 30`,
        )
        .all(row.id, prevDate, nextDate)) as Array<Record<string, any>>;
      const firstShift = existingShifts[0];
      return {
        ...row,
        is_supervisor: false,
        existing_shifts: existingShifts,
        existing_duty_timing: firstShift ? `${firstShift.shift_date} ${firstShift.start_time}–${firstShift.end_time}` : null,
      };
    }),
  );

  return c.json({ employees });
});

supervisorWorkforceShiftRoutes.post("/shifts/bulk", requireSupervisorPerm("supervisor.rosters.create"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const body = (await c.req.json().catch(() => ({}))) as {
    siteId?: string;
    contractId?: string;
    idempotencyKey?: string;
    groups?: ShiftGroupInput[];
  };

  const siteId = String(body.siteId || "").trim();
  if (!siteId || !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden: site is outside your authorized supervisor scope" }, 403);
  }
  const key = String(body.idempotencyKey || "").trim();
  if (key) {
    const prior = (await db
      .prepare(`SELECT response_json FROM operational_idempotency WHERE scope = 'supervisor_bulk_shifts' AND idempotency_key = ? AND actor_user_id = ?`)
      .get(key, ctx.user.id)) as { response_json: string } | undefined;
    if (prior) return c.json(JSON.parse(prior.response_json));
  }

  let notificationsQueue: NotifyInput[] = [];
  const result = await db.transaction(async () => {
    const site = (await db
      .prepare(
        `SELECT s.id, s.client_id, s.name, cl.organization_id
         FROM client_sites s
         JOIN clients cl ON cl.id = s.client_id
         WHERE s.id = ? AND cl.organization_id = ?`,
      )
      .get(siteId, ctx.user.organization_id)) as { id: string; client_id: string; name: string; organization_id: string } | undefined;
    if (!site) return { status: 404 as const, body: { error: "Site not found" } };

    // Resolve contractId from body or active deployments at this site under this supervisor
    let contractId = String(body.contractId || "").trim();
    if (!contractId) {
      const firstDep = (await db
        .prepare(
          `SELECT contract_id FROM deployments
           WHERE site_id = ? AND status = 'active' AND contract_id IS NOT NULL
             ${!ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? "AND supervisor_id = ?" : ""}
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(siteId, ...(!ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? [ctx.supervisorEmployeeId] : []))) as { contract_id: string } | undefined;
      contractId = firstDep?.contract_id || "";
    }
    if (!contractId) {
      return { status: 400 as const, body: { error: "No active contract found for assigned guards at this site" } };
    }

    const contract = (await db
      .prepare(
        `SELECT ctr.* FROM contracts ctr
         JOIN clients cl ON cl.id = ctr.client_id
         WHERE ctr.id = ? AND ctr.client_id = ? AND cl.organization_id = ?
         FOR UPDATE OF ctr`,
      )
      .get(contractId, site.client_id, ctx.user.organization_id)) as Record<string, any> | undefined;
    if (!contract) return { status: 404 as const, body: { error: "Contract not found" } };

    const res = await validateAndCreateShiftGroups(
      {
        organizationId: ctx.user.organization_id!,
        contractId,
        clientId: site.client_id,
        siteId,
        siteName: site.name,
        contractStart: String(contract.start_date).slice(0, 10),
        contractEnd: String(contract.end_date).slice(0, 10),
        actorUserId: ctx.user.id,
        actorRole: ctx.user.role,
        allowSupervisorScheduling: false,
        restrictToSupervisorEmployeeId: ctx.isOpsOrAdmin ? null : ctx.supervisorEmployeeId,
        disallowSelfEmployeeId: ctx.isOpsOrAdmin ? null : ctx.supervisorEmployeeId,
      },
      body.groups || [],
    );

    if (res.status !== 201) return res;
    notificationsQueue = res.notifications;

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "supervisor_bulk_shifts_created",
      entityType: "shift",
      entityId: res.body.shiftIds[0] || siteId,
      organizationId: ctx.user.organization_id,
      newValue: { siteId, contractId, count: res.body.shiftIds.length },
    });

    const responseBody = { ok: true, ...res.body };
    if (key) {
      await db
        .prepare(
          `INSERT INTO operational_idempotency (id, scope, idempotency_key, actor_user_id, response_json)
           VALUES (?, 'supervisor_bulk_shifts', ?, ?, ?)
           ON CONFLICT (scope, idempotency_key) DO NOTHING`,
        )
        .run(id("idem_"), key, ctx.user.id, JSON.stringify(responseBody));
    }
    return { status: 201 as const, body: responseBody };
  })();

  if (result.status !== 201) return c.json(result.body, result.status);
  const notificationDelivery = await dispatchNotifications(notificationsQueue);
  return c.json({ ...result.body, notificationDelivery }, 201);
});

supervisorWorkforceShiftRoutes.patch("/shifts/:id", requireSupervisorPerm("supervisor.rosters.edit"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const shiftId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    startTime?: string;
    endTime?: string;
    breakMinutes?: number;
    instructions?: string | null;
  };

  const existing = (await db
    .prepare(
      `SELECT sh.*, s.name as site_name, e.user_id as employee_user_id
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE sh.id = ?`,
    )
    .get(shiftId)) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "Shift not found" }, 404);
  if (!assertSiteInScope(ctx, existing.site_id)) return c.json({ error: "Forbidden: site outside scope" }, 403);
  if (existing.employee_id && existing.employee_id === ctx.supervisorEmployeeId) {
    return c.json({ error: "Supervisors cannot modify their own duty shifts" }, 403);
  }
  if (existing.employee_id && !(await employeeInSupervisorScope(ctx, existing.employee_id, existing.site_id))) {
    return c.json({ error: "Forbidden: guard is not under your supervision" }, 403);
  }

  const today = todayInTimezone();
  if (String(existing.shift_date).slice(0, 10) < today || ["completed", "cancelled"].includes(String(existing.status))) {
    return c.json({ error: "Historical or completed shifts cannot be modified" }, 409);
  }
  const hasAtt = await db.prepare(`SELECT id FROM attendance WHERE shift_id = ? LIMIT 1`).get(shiftId);
  if (hasAtt) return c.json({ error: "Shift already has attendance records" }, 409);

  const nextStart = String(body.startTime || existing.start_time).trim();
  const nextEnd = String(body.endTime || existing.end_time).trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(nextStart) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(nextEnd)) {
    return c.json({ error: "Invalid start or end time" }, 400);
  }
  const dur = computeShiftDurationMinutes(nextStart, nextEnd);
  if (dur <= 0 || dur > 960) return c.json({ error: "Invalid shift duration" }, 400);

  if (existing.employee_id) {
    const prevDate = addDaysIso(String(existing.shift_date).slice(0, 10), -1);
    const nextDate = addDaysIso(String(existing.shift_date).slice(0, 10), 1);
    const others = (await db
      .prepare(
        `SELECT id, shift_date, start_time, end_time FROM shifts
         WHERE employee_id = ? AND id != ? AND status != 'cancelled' AND shift_date >= ? AND shift_date <= ?`,
      )
      .all(existing.employee_id, shiftId, prevDate, nextDate)) as Array<{ id: string; shift_date: string; start_time: string; end_time: string }>;
    for (const o of others) {
      if (absoluteIntervalsOverlap(String(existing.shift_date).slice(0, 10), nextStart, nextEnd, String(o.shift_date).slice(0, 10), o.start_time, o.end_time)) {
        return c.json({ error: "Overlapping shift conflict detected" }, 409);
      }
    }
  }

  const nextName = String(body.name ?? existing.name ?? `${nextStart}–${nextEnd}`).trim().slice(0, 100);
  const nextBreak = body.breakMinutes !== undefined ? Number(body.breakMinutes) : Number(existing.break_minutes || 0);
  await db
    .prepare(`UPDATE shifts SET name = ?, start_time = ?, end_time = ?, break_minutes = ?, instructions = ?, updated_at = ? WHERE id = ?`)
    .run(nextName, nextStart, nextEnd, nextBreak, body.instructions !== undefined ? body.instructions : existing.instructions, nowIso(), shiftId);

  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_shift_updated",
    entityType: "shift",
    entityId: shiftId,
    organizationId: ctx.user.organization_id,
    previousValue: {
      startTime: existing.start_time,
      endTime: existing.end_time,
      name: existing.name,
      breakMinutes: existing.break_minutes,
    },
    newValue: { startTime: nextStart, endTime: nextEnd, name: nextName, breakMinutes: nextBreak },
  });

  if (existing.employee_user_id) {
    await dispatchNotifications([
      {
        userId: existing.employee_user_id,
        title: "Shift timing updated",
        body: `${existing.site_name} (${existing.shift_date}): ${nextName} ${nextStart}–${nextEnd}`,
        category: "shift",
        meta: { shiftId, siteId: existing.site_id, path: "/app/employee/duty" },
        dedupeKey: `sup_shift_edit:${shiftId}:${nextStart}:${nextEnd}`,
      },
    ]);
  }
  return c.json({ ok: true });
});

supervisorWorkforceShiftRoutes.post("/shifts/:id/cancel", requireSupervisorPerm("supervisor.rosters.edit"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const shiftId = c.req.param("id");
  const existing = (await db
    .prepare(
      `SELECT sh.*, s.name as site_name, e.user_id as employee_user_id
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE sh.id = ?`,
    )
    .get(shiftId)) as Record<string, any> | undefined;
  if (!existing) return c.json({ error: "Shift not found" }, 404);
  if (!assertSiteInScope(ctx, existing.site_id)) return c.json({ error: "Forbidden" }, 403);
  if (existing.employee_id && existing.employee_id === ctx.supervisorEmployeeId) {
    return c.json({ error: "Supervisors cannot cancel their own duty shifts" }, 403);
  }
  if (existing.employee_id && !(await employeeInSupervisorScope(ctx, existing.employee_id, existing.site_id))) {
    return c.json({ error: "Forbidden: guard is not under your supervision" }, 403);
  }
  const today = todayInTimezone();
  if (String(existing.shift_date).slice(0, 10) < today || existing.status === "completed") {
    return c.json({ error: "Historical or completed shifts cannot be cancelled" }, 409);
  }
  await db.prepare(`UPDATE shifts SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(nowIso(), shiftId);
  await auditExtended({
    actorUserId: ctx.user.id,
    action: "supervisor_shift_cancelled",
    entityType: "shift",
    entityId: shiftId,
    organizationId: ctx.user.organization_id,
    previousValue: { status: existing.status, shiftDate: existing.shift_date },
    newValue: { status: "cancelled" },
  });
  if (existing.employee_user_id) {
    await dispatchNotifications([
      {
        userId: existing.employee_user_id,
        title: "Duty shift cancelled",
        body: `Your shift at ${existing.site_name} on ${existing.shift_date} (${existing.start_time}–${existing.end_time}) was cancelled.`,
        category: "shift",
        meta: { shiftId, siteId: existing.site_id, path: "/app/employee/duty" },
        dedupeKey: `sup_shift_cancel:${shiftId}`,
      },
    ]);
  }
  return c.json({ ok: true });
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
