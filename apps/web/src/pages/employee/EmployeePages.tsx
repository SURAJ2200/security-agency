import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CardSkeleton, ListSkeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDateTimeIST, formatINR } from "@/lib/utils";
import { toast } from "@/components/ui/toast";

const PENDING_KEY = "sentricore_pending_attendance";

type PendingAtt = {
  siteId: string;
  type: "check_in" | "check_out";
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  qrToken?: string;
  offlineQueuedAt: string;
};

function loadPending(): PendingAtt[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || "[]");
  } catch {
    return [];
  }
}

function savePending(items: PendingAtt[]) {
  localStorage.setItem(PENDING_KEY, JSON.stringify(items));
}

export function EmployeeDashboard() {
  const [data, setData] = useState<any>(null);
  const [pending, setPending] = useState<PendingAtt[]>(loadPending());
  const [locale, setLocale] = useState<"en" | "hi">("en");
  const [qrToken, setQrToken] = useState("");

  const t = useMemo(
    () =>
      locale === "hi"
        ? {
            title: "कर्मचारी डैशबोर्ड",
            checkIn: "चेक-इन",
            checkOut: "चेक-आउट",
            emergency: "आपातकालीन सहायता",
            site: "आज की साइट",
            shift: "शिफ्ट",
            supervisor: "सुपरवाइज़र",
          }
        : {
            title: "Employee dashboard",
            checkIn: "Check in",
            checkOut: "Check out",
            emergency: "Emergency assistance",
            site: "Today's site",
            shift: "Shift",
            supervisor: "Supervisor",
          },
    [locale],
  );

  const refresh = async () => {
    const d = await api("/employees/me");
    setData(d);
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const sync = async () => {
      if (!navigator.onLine || pending.length === 0) return;
      const remaining: PendingAtt[] = [];
      for (const item of pending) {
        try {
          await api("/attendance/check", { method: "POST", json: item });
        } catch {
          remaining.push(item);
        }
      }
      savePending(remaining);
      setPending(remaining);
      if (remaining.length < pending.length) {
        toast.success("Offline attendance synced", "Server validation applied.");
        await refresh();
      }
    };
    window.addEventListener("online", sync);
    void sync();
    return () => window.removeEventListener("online", sync);
  }, [pending]);

  const doAttendance = async (type: "check_in" | "check_out") => {
    if (!data?.deployment) return;
    const payload: PendingAtt = {
      siteId: data.deployment.site_id,
      type,
      qrToken: qrToken || undefined,
      offlineQueuedAt: new Date().toISOString(),
    };
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 }),
      );
      payload.latitude = pos.coords.latitude;
      payload.longitude = pos.coords.longitude;
      payload.accuracyMeters = pos.coords.accuracy;
    } catch {
      toast.warning("GPS unavailable", "QR or manual review may be required.");
    }

    if (!navigator.onLine) {
      const next = [...pending, payload];
      savePending(next);
      setPending(next);
      toast.warning("Attendance saved offline", "It remains unverified until server synchronization succeeds.");
      return;
    }

    try {
      const res = await api<any>("/attendance/check", { method: "POST", json: payload });
      toast.success("Attendance recorded", `${type === "check_in" ? "Check-in" : "Check-out"} status: ${res.validationStatus}.`);
      await refresh();
    } catch (e: any) {
      toast.error("Attendance failed", e.message || "Please try again.");
    }
  };

  if (!data) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <CardSkeleton lines={3} />
        <ListSkeleton rows={2} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <Button variant="outline" size="sm" onClick={() => setLocale((l) => (l === "en" ? "hi" : "en"))}>
          {locale === "en" ? "हिंदी" : "EN"}
        </Button>
      </div>
      <Card>
        <p className="text-xs text-slategray">{t.site}</p>
        <p className="text-lg font-semibold">{data.deployment?.site_name || "Unassigned"}</p>
        <p className="mt-2 text-sm">{t.shift}: {data.shift?.start_time || data.deployment?.shift_start} - {data.shift?.end_time || data.deployment?.shift_end}</p>
        <p className="text-sm">{t.supervisor}: {data.deployment?.supervisor_name || "—"}</p>
      </Card>
      {pending.length > 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <p className="text-sm font-semibold text-amber-800">Pending sync: {pending.length}</p>
          <p className="text-xs text-amber-700">Unverified until server-side validation succeeds.</p>
        </Card>
      )}
      <Input placeholder="Site QR token (optional)" value={qrToken} onChange={(e) => setQrToken(e.target.value)} />
      <div className="grid grid-cols-2 gap-3">
        <Button size="xl" onClick={() => void doAttendance("check_in")}>{t.checkIn}</Button>
        <Button size="xl" variant="dark" onClick={() => void doAttendance("check_out")}>{t.checkOut}</Button>
      </div>
      <Button
        variant="danger"
        className="w-full"
        onClick={async () => {
          if (!data.deployment) return;
          const res = await api<any>("/incidents", {
            method: "POST",
            json: {
              siteId: data.deployment.site_id,
              category: "Emergency assistance",
              severity: "critical",
              description: "Employee triggered emergency assistance from mobile portal.",
              isEmergency: true,
            },
          });
          toast.info("Emergency assistance sent", `${res.disclaimer} Delivery: ${res.deliveryStatus}`);
        }}
      >
        {t.emergency}
      </Button>
      <Card>
        <p className="font-semibold">Leave balance</p>
        <div className="mt-2 space-y-1">
          {data.balances?.map((b: any) => (
            <p key={b.leave_type_id} className="text-sm">{b.name}: {b.balance_days} days</p>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function EmployeeLeave() {
  const [types, setTypes] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  useEffect(() => {
    void api<{ types: any[] }>("/leave/types").then((d) => setTypes(d.types));
    void api<{ requests: any[] }>("/leave/mine").then((d) => setRequests(d.requests));
  }, []);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Leave management</h1>
      <Card>
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            await api("/leave", {
              method: "POST",
              json: {
                leaveTypeId: fd.get("leaveTypeId"),
                startDate: fd.get("startDate"),
                endDate: fd.get("endDate"),
                reason: fd.get("reason"),
              },
            });
            const d = await api<{ requests: any[] }>("/leave/mine");
            setRequests(d.requests);
            e.currentTarget.reset();
          }}
        >
          <select name="leaveTypeId" className="h-11 w-full rounded-md border px-3" required>
            {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <Input type="date" name="startDate" required />
          <Input type="date" name="endDate" required />
          <Textarea name="reason" placeholder="Reason" required />
          <Button type="submit">Submit leave</Button>
        </form>
      </Card>
      {requests.map((r) => (
        <Card key={r.id} className="flex items-center justify-between">
          <div>
            <p className="font-semibold">{r.leave_type}</p>
            <p className="text-xs text-slategray">{r.start_date} → {r.end_date}</p>
          </div>
          <Badge>{r.status}</Badge>
        </Card>
      ))}
    </div>
  );
}

export function EmployeeAttendanceHistory() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    void api<{ attendance: any[] }>("/attendance/mine").then((d) => setRows(d.attendance));
  }, []);
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Attendance history</h1>
      {rows.map((r) => (
        <Card key={r.id}>
          <p className="font-semibold">{r.type} · {r.site_name}</p>
          <p className="text-xs text-slategray">{formatDateTimeIST(r.recorded_at)} · {r.validation_status}</p>
        </Card>
      ))}
    </div>
  );
}

