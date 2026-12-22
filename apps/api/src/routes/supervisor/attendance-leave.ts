import { shiftSupervisorSql } from "../../services/shift-reporting.js";
import { Hono } from "hono";
import { supervisorManualAttendanceSchema } from "@sentricore/shared";
import { db, id, nowIso } from "../../db/index.js";
import {
  assertSiteInScope,
  employeeInSupervisorScope,
  requireSupervisorPerm,
  sqlInClause,
} from "../../middleware/supervisor-scope.js";
import { auditExtended } from "../../services/audit.js";
import { enqueueTimesheetRecalculation, syncDailyTimesheetsForScope } from "../../services/attendance-timesheet-engine.js";
import { isAttendancePeriodFinalizedForScope, evaluateAttendanceFlaggedException, validateManualAttendance } from "../../services/attendance-integrity.js";
import { resolveDataScope } from "../../services/data-isolation.js";
import { dispatchNotifications, notify, notifyRole, type NotifyInput } from "../../services/notifications.js";
import { resolveSiteScopeIds } from "./helpers.js";
import {
  buildPaginationMeta,
  currentMonthInTimezone,
  paginateArray,
  parsePagination,
  pgIstDateExpr,
  resolveOperationalShiftStatus,
  todayInTimezone,
} from "../../lib/timezone-and-pagination.js";

const managerSql = `COALESCE(a.supervisor_id, ${shiftSupervisorSql})`;
const reviewScopeSql = `COALESCE(sh.management_mode, '') NOT IN ('admin_managed','not_assigned')
  AND (${managerSql} = ? OR (${managerSql} IS NULL AND e.reporting_manager_id = ?))`;

// A different duty at this site cannot grant approval rights for this punch.
async function canReviewAttendance(ctx: Parameters<typeof employeeInSupervisorScope>[0],
  att: { id: string; employee_id: string; site_id: string }) {
  if (!await employeeInSupervisorScope(ctx, att.employee_id, att.site_id)) return false;
  if (ctx.isOpsOrAdmin) return true;
  return Boolean(await db.prepare(`
    SELECT a.id FROM attendance a JOIN employees e ON e.id = a.employee_id
    LEFT JOIN shifts sh ON sh.id = a.shift_id
    LEFT JOIN deployments d ON d.id = COALESCE(sh.deployment_id, a.deployment_id)
    WHERE a.id = ? AND ${reviewScopeSql}
  `).get(att.id, ctx.supervisorEmployeeId, ctx.user.id));
}

export const supervisorAttendanceLeaveRoutes = new Hono();

// ─── MODULE 05: ATTENDANCE VERIFICATION, CORRECTIONS & MANUAL FALLBACK ──────

