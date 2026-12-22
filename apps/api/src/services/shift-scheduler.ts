import { db, id, nowIso } from "../db/index.js";
import type { DataScope } from "./data-isolation.js";
import type { NotifyInput } from "./notifications.js";

export type ShiftGroupInput = {
  name?: string;
  startTime?: string;
  endTime?: string;
  effectiveStart?: string;
  effectiveEnd?: string;
  recurring?: boolean;
  workingDays?: number[];
  breakMinutes?: number;
  instructions?: string;
  employeeIds?: string[];
  supervisorIds?: string[];
};

export type ShiftScheduleScope = {
  organizationId: string;
  contractId: string;
  clientId: string;
  siteId: string;
  siteName: string;
  dataScope?: DataScope;
  contractStart: string;
  contractEnd: string;
  actorUserId: string;
  actorRole: string;
  allowSupervisorScheduling: boolean;
  restrictToSupervisorEmployeeId?: string | null;
  disallowSelfEmployeeId?: string | null;
  // Only the admin route supplies validated reporting assignments. These never enter the duty list.
  groupManagers?: (string | undefined)[];
  overrideSupervisorId?: string | null;
  overrideManagementMode?: "supervisor" | "admin_managed" | "unassigned";
};

export type ShiftScheduleResult =
  | { status: 400 | 403 | 404 | 409; body: { error: string } }
  | {
      status: 201;
      body: {
        shiftIds: string[];
        shiftGroupIds: string[];
        scheduledEmployeeIds: string[];
        totalOccurrences: number;
      };
      notifications: NotifyInput[];
    };

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function computeShiftDurationMinutes(startTime: string, endTime: string): number {
  const s = toMinutes(startTime);
  const e = toMinutes(endTime);
  return e <= s ? e + 1440 - s : e - s;
}

export function isOvernightShift(startTime: string, endTime: string): boolean {
  return toMinutes(endTime) <= toMinutes(startTime);
}

