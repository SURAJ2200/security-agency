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
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";

const OFFLINE_QUEUE_KEY = "sentricore_emp_offline_att";

type OfflineAttempt = {
  clientSyncId: string;
  siteId: string;
  type: "check_in" | "check_out";
  offlineRecordedAt: string;
  latitude?: number;
  longitude?: number;
};

function readOfflineQueue(): OfflineAttempt[] {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || "[]");
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: OfflineAttempt[]) {
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
}

// ─── MODULE 01: HOME ──────────────────────────────────────────────────────────

export function SimpleEmployeeHomePage() {
  const { lang, t, speak, homeData, isLoading, refetchHome } = useSimpleEmployee();

  if (isLoading) return <Skeleton className="h-80 w-full rounded-xl" />;
  if (!homeData?.employee) {
    return (
      <Card className="space-y-3 p-6 text-center">
        <p className="text-base font-semibold">{t.noDutyToday}</p>
        <Button className="min-h-[48px] w-full" onClick={refetchHome}>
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

  const dutyInstructionText = duty
    ? lang === "hi"
      ? `आज की ड्यूटी ${duty.site_name} पर है। समय ${duty.start_time} से ${duty.end_time} तक। ${duty.security_instructions || ""}`
      : `Today's duty is at ${duty.site_name}, from ${duty.start_time} to ${duty.end_time}. ${duty.security_instructions || ""}`
    : t.noDutyToday;

  return (
    <div className="space-y-4">
      {/* Employee Identity Card Summary */}
      <Card className="flex items-center gap-4 bg-navy p-4 text-white">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-royal text-xl font-bold">
          {emp.photo_url ? (
            <img src={emp.photo_url} alt={emp.full_name} className="h-full w-full object-cover" />
          ) : (
            emp.full_name.slice(0, 2).toUpperCase()
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold">{emp.full_name}</p>
          <p className="text-sm text-cloud/80">
            {emp.designation} · {emp.employee_code}
          </p>
          <p className="mt-0.5 text-xs text-cloud/70">{homeData.today}</p>
        </div>
        <button
          type="button"
          aria-label={t.listen}
          onClick={() => speak(dutyInstructionText)}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-white"
        >
          <Volume2 className="h-6 w-6" />
        </button>
      </Card>

      {/* Giant Primary Attendance Action */}
      <Card className="space-y-3 p-4">
        {duty ? (
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase text-slate">{t.dutyLocation}</p>
            <p className="text-lg font-bold text-navy">{duty.site_name}</p>
            <p className="text-sm text-slate">
              {duty.start_time} – {duty.end_time} · {t.supervisor}: {duty.supervisor_name || "Ops Desk"}
            </p>
            {duty.security_instructions && (
              <p className="rounded-lg bg-cloud p-2.5 text-sm text-navy">{duty.security_instructions}</p>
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

      {/* Large Quick Action Cards */}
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
        <Link to="/app/employee/help">
          <Card className="flex min-h-[88px] flex-col items-center justify-center gap-2 border-red-200 bg-red-50 p-4 text-center">
            <AlertTriangle className="h-7 w-7 text-red-600" />
            <span className="text-sm font-bold text-red-800">{t.emergencyHelp}</span>
          </Card>
        </Link>
      </div>

      {/* Important Messages */}
      {(homeData.importantMessages || []).length > 0 && (
        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-navy">{t.messages}</p>
            <Link to="/app/employee/messages" className="text-xs font-bold text-royal">
              All →
            </Link>
          </div>
          {homeData.importantMessages.slice(0, 3).map((m: any) => (
            <div key={m.id} className="rounded-lg bg-cloud p-2.5 text-sm">
              <p className="font-semibold text-navy">{m.title}</p>
              <p className="text-xs text-slate">{m.body}</p>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

// ─── MODULE 02: ATTENDANCE ────────────────────────────────────────────────────

export function SimpleEmployeeAttendancePage() {
  const { lang, t, speak, homeData, refetchHome, online } = useSimpleEmployee();
  const qc = useQueryClient();
  const [qrToken, setQrToken] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineAttempt[]>(readOfflineQueue);
  const [showProblem, setShowProblem] = useState(false);
  const [probDate, setProbDate] = useState(new Date().toISOString().slice(0, 10));
  const [probReason, setProbReason] = useState("हाजिरी लगाना भूल गया।");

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
        { enableHighAccuracy: true, timeout: 7000 },
      );
    });
  }

  async function handleAttendance(type: "check_in" | "check_out") {
    const duty = homeData?.duty;
    if (!duty?.site_id) {
      setStatusMsg({ ok: false, text: t.noDutyToday });
      return;
    }
    const gps = await getGps();

    if (!online) {
      const attempt: OfflineAttempt = {
        clientSyncId: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        siteId: duty.site_id,
        type,
        offlineRecordedAt: new Date().toISOString(),
        ...gps,
      };
      const next = [...offlineQueue, attempt];
      writeOfflineQueue(next);
      setOfflineQueue(next);
      const msg =
        lang === "hi"
          ? "इंटरनेट नहीं है। हाजिरी फोन में सेव हो गई है (जांच बाकी)।"
          : "Offline: attempt saved locally (pending verification once synced).";
      setStatusMsg({ ok: true, text: msg });
      speak(msg);
      return;
    }

    try {
      const endpoint = type === "check_in" ? "/employee/attendance/check-in" : "/employee/attendance/check-out";
      const res = await api<any>(endpoint, {
        method: "POST",
        body: JSON.stringify({
          siteId: duty.site_id,
          ...gps,
          qrToken: qrToken.trim() || undefined,
        }),
      });
      const msg =
        res.validationStatus === "needs_review"
          ? `${t.underReview} (${res.siteName})`
          : `${t.attendanceSuccess} (${res.siteName})`;
      setStatusMsg({ ok: true, text: msg });
      speak(msg);
      setQrToken("");
      refetchHome();
      qc.invalidateQueries({ queryKey: ["employee", "attendance", "history"] });
    } catch (e: any) {
      const errText =
        lang === "hi" && String(e.message).includes("duty location")
          ? "आप ड्यूटी की जगह पर नहीं हैं।"
          : e.message;
      setStatusMsg({ ok: false, text: errText });
      speak(errText);
    }
  }

  const syncMut = useMutation({
    mutationFn: async () => {
      const remaining: OfflineAttempt[] = [];
      for (const item of offlineQueue) {
        try {
          await api("/employee/attendance/sync", { method: "POST", body: JSON.stringify(item) });
        } catch {
          remaining.push(item);
        }
      }
      writeOfflineQueue(remaining);
      setOfflineQueue(remaining);
    },
    onSuccess: () => {
      toast.success(t.successSaved);
      refetchHome();
      qc.invalidateQueries({ queryKey: ["employee", "attendance", "history"] });
    },
  });

  const corrMut = useMutation({
    mutationFn: () =>
      api("/employee/attendance/corrections", {
        method: "POST",
        body: JSON.stringify({ shiftDate: probDate, reason: probReason }),
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setShowProblem(false);
      qc.invalidateQueries({ queryKey: ["employee", "attendance", "history"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dutyState = homeData?.dutyState;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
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
            placeholder={lang === "hi" ? "QR कोड डालें (यदि लागू हो)" : "Site QR code (if required)"}
            value={qrToken}
            onChange={(e) => setQrToken(e.target.value)}
          />
        </div>

        {dutyState !== "checked_in" ? (
          <Button
            className="min-h-[60px] w-full bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-700"
            onClick={() => void handleAttendance("check_in")}
          >
            <CheckCircle2 className="h-6 w-6" />
            {t.startDuty}
          </Button>
        ) : (
          <Button
            className="min-h-[60px] w-full bg-amber-600 text-lg font-bold text-white hover:bg-amber-700"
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
              {offlineQueue.length} pending offline
            </span>
            <Button size="sm" className="min-h-[40px]" disabled={!online || syncMut.isPending} onClick={() => syncMut.mutate()}>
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
            {[
              "हाजिरी लगाना भूल गया।",
              "ड्यूटी खत्म करना भूल गया।",
              "लोकेशन नहीं चली।",
              "इंटरनेट नहीं चला।",
              "गलत हाजिरी दिखाई दे रही है।",
            ].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setProbReason(r)}
                className={`min-h-[48px] rounded-lg border px-3 text-left text-sm font-semibold ${
                  probReason === r ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"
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

      <Card className="space-y-2 p-4">
        <p className="text-sm font-bold text-navy">{lang === "hi" ? "पिछली हाजिरी" : "Recent Attendance"}</p>
        {isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <div className="divide-y divide-navy/10">
            {(histData?.records || []).slice(0, 15).map((r) => (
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
                  {r.validation_status}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ─── MODULE 03: MY DUTY ───────────────────────────────────────────────────────

export function SimpleEmployeeDutyPage() {
  const { lang, t } = useSimpleEmployee();
  const [issueText, setIssueText] = useState("");
  const [showIssue, setShowIssue] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "duty"],
    queryFn: () => api<{ today: string; shifts: any[]; activeDeployment: any }>("/employee/duty"),
  });

  const issueMut = useMutation({
    mutationFn: () =>
      api("/employee/duty/issues", {
        method: "POST",
        body: JSON.stringify({ issueType: "duty_problem", description: issueText }),
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setShowIssue(false);
      setIssueText("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const dep = data?.activeDeployment;
  const shifts = data?.shifts || [];

  const mapHref =
    dep?.latitude && dep?.longitude
      ? `https://www.google.com/maps/search/?api=1&query=${dep.latitude},${dep.longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${dep?.site_name || ""} ${dep?.site_address || ""}`)}`;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h1 className="text-lg font-bold text-navy">{t.duty}</h1>
        {dep ? (
          <>
            <div>
              <p className="text-base font-bold text-navy">{dep.site_name}</p>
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
          {lang === "hi" ? "ड्यूटी में समस्या बताएं" : "Report Duty Problem"}
        </Button>
      </Card>

      {showIssue && (
        <Card className="space-y-3 p-4">
          <Input
            className="min-h-[48px]"
            placeholder={lang === "hi" ? "समस्या लिखें..." : "Describe duty issue..."}
            value={issueText}
            onChange={(e) => setIssueText(e.target.value)}
          />
          <Button className="min-h-[48px] w-full" disabled={issueText.trim().length < 3 || issueMut.isPending} onClick={() => issueMut.mutate()}>
            {t.submit}
          </Button>
        </Card>
      )}

      <Card className="space-y-2 p-4">
        <p className="text-sm font-bold text-navy">{lang === "hi" ? "आने वाली ड्यूटी" : "Upcoming Shifts"}</p>
        <div className="divide-y divide-navy/10">
          {shifts.map((s) => (
            <div key={s.id} className="py-2.5 text-sm">
              <p className="font-bold text-navy">
                {s.shift_date} · {s.start_time}–{s.end_time}
              </p>
              <p className="text-xs text-slate">{s.site_name}</p>
            </div>
          ))}
          {shifts.length === 0 && <p className="py-4 text-sm text-slate">{t.noDutyToday}</p>}
        </div>
      </Card>
    </div>
  );
}

// ─── MODULE 04: MY SALARY ─────────────────────────────────────────────────────

export function SimpleEmployeeSalaryPage() {
  const { lang, t } = useSimpleEmployee();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showComplaint, setShowComplaint] = useState(false);
  const [reason, setReason] = useState("सैलरी नहीं मिली।");

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "salary"],
    queryFn: () => api<{ payslips: any[] }>("/employee/salary"),
  });

  const compMut = useMutation({
    mutationFn: () =>
      api("/employee/salary/complaint", {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setShowComplaint(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const payslips = data?.payslips || [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-navy">{t.salary}</h1>
        <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => setShowComplaint((v) => !v)}>
          {lang === "hi" ? "सैलरी समस्या" : "Salary Problem"}
        </Button>
      </div>

      {showComplaint && (
        <Card className="space-y-3 border-amber-300 bg-amber-50 p-4">
          {["सैलरी नहीं मिली।", "सैलरी कम मिली।", "ओवरटाइम नहीं मिला।", "गलत कटौती हुई।"].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={`min-h-[48px] w-full rounded-lg border px-3 text-left text-sm font-semibold ${
                reason === r ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"
              }`}
            >
              {r}
            </button>
          ))}
          <Button className="min-h-[48px] w-full" onClick={() => compMut.mutate()}>
            {t.submit}
          </Button>
        </Card>
      )}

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
                {lang === "hi" ? "पूरी जानकारी" : "View Details"}
              </Button>
              <Button variant="outline" className="min-h-[44px]" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                PDF
              </Button>
            </div>

            {expandedId === p.id && (
              <div className="space-y-1 rounded-lg bg-cloud p-3 text-sm">
                <div className="flex justify-between">
                  <span>Gross:</span>
                  <span className="font-semibold">₹{Number(p.gross || 0).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between">
                  <span>PF / ESI:</span>
                  <span>₹{Number((p.epf || 0) + (p.esi || 0)).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between">
                  <span>Deductions:</span>
                  <span>₹{Number(p.deductions || 0).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between border-t border-navy/10 pt-1 font-bold">
                  <span>Net Payable:</span>
                  <span>₹{Number(p.net || 0).toLocaleString("en-IN")}</span>
                </div>
              </div>
            )}
          </Card>
        );
      })}

      {payslips.length === 0 && (
        <Card className="p-6 text-center text-sm text-slate">
          {lang === "hi" ? "अभी कोई जारी सैलरी पर्ची नहीं है।" : "No released payslips available yet."}
        </Card>
      )}
    </div>
  );
}

// ─── MODULE 05: LEAVE ─────────────────────────────────────────────────────────

export function SimpleEmployeeLeavePage() {
  const { lang, t } = useSimpleEmployee();
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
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
        body: JSON.stringify({ startDate, endDate, reasonCategory, notes }),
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

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h1 className="text-lg font-bold text-navy">
          {t.leave} (Step {step}/3)
        </h1>

        {step === 1 && (
          <div className="space-y-3">
            <div>
              <label className="text-xs font-bold text-slate">{lang === "hi" ? "कब से" : "Start Date"}</label>
              <Input type="date" className="min-h-[48px]" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate">{lang === "hi" ? "कब तक" : "End Date"}</label>
              <Input type="date" className="min-h-[48px]" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <Button className="min-h-[48px] w-full" onClick={() => setStep(2)}>
              Next →
            </Button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-2">
            {[
              { id: "sick", label: "बीमारी — Sick" },
              { id: "family", label: "परिवार — Family" },
              { id: "personal", label: "जरूरी काम — Personal work" },
              { id: "other", label: "अन्य — Other" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setReasonCategory(opt.id as any)}
                className={`min-h-[48px] w-full rounded-lg border px-4 text-left text-base font-semibold ${
                  reasonCategory === opt.id ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"
                }`}
              >
                {opt.label}
              </button>
            ))}
            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="min-h-[48px] flex-1" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button className="min-h-[48px] flex-1" onClick={() => setStep(3)}>
                Next →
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
              <p className="text-slate">{reasonCategory}</p>
            </div>
            <Input
              className="min-h-[48px]"
              placeholder={lang === "hi" ? "कुछ लिखना हो तो लिखें (वैकल्पिक)" : "Optional note"}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <div className="flex gap-2">
              <Button variant="outline" className="min-h-[48px] flex-1" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button className="min-h-[48px] flex-1" disabled={applyMut.isPending} onClick={() => applyMut.mutate()}>
                {t.submit}
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="space-y-2 p-4">
        <p className="text-sm font-bold text-navy">{lang === "hi" ? "छुट्टी की स्थिति" : "Leave Requests"}</p>
        <div className="divide-y divide-navy/10">
          {(data?.requests || []).map((r) => (
            <div key={r.id} className="flex items-center justify-between py-2.5 text-sm">
              <div>
                <p className="font-semibold text-navy">
                  {r.start_date} – {r.end_date}
                </p>
                <p className="text-xs text-slate">{r.reason}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-cloud px-2.5 py-1 text-xs font-bold text-navy">{r.status}</span>
                {r.status === "pending" && (
                  <Button size="sm" variant="outline" onClick={() => withdrawMut.mutate(r.id)}>
                    {t.withdraw}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
