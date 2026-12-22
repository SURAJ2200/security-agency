import { attendanceSupervisor, shiftSupervisorSql } from "../services/shift-reporting.js";
import { getSoonestAnnouncementBoundary, isAnnouncementLiveAt } from "@sentricore/shared";
import { Hono } from "hono";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { haversineMeters } from "../lib/geo.js";
import { requireAuth } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import {
  computeApplicableUnpaidBreak,
  enqueueTimesheetRecalculation,
  isAttendancePeriodFinalizedForScope,
} from "../services/attendance-timesheet-engine.js";
import { resolveDataScope } from "../services/data-isolation.js";
import { addDaysIso, computeShiftDurationMinutes, toMinutes } from "../services/shift-scheduler.js";
import {
  buildPaginationMeta,
  parsePagination,
  pgIstDateExpr,
  resolveOperationalShiftStatus,
} from "../lib/timezone-and-pagination.js";

export const employeeSelfServiceRoutes = new Hono();

employeeSelfServiceRoutes.use("*", requireAuth);

function requireEmployeeIdentity(c: any): string | null {
  const user = c.get("user");
  return user?.employee_id || null;
}

function getIstDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function getIstMinutes(d: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return toMinutes(parts);
}

function parseWorkingDays(raw: unknown): number[] {
  if (!raw) return [1, 2, 3, 4, 5, 6, 0];
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    }
  } catch {
    // ignore
  }
  return [1, 2, 3, 4, 5, 6, 0];
}

function computeWeeklyOffDays(workingDays: number[]): number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter((d) => !workingDays.includes(d));
}

function enrichShiftDuty(row: Record<string, any> | undefined | null): Record<string, any> | null {
  if (!row) return null;
  const durationMinutes =
    row.start_time && row.end_time ? computeShiftDurationMinutes(row.start_time, row.end_time) : null;
  const breakMinutes = Number(row.break_minutes ?? 0);
  const workingDays = parseWorkingDays(row.working_days);
  return {
    ...row,
    shift_id: row.shift_id || row.id || null,
    shift_name: row.shift_name || row.name || (row.start_time && row.end_time ? `${row.start_time}–${row.end_time}` : null),
    scheduled_duration_minutes: durationMinutes,
    scheduled_work_minutes: durationMinutes !== null ? Math.max(0, durationMinutes - breakMinutes) : null,
    break_minutes: breakMinutes,
    working_days: workingDays,
    weekly_off_days: computeWeeklyOffDays(workingDays),
    is_admin_managed: !row.supervisor_id && !row.supervisor_name,
  };
}

// ─── Home, Preferences & Profile ────────────────────────────────────