supervisorAttendanceLeaveRoutes.get("/attendance", requireSupervisorPerm("supervisor.attendance.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  const employeeId = c.req.query("employeeId");
  const shiftId = c.req.query("shiftId");
  const from = c.req.query("from");
  const to = c.req.query("to");
  const allDates = c.req.query("allDates") === "true" || c.req.query("allDates") === "1";
  const tab = c.req.query("tab") || "today";
  const today = todayInTimezone();
  const date = c.req.query("date") || today;
  const pagination = parsePagination(c.req.query(), {
    defaultPageSize: 25,
    maxPageSize: 250,
    defaultSortBy: "recorded_at",
    defaultSortDir: "desc",
  });
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden: site outside assigned scope" }, 403);
  }
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) {
    return c.json({ date, records: [], sessions: [], summary: {}, pagination: buildPaginationMeta(0, pagination.page, pagination.pageSize) });
  }

  const { clause, params } = sqlInClause(scopedSites);
  const dutyDateExpr = `COALESCE(NULLIF(a.duty_date, ''), ${pgIstDateExpr("a.recorded_at")})`;
  const supGuardFilter = !ctx.isOpsOrAdmin && ctx.supervisorEmployeeId
    ? ` AND ${reviewScopeSql}`
    : "";
  const supGuardParams = !ctx.isOpsOrAdmin && ctx.supervisorEmployeeId ? [ctx.supervisorEmployeeId, ctx.user.id] : [];

  let extraFilter = "";
  const extraParams: unknown[] = [];
  const filterByExactDate =
    !allDates &&
    !from &&
    !to &&
    (tab === "today" || Boolean(c.req.query("date")) || !["pending", "outstanding", "approved", "rejected", "incomplete", "all"].includes(tab));

  if (filterByExactDate) {
    extraFilter += ` AND ${dutyDateExpr} = ?`;
    extraParams.push(date);
  }
  if (from) {
    extraFilter += ` AND ${dutyDateExpr} >= ?`;
    extraParams.push(from);
  }
  if (to) {
    extraFilter += ` AND ${dutyDateExpr} <= ?`;
    extraParams.push(to);
  }
  if (tab === "pending" || tab === "outstanding") {
    extraFilter += ` AND a.validation_status IN ('pending', 'needs_review', 'pending_verification')`;
  } else if (tab === "approved") {
    extraFilter += ` AND a.validation_status = 'validated' AND NOT (a.type = 'check_in' AND a.check_out_id IS NULL) AND NOT (a.type = 'check_out' AND a.check_in_id IS NULL)`;
  } else if (tab === "rejected") {
    extraFilter += ` AND a.validation_status = 'rejected'`;
  } else if (tab === "incomplete") {
    extraFilter += ` AND ((a.type = 'check_in' AND a.check_out_id IS NULL) OR (a.type = 'check_out' AND a.check_in_id IS NULL))`;
  }
  if (employeeId && employeeId !== "all") {
    extraFilter += ` AND a.employee_id = ?`;
    extraParams.push(employeeId);
  }
  if (shiftId && shiftId !== "all") {
    extraFilter += ` AND a.shift_id = ?`;
    extraParams.push(shiftId);
  }
  if (pagination.search) {
    extraFilter += ` AND (LOWER(e.full_name) LIKE LOWER(?) OR LOWER(COALESCE(e.employee_code, '')) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?))`;
    const pat = `%${pagination.search}%`;
    extraParams.push(pat, pat, pat);
  }

  const records = await db
    .prepare(
      `SELECT a.id, a.employee_id, a.site_id, a.shift_id, a.type, a.recorded_at,
              ${dutyDateExpr} as duty_date,
              a.server_validated, a.validation_status, a.latitude, a.longitude, a.accuracy_meters, a.qr_verified,
              a.late_minutes, a.overtime_minutes, a.notes, a.source, a.flagged,
              a.flag_reason, a.verified_by, a.verified_at, a.verification_remarks,
              a.scheduled_work_minutes, a.actual_work_minutes, a.short_minutes, a.potential_overtime_minutes,
              a.check_in_id, a.check_out_id, a.data_scope,
              e.employee_code, e.full_name, e.designation, e.photo_url,
              s.name as site_name, cl.name as client_name,
              COALESCE(a.scheduled_start_time, sh.start_time) as scheduled_start,
              COALESCE(a.scheduled_end_time, sh.end_time) as scheduled_end,
              sh.name as shift_name,
              sup.full_name as supervisor_name,
              verifier.full_name as verified_by_name,
              ci.recorded_at as paired_check_in_at, ci.latitude as check_in_lat, ci.longitude as check_in_lng,
              ci.accuracy_meters as check_in_accuracy, ci.validation_status as check_in_validation_status,
              ci.source as check_in_source, ci.flagged as check_in_flagged, ci.flag_reason as check_in_flag_reason,
              co.validation_status as check_out_validation_status
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       JOIN client_sites s ON s.id = a.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN shifts sh ON sh.id = a.shift_id
       LEFT JOIN deployments d ON d.id = COALESCE(sh.deployment_id, a.deployment_id)
       LEFT JOIN employees sup ON sup.id = ${managerSql}
       LEFT JOIN users verifier ON verifier.id = a.verified_by
       LEFT JOIN attendance ci ON ci.id = a.check_in_id
       LEFT JOIN attendance co ON co.id = a.check_out_id
       WHERE a.site_id IN ${clause}
         ${extraFilter}
         ${supGuardFilter}
       ORDER BY a.recorded_at DESC
       LIMIT 500`,
    )
    .all(...params, ...extraParams, ...supGuardParams) as any[];

  const nowDate = new Date();
  const allSessions = records
    .filter((r) => r.type === "check_out" || (r.type === "check_in" && !r.check_out_id))
    .map((r) => {
      const isCheckOut = r.type === "check_out";
      const checkInIso = isCheckOut ? r.paired_check_in_at : r.recorded_at;
      const checkOutIso = isCheckOut ? r.recorded_at : null;
      const isIncomplete = (!isCheckOut && !r.check_out_id) || (isCheckOut && !r.check_in_id);
      const ciValStatus = isCheckOut ? r.check_in_validation_status : r.validation_status;
      const coValStatus = isCheckOut ? r.validation_status : r.check_out_validation_status;

      const op = resolveOperationalShiftStatus({
        dutyDate: r.duty_date,
        startTime: r.scheduled_start,
        endTime: r.scheduled_end,
        checkInIso,
        checkOutIso,
        checkInVerificationStatus: ciValStatus,
        checkOutVerificationStatus: coValStatus,
        now: nowDate,
      });
      const flagEval = evaluateAttendanceFlaggedException(r, {
        flagged: r.check_in_flagged,
        flag_reason: r.check_in_flag_reason,
        validation_status: r.check_in_validation_status,
        source: r.check_in_source,
        accuracy_meters: r.check_in_accuracy,
      });

      return {
        ...r,
        check_in_id: isCheckOut ? r.check_in_id : r.id,
        check_in_at: checkInIso,
        check_in_lat: isCheckOut ? r.check_in_lat : r.latitude,
        check_in_lng: isCheckOut ? r.check_in_lng : r.longitude,
        check_in_accuracy: isCheckOut ? r.check_in_accuracy : r.accuracy_meters,
        check_out_id: isCheckOut ? r.id : null,
        check_out_at: checkOutIso,
        check_out_lat: isCheckOut ? r.latitude : null,
        check_out_lng: isCheckOut ? r.longitude : null,
        check_out_accuracy: isCheckOut ? r.accuracy_meters : null,
        is_incomplete: isIncomplete,
        validation_status: isIncomplete && r.validation_status === "validated" ? "pending_verification" : r.validation_status,
        operational_status: op.operationalStatus,
        operational_label: op.operationalLabel,
        is_flagged_exception: flagEval.flagged,
        flag_reasons: flagEval.reasons,
      };
    });

  const pagedSessions = paginateArray(allSessions, pagination);

  const scheduledShifts = await db
    .prepare(
      `SELECT sh.id, sh.employee_id, sh.site_id, sh.shift_date, sh.start_time, sh.end_time, sh.status as shift_status, sh.uncovered,
              e.employee_code, e.full_name, e.designation, s.name as site_name
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN employees e ON e.id = sh.employee_id
       WHERE sh.site_id IN ${clause} AND sh.shift_date = ? AND sh.status != 'cancelled'
       ORDER BY sh.start_time ASC`,
    )
    .all(...params, date) as any[];

  // Look up actual attendance pairs for the target date's scheduled shifts so active shifts aren't falsely flagged absent/missing checkout
  const dateAttendanceRows = (await db
    .prepare(
      `SELECT a.id, a.shift_id, a.employee_id, a.type, a.recorded_at, a.validation_status, a.late_minutes
       FROM attendance a
       WHERE a.site_id IN ${clause} AND ${dutyDateExpr} = ?`,
    )
    .all(...params, date)) as Array<Record<string, any>>;

  const onLeaveIds = new Set(
    (
      await db
        .prepare(
          `SELECT lr.employee_id FROM leave_requests lr
           JOIN deployments d ON d.employee_id = lr.employee_id AND d.status = 'active'
           WHERE d.site_id IN ${clause} AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?`,
        )
        .all(...params, date, date) as Array<{ employee_id: string }>
    ).map((r) => r.employee_id),
  );

  const missingCheckins: any[] = [];
  const missingCheckouts: any[] = [];
  const upcomingShifts: any[] = [];
  let checkedInCount = 0;
  let checkedOutCount = 0;
  let onDutyCount = 0;

  for (const sh of scheduledShifts) {
    if (!sh.employee_id) continue;
    const ci = dateAttendanceRows.find((a) => a.type === "check_in" && (a.shift_id ? a.shift_id === sh.id : a.employee_id === sh.employee_id));
    const co = dateAttendanceRows.find((a) => a.type === "check_out" && (a.shift_id ? a.shift_id === sh.id : a.employee_id === sh.employee_id));
    if (ci) checkedInCount += 1;
    if (co) checkedOutCount += 1;

    const op = resolveOperationalShiftStatus({
      dutyDate: sh.shift_date,
      startTime: sh.start_time,
      endTime: sh.end_time,
      shiftStatus: sh.shift_status,
      checkInIso: ci?.recorded_at ?? null,
      checkOutIso: co?.recorded_at ?? null,
      checkInVerificationStatus: ci?.validation_status ?? null,
      checkOutVerificationStatus: co?.validation_status ?? null,
      leaveStatus: onLeaveIds.has(sh.employee_id) ? "approved_paid" : null,
      now: nowDate,
    });
    if (op.isOnDuty) onDutyCount += 1;
    if (op.operationalStatus === "upcoming" || op.operationalStatus === "awaiting_checkin") {
      upcomingShifts.push({ ...sh, operational_status: op.operationalStatus, operational_label: op.operationalLabel });
    } else if (op.operationalStatus === "absent") {
      missingCheckins.push({ ...sh, operational_status: op.operationalStatus, operational_label: op.operationalLabel });
    } else if (op.operationalStatus === "missing_checkout") {
      missingCheckouts.push({ ...sh, operational_status: op.operationalStatus, operational_label: op.operationalLabel });
    }
  }

  const outstandingPendingRow = (await db
    .prepare(
      `SELECT COUNT(*) as c
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN shifts sh ON sh.id = a.shift_id
       LEFT JOIN deployments d ON d.id = COALESCE(sh.deployment_id, a.deployment_id)
       WHERE a.site_id IN ${clause}
         ${supGuardFilter}
         AND (a.type = 'check_out' OR (a.type = 'check_in' AND a.check_out_id IS NULL))
         AND a.validation_status IN ('pending', 'needs_review', 'pending_verification')`,
    )
    .get(...params, ...supGuardParams)) as { c: number } | undefined;

  const summary = {
    scheduled: scheduledShifts.filter((s) => s.employee_id).length,
    checkedIn: checkedInCount,
    checkedOut: checkedOutCount,
    onDuty: onDutyCount,
    upcoming: upcomingShifts.length,
    present: checkedInCount,
    onLeave: onLeaveIds.size,
    absent: missingCheckins.length,
    late: dateAttendanceRows.filter((r) => r.type === "check_in" && (r.late_minutes || 0) > 0).length,
    pendingVerification: allSessions.filter((r) => ["pending", "needs_review", "pending_verification"].includes(r.validation_status)).length,
    outstandingPending: Number(outstandingPendingRow?.c || 0),
    exceptions: allSessions.filter((r) => r.is_flagged_exception || r.validation_status === "rejected").length,
    missingCheckouts: missingCheckouts.length,
  };

  return c.json({
    date,
    today,
    summary,
    records,
    sessions: pagedSessions.items,
    pagination: pagedSessions.pagination,
    missingCheckins,
    missingCheckouts,
    upcomingShifts,
  });
});

