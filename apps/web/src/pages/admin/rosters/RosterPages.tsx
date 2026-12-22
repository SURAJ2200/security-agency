import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Calendar, CheckCircle2, ChevronLeft, ChevronRight, Clock, Moon, Plus, RefreshCw, ShieldCheck, Sun, UserCheck, Users, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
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
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useSubmissionLock } from "@/lib/submission-lock";
import { currentMonthIST, formatDateIST, formatTimeIST, todayIST } from "@/lib/utils";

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

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, 1)).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
}

function buildCalendarCells(month: string): Array<string | null> {
  const [y, m] = month.split("-").map(Number);
  const firstDay = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // Monday-first grid: Mon=0 .. Sun=6
  const startOffset = (firstDay.getUTCDay() + 6) % 7;
  const cells: Array<string | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${month}-${String(d).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function dutyStatusVariant(status?: string | null): string {
  if (["verified", "on_duty", "completed"].includes(String(status))) return "success";
  if (["absent", "missing_checkout", "missing_checkin", "rejected", "cancelled"].includes(String(status))) return "danger";
  if (["late", "awaiting_checkout", "pending_verification", "unscheduled"].includes(String(status))) return "warning";
  return "default";
}

export function DutyRosterPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const { locked: savingBulk, run: runBulkSave } = useSubmissionLock();

  const [clientId, setClientId] = useState(searchParams.get("clientId") || "");
  const [contractId] = useState(searchParams.get("contractId") || "");
  const [siteId, setSiteId] = useState(searchParams.get("siteId") || "");
  const [supervisorId, setSupervisorId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const qp = searchParams.get("date");
    return qp && /^\d{4}-\d{2}-\d{2}$/.test(qp) ? qp.slice(0, 7) : currentMonthIST();
  });

  // Single Date Modal state
  const [selectedDate, setSelectedDate] = useState<string | null>(() => {
    const qp = searchParams.get("date");
    return qp && /^\d{4}-\d{2}-\d{2}$/.test(qp) ? qp : null;
  });
  const [modalTab, setModalTab] = useState<"all" | "day" | "night">("all");
  const [showPendingDrawer, setShowPendingDrawer] = useState(false);

  // Add Shift Direct Builder state
  const [showBuilder, setShowBuilder] = useState(searchParams.get("assign") === "1");
  const [builderClientId, setBuilderClientId] = useState(searchParams.get("clientId") || "");
  const [builderContractId, setBuilderContractId] = useState(searchParams.get("contractId") || "");
  const [builderSiteId, setBuilderSiteId] = useState(searchParams.get("siteId") || "");
  const [reportingSupervisorId, setReportingSupervisorId] = useState("");
  const [groups, setGroups] = useState<ShiftGroupDraft[]>([]);
  const bulkKeyRef = useRef<string>(crypto.randomUUID());

  // Inside-modal shift actions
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

  // Main page compact query: Client/Site staffing summary + aggregated calendar counts (never hundreds of daily rows)
  const calendarSummaryQuery = useQuery({
    queryKey: ["roster-calendar-summary", selectedMonth, clientId, siteId, supervisorId, searchQuery],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("month", selectedMonth);
      if (clientId) qs.set("clientId", clientId);
      if (siteId) qs.set("siteId", siteId);
      if (supervisorId) qs.set("supervisorId", supervisorId);
      if (searchQuery.trim()) qs.set("search", searchQuery.trim());
      return api<{
        month: string;
        monthStart: string;
        monthEnd: string;
        today: string;
        totals: {
          sites: number;
          requiredGuards: number;
          assignedGuards: number;
          guardVacancies: number;
          requiredSupervisors: number;
          assignedSupervisors: number;
          supervisorVacancies: number;
          totalVacancies: number;
          pendingShiftCount: number;
        };
        siteSummaries: Array<{
          client_id: string;
          client_code: string;
          client_name: string;
          site_id: string;
          site_name: string;
          site_address?: string;
          contract_id?: string | null;
          contract_code?: string | null;
          required_guards: number;
          assigned_guards: number;
          guard_vacancies: number;
          required_supervisors: number;
          assigned_supervisors: number;
          supervisor_vacancies: number;
          total_vacancies: number;
          pending_shift_count: number;
          supervisors: Array<{ id: string; label: string }>;
        }>;
        days: Array<{
          date: string;
          total_shifts: number;
          day_shifts: number;
          night_shifts: number;
          overnight_shifts: number;
          uncovered_shifts: number;
          unique_guards: number;
          unique_supervisors: number;
        }>;
        supervisors: Array<{
          id: string;
          employee_code: string;
          full_name: string;
          designation: string;
          data_scope: string;
        }>;
      }>(`/rosters/calendar-summary?${qs.toString()}`);
    },
  });

  // Single-date modal query: only fetched when a calendar date is selected
  const dateShiftsQuery = useQuery({
    queryKey: ["roster-date-shifts", selectedDate, clientId, siteId, supervisorId, searchQuery],
    enabled: Boolean(selectedDate),
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("date", selectedDate!);
      if (clientId) qs.set("clientId", clientId);
      if (siteId) qs.set("siteId", siteId);
      if (supervisorId) qs.set("supervisorId", supervisorId);
      if (searchQuery.trim()) qs.set("search", searchQuery.trim());
      qs.set("pageSize", "100");
      return api<{
        shifts: any[];
        pendingDeployments: any[];
        incomingOvernightCount?: number;
        pagination?: { total: number; page: number; pageSize: number; totalPages: number; hasMore: boolean };
      }>(`/rosters/shifts?${qs.toString()}`);
    },
  });

  // Pending shift assignments drawer (fetched only on demand)
  const pendingQuery = useQuery({
    queryKey: ["roster-pending-deployments", clientId, siteId, supervisorId],
    enabled: showPendingDrawer,
    queryFn: () => {
      const qs = new URLSearchParams();
      if (clientId) qs.set("clientId", clientId);
      if (siteId) qs.set("siteId", siteId);
      if (supervisorId) qs.set("supervisorId", supervisorId);
      qs.set("pageSize", "25");
      return api<{ pendingDeployments: any[] }>(`/rosters/shifts?${qs.toString()}`);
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
    const defStart = selectedDate || (cStart > today ? cStart : today <= cEnd ? today : cStart);
    setGroups((prev) => (prev.length ? prev : [createEmptyShiftGroup(defStart, cEnd, "06:00", "14:00")]));
  }, [builderCtx, builderContractId, builderSiteId, selectedDate]);

  const builderEligibleQuery = useQuery({
    queryKey: ["roster-builder-eligible", builderContractId, builderSiteId],
    enabled: showBuilder && Boolean(builderContractId && builderSiteId),
    queryFn: () =>
      api<{ employees: ShiftBuilderEmployee[] }>(
        `/rosters/eligible-employees?contractId=${encodeURIComponent(builderContractId)}&siteId=${encodeURIComponent(builderSiteId)}`,
      ),
  });

  const builderGuards = (builderEligibleQuery.data?.employees || []).filter((e) => !e.is_supervisor);
  const builderSupervisors = (builderEligibleQuery.data?.employees || []).filter((e) => e.is_supervisor);

  const replaceEligibleQuery = useQuery({
    queryKey: ["roster-replace-eligible", replaceShift?.site_id],
    enabled: Boolean(replaceShift?.site_id),
    queryFn: () =>
      api<{ employees: ShiftBuilderEmployee[] }>(
        `/rosters/eligible-employees?siteId=${encodeURIComponent(replaceShift.site_id)}`,
      ),
  });

  useEffect(() => {
    bulkKeyRef.current = crypto.randomUUID();
  }, [builderContractId, builderSiteId, groups]);

  function invalidateRosterQueries() {
    return Promise.all([
      qc.invalidateQueries({ queryKey: ["roster-calendar-summary"] }),
      qc.invalidateQueries({ queryKey: ["roster-date-shifts"] }),
      qc.invalidateQueries({ queryKey: ["roster-pending-deployments"] }),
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
            reportingSupervisorId: reportingSupervisorId || null,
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
              supervisorIds: g.supervisorIds,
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
        setShowBuilder(false);
        setReportingSupervisorId("");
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
    mutationFn: () =>
      api(`/rosters/shifts/${assignSupShift.id}/assign-supervisor`, {
        method: "POST",
        json: { supervisorId: assignSupId || null, applyToDeploymentShifts: assignSupApplyAll },
      }),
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
  const calData = calendarSummaryQuery.data;
  const totals = calData?.totals;
  const siteSummaries = calData?.siteSummaries || [];
  const supervisorDirectory = calData?.supervisors || [];

  const dayCountsMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const d of calData?.days || []) map.set(d.date, d);
    return map;
  }, [calData?.days]);

  const calendarCells = useMemo(() => buildCalendarCells(selectedMonth), [selectedMonth]);

  const dateShifts = useMemo(() => dateShiftsQuery.data?.shifts || [], [dateShiftsQuery.data?.shifts]);
  const dayShifts = useMemo(() => dateShifts.filter((sh: any) => !sh.is_night_shift), [dateShifts]);
  const nightShifts = useMemo(() => dateShifts.filter((sh: any) => Boolean(sh.is_night_shift)), [dateShifts]);
  const visibleModalShifts = useMemo(() => {
    if (modalTab === "day") return dayShifts;
    if (modalTab === "night") return nightShifts;
    return dateShifts;
  }, [modalTab, dateShifts, dayShifts, nightShifts]);

  function openDateModal(dateStr: string) {
    setSelectedDate(dateStr);
    setModalTab("all");
    setEditShift(null);
    setReplaceShift(null);
    setAssignSupShift(null);
  }

  function closeDateModal() {
    setSelectedDate(null);
    setEditShift(null);
    setReplaceShift(null);
    setAssignSupShift(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Duty Roster & Shifts"
        description="Calendar-driven IST duty roster with compact client/site coverage and single-date shift management."
        breadcrumbs={[{ label: "Duty & Payroll" }, { label: "Duty Shifts" }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {can("rosters", "create") && (
              <Button
                onClick={() => {
                  if (!builderClientId && clientId) setBuilderClientId(clientId);
                  if (!builderContractId && contractId) setBuilderContractId(contractId);
                  if (!builderSiteId && siteId) setBuilderSiteId(siteId);
                  setShowBuilder((v) => !v);
                }}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" /> {showBuilder ? "Close Shift Builder" : "Add Shift"}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setSelectedMonth(today.slice(0, 7));
                openDateModal(today);
              }}
              className="gap-1.5"
            >
              <Calendar className="h-4 w-4" /> Today ({today})
            </Button>
            <Link to={`/app/admin/duty/attendance${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ""}`}>
              <Button variant="outline">View Attendance</Button>
            </Link>
          </div>
        }
      />

      {showBuilder && (
        <Card className="space-y-4 border-royal/30 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy/10 pb-3">
            <div>
              <h2 className="text-base font-bold text-navy">Direct Manpower &amp; Duty Shift Assignment</h2>
              <p className="text-xs text-slategray">
                Select client, contract, site, optional reporting supervisor, and create one or more day/overnight shift groups in one step. Deployments &amp; plans are created or reused automatically.
              </p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => setShowBuilder(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <label className="text-xs font-semibold text-navy">
              Client *
              <select
                className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                value={builderClientId}
                onChange={(e) => {
                  setBuilderClientId(e.target.value);
                  setBuilderContractId("");
                  setBuilderSiteId("");
                  setReportingSupervisorId("");
                  setGroups([]);
                }}
              >
                <option value="">Select Client *</option>
                {(clientsData?.clients || [])
                  .filter((cl) => cl.status === "active")
                  .map((cl) => (
                    <option key={cl.id} value={cl.id}>{cl.name} ({cl.client_code || cl.id.slice(0, 6)})</option>
                  ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-navy">
              Contract *
              <select
                className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                value={builderContractId}
                onChange={(e) => setBuilderContractId(e.target.value)}
              >
                <option value="">Select Contract *</option>
                {(builderCtx?.contracts || []).map((ctr: any) => (
                  <option key={ctr.id} value={ctr.id}>{ctr.contract_code} ({ctr.status})</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-navy">
              Site *
              <select
                className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                value={builderSiteId}
                onChange={(e) => setBuilderSiteId(e.target.value)}
              >
                <option value="">Select Site *</option>
                {(builderCtx?.sites || []).map((s: any) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-navy">
              Reporting Supervisor (Oversight)
              <select
                className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                value={reportingSupervisorId}
                onChange={(e) => setReportingSupervisorId(e.target.value)}
                disabled={!builderContractId || !builderSiteId}
              >
                <option value="">Admin-Managed / Keep Existing</option>
                {builderSupervisors.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.full_name} ({sup.employee_code})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {builderCtxQuery.isError && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {(builderCtxQuery.error as Error)?.message || "No approved active contract found for the selected client. Activate/approve a contract first."}
            </div>
          )}

          {builderCtx?.contract && (
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-navy/5 p-3 text-xs md:grid-cols-5">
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
              <div>
                <p className="text-[11px] text-slategray">Reporting Model</p>
                <p className="font-semibold text-navy">
                  {reportingSupervisorId
                    ? builderSupervisors.find((s) => s.id === reportingSupervisorId)?.full_name || "Supervisor"
                    : "Admin / Existing"}
                </p>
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
                allowSupervisorScheduling={true}
                minDate={String(builderCtx?.contract?.start_date || "").slice(0, 10)}
                maxDate={String(builderCtx?.contract?.end_date || "").slice(0, 10)}
                defaultStart={groups[0]?.effectiveStart || todayIST()}
                defaultEnd={groups[0]?.effectiveEnd || String(builderCtx?.contract?.end_date || "").slice(0, 10)}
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

      {/* Compact Filters */}
      <Card className="space-y-3 p-4">
        <div className="grid gap-2 md:grid-cols-6">
          <Input
            className="h-9"
            placeholder="Search client, site, shift or guard..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <select
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setSiteId("");
            }}
          >
            <option value="">All Clients</option>
            {(clientsData?.clients || []).map((cl) => (
              <option key={cl.id} value={cl.id}>{cl.name}</option>
            ))}
          </select>
          <select
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
          >
            <option value="">All Sites</option>
            {(sitesData?.sites || [])
              .filter((s) => !clientId || s.client_id === clientId)
              .map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
          </select>
          <select
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
            value={supervisorId}
            onChange={(e) => setSupervisorId(e.target.value)}
          >
            <option value="">All Supervisors</option>
            <option value="admin_managed">Admin-Managed Only</option>
            {supervisorDirectory.map((sup) => (
              <option key={sup.id} value={sup.id}>{sup.full_name} ({sup.employee_code})</option>
            ))}
          </select>
          <Input
            type="month"
            className="h-9"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value || currentMonthIST())}
          />
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="flex-1"
              onClick={() => {
                setClientId("");
                setSiteId("");
                setSupervisorId("");
                setSearchQuery("");
                setSelectedMonth(currentMonthIST());
              }}
            >
              Clear Filters
            </Button>
            {totals && totals.pendingShiftCount > 0 && (
              <Button size="sm" variant="outline" onClick={() => setShowPendingDrawer((v) => !v)}>
                Pending ({totals.pendingShiftCount})
              </Button>
            )}
          </div>
        </div>
      </Card>

      {showPendingDrawer && (
        <Card className="space-y-3 border-amber-200 bg-amber-50/40 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-navy">Pending Shift Assignments</h3>
            <Button size="sm" variant="ghost" onClick={() => setShowPendingDrawer(false)}>Close</Button>
          </div>
          {pendingQuery.isLoading ? (
            <ListSkeleton rows={3} />
          ) : (
            <div className="divide-y divide-navy/10 rounded-lg border border-navy/10 bg-white">
              {(pendingQuery.data?.pendingDeployments || []).map((p: any) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div>
                    <p className="font-semibold text-navy">{p.full_name} ({p.employee_code})</p>
                    <p className="text-slategray">{p.client_name} · {p.site_name} · Sup: {p.supervisor_name || "Admin-managed"}</p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      setBuilderClientId(p.client_id);
                      setBuilderContractId(p.contract_id);
                      setBuilderSiteId(p.site_id);
                      setGroups([createEmptyShiftGroup(String(p.start_date).slice(0, 10), String(p.end_date || p.start_date).slice(0, 10), "06:00", "14:00")]);
                      setShowBuilder(true);
                    }}
                  >
                    Assign Shift
                  </Button>
                </div>
              ))}
              {(pendingQuery.data?.pendingDeployments || []).length === 0 && (
                <p className="px-4 py-4 text-center text-xs text-slategray">All assigned employees currently have scheduled shifts.</p>
              )}
            </div>
          )}
        </Card>
      )}

      {calendarSummaryQuery.isLoading ? (
        <ListSkeleton rows={5} />
      ) : calendarSummaryQuery.error ? (
        <Card className="border-rose-300 bg-rose-50 p-4 text-rose-700">{(calendarSummaryQuery.error as Error).message}</Card>
      ) : (
        <>
          {/* Compact Staffing & Coverage Summary */}
          <div className="grid gap-3 md:grid-cols-4">
            <Card className="p-3.5">
              <p className="text-[11px] font-semibold uppercase text-slategray">Guards Coverage</p>
              <p className="mt-1 text-xl font-bold text-navy">
                {totals?.assignedGuards ?? 0} <span className="text-sm font-normal text-slategray">/ {totals?.requiredGuards ?? 0} req</span>
              </p>
              <p className="text-xs text-slategray">
                Guard Vacancies: <b className={(totals?.guardVacancies ?? 0) > 0 ? "text-amber-700" : "text-emerald-700"}>{totals?.guardVacancies ?? 0}</b>
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] font-semibold uppercase text-slategray">Supervisors Coverage</p>
              <p className="mt-1 text-xl font-bold text-navy">
                {totals?.assignedSupervisors ?? 0} <span className="text-sm font-normal text-slategray">/ {totals?.requiredSupervisors ?? 0} req</span>
              </p>
              <p className="text-xs text-slategray">
                Supervisor Vacancies: <b className={(totals?.supervisorVacancies ?? 0) > 0 ? "text-amber-700" : "text-emerald-700"}>{totals?.supervisorVacancies ?? 0}</b>
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] font-semibold uppercase text-slategray">Total Vacancies</p>
              <p className={`mt-1 text-xl font-bold ${(totals?.totalVacancies ?? 0) > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                {totals?.totalVacancies ?? 0}
              </p>
              <p className="text-xs text-slategray">Across {totals?.sites ?? 0} active site(s)</p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] font-semibold uppercase text-slategray">Pending Shift Assignment</p>
              <p className="mt-1 text-xl font-bold text-navy">{totals?.pendingShiftCount ?? 0}</p>
              <p className="text-xs text-slategray">Click any calendar date below to manage shifts</p>
            </Card>
          </div>

          <Card className="overflow-x-auto p-0">
            <div className="flex items-center justify-between border-b border-navy/10 px-4 py-2.5">
              <h3 className="text-sm font-bold text-navy">Client &amp; Site Assignment Summary</h3>
              <span className="text-xs text-slategray">{siteSummaries.length} active site(s)</span>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-navy/10 bg-slate-50 uppercase text-slategray">
                <tr>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Site &amp; Contract</th>
                  <th className="px-4 py-2.5">Guards (Asg / Req)</th>
                  <th className="px-4 py-2.5">Supervisors (Asg / Req)</th>
                  <th className="px-4 py-2.5">Vacancies</th>
                  <th className="px-4 py-2.5">Reporting Supervisor(s)</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {siteSummaries.map((row) => (
                  <tr key={row.site_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-navy">{row.client_name}</p>
                      <p className="font-mono text-[11px] text-slategray">{row.client_code}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-navy">{row.site_name}</p>
                      <p className="font-mono text-[11px] text-slategray">{row.contract_code || "No active contract"}</p>
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-navy">
                      {row.assigned_guards} / {row.required_guards}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-navy">
                      {row.assigned_supervisors} / {row.required_supervisors}
                    </td>
                    <td className="px-4 py-2.5">
                      {row.total_vacancies > 0 ? (
                        <Badge variant="warning">{row.total_vacancies} open</Badge>
                      ) : (
                        <Badge variant="success">Full</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slategray">
                      {row.supervisors.length > 0 ? row.supervisors.map((s) => s.label).join(", ") : "Admin-managed"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {can("rosters", "create") && row.contract_id && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setBuilderClientId(row.client_id);
                            setBuilderContractId(row.contract_id || "");
                            setBuilderSiteId(row.site_id);
                            setShowBuilder(true);
                          }}
                        >
                          Add Shift
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {siteSummaries.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slategray">
                      No active client sites match the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>

          {/* Monthly IST Duty Calendar */}
          <Card className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-navy">
                  Duty Calendar — {formatMonthLabel(selectedMonth)} <span className="text-xs font-normal text-slategray">(IST Duty Dates)</span>
                </h3>
                <p className="text-xs text-slategray">
                  Select any date to inspect Day &amp; Night shifts, guard coverage, reporting supervisor, live duty status, and manage shifts in one modal.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))} aria-label="Previous month">
                  <ChevronLeft className="h-4 w-4" /> Prev
                </Button>
                <Button size="sm" variant="outline" onClick={() => setSelectedMonth(currentMonthIST())}>
                  Current Month
                </Button>
                <Button size="sm" variant="outline" onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))} aria-label="Next month">
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-bold uppercase tracking-wide text-slategray">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="py-1">{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {calendarCells.map((dateStr, idx) => {
                if (!dateStr) {
                  return <div key={`empty-${idx}`} className="min-h-[88px] rounded-xl border border-dashed border-navy/10 bg-slate-50/40" />;
                }
                const info = dayCountsMap.get(dateStr);
                const isToday = dateStr === today;
                const isSelected = dateStr === selectedDate;
                const dayNum = Number(dateStr.slice(8, 10));
                return (
                  <button
                    key={dateStr}
                    type="button"
                    data-calendar-date={dateStr}
                    onClick={() => openDateModal(dateStr)}
                    className={`flex min-h-[88px] flex-col justify-between rounded-xl border p-2 text-left transition hover:border-royal hover:bg-royal/5 ${
                      isSelected
                        ? "border-royal bg-royal/10 ring-2 ring-royal/30"
                        : isToday
                          ? "border-royal/60 bg-amber-50/40"
                          : "border-navy/15 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-xs font-bold ${isToday ? "rounded bg-royal px-1.5 py-0.5 text-white" : "text-navy"}`}>
                        {dayNum}
                      </span>
                      {info ? (
                        <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                          {info.total_shifts} shift{info.total_shifts === 1 ? "" : "s"}
                        </Badge>
                      ) : (
                        <span className="text-[10px] text-slategray/60">—</span>
                      )}
                    </div>
                    {info ? (
                      <div className="mt-1 space-y-1 text-[10px]">
                        <div className="flex flex-wrap gap-1">
                          {info.day_shifts > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-800">
                              <Sun className="h-2.5 w-2.5" /> {info.day_shifts}
                            </span>
                          )}
                          {info.night_shifts > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-indigo-100 px-1.5 py-0.5 font-semibold text-indigo-800">
                              <Moon className="h-2.5 w-2.5" /> {info.night_shifts}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-slategray">
                          <span>{info.unique_guards}G · {info.unique_supervisors}S</span>
                          {info.uncovered_shifts > 0 && (
                            <span className="font-bold text-rose-600">{info.uncovered_shifts} uncov</span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[10px] text-slategray/70">No shifts</span>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>
        </>
      )}

      {/* Single Selected Date Modal */}
      {selectedDate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Duty Roster for ${selectedDate}`}
        >
          <Card className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden bg-white p-0 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy/10 bg-slate-50 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Calendar className="h-4 w-4 text-royal" />
                  <h2 className="text-base font-bold text-navy">
                    Duty Shifts — {formatDateIST(selectedDate)} <span className="font-mono text-xs text-slategray">({selectedDate} IST)</span>
                  </h2>
                  {selectedDate === today && <Badge variant="success">Today (IST)</Badge>}
                </div>
                {Number(dateShiftsQuery.data?.incomingOvernightCount || 0) > 0 && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-indigo-700">
                    <Moon className="h-3.5 w-3.5" />
                    {dateShiftsQuery.data?.incomingOvernightCount} overnight shift(s) from the previous IST duty date cross midnight and finish this morning (attributed to their start duty date).
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {can("rosters", "create") && (
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!builderClientId && clientId) setBuilderClientId(clientId);
                      if (!builderSiteId && siteId) setBuilderSiteId(siteId);
                      setGroups([{ ...createEmptyShiftGroup(selectedDate, selectedDate, "08:00", "20:00"), recurring: false }]);
                      setShowBuilder(true);
                      closeDateModal();
                    }}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add Shift on {selectedDate}
                  </Button>
                )}
                <Button size="icon" variant="ghost" onClick={closeDateModal} aria-label="Close modal">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Modal Tabs: All Shifts | Day Shift | Night Shift */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy/10 px-5 py-2.5">
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant={modalTab === "all" ? "default" : "outline"} onClick={() => setModalTab("all")}>
                  All Shifts ({dateShifts.length})
                </Button>
                <Button size="sm" variant={modalTab === "day" ? "default" : "outline"} onClick={() => setModalTab("day")}>
                  <Sun className="mr-1 h-3.5 w-3.5" /> Day Shift ({dayShifts.length})
                </Button>
                <Button size="sm" variant={modalTab === "night" ? "default" : "outline"} onClick={() => setModalTab("night")}>
                  <Moon className="mr-1 h-3.5 w-3.5" /> Night Shift ({nightShifts.length})
                </Button>
              </div>
              <span className="text-xs text-slategray">
                Showing {visibleModalShifts.length} shift{visibleModalShifts.length === 1 ? "" : "s"}
              </span>
            </div>

            {/* Modal Scrollable Shift Content */}
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {dateShiftsQuery.isLoading ? (
                <ListSkeleton rows={4} />
              ) : dateShiftsQuery.error ? (
                <Card className="border-rose-300 bg-rose-50 p-4 text-xs text-rose-700">
                  {(dateShiftsQuery.error as Error).message}
                </Card>
              ) : visibleModalShifts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-navy/15 p-8 text-center text-sm text-slategray">
                  No shifts match this tab on {selectedDate}.
                </div>
              ) : (
                visibleModalShifts.map((sh: any) => {
                  const canModify = String(sh.shift_date).slice(0, 10) >= today && sh.status === "scheduled";
                  const isEditingThis = editShift?.id === sh.id;
                  const isReplacingThis = replaceShift?.id === sh.id;
                  const isAssigningSupThis = assignSupShift?.id === sh.id;
                  const duration = calcDurationMins(sh.start_time, sh.end_time);

                  return (
                    <div key={sh.id} className="space-y-3 rounded-xl border border-navy/15 bg-white p-4 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          {sh.employee_photo_url ? (
                            <img src={sh.employee_photo_url} alt="" className="h-10 w-10 rounded-full object-cover" />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-navy/10 text-xs font-bold text-navy">
                              {(sh.employee_name || "UN").slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="space-y-1 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-navy">
                                {sh.employee_name || <span className="text-rose-600">UNCOVERED GUARD</span>}
                              </span>
                              {sh.employee_code && <span className="font-mono text-slategray">{sh.employee_code}</span>}
                              <StatusBadge
                                status={dutyStatusVariant(sh.duty_status || sh.status)}
                                label={sh.duty_status_label || sh.status}
                              />
                              {sh.is_overnight && (
                                <Badge variant="warning" className="gap-1">
                                  <Moon className="h-3 w-3" /> Overnight (Ends {sh.ends_on_date} {sh.end_time} IST)
                                </Badge>
                              )}
                            </div>
                            <p className="text-slategray">
                              <b className="text-navy">{sh.client_name}</b> · {sh.site_name} ·{" "}
                              <span className="inline-flex items-center gap-1">
                                <ShieldCheck className="h-3 w-3 text-royal" />
                                Reporting Supervisor: <b className="text-navy">{sh.supervisor_name || "Admin-managed"}</b>
                              </span>
                            </p>
                            <p className="flex flex-wrap items-center gap-2 font-mono text-royal">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" /> {sh.name || "Duty Shift"}: <b>{sh.start_time} – {sh.end_time} IST</b> ({formatMinutesLabel(duration)}{sh.break_minutes ? `, ${sh.break_minutes}m break` : ""})
                              </span>
                              {sh.check_in_at && <span className="text-emerald-700">In: {formatTimeIST(sh.check_in_at)}</span>}
                              {sh.check_out_at && <span className="text-navy">Out: {formatTimeIST(sh.check_out_at)}</span>}
                            </p>
                          </div>
                        </div>

                        {can("rosters", "edit") && canModify && (
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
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
                              Edit Shift
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditShift(null);
                                setAssignSupShift(null);
                                setReplaceShift(sh);
                                setReplaceEmpId("");
                              }}
                            >
                              <RefreshCw className="mr-1 h-3 w-3" /> Replace Guard
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditShift(null);
                                setReplaceShift(null);
                                setAssignSupShift(sh);
                                setAssignSupId(sh.supervisor_id || "");
                                setAssignSupApplyAll(false);
                              }}
                            >
                              <UserCheck className="mr-1 h-3 w-3" /> Assign Supervisor
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-rose-600"
                              onClick={() => cancelShiftMut.mutate(sh.id)}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}
                      </div>

                      {isEditingThis && (
                        <div className="space-y-2 rounded-lg border border-royal/30 bg-royal/5 p-3 text-xs">
                          <div className="flex items-center justify-between font-bold text-navy">
                            <span>Edit Shift — {sh.employee_name || "Uncovered"} ({sh.shift_date})</span>
                            <Button size="sm" variant="ghost" onClick={() => setEditShift(null)}>Close</Button>
                          </div>
                          <div className="grid gap-2 md:grid-cols-5">
                            <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Shift Name" className="bg-white md:col-span-2" />
                            <Input type="time" value={editStart} onChange={(e) => setEditStart(e.target.value)} className="bg-white" />
                            <Input type="time" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} className="bg-white" />
                            <Input type="number" min={0} value={editBreak} onChange={(e) => setEditBreak(Number(e.target.value || 0))} placeholder="Break min" className="bg-white" />
                          </div>
                          <Input value={editInst} onChange={(e) => setEditInst(e.target.value)} placeholder="Duty instructions" className="bg-white" />
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="outline" onClick={() => setEditShift(null)}>Cancel</Button>
                            <Button size="sm" disabled={editShiftMut.isPending} onClick={() => editShiftMut.mutate()}>Save Shift Changes</Button>
                          </div>
                        </div>
                      )}

                      {isReplacingThis && (
                        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
                          <div className="flex items-center justify-between font-bold text-navy">
                            <span>Replace Guard on {sh.start_time}–{sh.end_time} Shift</span>
                            <Button size="sm" variant="ghost" onClick={() => setReplaceShift(null)}>Close</Button>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <select
                              className="h-9 min-w-[240px] flex-1 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                              value={replaceEmpId}
                              onChange={(e) => setReplaceEmpId(e.target.value)}
                            >
                              <option value="">Select replacement guard deployed at {sh.site_name} *</option>
                              {(replaceEligibleQuery.data?.employees || [])
                                .filter((e: any) => !e.is_supervisor && e.id !== sh.employee_id && e.already_assigned)
                                .map((e: any) => (
                                  <option key={e.id} value={e.id}>
                                    {e.full_name} ({e.employee_code}) — {e.designation}
                                  </option>
                                ))}
                            </select>
                            <Button size="sm" disabled={!replaceEmpId || replaceGuardMut.isPending} onClick={() => replaceGuardMut.mutate()}>
                              Confirm Replacement
                            </Button>
                          </div>
                        </div>
                      )}

                      {isAssigningSupThis && (
                        <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3 text-xs">
                          <div className="flex items-center justify-between font-bold text-navy">
                            <span>Assign Reporting Supervisor — {sh.employee_name || "Shift"} @ {sh.site_name}</span>
                            <Button size="sm" variant="ghost" onClick={() => setAssignSupShift(null)}>Close</Button>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              className="h-9 min-w-[240px] flex-1 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                              value={assignSupId}
                              onChange={(e) => setAssignSupId(e.target.value)}
                            >
                              <option value="">Admin-Managed (No Reporting Supervisor)</option>
                              {supervisorDirectory.map((sup) => (
                                <option key={sup.id} value={sup.id}>
                                  {sup.full_name} ({sup.employee_code})
                                </option>
                              ))}
                            </select>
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
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      )}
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