employeeSelfServiceRoutes.get("/home", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const today = getIstDate();
  const yesterday = addDaysIso(today, -1);

  const employee = (await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.phone, e.status,
              b.name as branch_name, b.phone as branch_phone
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.id = ?`,
    )
    .get(empId)) as Record<string, any> | undefined;
  if (!employee) return c.json({ error: "Employee record not found" }, 404);

  const todayShiftsRaw = (await db
    .prepare(
      `SELECT sh.id, sh.id as shift_id, sh.deployment_id, sh.shift_date, sh.start_time, sh.end_time, sh.status,
              sh.name as shift_name, sh.break_minutes, sh.working_days, sh.instructions,
              d.start_date as assignment_start_date, d.end_date as assignment_end_date,
              d.pending_shift_assignment, ${shiftSupervisorSql} AS supervisor_id,
              s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
              s.latitude, s.longitude, s.geofence_radius_m, s.security_instructions,
              cl.id as client_id, cl.name as client_name,
              sup.full_name as supervisor_name, sup.phone as supervisor_phone
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN deployments d ON d.id = sh.deployment_id
       LEFT JOIN employees sup ON sup.id = ${shiftSupervisorSql}
       WHERE sh.employee_id = ? AND sh.shift_date = ? AND sh.status NOT IN ('draft', 'cancelled')
       ORDER BY sh.start_time ASC`,
    )
    .all(empId, today)) as Array<Record<string, any>>;

  const todayDuties = todayShiftsRaw.map((r) => enrichShiftDuty(r)!);

  const approvedLeaveToday = await db
    .prepare(`SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ? LIMIT 1`)
    .get(empId, today, today);

  // Open check-in within last 24h (handles overnight shifts)
  const openCheckIn = (await db
    .prepare(
      `SELECT id, site_id, shift_id, duty_date, recorded_at, validation_status, verification_remarks
       FROM attendance
       WHERE employee_id = ? AND type = 'check_in'
         AND NULLIF(recorded_at, '')::timestamptz >= CURRENT_TIMESTAMP - interval '24 hours'
         AND NULLIF(recorded_at, '')::timestamptz <= CURRENT_TIMESTAMP
         AND check_out_id IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM attendance co
           WHERE co.employee_id = attendance.employee_id
             AND co.site_id = attendance.site_id
             AND co.type = 'check_out'
             AND (co.check_in_id = attendance.id OR NULLIF(co.recorded_at, '')::timestamptz >= NULLIF(attendance.recorded_at, '')::timestamptz)
         )
       ORDER BY recorded_at DESC LIMIT 1`,
    )
    .get(empId)) as Record<string, any> | undefined;

  const latestTodayCheckIn = (await db
    .prepare(
      `SELECT id, site_id, shift_id, duty_date, recorded_at, validation_status, verification_remarks, check_out_id
       FROM attendance
       WHERE employee_id = ? AND type = 'check_in' AND COALESCE(duty_date, substr(recorded_at, 1, 10)) IN (?, ?)
       ORDER BY recorded_at DESC LIMIT 1`,
    )
    .get(empId, today, yesterday)) as Record<string, any> | undefined;

  const activeCheckIn = openCheckIn || latestTodayCheckIn || null;

  const matchingCheckOut = activeCheckIn
    ? ((await db
        .prepare(
          `SELECT id, recorded_at, validation_status, verification_remarks, actual_work_minutes, short_minutes, potential_overtime_minutes
           FROM attendance
           WHERE employee_id = ? AND site_id = ? AND type = 'check_out'
             AND (check_in_id = ? OR NULLIF(recorded_at, '')::timestamptz >= NULLIF(?, '')::timestamptz)
           ORDER BY recorded_at DESC LIMIT 1`,
        )
        .get(empId, activeCheckIn.site_id, activeCheckIn.id, activeCheckIn.recorded_at)) as Record<string, any> | undefined)
    : undefined;

  const activeDeploymentRaw = (await db
    .prepare(
      `SELECT d.id as deployment_id, d.start_date as assignment_start_date, d.end_date as assignment_end_date,
              d.pending_shift_assignment, d.supervisor_id, d.shift_start as start_time, d.shift_end as end_time,
              s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
              s.latitude, s.longitude, s.geofence_radius_m, s.security_instructions,
              cl.id as client_id, cl.name as client_name,
              sup.full_name as supervisor_name, sup.phone as supervisor_phone
       FROM deployments d
       JOIN client_sites s ON s.id = d.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       JOIN contracts ct ON ct.id = d.contract_id
       WHERE d.employee_id = ? AND d.status = 'active' AND ct.status IN ('active', 'approved')
         AND d.start_date <= ? AND (d.end_date IS NULL OR d.end_date >= ?)
         AND ct.start_date <= ? AND ct.end_date >= ?
       ORDER BY d.created_at DESC LIMIT 1`,
    )
    .get(empId, today, today, today, today)) as Record<string, any> | undefined;

  // Pick today's relevant shift: open check-in's shift first, then first non-completed shift today, else first today shift, else upcoming shift
  let activeShiftDuty: Record<string, any> | null = null;
  if (openCheckIn?.shift_id) {
    const openShiftRow = (await db
      .prepare(
        `SELECT sh.id, sh.id as shift_id, sh.deployment_id, sh.shift_date, sh.start_time, sh.end_time, sh.status,
                sh.name as shift_name, sh.break_minutes, sh.working_days, sh.instructions,
                d.start_date as assignment_start_date, d.end_date as assignment_end_date,
                d.pending_shift_assignment, ${shiftSupervisorSql} AS supervisor_id,
                s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
                s.latitude, s.longitude, s.geofence_radius_m, s.security_instructions,
                cl.id as client_id, cl.name as client_name,
                sup.full_name as supervisor_name, sup.phone as supervisor_phone
         FROM shifts sh
         JOIN client_sites s ON s.id = sh.site_id
         JOIN clients cl ON cl.id = s.client_id
         LEFT JOIN deployments d ON d.id = sh.deployment_id
         LEFT JOIN employees sup ON sup.id = ${shiftSupervisorSql}
         WHERE sh.id = ?`,
      )
      .get(openCheckIn.shift_id)) as Record<string, any> | undefined;
    activeShiftDuty = enrichShiftDuty(openShiftRow);
  }
  if (!activeShiftDuty && todayDuties.length > 0) {
    activeShiftDuty = todayDuties.find((s) => s.status === "scheduled") || todayDuties[0];
  }

  const upcomingShiftRaw = !activeShiftDuty
    ? ((await db
        .prepare(
          `SELECT sh.id, sh.id as shift_id, sh.deployment_id, sh.shift_date, sh.start_time, sh.end_time, sh.status,
                  sh.name as shift_name, sh.break_minutes, sh.working_days, sh.instructions,
                  d.start_date as assignment_start_date, d.end_date as assignment_end_date,
                  d.pending_shift_assignment, ${shiftSupervisorSql} AS supervisor_id,
                  s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
                  s.latitude, s.longitude, s.geofence_radius_m, s.security_instructions,
                  cl.id as client_id, cl.name as client_name,
                  sup.full_name as supervisor_name, sup.phone as supervisor_phone
           FROM shifts sh
           JOIN client_sites s ON s.id = sh.site_id
           JOIN clients cl ON cl.id = s.client_id
           LEFT JOIN deployments d ON d.id = sh.deployment_id
           LEFT JOIN employees sup ON sup.id = ${shiftSupervisorSql}
           WHERE sh.employee_id = ? AND sh.shift_date > ? AND sh.status NOT IN ('draft', 'cancelled')
           ORDER BY sh.shift_date ASC, sh.start_time ASC LIMIT 1`,
        )
        .get(empId, today)) as Record<string, any> | undefined)
    : undefined;

  const duty =
    activeShiftDuty ||
    enrichShiftDuty(upcomingShiftRaw) ||
    (activeDeploymentRaw
      ? {
          ...activeDeploymentRaw,
          shift_id: null,
          shift_name: null,
          start_time: null,
          end_time: null,
          scheduled_duration_minutes: null,
          break_minutes: 0,
          working_days: [1, 2, 3, 4, 5, 6, 0],
          weekly_off_days: [],
          is_admin_managed: !activeDeploymentRaw.supervisor_id && !activeDeploymentRaw.supervisor_name,
        }
      : null);

  let dutyState:
    | "no_assignment"
    | "pending_shift_assignment"
    | "upcoming_duty"
    | "ready_to_start"
    | "on_duty"
    | "duty_completed"
    | "pending_verification"
    | "approved"
    | "rejected"
    | "weekly_off"
    | "authorized_leave" = "no_assignment";

  if (approvedLeaveToday) {
    dutyState = "authorized_leave";
  } else if (openCheckIn && !matchingCheckOut) {
    dutyState = "on_duty";
  } else if (activeCheckIn && matchingCheckOut && (!activeShiftDuty || activeCheckIn.duty_date === today || activeCheckIn.shift_id === activeShiftDuty?.shift_id)) {
    const vStatus = String(matchingCheckOut.validation_status || activeCheckIn.validation_status || "");
    if (vStatus === "validated" || vStatus === "approved") {
      dutyState = "approved";
    } else if (vStatus === "rejected") {
      dutyState = "rejected";
    } else if (["pending", "needs_review", "pending_verification"].includes(vStatus)) {
      dutyState = "pending_verification";
    } else {
      dutyState = "duty_completed";
    }
  } else if (!activeDeploymentRaw && !activeShiftDuty && !upcomingShiftRaw) {
    dutyState = "no_assignment";
  } else if (activeShiftDuty) {
    dutyState = "ready_to_start";
  } else if (upcomingShiftRaw) {
    const workingDays = parseWorkingDays(upcomingShiftRaw.working_days);
    const todayWd = new Date(`${today}T00:00:00Z`).getUTCDay();
    if (!workingDays.includes(todayWd) && upcomingShiftRaw.recurring !== 0) {
      dutyState = "weekly_off";
    } else {
      dutyState = "upcoming_duty";
    }
  } else if (activeDeploymentRaw?.pending_shift_assignment === 1 || !activeShiftDuty) {
    dutyState = "pending_shift_assignment";
  }

  const messages = await db
    .prepare(`SELECT id, title, body, category, read_at, acknowledged_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`)
    .all(user.id);
  const unreadRow = (await db
    .prepare(`SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND read_at IS NULL`)
    .get(user.id)) as { c?: number } | undefined;
  const tasksRow = (await db
    .prepare(`SELECT COUNT(*) as c FROM employee_tasks WHERE employee_id = ? AND status != 'completed'`)
    .get(empId)) as { c?: number } | undefined;
  const patrolCount = duty?.site_id
    ? Number(((await db.prepare(`SELECT COUNT(*) as c FROM patrol_checkpoints WHERE site_id = ?`).get(duty.site_id)) as { c?: number })?.c ?? 0)
    : 0;

  return c.json({
    today,
    locale: user.locale || "hi",
    audioAssist: (user as any).audio_assist !== 0,
    employee,
    duty,
    todayDuties,
    dutyState,
    canStartDuty: dutyState === "ready_to_start",
    canEndDuty: dutyState === "on_duty",
    recentCheckIn: activeCheckIn,
    recentCheckOut: matchingCheckOut || null,
    rejectionReason: dutyState === "rejected" ? (matchingCheckOut?.verification_remarks || activeCheckIn?.verification_remarks || null) : null,
    hasAssignedTasks: Number(tasksRow?.c ?? 0) > 0 || patrolCount > 0,
    unreadCount: Number(unreadRow?.c ?? 0),
    importantMessages: messages,
  });
});

employeeSelfServiceRoutes.patch("/preferences", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as { locale?: "hi" | "en"; audioAssist?: boolean };
  if (body.locale && !["hi", "en"].includes(body.locale)) {
    return c.json({ error: "Invalid locale" }, 400);
  }
  await db.prepare(
    `UPDATE users SET locale = COALESCE(?, locale), audio_assist = COALESCE(?, audio_assist) WHERE id = ?`,
  ).run(
    body.locale || null,
    typeof body.audioAssist === "boolean" ? (body.audioAssist ? 1 : 0) : null,
    user.id,
  );
  return c.json({ ok: true });
});

employeeSelfServiceRoutes.get("/profile", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const employee = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.gender, e.phone, e.status,
              e.photo_url, e.training_status, e.verification_status, e.hire_date,
              b.name as branch_name, b.city as branch_city, b.phone as branch_phone
       FROM employees e
       LEFT JOIN branches b ON b.id = COALESCE(e.branch_id, ?)
       WHERE e.id = ?`,
    )
    .get(user.branch_id || null, empId) as any;

  const documents = await db
    .prepare(
      `SELECT id, doc_type, file_path, CASE WHEN expires_at IS NOT NULL THEN 'valid' ELSE 'uploaded' END as status, expires_at, created_at
       FROM employee_documents
       WHERE employee_id = ?`,
    )
    .all(empId);

  const trainings = await db
    .prepare(`SELECT id, title, completed_at, status FROM training_records WHERE employee_id = ?`)
    .all(empId);

  const equipment = await db
    .prepare(
      `SELECT ea.id, ii.name, ii.category, 1 as quantity, ea.status, ea.assigned_at, ea.returned_at
       FROM equipment_assignments ea
       JOIN inventory_items ii ON ii.id = ea.inventory_item_id
       WHERE ea.employee_id = ?`,
    )
    .all(empId);

  const changeRequests = await db
    .prepare(`SELECT * FROM employee_profile_change_requests WHERE employee_id = ? ORDER BY created_at DESC LIMIT 10`)
    .all(empId);

  return c.json({
    employee: employee
      ? {
          ...employee,
          full_name: employee.full_name || user.full_name,
          phone: employee.phone || user.phone || null,
          email: user.email,
        }
      : {
          id: empId,
          full_name: user.full_name,
          phone: user.phone || null,
          email: user.email,
        },
    email: user.email,
    locale: user.locale || "hi",
    audioAssist: (user as any).audio_assist !== 0,
    documents,
    trainings,
    equipment,
    changeRequests,
  });
});

