import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Search, ShieldCheck, Users, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  createEmptyShiftGroup,
  DynamicShiftBuilder,
  type ShiftBuilderEmployee,
  type ShiftGroupDraft,
} from "@/components/admin/DynamicShiftBuilder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useSubmissionLock } from "@/lib/submission-lock";

type EligibleEmployee = {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  status: string;
  verification_status: string;
  training_status: string;
  availability_status?: string;
  photo_url?: string | null;
  active_assignments?: number;
  existing_client?: string | null;
  existing_site?: string | null;
  existing_duty_timing?: string | null;
  already_assigned?: boolean | number;
  on_leave_today?: boolean | number;
};

export function ManpowerWizard({
  clientId,
  initialContractId = "",
  initialSiteId = "",
  onClose,
}: {
  clientId: string;
  initialContractId?: string;
  initialSiteId?: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { locked: submitting, run: runSubmit } = useSubmissionLock();
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const [step, setStep] = useState<1 | 2>(1);
  const [contractId, setContractId] = useState(initialContractId);
  const [siteId, setSiteId] = useState(initialSiteId);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [withSupervisor, setWithSupervisor] = useState(true);
  const [supervisorIds, setSupervisorIds] = useState<string[]>([]);
  const [guardIds, setGuardIds] = useState<string[]>([]);
  const [supervisorAssignments, setSupervisorAssignments] = useState<Record<string, string>>({});

  const [guardSearch, setGuardSearch] = useState("");
  const [supervisorSearch, setSupervisorSearch] = useState("");
  const [step1Error, setStep1Error] = useState<string | null>(null);

  const [assignmentMode, setAssignmentMode] = useState<"now" | "delegate" | "later">("now");
  const [groups, setGroups] = useState<ShiftGroupDraft[]>([]);

  // Reset idempotency key whenever assignment payload meaningfully changes
  useEffect(() => {
    idempotencyKeyRef.current = crypto.randomUUID();
  }, [contractId, siteId, startDate, endDate, guardIds, supervisorIds, assignmentMode, groups, supervisorAssignments]);

  const contextQuery = useQuery({
    queryKey: ["manpower-context", clientId, contractId, siteId],
    queryFn: () =>
      api<any>(
        `/deployments/wizard/context?clientId=${encodeURIComponent(clientId)}${
          contractId ? `&contractId=${encodeURIComponent(contractId)}` : ""
        }${siteId ? `&siteId=${encodeURIComponent(siteId)}` : ""}`,
      ),
  });
  const context = contextQuery.data;

  useEffect(() => {
    if (!context?.contract) return;
    const c = context.contract;
    const cStart = String(c.start_date || "").slice(0, 10);
    const cEnd = String(c.end_date || "").slice(0, 10);
    if (!contractId) setContractId(c.id);
    if (!siteId && context.selectedSiteId) setSiteId(context.selectedSiteId);
    const today = new Date().toISOString().slice(0, 10);
    if (!startDate) setStartDate(cStart > today ? cStart : today <= cEnd ? today : cStart);
    if (!endDate) setEndDate(cEnd);
    if (context.supervisorRequired) setWithSupervisor(true);
  }, [context, contractId, siteId, startDate, endDate]);

  useEffect(() => {
    if (startDate && endDate) {
      setGroups((prev) =>
        prev.length > 0
          ? prev.map((g) => ({
              ...g,
              effectiveStart: g.effectiveStart || startDate,
              effectiveEnd: g.effectiveEnd || endDate,
            }))
          : [createEmptyShiftGroup(startDate, endDate, "06:00", "14:00")],
      );
    }
  }, [startDate, endDate]);

  const guardsQuery = useQuery({
    queryKey: ["eligible-guards", contractId, siteId, guardSearch],
    enabled: Boolean(contractId && siteId),
    queryFn: () =>
      api<{ employees: EligibleEmployee[] }>(
        `/deployments/wizard/eligible?contractId=${encodeURIComponent(contractId)}&siteId=${encodeURIComponent(
          siteId,
        )}&type=guard&search=${encodeURIComponent(guardSearch)}`,
      ),
  });

  const supervisorsQuery = useQuery({
    queryKey: ["eligible-supervisors", contractId, siteId, supervisorSearch],
    enabled: Boolean(contractId && siteId),
    queryFn: () =>
      api<{ employees: EligibleEmployee[] }>(
        `/deployments/wizard/eligible?contractId=${encodeURIComponent(contractId)}&siteId=${encodeURIComponent(
          siteId,
        )}&type=supervisor&search=${encodeURIComponent(supervisorSearch)}`,
      ),
  });

  const guards = guardsQuery.data?.employees ?? [];
  const supervisors = supervisorsQuery.data?.employees ?? [];

  // Keep a cache of selected employee details even when search filter changes
  const [empCache, setEmpCache] = useState<Record<string, EligibleEmployee>>({});
  useEffect(() => {
    const next: Record<string, EligibleEmployee> = {};
    for (const e of [...guards, ...supervisors]) next[e.id] = e;
    if (Object.keys(next).length > 0) {
      setEmpCache((prev) => ({ ...prev, ...next }));
    }
  }, [guards, supervisors]);

  const selectedSite = useMemo(
    () => (context?.sites || []).find((s: any) => s.id === siteId),
    [context?.sites, siteId],
  );

  const existingSiteSupervisors = useMemo(
    () =>
      (context?.existingManpower || []).filter((d: any) =>
        String(d.designation || "").toUpperCase().includes("SUPERVISOR"),
      ),
    [context?.existingManpower],
  );

  const assignedSupervisorIds = useMemo(() => new Set<string>(context?.assignedSupervisorIds ?? []), [context]);
  const newSupervisorCount = supervisorIds.filter(id => !assignedSupervisorIds.has(id)).length;

  const availableSupervisorPool = useMemo(() => {
    const map = new Map<string, { id: string; full_name: string; employee_code: string }>();
    const siteSup = context?.siteSupervisor;
    if (siteSup) map.set(siteSup.id, siteSup);
    for (const s of existingSiteSupervisors) {
      map.set(s.employee_id, { id: s.employee_id, full_name: s.full_name, employee_code: s.employee_code });
    }
    for (const sid of supervisorIds) {
      const emp = empCache[sid];
      if (emp) map.set(emp.id, { id: emp.id, full_name: emp.full_name, employee_code: emp.employee_code });
    }
    return Array.from(map.values());
  }, [existingSiteSupervisors, supervisorIds, empCache, context?.siteSupervisor]);

  // Auto-map guards when exactly 1 supervisor is in the pool and withSupervisor is true
  useEffect(() => {
    if (!withSupervisor) {
      setSupervisorAssignments({});
      return;
    }
    const defaultId = supervisorIds.length === 1 ? supervisorIds[0] : context?.siteSupervisor?.id;
    if (defaultId || availableSupervisorPool.length === 1) {
      const onlySupId = defaultId || availableSupervisorPool[0].id;
      setSupervisorAssignments((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const gid of guardIds) {
          if (!availableSupervisorPool.some(s => s.id === next[gid])) {
            if (next[gid] === onlySupId) continue;
            next[gid] = onlySupId;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [withSupervisor, availableSupervisorPool, guardIds, supervisorIds, context?.siteSupervisor]);

  const remainingGuardVacanciesAfterSelection = useMemo(() => {
    const req = Number(context?.requiredGuards ?? 0);
    if (req <= 0) return null;
    return Math.max(0, Number(context?.remainingGuardVacancies ?? 0) - guardIds.length);
  }, [context?.requiredGuards, context?.remainingGuardVacancies, guardIds.length]);

  const remainingSupVacanciesAfterSelection = useMemo(() => {
    const req = Number(context?.requiredSupervisors ?? 0);
    if (req <= 0) return null;
    return Math.max(0, Number(context?.remainingSupervisorVacancies ?? 0) - newSupervisorCount);
  }, [context?.requiredSupervisors, context?.remainingSupervisorVacancies, newSupervisorCount]);

  function validateStep1(): boolean {
    setStep1Error(null);
    if (!contractId || !siteId) {
      setStep1Error("Select an active contract and site.");
      return false;
    }
    if (!guardIds.length && !supervisorIds.length) {
      setStep1Error("Select at least one guard or supervisor to assign.");
      return false;
    }
    const cStart = String(context?.contract?.start_date || "").slice(0, 10);
    const cEnd = String(context?.contract?.end_date || "").slice(0, 10);
    if (!startDate || !endDate || startDate < cStart || endDate > cEnd || startDate > endDate) {
      setStep1Error(`Assignment dates must be within the active contract period (${cStart} to ${cEnd}).`);
      return false;
    }
    if (context?.requiredGuards > 0 && guardIds.length > Number(context.remainingGuardVacancies ?? 0)) {
      setStep1Error(`Cannot exceed remaining guard vacancies (${context.remainingGuardVacancies}).`);
      return false;
    }
    if (context?.requiredSupervisors > 0 && newSupervisorCount > Number(context.remainingSupervisorVacancies ?? 0)) {
      setStep1Error(`Cannot exceed remaining supervisor vacancies (${context.remainingSupervisorVacancies}).`);
      return false;
    }
    if (context?.supervisorRequired && availableSupervisorPool.length === 0) {
      setStep1Error("This contract requires at least one supervisor.");
      return false;
    }
    if (withSupervisor && availableSupervisorPool.length > 1 && guardIds.some((gid) => !supervisorAssignments[gid])) {
      setStep1Error("Assign each selected guard to their supervising field supervisor (or switch to Without Supervisor).");
      return false;
    }
    return true;
  }

  const builderGuards: ShiftBuilderEmployee[] = useMemo(
    () =>
      guardIds.map((gid) => {
        const emp = empCache[gid];
        const supId = withSupervisor ? supervisorAssignments[gid] : null;
        const supName = supId ? availableSupervisorPool.find((s) => s.id === supId)?.full_name : null;
        return {
          id: gid,
          employee_code: emp?.employee_code || gid,
          full_name: emp?.full_name || gid,
          designation: emp?.designation || "Security Guard",
          photo_url: emp?.photo_url,
          site_name: selectedSite?.name,
          supervisor_id: supId || null,
          supervisor_name: supName || (withSupervisor ? null : "Admin-managed"),
          existing_duty_timing: emp?.existing_duty_timing,
          is_supervisor: false,
        };
      }),
    [guardIds, empCache, withSupervisor, supervisorAssignments, availableSupervisorPool, selectedSite?.name],
  );

  const builderSupervisors: ShiftBuilderEmployee[] = useMemo(
    () =>
      supervisorIds.map((sid) => {
        const emp = empCache[sid];
        return {
          id: sid,
          employee_code: emp?.employee_code || sid,
          full_name: emp?.full_name || sid,
          designation: emp?.designation || "Field Supervisor",
          photo_url: emp?.photo_url,
          site_name: selectedSite?.name,
          existing_duty_timing: emp?.existing_duty_timing,
          is_supervisor: true,
        };
      }),
    [supervisorIds, empCache, selectedSite?.name],
  );

  const step2Stats = useMemo(() => {
    const scheduled = new Set(groups.flatMap((g) => [...g.employeeIds, ...g.supervisorIds]));
    const guardsScheduled = guardIds.filter((gid) => scheduled.has(gid)).length;
    const supsScheduled = supervisorIds.filter((sid) => scheduled.has(sid)).length;
    return {
      guardsScheduled,
      guardsPending: guardIds.length - guardsScheduled,
      supsScheduled,
    };
  }, [groups, guardIds, supervisorIds]);

  async function confirm() {
    await runSubmit(async () => {
      try {
        const res = await api<any>("/deployments/wizard/assign", {
          method: "POST",
          json: {
            contractId,
            siteId,
            guardIds,
            supervisorIds: withSupervisor ? supervisorIds : [],
            withSupervisor,
            supervisorAssignments: withSupervisor ? supervisorAssignments : {},
            startDate,
            endDate,
            idempotencyKey: idempotencyKeyRef.current,
            assignmentMode,
            groups:
              assignmentMode === "now"
                ? groups.map((g) => ({
                    name: g.name || `${g.startTime}–${g.endTime}`,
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
                  }))
                : [],
          },
        });

        await Promise.all([
          qc.invalidateQueries({ queryKey: ["admin-client-detail"] }),
          qc.invalidateQueries({ queryKey: ["admin-clients"] }),
          qc.invalidateQueries({ queryKey: ["roster-shifts"] }),
          qc.invalidateQueries({ queryKey: ["deployment-assignments"] }),
        ]);

        if (res?.notificationDelivery?.failedCount > 0) {
          toast.warning(
            `Assignments saved, but ${res.notificationDelivery.failedCount} notification(s) failed to deliver.`,
          );
        } else {
          toast.success(
            assignmentMode === "now" && (res?.shiftIds?.length ?? 0) > 0
              ? "Manpower assigned and all shifts scheduled"
              : "Manpower assigned with Pending Shift Assignment status",
          );
        }

        if (assignmentMode === "now" && (res?.shiftIds?.length ?? 0) > 0) {
          navigate(
            `/app/admin/duty/roster?clientId=${encodeURIComponent(
              context?.clientId || clientId,
            )}&siteId=${encodeURIComponent(siteId)}&contractId=${encodeURIComponent(contractId)}`,
          );
        } else {
          onClose();
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Assignment failed");
      }
    });
  }

  function renderEmployeePicker(
    title: string,
    selected: string[],
    setSelected: (ids: string[]) => void,
    list: EligibleEmployee[],
    search: string,
    setSearch: (v: string) => void,
    maxAllowed: number | null,
  ) {
    const reusable = (id: string) => list === supervisors && assignedSupervisorIds.has(id);
    const used = selected.filter(id => !reusable(id)).length;
    const eligibleList = list.filter(e => !e.already_assigned || reusable(e.id));
    const toggle = (empId: string) => {
      if (selected.includes(empId)) {
        setSelected(selected.filter((x) => x !== empId));
      } else {
        if (maxAllowed !== null && !reusable(empId) && used >= maxAllowed) {
          toast.error(`Contract vacancy limit reached (${maxAllowed})`);
          return;
        }
        setSelected([...selected, empId]);
      }
    };

    return (
      <div className="space-y-2 rounded-xl border border-navy/10 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-navy">
              {title} ({selected.length} selected)
            </p>
            {maxAllowed !== null && (
              <p className="text-xs text-slategray">Remaining vacancies available: {Math.max(0, maxAllowed - used)}</p>
            )}
          </div>
          <div className="flex gap-1.5">
            {eligibleList.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  let slots = maxAllowed === null ? Infinity : maxAllowed - used;
                  const merged = [...selected];
                  for (const { id } of eligibleList) {
                    if (merged.includes(id)) continue;
                    if (reusable(id)) merged.push(id);
                    else if (slots > 0) { merged.push(id); slots--; }
                  }
                  setSelected(merged);
                }}
              >
                Select All Eligible
              </Button>
            )}
            {selected.length > 0 && (
              <Button type="button" size="sm" variant="ghost" className="text-rose-600" onClick={() => setSelected([])}>
                Clear
              </Button>
            )}
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slategray" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by employee name or ID..."
            className="pl-8"
          />
        </div>

        <div className="max-h-56 overflow-y-auto rounded-lg border border-navy/10 divide-y divide-navy/5">
          {list.map((e) => {
            const checked = selected.includes(e.id);
            const disabled = Boolean(e.already_assigned) && !reusable(e.id);
            return (
              <label
                key={e.id}
                className={`flex items-center gap-3 px-3 py-2 text-xs ${
                  disabled ? "cursor-not-allowed bg-slate-50 opacity-60" : "cursor-pointer hover:bg-navy/5"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(e.id)}
                  className="h-4 w-4 shrink-0"
                />
                {e.photo_url ? (
                  <img src={e.photo_url} className="h-9 w-9 shrink-0 rounded-full object-cover" alt="" />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy/10 text-navy">
                    <Users className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-navy">{e.full_name}</span>
                    <span className="font-mono text-[11px] text-slategray">{e.employee_code}</span>
                    <Badge variant="default">{e.designation}</Badge>
                  </div>
                  <p className="truncate text-[11px] text-slategray">
                    Status: {e.status} · Availability: {e.on_leave_today ? "On Leave" : e.availability_status || "Available"}
                    {e.existing_client ? ` · Assigned: ${e.existing_client}${e.existing_site ? ` (${e.existing_site})` : ""}` : ""}
                    {e.existing_duty_timing ? ` · Timing: ${e.existing_duty_timing}` : ""}
                  </p>
                </div>
                <Badge variant={disabled ? "warning" : checked ? "success" : "default"}>
                  {disabled ? "Already Assigned" : checked ? "Selected" : "Eligible"}
                </Badge>
              </label>
            );
          })}
          {!list.length && <p className="p-4 text-center text-xs text-slategray">No eligible employees found.</p>}
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {selected.map((id) => {
              const e = empCache[id] || list.find((x) => x.id === id);
              return (
                <span key={id} className="inline-flex items-center gap-1 rounded-full bg-navy/10 px-2.5 py-1 text-xs font-medium text-navy">
                  {e?.full_name || id}
                  <button
                    type="button"
                    aria-label={`Remove ${e?.full_name || id}`}
                    className="ml-1 text-slategray hover:text-rose-600"
                    onClick={() => setSelected(selected.filter((x) => x !== id))}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/40 p-3 sm:p-6">
      <Card className="w-full max-w-5xl border-navy/15 bg-white p-0 shadow-2xl">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-navy/10 bg-white px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="default">Step {step} of 2</Badge>
              <span className="text-xs font-medium text-slategray">
                {step === 1 ? "Manpower Selection" : "Dynamic Duty Shift Assignment"}
              </span>
            </div>
            <h2 className="mt-1 text-lg font-bold text-navy">
              {context?.clientName || "Client"}{" "}
              {context?.clientCode && <span className="font-mono text-xs text-slategray">({context.clientCode})</span>}
            </h2>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close wizard" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="space-y-5 p-5">
          {step === 1 && (
            <>
              {/* Auto-populated Contract & Site Info */}
              <div className="grid gap-3 rounded-xl border border-navy/10 bg-slate-50/70 p-4 md:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-semibold text-navy">
                  Active Contract *
                  <select
                    className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                    value={contractId}
                    onChange={(e) => {
                      setContractId(e.target.value);
                      setStartDate("");
                      setEndDate("");
                    }}
                  >
                    {(context?.contracts ?? (context?.contract ? [context.contract] : [])).map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.contract_code} · {c.status} ({String(c.start_date).slice(0, 10)} → {String(c.end_date).slice(0, 10)})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs font-semibold text-navy">
                  Site *
                  <select
                    className="mt-1 h-9 w-full rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                    value={siteId}
                    onChange={(e) => setSiteId(e.target.value)}
                  >
                    {(context?.sites ?? []).map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.city})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs font-semibold text-navy">
                  Assignment Start Date *
                  <Input
                    type="date"
                    className="mt-1 h-9 bg-white"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    min={context?.contract?.start_date?.slice(0, 10)}
                    max={endDate || context?.contract?.end_date?.slice(0, 10)}
                  />
                </label>

                <label className="text-xs font-semibold text-navy">
                  Assignment End Date *
                  <Input
                    type="date"
                    className="mt-1 h-9 bg-white"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    min={startDate || context?.contract?.start_date?.slice(0, 10)}
                    max={context?.contract?.end_date?.slice(0, 10)}
                  />
                </label>

                {selectedSite && (
                  <p className="text-xs text-slategray md:col-span-2 lg:col-span-4">
                    Site Address: <b className="text-navy">{selectedSite.address}, {selectedSite.city}, {selectedSite.state}</b>
                    {context?.contract && (
                      <> · Contract Period: <b className="text-navy">{String(context.contract.start_date).slice(0, 10)} → {String(context.contract.end_date).slice(0, 10)}</b></>
                    )}
                  </p>
                )}
              </div>

              {/* Manpower Overview */}
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-navy/5 p-3.5 text-sm md:grid-cols-6">
                <div><p className="text-[11px] text-slategray">Required Guards</p><p className="text-base font-bold text-navy">{context?.requiredGuards ?? 0}</p></div>
                <div><p className="text-[11px] text-slategray">Assigned Guards</p><p className="text-base font-bold text-navy">{context?.assignedGuards ?? 0}</p></div>
                <div><p className="text-[11px] text-slategray">Guard Vacancies</p><p className="text-base font-bold text-royal">{context?.remainingGuardVacancies ?? 0}</p></div>
                <div><p className="text-[11px] text-slategray">Required Supervisors</p><p className="text-base font-bold text-navy">{context?.requiredSupervisors ?? 0}</p></div>
                <div><p className="text-[11px] text-slategray">Assigned Supervisors</p><p className="text-base font-bold text-navy">{context?.assignedSupervisors ?? 0}</p></div>
                <div><p className="text-[11px] text-slategray">Supervisor Vacancies</p><p className="text-base font-bold text-royal">{context?.remainingSupervisorVacancies ?? 0}</p></div>
              </div>

              {/* Deployment Type (Supervisor Optional unless contract requires) */}
              <div className="space-y-3 rounded-xl border border-navy/10 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-navy">1. Reporting Supervisor Assignment (Oversight Only)</p>
                    <p className="text-xs text-slategray">
                      {context?.supervisorRequired
                        ? "This contract requires reporting supervisor coverage. Reporting oversight does not schedule the supervisor for guard duty hours."
                        : "Optional reporting oversight: one supervisor can oversee guards across Day & Night shifts without being counted as working 24h personal duty. Personal supervisor shifts are scheduled separately in Step 2."}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={withSupervisor ? "default" : "outline"}
                      onClick={() => setWithSupervisor(true)}
                    >
                      With Supervisor
                    </Button>
                    {!context?.supervisorRequired && (
                      <Button
                        type="button"
                        size="sm"
                        variant={!withSupervisor ? "default" : "outline"}
                        onClick={() => {
                          setWithSupervisor(false);
                          setSupervisorIds([]);
                        }}
                      >
                        Without Supervisor (Admin-Managed)
                      </Button>
                    )}
                  </div>
                </div>

                {withSupervisor &&
                  renderEmployeePicker(
                    "Select Supervisor(s)",
                    supervisorIds,
                    setSupervisorIds,
                    supervisors,
                    supervisorSearch,
                    setSupervisorSearch,
                    context?.requiredSupervisors > 0 ? Number(context?.remainingSupervisorVacancies ?? 0) : null,
                  )}
              </div>

              {/* Guard Picker */}
              {renderEmployeePicker(
                "Select Guards",
                guardIds,
                setGuardIds,
                guards,
                guardSearch,
                setGuardSearch,
                context?.requiredGuards > 0 ? Number(context?.remainingGuardVacancies ?? 0) : null,
              )}

              {/* Guard-to-Supervisor Grouping when multiple supervisors exist */}
              {withSupervisor && availableSupervisorPool.length > 1 && guardIds.length > 0 && (
                <Card className="space-y-3 border-navy/15 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-navy">Group Guards Under Respective Supervisors</p>
                      <p className="text-xs text-slategray">Assign each guard to their reporting supervisor (guards are not auto-assigned to all supervisors).</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {availableSupervisorPool.map((sup) => (
                        <Button
                          key={sup.id}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const next: Record<string, string> = {};
                            for (const gid of guardIds) next[gid] = sup.id;
                            setSupervisorAssignments(next);
                          }}
                        >
                          Assign All to {sup.full_name.split(" ")[0]}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    {guardIds.map((gid) => {
                      const g = empCache[gid];
                      return (
                        <div key={gid} className="flex items-center justify-between gap-2 rounded-lg border border-navy/10 bg-white px-3 py-2 text-xs">
                          <span className="truncate font-medium text-navy">
                            {g?.full_name || gid} <span className="font-mono text-slategray">({g?.employee_code})</span>
                          </span>
                          <select
                            className="h-8 rounded border border-navy/15 px-2 text-xs"
                            value={supervisorAssignments[gid] || ""}
                            onChange={(e) => setSupervisorAssignments((prev) => ({ ...prev, [gid]: e.target.value }))}
                          >
                            <option value="">Select supervisor *</option>
                            {availableSupervisorPool.map((sup) => (
                              <option key={sup.id} value={sup.id}>
                                {sup.full_name} ({sup.employee_code})
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              {step1Error && (
                <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{step1Error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-navy/10 pt-4">
                <div className="text-xs text-slategray">
                  Selected: <b className="text-navy">{guardIds.length}</b> guard(s) ·{" "}
                  <b className="text-navy">{supervisorIds.length}</b> supervisor(s)
                  {remainingGuardVacanciesAfterSelection !== null && (
                    <> · Remaining guard vacancies: <b className="text-royal">{remainingGuardVacanciesAfterSelection}</b></>
                  )}
                  {remainingSupVacanciesAfterSelection !== null && (
                    <> · Supervisor vacancies: <b className="text-royal">{remainingSupVacanciesAfterSelection}</b></>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      if (validateStep1()) setStep(2);
                    }}
                  >
                    Next — Assign Duty Shifts
                  </Button>
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              {/* Step 2 Context Header */}
              <div className="grid gap-3 rounded-xl border border-navy/10 bg-slate-50/70 p-4 text-xs md:grid-cols-6">
                <div className="md:col-span-2">
                  <p className="text-slategray">Client · Contract · Site</p>
                  <p className="mt-0.5 font-semibold text-navy">
                    {context?.clientName} · {context?.contract?.contract_code} · {selectedSite?.name}
                  </p>
                  <p className="text-slategray">
                    Supervision:{" "}
                    <b className="text-navy">
                      {!withSupervisor || availableSupervisorPool.length === 0
                        ? "Admin-Managed"
                        : availableSupervisorPool.map((s) => s.full_name).join(", ")}
                    </b>
                  </p>
                </div>
                <div>
                  <p className="text-slategray">Selected Guards</p>
                  <p className="mt-0.5 text-base font-bold text-navy">{guardIds.length}</p>
                </div>
                <div>
                  <p className="text-slategray">Guards Scheduled / Pending</p>
                  <p className="mt-0.5 text-base font-bold text-emerald-700">
                    {step2Stats.guardsScheduled} / <span className="text-amber-600">{step2Stats.guardsPending}</span>
                  </p>
                </div>
                <div>
                  <p className="text-slategray">Selected Supervisors</p>
                  <p className="mt-0.5 text-base font-bold text-navy">{supervisorIds.length}</p>
                </div>
                <div>
                  <p className="text-slategray">Supervisors on personal duty</p>
                  <p className="mt-0.5 text-base font-bold text-emerald-700">
                    {step2Stats.supsScheduled}
                  </p>
                </div>
              </div>

              {/* Shift Assignment Responsibility */}
              <div className="grid gap-2 sm:grid-cols-3">
                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs ${
                    assignmentMode === "now" ? "border-royal bg-royal/5" : "border-navy/15"
                  }`}
                >
                  <input
                    type="radio"
                    checked={assignmentMode === "now"}
                    onChange={() => setAssignmentMode("now")}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-semibold text-navy">Assign shifts now</p>
                    <p className="text-slategray">Create one or multiple independent shift groups below.</p>
                  </div>
                </label>

                {withSupervisor && availableSupervisorPool.length > 0 && (
                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs ${
                      assignmentMode === "delegate" ? "border-royal bg-royal/5" : "border-navy/15"
                    }`}
                  >
                    <input
                      type="radio"
                      checked={assignmentMode === "delegate"}
                      onChange={() => setAssignmentMode("delegate")}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="font-semibold text-navy">Delegate to supervisor</p>
                      <p className="text-slategray">Selected supervisor assigns guard shifts from Supervisor Portal.</p>
                    </div>
                  </label>
                )}

                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs ${
                    assignmentMode === "later" ? "border-royal bg-royal/5" : "border-navy/15"
                  }`}
                >
                  <input
                    type="radio"
                    checked={assignmentMode === "later"}
                    onChange={() => setAssignmentMode("later")}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-semibold text-navy">Assign shifts later</p>
                    <p className="text-slategray">Save manpower with Pending Shift Assignment status.</p>
                  </div>
                </label>
              </div>

              {assignmentMode === "now" ? (
                <DynamicShiftBuilder
                  groups={groups}
                  onChange={setGroups}
                  guards={builderGuards}
                  reporting={{
                    name: withSupervisor
                      ? context?.siteSupervisor?.full_name || availableSupervisorPool.find(s => s.id === supervisorIds[0])?.full_name || "Not assigned"
                      : "Admin-managed",
                    source: withSupervisor && context?.siteSupervisor ? "Inherited from site" : "Deployment",
                    useGuardAssignments: true,
                  }}
                  supervisors={builderSupervisors}
                  allowSupervisorScheduling={true}
                  minDate={startDate}
                  maxDate={endDate}
                  defaultStart={startDate}
                  defaultEnd={endDate}
                />
              ) : (
                <Card className="flex items-center gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <ShieldCheck className="h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold">
                      {assignmentMode === "delegate"
                        ? "Shift assignment will be delegated to the selected supervisor(s)."
                        : "Manpower will be saved with Pending Shift Assignment status."}
                    </p>
                    <p className="text-xs text-amber-800">
                      Administrators can still create or adjust shifts anytime from Client Details or Duty Roster.
                    </p>
                  </div>
                </Card>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-navy/10 pt-4">
                <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={submitting}>
                  Back
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
                    Cancel
                  </Button>
                  <Button type="button" disabled={submitting} isLoading={submitting} onClick={confirm}>
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                    Confirm Assignment & Save All Shifts
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
