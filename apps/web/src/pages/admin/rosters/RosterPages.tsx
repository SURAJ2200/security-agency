import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Calendar, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Moon, Pencil, Plus, RefreshCw, UserCheck, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type SelectHTMLAttributes } from "react";
import { useSearchParams } from "react-router-dom";
import {
  calcDurationMins,
  createEmptyShiftGroup,
  DynamicShiftBuilder,
  formatMinutesLabel,
  type ShiftBuilderEmployee,
  type ShiftGroupDraft,
} from "@/components/admin/DynamicShiftBuilder";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useSubmissionLock } from "@/lib/submission-lock";
import { cn, formatDateIST, formatTimeIST, todayIST } from "@/lib/utils";

export function ShiftTemplatesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["roster-templates"],
    queryFn: () => api<{ templates: any[] }>("/rosters/templates"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/rosters/templates", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Shift template created");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["roster-templates"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "code", header: "Code", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.code}</span> },
    { accessorKey: "name", header: "Template Name" },
    { accessorKey: "start_time", header: "Start" },
    { accessorKey: "end_time", header: "End" },
    { accessorKey: "is_overnight", header: "Overnight", cell: ({ row }) => (row.original.is_overnight ? "Yes" : "No") },
    { accessorKey: "grace_minutes", header: "Grace (min)" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shift Templates"
        description="Configure day, night and overnight shift templates with grace and break policies."
        breadcrumbs={[{ label: "Shift & Roster", to: "/app/admin/rosters" }, { label: "Shift Templates" }]}
        actions={
          can("rosters", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> New Template</Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                code: fd.get("code"),
                name: fd.get("name"),
                startTime: fd.get("startTime"),
                endTime: fd.get("endTime"),
              });
            }}
          >
            <Input name="code" placeholder="Code (e.g. NIGHT-12) *" required />
            <Input name="name" placeholder="Name (e.g. Night Shift) *" required />
            <Input name="startTime" type="time" defaultValue="20:00" required />
            <Input name="endTime" type="time" defaultValue="08:00" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save Template</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.templates ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