employeeSelfServiceRoutes.post("/profile/change-requests", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const body = (await c.req.json().catch(() => ({}))) as {
    phone?: string;
    email?: string;
    address?: string;
    emergencyContact?: string;
    reason?: string;
  };
  const reqId = id("epcr_");
  await db.prepare(
    `INSERT INTO employee_profile_change_requests (id, employee_id, user_id, requested_fields_json, reason, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
  ).run(reqId, empId, user.id, JSON.stringify(body), body.reason || "Employee profile update request");

  return c.json({ id: reqId, status: "pending" }, 201);
});

// ─── Duty & Attendance ──────────────────────────────────────────────

employeeSelfServiceRoutes.get("/duty", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const today = getIstDate();
  const from = c.req.query("from") || today;
  const to = c.req.query("to");
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 120 });

  let shiftWhere = `WHERE sh.employee_id = ? AND sh.shift_date >= ? AND sh.status NOT IN ('draft', 'cancelled')`;
  const shiftParams: unknown[] = [empId, from];
  if (to) {
    shiftWhere += ` AND sh.shift_date <= ?`;
    shiftParams.push(to);
  }
  const shiftCountRow = (await db
    .prepare(`SELECT COUNT(*) as c FROM shifts sh ${shiftWhere}`)
    .get(...shiftParams)) as { c: number } | undefined;

  const shiftsRaw = (await db
    .prepare(
      `SELECT sh.id, sh.id as shift_id, sh.deployment_id, sh.shift_date, sh.start_time, sh.end_time, sh.status,
              sh.name as shift_name, sh.break_minutes, sh.working_days, sh.instructions, sh.recurring,
              d.start_date as assignment_start_date, d.end_date as assignment_end_date,
              ${shiftSupervisorSql} AS supervisor_id,
              s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
              s.latitude, s.longitude, s.security_instructions,
              cl.id as client_id, cl.name as client_name,
              d.designation, sup.full_name as supervisor_name, sup.phone as supervisor_phone
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN deployments d ON d.id = sh.deployment_id
       LEFT JOIN employees sup ON sup.id = ${shiftSupervisorSql}
       ${shiftWhere}
       ORDER BY sh.shift_date ASC, sh.start_time ASC
       LIMIT ? OFFSET ?`,
    )
    .all(...shiftParams, pagination.limit, pagination.offset)) as Array<Record<string, any>>;

  const shifts = shiftsRaw.map((s) => enrichShiftDuty(s)!);
  const todayDuties = shifts.filter((s) => String(s.shift_date).slice(0, 10) === today);

  const deploymentRaw = (await db
    .prepare(
      `SELECT d.id, d.designation,
              COALESCE(sh.start_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_start END) as shift_start,
              COALESCE(sh.end_time, CASE WHEN d.pending_shift_assignment = 1 THEN NULL ELSE d.shift_end END) as shift_end,
              d.start_date, d.end_date,
              d.pending_shift_assignment, d.supervisor_id,
              s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
              s.latitude, s.longitude, s.security_instructions,
              cl.id as client_id, cl.name as client_name,
              sup.full_name as supervisor_name, sup.phone as supervisor_phone
       FROM deployments d
       JOIN client_sites s ON s.id = d.site_id
       JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       LEFT JOIN LATERAL (
         SELECT sh1.start_time, sh1.end_time
         FROM shifts sh1
         WHERE sh1.employee_id = d.employee_id AND sh1.site_id = d.site_id
           AND sh1.shift_date >= ? AND sh1.status != 'cancelled'
         ORDER BY sh1.shift_date ASC, sh1.start_time ASC
         LIMIT 1
       ) sh ON true
       WHERE d.employee_id = ? AND d.status = 'active'
       ORDER BY d.created_at DESC LIMIT 1`,
    )
    .get(today, empId)) as Record<string, any> | undefined;

  const activeDeployment = deploymentRaw
    ? { ...deploymentRaw, is_admin_managed: !deploymentRaw.supervisor_id && !deploymentRaw.supervisor_name }
    : null;

  const tasks = await db
    .prepare(
      `SELECT id, site_id, shift_id, title, instructions, due_time, priority, required_evidence, status, completed_at, created_at
       FROM employee_tasks
       WHERE employee_id = ?
       ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC
       LIMIT 30`,
    )
    .all(empId);

  return c.json({
    today,
    shifts,
    todayDuties,
    activeDeployment,
    tasks,
    pagination: buildPaginationMeta(Number(shiftCountRow?.c || 0), pagination.page, pagination.pageSize),
  });
});

employeeSelfServiceRoutes.post("/duty/issues", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const body = (await c.req.json().catch(() => ({}))) as { issueType?: string; description?: string; siteId?: string };
  if (!body.description || body.description.trim().length < 3) {
    return c.json({ error: "Please describe the duty issue" }, 400);
  }
  const gid = id("grv_");
  const gCode = `GRV-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO grievances (id, grievance_code, employee_id, category, description, status, is_sensitive)
     VALUES (?, ?, ?, ?, ?, 'open', 0)`,
  ).run(gid, gCode, empId, `duty:${body.issueType || "other"}`, body.description.trim());

  await auditExtended({
    actorUserId: user.id,
    action: "employee_duty_issue_reported",
    entityType: "grievance",
    entityId: gid,
    newValue: { issueType: body.issueType, siteId: body.siteId },
  });

  return c.json({ id: gid, status: "open" }, 201);
});

export const attendanceActionSchema = z.object({
  siteId: z.string().min(1),
  shiftId: z.string().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().nonnegative().optional(),
  qrToken: z.string().optional(),
});

export async function performAttendanceCheck(userId: string, empId: string, type: "check_in" | "check_out", data: z.infer<typeof attendanceActionSchema>) {
  const empRow = (await db
    .prepare(`SELECT id, organization_id, branch_id, data_scope FROM employees WHERE id = ? FOR UPDATE`)
    .get(empId)) as { id: string; organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;
  if (!empRow) {
    return { status: 404 as const, body: { error: "Employee account not found" } };
  }
  const empScope = resolveDataScope(empRow.data_scope);
  const nowDate = new Date(nowIso());
  const dutyDate = getIstDate(nowDate);

  const periodLock = await isAttendancePeriodFinalizedForScope({
    organizationId: empRow.organization_id,
    branchId: empRow.branch_id ?? null,
    dataScope: empScope,
    periodMonth: dutyDate.slice(0, 7),
  });

  if (periodLock.finalized) {
    return { status: 409 as const, body: { error: "Attendance period is finalized" } };
  }

  const site = (await db.prepare(`
    SELECT s.*, cl.organization_id
    FROM client_sites s
    JOIN clients cl ON cl.id = s.client_id
    WHERE s.id = ?
  `).get(data.siteId)) as any;

  if (!site) return { status: 404 as const, body: { error: "Duty location not found" } };

  const activeDeployment = (await db.prepare(`
    SELECT d.id, d.client_id, d.supervisor_id, d.pending_shift_assignment
    FROM deployments d
    JOIN contracts ct ON ct.id = d.contract_id
    JOIN employees e ON e.id = d.employee_id
    WHERE d.employee_id = ?
      AND d.site_id = ?
      AND d.status = 'active'
      AND e.status = 'active'
      AND e.organization_id = ?
      AND ct.client_id = ?
      AND ct.status IN ('active', 'approved')
      AND d.start_date <= ?
      AND (d.end_date IS NULL OR d.end_date >= ?)
      AND ct.start_date <= ?
      AND ct.end_date >= ?
    ORDER BY d.created_at DESC
    LIMIT 1
  `).get(empId, site.id, site.organization_id, site.client_id, dutyDate, dutyDate, dutyDate, dutyDate)) as any;

  if (!activeDeployment) {
    return { status: 403 as const, body: { error: "You do not have an active assignment at this duty location" } };
  }

  // Identify today's target shift upfront (if check-in) so an unclosed shift from an earlier day
  // whose scheduled window already expired becomes an incomplete exception rather than blocking today's new shift.
  let targetShift: Record<string, any> | undefined;
  if (type === "check_in") {
    targetShift = data.shiftId
      ? ((await db.prepare(`
          SELECT * FROM shifts
          WHERE id = ? AND employee_id = ? AND site_id = ? AND shift_date = ? AND status NOT IN ('draft', 'cancelled')
        `).get(data.shiftId, empId, site.id, dutyDate)) as Record<string, any> | undefined)
      : ((await db.prepare(`
          SELECT * FROM shifts
          WHERE employee_id = ? AND site_id = ? AND shift_date = ? AND status = 'scheduled'
          ORDER BY start_time ASC LIMIT 1
        `).get(empId, site.id, dutyDate)) as Record<string, any> | undefined);

    if (!targetShift) {
      return {
        status: 403 as const,
        body: { error: "No scheduled duty shift found for today; cannot start duty without an assigned shift" },
      };
    }

    const approvedLeave = await db.prepare(
      `SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ? LIMIT 1`,
    ).get(empId, dutyDate, dutyDate);
    if (approvedLeave) {
      return { status: 409 as const, body: { error: "Cannot start duty while on approved leave" } };
    }
  }

  // Resolve active unclosed check-in; exclude already-ended previous-day missing check-outs
  const windowEndIso = nowDate.toISOString();
  const windowStartIso = new Date(nowDate.getTime() - 24 * 3600 * 1000).toISOString();
  const recentOpenCheckIns = (await db.prepare(`
    SELECT a.id, a.site_id, a.shift_id, a.duty_date, a.recorded_at,
           a.scheduled_start_time, a.scheduled_end_time, a.scheduled_work_minutes
    FROM attendance a
    WHERE a.employee_id = ?
      AND a.type = 'check_in'
      AND a.check_out_id IS NULL
      AND NULLIF(a.recorded_at, '')::timestamptz
          BETWEEN CAST(? AS timestamptz)
          AND CAST(? AS timestamptz)
      AND NOT EXISTS (
        SELECT 1 FROM attendance co
        WHERE co.employee_id = a.employee_id
          AND co.site_id = a.site_id
          AND co.type = 'check_out'
          AND co.check_in_id = a.id
      )
    ORDER BY a.recorded_at DESC
    LIMIT 5
  `).all(empId, windowStartIso, windowEndIso)) as Array<Record<string, any>>;

  const prevDutyDate = addDaysIso(dutyDate, -1);
  const nowIstMin = getIstMinutes(nowDate);
  const isCheckInStillActive = (ci: Record<string, any>): boolean => {
    const ciDate = String(ci.duty_date || ci.recorded_at || "").slice(0, 10);
    if (ciDate === dutyDate) return true;
    if (ciDate === prevDutyDate && ci.scheduled_start_time && ci.scheduled_end_time) {
      // Only an overnight shift from yesterday that hasn't ended yet can still be checked out / considered active
      const overnight = toMinutes(ci.scheduled_end_time) <= toMinutes(ci.scheduled_start_time);
      if (overnight) return nowIstMin <= toMinutes(ci.scheduled_end_time) + 240;
      return false;
    }
    return false;
  };

  const activeOpenCheckIn = recentOpenCheckIns.find((ci) =>
    type === "check_in" && targetShift
      ? ci.shift_id === targetShift.id || isCheckInStillActive(ci)
      : isCheckInStillActive(ci),
  );

  if (type === "check_in" && activeOpenCheckIn) {
    return {
      status: 409 as const,
      body: { error: "Already checked in for an active duty" },
    };
  }

  const openCheckIn =
    type === "check_out"
      ? recentOpenCheckIns.find(
          (ci) =>
            ci.site_id === site.id &&
            ((data.shiftId && ci.shift_id === data.shiftId) || isCheckInStillActive(ci)),
        )
      : undefined;
  if (type === "check_out" && !openCheckIn) {
    return {
      status: 400 as const,
      body: { error: "No active check-in found to end duty" },
    };
  }

  if (type === "check_out" && openCheckIn?.shift_id) {
    targetShift = (await db.prepare(`SELECT * FROM shifts WHERE id = ?`).get(openCheckIn.shift_id)) as Record<string, any> | undefined;
  }

  let validationStatus = "pending_verification";
  const notes: string[] = [];
  let qrVerified = 0;

  if (data.qrToken) {
    if (data.qrToken !== site.qr_token) {
      return { status: 400 as const, body: { error: "Invalid site QR code" } };
    }
    qrVerified = 1;
  }

  if (site.latitude != null && site.longitude != null && data.latitude != null && data.longitude != null) {
    const distance = haversineMeters(site.latitude, site.longitude, data.latitude, data.longitude);
    if (distance > (site.geofence_radius_m || 150)) {
      validationStatus = "rejected";
      notes.push(`Outside duty geofence (${Math.round(distance)}m)`);
    } else if (data.accuracyMeters != null && data.accuracyMeters > 120) {
      validationStatus = "needs_review";
      notes.push("Weak GPS signal");
    }
  } else if (!data.qrToken) {
    validationStatus = "needs_review";
    notes.push("Pending verification (no GPS/QR)");
  }

  if (validationStatus === "rejected") {
    return { status: 422 as const, body: { error: "You are not at the duty location", validationStatus } };
  }

  const recordedAt = nowIso();
  const attId = id("att_");
  const isFlagged = validationStatus === "needs_review" ? 1 : 0;
  const flagReason = isFlagged ? notes.join("; ") || "Exception verification required" : null;

  if (type === "check_in" && targetShift) {
    const rawShiftDur = computeShiftDurationMinutes(targetShift.start_time, targetShift.end_time);
    const breakMin = Number(targetShift.break_minutes ?? 0);
    const scheduledWorkMin = Math.max(1, rawShiftDur - breakMin);
    const nowMin = getIstMinutes(nowDate);
    const startMin = toMinutes(targetShift.start_time);
    const lateMinutes = nowMin > startMin ? nowMin - startMin : 0;

    await db.prepare(
      `INSERT INTO attendance (
         id, employee_id, site_id, shift_id, deployment_id, client_id, supervisor_id,
         type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes,
         server_validated, validation_status, flagged, flag_reason,
         latitude, longitude, accuracy_meters, qr_verified, late_minutes, notes, data_scope
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'check_in', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      attId,
      empId,
      site.id,
      targetShift.id,
      activeDeployment.id,
      activeDeployment.client_id,
      attendanceSupervisor(targetShift, activeDeployment.supervisor_id),
      recordedAt,
      String(targetShift.shift_date).slice(0, 10),
      targetShift.start_time,
      targetShift.end_time,
      scheduledWorkMin,
      validationStatus,
      isFlagged,
      flagReason,
      data.latitude ?? null,
      data.longitude ?? null,
      data.accuracyMeters ?? null,
      qrVerified,
      lateMinutes,
      notes.join("; ") || null,
      empScope,
    );

    await auditExtended({
      actorUserId: userId,
      action: "employee_attendance_check_in",
      entityType: "attendance",
      entityId: attId,
      newValue: { siteId: site.id, shiftId: targetShift.id, validationStatus, recordedAt },
    });

    const empMeta = (await db.prepare(`SELECT branch_id, data_scope FROM employees WHERE id = ?`).get(empId)) as { branch_id?: string | null; data_scope?: string } | undefined;
    await enqueueTimesheetRecalculation({
      organizationId: site.organization_id,
      branchId: empMeta?.branch_id ?? null,
      dataScope: resolveDataScope(empMeta?.data_scope),
      employeeId: empId,
      shiftId: targetShift.id,
      dutyDate: String(targetShift.shift_date).slice(0, 10),
      sourceEvent: "check_in",
      sourceEntityId: attId,
    });

    return {
      status: 201 as const,
      body: {
        id: attId,
        type,
        recordedAt,
        validationStatus,
        dutyState: "on_duty",
        siteName: site.name,
        shiftId: targetShift.id,
      },
    };
  }

  // Check-out: compute actual elapsed, short, and potential overtime preserving actual timestamps
  const checkInMs = Date.parse(openCheckIn!.recorded_at);
  const checkOutMs = Date.parse(recordedAt);
  if (!Number.isFinite(checkInMs) || checkOutMs <= checkInMs) {
    return { status: 400 as const, body: { error: "Invalid chronological check-out timestamp" } };
  }

  const elapsedMinutes = Math.max(0, Math.round((checkOutMs - checkInMs) / 60000));
  const breakMin = Number(targetShift?.break_minutes ?? 0);
  const rawShiftDur = targetShift ? computeShiftDurationMinutes(targetShift.start_time, targetShift.end_time) : elapsedMinutes;
  const scheduledWorkMin =
    Number(openCheckIn?.scheduled_work_minutes) ||
    (targetShift ? Math.max(1, rawShiftDur - breakMin) : 480);
  const effectiveBreak = computeApplicableUnpaidBreak(elapsedMinutes, breakMin, rawShiftDur);
  const actualWorkMinutes = Math.max(0, elapsedMinutes - effectiveBreak);
  const shortMinutes = Math.max(0, scheduledWorkMin - actualWorkMinutes);
  const potentialOvertimeMinutes = Math.max(0, actualWorkMinutes - scheduledWorkMin);
  const origDutyDate = openCheckIn?.duty_date || (targetShift ? String(targetShift.shift_date).slice(0, 10) : dutyDate);

  await db.prepare(
    `INSERT INTO attendance (
       id, employee_id, site_id, shift_id, deployment_id, client_id, supervisor_id,
       type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes,
       actual_work_minutes, short_minutes, potential_overtime_minutes, overtime_minutes,
       server_validated, validation_status, flagged, flag_reason,
       latitude, longitude, accuracy_meters, qr_verified, notes, check_in_id, data_scope
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'check_out', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    attId,
    empId,
    site.id,
    openCheckIn?.shift_id ?? null,
    activeDeployment.id,
    activeDeployment.client_id,
    attendanceSupervisor(targetShift, activeDeployment.supervisor_id),
    recordedAt,
    origDutyDate,
    openCheckIn?.scheduled_start_time ?? targetShift?.start_time ?? null,
    openCheckIn?.scheduled_end_time ?? targetShift?.end_time ?? null,
    scheduledWorkMin,
    actualWorkMinutes,
    shortMinutes,
    potentialOvertimeMinutes,
    potentialOvertimeMinutes,
    validationStatus,
    isFlagged,
    flagReason,
    data.latitude ?? null,
    data.longitude ?? null,
    data.accuracyMeters ?? null,
    qrVerified,
    notes.join("; ") || null,
    openCheckIn!.id,
    empScope,
  );

  // Pair check-in with check-out and propagate duration + pending verification status
  await db.prepare(
    `UPDATE attendance
     SET check_out_id = ?, actual_work_minutes = ?, short_minutes = ?,
         potential_overtime_minutes = ?, overtime_minutes = ?, validation_status = ?,
         flagged = CASE WHEN flagged = 1 OR ? = 1 THEN 1 ELSE 0 END,
         flag_reason = COALESCE(flag_reason, ?),
         data_scope = COALESCE(data_scope, ?)
     WHERE id = ?`,
  ).run(
    attId,
    actualWorkMinutes,
    shortMinutes,
    potentialOvertimeMinutes,
    potentialOvertimeMinutes,
    validationStatus,
    isFlagged,
    flagReason,
    empScope,
    openCheckIn!.id,
  );

  if (openCheckIn?.shift_id) {
    await db.prepare(`UPDATE shifts SET status = 'completed', updated_at = ? WHERE id = ?`).run(recordedAt, openCheckIn.shift_id);
  }

  await auditExtended({
    actorUserId: userId,
    action: "employee_attendance_check_out",
    entityType: "attendance",
    entityId: attId,
    newValue: {
      siteId: site.id,
      checkInId: openCheckIn!.id,
      actualWorkMinutes,
      shortMinutes,
      potentialOvertimeMinutes,
      validationStatus,
      recordedAt,
    },
  });

  const empMetaOut = (await db.prepare(`SELECT branch_id, data_scope FROM employees WHERE id = ?`).get(empId)) as { branch_id?: string | null; data_scope?: string } | undefined;
  await enqueueTimesheetRecalculation({
    organizationId: site.organization_id,
    branchId: empMetaOut?.branch_id ?? null,
    dataScope: resolveDataScope(empMetaOut?.data_scope),
    employeeId: empId,
    shiftId: openCheckIn?.shift_id ?? null,
    dutyDate: origDutyDate,
    sourceEvent: "check_out",
    sourceEntityId: attId,
  });

  return {
    status: 201 as const,
    body: {
      id: attId,
      type,
      recordedAt,
      validationStatus,
      dutyState: "pending_verification",
      siteName: site.name,
      actualWorkMinutes,
      shortMinutes,
      potentialOvertimeMinutes,
    },
  };
}

employeeSelfServiceRoutes.post("/attendance/check-in", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const parsed = attendanceActionSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const res = await db.transaction(async () =>
    performAttendanceCheck(user.id, empId, "check_in", parsed.data),
  )();
  return c.json(res.body, res.status);
});

employeeSelfServiceRoutes.post("/attendance/check-out", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const parsed = attendanceActionSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const res = await db.transaction(async () =>
    performAttendanceCheck(user.id, empId, "check_out", parsed.data),
  )();
  return c.json(res.body, res.status);
});

const syncSchema = z.object({
  clientSyncId: z.string().min(4).max(120),
  siteId: z.string().min(1),
  shiftId: z.string().optional().nullable(),
  dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  type: z.enum(["check_in", "check_out"]),
  offlineRecordedAt: z.string().datetime({ offset: true }),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().nonnegative().optional(),
});

employeeSelfServiceRoutes.post("/attendance/sync", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const parsed = syncSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const nowMs = Date.parse(nowIso()) || Date.now();
  const recordedTime = new Date(d.offlineRecordedAt);
  if (!Number.isFinite(recordedTime.getTime()) || recordedTime.getTime() > nowMs) {
    return c.json({ error: "Invalid or future offline attendance timestamp" }, 400);
  }
  const recordedAt = recordedTime.toISOString();

  return db.transaction(async () => {
    const empRow = (await db
      .prepare(`SELECT id, organization_id, branch_id, data_scope FROM employees WHERE id = ? FOR UPDATE`)
      .get(empId)) as { id: string; organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;
    if (!empRow) return c.json({ error: "Employee not found" }, 404);
    const empScope = resolveDataScope(empRow.data_scope);

    const existing = await db
      .prepare(`SELECT id, status, attendance_id FROM employee_attendance_sync WHERE client_sync_id = ? AND employee_id = ?`)
      .get(d.clientSyncId, empId) as { id: string; status: string; attendance_id: string } | undefined;
    if (existing) {
      return c.json({ id: existing.id, attendanceId: existing.attendance_id, status: existing.status, duplicate: true }, 200);
    }

    const calendarIstDate = getIstDate(recordedTime);
    const prevIstDate = addDaysIso(calendarIstDate, -1);

    // Resolve shift by explicit shiftId or target dutyDate (handling delayed/out-of-order & overnight punches)
    let targetShift: Record<string, any> | undefined;
    if (d.shiftId) {
      targetShift = (await db
        .prepare(`SELECT * FROM shifts WHERE id = ? AND employee_id = ? AND site_id = ? AND status != 'cancelled'`)
        .get(d.shiftId, empId, d.siteId)) as Record<string, any> | undefined;
      if (!targetShift) {
        return c.json({ error: "Referenced shift does not belong to this employee and site" }, 403);
      }
    } else if (d.type === "check_in") {
      const targetDate = d.dutyDate || calendarIstDate;
      targetShift = (await db
        .prepare(
          `SELECT * FROM shifts
           WHERE employee_id = ? AND site_id = ? AND shift_date = ? AND status NOT IN ('draft', 'cancelled')
           ORDER BY start_time ASC LIMIT 1`,
        )
        .get(empId, d.siteId, targetDate)) as Record<string, any> | undefined;
      if (!targetShift) {
        return c.json({ error: "No scheduled shift found for offline attendance date" }, 403);
      }
    }

    // For check-out, resolve open check-in specifically on this shift OR dutyDate / overnight previous day
    let matchedCheckIn: Record<string, any> | undefined;
    if (d.type === "check_out") {
      if (targetShift) {
        matchedCheckIn = (await db
          .prepare(
            `SELECT * FROM attendance
             WHERE employee_id = ? AND site_id = ? AND shift_id = ? AND type = 'check_in'
               AND check_out_id IS NULL AND validation_status != 'rejected'
             ORDER BY NULLIF(recorded_at, '')::timestamptz DESC NULLS LAST LIMIT 1`,
          )
          .get(empId, d.siteId, targetShift.id)) as Record<string, any> | undefined;
      } else {
        const searchDate = d.dutyDate || calendarIstDate;
        const candidates = (await db
          .prepare(
            `SELECT * FROM attendance
             WHERE employee_id = ? AND site_id = ? AND type = 'check_in'
               AND check_out_id IS NULL AND validation_status != 'rejected'
               AND COALESCE(duty_date, substr(recorded_at, 1, 10)) IN (?, ?)
             ORDER BY NULLIF(recorded_at, '')::timestamptz DESC NULLS LAST LIMIT 5`,
          )
          .all(empId, d.siteId, searchDate, prevIstDate)) as Array<Record<string, any>>;

        matchedCheckIn = candidates.find((ci) => {
          const ciDate = String(ci.duty_date || ci.recorded_at || "").slice(0, 10);
          if (ciDate === searchDate) return true;
          return Boolean(
            ciDate === prevIstDate &&
              ci.scheduled_start_time &&
              ci.scheduled_end_time &&
              toMinutes(ci.scheduled_end_time) <= toMinutes(ci.scheduled_start_time),
          );
        });
      }

      if (!matchedCheckIn) {
        return c.json({ error: "No active or matching open check-in found for offline duty date" }, 400);
      }

      if (!targetShift && matchedCheckIn.shift_id) {
        targetShift = (await db.prepare(`SELECT * FROM shifts WHERE id = ?`).get(matchedCheckIn.shift_id)) as
          | Record<string, any>
          | undefined;
      }

      const ciMs = Date.parse(matchedCheckIn.recorded_at);
      if (!Number.isFinite(ciMs) || recordedTime.getTime() <= ciMs) {
        return c.json({ error: "Offline check-out timestamp must be after matching check-in timestamp" }, 409);
      }
      if (recordedTime.getTime() - ciMs > 86_400_000) {
        return c.json({ error: "Duty exceeds 24 hours; correction required" }, 409);
      }
    }

    const dutyDate = String(
      d.dutyDate || targetShift?.shift_date || matchedCheckIn?.duty_date || calendarIstDate,
    ).slice(0, 10);

    const periodLock = await isAttendancePeriodFinalizedForScope({
      organizationId: empRow.organization_id,
      branchId: empRow.branch_id ?? null,
      dataScope: empScope,
      periodMonth: dutyDate.slice(0, 7),
    });

    if (periodLock.finalized) {
      return c.json({ error: "Attendance period is finalized" }, 409);
    }

    const deployment = (await db.prepare(`
      SELECT d.id, d.client_id, d.supervisor_id
      FROM deployments d
      JOIN contracts ct ON ct.id = d.contract_id
      JOIN employees e ON e.id = d.employee_id
      JOIN client_sites s ON s.id = d.site_id
      JOIN clients cl ON cl.id = s.client_id
      WHERE d.employee_id = ?
        AND d.site_id = ?
        AND e.organization_id = cl.organization_id
        AND COALESCE(d.data_scope, 'production') = ?
        AND ct.client_id = s.client_id
        AND ct.status IN ('active', 'approved', 'expired', 'completed')
        AND ct.approval_status = 'approved'
        AND d.start_date <= ?
        AND (d.end_date IS NULL OR d.end_date >= ?)
        AND ct.start_date <= ?
        AND ct.end_date >= ?
      ORDER BY CASE WHEN d.status = 'active' THEN 0 ELSE 1 END, d.created_at DESC
      LIMIT 1
    `).get(empId, d.siteId, empScope, dutyDate, dutyDate, dutyDate, dutyDate)) as
      | { id: string; client_id: string; supervisor_id: string | null }
      | undefined;
    if (!deployment) return c.json({ error: "You were not assigned to this duty location on that date" }, 403);

    if (d.type === "check_in" && targetShift) {
      const dupShiftCheckIn = await db
        .prepare(
          `SELECT id FROM attendance
           WHERE employee_id = ? AND site_id = ? AND shift_id = ? AND type = 'check_in' AND validation_status != 'rejected'
           LIMIT 1`,
        )
        .get(empId, d.siteId, targetShift.id);
      if (dupShiftCheckIn) {
        return c.json({ error: "Already checked in for this duty shift" }, 409);
      }
    }

    const rawShiftDur = targetShift ? computeShiftDurationMinutes(targetShift.start_time, targetShift.end_time) : 0;
    const shiftBreak = Number(targetShift?.break_minutes ?? 0);
    const scheduledWorkMin =
      Number(matchedCheckIn?.scheduled_work_minutes) ||
      (targetShift ? Math.max(1, rawShiftDur - shiftBreak) : null);

    let actualWorkMinutes: number | null = null;
    let shortMinutes: number | null = null;
    let potentialOvertimeMinutes: number | null = null;
    if (d.type === "check_out" && matchedCheckIn) {
      const elapsed = Math.max(0, Math.round((recordedTime.getTime() - Date.parse(matchedCheckIn.recorded_at)) / 60000));
      const effBreak = computeApplicableUnpaidBreak(elapsed, shiftBreak, rawShiftDur || elapsed);
      actualWorkMinutes = Math.max(0, elapsed - effBreak);
      const targetMin = scheduledWorkMin ?? 480;
      shortMinutes = Math.max(0, targetMin - actualWorkMinutes);
      potentialOvertimeMinutes = Math.max(0, actualWorkMinutes - targetMin);
    }

    const attId = id("att_");
    await db.prepare(
      `INSERT INTO attendance (
         id, employee_id, site_id, shift_id, deployment_id, client_id, supervisor_id,
         type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes,
         actual_work_minutes, short_minutes, potential_overtime_minutes, overtime_minutes,
         server_validated, validation_status, flagged, flag_reason,
         latitude, longitude, accuracy_meters, source, notes, check_in_id, data_scope, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'needs_review', 1, 'Offline sync pending review', ?, ?, ?, 'offline_sync', ?, ?, ?, ?)`,
    ).run(
      attId,
      empId,
      d.siteId,
      targetShift?.id ?? matchedCheckIn?.shift_id ?? null,
      deployment.id,
      deployment.client_id,
      attendanceSupervisor(targetShift, deployment.supervisor_id),
      d.type,
      recordedAt,
      dutyDate,
      matchedCheckIn?.scheduled_start_time ?? targetShift?.start_time ?? null,
      matchedCheckIn?.scheduled_end_time ?? targetShift?.end_time ?? null,
      scheduledWorkMin,
      actualWorkMinutes,
      shortMinutes,
      potentialOvertimeMinutes,
      potentialOvertimeMinutes ?? 0,
      d.latitude ?? null,
      d.longitude ?? null,
      d.accuracyMeters ?? null,
      `Offline attempt at ${d.offlineRecordedAt} — pending verification`,
      d.type === "check_out" ? matchedCheckIn?.id ?? null : null,
      empScope,
      nowIso(),
    );

    if (d.type === "check_out" && matchedCheckIn) {
      await db.prepare(
        `UPDATE attendance
         SET check_out_id = ?, actual_work_minutes = ?, short_minutes = ?,
             potential_overtime_minutes = ?, overtime_minutes = ?, validation_status = 'needs_review', flagged = 1, updated_at = ?
         WHERE id = ?`,
      ).run(attId, actualWorkMinutes, shortMinutes, potentialOvertimeMinutes, potentialOvertimeMinutes ?? 0, nowIso(), matchedCheckIn.id);
    }

    const syncId = id("eas_");
    await db.prepare(
      `INSERT INTO employee_attendance_sync (id, client_sync_id, employee_id, site_id, type, offline_recorded_at, status, attendance_id)
       VALUES (?, ?, ?, ?, ?, ?, 'needs_review', ?)`,
    ).run(syncId, d.clientSyncId, empId, d.siteId, d.type, d.offlineRecordedAt, attId);

    await enqueueTimesheetRecalculation({
      organizationId: empRow.organization_id,
      branchId: empRow.branch_id ?? null,
      dataScope: empScope,
      employeeId: empId,
      shiftId: targetShift?.id ?? matchedCheckIn?.shift_id ?? null,
      dutyDate,
      sourceEvent: "offline_sync",
      sourceEntityId: attId,
    });

    return c.json({ id: syncId, attendanceId: attId, status: "needs_review", dutyDate }, 201);
  })();
});

employeeSelfServiceRoutes.get("/attendance/history", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const month = c.req.query("month");
  const statusFilter = c.req.query("status");
  const from = c.req.query("from");
  const to = c.req.query("to");
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 200 });
  const dutyDateExpr = `COALESCE(NULLIF(a.duty_date, ''), ${pgIstDateExpr("a.recorded_at")})`;

  let whereSql = ` WHERE a.employee_id = ?`;
  const params: unknown[] = [empId];
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    whereSql += ` AND substr(${dutyDateExpr}, 1, 7) = ?`;
    params.push(month);
  }
  if (from) {
    whereSql += ` AND ${dutyDateExpr} >= ?`;
    params.push(from);
  }
  if (to) {
    whereSql += ` AND ${dutyDateExpr} <= ?`;
    params.push(to);
  }
  if (statusFilter && statusFilter !== "all") {
    whereSql += ` AND a.validation_status = ?`;
    params.push(statusFilter);
  }
  if (pagination.search) {
    whereSql += ` AND (LOWER(COALESCE(s.name, '')) LIKE LOWER(?) OR LOWER(COALESCE(cl.name, '')) LIKE LOWER(?) OR LOWER(COALESCE(sh.name, '')) LIKE LOWER(?))`;
    const pat = `%${pagination.search}%`;
    params.push(pat, pat, pat);
  }

  const countRow = (await db
    .prepare(
      `SELECT COUNT(*) as c
       FROM attendance a
       JOIN client_sites s ON s.id = a.site_id
       LEFT JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN shifts sh ON sh.id = a.shift_id
       ${whereSql}`,
    )
    .get(...params)) as { c: number } | undefined;

  const rawRecords = (await db
    .prepare(
      `SELECT a.id, a.type, a.recorded_at, ${dutyDateExpr} as duty_date, a.validation_status, a.verification_remarks, a.verified_at,
              a.scheduled_start_time, a.scheduled_end_time, a.scheduled_work_minutes,
              a.actual_work_minutes, a.short_minutes, a.potential_overtime_minutes,
              a.late_minutes, a.overtime_minutes, a.notes, a.source, a.check_in_id, a.check_out_id,
              s.name as site_name, cl.name as client_name, sh.name as shift_name
       FROM attendance a
       JOIN client_sites s ON s.id = a.site_id
       LEFT JOIN clients cl ON cl.id = s.client_id
       LEFT JOIN shifts sh ON sh.id = a.shift_id
       ${whereSql}
       ORDER BY a.recorded_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pagination.limit, pagination.offset)) as Array<Record<string, any>>;

  const nowDate = new Date();
  const records = rawRecords.map((r) => {
    const isIncomplete = (r.type === "check_in" && !r.check_out_id) || (r.type === "check_out" && !r.check_in_id);
    const op = resolveOperationalShiftStatus({
      dutyDate: r.duty_date,
      startTime: r.scheduled_start_time,
      endTime: r.scheduled_end_time,
      checkInIso: r.type === "check_in" ? r.recorded_at : r.check_in_id ? r.recorded_at : null,
      checkOutIso: r.type === "check_out" ? r.recorded_at : null,
      checkInVerificationStatus: r.type === "check_in" ? r.validation_status : r.check_in_id ? r.validation_status : null,
      checkOutVerificationStatus: r.type === "check_out" ? r.validation_status : null,
      now: nowDate,
    });
    return {
      ...r,
      is_incomplete: isIncomplete,
      operational_status: op.operationalStatus,
      operational_label: op.operationalLabel,
      validation_status: isIncomplete && r.validation_status === "validated" ? "pending_verification" : r.validation_status,
    };
  });

  const corrections = await db
    .prepare(
      `SELECT id, shift_date, proposed_status, reason, status, requested_at as created_at
       FROM attendance_corrections
       WHERE employee_id = ?
       ORDER BY requested_at DESC
       LIMIT 30`,
    )
    .all(empId);

  return c.json({
    records,
    corrections,
    timezone: "Asia/Kolkata",
    pagination: buildPaginationMeta(Number(countRow?.c || 0), pagination.page, pagination.pageSize),
  });
});