supervisorAttendanceLeaveRoutes.get("/attendance/live", requireSupervisorPerm("supervisor.attendance.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ records: [] });
  const { clause, params } = sqlInClause(scopedSites);

  const records = await db
    .prepare(
      `SELECT a.id, a.employee_id, a.site_id, a.shift_id, a.type, a.recorded_at,
              a.server_validated, a.validation_status, a.latitude, a.longitude, a.accuracy_meters, a.qr_verified,
              a.late_minutes, a.notes, a.source, a.flagged, a.flag_reason, a.verified_by, a.verified_at,
              e.employee_code, e.full_name, e.designation, s.name as site_name
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       JOIN client_sites s ON s.id = a.site_id
       WHERE a.site_id IN ${clause} AND NULLIF(a.recorded_at, '')::timestamptz >= CURRENT_TIMESTAMP - interval '36 hours'
       ORDER BY a.recorded_at DESC LIMIT 100`,
    )
    .all(...params);
  return c.json({ records });
});

supervisorAttendanceLeaveRoutes.get("/attendance/monthly", requireSupervisorPerm("supervisor.attendance.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  const month = c.req.query("month") || currentMonthInTimezone();
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 200 });
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ month, summary: [], pagination: buildPaginationMeta(0, 1, pagination.pageSize) });
  const { clause, params } = sqlInClause(scopedSites);
  const dutyDateExpr = `COALESCE(NULLIF(a.duty_date, ''), ${pgIstDateExpr("a.recorded_at")})`;

  const summary = await db
    .prepare(
      `SELECT e.id as employee_id, e.employee_code, e.full_name, e.designation, s.name as site_name,
              COUNT(DISTINCT CASE WHEN a.type = 'check_in' THEN ${dutyDateExpr} END) as present_shifts,
              COUNT(DISTINCT CASE WHEN a.type = 'check_in' AND a.late_minutes > 0 THEN ${dutyDateExpr} END) as late_arrivals,
              COALESCE(SUM(CASE WHEN a.type = 'check_out' AND a.validation_status = 'validated' THEN COALESCE(a.actual_work_minutes, 0) ELSE 0 END), 0) as verified_minutes_from_att,
              COALESCE(SUM(a.overtime_minutes), 0) as overtime_minutes,
              (SELECT COALESCE(mas.verified_regular_payable_minutes, 0) FROM monthly_attendance_summaries mas
               WHERE mas.employee_id = e.id AND mas.organization_id = e.organization_id
                 AND mas.data_scope = e.data_scope AND mas.period_month = ? LIMIT 1) as ts_verified_minutes,
              (SELECT COALESCE(mas.actual_working_minutes, 0) FROM monthly_attendance_summaries mas
               WHERE mas.employee_id = e.id AND mas.organization_id = e.organization_id
                 AND mas.data_scope = e.data_scope AND mas.period_month = ? LIMIT 1) as ts_actual_minutes,
              (SELECT COUNT(*) FROM shifts sh WHERE sh.employee_id = e.id AND sh.site_id IN ${clause} AND substr(sh.shift_date, 1, 7) = ? AND sh.status != 'cancelled') as scheduled_shifts,
              (SELECT COUNT(*) FROM leave_requests lr WHERE lr.employee_id = e.id AND lr.status = 'approved' AND substr(lr.start_date, 1, 7) = ?) as approved_leaves,
              (SELECT COUNT(*) FROM attendance_corrections ac WHERE ac.employee_id = e.id AND ac.status = 'pending' AND substr(ac.shift_date, 1, 7) = ?) as pending_corrections,
              (SELECT COALESCE(SUM(ot.approved_hours), 0) FROM overtime_requests ot WHERE ot.employee_id = e.id AND ot.status = 'approved' AND substr(ot.shift_date, 1, 7) = ?) as approved_overtime_hours
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN attendance a ON a.employee_id = e.id AND a.site_id = d.site_id AND substr(${dutyDateExpr}, 1, 7) = ?
       WHERE d.site_id IN ${clause} AND d.status = 'active'
       GROUP BY e.id, e.organization_id, e.data_scope, s.id
       ORDER BY s.name, e.full_name`,
    )
    .all(month, month, ...params, month, month, month, month, month, ...params) as any[];

  const mapped = summary.map((row) => {
    const actualMin = Number(row.ts_actual_minutes || row.verified_minutes_from_att || 0);
    const verifiedMin = Number(row.ts_verified_minutes || row.verified_minutes_from_att || 0);
    return {
      ...row,
      absent_shifts: Math.max(0, (row.scheduled_shifts || 0) - (row.present_shifts || 0) - (row.approved_leaves || 0)),
      actual_hours: Number((actualMin / 60).toFixed(2)),
      verified_hours: Number((verifiedMin / 60).toFixed(2)),
      recorded_hours: Number((verifiedMin / 60).toFixed(2)),
    };
  });
  const paged = paginateArray(mapped, pagination);
  return c.json({
    month,
    summary: pagination.hasExplicitPagination ? paged.items : mapped,
    pagination: paged.pagination,
  });
});

