import { AlertTriangle, ChevronDown, Clock, Moon, Plus, Search, Trash2, UserCheck, Users, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export type ShiftBuilderEmployee = {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  photo_url?: string | null;
  site_name?: string | null;
  supervisor_id?: string | null;
  supervisor_name?: string | null;
  management_mode?: string | null;
  existing_duty_timing?: string | null;
  existing_shifts?: Array<{ id?: string; shift_date: string; start_time: string; end_time: string; name?: string }>;
  is_supervisor?: boolean;
};

export type ShiftGroupDraft = {
  id: string;
  name: string;
  nameEdited?: boolean;
  startTime: string;
  endTime: string;
  effectiveStart: string;
  effectiveEnd: string;
  recurring: boolean;
  workingDays: number[];
  breakMinutes: number;
  instructions: string;
  employeeIds: string[];
  supervisorIds: string[];
  reportingSupervisorId?: string;
};

const WEEKDAYS = [
  { day: 1, short: "Mon" },
  { day: 2, short: "Tue" },
  { day: 3, short: "Wed" },
  { day: 4, short: "Thu" },
  { day: 5, short: "Fri" },
  { day: 6, short: "Sat" },
  { day: 0, short: "Sun" },
];

export function toMins(hhmm: string): number {
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function calcDurationMins(startTime: string, endTime: string): number {
  if (!startTime || !endTime) return 0;
  const s = toMins(startTime);
  const e = toMins(endTime);
  return e <= s ? e + 1440 - s : e - s;
}

export function formatMinutesLabel(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function addDays(dateIso: string, delta: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  if (!Number.isFinite(d.getTime())) return dateIso;
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function epochBounds(shiftDate: string, startTime: string, endTime: string) {
  const dayNum = Math.floor(Date.parse(`${shiftDate}T00:00:00Z`) / 86400000);
  const base = dayNum * 1440;
  const s = toMins(startTime);
  const e = toMins(endTime);
  return {
    start: base + s,
    end: e <= s ? base + 1440 + e : base + e,
  };
}

function shiftsConflictOnDates(
  aDate: string,
  aStart: string,
  aEnd: string,
  bDate: string,
  bStart: string,
  bEnd: string,
): boolean {
  const a = epochBounds(aDate, aStart, aEnd);
  const b = epochBounds(bDate, bStart, bEnd);
  return a.start < b.end && b.start < a.end;
}

function expandSampleDates(g: ShiftGroupDraft, limit = 14): string[] {
  if (!g.effectiveStart) return [];
  if (!g.recurring) return [g.effectiveStart];
  const end = g.effectiveEnd && g.effectiveEnd >= g.effectiveStart ? g.effectiveEnd : g.effectiveStart;
  const out: string[] = [];
  let cur = g.effectiveStart;
  let guard = 0;
  while (cur <= end && out.length < limit && guard < 60) {
    const wd = new Date(`${cur}T00:00:00Z`).getUTCDay();
    if (g.workingDays.includes(wd)) out.push(cur);
    cur = addDays(cur, 1);
    guard++;
  }
  return out;
}

export function createEmptyShiftGroup(defaultStart = "", defaultEnd = "", startTime = "08:00", endTime = "16:00"): ShiftGroupDraft {
  const isNight = toMins(endTime) <= toMins(startTime);
  return {
    id: crypto.randomUUID(),
    name: `${startTime}–${endTime}${isNight ? " (Night)" : ""}`,
    nameEdited: false,
    startTime,
    endTime,
    effectiveStart: defaultStart,
    effectiveEnd: defaultEnd || defaultStart,
    recurring: true,
    workingDays: [1, 2, 3, 4, 5, 6, 0],
    breakMinutes: 0,
    instructions: "",
    employeeIds: [],
    supervisorIds: [],
  };
}

function getConflictReasonForGroup(
  emp: ShiftBuilderEmployee,
  group: ShiftGroupDraft,
  allGroups: ShiftGroupDraft[],
): string | null {
  const dur = calcDurationMins(group.startTime, group.endTime);
  if (dur <= 0) return "Invalid shift timing";
  const sampleDates = expandSampleDates(group, 14);
  const minutes = new Map(sampleDates.map(date => [date, dur]));

  // 1. Check against other shift groups in this form
  for (const other of allGroups) {
    if (other.id === group.id) continue;
    const assigned = other.employeeIds.includes(emp.id) || other.supervisorIds.includes(emp.id);
    if (!assigned) continue;
    const otherDates = new Set(expandSampleDates(other, 30));
    for (const d of sampleDates) {
      const checkCandidates = [d, addDays(d, -1), addDays(d, 1)];
      for (const od of checkCandidates) {
        if (!otherDates.has(od)) continue;
        if (shiftsConflictOnDates(d, group.startTime, group.endTime, od, other.startTime, other.endTime)) {
          return `Conflicts with "${other.name || `${other.startTime}–${other.endTime}`}" (${od})`;
        }
      }
      if (otherDates.has(d)) {
        minutes.set(d, minutes.get(d)! + calcDurationMins(other.startTime, other.endTime));
      }
    }
  }

  // 2. Check against existing DB shifts
  if (emp.existing_shifts?.length) {
    for (const d of sampleDates) {
      for (const ex of emp.existing_shifts) {
        const exDate = String(ex.shift_date).slice(0, 10);
        if (exDate === d) minutes.set(d, minutes.get(d)! + calcDurationMins(ex.start_time, ex.end_time));
        if (Math.abs(Date.parse(`${d}T00:00:00Z`) - Date.parse(`${exDate}T00:00:00Z`)) > 86400000) continue;
        if (shiftsConflictOnDates(d, group.startTime, group.endTime, exDate, ex.start_time, ex.end_time)) {
          return `Overlaps existing shift ${exDate} (${ex.start_time}–${ex.end_time})`;
        }
      }
    }
  }

  for (const [date, total] of minutes) {
    if (total > 960) return `Exceeds 16h daily limit on ${date}`;
  }
  return null;
}

function SearchableEmployeeDropdown({
  label,
  employees,
  selectedIds,
  onChange,
  group,
  allGroups,
}: {
  label: string;
  employees: ShiftBuilderEmployee[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  group: ShiftGroupDraft;
  allGroups: ShiftGroupDraft[];
}) {
  const [open, setOpen] = useState(true);
  const [search, setSearch] = useState("");

  const annotated = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter(
        (e) =>
          !q ||
          e.full_name.toLowerCase().includes(q) ||
          e.employee_code.toLowerCase().includes(q) ||
          e.designation.toLowerCase().includes(q),
      )
      .map((e) => {
        const conflict = selectedIds.includes(e.id) ? null : getConflictReasonForGroup(e, group, allGroups);
        return { emp: e, conflict };
      });
  }, [employees, search, selectedIds, group, allGroups]);

  const eligibleIds = useMemo(
    () => annotated.filter((x) => !x.conflict).map((x) => x.emp.id),
    [annotated],
  );

  const toggle = (empId: string) => {
    onChange(selectedIds.includes(empId) ? selectedIds.filter((x) => x !== empId) : [...selectedIds, empId]);
  };

  return (
    <div className="space-y-2 rounded-lg border border-navy/10 bg-slate-50/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 text-sm font-semibold text-navy"
        >
          <span>
            {label} ({selectedIds.length} selected)
          </span>
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <div className="flex items-center gap-1.5">
          {eligibleIds.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onChange(Array.from(new Set([...selectedIds, ...eligibleIds])))}
            >
              Select All Eligible ({eligibleIds.length})
            </Button>
          )}
          {selectedIds.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-rose-600"
              onClick={() => onChange([])}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedIds.map((eid) => {
            const emp = employees.find((x) => x.id === eid);
            if (!emp) return null;
            return (
              <span
                key={eid}
                className="inline-flex items-center gap-1.5 rounded-full border border-royal/20 bg-white px-2.5 py-0.5 text-xs font-medium text-navy"
              >
                {emp.full_name}
                <span className="font-mono text-[10px] text-slategray">{emp.employee_code}</span>
                <button
                  type="button"
                  aria-label={`Remove ${emp.full_name}`}
                  onClick={() => toggle(eid)}
                  className="text-slategray hover:text-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {open && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slategray" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by employee name or ID..."
              className="h-9 bg-white pl-8 text-xs"
            />
          </div>
          <div className="max-h-56 overflow-y-auto rounded-lg border border-navy/10 bg-white divide-y divide-navy/5">
            {annotated.map(({ emp, conflict }) => {
              const checked = selectedIds.includes(emp.id);
              const existingSummary =
                emp.existing_duty_timing ||
                (emp.existing_shifts?.length
                  ? `${emp.existing_shifts[0].shift_date} ${emp.existing_shifts[0].start_time}–${emp.existing_shifts[0].end_time}`
                  : null);
              return (
                <label
                  key={emp.id}
                  className={`flex items-center gap-3 px-3 py-2 text-xs ${
                    conflict ? "cursor-not-allowed bg-rose-50/40 opacity-70" : "cursor-pointer hover:bg-navy/5"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={Boolean(conflict)}
                    onChange={() => toggle(emp.id)}
                    className="h-4 w-4 shrink-0"
                  />
                  {emp.photo_url ? (
                    <img src={emp.photo_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy/10 text-navy">
                      <Users className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-navy">{emp.full_name}</span>
                      <span className="font-mono text-[11px] text-slategray">{emp.employee_code}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slategray">
                        {emp.designation}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-slategray">
                      {emp.site_name ? `Site: ${emp.site_name}` : ""}
                      {emp.supervisor_name ? ` · Sup: ${emp.supervisor_name}` : ""}
                      {existingSummary ? ` · Existing: ${existingSummary}` : ""}
                    </p>
                    {conflict && <p className="mt-0.5 text-[11px] font-medium text-rose-600">{conflict}</p>}
                  </div>
                  <Badge variant={conflict ? "danger" : checked ? "success" : "default"}>
                    {conflict ? "Conflict" : checked ? "Selected" : "Available"}
                  </Badge>
                </label>
              );
            })}
            {annotated.length === 0 && (
              <p className="p-4 text-center text-xs text-slategray">No matching employees found.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function DynamicShiftBuilder({
  groups,
  onChange,
  guards,
  supervisors = [],
  allowSupervisorScheduling = true,
  assignSupervisor = false,
  reporting,
  minDate,
  maxDate,
  defaultStart,
  defaultEnd,
  showSummary = true,
}: {
  groups: ShiftGroupDraft[];
  onChange: (next: ShiftGroupDraft[]) => void;
  guards: ShiftBuilderEmployee[];
  supervisors?: ShiftBuilderEmployee[];
  allowSupervisorScheduling?: boolean;
  assignSupervisor?: boolean;
  reporting?: { name: string; source: string; useGuardAssignments: boolean };
  minDate?: string;
  maxDate?: string;
  defaultStart: string;
  defaultEnd: string;
  showSummary?: boolean;
}) {
  function updateGroup(groupId: string, patch: Partial<ShiftGroupDraft>) {
    onChange(
      groups.map((g) => {
        if (g.id !== groupId) return g;
        const next = { ...g, ...patch };
        if ((patch.startTime !== undefined || patch.endTime !== undefined) && !next.nameEdited) {
          const isNight = toMins(next.endTime) <= toMins(next.startTime);
          next.name = `${next.startTime}–${next.endTime}${isNight ? " (Night)" : ""}`;
        }
        if (patch.recurring === false) {
          next.effectiveEnd = next.effectiveStart;
        }
        return next;
      }),
    );
  }

  function addGroup() {
    onChange([...groups, createEmptyShiftGroup(defaultStart, defaultEnd, "08:00", "16:00")]);
  }

  function removeGroup(groupId: string) {
    if (groups.length <= 1) return;
    onChange(groups.filter((g) => g.id !== groupId));
  }

  const summary = useMemo(() => {
    const scheduledGuards = new Set(groups.flatMap((g) => g.employeeIds));
    const scheduledSups = new Set(groups.flatMap(g => g.reportingSupervisorId ? [g.reportingSupervisorId] : g.supervisorIds));
    const pendingGuards = guards.filter((g) => !scheduledGuards.has(g.id));
    const overnightCount = groups.filter((g) => toMins(g.endTime) <= toMins(g.startTime)).length;
    const warnings: string[] = [];
    groups.forEach((g, idx) => {
      const dur = calcDurationMins(g.startTime, g.endTime);
      if (dur <= 0) warnings.push(`Shift Group ${idx + 1} has zero duration.`);
      if (dur > 960) warnings.push(`Shift Group ${idx + 1} exceeds 16 hours.`);
      if (g.breakMinutes >= dur && dur > 0) warnings.push(`Shift Group ${idx + 1} break exceeds duration.`);
      if (g.employeeIds.length === 0 && g.supervisorIds.length === 0) {
        warnings.push(`Shift Group ${idx + 1} has no employees selected.`);
      }
    });
    return {
      scheduledGuardsCount: scheduledGuards.size,
      scheduledSupsCount: scheduledSups.size,
      pendingGuards,
      overnightCount,
      warnings,
    };
  }, [groups, guards]);

  return (
    <div className="space-y-4">
      {groups.map((g, index) => {
        const durationMins = calcDurationMins(g.startTime, g.endTime);
        const payableMins = Math.max(0, durationMins - (g.breakMinutes || 0));
        const overnight = toMins(g.endTime) <= toMins(g.startTime);
        const selectedSupervisor = supervisors.find(s => s.id === g.reportingSupervisorId);
        const managers = new Map<string, number>();
        if (reporting) {
          for (const id of g.employeeIds) {
            const guard = reporting.useGuardAssignments ? guards.find(e => e.id === id) : undefined;
            const name = guard?.management_mode === "admin_managed" ? "Admin-managed"
              : guard?.supervisor_name || reporting.name;
            managers.set(name, (managers.get(name) ?? 0) + 1);
          }
        }
        const weeklyOffDays = WEEKDAYS.filter((w) => !g.workingDays.includes(w.day)).map((w) => w.short);

        return (
          <Card key={g.id} data-shift-group={index + 1} className="space-y-4 border-navy/15 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy/10 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-navy px-2 py-0.5 text-xs font-bold text-white">
                  Shift Group {index + 1}
                </span>
                <span className="text-sm font-semibold text-navy">{g.name || "Untitled Shift"}</span>
                {overnight && (
                  <Badge variant="warning" className="gap-1">
                    <Moon className="h-3 w-3" /> Overnight
                  </Badge>
                )}
                <span className="text-xs text-slategray">
                  Duration: <b>{formatMinutesLabel(durationMins)}</b> · Payable:{" "}
                  <b>{formatMinutesLabel(payableMins)}</b>
                </span>
              </div>
              <div className="flex items-center gap-2">
                {(g.employeeIds.length > 0 || g.supervisorIds.length > 0) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-xs"
                    onClick={() => updateGroup(g.id, { employeeIds: [], supervisorIds: [], reportingSupervisorId: undefined })}
                  >
                    Clear Employees
                  </Button>
                )}
                {groups.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-rose-600 hover:bg-rose-50"
                    onClick={() => removeGroup(g.id)}
                  >
                    <Trash2 className="mr-1 h-4 w-4" /> Remove
                  </Button>
                )}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-4">
              <label className="text-xs font-medium text-navy md:col-span-2">
                Shift Name *
                <Input
                  hideFloatingLabel
                  className="mt-1 h-9"
                  value={g.name}
                  onChange={(e) => updateGroup(g.id, { name: e.target.value, nameEdited: true })}
                  placeholder="e.g. Morning Shift (06:00–14:00)"
                />
              </label>
              <label className="text-xs font-medium text-navy">
                Start Time *
                <Input
                  hideFloatingLabel
                  type="time"
                  className="mt-1 h-9"
                  value={g.startTime}
                  onChange={(e) => updateGroup(g.id, { startTime: e.target.value })}
                />
              </label>
              <label className="text-xs font-medium text-navy">
                End Time *
                <Input
                  hideFloatingLabel
                  type="time"
                  className="mt-1 h-9"
                  value={g.endTime}
                  onChange={(e) => updateGroup(g.id, { endTime: e.target.value })}
                />
              </label>
            </div>

            <div className="grid gap-3 md:grid-cols-4">
              <label className="text-xs font-medium text-navy">
                Schedule Type
                <div className="relative mt-1">
                  <select
                    className="h-9 w-full appearance-none truncate rounded-lg border border-navy/15 bg-white pl-3 pr-8 text-sm text-navy outline-none focus:border-[#86242A] focus:ring-2 focus:ring-[#86242A]/15"
                    value={g.recurring ? "recurring" : "single"}
                    onChange={(e) => updateGroup(g.id, { recurring: e.target.value === "recurring" })}
                  >
                    <option value="recurring">Recurring Shift</option>
                    <option value="single">Single-Day Shift</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
                </div>
              </label>
              <label className="text-xs font-medium text-navy">
                Start date *
                <Input
                  hideFloatingLabel
                  type="date"
                  className="mt-1 h-9"
                  value={g.effectiveStart}
                  min={minDate}
                  max={maxDate}
                  onChange={(e) =>
                    updateGroup(g.id, {
                      effectiveStart: e.target.value,
                      effectiveEnd: g.recurring ? (g.effectiveEnd < e.target.value ? e.target.value : g.effectiveEnd) : e.target.value,
                    })
                  }
                />
              </label>
              <label className="text-xs font-medium text-navy">
                {g.recurring ? "End date (inclusive) *" : "Shift Date"}
                <Input
                  hideFloatingLabel
                  type="date"
                  className="mt-1 h-9"
                  value={g.recurring ? g.effectiveEnd : g.effectiveStart}
                  disabled={!g.recurring}
                  min={g.effectiveStart || minDate}
                  max={maxDate}
                  onChange={(e) => updateGroup(g.id, { effectiveEnd: e.target.value })}
                />
              </label>
              <label className="text-xs font-medium text-navy">
                Unpaid Break (min)
                <Input
                  hideFloatingLabel
                  type="number"
                  min={0}
                  max={Math.max(0, durationMins - 1)}
                  className="mt-1 h-9"
                  value={g.breakMinutes}
                  onChange={(e) => updateGroup(g.id, { breakMinutes: Math.max(0, Number(e.target.value || 0)) })}
                />
              </label>
            </div>

            {g.recurring && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-semibold text-navy">Working Days:</span>
                  {WEEKDAYS.map((w) => {
                    const active = g.workingDays.includes(w.day);
                    return (
                      <button
                        key={w.day}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? g.workingDays.filter((d) => d !== w.day)
                            : [...g.workingDays, w.day];
                          updateGroup(g.id, { workingDays: next });
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          active ? "bg-royal text-white" : "border border-navy/15 bg-white text-slategray"
                        }`}
                      >
                        {w.short}
                      </button>
                    );
                  })}
                </div>
                <span className="text-xs text-slategray">
                  Weekly Off: <b>{weeklyOffDays.length > 0 ? weeklyOffDays.join(", ") : "None (7 days)"}</b>
                </span>
              </div>
            )}

            <label className="block text-xs font-medium text-navy">
              Duty Instructions (optional)
              <Input
                hideFloatingLabel
                className="mt-1 h-9"
                value={g.instructions}
                onChange={(e) => updateGroup(g.id, { instructions: e.target.value })}
                placeholder="Post rotation, gate protocol, equipment checklist..."
              />
            </label>

            {reporting && (
              <div aria-label="Guard reporting supervisor" role="group" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-950">
                <UserCheck className="h-5 w-5 text-teal-700" aria-hidden />
                <span>Reporting supervisor</span>
                <strong>{managers.size ? Array.from(managers, ([name, count]) =>
                  managers.size > 1 ? `${name} (${count})` : name).join(" · ") : reporting.name}</strong>
                <span className="rounded bg-white px-2 py-1 text-xs font-medium text-teal-800">
                  {managers.size && (managers.size > 1 || !managers.has(reporting.name)) ? "Guard assignments" : reporting.source}
                </span>
                <span className="ml-auto text-xs">Oversight only · No duty hours added</span>
              </div>
            )}
            <div className={`grid items-start gap-3 ${assignSupervisor || (allowSupervisorScheduling && supervisors.length > 0) ? "lg:grid-cols-2" : ""}`}>
              <SearchableEmployeeDropdown
                label={assignSupervisor ? "Assign Guards" : "Assign Guards to This Shift"}
                employees={guards}
                selectedIds={g.employeeIds}
                onChange={(ids) => updateGroup(g.id, { employeeIds: ids })}
                group={g}
                allGroups={groups}
              />
              {assignSupervisor && (
                <div className="space-y-3 rounded-lg border border-navy/10 bg-slate-50/60 p-3 text-navy">
                  <label className="block font-semibold" htmlFor={`supervisor-${g.id}`}>Assign Supervisor</label>
                  <select
                    id={`supervisor-${g.id}`}
                    className="block h-11 w-full rounded-lg border border-navy/20 bg-white px-3 text-sm font-normal"
                    value={g.reportingSupervisorId || ""}
                    onChange={e => updateGroup(g.id, { reportingSupervisorId: e.target.value })}
                  >
                    <option value="">Select supervisor</option>
                    {supervisors.map(s => (
                      <option key={s.id} value={s.id}>{s.full_name} ({s.employee_code})</option>
                    ))}
                  </select>
                  {selectedSupervisor && (
                    <div className="flex items-center gap-3 rounded-lg border border-navy/10 bg-white px-3 py-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy/5">
                        <UserCheck className="h-5 w-5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold">{selectedSupervisor.full_name}</p>
                        <p className="text-xs text-slategray">{selectedSupervisor.employee_code} · {selectedSupervisor.designation}</p>
                      </div>
                      <Badge variant="success">Selected</Badge>
                      <button
                        type="button"
                        aria-label={`Remove ${selectedSupervisor.full_name} from this shift`}
                        className="rounded-md p-1.5 text-slategray hover:bg-rose-50 hover:text-rose-700"
                        onClick={() => updateGroup(g.id, { reportingSupervisorId: undefined })}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
              {allowSupervisorScheduling && supervisors.length > 0 && (
                <div className="space-y-1">
                  <SearchableEmployeeDropdown
                    label="Personal supervisor duty (optional)"
                    employees={supervisors}
                    selectedIds={g.supervisorIds}
                    onChange={(ids) => updateGroup(g.id, { supervisorIds: ids })}
                    group={g}
                    allGroups={groups}
                  />
                  <p className="text-[11px] text-slategray">
                    Select only for a personal shift. Conflicts and the 16-hour daily limit apply to personal duty only.
                  </p>
                </div>
              )}
            </div>
          </Card>
        );
      })}

      <Button type="button" variant="outline" onClick={addGroup} className="w-full border-dashed py-5">
        <Plus className="mr-1.5 h-4 w-4" /> Add Another Shift Group
      </Button>

      {showSummary && (
        <Card className="space-y-3 border-navy/15 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-navy">
              <Clock className="h-4 w-4 text-royal" /> Shift Coverage Summary & Timeline
            </h3>
            <div className="flex flex-wrap gap-3 text-xs text-slategray">
              <span>Groups: <b className="text-navy">{groups.length}</b></span>
              <span>Overnight: <b className="text-navy">{summary.overnightCount}</b></span>
              <span>Guards Scheduled: <b className="text-emerald-700">{summary.scheduledGuardsCount}/{guards.length}</b></span>
              {assignSupervisor && <span>Supervisors assigned: <b className="text-emerald-700">{summary.scheduledSupsCount}</b></span>}
              {supervisors.length > 0 && allowSupervisorScheduling && (
                <span>Supervisors on personal duty: <b className="text-emerald-700">{summary.scheduledSupsCount}</b></span>
              )}
            </div>
          </div>

          {/* Compact 24h Coverage Timeline */}
          <div className="space-y-1.5">
            {groups.map((g, idx) => {
              const startPct = (toMins(g.startTime) / 1440) * 100;
              const dur = calcDurationMins(g.startTime, g.endTime);
              const overnight = toMins(g.endTime) <= toMins(g.startTime);
              const firstSpan = overnight ? 100 - startPct : (dur / 1440) * 100;
              const wrapSpan = overnight ? ((toMins(g.endTime)) / 1440) * 100 : 0;
              const count = g.employeeIds.length + g.supervisorIds.length;
              return (
                <div key={g.id} className="flex items-center gap-2 text-xs">
                  <span className="w-28 truncate font-medium text-navy">
                    {g.name || `Group ${idx + 1}`}
                  </span>
                  <div className="relative h-5 flex-1 overflow-hidden rounded bg-white border border-navy/10">
                    <div
                      className="absolute top-0 bottom-0 bg-royal/80"
                      style={{ left: `${startPct}%`, width: `${Math.max(2, firstSpan)}%` }}
                    />
                    {wrapSpan > 0 && (
                      <div
                        className="absolute top-0 bottom-0 bg-amber-500/80"
                        style={{ left: "0%", width: `${Math.max(2, wrapSpan)}%` }}
                      />
                    )}
                  </div>
                  <span className="w-24 text-right font-mono text-[11px] text-slategray">
                    {g.startTime}–{g.endTime} ({count})
                  </span>
                </div>
              );
            })}
            <div className="flex justify-between pl-30 pr-26 text-[10px] font-mono text-slategray">
              <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
            </div>
          </div>

          {summary.pendingGuards.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">
                  Pending Shift Assignment:{" "}
                  {summary.pendingGuards.length} guard(s)
                  are not assigned to a shift group yet.
                </p>
                <p className="mt-0.5 text-amber-800">
                  {summary.pendingGuards
                    .map((e) => `${e.full_name} (${e.employee_code})`)
                    .join(", ")}
                </p>
              </div>
            </div>
          )}

          {summary.warnings.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
              {summary.warnings.map((w, i) => (
                <p key={i}>• {w}</p>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