employeeSelfServiceRoutes.post("/attendance/corrections", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { shiftDate?: string; reason?: string; proposedStatus?: string };
  if (!body.shiftDate || !body.reason) return c.json({ error: "shiftDate and reason required" }, 400);

  const corrId = id("ac_");
  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO attendance_corrections (id, employee_id, shift_date, proposed_status, reason, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`,
    ).run(corrId, empId, body.shiftDate!, body.proposedStatus || "present", body.reason!.trim());

    const empMetaCorr = (await db.prepare(`SELECT organization_id, branch_id, data_scope FROM employees WHERE id = ?`).get(empId)) as { organization_id: string; branch_id?: string | null; data_scope?: string } | undefined;
    if (empMetaCorr?.organization_id) {
      await enqueueTimesheetRecalculation({
        organizationId: empMetaCorr.organization_id,
        branchId: empMetaCorr.branch_id ?? null,
        dataScope: resolveDataScope(empMetaCorr.data_scope),
        employeeId: empId,
        dutyDate: body.shiftDate!,
        sourceEvent: "correction_requested",
        sourceEntityId: corrId,
      });
    }
  })();

  return c.json({ id: corrId, status: "pending" }, 201);
});

// ─── Leave, Salary & Digital ID Card ────────────────────────────────

employeeSelfServiceRoutes.get("/leave", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const balances = await db
    .prepare(
      `SELECT lt.id as leave_type_id, lt.name, lt.annual_allowance as annual_quota,
              GREATEST(0, lt.annual_allowance - COALESCE(lb.balance_days, lt.annual_allowance)) as used_days,
              COALESCE(lb.balance_days, lt.annual_allowance) as balance_days
       FROM leave_types lt
       LEFT JOIN leave_balances lb ON lb.leave_type_id = lt.id AND lb.employee_id = ?
       WHERE lt.organization_id = (
         SELECT organization_id FROM employees WHERE id = ?
       )`,
    )
    .all(empId, empId);

  const requests = await db
    .prepare(
      `SELECT lr.id, lr.start_date, lr.end_date, lr.reason, lr.status, lr.review_notes, lr.created_at,
              lt.name as leave_type_name
       FROM leave_requests lr
       LEFT JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.employee_id = ?
       ORDER BY lr.created_at DESC LIMIT 30`,
    )
    .all(empId);

  return c.json({ balances, requests });
});

const empLeaveSchema = z.object({
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  reasonCategory: z.enum(["sick", "family", "personal", "other"]).default("personal"),
  notes: z.string().max(500).optional(),
});

employeeSelfServiceRoutes.post("/leave", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const parsed = empLeaveSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  if (d.endDate < d.startDate) return c.json({ error: "End date must be on or after start date" }, 400);

  const overlap = await db
    .prepare(
      `SELECT id FROM leave_requests
       WHERE employee_id = ? AND status IN ('pending', 'approved')
         AND NOT (end_date < ? OR start_date > ?)`,
    )
    .get(empId, d.startDate, d.endDate);
  if (overlap) return c.json({ error: "Overlapping leave request already exists" }, 409);

  let lt = await db.prepare(`SELECT id FROM leave_types LIMIT 1`).get() as { id: string } | undefined;
  if (!lt) {
    const org = await db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string };
    const ltId = id("lt_");
    await db.prepare(`INSERT INTO leave_types (id, organization_id, name, code, annual_allowance) VALUES (?, ?, 'General Leave', 'GL', 12)`).run(ltId, org.id);
    lt = { id: ltId };
  }

  const lrId = id("lr_");
  await db.prepare(
    `INSERT INTO leave_requests (id, employee_id, leave_type_id, start_date, end_date, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(lrId, empId, lt.id, d.startDate, d.endDate, `${d.reasonCategory}: ${d.notes || d.reasonCategory}`);

  return c.json({ id: lrId, status: "pending" }, 201);
});

employeeSelfServiceRoutes.post("/leave/:id/withdraw", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const lid = c.req.param("id") ?? "";
  const req = await db.prepare(`SELECT id, status FROM leave_requests WHERE id = ? AND employee_id = ?`).get(lid, empId) as
    | { id: string; status: string }
    | undefined;
  if (!req) return c.json({ error: "Leave request not found" }, 404);
  if (req.status !== "pending") return c.json({ error: "Only pending leave requests can be withdrawn" }, 400);

  await db.prepare(`UPDATE leave_requests SET status = 'cancelled' WHERE id = ?`).run(lid);
  return c.json({ ok: true, status: "cancelled" });
});