supervisorAttendanceLeaveRoutes.post(
  "/attendance/:id/verify",
  requireSupervisorPerm("supervisor.attendance.verify"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const attId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as { remarks?: string; decision?: "approved" | "rejected" };

    if (body.decision && !["approved", "rejected"].includes(body.decision)) {
      return c.json({ error: "Invalid review decision" }, 400);
    }

    const rejected = body.decision === "rejected";
    const status = rejected ? "rejected" : "validated";
    const remarks = String(body.remarks || "").trim();

    if (rejected && !remarks) {
      return c.json({ error: "Rejection reason required" }, 400);
    }

    const att = await db.prepare(`SELECT * FROM attendance WHERE id = ?`).get(attId) as any;
    if (!att) return c.json({ error: "Attendance record not found" }, 404);

    if (ctx.supervisorEmployeeId && att.employee_id === ctx.supervisorEmployeeId) {
      return c.json({ error: "Supervisors cannot approve or reject their own attendance" }, 403);
    }

    if (!await canReviewAttendance(ctx, att)) {
      return c.json({
        error: "Employee is outside your reporting scope"
      }, 403);
    }

    if (!assertSiteInScope(ctx, att.site_id)) {
      return c.json({ error: "Forbidden: attendance record belongs to unassigned site" }, 403);
    }

    if (!["pending", "needs_review", "pending_verification"].includes(att.validation_status)) {
      return c.json({ error: "Attendance record is already verified" }, 409);
    }

    if (!rejected && att.type === "check_in" && !att.check_out_id) {
      const pairedCo = await db.prepare(`SELECT id FROM attendance WHERE check_in_id = ? AND type = 'check_out' LIMIT 1`).get(att.id);
      if (!pairedCo) {
        return c.json({ error: "Cannot approve incomplete attendance: check-out is missing" }, 409);
      }
    }
    if (!rejected && att.type === "check_out" && !att.check_in_id) {
      const pairedCi = await db.prepare(`SELECT id FROM attendance WHERE check_out_id = ? AND type = 'check_in' LIMIT 1`).get(att.id);
      if (!pairedCi) {
        return c.json({ error: "Cannot approve incomplete attendance: check-in is missing" }, 409);
      }
    }

    const linkedId = att.check_in_id || att.check_out_id;
    const linkedRow = linkedId
      ? ((await db.prepare(`SELECT * FROM attendance WHERE id = ?`).get(linkedId)) as Record<string, any> | undefined)
      : null;
    const flagCheck = evaluateAttendanceFlaggedException(att, linkedRow);
    if (flagCheck.flagged && remarks.length < 3) {
      return c.json(
        {
          error: `A meaningful reason (min 3 chars) is required to ${rejected ? "reject" : "approve"} flagged/exception attendance (${flagCheck.reasons.join("; ")})`,
        },
        400,
      );
    }

    const date = String(att.duty_date || new Date(att.recorded_at)
      .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })).slice(0, 10);

    const empVerifyMeta = (await db
      .prepare(`SELECT organization_id, branch_id, data_scope FROM employees WHERE id = ?`)
      .get(att.employee_id)) as { organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;

    if (empVerifyMeta?.organization_id) {
      const periodLock = await isAttendancePeriodFinalizedForScope({
        organizationId: empVerifyMeta.organization_id,
        branchId: empVerifyMeta.branch_id ?? null,
        dataScope: resolveDataScope(empVerifyMeta.data_scope),
        periodMonth: date.slice(0, 7),
      });
      if (periodLock.finalized) {
        return c.json({ error: "Attendance period is finalized" }, 409);
      }
    }

    if (!rejected) {
      const eligible = await db.prepare(`
        SELECT d.id
        FROM deployments d
        JOIN contracts ct ON ct.id = d.contract_id
        WHERE d.employee_id = ?
          AND d.site_id = ?
          AND COALESCE(d.data_scope, 'production') = ?
          AND ct.status IN ('active', 'approved', 'expired', 'completed')
          AND ct.approval_status = 'approved'
          AND d.start_date <= ?
          AND (d.end_date IS NULL OR d.end_date >= ?)
          AND ct.start_date <= ?
          AND ct.end_date >= ?
        LIMIT 1
      `).get(att.employee_id, att.site_id, resolveDataScope(empVerifyMeta?.data_scope), date, date, date, date);

      if (!eligible) {
        return c.json({
          error: "Attendance outside eligible contract or assignment dates"
        }, 409);
      }
    }

    const now = nowIso();
    // Preserve recorded_at strictly — only update verification metadata
    const reviewApplied = await db.transaction(async () => {
      const updated = await db.prepare(
        `UPDATE attendance
         SET validation_status = ?, server_validated = ?, flagged = ?,
             verified_by = ?, verified_at = ?, verification_remarks = ?
         WHERE id = ?
 AND validation_status IN ('pending', 'needs_review', 'pending_verification')`,
      ).run(status, rejected ? 0 : 1, rejected ? 1 : 0, ctx.user.id, now, remarks || "Verified by field supervisor", attId);

      if (updated.changes !== 1) return false;

      const pairedId = att.check_in_id || att.check_out_id;
      if (pairedId) {
        await db.prepare(
          `UPDATE attendance
           SET validation_status = ?, server_validated = ?, flagged = ?,
               verified_by = ?, verified_at = ?, verification_remarks = ?
           WHERE id = ?
             AND validation_status IN ('pending', 'needs_review', 'pending_verification')`,
        ).run(status, rejected ? 0 : 1, rejected ? 1 : 0, ctx.user.id, now, remarks || "Verified by field supervisor", pairedId);
      }

      if (!rejected) await db.prepare(
        `INSERT INTO attendance_verifications (id, attendance_id, site_id, supervisor_user_id, decision, remarks)
         VALUES (?, ?, ?, ?, 'verified', ?)`,
      ).run(id("attv_"), attId, att.site_id, ctx.user.id, body.remarks || null);

      const empScopeRow = await db.prepare(`SELECT organization_id, branch_id, data_scope FROM employees WHERE id = ?`).get(att.employee_id) as { organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;
      if (empScopeRow?.organization_id) {
        await enqueueTimesheetRecalculation({
          organizationId: empScopeRow.organization_id,
          branchId: empScopeRow.branch_id ?? null,
          dataScope: resolveDataScope(empScopeRow.data_scope),
          employeeId: att.employee_id,
          shiftId: att.shift_id ?? null,
          dutyDate: date,
          sourceEvent: rejected ? "supervisor_reject" : "supervisor_verify",
          sourceEntityId: attId,
        });
      }
      return true;
    })();

    if (!reviewApplied) {
      return c.json({ error: "Attendance already reviewed" }, 409);
    }

    const emp = await db.prepare(`SELECT user_id, full_name, organization_id, data_scope FROM employees WHERE id = ?`).get(att.employee_id) as
      | { user_id: string | null; full_name: string; organization_id: string; data_scope?: string }
      | undefined;
    const flagDate = String(att.duty_date || att.recorded_at || "").slice(0, 10);
    if (emp?.organization_id && flagDate.length === 10) {
      await syncDailyTimesheetsForScope({
        organizationId: emp.organization_id,
        dataScope: resolveDataScope(emp.data_scope),
        fromDate: flagDate,
        toDate: flagDate,
      }).catch(() => {});
    }
    if (emp?.user_id) {
      await dispatchNotifications([
        {
          userId: emp.user_id,
          title: rejected ? "Attendance rejected" : "Attendance verified",
          body: `Your ${att.type.replace("_", " ")} on ${date} was ${rejected ? "rejected" : "approved"} by supervisor.${remarks ? ` Reason: ${remarks}` : ""}`,
          category: "attendance",
          meta: { attendanceId: attId, path: "/app/employee/attendance" },
          dedupeKey: `att_review:${attId}:${status}`,
        },
      ]);
    }

    await auditExtended({
      actorUserId: ctx.user.id,
      action: rejected ? "supervisor_attendance_rejected" : "supervisor_attendance_verified",
      entityType: "attendance",
      entityId: attId,
      previousValue: { validation_status: att.validation_status },
      newValue: { validation_status: status, siteId: att.site_id },
      reason: body.remarks || undefined,
    });

    return c.json({ ok: true, validationStatus: status, verifiedAt: now });
  },
);

