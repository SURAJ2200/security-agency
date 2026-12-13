import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { useSubmissionLock } from "@/lib/submission-lock";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  Shield,
  ShieldCheck,
  Volume2,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useSimpleEmployee } from "@/components/layout/SimpleEmployeeLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { translateEmpStatus } from "@/lib/employee-i18n";

const OFFLINE_QUEUE_KEY = "sentricore_emp_offline_att";

type OfflineAttempt = {
  clientSyncId: string;
  siteId: string;
  type: "check_in" | "check_out";
  offlineRecordedAt: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
};

function readOfflineQueue(accountId: string): OfflineAttempt[] {
  try {
    return JSON.parse(localStorage.getItem(`${OFFLINE_QUEUE_KEY}:${accountId}`) || "[]");
  } catch {
    return [];
  }
}

function writeOfflineQueue(accountId: string, items: OfflineAttempt[]) {
  localStorage.setItem(`${OFFLINE_QUEUE_KEY}:${accountId}`, JSON.stringify(items));
}

// ─── MODULE 01: DASHBOARD / HOME ──────────────────────────────────────────────

export function SimpleEmployeeHomePage() {
  const { lang, t, speak, homeData, isLoading, refetchHome } = useSimpleEmployee();

  const { data: dutyData } = useQuery({
    queryKey: ["employee", "duty"],
    queryFn: () => api<{ shifts: any[] }>("/employee/duty"),
    enabled: Boolean(homeData?.employee),
  });

  if (isLoading) return <DashboardSkeleton metrics={4} charts={0} rows={3} />;
  if (!homeData?.employee) {
    return (
      <Card className="space-y-3 p-6 text-center">
        <p className="text-base font-semibold">{t.noDutyToday}</p>
        <Button className="min-h-[48px] w-full md:w-auto" onClick={refetchHome}>
          {t.retry}
        </Button>
      </Card>
    );
  }

  const emp = homeData.employee;
  const duty = homeData.duty;
  const state = homeData.dutyState as
    | "not_started"
    | "checked_in"
    | "completed"
    | "pending_verification"
    | "no_duty"
    | "on_leave";

  const stateLabel =
    state === "checked_in"
      ? t.endDuty
      : state === "completed"
        ? t.dutyCompleted
        : state === "pending_verification"
          ? t.underReview
          : state === "on_leave"
            ? t.leaveApproved
            : state === "not_started"
              ? t.startDuty
              : t.noDutyToday;

  const dutyInstructionText = duty
    ? lang === "hi"
      ? `आज की ड्यूटी ${duty.site_name} पर है। समय ${duty.start_time} से ${duty.end_time} तक। ${duty.security_instructions || ""}`
      : `Today's duty is at ${duty.site_name}, from ${duty.start_time} to ${duty.end_time}. ${duty.security_instructions || ""}`
    : t.noDutyToday;

  const upcomingShifts = dutyData?.shifts || [];

  return (
    <div className="space-y-6">
      {/* Desktop/Tablet Summary KPI Row */}
      <div className="hidden gap-4 md:grid md:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.dutyStatus}</p>
          <p className="mt-1 text-lg font-bold text-navy">{stateLabel}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.dutyLocation}</p>
          <p className="mt-1 truncate text-base font-bold text-navy">{duty?.site_name || t.unassigned}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.shiftWindow}</p>
          <p className="mt-1 text-lg font-bold text-navy">
            {duty ? `${duty.start_time} – ${duty.end_time}` : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.messages}</p>
          <p className="mt-1 text-lg font-bold text-royal">
            {homeData.unreadCount || 0} {t.unreadLabel}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left / Main Column */}
        <div className="space-y-4 lg:col-span-7">
          {/* Employee Identity Card Summary */}
          <Card className="flex items-center gap-4 border-[#E2E5E9] bg-[#1E242B] p-4 text-white md:p-5">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#86242A] text-xl font-bold ring-2 ring-[#C5A45D]/50">
              {emp.photo_url ? (
                <img src={emp.photo_url} alt={emp.full_name} className="h-full w-full object-cover object-[50%_20%]" />
              ) : (
                (emp.full_name || "EM").slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold md:text-xl">{emp.full_name}</p>
              <p className="text-sm text-cloud/80">
                {[emp.designation, emp.employee_code].filter(Boolean).join(" · ") || t.employeeLabel}
              </p>
              <p className="mt-0.5 text-xs text-cloud/70">{homeData.today}</p>
            </div>
            <button
              type="button"
              aria-label={t.listen}
              onClick={() => speak(dutyInstructionText)}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
            >
              <Volume2 className="h-6 w-6" />
            </button>
          </Card>

          {/* Primary Duty & Giant Attendance Action */}
          <Card className="space-y-4 p-4 md:p-6">
            {duty ? (
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase text-slate">{t.dutyLocation}</p>
                <p className="text-lg font-bold text-navy md:text-xl">{duty.site_name}</p>
                <p className="text-sm text-slate">
                  {duty.start_time} – {duty.end_time} · {t.supervisor}: {duty.supervisor_name || t.operationsDesk}
                </p>
                {duty.security_instructions && (
                  <p className="rounded-lg bg-cloud p-3 text-sm text-navy">{duty.security_instructions}</p>
                )}
              </div>
            ) : (
              <p className="text-center text-base font-semibold text-slate">{t.noDutyToday}</p>
            )}

            {state === "not_started" && (
              <Link to="/app/employee/attendance" className="block">
                <Button className="min-h-[64px] w-full bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-700">
                  <CheckCircle2 className="h-6 w-6" />
                  {t.startDuty}
                </Button>
              </Link>
            )}
            {state === "checked_in" && (
              <Link to="/app/employee/attendance" className="block">
                <Button className="min-h-[64px] w-full bg-amber-600 text-lg font-bold text-white hover:bg-amber-700">
                  <Clock className="h-6 w-6" />
                  {t.endDuty}
                </Button>
              </Link>
            )}
            {state === "completed" && (
              <div className="flex min-h-[56px] items-center justify-center gap-2 rounded-lg bg-emerald-100 p-3 text-base font-bold text-emerald-800">
                <CheckCircle2 className="h-6 w-6" />
                {t.dutyCompleted}
              </div>
            )}
            {state === "pending_verification" && (
              <div className="flex min-h-[56px] items-center justify-center gap-2 rounded-lg bg-amber-100 p-3 text-base font-bold text-amber-900">
                <Clock className="h-6 w-6" />
                {t.underReview}
              </div>
            )}
            {state === "on_leave" && (
              <div className="flex min-h-[56px] items-center justify-center gap-2 rounded-lg bg-blue-100 p-3 text-base font-bold text-blue-900">
                {t.leaveApproved}
              </div>
            )}
            {state === "no_duty" && (
              <div className="flex min-h-[56px] items-center justify-center rounded-lg bg-cloud p-3 text-base font-bold text-slate">
                {t.noDutyToday}
              </div>
            )}
          </Card>

          {/* Desktop Upcoming Shifts Table */}
          <Card className="hidden space-y-3 p-5 md:block">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-navy">{t.upcomingShifts}</p>
              <Link to="/app/employee/duty" className="text-xs font-semibold text-royal hover:underline">
                {t.viewAllShifts}
              </Link>
            </div>
            {upcomingShifts.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                    <tr>
                      <th className="px-3 py-2">{t.date}</th>
                      <th className="px-3 py-2">{t.site}</th>
                      <th className="px-3 py-2">{t.timing}</th>
                      <th className="px-3 py-2">{t.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy/10">
                    {upcomingShifts.slice(0, 5).map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2 font-medium text-navy">{s.shift_date}</td>
                        <td className="px-3 py-2 text-slate">{s.site_name}</td>
                        <td className="px-3 py-2 text-slate">
                          {s.start_time} – {s.end_time}
                        </td>
                        <td className="px-3 py-2 text-xs font-semibold uppercase text-royal">
                          {translateEmpStatus(s.status, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate">{t.noUpcomingShifts}</p>
            )}
          </Card>
        </div>

        {/* Right Column: Quick Actions & Important Messages */}
        <div className="space-y-4 lg:col-span-5">
          <div className="grid grid-cols-2 gap-3">
            <Link to="/app/employee/duty">
              <Card className="flex min-h-[88px] flex-col items-center justify-center gap-2 p-4 text-center hover:border-royal">
                <CalendarDays className="h-7 w-7 text-royal" />
                <span className="text-sm font-bold text-navy">{t.duty}</span>
              </Card>
            </Link>
            <Link to="/app/employee/salary">
              <Card className="flex min-h-[88px] flex-col items-center justify-center gap-2 p-4 text-center hover:border-royal">
                <Wallet className="h-7 w-7 text-emerald-700" />
                <span className="text-sm font-bold text-navy">{t.salary}</span>
              </Card>
            </Link>
            <Link to="/app/employee/leave">
              <Card className="flex min-h-[88px] flex-col items-center justify-center gap-2 p-4 text-center hover:border-royal">
                <Clock className="h-7 w-7 text-amber-600" />
                <span className="text-sm font-bold text-navy">{t.leave}</span>
              </Card>
            </Link>
            <Link to="/app/employee/id-card">
              <Card className="flex min-h-[88px] flex-col items-center justify-center gap-2 p-4 text-center hover:border-royal">
                <CreditCard className="h-7 w-7 text-navy" />
                <span className="text-sm font-bold text-navy">{t.idCard}</span>
              </Card>
            </Link>
            {homeData.hasAssignedTasks && (
              <Link to="/app/employee/tasks">
                <Card className="flex min-h-[88px] flex-col items-center justify-center gap-2 p-4 text-center hover:border-royal">
                  <ShieldCheck className="h-7 w-7 text-royal" />
                  <span className="text-sm font-bold text-navy">{t.tasks}</span>
                </Card>
              </Link>
            )}
            <Link to="/app/employee/incidents">
              <Card className="flex min-h-[88px] flex-col items-center justify-center gap-2 border-red-200 bg-red-50 p-4 text-center hover:border-red-400">
                <AlertTriangle className="h-7 w-7 text-red-600" />
                <span className="text-sm font-bold text-red-800">{t.emergencyHelp}</span>
              </Card>
            </Link>
          </div>

          <Card className="space-y-3 p-4 md:p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-navy">{t.messages}</p>
              <Link to="/app/employee/messages" className="text-xs font-bold text-royal hover:underline">
                {t.viewAll}
              </Link>
            </div>
            {(homeData.importantMessages || []).length > 0 ? (
              <div className="space-y-2">
                {homeData.importantMessages.slice(0, 4).map((m: any) => (
                  <div key={m.id} className="rounded-lg bg-cloud p-3 text-sm">
                    <p className="font-semibold text-navy">{m.title}</p>
                    <p className="text-xs text-slate">{m.body}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate">{t.noNewMessages}</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

// ─── MODULE 02: ATTENDANCE ────────────────────────────────────────────────────

export function SimpleEmployeeAttendancePage() {
  const { user } = useAuth();
  return user?.id
    ? <EmployeeAttendanceContent key={user.id} accountId={user.id} />
    : null;
}

function EmployeeAttendanceContent({ accountId }: { accountId: string }) {
  const { lang, t, speak, homeData, refetchHome, online } = useSimpleEmployee();
  const qc = useQueryClient();
  const {
    locked: attendanceBusy,
    run: runAttendance
  } = useSubmissionLock();
  const { locked: syncBusy, run: runSync } = useSubmissionLock();
  const [qrToken, setQrToken] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineAttempt[]>(() => readOfflineQueue(accountId));
  const [showProblem, setShowProblem] = useState(false);
  const [probDate, setProbDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [probReasonIdx, setProbReasonIdx] = useState(0);
  const probReason = t.attendanceReasons[probReasonIdx] || t.attendanceReasons[0];

  const { data: histData, isLoading } = useQuery({
    queryKey: ["employee", "attendance", "history"],
    queryFn: () => api<{ records: any[]; corrections: any[] }>("/employee/attendance/history"),
  });

  async function getGps(): Promise<{ latitude?: number; longitude?: number; accuracyMeters?: number }> {
    if (!navigator.geolocation) return {};
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
          }),
        () => resolve({}),
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 10000 },
      );
    });
  }

  async function handleAttendance(type: "check_in" | "check_out") {
    await runAttendance(async () => {
    const duty = homeData?.duty;
    if (!duty?.site_id) {
      setStatusMsg({ ok: false, text: t.noDutyToday });
      return;
    }
    if (online && navigator.onLine &&
        readOfflineQueue(accountId).length > 0) {
      setStatusMsg({
        ok: false,
        text: "Synchronize pending attendance before continuing"
      });
      return;
    }

    const gpsStarted = performance.now();
    const gps = await getGps();

    if (import.meta.env.DEV) {
      console.info(
        "[RajCommando GPS]",
        Math.round(performance.now() - gpsStarted) + "ms",
        gps.latitude !== undefined ? "Location acquired" : "Location unavailable"
      );
    }

    if (!online || !navigator.onLine) {
      const queued = readOfflineQueue(accountId);
      const last = queued.filter(
        item => item.siteId === duty.site_id
      ).at(-1);

      if (last?.type === type) {
        setStatusMsg({
          ok: false,
          text: "Attendance already queued for synchronization"
        });
        return;
      }

      const attempt: OfflineAttempt = {
        clientSyncId: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        siteId: duty.site_id,
        type,
        offlineRecordedAt: new Date().toISOString(),
        ...gps,
      };
      const next = [...queued, attempt];
      writeOfflineQueue(accountId, next);
      setOfflineQueue(next);
      setStatusMsg({ ok: true, text: t.offlineSavedMsg });
      speak(t.offlineSavedMsg);
      return;
    }

    try {
      const endpoint = type === "check_in" ? "/employee/attendance/check-in" : "/employee/attendance/check-out";
      const res = await api<any>(endpoint, {
        method: "POST",
        json: {
          siteId: duty.site_id,
          ...gps,
          qrToken: qrToken.trim() || undefined,
        },
      });
      const msg =
        res.validationStatus === "needs_review"
          ? `${t.underReview} (${res.siteName})`
          : `${t.attendanceSuccess} (${res.siteName})`;
      setStatusMsg({ ok: true, text: msg });
      speak(msg);
      setQrToken("");
      await Promise.allSettled([
        refetchHome(),
        qc.invalidateQueries({
          queryKey: ["employee", "attendance", "history"],
        }),
      ]);
    } catch (e: any) {
      const errText =
        String(e.message).includes("duty location")
          ? t.notAtDutyLocation
          : e.message;
      setStatusMsg({ ok: false, text: errText });
      speak(errText);
    }
    });
  }

  const syncMut = useMutation({
    mutationFn: async () => runSync(async () => {
      const remaining: OfflineAttempt[] = [];
      const queued = readOfflineQueue(accountId).sort(
        (a, b) => Date.parse(a.offlineRecordedAt) -
                  Date.parse(b.offlineRecordedAt)
      );

      for (let i = 0; i < queued.length; i++) {
        try {
          await api("/employee/attendance/sync", {
            method: "POST",
            json: queued[i]
          });
        } catch {
          remaining.push(...queued.slice(i));
          break;
        }
      }
      const processed = new Set(queued.map(item => item.clientSyncId));
      const newlyQueued = readOfflineQueue(accountId).filter(
        item => !processed.has(item.clientSyncId)
      );
      const next = [...remaining, ...newlyQueued];
      writeOfflineQueue(accountId, next);
      setOfflineQueue(next);
      return next.length;
    }),
    onSuccess: (remainingCount) => {
      if (remainingCount === undefined) return;
      if (remainingCount > 0) {
        toast.error(`${remainingCount} attendance records pending synchronization`);
      } else {
        toast.success(t.successSaved);
      }
      refetchHome();
      qc.invalidateQueries({ queryKey: ["employee", "attendance", "history"] });
    },
  });

  const corrMut = useMutation({
    mutationFn: () =>
      api("/employee/attendance/corrections", {
        method: "POST",
        json: { shiftDate: probDate, reason: probReason },
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setShowProblem(false);
      qc.invalidateQueries({ queryKey: ["employee", "attendance", "history"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const queuedDuty = offlineQueue.filter(
    item => item.siteId === homeData?.duty?.site_id
  ).at(-1);

  const dutyState = queuedDuty
    ? queuedDuty.type === "check_in"
      ? "checked_in"
      : "completed"
    : homeData?.dutyState;
  const records = histData?.records || [];
  const corrections = histData?.corrections || [];
  const validatedCount = records.filter((r) => r.validation_status === "validated").length;

  return (
    <div className="space-y-6">
      {/* Desktop Attendance Summary */}
      <div className="hidden gap-4 md:grid md:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.totalLogs}</p>
          <p className="mt-1 text-2xl font-bold text-navy">{records.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.verifiedCheckins}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{validatedCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.correctionRequests}</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{corrections.length}</p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Card className="space-y-3 p-4 md:p-5">
            <h1 className="text-lg font-bold text-navy">{t.attendance}</h1>
            {homeData?.duty && (
              <p className="text-sm text-slate">
                {homeData.duty.site_name} · {homeData.duty.start_time}–{homeData.duty.end_time}
              </p>
            )}

            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-slate" />
              <Input
                className="min-h-[48px]"
                placeholder={t.qrPlaceholder}
                value={qrToken}
                onChange={(e) => setQrToken(e.target.value)}
              />
            </div>

            {dutyState === "completed" ? (
              <div className="rounded-lg bg-emerald-100 p-4 text-center font-bold text-emerald-800">
                {t.dutyCompleted}
              </div>
            ) : dutyState === "no_duty" || dutyState === "on_leave" || !dutyState ? (
              <div className="rounded-lg bg-cloud p-4 text-center font-bold text-slate">
                {t.noDutyToday}
              </div>
            ) : dutyState === "not_started" ? (
              <Button
                className="min-h-[60px] w-full bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-700"
                disabled={syncMut.isPending || attendanceBusy}
                isLoading={attendanceBusy}
                onClick={() => void handleAttendance("check_in")}
              >
                <CheckCircle2 className="h-6 w-6" />
                {t.startDuty}
              </Button>
            ) : (
              <Button
                className="min-h-[60px] w-full bg-amber-600 text-lg font-bold text-white hover:bg-amber-700"
                disabled={syncMut.isPending || attendanceBusy}
                isLoading={attendanceBusy}
                onClick={() => void handleAttendance("check_out")}
              >
                <Clock className="h-6 w-6" />
                {t.endDuty}
              </Button>
            )}

            {statusMsg && (
              <div
                className={`rounded-lg p-3 text-sm font-bold ${
                  statusMsg.ok ? "bg-emerald-100 text-emerald-900" : "bg-red-100 text-red-900"
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            {offlineQueue.length > 0 && (
              <div className="flex items-center justify-between rounded-lg bg-amber-50 p-3 text-sm">
                <span className="font-semibold text-amber-900">
                  {offlineQueue.length} {t.pendingOffline}
                </span>
                <Button size="sm" className="min-h-[40px]" disabled={!online || attendanceBusy || syncBusy || syncMut.isPending} isLoading={syncBusy || syncMut.isPending} loadingText={t.syncNow} onClick={() => syncMut.mutate()}>
                  <RefreshCw className="h-4 w-4" />
                  {t.syncNow}
                </Button>
              </div>
            )}

            <Button variant="outline" className="min-h-[48px] w-full" onClick={() => setShowProblem((v) => !v)}>
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              {t.attendanceProblem}
            </Button>
          </Card>

          {showProblem && (
            <Card className="space-y-3 border-amber-300 bg-amber-50 p-4">
              <p className="font-bold text-navy">{t.attendanceProblem}</p>
              <Input type="date" className="min-h-[48px]" value={probDate} onChange={(e) => setProbDate(e.target.value)} />
              <div className="grid grid-cols-1 gap-2">
                {t.attendanceReasons.map((r, idx) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setProbReasonIdx(idx)}
                    className={`min-h-[48px] rounded-lg border px-3 text-left text-sm font-semibold ${
                      probReasonIdx === idx ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <Button className="min-h-[48px] w-full" disabled={corrMut.isPending} onClick={() => corrMut.mutate()}>
                {t.submit}
              </Button>
            </Card>
          )}
        </div>

        <div className="lg:col-span-7">
          <Card className="space-y-3 p-4 md:p-5">
            <p className="text-base font-bold text-navy">{t.attendanceHistory}</p>
            {isLoading ? (
              <ListSkeleton rows={3} />
            ) : records.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate">{t.noAttendanceRecords}</p>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                      <tr>
                        <th className="px-3 py-2">{t.type}</th>
                        <th className="px-3 py-2">{t.location}</th>
                        <th className="px-3 py-2">{t.timestamp}</th>
                        <th className="px-3 py-2">{t.verification}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy/10">
                      {records.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2.5 font-semibold text-navy">
                            {r.type === "check_in" ? t.startDuty : t.endDuty}
                          </td>
                          <td className="px-3 py-2.5 text-slate">{r.site_name}</td>
                          <td className="px-3 py-2.5 font-mono text-xs text-slate">{r.recorded_at}</td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                r.validation_status === "validated"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {translateEmpStatus(r.validation_status, lang)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="divide-y divide-navy/10 md:hidden">
                  {records.slice(0, 15).map((r) => (
                    <div key={r.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <p className="font-semibold text-navy">
                          {r.type === "check_in" ? t.startDuty : t.endDuty} · {r.site_name}
                        </p>
                        <p className="text-xs text-slate">{r.recorded_at}</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                          r.validation_status === "validated"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {translateEmpStatus(r.validation_status, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

// ─── MODULE 03: DUTY SHIFTS ───────────────────────────────────────────────────

export function SimpleEmployeeDutyPage() {
  const { lang, t } = useSimpleEmployee();
  const qc = useQueryClient();
  const [issueText, setIssueText] = useState("");
  const [showIssue, setShowIssue] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "duty"],
    queryFn: () => api<{ today: string; shifts: any[]; activeDeployment: any; tasks?: any[] }>("/employee/duty"),
  });

  const completeTaskMut = useMutation({
    mutationFn: (id: string) => api(`/employee/tasks/${id}/complete`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success(t.successSaved);
      void qc.invalidateQueries({ queryKey: ["employee", "duty"] });
      void qc.invalidateQueries({ queryKey: ["employee", "tasks"] });
      void qc.invalidateQueries({ queryKey: ["employee", "home"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const issueMut = useMutation({
    mutationFn: () =>
      api("/employee/duty/issues", {
        method: "POST",
        json: { issueType: "duty_problem", description: issueText },
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setShowIssue(false);
      setIssueText("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const dep = data?.activeDeployment;
  const shifts = data?.shifts || [];

  const mapHref =
    dep?.latitude && dep?.longitude
      ? `https://www.google.com/maps/search/?api=1&query=${dep.latitude},${dep.longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${dep?.site_name || ""} ${dep?.site_address || ""}`)}`;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <Card className="space-y-3 p-4 md:p-5">
          <h1 className="text-lg font-bold text-navy">{t.duty}</h1>
          {dep ? (
            <>
              <div>
                <p className="text-base font-bold text-navy md:text-lg">{dep.site_name}</p>
                <p className="text-sm text-slate">{dep.site_address}</p>
                <p className="mt-1 text-sm font-semibold text-royal">
                  {dep.shift_start} – {dep.shift_end} ({dep.designation})
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={mapHref}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-royal px-3 text-sm font-bold text-white"
                >
                  <MapPin className="h-4 w-4" />
                  {t.openMap}
                </a>
                {dep.supervisor_phone ? (
                  <a
                    href={`tel:${dep.supervisor_phone}`}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 text-sm font-bold text-white"
                  >
                    <Phone className="h-4 w-4" />
                    {t.callSupervisor}
                  </a>
                ) : (
                  <div className="flex min-h-[48px] items-center justify-center rounded-lg bg-cloud px-3 text-xs text-slate">
                    {dep.supervisor_name || t.supervisor}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate">{t.noDutyToday}</p>
          )}
          <Button variant="outline" className="min-h-[48px] w-full" onClick={() => setShowIssue((v) => !v)}>
            {t.reportDutyProblem}
          </Button>
        </Card>

        {showIssue && (
          <Card className="space-y-3 p-4">
            <Input
              className="min-h-[48px]"
              placeholder={t.describeDutyIssue}
              value={issueText}
              onChange={(e) => setIssueText(e.target.value)}
            />
            <Button
              className="min-h-[48px] w-full"
              disabled={issueText.trim().length < 3 || issueMut.isPending}
              onClick={() => issueMut.mutate()}
            >
              {t.submit}
            </Button>
          </Card>
        )}
      </div>

      <div className="lg:col-span-7">
        <Card className="space-y-3 p-4 md:p-5">
          <p className="text-base font-bold text-navy">{t.publishedShiftSchedule}</p>
          {shifts.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate">{t.noDutyToday}</p>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                    <tr>
                      <th className="px-3 py-2">{t.date}</th>
                      <th className="px-3 py-2">{t.timing}</th>
                      <th className="px-3 py-2">{t.dutyLocation}</th>
                      <th className="px-3 py-2">{t.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy/10">
                    {shifts.map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2.5 font-semibold text-navy">{s.shift_date}</td>
                        <td className="px-3 py-2.5 text-slate">
                          {s.start_time} – {s.end_time}
                        </td>
                        <td className="px-3 py-2.5 text-slate">{s.site_name}</td>
                        <td className="px-3 py-2.5 text-xs font-bold uppercase text-royal">
                          {translateEmpStatus(s.status, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-navy/10 md:hidden">
                {shifts.map((s) => (
                  <div key={s.id} className="py-2.5 text-sm">
                    <p className="font-bold text-navy">
                      {s.shift_date} · {s.start_time}–{s.end_time}
                    </p>
                    <p className="text-xs text-slate">{s.site_name}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        {(data?.tasks || []).length > 0 && (
          <Card className="space-y-3 p-4 md:p-5">
            <p className="text-base font-bold text-navy">{t.todaysTasks}</p>
            <div className="space-y-2">
              {data!.tasks!.map((task) => (
                <div key={task.id} className="flex items-center justify-between gap-2 rounded-lg border border-navy/10 p-3">
                  <div>
                    <p className="text-sm font-semibold text-navy">{task.title}</p>
                    {task.instructions && <p className="text-xs text-slate">{task.instructions}</p>}
                  </div>
                  {task.status === "completed" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> {t.doneLabel}
                    </span>
                  ) : (
                    <Button size="sm" onClick={() => completeTaskMut.mutate(task.id)}>
                      {t.completeBtn}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

// ─── MODULE 04: PAYSLIPS & DIGITAL ID ─────────────────────────────────────────

export function SimpleEmployeeSalaryPage() {
  const { lang, t } = useSimpleEmployee();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showComplaint, setShowComplaint] = useState(false);
  const [reasonIdx, setReasonIdx] = useState(0);
  const reason = t.salaryReasons[reasonIdx] || t.salaryReasons[0];

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "salary"],
    queryFn: () => api<{ payslips: any[] }>("/employee/salary"),
  });

  const { data: idData } = useQuery({
    queryKey: ["employee", "id-card"],
    queryFn: () => api<{ employee: any; card: any; qrReference: string }>("/employee/id-card"),
  });

  const compMut = useMutation({
    mutationFn: () =>
      api("/employee/salary/complaint", {
        method: "POST",
        json: { reason },
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setShowComplaint(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const payslips = data?.payslips || [];
  const emp = idData?.employee;
  const card = idData?.card;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-navy md:text-xl">
          {t.salary} & {t.idCard}
        </h1>
        <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => setShowComplaint((v) => !v)}>
          {t.salaryProblem}
        </Button>
      </div>

      {showComplaint && (
        <Card className="space-y-3 border-amber-300 bg-amber-50 p-4">
          {t.salaryReasons.map((r, idx) => (
            <button
              key={r}
              type="button"
              onClick={() => setReasonIdx(idx)}
              className={`min-h-[48px] w-full rounded-lg border px-3 text-left text-sm font-semibold ${
                reasonIdx === idx ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"
              }`}
            >
              {r}
            </button>
          ))}
          <Button className="min-h-[48px] w-full md:w-auto" onClick={() => compMut.mutate()}>
            {t.submit}
          </Button>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Payslips & History */}
        <div className="space-y-4 lg:col-span-7">
          {payslips.length === 0 ? (
            <Card className="p-6 text-center text-sm text-slate">{t.noPayslips}</Card>
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-xl border border-navy/10 bg-white md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                    <tr>
                      <th className="px-4 py-3">{t.month}</th>
                      <th className="px-4 py-3">{t.gross}</th>
                      <th className="px-4 py-3">{t.deductions}</th>
                      <th className="px-4 py-3">{t.netPayable}</th>
                      <th className="px-4 py-3">{t.paymentStatus}</th>
                      <th className="px-4 py-3">{t.action}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy/10">
                    {payslips.map((p) => {
                      const isPaid = p.payment_status === "paid" || p.payroll_status === "paid";
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-semibold text-navy">{p.period_month}</td>
                          <td className="px-4 py-3 text-slate">₹{Number(p.gross || 0).toLocaleString("en-IN")}</td>
                          <td className="px-4 py-3 text-slate">₹{Number(p.deductions || 0).toLocaleString("en-IN")}</td>
                          <td className="px-4 py-3 font-bold text-navy">₹{Number(p.net || 0).toLocaleString("en-IN")}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                isPaid ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {isPaid ? t.salaryPaid : t.salaryPending}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <Button size="sm" variant="outline" onClick={() => window.print()}>
                              <Printer className="h-3.5 w-3.5" />
                              {t.pdfBtn}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 md:hidden">
                {payslips.map((p) => {
                  const isPaid = p.payment_status === "paid" || p.payroll_status === "paid";
                  return (
                    <Card key={p.id} className="space-y-3 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-semibold text-slate">{p.period_month}</p>
                          <p className="text-2xl font-bold text-navy">₹{Number(p.net || 0).toLocaleString("en-IN")}</p>
                        </div>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            isPaid ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {isPaid ? t.salaryPaid : t.salaryPending}
                        </span>
                      </div>

                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          className="min-h-[44px] flex-1"
                          onClick={() => setExpandedId(expandedId === p.id ? null : p.id)}
                        >
                          {t.viewDetails}
                        </Button>
                        <Button variant="outline" className="min-h-[44px]" onClick={() => window.print()}>
                          <Printer className="h-4 w-4" />
                          {t.pdfBtn}
                        </Button>
                      </div>

                      {expandedId === p.id && (
                        <div className="space-y-1 rounded-lg bg-cloud p-3 text-sm">
                          <div className="flex justify-between">
                            <span>{t.gross}:</span>
                            <span className="font-semibold">₹{Number(p.gross || 0).toLocaleString("en-IN")}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>{t.pfEsi}:</span>
                            <span>₹{Number((p.epf || 0) + (p.esi || 0)).toLocaleString("en-IN")}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>{t.deductions}:</span>
                            <span>₹{Number(p.deductions || 0).toLocaleString("en-IN")}</span>
                          </div>
                          <div className="flex justify-between border-t border-navy/10 pt-1 font-bold">
                            <span>{t.netPayable}:</span>
                            <span>₹{Number(p.net || 0).toLocaleString("en-IN")}</span>
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Right: Digital ID Card (Shown beside payslips on Desktop, linked cleanly on Mobile) */}
        <div className="lg:col-span-5">
          {emp && card ? (
            <Card className="overflow-hidden border-2 border-navy p-0">
              <div className="flex items-center justify-between bg-navy px-4 py-3 text-white">
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-gold" />
                  <span className="text-sm font-bold">{t.sentricoreIdCard}</span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    card.status === "active" ? "bg-emerald-500 text-white" : "bg-red-500 text-white"
                  }`}
                >
                  {translateEmpStatus(card.status, lang).toUpperCase()}
                </span>
              </div>
              <div className="space-y-3 p-5 text-center">
                <div className="mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-navy/20 bg-cloud text-xl font-bold text-navy">
                  {emp.photo_url ? (
                    <img src={emp.photo_url} alt={emp.full_name} className="h-full w-full object-cover object-[50%_20%]" />
                  ) : (
                    (emp.full_name || "EM").slice(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <p className="text-lg font-bold text-navy">{emp.full_name}</p>
                  <p className="text-sm font-semibold text-royal">{emp.designation}</p>
                  <p className="font-mono text-xs text-slate">{emp.employee_code}</p>
                </div>
                <div className="rounded-lg bg-cloud p-2.5 text-xs text-slate">
                  <p>
                    {t.cardLabel}: {card.card_number}
                  </p>
                  <p>
                    {t.validLabel}: {card.issued_at} {t.toLabel} {card.expires_at}
                  </p>
                </div>
                <div className="flex flex-col items-center gap-1 rounded-lg border border-navy/10 p-2.5">
                  <QrCode className="h-10 w-10 text-navy" />
                  <p className="font-mono text-[10px] text-slate">{idData?.qrReference}</p>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="p-6 text-center text-sm text-slate">{t.idCardPendingNotice}</Card>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── MODULE 05: LEAVE MANAGEMENT ──────────────────────────────────────────────

export function SimpleEmployeeLeavePage() {
  const { lang, t } = useSimpleEmployee();
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reasonCategory, setReasonCategory] = useState<"sick" | "family" | "personal" | "other">("personal");
  const [notes, setNotes] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "leave"],
    queryFn: () => api<{ balances: any[]; requests: any[] }>("/employee/leave"),
  });

  const applyMut = useMutation({
    mutationFn: () =>
      api("/employee/leave", {
        method: "POST",
        json: { startDate, endDate, reasonCategory, notes },
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setStep(1);
      setNotes("");
      qc.invalidateQueries({ queryKey: ["employee", "leave"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const withdrawMut = useMutation({
    mutationFn: (id: string) => api(`/employee/leave/${id}/withdraw`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t.successSaved);
      qc.invalidateQueries({ queryKey: ["employee", "leave"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const balances = data?.balances || [];
  const requests = data?.requests || [];

  return (
    <div className="space-y-6">
      {balances.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {balances.map((b) => (
            <Card key={b.leave_type_id} className="p-4">
              <p className="text-xs font-semibold uppercase text-slate">{b.name}</p>
              <p className="mt-1 text-xl font-bold text-navy">
                {b.balance_days}{" "}
                <span className="text-xs font-normal text-slate">
                  / {b.annual_quota} {t.daysSuffix}
                </span>
              </p>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Card className="space-y-3 p-4 md:p-5">
            <h1 className="text-lg font-bold text-navy">
              {t.leave} ({t.stepLabel} {step}/3)
            </h1>

            {step === 1 && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate">{t.startDate}</label>
                  <Input type="date" className="min-h-[48px]" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate">{t.endDate}</label>
                  <Input type="date" className="min-h-[48px]" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </div>
                <Button className="min-h-[48px] w-full" onClick={() => setStep(2)}>
                  {t.nextBtn}
                </Button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-2">
                {t.leaveReasonOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setReasonCategory(opt.id)}
                    className={`min-h-[48px] w-full rounded-lg border px-4 text-left text-base font-semibold ${
                      reasonCategory === opt.id ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <div className="flex gap-2 pt-2">
                  <Button variant="outline" className="min-h-[48px] flex-1" onClick={() => setStep(1)}>
                    {t.backBtn}
                  </Button>
                  <Button className="min-h-[48px] flex-1" onClick={() => setStep(3)}>
                    {t.nextBtn}
                  </Button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                <div className="rounded-lg bg-cloud p-3 text-sm">
                  <p className="font-bold text-navy">
                    {startDate} → {endDate}
                  </p>
                  <p className="text-slate">{translateEmpStatus(reasonCategory, lang)}</p>
                </div>
                <Input
                  className="min-h-[48px]"
                  placeholder={t.optionalNote}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button variant="outline" className="min-h-[48px] flex-1" onClick={() => setStep(2)}>
                    {t.backBtn}
                  </Button>
                  <Button className="min-h-[48px] flex-1" disabled={applyMut.isPending} onClick={() => applyMut.mutate()}>
                    {t.submit}
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="lg:col-span-7">
          <Card className="space-y-3 p-4 md:p-5">
            <p className="text-base font-bold text-navy">{t.leaveHistory}</p>
            {requests.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate">{t.noLeaveRequests}</p>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                      <tr>
                        <th className="px-3 py-2">{t.dates}</th>
                        <th className="px-3 py-2">{t.reason}</th>
                        <th className="px-3 py-2">{t.status}</th>
                        <th className="px-3 py-2">{t.action}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy/10">
                      {requests.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2.5 font-medium text-navy">
                            {r.start_date} – {r.end_date}
                          </td>
                          <td className="px-3 py-2.5 text-slate">{translateEmpStatus(r.reason, lang)}</td>
                          <td className="px-3 py-2.5">
                            <span className="rounded-full bg-cloud px-2.5 py-0.5 text-xs font-bold uppercase text-navy">
                              {translateEmpStatus(r.status, lang)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            {r.status === "pending" && (
                              <Button size="sm" variant="outline" onClick={() => withdrawMut.mutate(r.id)}>
                                {t.withdraw}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-navy/10 md:hidden">
                  {requests.map((r) => (
                    <div key={r.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <p className="font-semibold text-navy">
                          {r.start_date} – {r.end_date}
                        </p>
                        <p className="text-xs text-slate">{translateEmpStatus(r.reason, lang)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-cloud px-2.5 py-1 text-xs font-bold text-navy">
                          {translateEmpStatus(r.status, lang)}
                        </span>
                        {r.status === "pending" && (
                          <Button size="sm" variant="outline" onClick={() => withdrawMut.mutate(r.id)}>
                            {t.withdraw}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