employeeSelfServiceRoutes.get("/salary", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const month = c.req.query("month");
  const statusFilter = c.req.query("status");
  const pagination = parsePagination(c.req.query(), { defaultPageSize: 25, maxPageSize: 100 });

  let whereSql = `
    WHERE p.employee_id = ?
      AND COALESCE(p.is_draft, 0) = 0
      AND pr.status IN ('approved', 'payment_pending', 'partially_paid', 'paid', 'closed', 'released', 'finalized')
  `;
  const params: unknown[] = [empId];
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    whereSql += ` AND pr.period_month = ?`;
    params.push(month);
  }
  if (statusFilter && statusFilter !== "all") {
    whereSql += ` AND COALESCE(sp.status, p.payment_status, pr.status) = ?`;
    params.push(statusFilter);
  }

  const countRow = (await db
    .prepare(
      `SELECT COUNT(*) as c
       FROM payslips p
       JOIN payroll_runs pr ON pr.id = p.payroll_run_id
       LEFT JOIN salary_payments sp ON sp.payslip_id = p.id
       ${whereSql}`,
    )
    .get(...params)) as { c: number } | undefined;

  // Strictly show only approved/paid own non-draft payslips; never expose draft or unrelated employee slips
  const payslips = await db
    .prepare(
      `SELECT p.id, p.payroll_run_id, pr.period_month, pr.status as payroll_status,
              p.calculation_version, p.payment_status as slip_payment_status, p.paid_amount as slip_paid_amount,
              p.outstanding_amount, p.gross, p.deductions, p.net, p.epf, p.esi, p.details, p.created_at,
              sp.status as payment_status, sp.payment_date as paid_at, sp.amount as paid_amount, sp.reference as payment_reference
       FROM payslips p
       JOIN payroll_runs pr ON pr.id = p.payroll_run_id
       LEFT JOIN salary_payments sp ON sp.payslip_id = p.id
       ${whereSql}
       ORDER BY pr.period_month DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pagination.limit, pagination.offset);

  return c.json({
    payslips,
    pagination: buildPaginationMeta(Number(countRow?.c || 0), pagination.page, pagination.pageSize),
  });
});

employeeSelfServiceRoutes.post("/salary/complaint", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { month?: string; reason?: string; notes?: string };
  if (!body.reason) return c.json({ error: "Reason is required" }, 400);

  const gid = id("grv_");
  const gCode = `GRV-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO grievances (id, grievance_code, employee_id, category, description, status, is_sensitive)
     VALUES (?, ?, ?, 'salary', ?, 'open', 0)`,
  ).run(gid, gCode, empId, `${body.month || ""} — ${body.reason}${body.notes ? `: ${body.notes}` : ""}`.trim());

  return c.json({ id: gid, status: "open" }, 201);
});

employeeSelfServiceRoutes.get("/id-card", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const emp = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.status, e.hire_date,
              b.name as branch_name
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.id = ?`,
    )
    .get(empId) as any;
  if (!emp) return c.json({ error: "Employee not found" }, 404);

  let card = await db
    .prepare(
      `SELECT id, card_number, issued_at, expires_at, verification_ref, status FROM employee_id_cards WHERE employee_id = ? ORDER BY created_at DESC LIMIT 1`,
    )
    .get(empId) as any;

  if (!card) {
    const cid = id("idc_");
    const cardNum = `SC-${emp.employee_code}-${cid.slice(-4).toUpperCase()}`;
    const vRef = `SENTRICORE-ID:${cardNum}:${cid.slice(0, 10)}`;
    await db.prepare(
      `INSERT INTO employee_id_cards (id, employee_id, card_number, issued_at, expires_at, verification_ref, status)
       VALUES (?, ?, ?, date('now'), date('now', '+2 years'), ?, ?)`,
    ).run(cid, empId, cardNum, vRef, emp.status === "active" ? "active" : "revoked");
    card = await db
      .prepare(`SELECT id, card_number, issued_at, expires_at, verification_ref, status FROM employee_id_cards WHERE id = ?`)
      .get(cid);
  }

  return c.json({
    employee: emp,
    card,
    qrReference: card.verification_ref || `SENTRICORE-ID:${card.card_number}:${card.id.slice(0, 10)}`,
  });
});