export function EmployeePayslips() {
  const [tab, setTab] = useState<"payslips" | "id">("payslips");
  const [data, setData] = useState<any>(null);
  const [payslips, setPayslips] = useState<any[]>([]);
  const [idCard, setIdCard] = useState<any>(null);

  useEffect(() => {
    void api("/employees/me").then(async (d: any) => {
      setData(d);
      if (d.employee?.id) {
        const p = await api<{ payslips: any[] }>(`/employees/${d.employee.id}/payslips`);
        setPayslips(p.payslips || []);
      }
    });
    void api<{ employee: any; card: any; qrReference: string }>("/employee/id-card").then((d) => setIdCard(d));
  }, []);

  const latest = payslips.find((p) => p.status === "released" || p.status === "paid") || payslips[0];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Payslips &amp; ID</h1>
      <div className="grid grid-cols-2 rounded-lg border border-navy/10 bg-white p-1">
        <Button type="button" variant={tab === "payslips" ? "default" : "ghost"} onClick={() => setTab("payslips")}>My Payslips</Button>
        <Button type="button" variant={tab === "id" ? "default" : "ghost"} onClick={() => setTab("id")}>My ID Card</Button>
      </div>

      {tab === "payslips" && (
        <div className="space-y-3">
          {latest ? (
            <Card className="border-royal/30 bg-royal/5">
              <p className="text-xs uppercase text-slategray">Latest released salary · {latest.period_month}</p>
              <p className="mt-1 text-3xl font-bold text-navy">{formatINR(latest.net)}</p>
              <p className="mt-1 text-sm font-semibold">Payment status: {latest.status || "not paid"}</p>
              {latest.paid_at && <p className="text-xs text-slategray">Payment date: {latest.paid_at}</p>}
            </Card>
          ) : (
            <Card><p className="text-sm text-slategray">No released payslips available yet.</p></Card>
          )}
          {payslips.map((p) => (
            <Card key={p.id} className="flex items-center justify-between gap-3">
              <div><p className="font-semibold">{p.period_month}</p><p className="text-xs text-slategray">EPF {formatINR(p.epf)} · ESI {formatINR(p.esi)}</p></div>
              <div className="text-right"><p className="font-bold">{formatINR(p.net)}</p><Badge>{p.status || "draft"}</Badge></div>
            </Card>
          ))}
        </div>
      )}

      {tab === "id" && (
        <Card className="mx-auto max-w-md overflow-hidden p-0">
          <div className="flex items-center gap-2 bg-[#1E242B] px-5 py-4 text-white"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#86242A] font-bold text-[#C5A45D]">RC</div><p className="font-bold">RajCommando Security</p></div>
          <div className="p-6 text-center">
            <div className="mx-auto flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-2 border-navy/15 bg-cloud text-2xl font-bold">
              {idCard?.employee?.photo_url ? <img src={idCard.employee.photo_url} alt={idCard.employee.full_name} className="h-full w-full object-cover object-[50%_20%]" /> : (idCard?.employee?.full_name || data?.employee?.full_name || "Employee").slice(0, 2).toUpperCase()}
            </div>
            <p className="mt-3 text-xl font-bold">{idCard?.employee?.full_name || data?.employee?.full_name}</p>
            <p className="text-sm text-royal">{idCard?.employee?.designation || data?.employee?.designation}</p>
            <p className="mt-1 font-mono text-sm">{idCard?.employee?.employee_code || data?.employee?.employee_code}</p>
            <p className="mt-1 text-xs text-slategray">Branch: {idCard?.employee?.branch_name || "—"}</p>
            {idCard?.card && <p className="mt-2 text-xs text-slategray">Valid: {idCard.card.issued_at} to {idCard.card.expires_at}</p>}
            {idCard?.qrReference && <p className="mt-4 break-all rounded-lg bg-cloud p-3 font-mono text-[10px] text-slategray">{idCard.qrReference}</p>}
          </div>
        </Card>
      )}
    </div>
  );
}

