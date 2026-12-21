import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Calendar, CheckCircle2, Moon, Plus, RefreshCw, Users, X } from "lucide-react";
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
import { todayIST } from "@/lib/utils";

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

function formatWeeklyOffSummary(raw: unknown): string {
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : Array.isArray(raw) ? raw : [];
    if (!Array.isArray(arr) || arr.length === 0 || arr.length >= 7) return "None";
    const labels: Record<number, string> = { 0: "Sun", 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat" };
    return [1, 2, 3, 4, 5, 6, 0].filter((d) => !arr.includes(d)).map((d) => labels[d]).join(", ") || "None";
  } catch {
    return "None";
  }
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
  const [employeeId, setEmployeeId] = useState("");
  const [viewMode, setViewMode] = useState<"daily" | "weekly" | "monthly" | "all">("weekly");
  const [rosterTab, setRosterTab] = useState<"roster" | "pending">("roster");
  const [presentationMode, setPresentationMode] = useState<"grouped" | "occurrences">("grouped");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [focusDate, setFocusDate] = useState(() => todayIST());

  const [showBuilder, setShowBuilder] = useState(searchParams.get("assign") === "1");
  const [builderClientId, setBuilderClientId] = useState(searchParams.get("clientId") || "");
  const [builderContractId, setBuilderContractId] = useState(searchParams.get("contractId") || "");
  const [builderSiteId, setBuilderSiteId] = useState(searchParams.get("siteId") || "");
  const [reportingSupervisorId, setReportingSupervisorId] = useState("");
  const [groups, setGroups] = useState<ShiftGroupDraft[]>([]);
  const bulkKeyRef = useRef<string>(crypto.randomUUID());

  const [editShift, setEditShift] = useState<any | null>(null);
  const [editName, setEditName] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editBreak, setEditBreak] = useState(0);
  const [editInst, setEditInst] = useState("");

  const [replaceShift, setReplaceShift] = useState<any | null>(null);
  const [replaceEmpId, setReplaceEmpId] = useState("");

  const dateRange = useMemo(() => {
    if (viewMode === "all") return { from: "", to: "" };
    const base = new Date(`${focusDate}T00:00:00Z`);
    if (viewMode === "daily") return { from: focusDate, to: focusDate };
    if (viewMode === "weekly") {
      const end = new Date(base.getTime() + 6 * 86400000).toISOString().slice(0, 10);
      return { from: focusDate, to: end };
    }
    const startMonth = `${focusDate.slice(0, 7)}-01`;
    const endMonthDate = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    return { from: startMonth, to: endMonthDate };
  }, [viewMode, focusDate]);

  const { data: clientsData } = useQuery({
    queryKey: ["roster-clients-filter"],
    queryFn: () => api<{ clients: any[] }>("/clients/admin"),
  });
  const { data: sitesData } = useQuery({
    queryKey: ["roster-sites-filter"],
    queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites"),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["roster-shifts", clientId, siteId, supervisorId, employeeId, dateRange.from, dateRange.to, searchQuery, page, pageSize],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (clientId) qs.set("clientId", clientId);
      if (siteId) qs.set("siteId", siteId);
      if (supervisorId) qs.set("supervisorId", supervisorId);
      if (employeeId) qs.set("employeeId", employeeId);
      if (dateRange.from) qs.set("from", dateRange.from);
      if (dateRange.to) qs.set("to", dateRange.to);
      if (searchQuery.trim()) qs.set("search", searchQuery.trim());
      qs.set("page", String(page));
      qs.set("pageSize", String(pageSize));
      return api<{
        shifts: any[];
        shiftGroups?: any[];
        pendingDeployments: any[];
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
    const defStart = cStart > today ? cStart : today <= cEnd ? today : cStart;
    setGroups((prev) => (prev.length ? prev : [createEmptyShiftGroup(defStart, cEnd, "06:00", "14:00")]));
  }, [builderCtx, builderContractId, builderSiteId]);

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
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["roster-shifts"] }),
          qc.invalidateQueries({ queryKey: ["roster-builder-ctx"] }),
          qc.invalidateQueries({ queryKey: ["roster-builder-eligible"] }),
          qc.invalidateQueries({ queryKey: ["admin-clients"] }),
          qc.invalidateQueries({ queryKey: ["admin-client-detail"] }),
          qc.invalidateQueries({ queryKey: ["deployment-plans"] }),
        ]);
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
      void qc.invalidateQueries({ queryKey: ["roster-shifts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelShiftMut = useMutation({
    mutationFn: (shiftId: string) => api(`/rosters/shifts/${shiftId}/cancel`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Shift cancelled (historical records preserved)");
      void qc.invalidateQueries({ queryKey: ["roster-shifts"] });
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
      void qc.invalidateQueries({ queryKey: ["roster-shifts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const shifts = useMemo(() => data?.shifts ?? [], [data?.shifts]);
  const shiftGroupsSummary = data?.shiftGroups ?? [];
  const rosterPagination = data?.pagination;
  const pendingDeployments = data?.pendingDeployments ?? [];

  // Group shifts by Client · Site · Date · Shift Interval · Supervisor
  const groupedBlocks = useMemo(() => {
    const map = new Map<string, { key: string; meta: any; items: any[] }>();
    for (const sh of shifts) {
      const k = `${sh.client_id}|${sh.site_id}|${sh.shift_date}|${sh.start_time}|${sh.end_time}|${sh.supervisor_id || "admin"}`;
      const existing = map.get(k);
      if (existing) {
        existing.items.push(sh);
      } else {
        map.set(k, { key: k, meta: sh, items: [sh] });
      }
    }
    return Array.from(map.values());
  }, [shifts]);

  const supervisorFilterOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const sh of shifts) {
      if (sh.supervisor_id && sh.supervisor_name) m.set(sh.supervisor_id, sh.supervisor_name);
    }
    return Array.from(m.entries());
  }, [shifts]);

  const employeeFilterOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const sh of shifts) {
      if (sh.employee_id && sh.employee_name) m.set(sh.employee_id, `${sh.employee_name} (${sh.employee_code})`);
    }
    return Array.from(m.entries());
  }, [shifts]);

  const today = todayIST();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Duty Roster & Shifts"
        description="Consolidated duty schedule grouped by client, site, date, shift interval and supervisor."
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

      {/* Filters & View Mode Bar */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant={rosterTab === "roster" ? "default" : "outline"}
              onClick={() => setRosterTab("roster")}
            >
              Scheduled Roster ({rosterPagination?.total ?? shifts.length})
            </Button>
            <Button
              size="sm"
              variant={rosterTab === "pending" ? "default" : "outline"}
              onClick={() => setRosterTab("pending")}
            >
              Pending Shift Assignments ({pendingDeployments.length})
            </Button>
            {rosterTab === "roster" && (
              <>
                <Button
                  size="sm"
                  variant={presentationMode === "grouped" ? "default" : "outline"}
                  onClick={() => setPresentationMode("grouped")}
                >
                  Grouped Schedules ({shiftGroupsSummary.length})
                </Button>
                <Button
                  size="sm"
                  variant={presentationMode === "occurrences" ? "default" : "outline"}
                  onClick={() => setPresentationMode("occurrences")}
                >
                  Daily Occurrences
                </Button>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["daily", "weekly", "monthly", "all"] as const).map((vm) => (
              <Button key={vm} size="sm" variant={viewMode === vm ? "default" : "outline"} onClick={() => { setViewMode(vm); setPage(1); }}>
                {vm.charAt(0).toUpperCase() + vm.slice(1)}
              </Button>
            ))}
            <Input type="date" className="h-9 w-40" value={focusDate} onChange={(e) => { setFocusDate(e.target.value); setPage(1); }} />
          </div>
        </div>

        <div className="grid gap-2 md:grid-cols-6">
          <Input
            className="h-9"
            placeholder="Search employee, site, shift..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
          />
          <select
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setSiteId("");
              setPage(1);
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
            onChange={(e) => { setSiteId(e.target.value); setPage(1); }}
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
            onChange={(e) => { setSupervisorId(e.target.value); setPage(1); }}
          >
            <option value="">All Supervisors</option>
            <option value="admin_managed">Admin-Managed Only</option>
            {supervisorFilterOptions.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
          <select
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
            value={employeeId}
            onChange={(e) => { setEmployeeId(e.target.value); setPage(1); }}
          >
            <option value="">All Employees</option>
            {employeeFilterOptions.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setClientId("");
              setSiteId("");
              setSupervisorId("");
              setEmployeeId("");
              setSearchQuery("");
              setFocusDate(todayIST());
              setViewMode("weekly");
              setPage(1);
            }}
          >
            Clear Filters
          </Button>
        </div>
      </Card>

      {editShift && (
        <Card className="space-y-3 border-royal/30 bg-royal/5 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-navy">
              Edit Future Shift — {editShift.employee_name} @ {editShift.site_name} ({editShift.shift_date})
            </h3>
            <Button size="sm" variant="ghost" onClick={() => setEditShift(null)}>Close</Button>
          </div>
          <div className="grid gap-3 md:grid-cols-5">
            <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Shift Name" className="md:col-span-2 bg-white" />
            <Input type="time" value={editStart} onChange={(e) => setEditStart(e.target.value)} className="bg-white" />
            <Input type="time" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} className="bg-white" />
            <Input type="number" min={0} value={editBreak} onChange={(e) => setEditBreak(Number(e.target.value || 0))} placeholder="Break min" className="bg-white" />
          </div>
          <Input value={editInst} onChange={(e) => setEditInst(e.target.value)} placeholder="Duty instructions" className="bg-white" />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditShift(null)}>Cancel</Button>
            <Button size="sm" disabled={editShiftMut.isPending} onClick={() => editShiftMut.mutate()}>Save Shift Changes</Button>
          </div>
        </Card>
      )}

      {replaceShift && (
        <Card className="space-y-3 border-amber-300 bg-amber-50 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-navy">
              Replace Guard on Shift — {replaceShift.shift_date} ({replaceShift.start_time}–{replaceShift.end_time}) @ {replaceShift.site_name}
            </h3>
            <Button size="sm" variant="ghost" onClick={() => setReplaceShift(null)}>Close</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              className="h-10 min-w-[260px] flex-1 rounded-lg border border-navy/15 bg-white px-3 text-sm"
              value={replaceEmpId}
              onChange={(e) => setReplaceEmpId(e.target.value)}
            >
              <option value="">Select replacement guard at this site *</option>
              {(replaceEligibleQuery.data?.employees || [])
                .filter((e) => e.id !== replaceShift.employee_id)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.employee_code}) — {e.designation}
                  </option>
                ))}
            </select>
            <Button disabled={!replaceEmpId || replaceGuardMut.isPending} onClick={() => replaceGuardMut.mutate()}>
              Confirm Guard Replacement
            </Button>
          </div>
        </Card>
      )}

      {rosterTab === "pending" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-slate-50 text-xs uppercase text-slategray">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Client / Site</th>
                <th className="px-4 py-3">Supervisor</th>
                <th className="px-4 py-3">Assignment Dates</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {pendingDeployments.map((p: any) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-navy">{p.full_name}</p>
                    <p className="font-mono text-xs text-slategray">{p.employee_code} · {p.designation}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-medium text-navy">{p.client_name}</p>
                    <p className="text-slategray">{p.site_name}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">{p.supervisor_name || "Admin-managed"}</td>
                  <td className="px-4 py-3 font-mono text-xs">{String(p.start_date).slice(0, 10)} → {p.end_date ? String(p.end_date).slice(0, 10) : "Ongoing"}</td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status="warning"
                      label={p.shift_delegated_to_supervisor ? "Delegated to Supervisor" : "Pending Shift Assignment"}
                    />
                  </td>
                  <td className="px-4 py-3">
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
                  </td>
                </tr>
              ))}
              {pendingDeployments.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slategray">
                    All assigned employees currently have scheduled shifts.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {rosterTab === "roster" && (
        isLoading ? (
          <ListSkeleton rows={5} />
        ) : error ? (
          <Card className="border-rose-300 bg-rose-50 p-4 text-rose-700">{(error as Error).message}</Card>
        ) : presentationMode === "grouped" && shiftGroupsSummary.length > 0 ? (
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 bg-slate-50 text-xs uppercase text-slategray">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Client &amp; Site</th>
                  <th className="px-4 py-3">Shift Timing</th>
                  <th className="px-4 py-3">Effective Period</th>
                  <th className="px-4 py-3">Occurrences</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {shiftGroupsSummary.map((g: any, idx: number) => (
                  <tr key={`${g.group_key}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy">{g.employee_name || "Uncovered"}</p>
                      <p className="font-mono text-xs text-slategray">{g.employee_code || "—"} {g.designation ? `· ${g.designation}` : ""}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-navy">{g.client_name}</p>
                      <p className="text-slategray">{g.site_name} · Sup: {g.supervisor_name || "Admin"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy">{g.shift_name || `${g.start_time}–${g.end_time}`}</p>
                      <div className="flex items-center gap-1.5 font-mono text-xs text-royal">
                        <span>{g.start_time}–{g.end_time}</span>
                        {g.is_overnight && <Badge variant="warning">Overnight</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slategray">
                      {g.effective_start_date} → {g.effective_end_date}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <Badge variant="default">{g.occurrence_count} shifts</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (g.employee_id) setEmployeeId(g.employee_id);
                          setPresentationMode("occurrences");
                          setPage(1);
                        }}
                      >
                        View Shifts
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : groupedBlocks.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slategray">
            No scheduled shifts found for the selected filters. Click <b>Add Shift</b> above to create shift groups.
          </Card>
        ) : (
          <div className="space-y-4">
            {groupedBlocks.map(({ key, meta, items }) => {
              const duration = calcDurationMins(meta.start_time, meta.end_time);
              const overnight = Boolean(meta.is_overnight);
              const weeklyOff = formatWeeklyOffSummary(meta.working_days);
              return (
                <Card key={key} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-navy/10 pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="default" className="gap-1">
                          <Calendar className="h-3 w-3" /> {meta.shift_date}
                        </Badge>
                        <span className="text-sm font-bold text-navy">
                          {meta.name || `${meta.start_time}–${meta.end_time}`}
                        </span>
                        <span className="font-mono text-xs font-semibold text-royal">
                          {meta.start_time} – {meta.end_time}
                        </span>
                        {overnight && (
                          <Badge variant="warning" className="gap-1">
                            <Moon className="h-3 w-3" /> Overnight
                          </Badge>
                        )}
                        <span className="text-xs text-slategray">
                          ({formatMinutesLabel(duration)}{meta.break_minutes ? `, ${meta.break_minutes}m break` : ""})
                        </span>
                      </div>
                      <p className="text-xs text-slategray">
                        Client: <b className="text-navy">{meta.client_name}</b> · Site: <b className="text-navy">{meta.site_name}</b> ·
                        Supervisor: <b className="text-navy">{meta.supervisor_name || "Admin-managed"}</b> ·
                        Weekly Off: <b className="text-navy">{weeklyOff}</b>
                        {meta.effective_start_date && (
                          <> · Effective: <span className="font-mono">{meta.effective_start_date} → {meta.effective_end_date || meta.effective_start_date}</span></>
                        )}
                      </p>
                    </div>
                    <Badge variant="success" className="gap-1">
                      <Users className="h-3 w-3" /> {items.length} Employee{items.length > 1 ? "s" : ""}
                    </Badge>
                  </div>

                  <div className="divide-y divide-navy/10">
                    {items.map((sh) => {
                      const canModify = String(sh.shift_date).slice(0, 10) >= today && sh.status === "scheduled";
                      return (
                        <div key={sh.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                          <div className="flex items-center gap-2.5">
                            {sh.employee_photo_url ? (
                              <img src={sh.employee_photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                            ) : (
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-navy/10 text-[11px] font-bold text-navy">
                                {(sh.employee_name || "UN").slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <p className="font-semibold text-navy">
                                {sh.employee_name || <span className="text-rose-600">UNCOVERED</span>}
                                {sh.employee_code && <span className="ml-1.5 font-mono text-slategray">{sh.employee_code}</span>}
                              </p>
                              <p className="text-slategray">{sh.designation || "Guard"}{sh.instructions ? ` · ${sh.instructions}` : ""}</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={sh.uncovered ? "warning" : sh.status} label={sh.uncovered ? "Uncovered" : sh.status} />
                            {can("rosters", "edit") && canModify && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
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
                                    setReplaceShift(sh);
                                    setReplaceEmpId("");
                                  }}
                                >
                                  <RefreshCw className="mr-1 h-3 w-3" /> Replace Guard
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-rose-600"
                                  onClick={() => cancelShiftMut.mutate(sh.id)}
                                >
                                  Cancel
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              );
            })}
            {rosterPagination && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy/10 bg-slate-50 px-4 py-2.5 text-xs text-slategray">
                <span>
                  Showing {rosterPagination.total === 0 ? 0 : (rosterPagination.page - 1) * rosterPagination.pageSize + 1}–{Math.min(rosterPagination.total, rosterPagination.page * rosterPagination.pageSize)} of {rosterPagination.total} shifts
                </span>
                <div className="flex items-center gap-2">
                  <select
                    className="h-7 rounded border border-navy/15 bg-white px-1.5 text-xs"
                    value={pageSize}
                    onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  >
                    {[10, 25, 50, 100].map((sz) => (
                      <option key={sz} value={sz}>{sz} / page</option>
                    ))}
                  </select>
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
                  <Button size="sm" variant="outline" disabled={!rosterPagination.hasMore} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </div>
        )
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