function SelectBox({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative w-full">
      <select
        className={cn(
          "h-9 w-full appearance-none truncate rounded-lg border border-navy/15 bg-white pl-3 pr-8 text-sm text-navy outline-none transition focus:border-[#86242A] focus:ring-2 focus:ring-[#86242A]/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slategray",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
    </div>
  );
}

function shiftCalendarMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function buildMonthGrid(month: string): Array<string | null> {
  const [y, m] = month.split("-").map(Number);
  const firstDay = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (firstDay.getUTCDay() + 6) % 7;
  const cells: Array<string | null> = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function DatePickerPopover({
  value,
  onChange,
  today,
}: {
  value: string;
  onChange: (dateStr: string) => void;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => (value || today).slice(0, 7));
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const monthLabel = useMemo(() => {
    const [y, m] = viewMonth.split("-").map(Number);
    return new Date(Date.UTC(y || 2026, (m || 1) - 1, 1)).toLocaleDateString("en-IN", {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    });
  }, [viewMonth]);

  const cells = useMemo(() => buildMonthGrid(viewMonth), [viewMonth]);

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        aria-label="Date"
        data-selected-date={value}
        onClick={() => {
          if (!open) setViewMonth((value || today).slice(0, 7));
          setOpen((v) => !v);
        }}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-navy/15 bg-white px-3 text-sm text-navy transition hover:border-navy/30 focus:outline-none focus:ring-2 focus:ring-[#86242A]/15"
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          <Calendar className="h-4 w-4 shrink-0 text-royal" />
          <span className="truncate font-medium">{formatDateIST(value)}</span>
          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slategray">
            {value === today ? "Today" : "IST"}
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-slategray transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-navy/15 bg-white p-3 shadow-xl">
          <div className="mb-2.5 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setViewMonth((m) => shiftCalendarMonth(m, -1))}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-navy/10 text-navy hover:bg-slate-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-bold text-navy">{monthLabel}</span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setViewMonth((m) => shiftCalendarMonth(m, 1))}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-navy/10 text-navy hover:bg-slate-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-slategray">
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, idx) => {
              if (!d) return <div key={`empty-${idx}`} className="h-8" />;
              const isSelected = d === value;
              const isToday = d === today;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    onChange(d);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex h-8 w-full items-center justify-center rounded-lg text-xs font-medium transition",
                    isSelected
                      ? "bg-royal font-semibold text-white shadow-sm"
                      : isToday
                        ? "bg-royal/10 font-semibold text-royal ring-1 ring-royal/30 hover:bg-royal/20"
                        : "text-navy hover:bg-slate-100",
                  )}
                >
                  {Number(d.slice(8, 10))}
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-navy/10 pt-2 text-[11px]">
            <span className="text-slategray">Timezone: IST</span>
            <button
              type="button"
              onClick={() => {
                onChange(today);
                setViewMonth(today.slice(0, 7));
                setOpen(false);
              }}
              className="font-semibold text-royal hover:underline"
            >
              Jump to Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function dutyStatusVariant(status?: string | null): string {
  if (["verified", "on_duty", "completed"].includes(String(status))) return "success";
  if (["absent", "missing_checkout", "missing_checkin", "rejected", "cancelled"].includes(String(status))) return "danger";
  if (["late", "awaiting_checkout", "pending_verification", "unscheduled"].includes(String(status))) return "warning";
  return "default";
}

function defaultRangeEnd(start: string, contractEnd: string) {
  const [year, month] = start.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return contractEnd && contractEnd < monthEnd ? contractEnd : monthEnd;
}

function ShiftGroupEditor({ shift, onClose, onSaved }: {
  shift: { shift_group_id: string; effective_start_date: string; effective_end_date: string;
    start_time: string; end_time: string; working_days: string | number[] };
  onClose: () => void;
  onSaved: (firstDate: string) => void;
}) {
  const [fields, setFields] = useState({
    effectiveStart: shift.effective_start_date, effectiveEnd: shift.effective_end_date,
    startTime: shift.start_time, endTime: shift.end_time,
  });
  const [days, setDays] = useState<number[]>(() => {
    const raw = shift.working_days;
    try { return Array.isArray(raw) ? raw : JSON.parse(raw || "[]"); } catch { return []; }
  });
  const save = useMutation({
    mutationFn: () => api<{ firstDate: string; updated: number; added: number; cancelled: number; protected: number }>(
      `/rosters/shift-groups/${encodeURIComponent(shift.shift_group_id)}`,
      { method: "PATCH", json: { ...fields, workingDays: days } },
    ),
    onSuccess: result => {
      toast.success(`${result.updated} updated, ${result.added} added, ${result.cancelled} cancelled, ${result.protected} protected`);
      onSaved(result.firstDate);
    },
  });
  return (
    <form className="space-y-3 whitespace-normal rounded-lg bg-slate-50 p-4 text-navy"
      onSubmit={e => { e.preventDefault(); if (!save.isPending) save.mutate(); }}>
      <h3 className="text-sm font-semibold">Edit Shift Group</h3>
      <p>Applies to all assigned employees from today onward, including the end date. Recorded attendance and finalized periods are protected.</p>
      <div className="grid gap-3 sm:grid-cols-4">
        {([["effectiveStart", "Start date", "date"], ["effectiveEnd", "End date (inclusive)", "date"],
           ["startTime", "Start time", "time"], ["endTime", "End time", "time"]] as const).map(([key, label, type]) => (
          <label key={key} className="font-medium">{label}
            <input type={type} required value={fields[key]} min={key === "effectiveEnd" ? fields.effectiveStart : undefined}
              className="mt-1 block h-10 w-full rounded-md border border-navy/20 bg-white px-2"
              onChange={e => setFields({ ...fields, [key]: e.target.value })} />
          </label>
        ))}
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 font-medium">Working days</legend>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, index) => {
          const day = (index + 1) % 7;
          const active = days.includes(day);
          return <button key={day} type="button" aria-pressed={active}
            className={cn("rounded-md border px-3 py-2 font-semibold", active ? "bg-[#86242A] text-white" : "bg-white")}
            onClick={() => setDays(active ? days.filter(d => d !== day) : [...days, day])}>{label}</button>;
        })}
      </fieldset>
      {save.error && <p role="alert" className="text-rose-700">{save.error.message}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!days.length || save.isPending}>Save Shift Group</Button>
      </div>
    </form>
  );
}