// ─── Tasks, Patrols, Messages, Help, Grievances & Emergency ─────────

employeeSelfServiceRoutes.get("/tasks", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const tasks = await db
    .prepare(
      `SELECT t.*, s.name as site_name
       FROM employee_tasks t
       LEFT JOIN client_sites s ON s.id = t.site_id
       WHERE t.employee_id = ?
       ORDER BY t.status ASC, t.created_at DESC`,
    )
    .all(empId);

  const dep = await db
    .prepare(`SELECT site_id FROM deployments WHERE employee_id = ? AND status = 'active' LIMIT 1`)
    .get(empId) as { site_id: string } | undefined;

  const checkpoints = dep
    ? await db
        .prepare(`SELECT id, site_id, name, sequence_no FROM patrol_checkpoints WHERE site_id = ? ORDER BY sequence_no ASC`)
        .all(dep.site_id)
    : [];

  const today = new Date().toISOString().slice(0, 10);
  const patrolLogs = await db
    .prepare(
      `SELECT pl.id, pl.checkpoint_id, pc.name as checkpoint_name, pl.scanned_at
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       WHERE pl.employee_id = ? AND substr(pl.scanned_at, 1, 10) = ?
       ORDER BY pl.scanned_at DESC`,
    )
    .all(empId, today);

  return c.json({ tasks, checkpoints, patrolLogs });
});