export function EmployeeIncidents() {
  const [incidents, setIncidents] = useState<any[]>([]);
  const [category, setCategory] = useState("Security problem");
  const [severity, setSeverity] = useState("normal");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => new Date().toISOString().slice(0, 16));

  const refresh = async () => {
    try {
      const d = await api<{ incidents: any[] }>("/employee/incidents");
      setIncidents(d.incidents || []);
    } catch {
    }
  };

  useEffect(() => { void refresh(); }, []);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Incident Reports</h1><p className="text-sm text-slategray">Report and track site incidents.</p></div>
        <a href="tel:112" className="rounded-lg bg-red-600 px-4 py-3 text-sm font-bold text-white">Emergency 112</a>
      </div>

      <Card>
        <form className="grid gap-3 md:grid-cols-2" onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("/employee/incidents", { method: "POST", json: { category, severity, description, occurredAt } });
            setDescription("");
            toast.success("Incident reported", "Your incident report was submitted successfully.");
            await refresh();
          } catch (err: any) {
            toast.error("Unable to report incident", err.message || "Please try again.");
          }
        }}>
          <label className="text-sm font-medium">Category<select className="mt-1 h-11 w-full rounded-md border border-navy/15 px-3" value={category} onChange={(e) => setCategory(e.target.value)}><option>Security problem</option><option>Fire</option><option>Medical emergency</option><option>Suspicious activity</option><option>Equipment problem</option><option>Other issue</option></select></label>
          <label className="text-sm font-medium">Severity<select className="mt-1 h-11 w-full rounded-md border border-navy/15 px-3" value={severity} onChange={(e) => setSeverity(e.target.value)}><option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option></select></label>
          <label className="text-sm font-medium">Occurrence date and time<Input className="mt-1" type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} /></label>
          <label className="text-sm font-medium md:col-span-2">Description<Textarea className="mt-1" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe what happened" required /></label>
          <div className="md:col-span-2"><Button type="submit" variant="danger">Report Incident</Button></div>
        </form>
      </Card>
    </div>
  );
}