export function DutyRosterPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const { locked: savingBulk, run: runBulkSave } = useSubmissionLock();

  const [clientId, setClientId] = useState(searchParams.get("clientId") || "");
  const [siteId, setSiteId] = useState(searchParams.get("siteId") || "");
  const [selectedDate, setSelectedDate] = useState(() => {
    const qp = searchParams.get("date");
    return qp && /^\d{4}-\d{2}-\d{2}$/.test(qp) ? qp : todayIST();
  });
  const [shiftType, setShiftType] = useState<"" | "day" | "night">("");

  // Add Shift Direct Builder state
  const [showBuilder, setShowBuilder] = useState(searchParams.get("assign") === "1");
  const [builderClientId, setBuilderClientId] = useState(searchParams.get("clientId") || "");
  const [builderContractId, setBuilderContractId] = useState(searchParams.get("contractId") || "");
  const [builderSiteId, setBuilderSiteId] = useState(searchParams.get("siteId") || "");

  const [groups, setGroups] = useState<ShiftGroupDraft[]>([]);
  const bulkKeyRef = useRef<string>(crypto.randomUUID());

  // Inline row actions
  const [editShift, setEditShift] = useState<any | null>(null);
  const [editName, setEditName] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editBreak, setEditBreak] = useState(0);
  const [editInst, setEditInst] = useState("");

  const [replaceShift, setReplaceShift] = useState<any | null>(null);
  const [replaceEmpId, setReplaceEmpId] = useState("");

  const [assignSupShift, setAssignSupShift] = useState<any | null>(null);
  const [assignSupId, setAssignSupId] = useState("");
  const [assignSupApplyAll, setAssignSupApplyAll] = useState(false);

  const { data: clientsData } = useQuery({
    queryKey: ["roster-clients-filter"],
    queryFn: () => api<{ clients: any[] }>("/clients/admin"),
  });
  const { data: sitesData } = useQuery({
    queryKey: ["roster-sites-filter"],
    queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites"),
  });

  const activeClients = useMemo(
    () => (clientsData?.clients || []).filter((cl) => cl.status === "active"),
    [clientsData?.clients],
  );
  const effectiveClientId = clientId;

  const clientSites = useMemo(
    () =>
      (sitesData?.sites || []).filter(
        (s) => effectiveClientId && s.client_id === effectiveClientId && s.status === "active",
      ),
    [sitesData?.sites, effectiveClientId],
  );
  const effectiveSiteId = clientSites.length > 1 && clientSites.some((s) => s.id === siteId) ? siteId : "";

  const dateShiftsQuery = useQuery({
    queryKey: ["roster-date-shifts", effectiveClientId, effectiveSiteId, selectedDate, shiftType],
    enabled: Boolean(effectiveClientId && selectedDate),
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("clientId", effectiveClientId);
      qs.set("date", selectedDate);
      qs.set("excludeCancelled", "1");
      if (effectiveSiteId) qs.set("siteId", effectiveSiteId);
      if (shiftType) qs.set("shiftType", shiftType);
      qs.set("pageSize", "100");
      return api<{
        shifts: any[];
        pagination?: { total: number; page: number; pageSize: number; totalPages: number; hasMore: boolean };
      }>(`/rosters/shifts?${qs.toString()}`);
    },
  });

  // Builder context when Add Shift is open
  const builderCtxQuery = useQuery({
    queryKey: ["roster-builder-ctx", builderClientId, builderContractId, builderSiteId],
    enabled: showBuilder && Boolean(builderClientId || builderContractId),
    queryFn: () =>
      api<any>(
        `/deployments/wizard/context?${builderClientId ? `clientId=${encodeURIComponent(builderClientId)}&` : ""}${
          builderContractId ? `contractId=${encodeURIComponent(builderContractId)}&` : ""
        }${builderSiteId ? `siteId=${encodeURIComponent(builderSiteId)}` : ""}`,
      ),
  });
  const builderCtx = builderCtxQuery.data;

  useEffect(() => {
    if (!builderCtx?.contract) return;
    if (!builderContractId) setBuilderContractId(builderCtx.contract.id);
    if (!builderSiteId && builderCtx.selectedSiteId) setBuilderSiteId(builderCtx.selectedSiteId);
    const cStart = String(builderCtx.contract.start_date || "").slice(0, 10);
    const cEnd = String(builderCtx.contract.end_date || "").slice(0, 10);
    const today = todayIST();
    const requested = selectedDate || today;
    const defStart = requested < cStart ? cStart : cEnd && requested > cEnd ? cEnd : requested;
    setGroups(prev => prev.length ? prev : [createEmptyShiftGroup(defStart, defaultRangeEnd(defStart, cEnd), "06:00", "14:00")]);
  }, [builderCtx, builderContractId, builderSiteId, selectedDate]);

  const starts = groups.map(g => g.effectiveStart).filter(Boolean).sort();
  const ends = groups.map(g => g.recurring ? g.effectiveEnd : g.effectiveStart).filter(Boolean).sort();
  const effectiveStart = starts[0] || todayIST();
  const effectiveEnd = ends[ends.length - 1] || effectiveStart;
  const builderEligibleQuery = useQuery({
    queryKey: ["roster-builder-eligible", builderContractId, builderSiteId, effectiveStart, effectiveEnd],
    enabled: showBuilder && Boolean(builderContractId && builderSiteId),
    queryFn: () =>
      api<{ employees: ShiftBuilderEmployee[] }>(
        `/rosters/eligible-employees?contractId=${encodeURIComponent(builderContractId)}&siteId=${encodeURIComponent(builderSiteId)}&effectiveStart=${effectiveStart}&effectiveEnd=${effectiveEnd}`,
      ),
  });

  const builderGuards = (builderEligibleQuery.data?.employees || []).filter((e) => !e.is_supervisor);
  const builderSupervisors = (builderEligibleQuery.data?.employees || []).filter((e) => e.is_supervisor);

  const actionSiteId = replaceShift?.site_id || assignSupShift?.site_id || "";
  const actionEligibleQuery = useQuery({
    queryKey: ["roster-action-eligible", actionSiteId],
    enabled: Boolean(actionSiteId),
    queryFn: () =>
      api<{ employees: ShiftBuilderEmployee[] }>(
        `/rosters/eligible-employees?siteId=${encodeURIComponent(actionSiteId)}`,
      ),
  });
  const actionSupervisors = (actionEligibleQuery.data?.employees || []).filter((e) => e.is_supervisor);

  useEffect(() => {
    bulkKeyRef.current = crypto.randomUUID();
  }, [builderContractId, builderSiteId, groups]);

  function invalidateRosterQueries() {
    return Promise.all([
      qc.invalidateQueries({ queryKey: ["roster-date-shifts"] }),
      qc.invalidateQueries({ queryKey: ["roster-builder-ctx"] }),
      qc.invalidateQueries({ queryKey: ["roster-builder-eligible"] }),
      qc.invalidateQueries({ queryKey: ["admin-clients"] }),
      qc.invalidateQueries({ queryKey: ["admin-client-detail"] }),
      qc.invalidateQueries({ queryKey: ["deployment-plans"] }),
    ]);
  }

  async function saveBulkShifts() {
    await runBulkSave(async () => {
      try {
        const res = await api<any>("/rosters/bulk-shifts", {
          method: "POST",
          json: {
            contractId: builderContractId,
            siteId: builderSiteId,
            assignmentMode: "now",
            idempotencyKey: bulkKeyRef.current,
            groups: groups.map((g) => ({
              name: g.name,
              startTime: g.startTime,
              endTime: g.endTime,
              effectiveStart: g.effectiveStart,
              effectiveEnd: g.effectiveEnd,
              recurring: g.recurring,
              workingDays: g.workingDays,
              breakMinutes: g.breakMinutes,
              instructions: g.instructions,
              employeeIds: g.employeeIds,
              reportingSupervisorId: g.reportingSupervisorId || undefined,
            })),
          },
        });
        await invalidateRosterQueries();
        if (res?.notificationDelivery?.failedCount > 0) {
          toast.warning(`Saved ${res.shiftIds?.length || 0} shift(s) and ${res.deploymentIds?.length || 0} deployment(s), but ${res.notificationDelivery.failedCount} notification(s) failed.`);
        } else {
          toast.success(
            `Scheduled ${res.shiftIds?.length || 0} shift(s) (${res.createdDeploymentCount || 0} new / ${res.reusedDeploymentCount || 0} existing deployments) & notified employees`,
          );
        }
        if (builderClientId) setClientId(builderClientId);
        if (groups[0]?.effectiveStart) setSelectedDate(groups[0].effectiveStart);
        setShowBuilder(false);
        setBuilderClientId("");
        setBuilderContractId("");
        setBuilderSiteId("");
        setGroups([]);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to save shifts");
      }
    });
  }

  const editShiftMut = useMutation({
    mutationFn: () =>
      api(`/rosters/shifts/${editShift.id}`, {
        method: "PATCH",
        json: { name: editName, startTime: editStart, endTime: editEnd, breakMinutes: editBreak, instructions: editInst },
      }),
    onSuccess: () => {
      toast.success("Shift updated");
      setEditShift(null);
      void invalidateRosterQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelShiftMut = useMutation({
    mutationFn: (idStr: string) => api(`/rosters/shifts/${idStr}/cancel`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Shift cancelled (historical records preserved)");
      void invalidateRosterQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const replaceGuardMut = useMutation({
    mutationFn: () =>
      api(`/rosters/shifts/${replaceShift.id}/replace-guard`, {
        method: "POST",
        json: { employeeId: replaceEmpId },
      }),
    onSuccess: () => {
      toast.success("Guard replaced on shift");
      setReplaceShift(null);
      setReplaceEmpId("");
      void invalidateRosterQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const assignSupervisorMut = useMutation({
    mutationFn: () => {
      const mode = assignSupId === "admin_managed" ? "admin_managed" : assignSupId ? "supervisor" : "unassigned";
      const supervisorId = assignSupId === "admin_managed" || !assignSupId ? null : assignSupId;
      return api(`/rosters/shifts/${assignSupShift.id}/assign-supervisor`, {
        method: "POST",
        json: { mode, supervisorId, applyToDeploymentShifts: assignSupApplyAll },
      });
    },
    onSuccess: () => {
      toast.success("Reporting supervisor updated");
      setAssignSupShift(null);
      setAssignSupId("");
      setAssignSupApplyAll(false);
      void invalidateRosterQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const today = todayIST();
  const shifts = dateShiftsQuery.data?.shifts || [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Duty Shifts"
        actions={
          can("rosters", "create") ? (
            <Button
              onClick={() => {
                setShowBuilder((prev) => {
                  if (prev) {
                    setBuilderClientId("");
                    setBuilderContractId("");
                    setBuilderSiteId("");
                    setGroups([]);
                    return false;
                  }
                  return true;
                });
              }}
              className="gap-1.5"
            >
              <Plus className="h-4 w-4" /> {showBuilder ? "Close" : "Add Shift"}
            </Button>
          ) : null
        }
      />

      {showBuilder && (
        <Card className="space-y-4 border-royal/30 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy/10 pb-3">
            <h2 className="text-base font-bold text-navy">Direct Manpower &amp; Duty Shift Assignment</h2>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                setShowBuilder(false);
                setBuilderClientId("");
                setBuilderContractId("");
                setBuilderSiteId("");
                setGroups([]);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <label className="text-xs font-semibold text-navy">
              Client *
              <div className="mt-1">
                <SelectBox
                  value={builderClientId}
                  onChange={(e) => {
                    setBuilderClientId(e.target.value);
                    setBuilderContractId("");
                    setBuilderSiteId("");
                    setGroups([]);
                  }}
                >
                  <option value="">Select Client *</option>
                  {activeClients.map((cl) => (
                    <option key={cl.id} value={cl.id}>{cl.name} ({cl.client_code || cl.id.slice(0, 6)})</option>
                  ))}
                </SelectBox>
              </div>
            </label>
            <label className="text-xs font-semibold text-navy">
              Contract *
              <div className="mt-1">
                <SelectBox
                  value={builderContractId}
                  disabled={!builderClientId}
                  onChange={(e) => {
                    setBuilderContractId(e.target.value);
                    setBuilderSiteId("");
                    setGroups([]);
                  }}
                >
                  <option value="">Select Contract *</option>
                  {(builderCtx?.contracts || []).map((ctr: any) => (
                    <option key={ctr.id} value={ctr.id}>{ctr.contract_code} ({ctr.status})</option>
                  ))}
                </SelectBox>
              </div>
            </label>
            <label className="text-xs font-semibold text-navy">
              Site *
              <div className="mt-1">
                <SelectBox
                  value={builderSiteId}
                  disabled={!builderContractId}
                  onChange={(e) => {
                    setBuilderSiteId(e.target.value);
                    setGroups([]);
                  }}
                >
                  <option value="">Select Site *</option>
                  {(builderCtx?.sites || []).map((s: any) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </SelectBox>
              </div>
            </label>
          </div>

          {builderCtxQuery.isError && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {(builderCtxQuery.error as Error)?.message || "No approved active contract found for the selected client. Activate/approve a contract first."}
            </div>
          )}

          {builderCtx?.contract && (
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-navy/5 p-3 text-xs md:grid-cols-4">
              <div>
                <p className="text-[11px] text-slategray">Contract Validity</p>
                <p className="font-mono font-semibold text-navy">
                  {String(builderCtx.contract.start_date).slice(0, 10)} → {String(builderCtx.contract.end_date).slice(0, 10)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slategray">Guards (Asg / Req)</p>
                <p className="font-semibold text-navy">{builderCtx.assignedGuards ?? 0} / {builderCtx.requiredGuards ?? 0}</p>
              </div>
              <div>
                <p className="text-[11px] text-slategray">Remaining Guard Vacancies</p>
                <p className="font-bold text-royal">{builderCtx.remainingGuardVacancies ?? 0}</p>
              </div>
              <div>
                <p className="text-[11px] text-slategray">Supervisors (Asg / Req)</p>
                <p className="font-semibold text-navy">{builderCtx.assignedSupervisors ?? 0} / {builderCtx.requiredSupervisors ?? 0}</p>
              </div>
            </div>
          )}

          {builderContractId && builderSiteId && groups.length > 0 && (
            <>
              <DynamicShiftBuilder
                groups={groups}
                onChange={setGroups}
                guards={builderGuards}
                supervisors={builderSupervisors}
                allowSupervisorScheduling={false}
                assignSupervisor
                minDate={String(builderCtx?.contract?.start_date || "").slice(0, 10)}
                maxDate={String(builderCtx?.contract?.end_date || "").slice(0, 10)}
                defaultStart={groups[0]?.effectiveStart || todayIST()}
                defaultEnd={groups[0]?.effectiveEnd || groups[0]?.effectiveStart || todayIST()}
              />
              <div className="flex justify-end gap-2 border-t border-navy/10 pt-3">
                <Button variant="outline" onClick={() => setShowBuilder(false)}>Cancel</Button>
                <Button disabled={savingBulk} isLoading={savingBulk} onClick={saveBulkShifts}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Save All Shifts & Notify
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      <h2 className="text-base font-bold text-navy">Saved Roster</h2>
      <Card className="p-3">
        <div className={`grid gap-2.5 ${clientSites.length > 1 ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
          <SelectBox
            aria-label="Client"
            value={effectiveClientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setSiteId("");
              setEditShift(null);
              setReplaceShift(null);
              setAssignSupShift(null);
            }}
          >
            <option value="">Select Client</option>
            {activeClients.map((cl) => (
              <option key={cl.id} value={cl.id}>{cl.name}</option>
            ))}
          </SelectBox>

          {clientSites.length > 1 && (
            <SelectBox
              aria-label="Site"
              value={effectiveSiteId}
              onChange={(e) => setSiteId(e.target.value)}
            >
              <option value="">All Sites</option>
              {clientSites.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </SelectBox>
          )}

          <DatePickerPopover value={selectedDate} onChange={setSelectedDate} today={today} />

          <SelectBox
            aria-label="Shift"
            value={shiftType}
            onChange={(e) => setShiftType(e.target.value as "" | "day" | "night")}
          >
            <option value="">All Shifts</option>
            <option value="day">Day</option>
            <option value="night">Night</option>
          </SelectBox>
        </div>
      </Card>

      {/* Filtered Roster Table */}
      <Card className="overflow-x-auto p-0">
        {!effectiveClientId ? (
          <div className="px-4 py-8 text-center text-sm text-slategray">
            Select a client above to view scheduled shifts for {formatDateIST(selectedDate)}.
          </div>
        ) : dateShiftsQuery.isLoading ? (
          <div className="p-4"><ListSkeleton rows={4} /></div>
        ) : dateShiftsQuery.error ? (
          <div className="p-4 text-xs text-rose-700">{(dateShiftsQuery.error as Error).message}</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-navy/10 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slategray">
              <tr>
                <th className="px-4 py-3">Employee Name</th>
                <th className="px-4 py-3">Shift Timing</th>
                <th className="px-4 py-3">Reporting Supervisor</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {shifts.map((sh: any) => {
                const canModify = String(sh.shift_date).slice(0, 10) >= today && sh.status === "scheduled";
                const isEditingThis = editShift?.id === sh.id;
                const isReplacingThis = replaceShift?.id === sh.id;
                const isAssigningSupThis = assignSupShift?.id === sh.id;
                const duration = calcDurationMins(sh.start_time, sh.end_time);

                return (
                  <Fragment key={sh.id}>
                    <tr className="transition-colors hover:bg-slate-50/80">
                      <td className="px-4 py-3 align-middle">
                        <p className="text-sm font-semibold text-navy">
                          {sh.employee_name || <span className="text-rose-600">Uncovered</span>}
                        </p>
                        {sh.employee_code && (
                          <p className="font-mono text-[11px] text-slategray">{sh.employee_code}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs font-semibold text-royal whitespace-nowrap">
                          <span>{sh.start_time} – {sh.end_time} IST</span>
                          {sh.is_overnight && (
                            <Badge variant="warning" className="gap-1">
                              <Moon className="h-3 w-3" /> Overnight
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slategray whitespace-nowrap">
                          {sh.name || "Duty Shift"} · {formatMinutesLabel(duration)}
                          {Number(sh.recurring) === 1 && sh.effective_start_date && sh.effective_end_date && (
                            <span className="block">{formatDateIST(sh.effective_start_date)} – {formatDateIST(sh.effective_end_date)}</span>
                          )}
                          {sh.is_overnight && sh.ends_on_date ? ` · Ends ${sh.ends_on_date}` : ""}
                          {sh.check_in_at ? ` · In ${formatTimeIST(sh.check_in_at)}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-middle text-sm text-navy whitespace-nowrap">
                        {sh.supervisor_name ? (
                          sh.supervisor_name
                        ) : sh.reporting_mode === "admin_managed" ? (
                          "Admin-managed"
                        ) : (
                          <span className="text-slategray">Not Assigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-middle whitespace-nowrap">
                        <StatusBadge
                          status={dutyStatusVariant(sh.duty_status || sh.status)}
                          label={sh.duty_status_label || sh.status}
                        />
                      </td>
                      <td className="px-4 py-3 text-right align-middle whitespace-nowrap">
                        {can("rosters", "edit") && canModify ? (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {sh.shift_group_id && Number(sh.recurring) === 1 && (
                              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]"
                                onClick={() => {
                                  setReplaceShift(null);
                                  setAssignSupShift(null);
                                  setEditShift({ ...sh, editingGroup: true });
                                }}>Edit Shift Group</Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              title="Edit Shift"
                              className="h-7 gap-1 px-2 text-[11px] whitespace-nowrap"
                              onClick={() => {
                                setReplaceShift(null);
                                setAssignSupShift(null);
                                setEditShift(sh);
                                setEditName(sh.name || `${sh.start_time}–${sh.end_time}`);
                                setEditStart(sh.start_time);
                                setEditEnd(sh.end_time);
                                setEditBreak(Number(sh.break_minutes || 0));
                                setEditInst(sh.instructions || "");
                              }}
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              title="Replace Guard"
                              className="h-7 gap-1 px-2 text-[11px] whitespace-nowrap"
                              onClick={() => {
                                setEditShift(null);
                                setAssignSupShift(null);
                                setReplaceShift(sh);
                                setReplaceEmpId("");
                              }}
                            >
                              <RefreshCw className="h-3 w-3" /> Replace
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              title="Assign Supervisor"
                              className="h-7 gap-1 px-2 text-[11px] whitespace-nowrap"
                              onClick={() => {
                                setEditShift(null);
                                setReplaceShift(null);
                                setAssignSupShift(sh);
                                setAssignSupId(
                                  sh.supervisor_id
                                    ? sh.supervisor_id
                                    : sh.reporting_mode === "admin_managed"
                                      ? "admin_managed"
                                      : "",
                                );
                                setAssignSupApplyAll(true);
                              }}
                            >
                              <UserCheck className="h-3 w-3" /> Supervisor
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Cancel Shift"
                              className="h-7 gap-1 px-2 text-[11px] text-rose-600 hover:bg-rose-50 hover:text-rose-700 whitespace-nowrap"
                              onClick={async () => {
                                const ok = await confirmAction({
                                  title: "Cancel Scheduled Shift",
                                  description: `Cancel shift (${sh.start_time}–${sh.end_time}) for ${sh.employee_name || "assigned guard"}?`,
                                  confirmText: "Cancel Shift",
                                  variant: "danger",
                                });
                                if (ok) cancelShiftMut.mutate(sh.id);
                              }}
                            >
                              <X className="h-3 w-3" /> Cancel
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slategray">—</span>
                        )}
                      </td>
                    </tr>

                    {isEditingThis && editShift.editingGroup && (
                      <tr><td colSpan={5} className="p-3">
                        <ShiftGroupEditor shift={editShift} onClose={() => setEditShift(null)}
                          onSaved={date => {
                            setEditShift(null);
                            setSelectedDate(date);
                            setShiftType("");
                            void invalidateRosterQueries();
                          }} />
                      </td></tr>
                    )}
                    {isEditingThis && !editShift.editingGroup && (
                      <tr>
                        <td colSpan={5} className="bg-royal/5 px-4 py-3">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between font-bold text-navy">
                              <span>Edit Shift — {sh.employee_name || "Uncovered"} ({sh.shift_date})</span>
                              <Button size="sm" variant="ghost" onClick={() => setEditShift(null)}>Close</Button>
                            </div>
                            <div className="grid gap-2 md:grid-cols-5">
                              <Input hideFloatingLabel value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Shift Name" className="h-9 bg-white md:col-span-2" />
                              <Input hideFloatingLabel type="time" value={editStart} onChange={(e) => setEditStart(e.target.value)} className="h-9 bg-white" />
                              <Input hideFloatingLabel type="time" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} className="h-9 bg-white" />
                              <Input hideFloatingLabel type="number" min={0} value={editBreak} onChange={(e) => setEditBreak(Number(e.target.value || 0))} placeholder="Break min" className="h-9 bg-white" />
                            </div>
                            <Input hideFloatingLabel value={editInst} onChange={(e) => setEditInst(e.target.value)} placeholder="Duty instructions" className="h-9 bg-white" />
                            <div className="flex justify-end gap-2">
                              <Button size="sm" variant="outline" onClick={() => setEditShift(null)}>Cancel</Button>
                              <Button size="sm" disabled={editShiftMut.isPending} onClick={() => editShiftMut.mutate()}>Save Shift Changes</Button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}

                    {isReplacingThis && (
                      <tr>
                        <td colSpan={5} className="bg-amber-50 px-4 py-3">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between font-bold text-navy">
                              <span>Replace Guard on {sh.start_time}–{sh.end_time} Shift</span>
                              <Button size="sm" variant="ghost" onClick={() => setReplaceShift(null)}>Close</Button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <div className="min-w-[240px] flex-1">
                                <SelectBox
                                  value={replaceEmpId}
                                  onChange={(e) => setReplaceEmpId(e.target.value)}
                                >
                                  <option value="">Select replacement guard deployed at {sh.site_name} *</option>
                                  {(actionEligibleQuery.data?.employees || [])
                                    .filter((e: any) => !e.is_supervisor && e.id !== sh.employee_id && e.already_assigned)
                                    .map((e: any) => (
                                      <option key={e.id} value={e.id}>
                                        {e.full_name} ({e.employee_code}) — {e.designation}
                                      </option>
                                    ))}
                                </SelectBox>
                              </div>
                              <Button size="sm" disabled={!replaceEmpId || replaceGuardMut.isPending} onClick={() => replaceGuardMut.mutate()}>
                                Confirm Replacement
                              </Button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}

                    {isAssigningSupThis && (
                      <tr>
                        <td colSpan={5} className="bg-indigo-50/60 px-4 py-3">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between font-bold text-navy">
                              <span>Assign Reporting Supervisor — {sh.employee_name || "Shift"}</span>
                              <Button size="sm" variant="ghost" onClick={() => setAssignSupShift(null)}>Close</Button>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="min-w-[240px] flex-1">
                                <SelectBox
                                  value={assignSupId}
                                  onChange={(e) => setAssignSupId(e.target.value)}
                                >
                                  <option value="">Not Assigned</option>
                                  <option value="admin_managed">Admin-managed</option>
                                  {actionSupervisors.map((sup) => (
                                    <option key={sup.id} value={sup.id}>
                                      {sup.full_name} ({sup.employee_code})
                                    </option>
                                  ))}
                                </SelectBox>
                              </div>
                              <label className="flex items-center gap-1.5 text-xs text-navy">
                                <input
                                  type="checkbox"
                                  checked={assignSupApplyAll}
                                  onChange={(e) => setAssignSupApplyAll(e.target.checked)}
                                />
                                Apply to future shifts of this deployment
                              </label>
                              <Button size="sm" disabled={assignSupervisorMut.isPending} onClick={() => assignSupervisorMut.mutate()}>
                                Save Supervisor
                              </Button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}

              {shifts.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slategray">
                    No shifts scheduled for this client on {selectedDate}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

export function ShiftAssignmentsPage() {
  return <DutyRosterPage />;
}

export function UncoveredShiftsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["roster-uncovered"],
    queryFn: () => api<{ uncoveredShifts: any[] }>("/rosters/uncovered"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "shift_date", header: "Date" },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "start_time", header: "Timing", cell: ({ row }) => `${row.original.start_time} - ${row.original.end_time}` },
    { accessorKey: "status", header: "Status", cell: () => <StatusBadge status="warning" label="Uncovered" /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Uncovered Shifts" description="Shifts requiring immediate guard assignment or replacement." breadcrumbs={[{ label: "Shift & Roster", to: "/app/admin/rosters" }, { label: "Uncovered Shifts" }]} />
      <DataTable data={data?.uncoveredShifts ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ShiftChangesPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["roster-changes"],
    queryFn: () => api<{ changes: any[] }>("/rosters/changes"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "shift_date", header: "Shift Date" },
    { accessorKey: "change_type", header: "Type" },
    { accessorKey: "reason", header: "Reason" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Shift Changes" description="Shift swap, reassignment and cancellation history." breadcrumbs={[{ label: "Shift & Roster", to: "/app/admin/rosters" }, { label: "Shift Changes" }]} />
      <DataTable data={data?.changes ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
