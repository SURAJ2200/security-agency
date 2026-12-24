import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api, getToken } from "@/lib/api";
import {
  AlertTriangle,
  Archive,
  BookmarkPlus,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FlaskConical,
  GitCompare,
  History,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";

type TabId = "simulator" | "workflow" | "results" | "history";

type QaModalState =
  | null
  | { kind: "reset_run"; targetRunId: string; startNew: boolean }
  | { kind: "remove_run"; targetRunId: string; status: string; title: string }
  | { kind: "reset_all_active" }
  | { kind: "clear_all_history" }
  | { kind: "safe_cleanup" }
  | { kind: "prepare_test_data" }
  | { kind: "save_scenario"; name: string; description: string }
  | { kind: "reject_payroll"; reason: string };

type ScenarioType =
  | "normal"
  | "late_check_in"
  | "early_checkout"
  | "late_and_early"
  | "late_checkout"
  | "overtime"
  | "absent"
  | "missing_check_in"
  | "missing_checkout"
  | "weekly_off"
  | "holiday"
  | "approved_leave"
  | "half_day_leave"
  | "manual_attendance"
  | "attendance_correction"
  | "invalid_location"
  | "invalid_qr"
  | "duplicate_attendance"
  | "overnight"
  | "guard_replacement"
  | "flagged_attendance"
  | "shift_cancelled"
  | "shift_overlap";

type CellConfig = {
  employeeId: string;
  shiftId: string;
  dutyDate: string;
  scenarioType: ScenarioType;
  customCheckInDate?: string;
  customCheckInTime?: string;
  customCheckOutDate?: string;
  customCheckOutTime?: string;
  lateMinutes?: number;
  earlyCheckoutMinutes?: number;
  overtimeMinutes?: number;
  overtimeApproved?: boolean;
  breakMinutesOverride?: number;
  salaryAdjustmentAmount?: number;
  salaryAdjustmentType?: "bonus" | "allowance" | "deduction" | "penalty";
  replacementEmployeeId?: string;
  remarks?: string;
  holidayType?: "paid" | "unpaid";
  correctionOutTime?: string;
  approveCorrection?: boolean;
};

const SCENARIO_OPTIONS: Array<{ value: ScenarioType; label: string; short: string; tone: string }> = [
  { value: "normal", label: "Present (On-time)", short: "P", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { value: "late_check_in", label: "Late Check-in", short: "L", tone: "bg-amber-50 text-amber-700 border-amber-200" },
  { value: "early_checkout", label: "Early Check-out", short: "EC", tone: "bg-orange-50 text-orange-700 border-orange-200" },
  { value: "late_and_early", label: "Late Check-in + Early Out", short: "L+EC", tone: "bg-orange-100 text-orange-800 border-orange-300" },
  { value: "late_checkout", label: "Late Check-out (Unapproved OT)", short: "LC", tone: "bg-sky-50 text-sky-700 border-sky-200" },
  { value: "overtime", label: "Approved Overtime", short: "OT", tone: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { value: "absent", label: "Full Absence", short: "A", tone: "bg-red-50 text-red-700 border-red-200" },
  { value: "missing_check_in", label: "Missing Check-in", short: "M-CI", tone: "bg-rose-50 text-rose-700 border-rose-200" },
  { value: "missing_checkout", label: "Missing Check-out", short: "M-CO", tone: "bg-rose-50 text-rose-700 border-rose-200" },
  { value: "weekly_off", label: "Weekly Off", short: "WO", tone: "bg-slate-100 text-slate-700 border-slate-300" },
  { value: "holiday", label: "Holiday", short: "HOL", tone: "bg-teal-50 text-teal-700 border-teal-200" },
  { value: "approved_leave", label: "Approved Leave", short: "LV", tone: "bg-blue-50 text-blue-700 border-blue-200" },
  { value: "half_day_leave", label: "Half-Day Leave", short: "HL", tone: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  { value: "manual_attendance", label: "Manual Attendance", short: "MAN", tone: "bg-purple-50 text-purple-700 border-purple-200" },
  { value: "attendance_correction", label: "Attendance Correction", short: "COR", tone: "bg-violet-50 text-violet-700 border-violet-200" },
  { value: "invalid_location", label: "Invalid Location (Geofence)", short: "GEO!", tone: "bg-red-100 text-red-800 border-red-300" },
  { value: "invalid_qr", label: "Invalid QR Token", short: "QR!", tone: "bg-red-100 text-red-800 border-red-300" },
  { value: "duplicate_attendance", label: "Duplicate Attendance", short: "DUP!", tone: "bg-amber-100 text-amber-800 border-amber-300" },
  { value: "overnight", label: "Overnight Duty", short: "ON", tone: "bg-indigo-100 text-indigo-800 border-indigo-300" },
  { value: "guard_replacement", label: "Guard Replacement", short: "REP", tone: "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200" },
  { value: "flagged_attendance", label: "Flagged Attendance (Weak GPS)", short: "FLG", tone: "bg-yellow-50 text-yellow-800 border-yellow-300" },
  { value: "shift_cancelled", label: "Cancelled Shift", short: "CAN", tone: "bg-slate-200 text-slate-800 border-slate-300" },
  { value: "shift_overlap", label: "Shift Overlap Conflict", short: "OVL!", tone: "bg-red-100 text-red-800 border-red-300" },
];

const WORKFLOW_STEPS = [
  { key: "generate_attendance", order: 1, label: "Generate Attendance" },
  { key: "verify_attendance", order: 2, label: "Verify Attendance" },
  { key: "run_morning_automation", order: 3, label: "Run Morning Cron (09:30 IST)" },
  { key: "run_night_automation", order: 4, label: "Run Night Cron (23:30 IST)" },
  { key: "recalculate_timesheets", order: 5, label: "Recalculate Daily Timesheets" },
  { key: "monthly_aggregation", order: 6, label: "Monthly Attendance Summary" },
  { key: "check_readiness", order: 7, label: "Check Payroll Readiness" },
  { key: "finalize_attendance", order: 8, label: "Finalize Attendance" },
  { key: "generate_payroll", order: 9, label: "Generate Draft Payroll" },
  { key: "review_payroll", order: 10, label: "Review Payroll" },
  { key: "approve_payroll", order: 11, label: "Approve Payroll" },
  { key: "simulate_payment", order: 12, label: "Simulate Salary Disbursement" },
  { key: "generate_payslips", order: 13, label: "Generate Payslips" },
] as const;

const PORTAL_SHORTCUTS = [
  { label: "Admin Duty Shifts", to: "/app/admin/duty/roster" },
  { label: "Admin Attendance", to: "/app/admin/attendance" },
  { label: "Supervisor My Guards", to: "/app/supervisor/guards" },
  { label: "Supervisor Verification", to: "/app/supervisor/attendance" },
  { label: "Employee My Duty", to: "/app/employee/duty" },
  { label: "Employee Attendance History", to: "/app/employee/attendance" },
  { label: "Client Workforce", to: "/app/client/guards" },
  { label: "Client Attendance", to: "/app/client/attendance" },
  { label: "Daily Timesheets", to: "/app/admin/timesheets/daily" },
  { label: "Monthly Attendance", to: "/app/admin/timesheets/monthly" },
  { label: "Payroll Console", to: "/app/admin/payroll" },
  { label: "Employee Payslips", to: "/app/employee/salary" },
];

function todayIst(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function addDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function monthRange(dateStr: string): { from: string; to: string } {
  const [y, m] = dateStr.slice(0, 7).split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${y}-${String(m).padStart(2, "0")}-01`,
    to: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`,
  };
}

function formatIstShort(iso?: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return "—";
  return dt.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function scenarioBadge(type: ScenarioType) {
  return SCENARIO_OPTIONS.find((s) => s.value === type) || SCENARIO_OPTIONS[0];
}

export function QaTestingLabPage() {
  const [activeTab, setActiveTab] = useState<TabId>("simulator");
  const [clientId, setClientId] = useState("");
  const [siteId, setSiteId] = useState("");
  const [contractId, setContractId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [shiftType, setShiftType] = useState<"all" | "day" | "night">("all");
  const [fromDate, setFromDate] = useState(() => todayIst());
  const [toDate, setToDate] = useState(() => addDays(todayIst(), 5));
  const [virtualClockAt, setVirtualClockAt] = useState(() => `${addDays(todayIst(), 5)}T23:30:00+05:30`);

  const [qaRunId, setQaRunId] = useState<string>("");
  const [activeRun, setActiveRun] = useState<any>(null);
  const [cellConfigs, setCellConfigs] = useState<Record<string, CellConfig>>({});
  const [selectedEmployees, setSelectedEmployees] = useState<Record<string, boolean>>({});
  const [selectedDates, setSelectedDates] = useState<Record<string, boolean>>({});
  const [editingCellKey, setEditingCellKey] = useState<string | null>(null);
  const [bulkScenario, setBulkScenario] = useState<ScenarioType>("normal");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [resetPreview, setResetPreview] = useState<any>(null);
  const [resetResult, setResetResult] = useState<any>(null);
  const [resetError, setResetError] = useState<{ title: string; message: string } | null>(null);
  const [historySubTab, setHistorySubTab] = useState<"active" | "archived">("active");
  const [modalState, setModalState] = useState<QaModalState>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [suiteReports, setSuiteReports] = useState<any[] | null>(null);
  const [preparePreview, setPreparePreview] = useState<any>(null);
  const [prepareCustomSalary, setPrepareCustomSalary] = useState<Record<string, { basicSalary: number; hra: number; overtimeHourlyRate: number }>>({});
  const [cleanupPreview, setCleanupPreview] = useState<any>(null);
  const [showPreflightDetails, setShowPreflightDetails] = useState(false);

  const [verifyActorId, setVerifyActorId] = useState("");
  const [verifyMode, setVerifyMode] = useState<"admin" | "supervisor">("admin");
  const [verifyTargetId, setVerifyTargetId] = useState("");
  const [verifyTargetKind, setVerifyTargetKind] = useState<"attendance" | "correction" | "overtime">("attendance");
  const [verifyRemarks, setVerifyRemarks] = useState("");
  const [verifyOutcomeMsg, setVerifyOutcomeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [compareRunA, setCompareRunA] = useState("");
  const [compareRunB, setCompareRunB] = useState("");
  const [compareData, setCompareData] = useState<any>(null);
  const [previewMode, setPreviewMode] = useState<"attendance" | "timesheet" | "payroll">("attendance");

  const { data: statusData, isLoading: statusLoading } = useQuery({
    queryKey: ["qa-lab-status-page"],
    queryFn: () =>
      api<{ enabled: boolean; roleAllowed: boolean; databaseName?: string; serverAddr?: string; reason?: string }>(
        "/admin/qa-lab/status",
      ),
    retry: false,
  });

  const { data: matrixData, refetch: refetchMatrix, isFetching: matrixLoading } = useQuery({
    queryKey: ["qa-lab-matrix", clientId, siteId, contractId, employeeId, shiftType, fromDate, toDate, qaRunId],
    queryFn: () => {
      const sp = new URLSearchParams({ fromDate, toDate, shiftType });
      if (clientId) sp.set("clientId", clientId);
      if (siteId) sp.set("siteId", siteId);
      if (contractId) sp.set("contractId", contractId);
      if (employeeId) sp.set("employeeId", employeeId);
      if (qaRunId) sp.set("qaRunId", qaRunId);
      return api<any>(`/admin/qa-lab/matrix?${sp.toString()}`);
    },
    enabled: Boolean(statusData?.enabled),
  });

  const { data: historyData, refetch: refetchHistory } = useQuery({
    queryKey: ["qa-lab-history"],
    queryFn: () =>
      api<{ activeRuns?: any[]; archivedRuns?: any[]; runs: any[]; savedScenarios: any[] }>("/admin/qa-lab/history"),
    enabled: Boolean(statusData?.enabled),
  });

  const { data: actorsData } = useQuery({
    queryKey: ["qa-lab-actors", qaRunId],
    queryFn: () => api<{ actors: any[] }>(`/admin/qa-lab/runs/${qaRunId || "current"}/actors`),
    enabled: Boolean(statusData?.enabled),
  });

  const { data: preflightResp, refetch: refetchPreflight, isFetching: preflightLoading } = useQuery({
    queryKey: ["qa-lab-preflight", clientId, siteId, contractId, fromDate, toDate, qaRunId],
    queryFn: () => {
      const sp = new URLSearchParams({ fromDate, toDate });
      if (clientId) sp.set("clientId", clientId);
      if (siteId) sp.set("siteId", siteId);
      if (contractId) sp.set("contractId", contractId);
      if (qaRunId) sp.set("qaRunId", qaRunId);
      return api<{ ok: boolean; preflight: any }>(`/admin/qa-lab/preflight?${sp.toString()}`);
    },
    enabled: Boolean(statusData?.enabled),
  });
  const preflight = preflightResp?.preflight;

  useEffect(() => {
    if (!matrixData?.rows) return;
    setCellConfigs((prev) => {
      const next = { ...prev };
      for (const row of matrixData.rows) {
        for (const d of matrixData.dates || []) {
          for (const slot of row.cells?.[d] || []) {
            const k = `${row.employeeId}:${slot.shiftId}:${slot.dutyDate}`;
            if (!next[k]) {
              next[k] = slot.config || {
                employeeId: row.employeeId,
                shiftId: slot.shiftId,
                dutyDate: slot.dutyDate,
                scenarioType: slot.scenarioType || "normal",
              };
            }
          }
        }
      }
      return next;
    });
  }, [matrixData]);

  // Human-readable employee name lookup map so tables NEVER render raw employee IDs
  const empMetaMap = useMemo(() => {
    const map = new Map<string, { name: string; code: string; shiftMeta?: Map<string, any> }>();
    for (const e of matrixData?.employees || []) {
      map.set(e.id, { name: e.full_name, code: e.employee_code || "" });
    }
    for (const row of matrixData?.rows || []) {
      map.set(row.employeeId, { name: row.employeeName, code: row.employeeCode || "" });
    }
    return map;
  }, [matrixData]);

  const slotMetaMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const row of matrixData?.rows || []) {
      for (const d of matrixData?.dates || []) {
        for (const s of row.cells?.[d] || []) {
          map.set(`${row.employeeId}:${s.shiftId}:${s.dutyDate}`, s);
        }
      }
    }
    return map;
  }, [matrixData]);

  const applyPreset = (preset: "1d" | "7d" | "15d" | "1m") => {
    const base = fromDate || todayIst();
    if (preset === "1d") {
      setToDate(base);
      setVirtualClockAt(`${base}T23:30:00+05:30`);
    } else if (preset === "7d") {
      const t = addDays(base, 6);
      setToDate(t);
      setVirtualClockAt(`${t}T23:30:00+05:30`);
    } else if (preset === "15d") {
      const t = addDays(base, 14);
      setToDate(t);
      setVirtualClockAt(`${t}T23:30:00+05:30`);
    } else {
      const mr = monthRange(base);
      setFromDate(mr.from);
      setToDate(mr.to);
      setVirtualClockAt(`${mr.to}T23:30:00+05:30`);
    }
  };

  const handleShiftClock = async (mode: "next_day" | "week_end" | "month_end" | "past_shift") => {
    const curDate = virtualClockAt.slice(0, 10) || toDate;
    let nextClock = virtualClockAt;
    if (mode === "next_day") nextClock = `${addDays(curDate, 1)}T09:30:00+05:30`;
    else if (mode === "week_end") nextClock = `${addDays(fromDate, 6)}T23:30:00+05:30`;
    else if (mode === "month_end") {
      const mr = monthRange(fromDate);
      nextClock = `${addDays(mr.to, 1)}T09:30:00+05:30`;
    } else if (mode === "past_shift") nextClock = `${toDate}T23:55:00+05:30`;
    setVirtualClockAt(nextClock);
    if (qaRunId) {
      await api(`/admin/qa-lab/runs/${qaRunId}/clock`, { method: "POST", json: { virtualClockAt: nextClock } }).catch(() => null);
    }
    toast.success("Virtual Clock Updated", nextClock);
  };

  const activeCellsList = useMemo(() => {
    if (!matrixData?.rows) return [];
    const list: CellConfig[] = [];
    for (const row of matrixData.rows) {
      for (const d of matrixData.dates || []) {
        for (const slot of row.cells?.[d] || []) {
          const k = `${row.employeeId}:${slot.shiftId}:${slot.dutyDate}`;
          if (cellConfigs[k]) list.push(cellConfigs[k]);
        }
      }
    }
    return list;
  }, [cellConfigs, matrixData]);

  const applyBulkScenario = (target: "all_present" | "selected_present" | "selected_absent" | "selected_custom" | "clear_selected") => {
    if (!matrixData?.rows) return;
    const anyEmpSel = Object.values(selectedEmployees).some(Boolean);
    const anyDateSel = Object.values(selectedDates).some(Boolean);

    setCellConfigs((prev) => {
      const next = { ...prev };
      for (const row of matrixData.rows) {
        if (target !== "all_present" && anyEmpSel && !selectedEmployees[row.employeeId]) continue;
        for (const d of matrixData.dates || []) {
          if (target !== "all_present" && anyDateSel && !selectedDates[d]) continue;
          for (const slot of row.cells?.[d] || []) {
            const k = `${row.employeeId}:${slot.shiftId}:${slot.dutyDate}`;
            const scenarioType: ScenarioType =
              target === "all_present" || target === "selected_present" || target === "clear_selected"
                ? "normal"
                : target === "selected_absent"
                  ? "absent"
                  : bulkScenario;
            next[k] = {
              employeeId: row.employeeId,
              shiftId: slot.shiftId,
              dutyDate: slot.dutyDate,
              scenarioType,
            };
          }
        }
      }
      return next;
    });
    toast.success("Matrix Scenarios Updated", "Ready for execution.");
  };

  const ensureQaRunCreated = async (): Promise<string | null> => {
    if (activeCellsList.length === 0) {
      toast.error("No Assigned Shifts Found", "Select a client/period with assigned shifts first.");
      return null;
    }
    const targetId = activeRun?.status === "reset" ? undefined : qaRunId || undefined;
    const res = await api<{ run: any }>("/admin/qa-lab/runs", {
      method: "POST",
      json: {
        qaRunId: targetId,
        clientId: clientId || undefined,
        siteId: siteId || undefined,
        contractId: contractId || undefined,
        periodFrom: fromDate,
        periodTo: toDate,
        shiftFilter: shiftType,
        virtualClockAt,
        scenarios: activeCellsList,
      },
    });
    setQaRunId(res.run.id);
    setActiveRun(res.run);
    setResetPreview(null);
    await refetchHistory();
    return res.run.id;
  };

  const runSingleStep = async (stepKey: string, extra?: { paymentPercent?: number }) => {
    setBusyAction(stepKey);
    try {
      const idToRun = await ensureQaRunCreated();
      if (!idToRun) return;
      const res = await api<{ ok: boolean; stepOutcome: any; run: any }>(`/admin/qa-lab/runs/${idToRun}/step`, {
        method: "POST",
        timeoutMs: 120_000,
        json: { stepKey, virtualClockAt, paymentPercent: extra?.paymentPercent },
      });
      setActiveRun(res.run);
      if (res.stepOutcome?.status === "blocked") {
        toast.warning(res.stepOutcome.label || "Step Blocked", res.stepOutcome.details);
      } else {
        toast.success("Step Executed", res.stepOutcome?.details || "Completed");
      }
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
    } catch (e: any) {
      toast.error("QA Step Failed", e?.message || "Execution error");
    } finally {
      setBusyAction(null);
    }
  };

  const runCompleteFlow = async () => {
    setBusyAction("complete");
    try {
      const idToRun = await ensureQaRunCreated();
      if (!idToRun) return;
      const res = await api<{ ok: boolean; run: any }>(`/admin/qa-lab/runs/${idToRun}/run-complete`, {
        method: "POST",
        timeoutMs: 120_000,
        json: { remarks: "QA verified via complete flow" },
      });
      setActiveRun(res.run);
      const c = res.run?.summary?.counts;
      toast.success(
        "Complete QA Flow Finished",
        c ? `Passed: ${c.passed}, Failed: ${c.failed}, Blocked: ${c.blocked}` : "All 13 workflow steps processed",
      );
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
    } catch (e: any) {
      toast.error("Complete QA Flow Failed", e?.message || "Error running flow");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunAllScenarios = async () => {
    setBusyAction("run_all_scenarios");
    try {
      const res = await api<{ ok: boolean; batchReports: any[] }>("/admin/qa-lab/run-all-scenarios", {
        method: "POST",
        timeoutMs: 120_000,
        json: {
          clientId: clientId || undefined,
          siteId: siteId || undefined,
          periodFrom: fromDate,
          periodTo: toDate,
        },
      });
      setSuiteReports(res.batchReports || []);
      setActiveTab("results");
      toast.success("Run All Scenarios Complete", `${(res.batchReports || []).length} isolated batches executed and reset cleanly.`);
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
    } catch (e: any) {
      toast.error("Run All Scenarios Failed", e?.message || "Error running scenario suite");
    } finally {
      setBusyAction(null);
    }
  };

  const closeModal = () => {
    if (busyAction) return;
    setModalState(null);
    setModalError(null);
  };

  const openResetModal = async (targetRunId: string, startNew = false) => {
    setModalError(null);
    setResetPreview(null);
    setModalState({ kind: "reset_run", targetRunId, startNew });
    setBusyAction("reset_preview");
    try {
      const res = await api<{ preview: any }>(`/admin/qa-lab/runs/${targetRunId}/reset-preview`, { timeoutMs: 60_000 });
      setResetPreview(res.preview);
    } catch (e: any) {
      setModalError(e?.message || "Unable to load reset preview");
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetRun = async (targetRunId?: string) => {
    const rid = targetRunId || qaRunId;
    if (!rid) return;
    setBusyAction("reset");
    setResetError(null);
    setModalError(null);
    try {
      const res = await api<{
        ok: boolean;
        verified?: boolean;
        deletedCounts: Record<string, number>;
        restoredCounts?: Record<string, number>;
        remainingConflictingRecords?: any;
        resetSummary?: any;
      }>(`/admin/qa-lab/runs/${rid}/reset`, {
        method: "POST",
        timeoutMs: 120_000,
      });
      if (!res?.ok || res?.verified !== true) {
        throw new Error("Reset did not return verified cleanup confirmation.");
      }
      setResetPreview(null);
      setModalState(null);
      setResetResult({ actionLabel: `Reset Run ${rid}`, ...res.resetSummary });
      if (rid === qaRunId) {
        setQaRunId("");
        setActiveRun(null);
        setSuiteReports(null);
        setVerifyTargetId("");
        setVerifyOutcomeMsg(null);
      }
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
      toast.success(
        "QA Run Reset Verified",
        `Deleted ${res.resetSummary?.deletedAttendance ?? 0} att, ${res.resetSummary?.deletedTimesheets ?? 0} timesheets, ${res.resetSummary?.deletedPayroll ?? 0} payroll; restored ${res.resetSummary?.restoredShifts ?? 0} shifts.`,
      );
    } catch (e: any) {
      const msg = e?.message || "Unable to reset QA run cleanly";
      setModalError(msg);
      setResetError({ title: `Reset Failed (${rid})`, message: msg });
      toast.error("Reset Failed", msg);
      await refetchHistory();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveRun = async (targetRunId: string) => {
    setBusyAction(`remove_${targetRunId}`);
    setResetError(null);
    setModalError(null);
    try {
      const res = await api<{ ok: boolean; verified?: boolean; resetSummary?: any }>(`/admin/qa-lab/runs/${targetRunId}`, {
        method: "DELETE",
        timeoutMs: 120_000,
      });
      if (!res?.ok || res?.verified !== true) {
        throw new Error("Run removal aborted: cleanup verification failed.");
      }
      setResetPreview(null);
      setModalState(null);
      setResetResult({ actionLabel: `Removed Run ${targetRunId}`, ...res.resetSummary });
      if (targetRunId === qaRunId) {
        setQaRunId("");
        setActiveRun(null);
        setSuiteReports(null);
        setVerifyTargetId("");
        setVerifyOutcomeMsg(null);
      }
      if (compareRunA === targetRunId) setCompareRunA("");
      if (compareRunB === targetRunId) setCompareRunB("");
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
      toast.success("QA Run Removed", `${targetRunId} cleaned & removed from history.`);
    } catch (e: any) {
      const msg = e?.message || "Unable to remove QA run cleanly";
      setModalError(msg);
      setResetError({ title: `Remove Run Failed (${targetRunId})`, message: msg });
      toast.error("Remove Run Failed", msg);
      await refetchHistory();
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetAllActiveRuns = async () => {
    setBusyAction("reset_all");
    setResetError(null);
    setModalError(null);
    try {
      const res = await api<{ ok: boolean; verified?: boolean; resetRunIds?: string[]; resetSummary?: any }>(
        `/admin/qa-lab/history/reset-all`,
        { method: "POST", timeoutMs: 120_000 },
      );
      if (!res?.ok || res?.verified !== true) {
        throw new Error("Reset All did not complete verification.");
      }
      setResetPreview(null);
      setModalState(null);
      setQaRunId("");
      setActiveRun(null);
      setSuiteReports(null);
      setVerifyTargetId("");
      setVerifyOutcomeMsg(null);
      setResetResult({
        actionLabel: `Reset All Active Runs (${res.resetRunIds?.length ?? 0})`,
        ...res.resetSummary,
      });
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
      toast.success("All Active Runs Reset", `Verified reset of ${res.resetRunIds?.length ?? 0} active run(s).`);
    } catch (e: any) {
      const msg = e?.message || "Unable to reset all active QA runs";
      setModalError(msg);
      setResetError({ title: "Reset All Active Runs Failed", message: msg });
      toast.error("Reset All Failed", msg);
      await Promise.all([refetchHistory(), refetchPreflight()]);
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearAllHistory = async () => {
    setBusyAction("clear_all_history");
    setResetError(null);
    setModalError(null);
    try {
      const res = await api<{ ok: boolean; verified?: boolean; deletedHistoryCount?: number; resetSummary?: any }>(
        `/admin/qa-lab/history/clear-all`,
        {
          method: "POST",
          timeoutMs: 120_000,
          json: { confirmClearAll: true },
        },
      );
      if (!res?.ok || res?.verified !== true) {
        throw new Error("Clear All History aborted: operational cleanup could not be verified.");
      }
      setModalState(null);
      setResetPreview(null);
      setQaRunId("");
      setActiveRun(null);
      setSuiteReports(null);
      setCompareRunA("");
      setCompareRunB("");
      setCompareData(null);
      setVerifyTargetId("");
      setVerifyOutcomeMsg(null);
      setResetResult({
        actionLabel: `Cleared All QA History (${res.deletedHistoryCount ?? 0} run(s))`,
        ...res.resetSummary,
      });
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
      toast.success("QA History Cleared", `Safely reset active runs and removed ${res.deletedHistoryCount ?? 0} history record(s).`);
    } catch (e: any) {
      const msg = e?.message || "Unable to clear QA history";
      setModalError(msg);
      setResetError({ title: "Clear All History Failed", message: msg });
      toast.error("Clear History Failed", msg);
      await Promise.all([refetchHistory(), refetchPreflight()]);
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetAndNew = async (targetId?: string) => {
    const rid = targetId || qaRunId;
    if (!rid) return;
    setBusyAction("reset_new");
    setResetError(null);
    setModalError(null);
    try {
      const res = await api<{ ok: boolean; run: any; resetRes?: any }>(`/admin/qa-lab/runs/${rid}/reset-and-new`, {
        method: "POST",
        timeoutMs: 120_000,
      });
      if (!res?.ok || res?.resetRes?.verified !== true) {
        throw new Error("Previous QA run reset verification failed.");
      }
      setModalState(null);
      setResetPreview(null);
      setSuiteReports(null);
      setVerifyTargetId("");
      setVerifyOutcomeMsg(null);
      setResetResult({ actionLabel: `Reset ${rid} & Started New Test`, ...res.resetRes?.resetSummary });
      setQaRunId(res.run.id);
      setActiveRun(res.run);
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
      toast.success("Reset & Started Fresh QA Run", `New Run ID: ${res.run.id}`);
    } catch (e: any) {
      const msg = e?.message || "Unable to reset and start new test";
      setModalError(msg);
      setResetError({ title: `Reset & Start New Failed (${rid})`, message: msg });
      toast.error("Reset & Start New Failed", msg);
      await refetchHistory();
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreparePreview = async () => {
    setBusyAction("prepare_preview");
    setModalError(null);
    try {
      const res = await api<any>("/admin/qa-lab/prepare-test-data", {
        method: "POST",
        timeoutMs: 60_000,
        json: { periodMonth: fromDate.slice(0, 7), previewOnly: true },
      });
      const initCustom: Record<string, { basicSalary: number; hra: number; overtimeHourlyRate: number }> = {};
      for (const s of res.plannedStructures || []) {
        initCustom[s.designation] = {
          basicSalary: Number(s.basicSalary || 18000),
          hra: Number(s.hra || 2500),
          overtimeHourlyRate: Number(s.overtimeHourlyRate || 130),
        };
      }
      setPrepareCustomSalary(initCustom);
      setPreparePreview(res);
      setModalState({ kind: "prepare_test_data" });
    } catch (e: any) {
      toast.error("Prepare Test Data Preview Failed", e?.message || "Error");
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyPrepareData = async () => {
    setBusyAction("prepare_apply");
    setModalError(null);
    try {
      const res = await api<any>("/admin/qa-lab/prepare-test-data", {
        method: "POST",
        timeoutMs: 120_000,
        json: {
          periodMonth: fromDate.slice(0, 7),
          previewOnly: false,
          validatePolicyIfMissing: true,
          defaultsByDesignation: prepareCustomSalary,
        },
      });
      setPreparePreview(null);
      setModalState(null);
      toast.success(
        "Test Data Baseline Prepared",
        `Created ${res.createdStructures?.length || 0} salary structure(s)${res.createdPolicyId ? " & test payroll policy" : ""}.`,
      );
      await refetchPreflight();
    } catch (e: any) {
      const msg = e?.message || "Error";
      setModalError(msg);
      toast.error("Prepare Test Data Failed", msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSafeCleanupPreview = async () => {
    setBusyAction("cleanup_preview");
    setModalError(null);
    try {
      const res = await api<{ preview: any }>(`/admin/qa-lab/cleanup-preview?periodMonth=${encodeURIComponent(fromDate.slice(0, 7))}`, {
        timeoutMs: 60_000,
      });
      setCleanupPreview(res.preview);
      setModalState({ kind: "safe_cleanup" });
    } catch (e: any) {
      toast.error("Safe Cleanup Preview Failed", e?.message || "Error");
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmSafeCleanup = async () => {
    setBusyAction("cleanup_exec");
    setModalError(null);
    try {
      const res = await api<any>("/admin/qa-lab/cleanup-execute", {
        method: "POST",
        timeoutMs: 120_000,
        json: { periodMonth: fromDate.slice(0, 7), confirmCleanup: true, restoreCompletedShifts: true },
      });
      setCleanupPreview(null);
      setModalState(null);
      setResetResult({
        actionLabel: `Safe Cleanup (${fromDate.slice(0, 7)})`,
        deletedAttendance: res.deleted?.attendance || 0,
        deletedTimesheets: (res.deleted?.daily_timesheets || 0) + (res.deleted?.monthly_attendance_summaries || 0),
        deletedPayroll: (res.deleted?.payroll_runs || 0) + (res.deleted?.payslips || 0) + (res.deleted?.salary_payments || 0),
        restoredShifts: res.restoredShifts || 0,
        remainingConflictingRecords: { totalCount: 0, byCategory: {} },
      });
      toast.success(
        "Safe Cleanup Complete",
        `Deleted interfering test attendance (${res.deleted?.attendance || 0}) & restored ${res.restoredShifts || 0} shift(s). Master data & production untouched.`,
      );
      await Promise.all([refetchMatrix(), refetchHistory(), refetchPreflight()]);
    } catch (e: any) {
      const msg = e?.message || "Safe Cleanup failed";
      setModalError(msg);
      toast.error("Safe Cleanup Failed", msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRejectPayroll = () => {
    if (!qaRunId) return;
    setModalError(null);
    setModalState({ kind: "reject_payroll", reason: "QA Verification: Variance mismatch" });
  };

  const handleConfirmRejectPayroll = async (reason: string) => {
    if (!qaRunId || !reason.trim()) {
      setModalError("Rejection reason is required.");
      return;
    }
    setBusyAction("reject_payroll");
    setModalError(null);
    try {
      await api(`/admin/qa-lab/runs/${qaRunId}/reject-payroll`, {
        method: "POST",
        timeoutMs: 60_000,
        json: { reason: reason.trim() },
      });
      const refreshed = await api<{ run: any }>(`/admin/qa-lab/runs/${qaRunId}`);
      setActiveRun(refreshed.run);
      setModalState(null);
      toast.success("Payroll Rejected", reason.trim());
    } catch (e: any) {
      const msg = e?.message || "Cannot reject payroll";
      setModalError(msg);
      toast.error("Reject Payroll Failed", msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyInteractive = async (decision: "approved" | "rejected") => {
    if (!qaRunId || !verifyTargetId) {
      toast.error("Select Target", "Generate a QA run and select a record first.");
      return;
    }
    setBusyAction("verify_action");
    try {
      const res = await api<{ ok: boolean; message?: string; error?: string; run?: any }>(
        `/admin/qa-lab/runs/${qaRunId}/verify-action`,
        {
          method: "POST",
          json: {
            actorUserId: verifyActorId || undefined,
            mode: verifyMode,
            attendanceId: verifyTargetKind === "attendance" ? verifyTargetId : undefined,
            correctionId: verifyTargetKind === "correction" ? verifyTargetId : undefined,
            overtimeId: verifyTargetKind === "overtime" ? verifyTargetId : undefined,
            decision,
            remarks: verifyRemarks,
          },
        },
      );
      if (res.run) setActiveRun(res.run);
      setVerifyOutcomeMsg({ ok: true, text: res.message || `Action ${decision} succeeded` });
      toast.success("Verification Processed", res.message || decision);
    } catch (e: any) {
      setVerifyOutcomeMsg({ ok: false, text: e?.message || "Verification rejected by policy" });
      toast.error("Verification Blocked", e?.message || "Rejected by policy");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveTemplate = () => {
    setModalError(null);
    setModalState({ kind: "save_scenario", name: "", description: "" });
  };

  const handleConfirmSaveTemplate = async (name: string, description: string) => {
    if (!name.trim()) {
      setModalError("Template name is required.");
      return;
    }
    setBusyAction("save_template");
    setModalError(null);
    try {
      await api("/admin/qa-lab/saved-scenarios", {
        method: "POST",
        json: {
          name: name.trim(),
          description: description.trim() || undefined,
          config: { clientId, siteId, contractId, fromDate, toDate, shiftType, scenarios: activeCellsList },
        },
      });
      setModalState(null);
      toast.success("Scenario Template Saved", name.trim());
      await refetchHistory();
    } catch (e: any) {
      const msg = e?.message || "Failed to save scenario template";
      setModalError(msg);
      toast.error("Save Scenario Failed", msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRepeatRun = async (sourceId: string) => {
    const res = await api<{ run: any }>(`/admin/qa-lab/runs/${sourceId}/repeat`, { method: "POST" });
    setQaRunId(res.run.id);
    setActiveRun(res.run);
    setFromDate(res.run.period_from);
    setToDate(res.run.period_to);
    setActiveTab("simulator");
    toast.success("QA Run Cloned", `Created repeatable run ${res.run.id}`);
    refetchHistory();
  };

  const handleCompareRuns = async () => {
    if (!compareRunA || !compareRunB) {
      toast.error("Select Two Runs", "Pick Run A and Run B in QA History to compare results.");
      return;
    }
    const res = await api<any>(`/admin/qa-lab/compare?runA=${encodeURIComponent(compareRunA)}&runB=${encodeURIComponent(compareRunB)}`);
    setCompareData(res);
  };

  const downloadReport = async (format: "csv" | "json") => {
    if (!qaRunId) return;
    const token = getToken();
    const resp = await fetch(`/api/admin/qa-lab/runs/${qaRunId}/report?format=${format}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    if (!resp.ok) {
      toast.error("Download Failed", `HTTP ${resp.status}`);
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qa-report-${qaRunId}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const editingCell = useMemo(() => {
    if (!editingCellKey || !matrixData?.rows) return null;
    const [empId, shiftId, dutyDate] = editingCellKey.split(":");
    const row = matrixData.rows.find((r: any) => r.employeeId === empId);
    const slot = (row?.cells?.[dutyDate] || []).find((c: any) => c.shiftId === shiftId);
    const cfg = cellConfigs[editingCellKey] || { employeeId: empId, shiftId, dutyDate, scenarioType: "normal" as ScenarioType };
    return { empId, shiftId, dutyDate, row, slot, cfg };
  }, [cellConfigs, editingCellKey, matrixData]);

  const exceptionCount = useMemo(
    () => activeCellsList.filter((c) => c.scenarioType !== "normal").length,
    [activeCellsList],
  );

  if (statusLoading) {
    return <div className="p-8 text-xs text-slate-600">Verifying local QA environment & database safety guardrails...</div>;
  }

  if (!statusData?.enabled) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="QA Testing Lab"
          description="Local-only End-to-End Workforce Verification"
          breadcrumbs={[{ label: "Administration", to: "/app/admin/settings/users" }, { label: "QA Testing Lab" }]}
        />
        <Card className="border-red-200 bg-red-50/60 p-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-red-700 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-red-900">QA Testing Lab Disabled / Blocked</h3>
              <p className="mt-1 text-xs text-red-800">{statusData?.reason || "Local QA environment flag or loopback database check failed."}</p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const stepByKey = new Map<string, any>((activeRun?.steps || []).map((s: any) => [s.stepKey, s]));
  const scenariosResult = activeRun?.scenarios || [];
  const evalCounts = activeRun?.summary?.counts || { total: scenariosResult.length, passed: 0, failed: 0, blocked: 0, notTested: scenariosResult.length };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title="QA Testing Lab"
          description="End-to-End Testing: Attendance -> Timesheet -> Payroll"
          breadcrumbs={[{ label: "Administration", to: "/app/admin/settings/users" }, { label: "QA Testing Lab" }]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800">
            <FlaskConical className="h-3.5 w-3.5" /> Local Testing Only • DB: {statusData.databaseName}
          </span>
          {qaRunId && (
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-[#171717]">
              Run: {qaRunId} ({activeRun?.status || "active"})
            </span>
          )}
        </div>
      </div>

      {/* Four Required Tabs (fixed bg-royal active contrast!) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          {([
            { id: "simulator", label: "Attendance Simulator", icon: Calendar },
            { id: "workflow", label: "Workflow Execution", icon: Play },
            { id: "results", label: "Test Results", icon: CheckCircle2 },
            { id: "history", label: "QA History", icon: History },
          ] as const).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-royal text-white shadow-xs"
                    : "border border-slate-200 bg-white text-[#171717] hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
        <Button
          size="sm"
          variant="dark"
          className="h-8 text-xs whitespace-nowrap"
          isLoading={busyAction === "run_all_scenarios"}
          onClick={handleRunAllScenarios}
        >
          <Sparkles className="mr-1.5 h-3.5 w-3.5" /> Run All Scenarios (Auto-Reset)
        </Button>
      </div>

      {/* Reset Verification Error Banner */}
      {resetError && (
        <Card className="border-red-300 bg-red-50/70 p-3.5">
          <div className="flex items-start justify-between gap-3 text-xs text-red-900">
            <div>
              <div className="font-bold">{resetError.title}</div>
              <div className="mt-0.5">{resetError.message}</div>
            </div>
            <button type="button" className="text-red-700 font-bold" onClick={() => setResetError(null)}>
              ×
            </button>
          </div>
        </Card>
      )}

      {/* Actual Verified Reset Results Banner */}
      {resetResult && (
        <Card className="border-emerald-300 bg-emerald-50/60 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3 text-xs text-[#171717]">
            <div>
              <div className="font-bold text-emerald-900">
                {resetResult.actionLabel} — Database Cleanup Verified
              </div>
              <div className="mt-1 flex flex-wrap gap-3 text-[11px]">
                <span>Deleted attendance records: <strong>{resetResult.deletedAttendance ?? 0}</strong></span>
                <span>Deleted timesheets: <strong>{resetResult.deletedTimesheets ?? 0}</strong></span>
                <span>Deleted payroll records: <strong>{resetResult.deletedPayroll ?? 0}</strong></span>
                <span>Restored shifts: <strong>{resetResult.restoredShifts ?? 0}</strong></span>
                <span>
                  Remaining conflicting records:{" "}
                  <strong className={Number(resetResult.remainingConflictingRecords?.totalCount || 0) > 0 ? "text-amber-800" : "text-emerald-800"}>
                    {resetResult.remainingConflictingRecords?.totalCount ?? 0}
                  </strong>
                  {Number(resetResult.remainingConflictingRecords?.totalCount || 0) > 0 && (
                    <span className="ml-1 text-slate-600">
                      ({Object.entries(resetResult.remainingConflictingRecords?.byCategory || {})
                        .filter(([, v]) => Number(v) > 0)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(", ")})
                    </span>
                  )}
                </span>
              </div>
            </div>
            <button type="button" className="text-slate-600 font-bold" onClick={() => setResetResult(null)}>
              ×
            </button>
          </div>
        </Card>
      )}

      {/* QA Preflight Check Panel (Live Diagnostics Before Running Flow) */}
      {preflight && (
        <Card
          className={`p-3.5 border ${
            preflight.verdict === "blocked"
              ? "border-red-200 bg-red-50/40"
              : preflight.verdict === "warning"
                ? "border-amber-200 bg-amber-50/40"
                : "border-emerald-200 bg-emerald-50/40"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#171717]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">QA Preflight Check ({preflight.periodMonth})</span>
                <StatusBadge
                  status={preflight.verdict === "ready" ? "active" : preflight.verdict === "blocked" ? "rejected" : "pending"}
                  label={preflight.verdict.toUpperCase()}
                />
                <span className="text-[11px] text-slate-600">
                  Shifts in range: <strong>{preflight.checks.assignedShiftsInWindow}</strong> / Month:{" "}
                  <strong>{preflight.checks.totalShiftsInMonth}</strong> • Pending Att:{" "}
                  <strong>{preflight.checks.pendingAttendance.length}</strong> (QA:{" "}
                  {preflight.attribution.qaRunPendingAttendance}, Manual: {preflight.attribution.manualOrPreviousPendingAttendance}) • Exceptions:{" "}
                  <strong>{preflight.checks.materialExceptions.length}</strong> • Missing Salary Struct:{" "}
                  <strong>{preflight.checks.missingSalaryStructures.length}</strong>
                </span>
              </div>
              {preflight.checks.outsideWindowMonthShifts > 0 && (
                <div className="mt-1 text-[11px] text-amber-800">
                  Note: {preflight.checks.outsideWindowMonthShifts} additional scheduled shift(s) exist outside [{fromDate} → {toDate}] in {preflight.periodMonth}. Use the <strong>1 Month</strong> preset for full monthly payroll verification.
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="sm" variant="outline" className="h-7 text-[11px] whitespace-nowrap" isLoading={preflightLoading} onClick={() => refetchPreflight()}>
                Re-check
              </Button>
              {preflight.recommendations?.needsPrepareTestData && (
                <Button size="sm" className="h-7 text-[11px] whitespace-nowrap" isLoading={busyAction === "prepare_preview"} onClick={handlePreparePreview}>
                  Prepare Test Data
                </Button>
              )}
              {preflight.recommendations?.needsSafeCleanup && (
                <Button size="sm" variant="outline" className="h-7 text-[11px] border-red-300 text-red-700 whitespace-nowrap" isLoading={busyAction === "cleanup_preview"} onClick={handleSafeCleanupPreview}>
                  Safe Cleanup Preview
                </Button>
              )}
              <Button size="sm" variant="outline" className="h-7 text-[11px] whitespace-nowrap" onClick={() => setShowPreflightDetails((v) => !v)}>
                {showPreflightDetails ? "Hide Details" : "Inspect Blockers"}
              </Button>
            </div>
          </div>

          {showPreflightDetails && (
            <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5 text-[11px]">
              {preflight.checks.missingSalaryStructures.length > 0 && (
                <div>
                  <div className="font-bold text-red-800 mb-1">Missing Active Salary Structures ({preflight.checks.missingSalaryStructures.length}):</div>
                  <div className="flex flex-wrap gap-1.5">
                    {preflight.checks.missingSalaryStructures.map((m: any) => (
                      <span key={m.employeeId} className="rounded border border-red-200 bg-white px-2 py-0.5">
                        {m.employeeName} ({m.employeeCode || m.designation}) — {m.shiftCount} shifts
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {(preflight.checks.pendingAttendance.length > 0 || preflight.checks.materialExceptions.length > 0) && (
                <div className="overflow-x-auto max-h-48">
                  <table className="w-full text-left text-[11px] bg-white rounded border border-slate-200">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="p-1.5 whitespace-nowrap">Source / Run ID</th>
                        <th className="p-1.5 whitespace-nowrap">Employee</th>
                        <th className="p-1.5 whitespace-nowrap">Duty Date</th>
                        <th className="p-1.5 whitespace-nowrap">Shift ID</th>
                        <th className="p-1.5 whitespace-nowrap">Attendance / TS ID</th>
                        <th className="p-1.5 whitespace-nowrap">Status / Exception</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preflight.checks.pendingAttendance.slice(0, 25).map((p: any) => (
                        <tr key={p.attendanceId} className="border-t border-slate-100">
                          <td className="p-1.5 whitespace-nowrap font-mono text-[10px]">
                            {p.source === "qa_run" ? `QA: ${p.qaRunId}` : "Previous Manual Test"}
                          </td>
                          <td className="p-1.5 whitespace-nowrap font-medium">{p.employeeName} ({p.employeeCode || "—"})</td>
                          <td className="p-1.5 whitespace-nowrap">{p.dutyDate}</td>
                          <td className="p-1.5 whitespace-nowrap font-mono text-[10px]">{p.shiftId || "—"}</td>
                          <td className="p-1.5 whitespace-nowrap font-mono text-[10px]">{p.attendanceId} ({p.type})</td>
                          <td className="p-1.5 whitespace-nowrap">{p.validationStatus} {p.flagReason ? `— ${p.flagReason}` : ""}</td>
                        </tr>
                      ))}
                      {preflight.checks.materialExceptions.slice(0, 25).map((ex: any) => (
                        <tr key={ex.timesheetId} className="border-t border-slate-100 bg-rose-50/40">
                          <td className="p-1.5 whitespace-nowrap font-mono text-[10px]">
                            {ex.source === "qa_run" ? `QA: ${ex.qaRunId}` : "Previous Manual Test"}
                          </td>
                          <td className="p-1.5 whitespace-nowrap font-medium">{ex.employeeName} ({ex.employeeCode || "—"})</td>
                          <td className="p-1.5 whitespace-nowrap">{ex.dutyDate}</td>
                          <td className="p-1.5 whitespace-nowrap font-mono text-[10px]">{ex.shiftId}</td>
                          <td className="p-1.5 whitespace-nowrap font-mono text-[10px]">{ex.timesheetId}</td>
                          <td className="p-1.5 whitespace-nowrap">{ex.exceptionCode || ex.attendanceStatus}: {ex.exceptionDetails || ex.verificationStatus}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* TAB 1: ATTENDANCE SIMULATOR */}
      {activeTab === "simulator" && (
        <div className="space-y-4">
          <Card className="p-3.5 border-slate-200">
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-6 lg:grid-cols-7 items-end">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Client</label>
                <select
                  className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-[#171717]"
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    setSiteId("");
                    setContractId("");
                  }}
                >
                  <option value="">All Test Clients</option>
                  {(matrixData?.clients || []).map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.client_code ? `${c.client_code} — ` : ""}{c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Site</label>
                <select
                  className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-[#171717]"
                  value={siteId}
                  onChange={(e) => setSiteId(e.target.value)}
                  disabled={!clientId}
                >
                  <option value="">All Sites</option>
                  {(matrixData?.sites || []).map((s: any) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Contract</label>
                <select
                  className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-[#171717]"
                  value={contractId}
                  onChange={(e) => setContractId(e.target.value)}
                  disabled={!clientId}
                >
                  <option value="">All Contracts</option>
                  {(matrixData?.contracts || []).map((ct: any) => (
                    <option key={ct.id} value={ct.id}>{ct.contract_code || ct.contract_number}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Employee</label>
                <select
                  className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-[#171717]"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                >
                  <option value="">All Assigned</option>
                  {(matrixData?.employees || []).map((emp: any) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.employee_code || emp.id.slice(0, 6)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Shift</label>
                <select
                  className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-[#171717]"
                  value={shiftType}
                  onChange={(e) => setShiftType(e.target.value as any)}
                >
                  <option value="all">All Shifts</option>
                  <option value="day">Day Shifts</option>
                  <option value="night">Night / Overnight</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#171717]">From Date</label>
                <Input type="date" className="h-8 text-xs" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#171717]">To Date</label>
                <Input type="date" className="h-8 text-xs" value={toDate} onChange={(e) => setToDate(e.target.value)} />
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 mr-1">Presets:</span>
                {(["1d", "7d", "15d", "1m"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-[#171717] hover:bg-slate-100"
                  >
                    {p === "1d" ? "1 Day" : p === "7d" ? "7 Days" : p === "15d" ? "15 Days" : "1 Month"}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800">
                  Employees: {matrixData?.rows?.length || 0}
                </span>
                <span className="rounded bg-sky-50 px-2 py-0.5 font-medium text-sky-800">
                  Days: {matrixData?.dates?.length || 0}
                </span>
                <span className="rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
                  Scheduled Duties: {matrixData?.totalShifts || 0}
                </span>
                <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                  Exceptions: {exceptionCount}
                </span>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 xl:grid-cols-12">
            <div className="space-y-4 xl:col-span-8">
              <Card className="p-3.5 border-slate-200">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-bold text-[#171717]">Attendance Matrix</CardTitle>
                    <p className="text-[11px] text-slate-600">Click any cell to configure scenarios, breaks, adjustments, and custom times.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => applyBulkScenario("all_present")}>
                      Mark All Present
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => applyBulkScenario("selected_present")}>
                      Mark Selected Present
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => applyBulkScenario("selected_absent")}>
                      Mark Selected Absent
                    </Button>
                    <select
                      className="h-7 rounded border border-slate-200 bg-white px-1.5 text-[11px] text-[#171717]"
                      value={bulkScenario}
                      onChange={(e) => setBulkScenario(e.target.value as ScenarioType)}
                    >
                      {SCENARIO_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => applyBulkScenario("selected_custom")}>
                      Apply to Selected
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => applyBulkScenario("clear_selected")}>
                      Clear Selected
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={handleSaveTemplate}>
                      <BookmarkPlus className="mr-1 h-3 w-3" /> Save Scenario
                    </Button>
                    <Button
                      size="sm"
                      className="h-7 text-[11px]"
                      isLoading={busyAction === "generate_attendance"}
                      onClick={() => runSingleStep("generate_attendance")}
                    >
                      + Generate Attendance
                    </Button>
                  </div>
                </div>

                {matrixLoading ? (
                  <div className="py-12 text-center text-xs text-slate-600">Loading scheduled duties from PostgreSQL...</div>
                ) : (matrixData?.rows || []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 py-10 text-center text-xs text-slate-600">
                    No assigned shifts found in this date range/filter. Adjust Client or Date Range to load scheduled duties.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-[#171717]">
                          <th className="p-2 text-left font-semibold whitespace-nowrap min-w-[180px]">Employee</th>
                          {(matrixData?.dates || []).map((d: string) => (
                            <th key={d} className="p-1.5 text-center font-semibold whitespace-nowrap min-w-[84px]">
                              <label className="inline-flex cursor-pointer items-center gap-1">
                                <input
                                  type="checkbox"
                                  checked={Boolean(selectedDates[d])}
                                  onChange={(e) => setSelectedDates((p) => ({ ...p, [d]: e.target.checked }))}
                                />
                                <span>{d.slice(5)}</span>
                              </label>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(matrixData?.rows || []).map((row: any) => (
                          <tr key={row.employeeId} className="border-b border-slate-100 hover:bg-slate-50/70">
                            <td className="p-2 align-top">
                              <label className="flex items-start gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  className="mt-0.5"
                                  checked={Boolean(selectedEmployees[row.employeeId])}
                                  onChange={(e) => setSelectedEmployees((p) => ({ ...p, [row.employeeId]: e.target.checked }))}
                                />
                                <div>
                                  <div className="font-semibold text-[#171717]">{row.employeeName}</div>
                                  <div className="text-[10px] text-slate-500">
                                    {row.employeeCode || row.designation} • {row.dataScope}
                                  </div>
                                </div>
                              </label>
                            </td>
                            {(matrixData?.dates || []).map((d: string) => {
                              const slots = row.cells?.[d] || [];
                              return (
                                <td key={d} className="p-1 align-top text-center">
                                  {slots.length === 0 ? (
                                    <span className="text-[10px] text-slate-300">—</span>
                                  ) : (
                                    <div className="space-y-1">
                                      {slots.map((slot: any) => {
                                        const k = `${row.employeeId}:${slot.shiftId}:${slot.dutyDate}`;
                                        const cfg = cellConfigs[k] || { scenarioType: "normal" as ScenarioType };
                                        const badge = scenarioBadge(cfg.scenarioType);
                                        const isEditing = editingCellKey === k;
                                        return (
                                          <button
                                            key={k}
                                            type="button"
                                            onClick={() => setEditingCellKey(k)}
                                            className={`w-full rounded border px-1.5 py-1 text-[10px] font-semibold transition ${badge.tone} ${
                                              isEditing ? "ring-2 ring-royal" : ""
                                            }`}
                                            title={`${slot.startTime}-${slot.endTime} (${badge.label})`}
                                          >
                                            <div>{badge.short}</div>
                                            <div className="text-[9px] font-normal opacity-80">
                                              {slot.startTime}-{slot.endTime}
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              {/* Inline Cell Configuration Panel */}
              {editingCell && (
                <Card className="p-4 border-royal/30 bg-white shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3">
                    <div>
                      <h4 className="text-xs font-bold text-[#171717]">
                        Edit Attendance Scenario — {editingCell.row?.employeeName} ({editingCell.dutyDate})
                      </h4>
                      <p className="text-[11px] text-slate-600">
                        Shift: {editingCell.slot?.shiftName} ({editingCell.slot?.startTime}–{editingCell.slot?.endTime}) • Site: {editingCell.slot?.siteName}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="text-xs font-semibold text-slate-600 hover:text-[#171717]"
                      onClick={() => setEditingCellKey(null)}
                    >
                      Close ✕
                    </button>
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Scenario</label>
                      <select
                        className="h-8 w-full rounded border border-slate-200 px-2 text-xs text-[#171717]"
                        value={editingCell.cfg.scenarioType}
                        onChange={(e) =>
                          setCellConfigs((p) => ({
                            ...p,
                            [editingCellKey!]: { ...editingCell.cfg, scenarioType: e.target.value as ScenarioType },
                          }))
                        }
                      >
                        {SCENARIO_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Custom Check-in (Date / HH:MM)</label>
                      <div className="flex gap-1">
                        <Input
                          type="date"
                          className="h-8 text-xs"
                          value={editingCell.cfg.customCheckInDate || editingCell.dutyDate}
                          onChange={(e) =>
                            setCellConfigs((p) => ({ ...p, [editingCellKey!]: { ...editingCell.cfg, customCheckInDate: e.target.value } }))
                          }
                        />
                        <Input
                          type="time"
                          className="h-8 text-xs"
                          value={editingCell.cfg.customCheckInTime || editingCell.slot?.startTime || "08:00"}
                          onChange={(e) =>
                            setCellConfigs((p) => ({ ...p, [editingCellKey!]: { ...editingCell.cfg, customCheckInTime: e.target.value } }))
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Custom Check-out (Date / HH:MM)</label>
                      <div className="flex gap-1">
                        <Input
                          type="date"
                          className="h-8 text-xs"
                          value={editingCell.cfg.customCheckOutDate || (editingCell.slot?.isOvernight ? addDays(editingCell.dutyDate, 1) : editingCell.dutyDate)}
                          onChange={(e) =>
                            setCellConfigs((p) => ({ ...p, [editingCellKey!]: { ...editingCell.cfg, customCheckOutDate: e.target.value } }))
                          }
                        />
                        <Input
                          type="time"
                          className="h-8 text-xs"
                          value={editingCell.cfg.customCheckOutTime || editingCell.slot?.endTime || "20:00"}
                          onChange={(e) =>
                            setCellConfigs((p) => ({ ...p, [editingCellKey!]: { ...editingCell.cfg, customCheckOutTime: e.target.value } }))
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Late / Early / OT (Min)</label>
                      <div className="grid grid-cols-3 gap-1">
                        <Input
                          type="number"
                          placeholder="Late"
                          className="h-8 text-xs"
                          value={editingCell.cfg.lateMinutes ?? ""}
                          onChange={(e) =>
                            setCellConfigs((p) => ({
                              ...p,
                              [editingCellKey!]: { ...editingCell.cfg, lateMinutes: e.target.value ? Number(e.target.value) : undefined },
                            }))
                          }
                        />
                        <Input
                          type="number"
                          placeholder="Early"
                          className="h-8 text-xs"
                          value={editingCell.cfg.earlyCheckoutMinutes ?? ""}
                          onChange={(e) =>
                            setCellConfigs((p) => ({
                              ...p,
                              [editingCellKey!]: { ...editingCell.cfg, earlyCheckoutMinutes: e.target.value ? Number(e.target.value) : undefined },
                            }))
                          }
                        />
                        <Input
                          type="number"
                          placeholder="OT Min"
                          className="h-8 text-xs"
                          value={editingCell.cfg.overtimeMinutes ?? ""}
                          onChange={(e) =>
                            setCellConfigs((p) => ({
                              ...p,
                              [editingCellKey!]: { ...editingCell.cfg, overtimeMinutes: e.target.value ? Number(e.target.value) : undefined },
                            }))
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Break Override (Min) / Adj (₹)</label>
                      <div className="grid grid-cols-2 gap-1">
                        <Input
                          type="number"
                          placeholder="Break min"
                          className="h-8 text-xs"
                          value={editingCell.cfg.breakMinutesOverride ?? ""}
                          onChange={(e) =>
                            setCellConfigs((p) => ({
                              ...p,
                              [editingCellKey!]: { ...editingCell.cfg, breakMinutesOverride: e.target.value ? Number(e.target.value) : undefined },
                            }))
                          }
                        />
                        <Input
                          type="number"
                          placeholder="Bonus ₹"
                          className="h-8 text-xs"
                          value={editingCell.cfg.salaryAdjustmentAmount ?? ""}
                          onChange={(e) =>
                            setCellConfigs((p) => ({
                              ...p,
                              [editingCellKey!]: { ...editingCell.cfg, salaryAdjustmentAmount: e.target.value ? Number(e.target.value) : undefined },
                            }))
                          }
                        />
                      </div>
                    </div>
                    {editingCell.cfg.scenarioType === "guard_replacement" && (
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Replacement Guard</label>
                        <select
                          className="h-8 w-full rounded border border-slate-200 px-2 text-xs text-[#171717]"
                          value={editingCell.cfg.replacementEmployeeId || ""}
                          onChange={(e) =>
                            setCellConfigs((p) => ({ ...p, [editingCellKey!]: { ...editingCell.cfg, replacementEmployeeId: e.target.value } }))
                          }
                        >
                          <option value="">Select replacement guard...</option>
                          {(matrixData?.employees || [])
                            .filter((emp: any) => emp.id !== editingCell.empId && emp.data_scope === "test")
                            .map((emp: any) => (
                              <option key={emp.id} value={emp.id}>{emp.full_name} ({emp.employee_code})</option>
                            ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Remarks / Note</label>
                      <Input
                        className="h-8 text-xs"
                        placeholder="Exception or correction reason"
                        value={editingCell.cfg.remarks || ""}
                        onChange={(e) =>
                          setCellConfigs((p) => ({ ...p, [editingCellKey!]: { ...editingCell.cfg, remarks: e.target.value } }))
                        }
                      />
                    </div>
                    {editingCell.cfg.scenarioType === "overtime" && (
                      <div className="flex items-end">
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#171717]">
                          <input
                            type="checkbox"
                            checked={editingCell.cfg.overtimeApproved !== false}
                            onChange={(e) =>
                              setCellConfigs((p) => ({ ...p, [editingCellKey!]: { ...editingCell.cfg, overtimeApproved: e.target.checked } }))
                            }
                          />
                          Approve OT Request
                        </label>
                      </div>
                    )}
                  </div>
                </Card>
              )}

              {/* Bottom Preview Table (Employee Names + Check-in/Check-out + Minutes) */}
              <Card className="p-3.5 border-slate-200">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <div className="flex gap-2">
                    {([
                      { id: "attendance", label: "Preview (Attendance)" },
                      { id: "timesheet", label: "Timesheet Result" },
                      { id: "payroll", label: "Payroll Impact" },
                    ] as const).map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => setPreviewMode(pt.id)}
                        className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                          previewMode === pt.id ? "bg-[#1E242B] text-white" : "bg-slate-100 text-[#171717]"
                        }`}
                      >
                        {pt.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-slate-600">
                    Passed: <strong className="text-emerald-700">{evalCounts.passed}</strong> • Failed: <strong className="text-red-700">{evalCounts.failed}</strong> • Blocked: <strong className="text-amber-700">{evalCounts.blocked}</strong>
                  </span>
                </div>
                <div className="max-h-64 overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                      <tr>
                        <th className="p-2 whitespace-nowrap">Employee</th>
                        <th className="p-2 whitespace-nowrap">Date</th>
                        <th className="p-2 whitespace-nowrap">Scenario</th>
                        <th className="p-2 whitespace-nowrap">Check-in</th>
                        <th className="p-2 whitespace-nowrap">Check-out</th>
                        <th className="p-2 whitespace-nowrap">Sched / Work</th>
                        <th className="p-2 whitespace-nowrap">Late / Short / OT</th>
                        <th className="p-2 whitespace-nowrap">Status</th>
                        {previewMode === "payroll" && <th className="p-2 whitespace-nowrap">Net Salary</th>}
                        <th className="p-2 whitespace-nowrap">Eval</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(scenariosResult.length > 0 ? scenariosResult : activeCellsList.slice(0, 15)).map((item: any, idx: number) => {
                        const empId = item.employee_id || item.employeeId;
                        const empInfo = empMetaMap.get(empId);
                        const empLabel = item.employee_name || (empInfo ? `${empInfo.name}${empInfo.code ? ` (${empInfo.code})` : ""}` : "Employee");
                        const dutyD = item.duty_date || item.dutyDate;
                        const slotInfo = slotMetaMap.get(`${empId}:${item.shift_id || item.shiftId}:${dutyD}`);
                        const actual = item.actual || {};
                        const ev = item.evaluation_status || "not_tested";
                        const schedMin = actual.scheduledMinutes ?? (slotInfo ? 720 : "—");
                        return (
                          <tr key={idx} className="border-t border-slate-100">
                            <td className="p-2 font-medium text-[#171717] whitespace-nowrap">{empLabel}</td>
                            <td className="p-2 whitespace-nowrap">{dutyD}</td>
                            <td className="p-2 whitespace-nowrap">{item.scenario_type || item.scenarioType}</td>
                            <td className="p-2 whitespace-nowrap font-mono text-[10px]">{formatIstShort(actual.actualCheckInAt)}</td>
                            <td className="p-2 whitespace-nowrap font-mono text-[10px]">{formatIstShort(actual.actualCheckOutAt)}</td>
                            <td className="p-2 whitespace-nowrap">{schedMin} / <strong>{actual.actualWorkingMinutes ?? "—"}</strong></td>
                            <td className="p-2 whitespace-nowrap">
                              {actual.lateMinutes ?? 0}m / {actual.shortMinutes ?? 0}m / {actual.approvedOvertimeMinutes ?? 0}m
                            </td>
                            <td className="p-2 whitespace-nowrap">{actual.attendanceStatus || "configured"}</td>
                            {previewMode === "payroll" && (
                              <td className="p-2 font-semibold text-[#171717] whitespace-nowrap">
                                {actual.salaryImpactNet != null ? `₹${actual.salaryImpactNet}` : "—"}
                              </td>
                            )}
                            <td className="p-2 whitespace-nowrap">
                              <StatusBadge
                                status={ev === "passed" ? "active" : ev === "failed" ? "rejected" : "pending"}
                                label={ev.toUpperCase()}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>

            {/* Right Rail: Non-truncated Workflow Execution Steps + Reset Controls */}
            <div className="xl:col-span-4">
              <Card className="p-3.5 border-slate-200 space-y-2.5">
                <CardTitle className="text-xs font-bold text-[#171717] flex items-center justify-between">
                  <span>Workflow Execution (13 Steps)</span>
                  <span className="text-[11px] font-normal text-slate-600">{activeRun?.status || "ready"}</span>
                </CardTitle>
                <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
                  {WORKFLOW_STEPS.map((st) => {
                    const rec = stepByKey.get(st.key);
                    const status = rec?.status || "pending";
                    return (
                      <button
                        key={st.key}
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => runSingleStep(st.key)}
                        className="flex w-full items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-left text-[11px] hover:bg-white hover:border-royal/40 transition"
                      >
                        <span className="mt-0.5 shrink-0">
                          {status === "passed" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : status === "failed" ? (
                            <XCircle className="h-3.5 w-3.5 text-red-600" />
                          ) : status === "blocked" ? (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          ) : (
                            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold text-[#171717]">
                              {st.order}
                            </span>
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[#171717] leading-snug">{st.order}. {st.label}</div>
                          {rec?.details && <div className="text-[10px] text-slate-600 leading-snug mt-0.5">{rec.details}</div>}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <Button className="w-full h-9 text-xs" isLoading={busyAction === "complete"} onClick={runCompleteFlow}>
                  <Play className="mr-1.5 h-3.5 w-3.5 fill-current" /> Run Complete QA Flow
                </Button>
                <div className="grid grid-cols-2 gap-1.5">
                  <Button
                    variant="outline"
                    className="h-8 text-[11px] whitespace-nowrap"
                    isLoading={busyAction === "reset_preview"}
                    disabled={!qaRunId}
                    onClick={() => openResetModal(qaRunId, false)}
                  >
                    <Eye className="mr-1 h-3 w-3 shrink-0" /> Reset Preview
                  </Button>
                  <Button
                    variant="outline"
                    className="h-8 text-[11px] whitespace-nowrap"
                    isLoading={busyAction === "reset"}
                    disabled={!qaRunId}
                    onClick={() => openResetModal(qaRunId, false)}
                  >
                    <RotateCcw className="mr-1 h-3 w-3 shrink-0" /> Reset Current
                  </Button>
                </div>
                <Button
                  variant="outline"
                  className="w-full h-8 text-[11px]"
                  isLoading={busyAction === "reset_new"}
                  disabled={!qaRunId}
                  onClick={() => openResetModal(qaRunId, true)}
                >
                  <RefreshCw className="mr-1 h-3 w-3" /> Reset & Start New Test
                </Button>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WORKFLOW EXECUTION, VIRTUAL CLOCK & APPROVAL TESTING */}
      {activeTab === "workflow" && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <Card className="p-4 border-slate-200 space-y-3">
              <CardTitle className="text-sm font-bold text-[#171717] flex items-center gap-2">
                <Clock className="h-4 w-4 text-royal" /> Isolated QA Virtual Clock
              </CardTitle>
              <p className="text-[11px] text-slate-600">
                Controls only the active QA run execution context. Never alters OS, PostgreSQL, or production clocks.
              </p>
              <Input
                className="font-mono text-xs h-9"
                value={virtualClockAt}
                onChange={(e) => setVirtualClockAt(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" className="text-xs" onClick={() => handleShiftClock("next_day")}>
                  Move to Next Day
                </Button>
                <Button size="sm" variant="outline" className="text-xs" onClick={() => handleShiftClock("week_end")}>
                  Move to Week-End
                </Button>
                <Button size="sm" variant="outline" className="text-xs" onClick={() => handleShiftClock("month_end")}>
                  Move to Month-End
                </Button>
                <Button size="sm" variant="outline" className="text-xs" onClick={() => handleShiftClock("past_shift")}>
                  Advance Past Shift End
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                <Button
                  size="sm"
                  variant="outline"
                  className="text-xs"
                  isLoading={busyAction === "run_morning_automation"}
                  onClick={() => runSingleStep("run_morning_automation")}
                >
                  Run Morning Cron (09:30)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-xs"
                  isLoading={busyAction === "run_night_automation"}
                  onClick={() => runSingleStep("run_night_automation")}
                >
                  Run Night Cron (23:30)
                </Button>
              </div>
            </Card>

            <Card className="p-4 border-slate-200 space-y-3">
              <CardTitle className="text-sm font-bold text-[#171717] flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-royal" /> Attendance & Payroll Approval Testing
              </CardTitle>
              <div className="grid gap-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Verification Mode</label>
                    <select
                      className="h-8 w-full rounded border border-slate-200 px-2 text-xs text-[#171717]"
                      value={verifyMode}
                      onChange={(e) => setVerifyMode(e.target.value as any)}
                    >
                      <option value="admin">Admin Approval</option>
                      <option value="supervisor">Supervisor Approval</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Actor User</label>
                    <select
                      className="h-8 w-full rounded border border-slate-200 px-2 text-xs text-[#171717]"
                      value={verifyActorId}
                      onChange={(e) => setVerifyActorId(e.target.value)}
                    >
                      <option value="">Current Super Admin</option>
                      {(actorsData?.actors || []).map((a: any) => (
                        <option key={a.id} value={a.id}>
                          {a.full_name} ({a.role})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Target Record Type</label>
                    <select
                      className="h-8 w-full rounded border border-slate-200 px-2 text-xs text-[#171717]"
                      value={verifyTargetKind}
                      onChange={(e) => setVerifyTargetKind(e.target.value as any)}
                    >
                      <option value="attendance">Attendance Punch ID</option>
                      <option value="correction">Attendance Correction ID</option>
                      <option value="overtime">Overtime Request ID</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Generated Record</label>
                    <select
                      className="h-8 w-full rounded border border-slate-200 px-2 text-xs text-[#171717]"
                      value={verifyTargetId}
                      onChange={(e) => setVerifyTargetId(e.target.value)}
                    >
                      <option value="">Select generated record...</option>
                      {scenariosResult.map((sc: any) => {
                        const a = sc.actual || {};
                        const idVal =
                          verifyTargetKind === "attendance"
                            ? a.checkInId || a.checkOutId
                            : verifyTargetKind === "correction"
                              ? a.correctionId
                              : a.overtimeId;
                        if (!idVal) return null;
                        return (
                          <option key={`${sc.id}-${idVal}`} value={idVal}>
                            {sc.employee_name} ({sc.duty_date}) — {idVal}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Verification / Exception Remarks</label>
                  <Input
                    className="h-8 text-xs"
                    placeholder="Leave blank to test mandatory remark / rejection rules"
                    value={verifyRemarks}
                    onChange={(e) => setVerifyRemarks(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                    isLoading={busyAction === "verify_action"}
                    onClick={() => handleVerifyInteractive("approved")}
                  >
                    Approve Selected
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-red-300 text-red-700 text-xs"
                    isLoading={busyAction === "verify_action"}
                    onClick={() => handleVerifyInteractive("rejected")}
                  >
                    Reject Selected
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs"
                    isLoading={busyAction === "verify_attendance"}
                    onClick={() => runSingleStep("verify_attendance")}
                  >
                    Auto-Verify Eligible
                  </Button>
                </div>
                {verifyOutcomeMsg && (
                  <div
                    className={`rounded border p-2 text-xs ${
                      verifyOutcomeMsg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"
                    }`}
                  >
                    {verifyOutcomeMsg.text}
                  </div>
                )}
              </div>
            </Card>
          </div>

          <div className="lg:col-span-7">
            <Card className="p-4 border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm font-bold text-[#171717]">13-Step Operational & Payroll Execution</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" className="text-xs" isLoading={busyAction === "complete"} onClick={runCompleteFlow}>
                    <Play className="mr-1 h-3.5 w-3.5 fill-current" /> Run Complete QA Flow
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs"
                    disabled={!qaRunId}
                    isLoading={busyAction === "simulate_payment"}
                    onClick={() => runSingleStep("simulate_payment", { paymentPercent: 50 })}
                  >
                    Partial Pay (50%)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs text-red-700 border-red-200"
                    disabled={!qaRunId}
                    isLoading={busyAction === "reject_payroll"}
                    onClick={handleRejectPayroll}
                  >
                    Reject Payroll
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs"
                    isLoading={busyAction === "reset"}
                    disabled={!qaRunId}
                    onClick={() => openResetModal(qaRunId, false)}
                  >
                    <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reset Run
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                {WORKFLOW_STEPS.map((st) => {
                  const rec = stepByKey.get(st.key);
                  const status = rec?.status || "pending";
                  return (
                    <div key={st.key} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 text-xs">
                      <div className="pr-3">
                        <div className="font-semibold text-[#171717]">
                          {st.order}. {st.label}
                        </div>
                        <div className="text-[11px] text-slate-600">{rec?.details || "Pending execution"}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge
                          status={status === "passed" ? "active" : status === "failed" ? "rejected" : "pending"}
                          label={status.toUpperCase()}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          isLoading={busyAction === st.key}
                          onClick={() => runSingleStep(st.key)}
                        >
                          Execute
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 3: TEST RESULTS & CROSS-PORTAL SHORTCUTS */}
      {activeTab === "results" && (
        <div className="space-y-4">
          {suiteReports && (
            <Card className="p-4 border-indigo-200 bg-indigo-50/40">
              <CardTitle className="text-sm font-bold text-[#171717] mb-2">
                Run All Scenarios Coverage Summary ({suiteReports.length} Isolated Batches Executed & Reset)
              </CardTitle>
              <div className="grid gap-2 md:grid-cols-3">
                {suiteReports.map((b: any) => (
                  <div key={b.runId} className="rounded-lg border border-indigo-200 bg-white p-3 text-xs">
                    <div className="font-bold text-[#171717]">{b.name}</div>
                    <div className="text-[11px] text-slate-600 font-mono mt-0.5">{b.runId}</div>
                    <div className="mt-1.5 flex gap-2 text-[11px]">
                      <span className="text-emerald-700 font-semibold">Pass: {b.counts?.passed ?? 0}</span>
                      <span className="text-red-700 font-semibold">Fail: {b.counts?.failed ?? 0}</span>
                      <span className="text-amber-700 font-semibold">Blocked: {b.counts?.blocked ?? 0}</span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      Reset cleaned: {Object.entries(b.resetCleaned || {}).map(([k, v]) => `${k}:${v}`).join(", ") || "clean"}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="p-4 border-slate-200">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-bold text-[#171717]">Expected vs Actual Verification Matrix</CardTitle>
                <p className="text-[11px] text-slate-600">
                  Evaluated independently from real shift timings, daily timesheets, and generated payslips.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  PASS: {evalCounts.passed}
                </span>
                <span className="rounded bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                  FAIL: {evalCounts.failed}
                </span>
                <span className="rounded bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                  BLOCKED: {evalCounts.blocked}
                </span>
                {qaRunId && (
                  <>
                    <button
                      type="button"
                      onClick={() => downloadReport("csv")}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#171717] hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> CSV Report
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadReport("json")}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#171717] hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> JSON Report
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] text-[#171717] border-b border-slate-200">
                  <tr>
                    <th className="p-2 whitespace-nowrap">Employee</th>
                    <th className="p-2 whitespace-nowrap">Date / Shift</th>
                    <th className="p-2 whitespace-nowrap">Scenario</th>
                    <th className="p-2 whitespace-nowrap">Actual Check-in</th>
                    <th className="p-2 whitespace-nowrap">Actual Check-out</th>
                    <th className="p-2 whitespace-nowrap">Sched / Work Min</th>
                    <th className="p-2 whitespace-nowrap">Late / Short</th>
                    <th className="p-2 whitespace-nowrap">OT (Pot / Appr)</th>
                    <th className="p-2 whitespace-nowrap">Expected vs Actual</th>
                    <th className="p-2 whitespace-nowrap">Units / Net Salary</th>
                    <th className="p-2 whitespace-nowrap">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {scenariosResult.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-6 text-center text-slate-600">
                        No evaluated scenarios yet. Configure the matrix and click Generate Attendance or Run Complete QA Flow.
                      </td>
                    </tr>
                  ) : (
                    scenariosResult.map((sc: any) => {
                      const exp = sc.expected || {};
                      const act = sc.actual || {};
                      return (
                        <tr key={sc.id} className="border-b border-slate-100 align-top">
                          <td className="p-2 font-semibold text-[#171717] whitespace-nowrap">
                            {sc.employee_name}
                            <div className="text-[10px] font-normal text-slate-500">{sc.employee_code}</div>
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            {sc.duty_date}
                            <div className="text-[10px] text-slate-500">{sc.start_time}–{sc.end_time}</div>
                          </td>
                          <td className="p-2 whitespace-nowrap">{sc.scenario_type}</td>
                          <td className="p-2 whitespace-nowrap font-mono text-[11px]">{formatIstShort(act.actualCheckInAt)}</td>
                          <td className="p-2 whitespace-nowrap font-mono text-[11px]">{formatIstShort(act.actualCheckOutAt)}</td>
                          <td className="p-2 whitespace-nowrap">
                            {act.scheduledMinutes ?? exp.scheduledMinutes ?? 0} / <strong>{act.actualWorkingMinutes ?? 0}</strong>
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            {act.lateMinutes ?? 0}m / {act.shortMinutes ?? 0}m
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            {act.potentialOvertimeMinutes ?? 0}m / {act.approvedOvertimeMinutes ?? 0}m
                          </td>
                          <td className="p-2">
                            <div>Exp: {exp.attendanceStatus || "—"}</div>
                            <div>Act: <strong>{act.attendanceStatus || "—"}</strong> ({act.verificationStatus || "pending"})</div>
                            {sc.evaluation_error && <div className="text-[10px] text-red-700 mt-0.5">{sc.evaluation_error}</div>}
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            <div>{act.payableDutyUnits ?? 0} units</div>
                            <div className="font-semibold text-[#171717]">
                              {act.salaryImpactNet != null ? `₹${act.salaryImpactNet} (${act.payslipPaymentStatus || "unpaid"})` : "—"}
                            </div>
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            <StatusBadge
                              status={sc.evaluation_status === "passed" ? "active" : sc.evaluation_status === "failed" ? "rejected" : "pending"}
                              label={String(sc.evaluation_status || "not_tested").toUpperCase()}
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 border-slate-200">
            <CardTitle className="text-sm font-bold text-[#171717] mb-2">Cross-Portal Verification Shortcuts</CardTitle>
            <p className="text-[11px] text-slate-600 mb-3">
              Open real SentriCore portal pages in new tabs to verify generated test attendance, timesheets, payroll, and payslips.
            </p>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {PORTAL_SHORTCUTS.map((link) => (
                <a
                  key={link.to}
                  href={link.to}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-[#171717] hover:bg-white hover:border-royal/40 transition"
                >
                  <span>{link.label}</span>
                  <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                </a>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: QA HISTORY (ACTIVE vs ARCHIVED RUNS), SAVED TEMPLATES, COMPARE & CLEANUP */}
      {activeTab === "history" && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4 border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHistorySubTab("active")}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      historySubTab === "active"
                        ? "bg-royal text-white"
                        : "border border-slate-200 bg-white text-[#171717] hover:bg-slate-50"
                    }`}
                  >
                    Active Runs ({(historyData?.activeRuns || []).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistorySubTab("archived")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      historySubTab === "archived"
                        ? "bg-royal text-white"
                        : "border border-slate-200 bg-white text-[#171717] hover:bg-slate-50"
                    }`}
                  >
                    <Archive className="h-3 w-3" />
                    Archived Runs ({(historyData?.archivedRuns || []).length})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px] whitespace-nowrap"
                    disabled={(historyData?.activeRuns || []).length === 0}
                    isLoading={busyAction === "reset_all"}
                    onClick={() => {
                      setModalError(null);
                      setModalState({ kind: "reset_all_active" });
                    }}
                  >
                    <RotateCcw className="mr-1 h-3 w-3" /> Reset All Active Runs
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px] text-red-700 border-red-200 whitespace-nowrap"
                    disabled={(historyData?.runs || []).length === 0}
                    onClick={() => {
                      setModalError(null);
                      setModalState({ kind: "clear_all_history" });
                    }}
                  >
                    <Trash2 className="mr-1 h-3 w-3" /> Clear All History
                  </Button>
                </div>
              </div>

              {resetError && (
                <div className="rounded border border-red-300 bg-red-50 px-2.5 py-2 text-[11px] text-red-900">
                  <strong>{resetError.title}:</strong> {resetError.message}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2">
                <select
                  className="h-7 rounded border border-slate-200 px-1.5 text-[11px] text-[#171717]"
                  value={compareRunA}
                  onChange={(e) => setCompareRunA(e.target.value)}
                >
                  <option value="">Run A...</option>
                  {(historyData?.runs || []).map((r: any) => (
                    <option key={r.id} value={r.id}>{r.id}</option>
                  ))}
                </select>
                <select
                  className="h-7 rounded border border-slate-200 px-1.5 text-[11px] text-[#171717]"
                  value={compareRunB}
                  onChange={(e) => setCompareRunB(e.target.value)}
                >
                  <option value="">Run B...</option>
                  {(historyData?.runs || []).map((r: any) => (
                    <option key={r.id} value={r.id}>{r.id}</option>
                  ))}
                </select>
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={handleCompareRuns}>
                  <GitCompare className="mr-1 h-3 w-3" /> Compare Runs
                </Button>
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto">
                {(() => {
                  const list =
                    historySubTab === "active"
                      ? historyData?.activeRuns || []
                      : historyData?.archivedRuns || [];
                  if (list.length === 0) {
                    return (
                      <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-600">
                        {historySubTab === "active"
                          ? "No active un-reset QA runs. Start a test from Attendance Simulator."
                          : "No archived (reset) QA runs yet."}
                      </div>
                    );
                  }
                  return list.map((r: any) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-xs">
                      <div>
                        <div className="font-semibold text-[#171717]">{r.title}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {r.id} • {r.period_from} → {r.period_to} • {r.status === "reset" ? "ARCHIVED (RESET)" : r.status.toUpperCase()}
                        </div>
                        {r.summary?.counts && (
                          <div className="text-[10px] text-emerald-700">
                            Pass {r.summary.counts.passed} / Fail {r.summary.counts.failed} / Blocked {r.summary.counts.blocked}
                          </div>
                        )}
                        {r.status === "reset" && r.report?.restoredCounts && (
                          <div className="text-[10px] text-slate-600">
                            Reset at {formatIstShort(r.reset_at)} • Restored shifts: {r.report.restoredCounts.shifts ?? 0}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={async () => {
                            const res = await api<{ run: any }>(`/admin/qa-lab/runs/${r.id}`);
                            setQaRunId(r.id);
                            setActiveRun(res.run);
                            setFromDate(res.run.period_from);
                            setToDate(res.run.period_to);
                            setActiveTab("results");
                          }}
                        >
                          Open Report
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => handleRepeatRun(r.id)}>
                          <RefreshCw className="mr-1 h-3 w-3" /> Repeat Same Test
                        </Button>
                        {r.status !== "reset" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] text-amber-800 border-amber-300"
                            isLoading={busyAction === "reset"}
                            onClick={() => openResetModal(r.id, false)}
                          >
                            Reset Run
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px] text-red-700 border-red-200"
                          isLoading={busyAction === `remove_${r.id}`}
                          onClick={() => {
                            setModalError(null);
                            setModalState({ kind: "remove_run", targetRunId: r.id, status: r.status, title: r.title });
                          }}
                        >
                          Remove Run
                        </Button>
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </Card>

            <Card className="p-4 border-slate-200">
              <CardTitle className="text-sm font-bold text-[#171717] mb-3">Saved Scenario Templates</CardTitle>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {(historyData?.savedScenarios || []).length === 0 ? (
                  <p className="text-xs text-slate-600">No saved scenario templates yet. Use "Save Scenario" in the Simulator tab.</p>
                ) : (
                  (historyData?.savedScenarios || []).map((tpl: any) => (
                    <div key={tpl.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 text-xs">
                      <div>
                        <div className="font-semibold text-[#171717]">{tpl.name}</div>
                        <div className="text-[10px] text-slate-500">
                          {tpl.config?.fromDate} → {tpl.config?.toDate} ({(tpl.config?.scenarios || []).length} scenarios)
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          const cfg = tpl.config || {};
                          if (cfg.clientId) setClientId(cfg.clientId);
                          if (cfg.fromDate) setFromDate(cfg.fromDate);
                          if (cfg.toDate) setToDate(cfg.toDate);
                          const map: Record<string, CellConfig> = {};
                          for (const c of cfg.scenarios || []) {
                            map[`${c.employeeId}:${c.shiftId}:${c.dutyDate}`] = c;
                          }
                          setCellConfigs(map);
                          setActiveTab("simulator");
                          toast.success("Template Loaded", tpl.name);
                        }}
                      >
                        Load into Matrix
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {compareData && (
            <Card className="p-4 border-slate-200">
              <CardTitle className="text-sm font-bold text-[#171717] mb-2">
                Comparison: {compareData.runA.id} vs {compareData.runB.id}
              </CardTitle>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-[#171717]">
                    <tr>
                      <th className="p-2 whitespace-nowrap">Employee</th>
                      <th className="p-2 whitespace-nowrap">Date</th>
                      <th className="p-2 whitespace-nowrap">Run A</th>
                      <th className="p-2 whitespace-nowrap">Run B</th>
                      <th className="p-2 whitespace-nowrap">Diff</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(compareData.diffs || []).map((d: any) => (
                      <tr key={d.key} className="border-b border-slate-100">
                        <td className="p-2 font-medium text-[#171717] whitespace-nowrap">{d.employeeName}</td>
                        <td className="p-2 whitespace-nowrap">{d.dutyDate}</td>
                        <td className="p-2">
                          {d.runAScenario}: {d.runAStatus} ({d.runAWorkMin}m, ₹{d.runANet ?? "—"})
                        </td>
                        <td className="p-2">
                          {d.runBScenario}: {d.runBStatus} ({d.runBWorkMin}m, ₹{d.runBNet ?? "—"})
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          <StatusBadge status={d.changed ? "pending" : "active"} label={d.changed ? "CHANGED" : "MATCH"} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Unified Centered Confirmation & Input Modal */}
      {modalState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <Card className="w-full max-w-lg border-slate-200 bg-white p-5 shadow-xl space-y-4">
            {modalState.kind === "reset_run" && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#171717]">
                      {modalState.startNew ? "Confirm Reset & Start New Test" : "Confirm Reset QA Run"}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-600">{modalState.targetRunId}</p>
                  </div>
                  <button type="button" className="text-slate-500 hover:text-[#171717]" onClick={closeModal}>×</button>
                </div>
                {busyAction === "reset_preview" && !resetPreview ? (
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                    Inspecting generated operational artifacts & master records...
                  </div>
                ) : resetPreview ? (
                  <div className="space-y-2 rounded border border-amber-200 bg-amber-50/70 p-3 text-xs text-[#171717]">
                    <div>
                      Will delete <strong>{resetPreview.totalRowsToDelete}</strong> QA-generated row(s) (
                      {Object.entries(resetPreview.createdByTable || {})
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(", ") || "none"}
                      ) and restore <strong>{resetPreview.totalRowsToRestore}</strong> modified shift row(s).
                    </div>
                    <div className="text-[11px] text-emerald-800">
                      Preserved strictly: {resetPreview.preservedMasterData?.clients} clients, {resetPreview.preservedMasterData?.employees} employees,{" "}
                      {resetPreview.preservedMasterData?.shifts} original shifts, {resetPreview.preservedMasterData?.salaryStructures} salary structures.
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-600">
                    Resets all generated attendance, timesheets, and payroll for this run and moves it to Archived Runs.
                  </div>
                )}
                {modalError && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{modalError}</div>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={closeModal} disabled={busyAction === "reset" || busyAction === "reset_new"}>
                    Cancel
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    isLoading={busyAction === "reset" || busyAction === "reset_new"}
                    onClick={() => (modalState.startNew ? handleResetAndNew(modalState.targetRunId) : handleResetRun(modalState.targetRunId))}
                  >
                    {modalState.startNew ? "Confirm Reset & Start New Test" : "Confirm Reset Run"}
                  </Button>
                </div>
              </>
            )}

            {modalState.kind === "remove_run" && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#171717]">Confirm Remove QA Run</h3>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {modalState.title} (<span className="font-mono text-[11px]">{modalState.targetRunId}</span>)
                    </p>
                  </div>
                  <button type="button" className="text-slate-500 hover:text-[#171717]" onClick={closeModal}>×</button>
                </div>
                <div className="rounded border border-red-200 bg-red-50/70 p-3 text-xs text-[#171717]">
                  {modalState.status !== "reset"
                    ? "This run is still Active. SentriCore will first reset & verify deletion of all attendance, timesheets, and payroll created by this run and restore original shifts before removing it from QA History."
                    : "Removes this archived QA run entry permanently from QA History. Original clients, employees, shifts, and production data remain untouched."}
                </div>
                {modalError && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{modalError}</div>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={closeModal} disabled={busyAction === `remove_${modalState.targetRunId}`}>
                    Cancel
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    isLoading={busyAction === `remove_${modalState.targetRunId}`}
                    onClick={() => handleRemoveRun(modalState.targetRunId)}
                  >
                    Confirm Remove Run
                  </Button>
                </div>
              </>
            )}

            {modalState.kind === "reset_all_active" && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#171717]">Confirm Reset All Active Runs</h3>
                  <button type="button" className="text-slate-500 hover:text-[#171717]" onClick={closeModal}>×</button>
                </div>
                <div className="rounded border border-amber-200 bg-amber-50/70 p-3 text-xs text-[#171717]">
                  Will atomically reset all <strong>{(historyData?.activeRuns || []).length}</strong> Active Run(s), delete all generated operational test records, verify shift restoration, and move them to Archived Runs.
                </div>
                {modalError && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{modalError}</div>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={closeModal} disabled={busyAction === "reset_all"}>
                    Cancel
                  </Button>
                  <Button variant="danger" size="sm" isLoading={busyAction === "reset_all"} onClick={handleResetAllActiveRuns}>
                    Confirm Reset All Active Runs
                  </Button>
                </div>
              </>
            )}

            {modalState.kind === "clear_all_history" && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-red-900">Confirm Clear All QA History</h3>
                  <button type="button" className="text-slate-500 hover:text-[#171717]" onClick={closeModal}>×</button>
                </div>
                <div className="rounded border border-red-200 bg-red-50/70 p-3 text-xs text-[#171717] space-y-1.5">
                  <div>
                    This will safely reset <strong>{(historyData?.activeRuns || []).length}</strong> active run(s), verify zero leftover operational records, and remove all{" "}
                    <strong>{(historyData?.runs || []).length}</strong> QA History run(s).
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Strictly preserved: Clients, Sites, Contracts, Employees, Login Accounts, Salary Structures, Deployments, Original Shifts, Saved Templates, and Production data.
                  </div>
                </div>
                {modalError && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{modalError}</div>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={closeModal} disabled={busyAction === "clear_all_history"}>
                    Cancel
                  </Button>
                  <Button variant="danger" size="sm" isLoading={busyAction === "clear_all_history"} onClick={handleClearAllHistory}>
                    Yes, Clear All History
                  </Button>
                </div>
              </>
            )}

            {modalState.kind === "safe_cleanup" && cleanupPreview && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-red-900">Confirm Safe Cleanup — {cleanupPreview.periodMonth}</h3>
                  <button type="button" className="text-slate-500 hover:text-[#171717]" onClick={closeModal}>×</button>
                </div>
                <div className="rounded border border-red-200 bg-red-50/70 p-3 text-xs text-[#171717] space-y-1.5">
                  <div>
                    Will delete <strong>{cleanupPreview.totalOperationalRowsToDelete}</strong> interfering test operational records (
                    {Object.entries(cleanupPreview.toDeleteCounts || {})
                      .filter(([, v]) => Number(v) > 0)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(", ") || "none"}
                    ) and restore <strong>{cleanupPreview.completedShiftsToRestore}</strong> completed/cancelled shift(s) to scheduled.
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Strictly preserved: {cleanupPreview.preservedFixturesAndMasterData?.clients} clients,{" "}
                    {cleanupPreview.preservedFixturesAndMasterData?.employees} employees,{" "}
                    {cleanupPreview.preservedFixturesAndMasterData?.shifts} shifts,{" "}
                    {cleanupPreview.preservedFixturesAndMasterData?.deployments} deployments,{" "}
                    {cleanupPreview.preservedFixturesAndMasterData?.salaryStructures} salary structures, and{" "}
                    {cleanupPreview.preservedFixturesAndMasterData?.productionAttendanceRows} production attendance records.
                  </div>
                </div>
                {modalError && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{modalError}</div>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={closeModal} disabled={busyAction === "cleanup_exec"}>
                    Cancel
                  </Button>
                  <Button variant="danger" size="sm" isLoading={busyAction === "cleanup_exec"} onClick={handleConfirmSafeCleanup}>
                    Confirm Safe Cleanup
                  </Button>
                </div>
              </>
            )}

            {modalState.kind === "prepare_test_data" && preparePreview && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#171717]">Prepare Test Salary Structures ({fromDate.slice(0, 7)})</h3>
                    <p className="text-[11px] text-slate-600">Creates only missing active structures via the canonical payroll service.</p>
                  </div>
                  <button type="button" className="text-slate-500 hover:text-[#171717]" onClick={closeModal}>×</button>
                </div>
                {(preparePreview.plannedStructures || []).length === 0 ? (
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    All scheduled test employees already have valid active salary structures.
                  </div>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {(preparePreview.plannedStructures || []).map((ps: any) => {
                      const cur = prepareCustomSalary[ps.designation] || {
                        basicSalary: ps.basicSalary,
                        hra: ps.hra,
                        overtimeHourlyRate: ps.overtimeHourlyRate,
                      };
                      return (
                        <div key={ps.designation} className="rounded border border-indigo-200 bg-indigo-50/40 p-2.5 text-xs space-y-2">
                          <div className="font-semibold text-[#171717]">
                            {ps.designation} ({ps.targetEmployees} employee{ps.targetEmployees > 1 ? "s" : ""}) — Effective {ps.effectiveFrom}
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-600">Basic (₹)</label>
                              <Input
                                type="number"
                                className="h-7 text-xs"
                                value={cur.basicSalary}
                                onChange={(e) =>
                                  setPrepareCustomSalary((p) => ({ ...p, [ps.designation]: { ...cur, basicSalary: Number(e.target.value || 0) } }))
                                }
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-600">HRA (₹)</label>
                              <Input
                                type="number"
                                className="h-7 text-xs"
                                value={cur.hra}
                                onChange={(e) =>
                                  setPrepareCustomSalary((p) => ({ ...p, [ps.designation]: { ...cur, hra: Number(e.target.value || 0) } }))
                                }
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-600">OT / hr (₹)</label>
                              <Input
                                type="number"
                                className="h-7 text-xs"
                                value={cur.overtimeHourlyRate}
                                onChange={(e) =>
                                  setPrepareCustomSalary((p) => ({ ...p, [ps.designation]: { ...cur, overtimeHourlyRate: Number(e.target.value || 0) } }))
                                }
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {modalError && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{modalError}</div>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={closeModal} disabled={busyAction === "prepare_apply"}>
                    Cancel
                  </Button>
                  <Button size="sm" isLoading={busyAction === "prepare_apply"} onClick={handleApplyPrepareData}>
                    Create Missing Structures
                  </Button>
                </div>
              </>
            )}

            {modalState.kind === "save_scenario" && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#171717]">Save QA Scenario Template</h3>
                  <button type="button" className="text-slate-500 hover:text-[#171717]" onClick={closeModal}>×</button>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Template Name *</label>
                    <Input
                      className="h-8 text-xs"
                      placeholder="e.g. 6-Guard Monthly Mixed Late & OT"
                      value={modalState.name}
                      onChange={(e) => setModalState({ ...modalState, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#171717]">Description (Optional)</label>
                    <Input
                      className="h-8 text-xs"
                      placeholder="Notes for team / repeat runs"
                      value={modalState.description}
                      onChange={(e) => setModalState({ ...modalState, description: e.target.value })}
                    />
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Saves {activeCellsList.length} scenario cell(s) for {fromDate} → {toDate}.
                  </div>
                </div>
                {modalError && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{modalError}</div>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={closeModal} disabled={busyAction === "save_template"}>
                    Cancel
                  </Button>
                  <Button size="sm" isLoading={busyAction === "save_template"} onClick={() => handleConfirmSaveTemplate(modalState.name, modalState.description)}>
                    Save Template
                  </Button>
                </div>
              </>
            )}

            {modalState.kind === "reject_payroll" && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-red-900">Confirm Reject Payroll Run</h3>
                  <button type="button" className="text-slate-500 hover:text-[#171717]" onClick={closeModal}>×</button>
                </div>
                <div className="space-y-2 text-xs">
                  <label className="block text-[11px] font-semibold text-[#171717]">Rejection Reason *</label>
                  <Input
                    className="h-8 text-xs"
                    placeholder="Enter payroll rejection reason"
                    value={modalState.reason}
                    onChange={(e) => setModalState({ ...modalState, reason: e.target.value })}
                  />
                </div>
                {modalError && <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{modalError}</div>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={closeModal} disabled={busyAction === "reject_payroll"}>
                    Cancel
                  </Button>
                  <Button variant="danger" size="sm" isLoading={busyAction === "reject_payroll"} onClick={() => handleConfirmRejectPayroll(modalState.reason)}>
                    Confirm Reject Payroll
                  </Button>
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
