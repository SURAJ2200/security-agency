import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/utils";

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
  const [msg, setMsg] = useState("");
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
        setMsg("Pending offline attendance synced. Server validation applied.");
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
      setMsg("GPS unavailable — QR or manual review path will be used.");
    }

    if (!navigator.onLine) {
      const next = [...pending, payload];
      savePending(next);
      setPending(next);
      setMsg("Saved offline. Remains unverified until server validation succeeds.");
      return;
    }

    try {
      const res = await api<any>("/attendance/check", { method: "POST", json: payload });
      setMsg(`Attendance ${type}: ${res.validationStatus}`);
      await refresh();
    } catch (e: any) {
      setMsg(e.message || "Attendance failed");
    }
  };

  if (!data) return <p>Loading...</p>;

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
          setMsg(`${res.disclaimer} Delivery: ${res.deliveryStatus}`);
        }}
      >
        {t.emergency}
      </Button>
      {msg && <p className="text-sm text-slategray">{msg}</p>}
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
          <p className="text-xs text-slategray">{new Date(r.recorded_at).toLocaleString()} · {r.validation_status}</p>
        </Card>
      ))}
    </div>
  );
}

export function EmployeePayslips() {
  const [data, setData] = useState<any>(null);
  const [payslips, setPayslips] = useState<any[]>([]);
  useEffect(() => {
    void api("/employees/me").then(async (d: any) => {
      setData(d);
      if (d.employee?.id) {
        const p = await api<{ payslips: any[] }>(`/employees/${d.employee.id}/payslips`);
        setPayslips(p.payslips);
      }
    });
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Payslips & ID</h1>
      <Card>
        <p className="text-sm text-slategray">Digital employee ID</p>
        <p className="text-xl font-bold">{data?.employee?.full_name}</p>
        <p className="text-sm">{data?.employee?.employee_code} · {data?.employee?.designation}</p>
      </Card>
      {payslips.map((p) => (
        <Card key={p.id} className="flex items-center justify-between">
          <div>
            <p className="font-semibold">{p.period_month}</p>
            <p className="text-xs text-slategray">EPF {formatINR(p.epf)} · ESI {formatINR(p.esi)}</p>
          </div>
          <p className="font-bold">{formatINR(p.net)}</p>
        </Card>
      ))}
      {payslips.length === 0 && <p className="text-sm text-slategray">No payslips yet. Generated after payroll run.</p>}
    </div>
  );
}