employeeSelfServiceRoutes.post("/tasks/:id/complete", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const tid = c.req.param("id") ?? "";
  const task = await db.prepare(`SELECT id, status FROM employee_tasks WHERE id = ? AND employee_id = ?`).get(tid, empId) as
    | { id: string; status: string }
    | undefined;
  if (!task) return c.json({ error: "Task not found" }, 404);
  if (task.status === "completed") return c.json({ error: "Task already completed" }, 409);

  const body = (await c.req.json().catch(() => ({}))) as { notes?: string };
  await db.prepare(`UPDATE employee_tasks SET status = 'completed', completed_at = ?, evidence_notes = ? WHERE id = ?`).run(
    nowIso(),
    body.notes || null,
    tid,
  );
  return c.json({ ok: true, status: "completed" });
});

employeeSelfServiceRoutes.post("/patrols/checkpoint", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { checkpointId?: string; qrToken?: string; notes?: string };
  if (!body.checkpointId) return c.json({ error: "checkpointId required" }, 400);

  const cp = await db.prepare(`SELECT * FROM patrol_checkpoints WHERE id = ?`).get(body.checkpointId) as any;
  if (!cp) return c.json({ error: "Checkpoint not found" }, 404);

  const assigned = await db
    .prepare(`SELECT id FROM deployments WHERE employee_id = ? AND site_id = ? AND status = 'active'`)
    .get(empId, cp.site_id);
  if (!assigned) return c.json({ error: "Not assigned to this patrol site" }, 403);

  if (body.qrToken && body.qrToken !== cp.qr_token) {
    return c.json({ error: "Invalid patrol checkpoint QR" }, 400);
  }

  const logId = id("pl_");
  await db.prepare(`INSERT INTO patrol_logs (id, checkpoint_id, employee_id, notes) VALUES (?, ?, ?, ?)`).run(
    logId,
    cp.id,
    empId,
    body.notes || null,
  );
  return c.json({ id: logId, checkpointName: cp.name }, 201);
});