export function addDaysIso(dateIso: string, days: number): string {
  const dt = new Date(`${dateIso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function dateEpochDays(dateIso: string): number {
  return Math.floor(Date.parse(`${dateIso}T00:00:00Z`) / 86400000);
}

export function shiftEpochBounds(shiftDate: string, startTime: string, endTime: string): { start: number; end: number } {
  const base = dateEpochDays(shiftDate) * 1440;
  const s = toMinutes(startTime);
  const e = toMinutes(endTime);
  const start = base + s;
  const end = e <= s ? base + 1440 + e : base + e;
  return { start, end };
}

export function absoluteIntervalsOverlap(
  aDate: string,
  aStart: string,
  aEnd: string,
  bDate: string,
  bStart: string,
  bEnd: string,
): boolean {
  const a = shiftEpochBounds(aDate, aStart, aEnd);
  const b = shiftEpochBounds(bDate, bStart, bEnd);
  return a.start < b.end && b.start < a.end;
}

export function intervalsOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  const start1 = toMinutes(s1);
  let end1 = toMinutes(e1);
  if (end1 <= start1) end1 += 1440;
  const start2 = toMinutes(s2);
  let end2 = toMinutes(e2);
  if (end2 <= start2) end2 += 1440;
  return start1 < end2 && start2 < end1;
}

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function validateAndCreateShiftGroups(
  scope: ShiftScheduleScope,
  groups: ShiftGroupInput[],
): Promise<ShiftScheduleResult> {
  if (!groups.length) {
    return { status: 400, body: { error: "At least one shift group is required" } };
  }

  const allTargetEmployeeIds = Array.from(
    new Set(
      groups.flatMap((g) => [...(g.employeeIds || []), ...(g.supervisorIds || [])].map(String).filter(Boolean)),
    ),
  );

  if (!allTargetEmployeeIds.length) {
    return { status: 400, body: { error: "Select at least one employee in a shift group" } };
  }

  // Validate group structures first
  let minStartDate = "9999-12-31";
  let maxEndDate = "0000-01-01";
  const normalizedGroups: Array<{
    shiftGroupId: string;
    name: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    effectiveStart: string;
    effectiveEnd: string;
    recurring: boolean;
    workingDays: number[];
    breakMinutes: number;
    instructions: string | null;
    reportingSupervisorId?: string;
    guardIds: string[];
    supervisorIds: string[];
  }> = [];

  for (const [idx, g] of groups.entries()) {
    const startTime = String(g.startTime || "").trim();
    const endTime = String(g.endTime || "").trim();
    if (!HHMM_RE.test(startTime) || !HHMM_RE.test(endTime)) {
      return { status: 400, body: { error: `Shift group ${idx + 1} has invalid start or end time` } };
    }

    const durationMinutes = computeShiftDurationMinutes(startTime, endTime);
    if (durationMinutes <= 0) {
      return { status: 400, body: { error: `Shift group ${idx + 1} cannot have zero duration` } };
    }
    if (durationMinutes > 960) {
      return {
        status: 400,
        body: { error: `Shift group ${idx + 1} exceeds maximum single shift duration of 16 hours` },
      };
    }

    const effectiveStart = String(g.effectiveStart || scope.contractStart).slice(0, 10);
    const recurring = g.recurring !== false;
    const effectiveEnd = recurring ? String(g.effectiveEnd || scope.contractEnd).slice(0, 10) : effectiveStart;

    if (!DATE_RE.test(effectiveStart) || !DATE_RE.test(effectiveEnd) || effectiveStart > effectiveEnd) {
      return { status: 400, body: { error: `Shift group ${idx + 1} has invalid effective date range` } };
    }
    if (effectiveStart < scope.contractStart || effectiveEnd > scope.contractEnd) {
      return {
        status: 400,
        body: { error: `Shift group ${idx + 1} effective dates fall outside contract period (${scope.contractStart} to ${scope.contractEnd})` },
      };
    }

    const breakMinutes = Number(g.breakMinutes ?? 0);
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes >= durationMinutes) {
      return { status: 400, body: { error: `Shift group ${idx + 1} has an invalid unpaid break duration` } };
    }

    const workingDays = Array.from(
      new Set((g.workingDays && g.workingDays.length ? g.workingDays : [1, 2, 3, 4, 5, 6, 0]).map(Number)),
    ).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);

    if (recurring && workingDays.length === 0) {
      return { status: 400, body: { error: `Shift group ${idx + 1} must include at least one working day` } };
    }

    const guardIds = Array.from(new Set((g.employeeIds || []).map(String).filter(Boolean)));
    const supervisorIds = Array.from(new Set((g.supervisorIds || []).map(String).filter(Boolean)));
    if (!guardIds.length && !supervisorIds.length) {
      return { status: 400, body: { error: `Shift group ${idx + 1} has no assigned employees` } };
    }

    if (supervisorIds.length > 0 && !scope.allowSupervisorScheduling) {
      return {
        status: 403,
        body: { error: "Only Admin or Super Admin users may schedule supervisor duty shifts" },
      };
    }

    if (effectiveStart < minStartDate) minStartDate = effectiveStart;
    if (effectiveEnd > maxEndDate) maxEndDate = effectiveEnd;

    const autoName = `${startTime}–${endTime}${isOvernightShift(startTime, endTime) ? " (Night)" : ""}`;
    normalizedGroups.push({
      shiftGroupId: id("shg_"),
      name: String(g.name || autoName).trim().slice(0, 100) || autoName,
      startTime,
      endTime,
      durationMinutes,
      effectiveStart,
      effectiveEnd,
      recurring,
      workingDays,
      breakMinutes,
      instructions: String(g.instructions || "").trim() || null,
      reportingSupervisorId: scope.groupManagers?.[idx],
      guardIds,
      supervisorIds,
    });
  }

  // Verify every targeted employee's eligibility, assignment scope, and supervisor ownership
  const empInfoMap = new Map<
    string,
    {
      id: string;
      full_name: string;
      designation: string;
      status: string;
      user_id: string | null;
      deployment_id: string;
      supervisor_id: string | null;
      management_mode: string | null;
      data_scope: DataScope;
      dep_start: string;
      dep_end: string;
    }
  >();

  for (const employeeId of allTargetEmployeeIds) {
    if (scope.disallowSelfEmployeeId && employeeId === scope.disallowSelfEmployeeId) {
      return {
        status: 403,
        body: { error: "Supervisors cannot assign or modify their own duty shifts" },
      };
    }

    const emp = (await db
      .prepare(
        `SELECT e.id, e.full_name, e.designation, e.status, e.user_id, e.data_scope,
                d.id AS deployment_id, d.supervisor_id, d.management_mode, d.start_date AS dep_start,
                COALESCE(d.end_date, ?) AS dep_end
         FROM employees e
         JOIN deployments d ON d.employee_id = e.id
         WHERE e.id = ?
           AND e.organization_id = ?
           AND d.contract_id = ?
           AND d.site_id = ?
           AND d.status = 'active'
         ORDER BY d.updated_at DESC, d.created_at DESC
         LIMIT 1`,
      )
      .get(scope.contractEnd, employeeId, scope.organizationId, scope.contractId, scope.siteId)) as any;

    if (!emp) {
      return {
        status: 400,
        body: { error: "Selected employee is not actively assigned to this client contract and site" },
      };
    }
    if (emp.status !== "active") {
      return { status: 400, body: { error: `${emp.full_name} is not active` } };
    }
    const empScope: DataScope = emp.data_scope === "test" ? "test" : "production";
    if (scope.dataScope && empScope !== scope.dataScope) {
      return {
        status: 403,
        body: { error: `${emp.full_name} belongs to ${empScope} scope and cannot be scheduled under ${scope.dataScope}` },
      };
    }
    if (scope.restrictToSupervisorEmployeeId && emp.supervisor_id !== scope.restrictToSupervisorEmployeeId) {
      return {
        status: 403,
        body: { error: `${emp.full_name} is not assigned under your supervision` },
      };
    }

    empInfoMap.set(employeeId, {
      id: emp.id,
      full_name: emp.full_name,
      designation: emp.designation,
      status: emp.status,
      user_id: emp.user_id ?? null,
      deployment_id: emp.deployment_id,
      supervisor_id: emp.supervisor_id ?? null,
      management_mode: emp.management_mode ?? null,
      data_scope: empScope,
      dep_start: String(emp.dep_start).slice(0, 10),
      dep_end: String(emp.dep_end).slice(0, 10),
    });
  }

  for (const g of normalizedGroups) {
    for (const guardId of g.guardIds) {
      if (empInfoMap.get(guardId)?.designation?.toUpperCase().includes("SUPERVISOR")) {
        return { status: 403, body: { error: "Schedule personal supervisor duty separately from guard duty" } };
      }
    }
    for (const supId of g.supervisorIds) {
      const info = empInfoMap.get(supId);
      if (!info || !String(info.designation || "").toUpperCase().includes("SUPERVISOR")) {
        return {
          status: 403,
          body: { error: "Supervisor duty selection must contain only supervisor employees" },
        };
      }
    }
  }

  // Load existing shifts & approved leaves across [minStartDate - 1, maxEndDate + 1] for overnight safety
  const windowStart = addDaysIso(minStartDate, -1);
  const windowEnd = addDaysIso(maxEndDate, 1);

  const existingShiftsByEmp = new Map<
    string,
    Array<{ id: string; shift_date: string; start_time: string; end_time: string }>
  >();
  const approvedLeavesByEmp = new Map<string, Array<{ start_date: string; end_date: string }>>();

  for (const employeeId of allTargetEmployeeIds) {
    const rows = (await db
      .prepare(
        `SELECT id, shift_date, start_time, end_time
         FROM shifts
         WHERE employee_id = ?
           AND status != 'cancelled'
           AND shift_date >= ?
           AND shift_date <= ?`,
      )
      .all(employeeId, windowStart, windowEnd)) as Array<{
      id: string;
      shift_date: string;
      start_time: string;
      end_time: string;
    }>;
    existingShiftsByEmp.set(employeeId, rows);

    const leaves = (await db
      .prepare(
        `SELECT start_date, end_date
         FROM leave_requests
         WHERE employee_id = ?
           AND status = 'approved'
           AND start_date <= ?
           AND end_date >= ?`,
      )
      .all(employeeId, maxEndDate, minStartDate)) as Array<{ start_date: string; end_date: string }>;
    approvedLeavesByEmp.set(employeeId, leaves);
  }

  const shiftRows: unknown[][] = [];
  const shiftIds: string[] = [];
  const scheduledEmployeeIds = new Set<string>();
  const notifications: NotifyInput[] = [];
  const summaryByEmployee = new Map<string, { name: string; count: number; firstDate: string; lastDate: string; shiftNames: Set<string>; userId: string | null }>();

  for (const g of normalizedGroups) {
    const groupEmployeeIds = Array.from(new Set([...g.guardIds, ...g.supervisorIds]));

    // Build occurrence dates for this group
    const dates: string[] = [];
    if (!g.recurring) {
      dates.push(g.effectiveStart);
    } else {
      let cursor = g.effectiveStart;
      while (cursor <= g.effectiveEnd) {
        const wd = new Date(`${cursor}T00:00:00Z`).getUTCDay();
        if (g.workingDays.includes(wd)) {
          dates.push(cursor);
        }
        cursor = addDaysIso(cursor, 1);
      }
    }

    if (dates.length === 0) {
      return {
        status: 400,
        body: { error: `Shift group "${g.name}" matches zero working days within its date range` },
      };
    }

    for (const employeeId of groupEmployeeIds) {
      const info = empInfoMap.get(employeeId)!;
      if (g.effectiveStart < info.dep_start || g.effectiveEnd > info.dep_end) {
        return {
          status: 400,
          body: {
            error: `Shift dates for ${info.full_name} (${g.effectiveStart} to ${g.effectiveEnd}) must stay within assignment dates (${info.dep_start} to ${info.dep_end})`,
          },
        };
      }

      const empShifts = existingShiftsByEmp.get(employeeId) || [];
      const empLeaves = approvedLeavesByEmp.get(employeeId) || [];

      for (const shiftDate of dates) {
        // Leave conflict check
        if (empLeaves.some((l) => String(l.start_date).slice(0, 10) <= shiftDate && String(l.end_date).slice(0, 10) >= shiftDate)) {
          return {
            status: 409,
            body: { error: `${info.full_name} is on approved leave on ${shiftDate}` },
          };
        }

        // Cross-day / overnight overlap check against existing + newly queued shifts for this employee
        for (const existing of empShifts) {
          if (
            absoluteIntervalsOverlap(
              shiftDate,
              g.startTime,
              g.endTime,
              String(existing.shift_date).slice(0, 10),
              existing.start_time,
              existing.end_time,
            )
          ) {
            return {
              status: 409,
              body: {
                error: `Overlapping shift conflict for ${info.full_name} on ${shiftDate} (${g.startTime}–${g.endTime} conflicts with ${existing.shift_date} ${existing.start_time}–${existing.end_time})`,
              },
            };
          }
        }

        // Daily working hour cap (max 16 hours = 960 minutes per shift date)
        const sameDayMinutes = empShifts
          .filter((s) => String(s.shift_date).slice(0, 10) === shiftDate)
          .reduce((acc, s) => acc + computeShiftDurationMinutes(s.start_time, s.end_time), 0);
        if (sameDayMinutes + g.durationMinutes > 960) {
          return {
            status: 409,
            body: {
              error: `Working-hour restriction exceeded for ${info.full_name} on ${shiftDate} (exceeds 16 hours/day)`,
            },
          };
        }

        const shiftId = id("sh_");
        shiftIds.push(shiftId);
        empShifts.push({
          id: shiftId,
          shift_date: shiftDate,
          start_time: g.startTime,
          end_time: g.endTime,
        });
        existingShiftsByEmp.set(employeeId, empShifts);
        scheduledEmployeeIds.add(employeeId);

        const isGuard = !g.supervisorIds.includes(employeeId);
        const shiftSupervisorId = isGuard
          ? g.reportingSupervisorId ?? (scope.overrideSupervisorId !== undefined ? scope.overrideSupervisorId : info.supervisor_id)
          : null;
        const shiftManagementMode = !isGuard
          ? "admin_managed"
          : scope.overrideManagementMode ??
            (shiftSupervisorId ? "supervisor" : info.management_mode || "unassigned");

        shiftRows.push([
          shiftId,
          info.deployment_id,
          scope.siteId,
          employeeId,
          shiftSupervisorId,
          shiftManagementMode,
          g.shiftGroupId,
          shiftDate,
          g.startTime,
          g.endTime,
          "scheduled",
          0,
          g.name,
          g.effectiveStart,
          g.effectiveEnd,
          g.recurring ? 1 : 0,
          JSON.stringify(g.workingDays),
          g.breakMinutes,
          g.instructions,
          info.data_scope,
          nowIso(),
        ]);

        const prev = summaryByEmployee.get(employeeId);
        if (!prev) {
          summaryByEmployee.set(employeeId, {
            name: info.full_name,
            count: 1,
            firstDate: shiftDate,
            lastDate: shiftDate,
            shiftNames: new Set([`${g.name} (${g.startTime}–${g.endTime})`]),
            userId: info.user_id,
          });
        } else {
          prev.count += 1;
          if (shiftDate < prev.firstDate) prev.firstDate = shiftDate;
          if (shiftDate > prev.lastDate) prev.lastDate = shiftDate;
          prev.shiftNames.add(`${g.name} (${g.startTime}–${g.endTime})`);
        }
      }
    }
  }

  // Batch insert all validated shifts
  for (let i = 0; i < shiftRows.length; i += 500) {
    const batch = shiftRows.slice(i, i + 500);
    const placeholders = batch
      .map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .join(", ");
    await db
      .prepare(
        `INSERT INTO shifts (
           id, deployment_id, site_id, employee_id, supervisor_id, management_mode, shift_group_id,
           shift_date, start_time, end_time, status, uncovered,
           name, effective_start_date, effective_end_date, recurring, working_days, break_minutes, instructions, data_scope, updated_at
         ) VALUES ${placeholders}`,
      )
      .run(...batch.flat());
  }

  // Clear pending_shift_assignment on scheduled deployments
  for (const employeeId of scheduledEmployeeIds) {
    await db
      .prepare(
        `UPDATE deployments
         SET pending_shift_assignment = 0, shift_delegated_to_supervisor = 0, updated_at = ?
         WHERE contract_id = ? AND site_id = ? AND employee_id = ? AND status = 'active'`,
      )
      .run(nowIso(), scope.contractId, scope.siteId, employeeId);
  }

  // Prepare deduplicated notifications (1 concise notification per scheduled employee per batch)
  const batchToken = normalizedGroups.map((g) => g.shiftGroupId).join(":");
  for (const [employeeId, sum] of summaryByEmployee.entries()) {
    if (!sum.userId) continue;
    const label = Array.from(sum.shiftNames).join(", ");
    const dateSpan = sum.firstDate === sum.lastDate ? sum.firstDate : `${sum.firstDate} to ${sum.lastDate}`;
    notifications.push({
      userId: sum.userId,
      title: "New duty shift scheduled",
      body: `${scope.siteName}: ${label} (${dateSpan}, ${sum.count} shift${sum.count > 1 ? "s" : ""})`,
      category: "shift",
      meta: {
        siteId: scope.siteId,
        contractId: scope.contractId,
        employeeId,
        path: "/app/employee/duty",
      },
      dedupeKey: `shift_batch:${scope.siteId}:${employeeId}:${batchToken}`.slice(0, 180),
    });
  }

  return {
    status: 201,
    body: {
      shiftIds,
      shiftGroupIds: normalizedGroups.map((g) => g.shiftGroupId),
      scheduledEmployeeIds: Array.from(scheduledEmployeeIds),
      totalOccurrences: shiftRows.length,
    },
    notifications,
  };
}
