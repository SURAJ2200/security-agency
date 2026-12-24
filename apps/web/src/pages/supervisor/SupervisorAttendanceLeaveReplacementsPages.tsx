import { AttendanceLocation } from "@/components/admin/AttendanceLocation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Download, FileText, Flag, Plus, RefreshCw, X } from "lucide-react";
import { useState } from "react";
import { useSupervisorPortal } from "@/components/layout/SupervisorLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { confirmAction, promptAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { translateSupStatus } from "@/lib/supervisor-i18n";
import { downloadTablePdf, parseCsvRows } from "@/lib/tablePdf";
import { currentMonthIST, formatDateTimeIST, todayIST } from "@/lib/utils";
import { downloadCsvContent } from "./SupervisorFoundationPages";

// ─── MODULE 05: ATTENDANCE VERIFICATION, CORRECTIONS & MANUAL FALLBACK ──────

export function SupervisorAttendancePage() {
  const { session, selectedSiteId, lang, canSup, online } = useSupervisorPortal();
  const qc = useQueryClient();

  const [tab, setTab] = useState<"daily" | "corrections" | "manual" | "monthly">("daily");
  const [attFilter, setAttFilter] = useState<"today" | "pending" | "outstanding" | "approved" | "rejected" | "incomplete" | "all">("today");
  const [allDates, setAllDates] = useState(false);
  const [attSearch, setAttSearch] = useState("");
  const [attPage, setAttPage] = useState(1);
  const [attPageSize, setAttPageSize] = useState(25);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reviewModal, setReviewModal] = useState<{ ids: string[]; decision: "approved" | "rejected"; label: string; flaggedReasons?: string[] } | null>(null);
  const [reviewReason, setReviewReason] = useState("");
  const [date, setDate] = useState(() => todayIST());
  const [month, setMonth] = useState(() => currentMonthIST());
  const [flagTarget, setFlagTarget] = useState<any | null>(null);
  const [flagReason, setFlagReason] = useState("");
  const [flagDecision, setFlagDecision] = useState<"flagged" | "clarification_requested">("flagged");
  const [flagEscalate, setFlagEscalate] = useState(false);

  // Manual fallback state
  const [manSiteId, setManSiteId] = useState("");
  const [manEmpId, setManEmpId] = useState("");
  const [manDutyDate, setManDutyDate] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  const [manShiftId, setManShiftId] = useState("");
  const [manType, setManType] = useState<"check_in" | "check_out" | "both">("check_in");
  const [manTime, setManTime] = useState(() => {
    const d = new Date();
    const ist = new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 16);
    return ist;
  });
  const [manCheckOutTime, setManCheckOutTime] = useState(() => {
    const d = new Date();
    return new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 16);
  });
  const [manReason, setManReason] = useState("gps_failed");
  const [manNotes, setManNotes] = useState("");
  const [manEvidence, setManEvidence] = useState("");

  // Overtime state
  const [otEmpId, setOtEmpId] = useState("");
  const [otSiteId, setOtSiteId] = useState("");
  const [otHours, setOtHours] = useState("2");
  const [otReason, setOtReason] = useState("");

  const { data: attData, isLoading } = useQuery({
    queryKey: ["supervisor", "attendance", selectedSiteId, date, attFilter, allDates, attSearch, attPage, attPageSize],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("siteId", selectedSiteId);
      if (!allDates) qs.set("date", date);
      else qs.set("allDates", "true");
      qs.set("tab", attFilter);
      if (attSearch.trim()) qs.set("search", attSearch.trim());
      qs.set("page", String(attPage));
      qs.set("pageSize", String(attPageSize));
      return api<{
        date: string;
        summary: Record<string, number>;
        records: any[];
        sessions?: any[];
        pagination?: { total: number; page: number; pageSize: number; totalPages: number; hasMore: boolean };
        missingCheckins: any[];
        missingCheckouts: any[];
      }>(`/supervisor/attendance?${qs.toString()}`);
    },
    refetchInterval: online && tab === "daily" ? 15_000 : false,
    refetchIntervalInBackground: false,
  });

  const { data: corrData } = useQuery({
    queryKey: ["supervisor", "attendance-corrections"],
    queryFn: () => api<{ corrections: any[] }>("/supervisor/attendance-corrections"),
    enabled: tab === "corrections",
  });

  const { data: manualData } = useQuery({
    queryKey: ["supervisor", "manual-attendance"],
    queryFn: () => api<{ requests: any[] }>("/supervisor/attendance/manual-requests"),
    enabled: tab === "manual",
  });

  const { data: monthlyData } = useQuery({
    queryKey: ["supervisor", "attendance-monthly", selectedSiteId, month],
    queryFn: () =>
      api<{ month: string; summary: any[] }>(
        `/supervisor/attendance/monthly?siteId=${encodeURIComponent(selectedSiteId)}&month=${encodeURIComponent(month)}`,
      ),
    enabled: tab === "monthly",
  });

  const { data: otData } = useQuery({
    queryKey: ["supervisor", "overtime"],
    queryFn: () => api<{ overtime: any[] }>("/supervisor/overtime-requests"),
    enabled: tab === "monthly",
  });

  const { data: wfData } = useQuery({
    queryKey: ["supervisor", "workforce-all", selectedSiteId],
    queryFn: () => api<{ workforce: any[] }>(`/supervisor/workforce?siteId=${encodeURIComponent(selectedSiteId)}`),
    enabled: tab === "manual" || tab === "monthly",
  });

  const activeManSiteId = manSiteId || session?.sites?.[0]?.id || "";
  const { data: manShiftsData } = useQuery({
    queryKey: ["supervisor", "manual-shifts", activeManSiteId, manEmpId, manDutyDate],
    queryFn: () =>
      api<{ shifts: any[] }>(
        `/supervisor/attendance/manual-shifts?siteId=${encodeURIComponent(activeManSiteId)}&employeeId=${encodeURIComponent(manEmpId)}&date=${encodeURIComponent(manDutyDate)}`,
      ),
    enabled: tab === "manual" && Boolean(activeManSiteId && manEmpId),
  });

  const rejectMut = useMutation({
    mutationFn: ({ id, decision = "rejected", remarks }: { id: string; decision?: "approved" | "rejected"; remarks: string }) =>
      api(`/supervisor/attendance/${id}/verify`, {
        method: "POST",
        json: { decision, remarks }
      }),
    onSuccess: (_data, vars) => {
      toast.success(vars.decision === "rejected" ? "Attendance rejected" : "Attendance approved with audit reason");
      setReviewModal(null);
      setReviewReason("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "attendance"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "attendance-monthly"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "dashboard"] });
      void qc.invalidateQueries({ queryKey: ["attendance-consolidated"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const verifyMut = useMutation({
    mutationFn: (attId: string) =>
      api(`/supervisor/attendance/${attId}/verify`, {
        method: "POST",
        json: { decision: "approved" },
      }),
    onSuccess: () => {
      toast.success("Attendance approved");
      void qc.invalidateQueries({ queryKey: ["supervisor", "attendance"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "dashboard"] });
      void qc.invalidateQueries({ queryKey: ["attendance-consolidated"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkVerifyMut = useMutation({
    mutationFn: ({ ids, decision, remarks }: { ids: string[]; decision: "approved" | "rejected"; remarks?: string }) =>
      api<any>(`/supervisor/attendance/bulk-verify`, {
        method: "POST",
        json: { ids, decision, remarks },
      }),
    onSuccess: (res) => {
      toast.success(`Processed ${res?.processed?.length ?? 0} record(s)`);
      setSelectedIds([]);
      setReviewModal(null);
      setReviewReason("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "attendance"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "dashboard"] });
      void qc.invalidateQueries({ queryKey: ["attendance-consolidated"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const flagMut = useMutation({
    mutationFn: () =>
      api(`/supervisor/attendance/${flagTarget.id}/flag`, {
        method: "POST",
        json: { decision: flagDecision, reason: flagReason, escalate: flagEscalate },
      }),
    onSuccess: () => {
      toast.success("Attendance record updated");
      setFlagTarget(null);
      setFlagReason("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "attendance"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const corrReviewMut = useMutation({
    mutationFn: ({ id, action, notes }: { id: string; action: string; notes: string }) =>
      api(`/supervisor/attendance-corrections/${id}/review`, {
        method: "POST",
        json: { action, notes },
      }),
    onSuccess: () => {
      toast.success("Correction review saved");
      void qc.invalidateQueries({ queryKey: ["supervisor", "attendance-corrections"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toIstIso = (dtLocal: string) =>
    dtLocal.includes("+") || dtLocal.endsWith("Z")
      ? dtLocal
      : `${dtLocal.length === 16 ? `${dtLocal}:00` : dtLocal}+05:30`;

  const manualMut = useMutation({
    mutationFn: () => {
      const checkInIso = toIstIso(manTime);
      const checkOutIso = toIstIso(manCheckOutTime);
      return api("/supervisor/attendance/manual-requests", {
        method: "POST",
        json: {
          siteId: manSiteId || session?.sites?.[0]?.id,
          employeeId: manEmpId,
          shiftId: manShiftId || null,
          dutyDate: manDutyDate || null,
          type: manType,
          reportedAt: checkInIso,
          checkInAt: manType === "both" || manType === "check_in" ? checkInIso : null,
          checkOutAt: manType === "both" ? checkOutIso : manType === "check_out" ? checkInIso : null,
          reason: manReason,
          notes: manNotes,
          evidenceNotes: manEvidence.trim() || null,
        },
      });
    },
    onSuccess: () => {
      toast.success("Manual attendance request submitted for approval");
      setManNotes("");
      setManEvidence("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "manual-attendance"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "manual-shifts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const otMut = useMutation({
    mutationFn: () =>
      api("/supervisor/overtime-requests", {
        method: "POST",
        json: {
          employeeId: otEmpId,
          siteId: otSiteId || session?.sites?.[0]?.id,
          shiftDate: date,
          requestedHours: Number(otHours || 1),
          reason: otReason,
        },
      }),
    onSuccess: () => {
      toast.success("Overtime recommendation submitted");
      setOtReason("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "overtime"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportMut = useMutation({
    mutationFn: ({ reportType, format }: { reportType: "daily_attendance" | "monthly_attendance"; format: "csv" | "pdf" }) =>
      api<{ csv: string }>("/supervisor/exports", {
        method: "POST",
        json: { reportType, siteId: selectedSiteId, date, month, format: "csv" },
      }).then((res) => ({ ...res, reportType, format })),
    onSuccess: ({ csv, reportType, format }) => {
      if (format === "pdf") {
        const { headers, rows } = parseCsvRows(csv);
        const saved = downloadTablePdf({
          title: `Supervisor ${reportType.replaceAll("_", " ").replace(/\b\w/g, (m) => m.toUpperCase())}`,
          filtersSummary: `Date: ${date} | Month: ${month}${selectedSiteId ? ` | Site ID: ${selectedSiteId}` : ""}`,
          headers: headers.length > 0 ? headers : ["Attendance Records"],
          rows,
          filename: `rajcommando-${reportType}-${date}.pdf`,
        });
        toast.success("Site-scoped PDF downloaded", saved);
      } else {
        downloadCsvContent(`${reportType}-${date}.csv`, csv);
        toast.success("Site-scoped CSV downloaded");
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;

  const sum = attData?.summary || {};
  const records = attData?.records || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            {lang === "hi" ? "हाजिरी व सत्यापन" : "Attendance & Verification"}
          </h1>
          <p className="text-xs text-slate">Field attendance verification, geofence/QR evidence review, corrections & exports</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" className="w-40" value={date} onChange={(e) => setDate(e.target.value)} />
          {canSup("supervisor.reports.export") && (
            <>
              <Button
                size="sm"
                variant="outline"
                isLoading={exportMut.isPending && exportMut.variables?.format === "csv"}
                onClick={() => exportMut.mutate({ reportType: tab === "monthly" ? "monthly_attendance" : "daily_attendance", format: "csv" })}
              >
                <Download className="h-3.5 w-3.5" /> Download CSV
              </Button>
              <Button
                size="sm"
                variant="outline"
                isLoading={exportMut.isPending && exportMut.variables?.format === "pdf"}
                onClick={() => exportMut.mutate({ reportType: tab === "monthly" ? "monthly_attendance" : "daily_attendance", format: "pdf" })}
              >
                <FileText className="h-3.5 w-3.5" /> Download PDF
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Live Attendance Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-9">
        {[
          { l: "Scheduled", v: sum.scheduled || 0 },
          { l: "Checked In", v: sum.checkedIn || 0 },
          { l: "Checked Out", v: sum.checkedOut || 0 },
          { l: "Present", v: sum.present || 0 },
          { l: "Absent", v: sum.absent || 0 },
          { l: "Late", v: sum.late || 0 },
          { l: "Pending Review", v: sum.pendingVerification || 0 },
          { l: "Missing Out", v: sum.missingCheckouts || 0 },
          { l: "On Leave", v: sum.onLeave || 0 },
        ].map((item) => (
          <Card key={item.l} className="p-3 text-center">
            <p className="text-[11px] font-semibold uppercase text-slate">{item.l}</p>
            <p className="mt-1 text-xl font-bold">{item.v}</p>
          </Card>
        ))}
      </div>

      {/* Subtabs */}
      <div className="flex flex-wrap gap-2 border-b pb-2">
        {[
          { id: "daily", label: "Daily & Live Verification" },
          { id: "corrections", label: `Corrections (${(corrData?.corrections || []).length})` },
          { id: "manual", label: `Manual Fallback (${(manualData?.requests || []).length})` },
          { id: "monthly", label: "Monthly & Overtime" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as any)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === item.id ? "bg-royal text-white" : "bg-white text-navy hover:bg-cloud dark:bg-slate-900 dark:text-slate-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {flagTarget && (
        <Card className="space-y-3 border-amber-400 bg-amber-50 p-4 text-navy">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold">Flag / Request Clarification — {flagTarget.full_name} ({flagTarget.site_name})</p>
            <button type="button" onClick={() => setFlagTarget(null)}><X className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <select value={flagDecision} onChange={(e) => setFlagDecision(e.target.value as any)} className="h-10 rounded border bg-white px-3 text-sm">
              <option value="flagged">Flag Attendance Exception</option>
              <option value="clarification_requested">Request Employee Clarification</option>
            </select>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={flagEscalate} onChange={(e) => setFlagEscalate(e.target.checked)} />
              Escalate suspicious record to Operations Manager
            </label>
          </div>
          <Textarea placeholder="Enter verification remarks / reason..." value={flagReason} onChange={(e) => setFlagReason(e.target.value)} />
          <Button disabled={!flagReason.trim() || flagMut.isPending} onClick={() => flagMut.mutate()}>
            Submit Flag
          </Button>
        </Card>
      )}

      {tab === "daily" && (() => {
        const sessions = attData?.sessions ?? records;
        const attPagination = attData?.pagination;
        const outstandingCount = Number(attData?.summary?.outstandingPending ?? 0);
        const formatMins = (m: number | null | undefined) => (m == null ? "—" : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`);
        const eligibleIds = sessions
          .filter((r: any) => !r.is_incomplete && ["pending", "needs_review", "pending_verification"].includes(r.validation_status) && r.employee_id !== session?.user?.employeeId)
          .map((r: any) => r.id);

        return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(["today", "pending", "outstanding", "approved", "rejected", "incomplete", "all"] as const).map((f) => (
                <Button
                  key={f}
                  size="sm"
                  variant={attFilter === f ? "default" : "outline"}
                  onClick={() => {
                    setAttFilter(f);
                    setAttPage(1);
                    setSelectedIds([]);
                    if (f === "outstanding") setAllDates(true);
                    if (f === "today") setAllDates(false);
                  }}
                >
                  {f === "today"
                    ? "Today"
                    : f === "pending"
                      ? `Pending Verification`
                      : f === "outstanding"
                        ? `Outstanding (${outstandingCount})`
                        : f === "incomplete"
                          ? "Incomplete"
                          : f.charAt(0).toUpperCase() + f.slice(1)}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Input
                type="date"
                disabled={allDates}
                value={date}
                onChange={(e) => { setDate(e.target.value); setAttPage(1); }}
                className="h-8 w-36"
              />
              <label className="inline-flex items-center gap-1">
                <input type="checkbox" checked={allDates} onChange={(e) => { setAllDates(e.target.checked); setAttPage(1); }} />
                All Dates
              </label>
              <Input
                placeholder="Search guard..."
                value={attSearch}
                onChange={(e) => { setAttSearch(e.target.value); setAttPage(1); }}
                className="h-8 w-40"
              />
            </div>
            {canSup("supervisor.attendance.verify") && eligibleIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={selectedIds.length > 0 && selectedIds.length === eligibleIds.length}
                    onChange={(e) => setSelectedIds(e.target.checked ? eligibleIds : [])}
                  />
                  Select All ({eligibleIds.length})
                </label>
                <Button
                  size="sm"
                  disabled={!selectedIds.length || bulkVerifyMut.isPending}
                  onClick={() => {
                    const selectedFlagged = sessions.filter((s: any) => selectedIds.includes(s.id) && s.is_flagged_exception);
                    if (selectedFlagged.length > 0) {
                      setReviewModal({
                        ids: selectedIds,
                        decision: "approved",
                        label: `${selectedIds.length} selected (${selectedFlagged.length} flagged)`,
                        flaggedReasons: Array.from(new Set(selectedFlagged.flatMap((s: any) => s.flag_reasons || []))),
                      });
                    } else {
                      bulkVerifyMut.mutate({ ids: selectedIds, decision: "approved" });
                    }
                  }}
                >
                  Approve Selected ({selectedIds.length})
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={!selectedIds.length || bulkVerifyMut.isPending}
                  onClick={() => setReviewModal({ ids: selectedIds, decision: "rejected", label: `${selectedIds.length} selected record(s)` })}
                >
                  Reject Selected ({selectedIds.length})
                </Button>
              </div>
            )}
          </div>

          {reviewModal && (
            <Card className={`space-y-3 p-4 ${reviewModal.decision === "rejected" ? "border-red-300 bg-red-50" : "border-amber-300 bg-amber-50"}`}>
              <div className="flex items-center justify-between">
                <p className={`text-sm font-bold ${reviewModal.decision === "rejected" ? "text-red-900" : "text-amber-900"}`}>
                  {reviewModal.decision === "rejected" ? "Reject Attendance" : "Reason Required for Flagged Approval"}: {reviewModal.label}
                </p>
                <Button size="sm" variant="ghost" onClick={() => setReviewModal(null)}>Cancel</Button>
              </div>
              {reviewModal.flaggedReasons && reviewModal.flaggedReasons.length > 0 && (
                <p className="text-xs text-amber-800">Exceptions: {reviewModal.flaggedReasons.join(" · ")}</p>
              )}
              <Input
                value={reviewReason}
                onChange={(e) => setReviewReason(e.target.value)}
                placeholder="Mandatory audit reason (min 3 chars, shown to guard) *"
                className="bg-white"
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant={reviewModal.decision === "rejected" ? "danger" : "default"}
                  disabled={reviewReason.trim().length < 3 || rejectMut.isPending || bulkVerifyMut.isPending}
                  onClick={() => {
                    if (reviewModal.ids.length === 1) {
                      rejectMut.mutate({ id: reviewModal.ids[0], decision: reviewModal.decision, remarks: reviewReason.trim() });
                    } else {
                      bulkVerifyMut.mutate({ ids: reviewModal.ids, decision: reviewModal.decision, remarks: reviewReason.trim() });
                    }
                  }}
                >
                  {reviewModal.decision === "rejected" ? "Confirm Rejection" : "Confirm Approval with Reason"}
                </Button>
              </div>
            </Card>
          )}

          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-cloud uppercase text-slate dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-3 w-8"></th>
                  <th className="px-3 py-3">Employee</th>
                  <th className="px-3 py-3">Site &amp; Shift</th>
                  <th className="px-3 py-3">Check-In / Out</th>
                  <th className="px-3 py-3">GPS Evidence</th>
                  <th className="px-3 py-3">Worked / Short / OT</th>
                  <th className="px-3 py-3">Verification</th>
                  <th className="px-3 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sessions.map((r: any) => {
                  const isPending = ["pending", "needs_review", "pending_verification"].includes(r.validation_status);
                  const isSelf = r.employee_id === session?.user?.employeeId;
                  const canAct = canSup("supervisor.attendance.verify") && isPending && !isSelf;
                  return (
                  <tr key={r.id}>
                    <td className="px-3 py-3">
                      {canAct && !r.is_incomplete && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(r.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id)))
                          }
                        />
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold">{r.full_name}</p>
                      <p className="font-mono text-[11px] text-slate">{r.employee_code}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold">{r.site_name}</p>
                      <p className="text-slate">{r.shift_name || (r.scheduled_start ? `${r.scheduled_start}–${r.scheduled_end}` : "Scheduled duty")}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px]">
                      <p>In: {r.check_in_at ? formatDateTimeIST(r.check_in_at) : formatDateTimeIST(r.recorded_at)}</p>
                      <p>
                        Out:{" "}
                        {r.check_out_at ? (
                          formatDateTimeIST(r.check_out_at)
                        ) : r.operational_status === "on_duty" || r.operational_status === "awaiting_checkout" ? (
                          <span className="font-sans font-semibold text-royal">{r.operational_label || "On Duty"}</span>
                        ) : (
                          <span className="font-sans font-semibold text-red-600">{r.operational_label || "Missing Checkout"}</span>
                        )}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-slate">
                      <AttendanceLocation record={r} />
                    </td>
                    <td className="px-3 py-3 font-mono">
                      <p className="font-semibold">Worked: {formatMins(r.actual_work_minutes)}</p>
                      <p className="text-amber-700">Short: {formatMins(r.short_minutes)}</p>
                      <p className="text-emerald-700">OT: {formatMins(r.potential_overtime_minutes)}</p>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={r.is_incomplete ? "warning" : r.validation_status === "validated" ? "success" : r.flagged || r.validation_status === "rejected" ? "danger" : "warning"}>
                        {r.is_incomplete ? (r.operational_label || "Incomplete") : (r.operational_label || translateSupStatus(r.validation_status, lang))}
                      </Badge>
                      {r.is_flagged_exception && <Badge variant="warning" className="ml-1">Flagged</Badge>}
                      {r.verification_remarks && <p className="mt-0.5 max-w-[140px] truncate text-[10px] text-slate">{r.verification_remarks}</p>}
                      {r.verified_by_name && <p className="text-[10px] text-slate">By {r.verified_by_name}</p>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {canAct && (
                          <>
                            <Button
                              size="sm"
                              disabled={Boolean(r.is_incomplete) || verifyMut.isPending}
                              title={r.is_incomplete ? "Cannot approve when check-out is missing" : "Approve attendance"}
                              onClick={() => {
                                if (r.is_flagged_exception) {
                                  setReviewModal({
                                    ids: [r.id],
                                    decision: "approved",
                                    label: `${r.full_name} (${r.duty_date || date})`,
                                    flaggedReasons: r.flag_reasons || [],
                                  });
                                } else {
                                  verifyMut.mutate(r.id);
                                }
                              }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-600"
                              disabled={rejectMut.isPending}
                              onClick={() => setReviewModal({ ids: [r.id], decision: "rejected", label: `${r.full_name} (${r.duty_date || date})`, flaggedReasons: r.flag_reasons || [] })}
                            >
                              Reject
                            </Button>
                          </>
                        )}
                        {isSelf && <span className="text-[10px] text-slate">Admin verifies</span>}
                        {canSup("supervisor.attendance.flag") && (
                          <Button size="sm" variant="outline" onClick={() => setFlagTarget(r)}>
                            <Flag className="h-3.5 w-3.5" /> Flag
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {sessions.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate">
                      <Clock className="mx-auto mb-1 h-5 w-5" />
                      No attendance logs for {date}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {attPagination && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-slate-50 px-4 py-2 text-xs text-slate">
                <span>
                  Showing {attPagination.total === 0 ? 0 : (attPagination.page - 1) * attPagination.pageSize + 1}–{Math.min(attPagination.total, attPagination.page * attPagination.pageSize)} of {attPagination.total}
                </span>
                <div className="flex items-center gap-2">
                  <select className="h-7 rounded border bg-white px-1.5 text-xs" value={attPageSize} onChange={(e) => { setAttPageSize(Number(e.target.value)); setAttPage(1); }}>
                    {[10, 25, 50, 100].map((sz) => <option key={sz} value={sz}>{sz} / page</option>)}
                  </select>
                  <Button size="sm" variant="outline" disabled={attPage <= 1} onClick={() => setAttPage((p) => Math.max(1, p - 1))}>Previous</Button>
                  <Button size="sm" variant="outline" disabled={!attPagination.hasMore} onClick={() => setAttPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </Card>

          {(attData?.missingCheckins || []).length > 0 && (
            <Card className="border-red-200 bg-red-50/60 p-4 text-sm">
              <p className="font-bold text-red-900">Missing Scheduled Check-ins ({attData!.missingCheckins.length})</p>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {attData!.missingCheckins.map((mc: any) => (
                  <div key={mc.id} className="flex items-center justify-between rounded bg-white p-2.5 text-xs">
                    <span><strong>{mc.full_name}</strong> · {mc.site_name} ({mc.start_time}–{mc.end_time})</span>
                    <Button size="sm" variant="outline" onClick={() => { setManEmpId(mc.employee_id); setManSiteId(mc.site_id); setTab("manual"); }}>
                      Manual Request
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
        );
      })()}

      {tab === "corrections" && (
        <Card className="space-y-3 p-4">
          <h2 className="text-sm font-bold">Employee Attendance Correction Requests</h2>
          {(corrData?.corrections || []).length === 0 ? (
            <p className="text-sm text-slate">No attendance correction requests.</p>
          ) : (
            <div className="divide-y text-sm">
              {corrData!.corrections.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{c.full_name} ({c.employee_code}) · {c.site_name}</p>
                    <p className="text-xs text-slate">Date: {c.shift_date} · Reason: {c.reason}</p>
                    {c.supervisor_recommendation && (
                      <p className="text-xs font-semibold text-royal">
                        Supervisor Recommendation: {c.supervisor_recommendation}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{translateSupStatus(c.status, lang)}</Badge>
                    {c.status === "pending" && canSup("supervisor.attendance.request_correction") && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => corrReviewMut.mutate({ id: c.id, action: "recommend_approve", notes: "Verified operational duty" })}>
                          Recommend Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const notes = await promptAction({
                              title: "Recommend Rejection",
                              description: "Provide justification for recommending rejection of this correction request.",
                              inputLabel: "Rejection Reason",
                              initialValue: "No supporting duty presence",
                              variant: "danger",
                              confirmText: "Recommend Reject",
                            });
                            if (notes) corrReviewMut.mutate({ id: c.id, action: "recommend_reject", notes });
                          }}
                        >
                          Recommend Reject
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => corrReviewMut.mutate({ id: c.id, action: "request_info", notes: "Please provide supervisor clarification" })}>
                          Request Info
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "manual" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="space-y-3 p-4 lg:col-span-5">
            <h2 className="text-sm font-bold">Submit Manual Attendance Request</h2>
            <p className="text-xs text-slate">Select original duty date and shift. Operations/HR approval is enforced before payroll.</p>
            <select value={manSiteId || session?.sites?.[0]?.id || ""} onChange={(e) => { setManSiteId(e.target.value); setManShiftId(""); }} className="h-10 w-full rounded border px-3 text-sm">
              {(session?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={manEmpId} onChange={(e) => { setManEmpId(e.target.value); setManShiftId(""); }} className="h-10 w-full rounded border px-3 text-sm">
              <option value="">Select Employee...</option>
              {(wfData?.workforce || []).map((w) => <option key={w.id} value={w.id}>{w.full_name} ({w.employee_code})</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" label="Original Duty Date" value={manDutyDate} onChange={(e) => { setManDutyDate(e.target.value); setManShiftId(""); }} />
              <div>
                <label className="mb-1 block text-xs font-medium text-slate">Original Shift</label>
                <select value={manShiftId} onChange={(e) => setManShiftId(e.target.value)} className="h-10 w-full rounded border px-2 text-sm">
                  <option value="">Auto-match shift</option>
                  {(manShiftsData?.shifts || []).map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.name || "Shift"} ({sh.start_time}–{sh.end_time}){sh.open_check_in_id ? " · Open In" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={manType} onChange={(e) => setManType(e.target.value as any)} className="h-10 rounded border px-2 text-sm">
                <option value="check_in">Missing Check-In</option>
                <option value="check_out">Missing Check-Out</option>
                <option value="both">Both Punches (Full Shift)</option>
              </select>
              <select value={manReason} onChange={(e) => setManReason(e.target.value)} className="h-10 rounded border px-2 text-sm">
                <option value="gps_failed">GPS Failed</option>
                <option value="phone_unavailable">Phone Unavailable</option>
                <option value="internet_unavailable">Internet Unavailable</option>
                <option value="qr_failed">QR Scan Failed</option>
                <option value="account_inaccessible">Account Inaccessible</option>
                <option value="missing_punch">Missing Punch</option>
                <option value="wrong_timing">Incorrect Punch Timing</option>
                <option value="other">Other Verified Evidence</option>
              </select>
            </div>
            <Input
              type="datetime-local"
              label={manType === "both" ? "Confirmed Check-In (IST)" : "Confirmed Punch Time (IST)"}
              value={manTime}
              onChange={(e) => setManTime(e.target.value)}
            />
            {manType === "both" && (
              <Input
                type="datetime-local"
                label="Confirmed Check-Out (IST)"
                value={manCheckOutTime}
                onChange={(e) => setManCheckOutTime(e.target.value)}
              />
            )}
            <Input placeholder="Evidence reference (logbook register #, CCTV / witness)..." value={manEvidence} onChange={(e) => setManEvidence(e.target.value)} />
            <Textarea placeholder="Operational verification notes / reason..." value={manNotes} onChange={(e) => setManNotes(e.target.value)} />
            <Button disabled={!manEmpId || manNotes.trim().length < 3 || manualMut.isPending} onClick={() => manualMut.mutate()}>
              Submit Manual Request
            </Button>
          </Card>

          <Card className="space-y-3 p-4 lg:col-span-7">
            <h2 className="text-sm font-bold">Manual Attendance Request Queue</h2>
            {(manualData?.requests || []).length === 0 ? (
              <p className="text-sm text-slate">No manual requests submitted.</p>
            ) : (
              <div className="divide-y text-sm">
                {manualData!.requests.map((mr) => (
                  <div key={mr.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold">
                        {mr.full_name} · {mr.site_name} ({mr.type}) {mr.duty_date ? `· ${mr.duty_date}` : ""}
                      </p>
                      <p className="text-xs text-slate">
                        {mr.shift_name ? `${mr.shift_name} (${mr.shift_start}–${mr.shift_end}) · ` : ""}
                        {mr.reported_at} · {mr.reason} — {mr.notes}
                      </p>
                      {mr.review_notes && <p className="text-[11px] text-slate">Review: {mr.review_notes}</p>}
                    </div>
                    <Badge>{translateSupStatus(mr.status, lang)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "monthly" && (
        <div className="space-y-5">
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Monthly Workforce Attendance Summary</h2>
              <Input type="month" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-cloud text-xs uppercase text-slate">
                  <tr>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Site</th>
                    <th className="px-3 py-2">Present</th>
                    <th className="px-3 py-2">Absent</th>
                    <th className="px-3 py-2">Late</th>
                    <th className="px-3 py-2">Leaves</th>
                    <th className="px-3 py-2">Hours</th>
                    <th className="px-3 py-2">OT Approved</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(monthlyData?.summary || []).map((row) => (
                    <tr key={`${row.employee_id}-${row.site_name}`}>
                      <td className="px-3 py-2 font-semibold">{row.full_name} ({row.employee_code})</td>
                      <td className="px-3 py-2">{row.site_name}</td>
                      <td className="px-3 py-2">{row.present_shifts}</td>
                      <td className="px-3 py-2">{row.absent_shifts}</td>
                      <td className="px-3 py-2">{row.late_arrivals}</td>
                      <td className="px-3 py-2">{row.approved_leaves}</td>
                      <td className="px-3 py-2">{row.recorded_hours}h</td>
                      <td className="px-3 py-2">{row.approved_overtime_hours}h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="grid gap-4 p-4 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-5">
              <h3 className="text-sm font-bold">Recommend Overtime</h3>
              <p className="text-xs text-slate">Requires recorded attendance on {date}; payroll/salary is calculated by Finance.</p>
              <select value={otSiteId || session?.sites?.[0]?.id || ""} onChange={(e) => setOtSiteId(e.target.value)} className="h-9 w-full rounded border px-2 text-sm">
                {(session?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={otEmpId} onChange={(e) => setOtEmpId(e.target.value)} className="h-9 w-full rounded border px-2 text-sm">
                <option value="">Select Employee...</option>
                {(wfData?.workforce || []).map((w) => <option key={w.id} value={w.id}>{w.full_name}</option>)}
              </select>
              <Input type="number" min="1" max="12" value={otHours} onChange={(e) => setOtHours(e.target.value)} placeholder="Hours" />
              <Input value={otReason} onChange={(e) => setOtReason(e.target.value)} placeholder="Reason (shift coverage, extra guard duty)" />
              <Button size="sm" disabled={!otEmpId || !otReason.trim() || otMut.isPending} onClick={() => otMut.mutate()}>
                Recommend Overtime
              </Button>
            </div>
            <div className="space-y-2 lg:col-span-7">
              <h3 className="text-sm font-bold">Overtime Recommendations</h3>
              {(otData?.overtime || []).map((o) => (
                <div key={o.id} className="flex justify-between rounded border p-2.5 text-xs">
                  <span><strong>{o.full_name}</strong> · {o.shift_date} · {o.requested_hours}h — {o.reason}</span>
                  <Badge>{o.status}</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

// ─── MODULE 06: LEAVE REQUESTS REVIEW ─────────────────────────────────────────

export function SupervisorLeavePage() {
  const { selectedSiteId, lang, canSup } = useSupervisorPortal();
  const qc = useQueryClient();
  const [selectedLeave, setSelectedLeave] = useState<any | null>(null);
  const [notes, setNotes] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor", "leave", selectedSiteId],
    queryFn: () => api<{ requests: any[] }>(`/supervisor/leave?siteId=${encodeURIComponent(selectedSiteId)}`),
  });

  const { data: leaveDetail } = useQuery({
    queryKey: ["supervisor", "leave-detail", selectedLeave?.id],
    queryFn: () => api<{ leave: any; affectedShifts: any[] }>(`/supervisor/leave/${selectedLeave.id}`),
    enabled: Boolean(selectedLeave),
  });

  const reviewMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) =>
      api(`/supervisor/leave/${id}/review`, { method: "POST", json: { decision, notes } }),
    onSuccess: () => {
      toast.success("Leave operational review submitted");
      setSelectedLeave(null);
      setNotes("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "leave"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "dashboard"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const list = data?.requests || [];
  const pendingCount = list.filter((r) => r.status === "pending").length;
  const approvedCount = list.filter((r) => r.status === "approved").length;
  const rejectedCount = list.filter((r) => r.status === "rejected").length;

  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-bold">{lang === "hi" ? "छुट्टी अनुरोध समीक्षा" : "Leave Requests Review"}</h1>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs text-slate">Pending</p><p className="mt-1 text-2xl font-bold text-amber-600">{pendingCount}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate">Approved</p><p className="mt-1 text-2xl font-bold text-emerald-700">{approvedCount}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate">Rejected</p><p className="mt-1 text-2xl font-bold text-red-600">{rejectedCount}</p></Card>
      </div>

      {selectedLeave && (
        <Card className="space-y-3 border-royal/40 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">
              Operational Impact Review — {selectedLeave.full_name} ({selectedLeave.start_date} → {selectedLeave.end_date})
            </h2>
            <button type="button" onClick={() => setSelectedLeave(null)}><X className="h-4 w-4" /></button>
          </div>
          <p className="text-xs text-slate">Leave Type: {selectedLeave.leave_type} · Balance: {selectedLeave.balance_days ?? "N/A"} days</p>
          <p className="text-xs"><strong>Affected Duty Shifts ({leaveDetail?.affectedShifts?.length ?? selectedLeave.affected_shifts_count}):</strong></p>
          <div className="space-y-1 text-xs">
            {(leaveDetail?.affectedShifts || []).map((sh) => (
              <div key={sh.id} className="rounded bg-cloud px-3 py-1.5">{sh.site_name} · {sh.shift_date} ({sh.start_time}–{sh.end_time})</div>
            ))}
          </div>
          <Textarea placeholder="Add supervisor coverage impact notes or clarification..." value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => reviewMut.mutate({ id: selectedLeave.id, decision: "recommend_approve" })}>
              Recommend Approval
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Recommend Leave Rejection",
                  description: `Recommend rejecting ${selectedLeave.leave_type} leave request?`,
                  confirmText: "Recommend Reject",
                  variant: "danger",
                });
                if (ok) reviewMut.mutate({ id: selectedLeave.id, decision: "recommend_reject" });
              }}
            >
              Recommend Rejection
            </Button>
            <Button size="sm" variant="outline" onClick={() => reviewMut.mutate({ id: selectedLeave.id, decision: "clarification" })}>
              Request Clarification
            </Button>
            {canSup("supervisor.leave.approve_final") && (
              <Button size="sm" variant="danger" onClick={() => reviewMut.mutate({ id: selectedLeave.id, decision: "approved" })}>
                Final Approve (Authorized)
              </Button>
            )}
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-cloud text-xs uppercase text-slate dark:bg-slate-800">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Leave Dates</th>
              <th className="px-4 py-3">Affected Shifts</th>
              <th className="px-4 py-3">Supervisor Rec.</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((lr) => (
              <tr key={lr.id}>
                <td className="px-4 py-3 font-semibold">{lr.full_name} ({lr.employee_code})</td>
                <td className="px-4 py-3 text-xs">{lr.site_name}</td>
                <td className="px-4 py-3 text-xs">
                  <p className="font-semibold">{lr.leave_type}</p>
                  <p className="text-slate">{lr.start_date} → {lr.end_date}</p>
                </td>
                <td className="px-4 py-3 text-xs">{lr.affected_shifts_count} shift(s)</td>
                <td className="px-4 py-3 text-xs">
                  {lr.supervisor_recommendation ? <Badge>{translateSupStatus(lr.supervisor_recommendation, lang)}</Badge> : "—"}
                </td>
                <td className="px-4 py-3"><Badge>{translateSupStatus(lr.status, lang)}</Badge></td>
                <td className="px-4 py-3">
                  {lr.status === "pending" && (
                    <Button size="sm" variant="outline" onClick={() => setSelectedLeave(lr)}>
                      Review
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

// ─── MODULE 07: REPLACEMENTS COORDINATION ─────────────────────────────────────

export function SupervisorReplacementsPage() {
  const { session, selectedSiteId, lang, canSup } = useSupervisorPortal();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [repSiteId, setRepSiteId] = useState("");
  const [repShiftId, setRepShiftId] = useState("");
  const [repDesig, setRepDesig] = useState("Security Guard");
  const [repDate, setRepDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [repReason, setRepReason] = useState("Employee absent");
  const [repPriority, setRepPriority] = useState("high");
  const [repInstructions, setRepInstructions] = useState("");
  const [activeRepForCandidate, setActiveRepForCandidate] = useState<any | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor", "replacements", selectedSiteId],
    queryFn: () =>
      api<{ replacements: any[]; uncoveredShifts: any[] }>(
        `/supervisor/replacements?siteId=${encodeURIComponent(selectedSiteId)}`,
      ),
  });

  const { data: candidatesData } = useQuery({
    queryKey: ["supervisor", "eligible-workforce", activeRepForCandidate?.id],
    queryFn: () =>
      api<{ candidates: any[] }>(
        `/supervisor/replacements/eligible-workforce?siteId=${encodeURIComponent(activeRepForCandidate.site_id)}&date=${encodeURIComponent(activeRepForCandidate.shift_date || repDate)}`,
      ),
    enabled: Boolean(activeRepForCandidate),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api("/supervisor/replacements", {
        method: "POST",
        json: {
          siteId: repSiteId || session?.sites?.[0]?.id,
          shiftId: repShiftId || null,
          requiredDesignation: repDesig,
          shiftDate: repDate,
          reason: repReason,
          priority: repPriority,
          instructions: repInstructions,
        },
      }),
    onSuccess: () => {
      toast.success("Replacement request sent to Operations");
      setShowForm(false);
      setRepShiftId("");
      setRepInstructions("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "replacements"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const recMut = useMutation({
    mutationFn: ({ repId, empId }: { repId: string; empId: string }) =>
      api(`/supervisor/replacements/${repId}/recommend`, { method: "POST", json: { employeeId: empId } }),
    onSuccess: () => {
      toast.success("Candidate recommended to Operations");
      setActiveRepForCandidate(null);
      void qc.invalidateQueries({ queryKey: ["supervisor", "replacements"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{lang === "hi" ? "रिप्लेसमेंट समन्वय" : "Replacements"}</h1>
          <p className="text-xs text-slate">Uncovered shift requests & eligible candidate recommendations</p>
        </div>
        {canSup("supervisor.replacements.request") && (
          <Button size="sm" onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" /> Request Replacement
          </Button>
        )}
      </div>

      {showForm && (
        <Card className="space-y-3 border-royal/40 p-4">
          <h2 className="text-sm font-bold">New Replacement Request</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <select value={repSiteId || session?.sites?.[0]?.id || ""} onChange={(e) => setRepSiteId(e.target.value)} className="h-10 rounded border px-2 text-sm">
              {(session?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <Input type="date" value={repDate} onChange={(e) => setRepDate(e.target.value)} />
            <Input value={repDesig} onChange={(e) => setRepDesig(e.target.value)} placeholder="Designation" />
            <select value={repReason} onChange={(e) => setRepReason(e.target.value)} className="h-10 rounded border px-2 text-sm">
              <option value="Employee absent">Employee absent</option>
              <option value="Approved leave">Approved leave</option>
              <option value="Medical emergency">Medical emergency</option>
              <option value="Employee unavailable">Employee unavailable</option>
              <option value="Client service concern">Client service concern</option>
              <option value="Additional temporary coverage">Additional temporary coverage</option>
            </select>
            <select value={repPriority} onChange={(e) => setRepPriority(e.target.value)} className="h-10 rounded border px-2 text-sm">
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent Priority</option>
            </select>
            <Input value={repInstructions} onChange={(e) => setRepInstructions(e.target.value)} placeholder="Instructions / shift window..." />
          </div>
          <Button disabled={createMut.isPending} onClick={() => createMut.mutate()}>Submit Request</Button>
        </Card>
      )}

      {(data?.uncoveredShifts || []).length > 0 && (
        <Card className="space-y-2 border-amber-300 bg-amber-50/70 p-4 text-sm text-navy">
          <p className="font-bold">Uncovered Shifts Needing Replacement ({data!.uncoveredShifts.length})</p>
          <div className="grid gap-2 md:grid-cols-2">
            {data!.uncoveredShifts.map((sh) => (
              <div key={sh.id} className="flex items-center justify-between rounded bg-white p-2.5 text-xs">
                <span><strong>{sh.site_name}</strong> · {sh.shift_date} ({sh.start_time}–{sh.end_time})</span>
                <Button
                  size="sm"
                  onClick={() => {
                    setRepSiteId(sh.site_id);
                    setRepShiftId(sh.id);
                    setRepDate(sh.shift_date);
                    setShowForm(true);
                  }}
                >
                  Request Coverage
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {activeRepForCandidate && (
        <Card className="space-y-3 border-royal/40 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Eligible Candidates for {activeRepForCandidate.site_name}</h2>
            <button type="button" onClick={() => setActiveRepForCandidate(null)}><X className="h-4 w-4" /></button>
          </div>
          {(candidatesData?.candidates || []).length === 0 ? (
            <p className="text-sm text-slate">No available verified employees without shift conflicts.</p>
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {candidatesData!.candidates.map((cand) => (
                <div key={cand.id} className="flex items-center justify-between rounded border p-2.5 text-xs">
                  <div>
                    <p className="font-semibold">{cand.full_name} ({cand.employee_code})</p>
                    <p className="text-slate">{cand.designation} · {cand.training_status} · {cand.active_deployments} active sites</p>
                  </div>
                  <Button size="sm" onClick={() => recMut.mutate({ repId: activeRepForCandidate.id, empId: cand.id })}>
                    Recommend
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-cloud text-xs uppercase text-slate dark:bg-slate-800">
            <tr>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Reason & Priority</th>
              <th className="px-4 py-3">Suggested / Assigned</th>
              <th className="px-4 py-3">Workflow Stage</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {(data?.replacements || []).map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-semibold">{r.site_name}</td>
                <td className="px-4 py-3 text-xs">
                  <p>{r.reason}</p>
                  <p className="text-slate">Priority: {r.priority || "medium"}</p>
                </td>
                <td className="px-4 py-3 text-xs">
                  {r.assigned_name ? `Assigned: ${r.assigned_name}` : r.suggested_name ? `Suggested: ${r.suggested_name}` : "Unassigned"}
                </td>
                <td className="px-4 py-3"><Badge>{translateSupStatus(r.workflow_stage, lang)}</Badge></td>
                <td className="px-4 py-3">
                  {["open", "submitted", "under_review", "candidate_identified"].includes(r.status) &&
                    canSup("supervisor.replacements.recommend") && (
                      <Button size="sm" variant="outline" onClick={() => setActiveRepForCandidate(r)}>
                        <RefreshCw className="h-3.5 w-3.5" /> Recommend Candidate
                      </Button>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