employeeSelfServiceRoutes.get("/messages", async (c) => {
  const user = c.get("user");
  const notifications = await db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(user.id);

  const allPublished = (await db
    .prepare(
      `SELECT id, title, message, announcement_type, audience_role, target_location,
              priority, cta_label, cta_url, image_url, starts_at, ends_at, expires_at,
              status, is_enabled, published_at, created_at
       FROM announcements
       WHERE status = 'published'
         AND COALESCE(is_enabled, 1) = 1
         AND audience_role IN ('all', 'security_guard', 'workforce_employee')
         AND COALESCE(target_location, 'all') IN ('all', 'employee_portal')
       ORDER BY COALESCE(starts_at, published_at, created_at) DESC LIMIT 40`,
    )
    .all()) as Array<Record<string, any>>;

  const nowMs = Date.now();
  const announcements = allPublished.filter((a) => isAnnouncementLiveAt(a, nowMs)).slice(0, 20);
  const nextBoundaryAt = getSoonestAnnouncementBoundary(allPublished, nowMs);

  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({ notifications, announcements, nextBoundaryAt });
});

employeeSelfServiceRoutes.post("/messages/:id/read", async (c) => {
  const user = c.get("user");
  const nid = c.req.param("id") ?? "";
  await db.prepare(`UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?`).run(
    nowIso(),
    nid,
    user.id,
  );
  return c.json({ ok: true });
});

employeeSelfServiceRoutes.post("/messages/:id/acknowledge", async (c) => {
  const user = c.get("user");
  const nid = c.req.param("id") ?? "";
  await db.prepare(
    `UPDATE notifications SET read_at = COALESCE(read_at, ?), acknowledged_at = COALESCE(acknowledged_at, ?) WHERE id = ? AND user_id = ?`,
  ).run(nowIso(), nowIso(), nid, user.id);
  return c.json({ ok: true });
});

employeeSelfServiceRoutes.get("/help/contacts", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const info = await db
    .prepare(
      `SELECT sup.full_name as supervisor_name, sup.phone as supervisor_phone,
              b.name as branch_name, b.phone as branch_phone, b.email as branch_email
       FROM employees e
       LEFT JOIN deployments d ON d.employee_id = e.id AND d.status = 'active'
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.id = ? LIMIT 1`,
    )
    .get(empId) as any;

  return c.json({
    supervisor: info?.supervisor_name ? { name: info.supervisor_name, phone: info.supervisor_phone } : null,
    branch: info?.branch_name ? { name: info.branch_name, phone: info.branch_phone, email: info.branch_email } : null,
    emergencyIndiaNumber: "112",
  });
});

employeeSelfServiceRoutes.get("/grievances", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const grievances = await db
    .prepare(
      `SELECT id, grievance_code, category, description, status, resolution as resolution_notes, is_sensitive, created_at
       FROM grievances WHERE employee_id = ? ORDER BY created_at DESC LIMIT 30`,
    )
    .all(empId);
  return c.json({ grievances });
});

employeeSelfServiceRoutes.post("/grievances", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { category?: string; description?: string };
  if (!body.category || !body.description || body.description.trim().length < 4) {
    return c.json({ error: "Category and description are required" }, 400);
  }
  const isSensitive = ["harassment", "safety", "workplace_behaviour"].includes(body.category) ? 1 : 0;
  const gid = id("grv_");
  const gCode = `GRV-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO grievances (id, grievance_code, employee_id, category, description, status, is_sensitive)
     VALUES (?, ?, ?, ?, ?, 'open', ?)`,
  ).run(gid, gCode, empId, body.category, body.description.trim(), isSensitive);

  return c.json({ id: gid, status: "open", isSensitive: Boolean(isSensitive) }, 201);
});

employeeSelfServiceRoutes.post("/emergencies", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const body = (await c.req.json().catch(() => ({}))) as {
    category?: string;
    description?: string;
    siteId?: string;
  };

  let siteId = body.siteId;
  if (!siteId) {
    const dep = await db
      .prepare(`SELECT site_id FROM deployments WHERE employee_id = ? AND status = 'active' LIMIT 1`)
      .get(empId) as { site_id: string } | undefined;
    siteId = dep?.site_id;
  }
  if (!siteId) {
    const anySite = await db.prepare(`SELECT id FROM client_sites LIMIT 1`).get() as { id: string } | undefined;
    siteId = anySite?.id;
  }
  if (!siteId) return c.json({ error: "No site reference available for emergency alert" }, 400);

  const incId = id("inc_");
  const incCode = `EMG-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO incidents (
       id, incident_code, site_id, reporter_user_id, category, severity, description,
       status, is_emergency, delivery_status, client_visible
     ) VALUES (?, ?, ?, ?, ?, 'critical', ?, 'reported', 1, 'queued', 1)`,
  ).run(incId, incCode, siteId, user.id, body.category || "Emergency Help", body.description || "Employee SOS alert");

  await auditExtended({
    actorUserId: user.id,
    action: "employee_emergency_alert",
    entityType: "incident",
    entityId: incId,
    newValue: { incident_code: incCode, siteId },
  });

  return c.json({ id: incId, incident_code: incCode, delivery_status: "queued" }, 201);
});

employeeSelfServiceRoutes.get("/incidents", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const incidents = await db
    .prepare(
      `SELECT i.* FROM incidents i
       WHERE i.reporter_user_id = ?
       ORDER BY i.created_at DESC LIMIT 100`,
    )
    .all(user.id) as any[];

  return c.json({ incidents });
});

employeeSelfServiceRoutes.post("/incidents", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const body = await c.req.json().catch(() => ({})) as {
    category?: string;
    severity?: string;
    description?: string;
    occurredAt?: string;
  };

  const category = body.category?.trim();
  const description = body.description?.trim();
  const severity = ["normal", "high", "critical"].includes(body.severity || "") ? body.severity! : "normal";
  if (!category || !description || description.length < 5) {
    return c.json({ error: "Category and incident description are required" }, 400);
  }

  const deployment = await db.prepare(
    `SELECT site_id FROM deployments WHERE employee_id = ? AND status = 'active' LIMIT 1`,
  ).get(empId) as { site_id: string } | undefined;
  const site = deployment || await db.prepare(`SELECT id as site_id FROM client_sites LIMIT 1`).get() as { site_id: string } | undefined;
  if (!site) return c.json({ error: "No assigned site is available for this report" }, 400);

  const incidentId = id("inc_");
  const incidentCode = `INC-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const occurredNote = body.occurredAt ? `\nOccurrence: ${body.occurredAt}` : "";
  await db.prepare(
    `INSERT INTO incidents (
       id, incident_code, site_id, reporter_user_id, category, severity, description,
       status, is_emergency, delivery_status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'reported', 0, 'queued')`,
  ).run(incidentId, incidentCode, site.site_id, user.id, category, severity, `${description}${occurredNote}`);

  await auditExtended({
    actorUserId: user.id,
    action: "employee_incident_report",
    entityType: "incident",
    entityId: incidentId,
    newValue: { incidentCode, category, severity },
  });

  return c.json({ id: incidentId, incident_code: incidentCode, status: "reported", delivery_status: "queued" }, 201);
});
