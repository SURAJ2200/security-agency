import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { todayInTimezone } from "../lib/timezone-and-pagination.js";
import { auditExtended } from "./audit.js";
import { enqueueTimesheetRecalculation } from "./attendance-timesheet-engine.js";
import { resolveDataScope } from "./data-isolation.js";
import { absoluteIntervalsOverlap, addDaysIso, computeShiftDurationMinutes } from "./shift-scheduler.js";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s =>
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const groupEditSchema = z.object({
  effectiveStart: date, effectiveEnd: date, startTime: time, endTime: time,
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
}).strict();

export class GroupEditError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 = 409) { super(message); }
}

type Occurrence = {
  id: string; employee_id: string; deployment_id: string; site_id: string; shift_date: string;
  supervisor_id: string | null; management_mode: string; name: string; instructions: string | null;
  start_time: string; end_time: string; status: string; break_minutes: number; data_scope: string;
  dep_start: string; dep_end: string; dep_status: string; branch_id: string | null;
  full_name: string; employee_status: string; recorded: boolean; locked: boolean;
};

export async function editRecurringGroup(groupId: string, organizationId: string, actorUserId: string,
  input: z.infer<typeof groupEditSchema>) {
  const { effectiveStart: start, effectiveEnd: end, startTime, endTime } = input;
  const today = todayInTimezone();
  const days = [...new Set(input.workingDays)].sort();
  const duration = computeShiftDurationMinutes(startTime, endTime);
  if (start > end || end < today || duration <= 0 || duration > 960)
    throw new GroupEditError("Choose a valid date range and a shift of up to 16 hours", 400);

  return db.transaction(async () => {
    // Serialize creation and edits on this contract before reading the current occurrences.
    const contract = await db.prepare(`
      SELECT c.id, c.start_date, c.end_date, c.status, sh.site_id FROM shifts sh
      JOIN deployments d ON d.id = sh.deployment_id JOIN contracts c ON c.id = d.contract_id
      JOIN clients cl ON cl.id = c.client_id
      WHERE sh.shift_group_id = ? AND sh.recurring = 1 AND cl.organization_id = ?
      LIMIT 1 FOR UPDATE OF c`).get(groupId, organizationId);
    if (!contract) throw new GroupEditError("Recurring shift group not found", 404);
    if (!["active", "approved"].includes(contract.status) || start < contract.start_date || end > contract.end_date)
      throw new GroupEditError("The date range must be within the active contract", 400);

    const dates = new Set<string>();
    for (let d = start < today ? today : start; d <= end; d = addDaysIso(d, 1)) {
      if (days.includes(new Date(d).getUTCDay())) dates.add(d);
    }
    if (!dates.size) throw new GroupEditError("No upcoming shifts on the selected working days", 400);

    const rows = await db.prepare(`
      SELECT sh.*, d.start_date AS dep_start, d.end_date AS dep_end, d.status AS dep_status,
        e.full_name, e.status AS employee_status, e.branch_id,
        EXISTS (SELECT 1 FROM attendance a WHERE a.shift_id = sh.id) AS recorded,
        EXISTS (SELECT 1 FROM daily_timesheets t WHERE t.shift_id = sh.id AND t.is_finalized = 1) AS locked
      FROM shifts sh JOIN deployments d ON d.id = sh.deployment_id
      LEFT JOIN employees e ON e.id = sh.employee_id
      WHERE sh.shift_group_id = ? AND sh.recurring = 1 AND sh.site_id = ? AND d.contract_id = ?
        AND sh.shift_date >= ? ORDER BY sh.shift_date, sh.id FOR UPDATE OF sh
    `).all(groupId, contract.site_id, contract.id, today) as Occurrence[];
    const active = rows.filter(r => r.status !== "cancelled");
    if (!active.some(r => r.status === "scheduled" && !r.recorded && !r.locked))
      throw new GroupEditError("No editable shifts remain in this group");
    if (active.some(r => !r.employee_id)) throw new GroupEditError("Resolve uncovered duties before changing this group");

    // Retain date-specific replacements and supervisor overrides. For new dates use the nearest roster.
    const byDate = new Map<string, Occurrence[]>();
    const byKey = new Map<string, Occurrence>();
    for (const row of active) {
      const key = row.employee_id + ":" + row.shift_date;
      if (byKey.has(key)) throw new GroupEditError("Duplicate employee on " + row.shift_date);
      byKey.set(key, row);
      const list = byDate.get(row.shift_date) ?? [];
      list.push(row);
      byDate.set(row.shift_date, list);
    }
    const editable = (r: Occurrence) => r.status === "scheduled" && !r.recorded && !r.locked;
    const changes: { template: Occurrence; date: string; existing?: Occurrence; cancel?: boolean }[] = [];
    for (const row of active) {
      if (editable(row) && !dates.has(row.shift_date)) changes.push({ template: row, existing: row, date: row.shift_date, cancel: true });
    }
    const oldDates = [...byDate.keys()];
    let index = 0;
    for (const day of dates) {
      while (index + 1 < oldDates.length && oldDates[index + 1] <= day) index++;
      for (const template of byDate.get(oldDates[index])!) {
        const existing = byKey.get(template.employee_id + ":" + day);
        if (existing && !editable(existing)) continue;
        if (template.dep_status !== "active" || template.employee_status !== "active" ||
            day < template.dep_start || (template.dep_end && day > template.dep_end))
          throw new GroupEditError(`${template.full_name} has no active deployment on ${day}`);
        if (template.break_minutes >= duration) throw new GroupEditError("Shift duration must exceed the unpaid break", 400);
        changes.push({ template, existing, date: day });
      }
    }
    if (!changes.some(c => !c.cancel)) throw new GroupEditError("No editable dates in the requested schedule");

    const employeeIds = [...new Set(changes.map(c => c.template.employee_id))].sort();
    const replacing = new Set(changes.map(c => c.existing?.id).filter(Boolean));
    for (const employeeId of employeeIds) {
      const work = changes.filter(c => c.template.employee_id === employeeId);
      const person = work[0].template;
      await db.prepare("SELECT id FROM employees WHERE id = ? FOR UPDATE").get(employeeId);
      for (const month of new Set(work.map(c => c.date.slice(0, 7)))) {
        const locked = await db.prepare(`
          SELECT 1 FROM (
            SELECT organization_id, branch_id, data_scope, period_month FROM attendance_periods WHERE status = 'finalized'
            UNION ALL SELECT organization_id, branch_id, data_scope, period_month FROM payroll_runs WHERE status != 'rejected'
          ) periods WHERE organization_id = ? AND data_scope = ? AND period_month = ?
             AND (branch_id IS NULL OR branch_id = ?) LIMIT 1
        `).get(organizationId, person.data_scope, month, person.branch_id);
        if (locked) throw new GroupEditError("Attendance or payroll is locked for " + month);
      }
      const other = (await db.prepare(`
        SELECT id, shift_date, start_time, end_time FROM shifts WHERE employee_id = ?
        AND status != 'cancelled' AND shift_date BETWEEN ? AND ?
      `).all(employeeId, addDaysIso(start, -1), addDaysIso(end, 1))).filter(s => !replacing.has(s.id));
      const leaves = await db.prepare(`SELECT start_date, end_date FROM leave_requests WHERE employee_id = ?
        AND status = 'approved' AND start_date <= ? AND end_date >= ?`).all(employeeId, end, start);
      for (const change of work) {
        if (change.cancel) continue;
        const day = change.date;
        if (leaves.some(l => l.start_date <= day && l.end_date >= day))
          throw new GroupEditError(`${person.full_name} is on approved leave on ${day}`);
        let minutes = duration;
        for (const shift of other) {
          if (shift.shift_date === day) minutes += computeShiftDurationMinutes(shift.start_time, shift.end_time);
          if (absoluteIntervalsOverlap(day, startTime, endTime, shift.shift_date, shift.start_time, shift.end_time))
            throw new GroupEditError(`Shift conflict for ${person.full_name} on ${day}`);
        }
        if (minutes > 960) throw new GroupEditError(`${person.full_name} exceeds 16 hours on ${day}`);
      }
    }

    const cancelled = new Map(rows.filter(r => r.status === "cancelled" && !r.recorded && !r.locked)
      .map(r => [r.employee_id + ":" + r.shift_date, r]));
    const now = nowIso();
    const counts = { added: 0, updated: 0, cancelled: 0, protected: active.filter(r => !editable(r)).length };
    for (const { template: t, date: day, existing, cancel } of changes) {
      const row = existing ?? cancelled.get(t.employee_id + ":" + day);
      const shiftId = row?.id ?? id("sh_");
      const autoName = /^\d\d:\d\d[–-]\d\d:\d\d( \(Night\))?$/;
      const name = autoName.test(t.name) ? startTime + "–" + endTime + (endTime <= startTime ? " (Night)" : "") : t.name;
      if (cancel) {
        await db.prepare("UPDATE shifts SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, shiftId);
        counts.cancelled++;
      } else if (row) {
        await db.prepare(`UPDATE shifts SET start_time = ?, end_time = ?, effective_start_date = ?,
          effective_end_date = ?, working_days = ?, name = ?, status = 'scheduled', updated_at = ?
          WHERE id = ?`).run(startTime, endTime, start, end, JSON.stringify(days), name, now, shiftId);
        if (existing) counts.updated++;
        else counts.added++;
      } else {
        await db.prepare(`INSERT INTO shifts (
          id, deployment_id, site_id, employee_id, supervisor_id, management_mode, shift_group_id,
          shift_date, start_time, end_time, status, uncovered, name, effective_start_date, effective_end_date,
          recurring, working_days, break_minutes, instructions, data_scope, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', 0, ?, ?, ?, 1, ?, ?, ?, ?, ?)`)
          .run(shiftId, t.deployment_id, t.site_id, t.employee_id, t.supervisor_id, t.management_mode,
            groupId, day, startTime, endTime, name, start, end, JSON.stringify(days), t.break_minutes,
            t.instructions, t.data_scope, now);
        counts.added++;
      }
      await enqueueTimesheetRecalculation({
        organizationId, branchId: t.branch_id, employeeId: t.employee_id, dataScope: resolveDataScope(t.data_scope),
        shiftId, dutyDate: day, sourceEvent: "shift_group_updated", sourceEntityId: groupId,
      });
    }
    await auditExtended({ organizationId, actorUserId, action: "shift_group_updated",
      entityType: "shift_group", entityId: groupId, newValue: { ...input, ...counts } });
    return { ...counts, firstDate: changes.find(c => !c.cancel)!.date };
  })();
}