supervisorAttendanceLeaveRoutes.post(
  "/attendance/bulk-verify",
  requireSupervisorPerm("supervisor.attendance.verify"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const body = (await c.req.json().catch(() => ({}))) as {
      ids?: string[];
      decision?: "approved" | "rejected";
      remarks?: string;
    };
    const ids = Array.from(new Set((body.ids || []).map(String).filter(Boolean)));
    const rejected = body.decision === "rejected";
    const status = rejected ? "rejected" : "validated";
    const remarks = String(body.remarks || "").trim();
    if (!ids.length) return c.json({ error: "Select at least one attendance record" }, 400);
    if (rejected && !remarks) return c.json({ error: "Rejection reason required" }, 400);

    const now = nowIso();
    const notificationsToSend: NotifyInput[] = [];
    const processed: string[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];

    await db.transaction(async () => {
      for (const attId of ids) {
        const att = (await db.prepare(`SELECT * FROM attendance WHERE id = ? FOR UPDATE`).get(attId)) as any;
        if (!att) {
          skipped.push({ id: attId, reason: "Not found" });
          continue;
        }
        if (ctx.supervisorEmployeeId && att.employee_id === ctx.supervisorEmployeeId) {
          skipped.push({ id: attId, reason: "Self-approval prohibited" });
          continue;
        }
        if (!assertSiteInScope(ctx, att.site_id) || !(await canReviewAttendance(ctx, att))) {
          skipped.push({ id: attId, reason: "Outside supervisor scope" });
          continue;
        }
        if (!["pending", "needs_review", "pending_verification"].includes(att.validation_status)) {
          skipped.push({ id: attId, reason: "Already reviewed" });
          continue;
        }
        if (!rejected && att.type === "check_in" && !att.check_out_id) {
          const pairedCo = await db.prepare(`SELECT id FROM attendance WHERE check_in_id = ? AND type = 'check_out' LIMIT 1`).get(att.id);
          if (!pairedCo) {
            skipped.push({ id: attId, reason: "Incomplete: check-out missing" });
            continue;
          }
        }
        if (!rejected && att.type === "check_out" && !att.check_in_id) {
          const pairedCi = await db.prepare(`SELECT id FROM attendance WHERE check_out_id = ? AND type = 'check_in' LIMIT 1`).get(att.id);
          if (!pairedCi) {
            skipped.push({ id: attId, reason: "Incomplete: check-in missing" });
            continue;
          }
        }
        const linkedId = att.check_in_id || att.check_out_id;
        const linkedRow = linkedId
          ? ((await db.prepare(`SELECT * FROM attendance WHERE id = ?`).get(linkedId)) as Record<string, any> | undefined)
          : null;
        const flagCheck = evaluateAttendanceFlaggedException(att, linkedRow);
        if (flagCheck.flagged && remarks.length < 3) {
          skipped.push({ id: attId, reason: "Reason required for flagged/exception attendance" });
          continue;
        }
        const date = String(att.duty_date || new Date(att.recorded_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })).slice(0, 10);
        const empMetaBulk = (await db
          .prepare(`SELECT organization_id, branch_id, data_scope FROM employees WHERE id = ?`)
          .get(att.employee_id)) as { organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;
        if (empMetaBulk?.organization_id) {
          const periodLock = await isAttendancePeriodFinalizedForScope({
            organizationId: empMetaBulk.organization_id,
            branchId: empMetaBulk.branch_id ?? null,
            dataScope: resolveDataScope(empMetaBulk.data_scope),
            periodMonth: date.slice(0, 7),
          });
          if (periodLock.finalized) {
            skipped.push({ id: attId, reason: "Period finalized" });
            continue;
          }
        }
        const updated = await db
          .prepare(
            `UPDATE attendance
             SET validation_status = ?, server_validated = ?, flagged = ?,
                 verified_by = ?, verified_at = ?, verification_remarks = ?
             WHERE id = ? AND validation_status IN ('pending', 'needs_review', 'pending_verification')`,
          )
          .run(status, rejected ? 0 : 1, rejected ? 1 : 0, ctx.user.id, now, remarks || "Bulk verified by supervisor", attId);

        if (updated.changes === 1) {
          const pairedId = att.check_in_id || att.check_out_id;
          if (pairedId) {
            await db
              .prepare(
                `UPDATE attendance
                 SET validation_status = ?, server_validated = ?, flagged = ?,
                     verified_by = ?, verified_at = ?, verification_remarks = ?
                 WHERE id = ? AND validation_status IN ('pending', 'needs_review', 'pending_verification')`,
              )
              .run(status, rejected ? 0 : 1, rejected ? 1 : 0, ctx.user.id, now, remarks || "Bulk verified by supervisor", pairedId);
          }
          processed.push(attId);
          const emp = (await db.prepare(`SELECT user_id, organization_id, branch_id, data_scope FROM employees WHERE id = ?`).get(att.employee_id)) as { user_id: string | null; organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;
          if (emp?.organization_id) {
            await enqueueTimesheetRecalculation({
              organizationId: emp.organization_id,
              branchId: emp.branch_id ?? null,
              dataScope: resolveDataScope(emp.data_scope),
              employeeId: att.employee_id,
              shiftId: att.shift_id ?? null,
              dutyDate: date,
              sourceEvent: rejected ? "supervisor_bulk_reject" : "supervisor_bulk_verify",
              sourceEntityId: attId,
            });
          }
          if (emp?.user_id) {
            notificationsToSend.push({
              userId: emp.user_id,
              title: rejected ? "Attendance rejected" : "Attendance verified",
              body: `Your attendance on ${date} was ${rejected ? "rejected" : "approved"} by supervisor.${remarks ? ` Reason: ${remarks}` : ""}`,
              category: "attendance",
              meta: { attendanceId: attId, path: "/app/employee/attendance" },
              dedupeKey: `att_review:${attId}:${status}`,
            });
          }
        }
      }
    })();

    const notificationDelivery = await dispatchNotifications(notificationsToSend);
    if (processed.length === 0 && skipped.some((s) => s.reason.toLowerCase().includes("flagged"))) {
      return c.json(
        { error: "A meaningful reason (min 3 chars) is required to approve or reject flagged attendance", processed, skipped },
        400,
      );
    }
    return c.json({ ok: true, processed, skipped, notificationDelivery });
  },
);

supervisorAttendanceLeaveRoutes.post(
  "/attendance/:id/flag",
  requireSupervisorPerm("supervisor.attendance.flag"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const attId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as {
      decision?: "flagged" | "clarification_requested";
      reason?: string;
      escalate?: boolean;
    };
    if (!body.reason?.trim()) return c.json({ error: "Reason is required to flag attendance" }, 400);

    const att = await db.prepare(`SELECT * FROM attendance WHERE id = ?`).get(attId) as any;
    if (!att) return c.json({ error: "Attendance record not found" }, 404);

    if (!await canReviewAttendance(ctx, att)) {
      return c.json({
        error: "Employee is outside your reporting scope"
      }, 403);
    }

    if (!assertSiteInScope(ctx, att.site_id)) return c.json({ error: "Forbidden" }, 403);

    const decision = body.decision === "clarification_requested" ? "clarification_requested" : "flagged";
    const flagApplied = await db.transaction(async () => {
      const date = String(att.duty_date || new Date(att.recorded_at)
        .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })).slice(0, 10);

      const empFlagMeta = (await db
        .prepare(`SELECT organization_id, branch_id, data_scope FROM employees WHERE id = ?`)
        .get(att.employee_id)) as { organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;
      if (empFlagMeta?.organization_id) {
        const periodLock = await isAttendancePeriodFinalizedForScope({
          organizationId: empFlagMeta.organization_id,
          branchId: empFlagMeta.branch_id ?? null,
          dataScope: resolveDataScope(empFlagMeta.data_scope),
          periodMonth: date.slice(0, 7),
        });
        if (periodLock.finalized) return false;
      }

      const updated = await db.prepare(
        `UPDATE attendance
         SET validation_status = 'needs_review', server_validated = 0,
             flagged = 1, flag_reason = ?, verification_remarks = ?
         WHERE id = ?
           AND validation_status IN ('pending', 'needs_review', 'pending_verification')
           AND (
             COALESCE(flagged, 0) = 0
             OR COALESCE(flag_reason, '') <> ?
           )`,
      ).run(body.reason!.trim(), body.reason!.trim(), attId, body.reason!.trim());

      if (updated.changes !== 1) return false;

      await db.prepare(
        `INSERT INTO attendance_verifications (id, attendance_id, site_id, supervisor_user_id, decision, remarks)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(id("attv_"), attId, att.site_id, ctx.user.id, decision, body.reason!.trim());
      return true;
    })();

    if (!flagApplied) {
      return c.json({ error: "Attendance already reviewed, flagged or period finalized" }, 409);
    }

    const emp = await db.prepare(`SELECT user_id, full_name, organization_id, data_scope FROM employees WHERE id = ?`).get(att.employee_id) as
      | { user_id: string | null; full_name: string; organization_id: string; data_scope?: string }
      | undefined;
    const flagDate = String(att.duty_date || att.recorded_at || "").slice(0, 10);
    if (emp?.organization_id && flagDate.length === 10) {
      await syncDailyTimesheetsForScope({
        organizationId: emp.organization_id,
        dataScope: resolveDataScope(emp.data_scope),
        fromDate: flagDate,
        toDate: flagDate,
      }).catch(() => {});
    }
    if (emp?.user_id) {
      await notify({
        userId: emp.user_id,
        title: decision === "clarification_requested" ? "Attendance clarification requested" : "Attendance flagged",
        body: body.reason.trim(),
        category: "attendance",
        meta: { attendanceId: attId },
      });
    }

    if (body.escalate) {
      await notifyRole("operations_manager", {
        title: "Suspicious attendance record escalated",
        body: `${emp?.full_name || "Employee"}: ${body.reason.trim()}`,
        category: "attendance",
        meta: { attendanceId: attId, siteId: att.site_id },
      }, c.get("supervisorCtx").user.organization_id);
    }

    await auditExtended({
      actorUserId: ctx.user.id,
      action: `supervisor_attendance_${decision}`,
      entityType: "attendance",
      entityId: attId,
      reason: body.reason.trim(),
    });

    return c.json({ ok: true, decision });
  },
);

supervisorAttendanceLeaveRoutes.get(
  "/attendance/manual-requests",
  requireSupervisorPerm("supervisor.attendance.read"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    if (ctx.authorizedSiteIds.length === 0) return c.json({ requests: [] });
    const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
    const requests = await db
      .prepare(
        `SELECT amr.*, e.employee_code, e.full_name, s.name as site_name,
                sh.name as shift_name, sh.start_time as shift_start, sh.end_time as shift_end
         FROM attendance_manual_requests amr
         JOIN employees e ON e.id = amr.employee_id
         JOIN client_sites s ON s.id = amr.site_id
         LEFT JOIN shifts sh ON sh.id = amr.shift_id
         WHERE amr.site_id IN ${clause}
         ORDER BY amr.created_at DESC LIMIT 100`,
      )
      .all(...params);
    return c.json({ requests });
  },
);

supervisorAttendanceLeaveRoutes.get(
  "/attendance/manual-shifts",
  requireSupervisorPerm("supervisor.attendance.read"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const siteId = c.req.query("siteId");
    const employeeId = c.req.query("employeeId");
    const date = c.req.query("date");
    if (!siteId || !assertSiteInScope(ctx, siteId)) {
      return c.json({ error: "Forbidden: site outside scope" }, 403);
    }
    if (employeeId && !(await employeeInSupervisorScope(ctx, employeeId, siteId))) {
      return c.json({ error: "Forbidden: employee outside supervision scope" }, 403);
    }
    let sql = `
      SELECT sh.id, sh.employee_id, sh.site_id, sh.shift_date, sh.start_time, sh.end_time, sh.name, sh.status,
             ci.id as open_check_in_id, ci.recorded_at as open_check_in_at
      FROM shifts sh
      LEFT JOIN attendance ci ON ci.shift_id = sh.id AND ci.type = 'check_in' AND ci.check_out_id IS NULL AND ci.validation_status != 'rejected'
      WHERE sh.site_id = ? AND sh.status != 'cancelled'
    `;
    const params: unknown[] = [siteId];
    if (employeeId) {
      sql += ` AND sh.employee_id = ?`;
      params.push(employeeId);
    }
    if (date) {
      sql += ` AND sh.shift_date = ?`;
      params.push(date);
    }
    sql += ` ORDER BY sh.shift_date DESC, sh.start_time ASC LIMIT 100`;
    const shifts = await db.prepare(sql).all(...params);
    return c.json({ shifts });
  },
);

supervisorAttendanceLeaveRoutes.post(
  "/attendance/manual-requests",
  requireSupervisorPerm("supervisor.attendance.manual_request"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const parsed = supervisorManualAttendanceSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
    const d = parsed.data;
    if (!assertSiteInScope(ctx, d.siteId)) {
      return c.json({ error: "Forbidden: site outside scope" }, 403);
    }
    if (!(await employeeInSupervisorScope(ctx, d.employeeId, d.siteId))) {
      return c.json({ error: "Forbidden: employee outside your supervision scope" }, 403);
    }

    const reportedAt = d.type === "both" ? d.checkInAt! : (d.reportedAt || (d.type === "check_in" ? d.checkInAt! : d.checkOutAt!));
    const validation = await validateManualAttendance(
      d.employeeId,
      d.siteId,
      d.type,
      reportedAt,
      ctx.user.organization_id!,
      {
        shiftId: d.shiftId ?? null,
        dutyDate: d.dutyDate ?? null,
        checkInId: d.checkInId ?? null,
        checkOutAt: d.checkOutAt ?? null,
      },
    );
    if (validation.error) {
      return c.json({ error: validation.error }, validation.statusCode || 400);
    }

    const reqId = id("amr_");
    // Manual attendance requires Operations/HR approval — never silently marked validated!
    await db.prepare(
      `INSERT INTO attendance_manual_requests (
         id, employee_id, site_id, shift_id, duty_date, deployment_id, data_scope,
         requested_by, type, reported_at, check_in_at, check_out_at, check_in_id,
         reason, notes, evidence_notes, evidence_path, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    ).run(
      reqId,
      d.employeeId,
      d.siteId,
      validation.shift?.id ?? d.shiftId ?? null,
      validation.dutyDate ?? d.dutyDate ?? null,
      validation.deploymentId ?? null,
      validation.dataScope ?? "production",
      ctx.user.id,
      d.type,
      new Date(reportedAt).toISOString(),
      d.type === "both" ? new Date(d.checkInAt!).toISOString() : d.type === "check_in" ? new Date(reportedAt).toISOString() : null,
      d.type === "both" ? new Date(d.checkOutAt!).toISOString() : d.type === "check_out" ? new Date(reportedAt).toISOString() : null,
      validation.checkInId ?? d.checkInId ?? null,
      d.reason,
      d.notes,
      d.evidenceNotes ?? null,
      d.evidencePath ?? null,
    );

    if (validation.dataScope === "production") {
      await notifyRole(
        "operations_manager",
        {
          title: "Manual attendance request awaiting approval",
          body: `${d.reason} (${validation.dutyDate}): ${d.notes}`,
          category: "attendance",
          meta: { manualRequestId: reqId, siteId: d.siteId, path: "/app/admin/duty/attendance" },
          dedupeKey: `amr_submit:${reqId}`,
        },
        ctx.user.organization_id,
      );
    }

    await auditExtended({
      actorUserId: ctx.user.id,
      action: "supervisor_manual_attendance_requested",
      entityType: "attendance_manual_request",
      entityId: reqId,
      newValue: {
        employeeId: d.employeeId,
        siteId: d.siteId,
        shiftId: validation.shift?.id ?? d.shiftId ?? null,
        dutyDate: validation.dutyDate,
        type: d.type,
        dataScope: validation.dataScope,
      },
    });

    return c.json(
      {
        id: reqId,
        status: "pending",
        requiresApproval: true,
        dutyDate: validation.dutyDate,
        shiftId: validation.shift?.id ?? d.shiftId ?? null,
        checkInId: validation.checkInId ?? null,
      },
      201,
    );
  },
);

supervisorAttendanceLeaveRoutes.get(
  "/attendance-corrections",
  requireSupervisorPerm("supervisor.attendance.read"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    if (ctx.authorizedSiteIds.length === 0) return c.json({ corrections: [] });
    const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
    const corrections = await db
      .prepare(
        `SELECT DISTINCT ac.*, e.employee_code, e.full_name, e.designation,
                s.name as site_name, a.recorded_at as original_recorded_at, a.validation_status as original_validation_status
         FROM attendance_corrections ac
         JOIN employees e ON e.id = ac.employee_id
         JOIN deployments d ON d.employee_id = e.id AND d.status = 'active'
         JOIN client_sites s ON s.id = d.site_id
         LEFT JOIN attendance a ON a.id = ac.attendance_id
         WHERE d.site_id IN ${clause}
         ORDER BY ac.created_at DESC LIMIT 60`,
      )
      .all(...params);
    return c.json({ corrections });
  },
);

supervisorAttendanceLeaveRoutes.post(
  "/attendance-corrections/:id/review",
  requireSupervisorPerm("supervisor.attendance.request_correction"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const corrId = c.req.param("id");
    const body = (await c.req.json().catch(() => ({}))) as {
      action: "recommend_approve" | "recommend_reject" | "request_info" | "approved" | "rejected";
      notes?: string;
    };

    const corr = await db.prepare(`SELECT * FROM attendance_corrections WHERE id = ?`).get(corrId) as any;
    if (!corr) return c.json({ error: "Correction request not found" }, 404);
    if (!await employeeInSupervisorScope(ctx, corr.employee_id)) {
      return c.json({ error: "Forbidden: employee outside authorized scope" }, 403);
    }

    if (body.action === "approved" || body.action === "rejected") {
      if (!ctx.permissions.includes("supervisor.attendance.approve_correction_final")) {
        return c.json(
          { error: "Forbidden: final correction approval requires HR/Operations authorization" },
          403,
        );
      }
      await db.transaction(async () => {
        await db.prepare(`UPDATE attendance_corrections SET status = ?, reviewer_id = ?, reviewed_at = ? WHERE id = ?`).run(
          body.action,
          ctx.user.id,
          nowIso(),
          corrId,
        );
        const empCorr = (await db.prepare(`SELECT organization_id, branch_id, data_scope FROM employees WHERE id = ?`).get(corr.employee_id)) as { organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;
        if (empCorr?.organization_id && corr.shift_date) {
          await enqueueTimesheetRecalculation({
            organizationId: empCorr.organization_id,
            branchId: empCorr.branch_id ?? null,
            dataScope: resolveDataScope(empCorr.data_scope),
            employeeId: corr.employee_id,
            shiftId: corr.shift_id ?? null,
            dutyDate: String(corr.shift_date).slice(0, 10),
            sourceEvent: `supervisor_correction_${body.action}`,
            sourceEntityId: corrId,
          });
        }
        await auditExtended({
          actorUserId: ctx.user.id,
          action: `attendance_correction_${body.action}`,
          entityType: "attendance_correction",
          entityId: corrId,
        });
      })();
      return c.json({ ok: true, status: body.action });
    }

    const recMap = {
      recommend_approve: "recommend_approve",
      recommend_reject: "recommend_reject",
      request_info: "clarification_requested",
    } as const;
    const recommendation = recMap[body.action];
    if (!recommendation) return c.json({ error: "Invalid review action" }, 400);

    await db.prepare(
      `UPDATE attendance_corrections
       SET supervisor_recommendation = ?, supervisor_notes = ?, supervisor_recommended_by = ?, supervisor_recommended_at = ?
       WHERE id = ?`,
    ).run(recommendation, body.notes || null, ctx.user.id, nowIso(), corrId);

    await notifyRole("hr_manager", {
      title: `Attendance correction ${recommendation.replace(/_/g, " ")}`,
      body: `Supervisor reviewed correction for ${corr.shift_date}: ${body.notes || corr.reason}`,
      category: "attendance",
      meta: { correctionId: corrId },
    }, c.get("supervisorCtx").user.organization_id);

    await auditExtended({
      actorUserId: ctx.user.id,
      action: `supervisor_correction_${recommendation}`,
      entityType: "attendance_correction",
      entityId: corrId,
      reason: body.notes,
    });

    return c.json({ ok: true, recommendation });
  },
);

supervisorAttendanceLeaveRoutes.get("/overtime-requests", requireSupervisorPerm("supervisor.attendance.read"), async (c) => {
  const ctx = c.get("supervisorCtx");
  if (ctx.authorizedSiteIds.length === 0) return c.json({ overtime: [] });
  const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
  const overtime = await db
    .prepare(
      `SELECT ot.*, e.employee_code, e.full_name, s.name as site_name
       FROM overtime_requests ot
       JOIN employees e ON e.id = ot.employee_id
       LEFT JOIN client_sites s ON s.id = ot.site_id
       WHERE ot.site_id IN ${clause}
       ORDER BY ot.created_at DESC LIMIT 50`,
    )
    .all(...params);
  return c.json({ overtime });
});

supervisorAttendanceLeaveRoutes.post(
  "/overtime-requests",
  requireSupervisorPerm("supervisor.attendance.overtime_recommend"),
  async (c) => {
    const ctx = c.get("supervisorCtx");
    const body = (await c.req.json().catch(() => ({}))) as {
      employeeId: string;
      siteId: string;
      shiftDate: string;
      requestedHours: number;
      reason: string;
    };
    if (!body.employeeId || !body.siteId || !body.shiftDate || !body.requestedHours || !body.reason?.trim()) {
      return c.json({ error: "employeeId, siteId, shiftDate, requestedHours, and reason required" }, 400);
    }
    if (!assertSiteInScope(ctx, body.siteId)) return c.json({ error: "Forbidden" }, 403);

    const hasAttendance = await db
      .prepare(`SELECT id FROM attendance WHERE employee_id = ? AND site_id = ? AND substr(recorded_at, 1, 10) = ? LIMIT 1`)
      .get(body.employeeId, body.siteId, body.shiftDate);
    if (!hasAttendance) {
      return c.json({ error: "Actual recorded attendance required before recommending overtime" }, 400);
    }

    const otId = id("ot_");
    await db.prepare(
      `INSERT INTO overtime_requests (id, employee_id, site_id, shift_date, recorded_hours, requested_hours, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
    ).run(otId, body.employeeId, body.siteId, body.shiftDate, body.requestedHours, body.requestedHours, body.reason.trim());

    await notifyRole("operations_manager", {
      title: "Overtime recommendation submitted",
      body: `${body.requestedHours}h recommended for ${body.shiftDate}: ${body.reason.trim()}`,
      category: "attendance",
      meta: { overtimeId: otId, siteId: body.siteId },
    }, c.get("supervisorCtx").user.organization_id);

    return c.json({ id: otId, status: "pending" }, 201);
  },
);

// ─── MODULE 06: LEAVE REQUESTS REVIEW ─────────────────────────────────────────

supervisorAttendanceLeaveRoutes.get("/leave", requireSupervisorPerm("supervisor.leave.review"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const siteId = c.req.query("siteId");
  if (siteId && siteId !== "all" && !assertSiteInScope(ctx, siteId)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const scopedSites = resolveSiteScopeIds(ctx, siteId);
  if (scopedSites.length === 0) return c.json({ requests: [] });
  const { clause, params } = sqlInClause(scopedSites);

  const requests = await db
    .prepare(
      `SELECT DISTINCT lr.id, lr.employee_id, lr.leave_type_id, lr.start_date, lr.end_date,
              lr.reason, lr.status, lr.supervisor_recommendation, lr.supervisor_notes,
              lr.supervisor_recommended_at, lr.clarification_request, lr.review_notes, lr.created_at,
              lt.name as leave_type, lt.code as leave_code,
              e.employee_code, e.full_name, e.designation,
              s.id as site_id, s.name as site_name,
              (SELECT COUNT(*) FROM shifts sh WHERE sh.employee_id = lr.employee_id AND sh.site_id IN ${clause} AND sh.shift_date BETWEEN lr.start_date AND lr.end_date AND sh.status != 'cancelled') as affected_shifts_count,
              (SELECT lb.balance_days FROM leave_balances lb WHERE lb.employee_id = lr.employee_id AND lb.leave_type_id = lr.leave_type_id) as balance_days
       FROM leave_requests lr
       JOIN leave_types lt ON lt.id = lr.leave_type_id
       JOIN employees e ON e.id = lr.employee_id
       JOIN deployments d ON d.employee_id = e.id AND d.status = 'active'
       JOIN client_sites s ON s.id = d.site_id
       WHERE d.site_id IN ${clause}
       ORDER BY lr.created_at DESC LIMIT 80`,
    )
    .all(...params, ...params);

  return c.json({ requests });
});

supervisorAttendanceLeaveRoutes.get("/leave/:id", requireSupervisorPerm("supervisor.leave.review"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const leave = await db
    .prepare(
      `SELECT lr.id, lr.employee_id, lr.leave_type_id, lr.start_date, lr.end_date, lr.reason,
              lr.status, lr.supervisor_recommendation, lr.supervisor_notes, lr.supervisor_recommended_at,
              lr.clarification_request, lr.review_notes, lr.created_at,
              lt.name as leave_type, e.employee_code, e.full_name, e.designation
       FROM leave_requests lr
       JOIN leave_types lt ON lt.id = lr.leave_type_id
       JOIN employees e ON e.id = lr.employee_id
       WHERE lr.id = ?`,
    )
    .get(c.req.param("id")) as any;
  if (!leave) return c.json({ error: "Leave request not found" }, 404);
  if (!await employeeInSupervisorScope(ctx, leave.employee_id)) {
    return c.json({ error: "Forbidden: employee not assigned to your sites" }, 403);
  }

  const { clause, params } = sqlInClause(ctx.authorizedSiteIds);
  const affectedShifts = await db
    .prepare(
      `SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, sh.status, s.name as site_name
       FROM shifts sh JOIN client_sites s ON s.id = sh.site_id
       WHERE sh.employee_id = ? AND sh.site_id IN ${clause} AND sh.shift_date BETWEEN ? AND ?`,
    )
    .all(leave.employee_id, ...params, leave.start_date, leave.end_date);

  return c.json({ leave, affectedShifts });
});

supervisorAttendanceLeaveRoutes.post("/leave/:id/review", requireSupervisorPerm("supervisor.leave.review"), async (c) => {
  const ctx = c.get("supervisorCtx");
  const leaveId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    decision: "recommend_approve" | "recommend_reject" | "clarification" | "approved" | "rejected";
    notes?: string;
    escalateTo?: "hr_manager" | "operations_manager";
  };

  const leave = await db.prepare(`SELECT * FROM leave_requests WHERE id = ?`).get(leaveId) as any;
  if (!leave) return c.json({ error: "Leave request not found" }, 404);
  if (!await employeeInSupervisorScope(ctx, leave.employee_id)) {
    return c.json({ error: "Forbidden: employee outside assigned supervisor sites" }, 403);
  }
  if (leave.status !== "pending") return c.json({ error: "Leave request already finalized" }, 409);

  if (body.decision === "approved" || body.decision === "rejected") {
    if (!ctx.permissions.includes("supervisor.leave.approve_final")) {
      return c.json(
        {
          error: "Forbidden: final leave approval requires explicit permission. Submit recommend_approve or recommend_reject.",
        },
        403,
      );
    }
    await db.prepare(`UPDATE leave_requests SET status = ?, reviewed_by = ?, review_notes = ? WHERE id = ?`).run(
      body.decision,
      ctx.user.id,
      body.notes || null,
      leaveId,
    );
    return c.json({ ok: true, status: body.decision });
  }

  if (!["recommend_approve", "recommend_reject", "clarification"].includes(body.decision)) {
    return c.json({ error: "Invalid supervisor leave review decision" }, 400);
  }

  await db.prepare(
    `UPDATE leave_requests
     SET supervisor_recommendation = ?, supervisor_notes = ?, supervisor_recommended_by = ?,
         supervisor_recommended_at = ?, clarification_request = CASE WHEN ? = 'clarification' THEN ? ELSE clarification_request END
     WHERE id = ?`,
  ).run(
    body.decision,
    body.notes || null,
    ctx.user.id,
    nowIso(),
    body.decision,
    body.notes || "Clarification requested by supervisor",
    leaveId,
  );

  const targetRole = body.escalateTo || "hr_manager";
  await notifyRole(targetRole, {
    title: `Supervisor leave ${body.decision.replace(/_/g, " ")}`,
    body: `${leave.start_date} to ${leave.end_date}: ${body.notes || "Reviewed for operational coverage"}`,
    category: "leave",
    meta: { leaveId },
  }, c.get("supervisorCtx").user.organization_id);

  if (body.decision === "clarification") {
    const emp = await db.prepare(`SELECT user_id FROM employees WHERE id = ?`).get(leave.employee_id) as
      | { user_id: string | null }
      | undefined;
    if (emp?.user_id) {
      await notify({
        userId: emp.user_id,
        title: "Leave request clarification requested",
        body: body.notes || "Your supervisor asked for clarification on your leave request.",
        category: "leave",
        meta: { leaveId },
      });
    }
  }

  await auditExtended({
    actorUserId: ctx.user.id,
    action: `supervisor_leave_${body.decision}`,
    entityType: "leave_request",
    entityId: leaveId,
    reason: body.notes,
  });

  return c.json({ ok: true, recommendation: body.decision });
});
