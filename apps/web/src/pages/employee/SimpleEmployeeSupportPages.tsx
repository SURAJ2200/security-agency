import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertOctagon,
  CheckCircle2,
  LogOut,
  Phone,
  Printer,
  QrCode,
  Shield,
  Volume2,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSimpleEmployee } from "@/components/layout/SimpleEmployeeLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

// ─── MODULE 06: MY ID CARD ────────────────────────────────────────────────────

export function SimpleEmployeeIdCardPage() {
  const { t } = useSimpleEmployee();
  const { data, isLoading } = useQuery({
    queryKey: ["employee", "id-card"],
    queryFn: () => api<{ employee: any; card: any; qrReference: string }>("/employee/id-card"),
  });

  if (isLoading) return <Skeleton className="h-72 w-full" />;
  const emp = data?.employee;
  const card = data?.card;
  if (!emp || !card) return <Card className="p-6 text-center">ID Card unavailable</Card>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-navy">{t.idCard}</h1>
        <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          PDF
        </Button>
      </div>

      <Card className="overflow-hidden border-2 border-navy p-0">
        <div className="flex items-center justify-between bg-navy px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-gold" />
            <span className="text-base font-bold">SentriCore Security</span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              card.status === "active" ? "bg-emerald-500 text-white" : "bg-red-500 text-white"
            }`}
          >
            {card.status.toUpperCase()}
          </span>
        </div>

        <div className="space-y-4 p-5 text-center">
          <div className="mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-navy/20 bg-cloud text-2xl font-bold text-navy">
            {emp.photo_url ? (
              <img src={emp.photo_url} alt={emp.full_name} className="h-full w-full object-cover" />
            ) : (
              emp.full_name.slice(0, 2).toUpperCase()
            )}
          </div>
          <div>
            <p className="text-xl font-bold text-navy">{emp.full_name}</p>
            <p className="text-sm font-semibold text-royal">{emp.designation}</p>
            <p className="font-mono text-sm text-slate">{emp.employee_code}</p>
            {emp.branch_name && <p className="text-xs text-slate">{emp.branch_name}</p>}
          </div>

          <div className="rounded-lg bg-cloud p-3 text-xs text-slate">
            <p>Card No: {card.card_number}</p>
            <p>
              Valid: {card.issued_at} to {card.expires_at}
            </p>
          </div>

          <div className="flex flex-col items-center gap-1 rounded-lg border border-navy/10 p-3">
            <QrCode className="h-12 w-12 text-navy" />
            <p className="font-mono text-[11px] text-slate">{data?.qrReference}</p>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ─── MODULE 07: PATROL AND TASKS ──────────────────────────────────────────────

export function SimpleEmployeeTasksPage() {
  const { lang, t } = useSimpleEmployee();
  const qc = useQueryClient();
  const [cpQr, setCpQr] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "tasks"],
    queryFn: () => api<{ tasks: any[]; checkpoints: any[]; patrolLogs: any[] }>("/employee/tasks"),
  });

  const completeMut = useMutation({
    mutationFn: (id: string) => api(`/employee/tasks/${id}/complete`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => {
      toast.success(t.successSaved);
      qc.invalidateQueries({ queryKey: ["employee", "tasks"] });
      qc.invalidateQueries({ queryKey: ["employee", "home"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const patrolMut = useMutation({
    mutationFn: (checkpointId: string) =>
      api("/employee/patrols/checkpoint", {
        method: "POST",
        body: JSON.stringify({ checkpointId, qrToken: cpQr.trim() || undefined }),
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setCpQr("");
      qc.invalidateQueries({ queryKey: ["employee", "tasks"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const tasks = data?.tasks || [];
  const checkpoints = data?.checkpoints || [];
  const logs = data?.patrolLogs || [];

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-navy">{t.tasks}</h1>

      <Card className="space-y-3 p-4">
        <p className="text-sm font-bold text-navy">{lang === "hi" ? "आज के काम" : "Today's Tasks"}</p>
        {tasks.map((task) => (
          <div key={task.id} className="flex items-center justify-between gap-2 rounded-lg border border-navy/10 p-3">
            <div>
              <p className="font-semibold text-navy">{task.title}</p>
              {task.instructions && <p className="text-xs text-slate">{task.instructions}</p>}
            </div>
            {task.status === "completed" ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Done
              </span>
            ) : (
              <Button size="sm" className="min-h-[44px]" onClick={() => completeMut.mutate(task.id)}>
                Complete
              </Button>
            )}
          </div>
        ))}
        {tasks.length === 0 && <p className="text-sm text-slate">{lang === "hi" ? "कोई काम नहीं है।" : "No tasks assigned."}</p>}
      </Card>

      {checkpoints.length > 0 && (
        <Card className="space-y-3 p-4">
          <p className="text-sm font-bold text-navy">
            {t.patrol} ({logs.length}/{checkpoints.length})
          </p>
          <Input
            className="min-h-[48px]"
            placeholder={lang === "hi" ? "चेकपॉइंट QR कोड (वैकल्पिक)" : "Checkpoint QR token (optional)"}
            value={cpQr}
            onChange={(e) => setCpQr(e.target.value)}
          />
          <div className="space-y-2">
            {checkpoints.map((cp) => (
              <div key={cp.id} className="flex items-center justify-between rounded-lg bg-cloud p-3">
                <span className="text-sm font-semibold text-navy">
                  #{cp.sequence_no} {cp.name}
                </span>
                <Button size="sm" className="min-h-[44px]" onClick={() => patrolMut.mutate(cp.id)}>
                  Scan / Verify
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

// ─── MODULE 08: MESSAGES ──────────────────────────────────────────────────────

export function SimpleEmployeeMessagesPage() {
  const { t, speak } = useSimpleEmployee();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "messages"],
    queryFn: () => api<{ notifications: any[]; announcements: any[] }>("/employee/messages"),
  });

  const readMut = useMutation({
    mutationFn: (id: string) => api(`/employee/messages/${id}/read`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["employee", "messages"] });
      qc.invalidateQueries({ queryKey: ["employee", "home"] });
    },
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-navy">{t.messages}</h1>
      {(data?.notifications || []).map((n) => (
        <Card key={n.id} className={`space-y-2 p-4 ${n.read_at ? "opacity-80" : "border-royal/40"}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-base font-bold text-navy">{n.title}</p>
            <button
              type="button"
              onClick={() => speak(`${n.title}. ${n.body}`)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cloud text-navy"
            >
              <Volume2 className="h-5 w-5" />
            </button>
          </div>
          <p className="text-sm text-slate">{n.body}</p>
          <div className="flex items-center justify-between text-xs text-slate">
            <span>{n.created_at}</span>
            {!n.read_at && (
              <Button size="sm" variant="outline" onClick={() => readMut.mutate(n.id)}>
                Mark Read
              </Button>
            )}
          </div>
        </Card>
      ))}
      {(data?.notifications || []).length === 0 && (
        <Card className="p-6 text-center text-sm text-slate">No messages.</Card>
      )}
    </div>
  );
}

// ─── MODULE 09: HELP AND EMERGENCY ────────────────────────────────────────────

export function SimpleEmployeeHelpPage() {
  const { lang, t, online } = useSimpleEmployee();
  const qc = useQueryClient();
  const [category, setCategory] = useState("salary");
  const [desc, setDesc] = useState("");
  const [sosCat, setSosCat] = useState("Security Incident");

  const { data: contacts } = useQuery({
    queryKey: ["employee", "help", "contacts"],
    queryFn: () => api<{ supervisor: any; branch: any; emergencyIndiaNumber: string }>("/employee/help/contacts"),
  });

  const { data: grvData } = useQuery({
    queryKey: ["employee", "grievances"],
    queryFn: () => api<{ grievances: any[] }>("/employee/grievances"),
  });

  const grvMut = useMutation({
    mutationFn: () => api("/employee/grievances", { method: "POST", body: JSON.stringify({ category, description: desc }) }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setDesc("");
      qc.invalidateQueries({ queryKey: ["employee", "grievances"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sosMut = useMutation({
    mutationFn: () =>
      api("/employee/emergencies", {
        method: "POST",
        body: JSON.stringify({ category: sosCat, description: `Employee emergency alert: ${sosCat}` }),
      }),
    onSuccess: (res: any) => toast.success(`SOS Queued (${res.incident_code})`),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-navy">{t.help}</h1>

      {/* Emergency Section */}
      <Card className="space-y-3 border-2 border-red-500 bg-red-50 p-4">
        <p className="flex items-center gap-2 text-base font-bold text-red-900">
          <AlertOctagon className="h-5 w-5" />
          {t.emergencyHelp}
        </p>
        <a
          href="tel:112"
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-base font-bold text-white"
        >
          <Phone className="h-5 w-5" />
          {t.call112}
        </a>
        <div className="grid grid-cols-2 gap-2">
          {["Medical", "Fire", "Security Incident", "Safety"].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSosCat(c)}
              className={`min-h-[44px] rounded-lg border px-2 text-xs font-bold ${
                sosCat === c ? "border-red-700 bg-red-700 text-white" : "border-red-200 bg-white text-red-900"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <Button
          variant="danger"
          className="min-h-[52px] w-full text-base font-bold"
          disabled={!online || sosMut.isPending}
          onClick={() => sosMut.mutate()}
        >
          {online ? `Send SentriCore Alert (${sosCat})` : t.noInternet}
        </Button>
      </Card>

      {/* Call Supervisor & Office */}
      <Card className="space-y-3 p-4">
        <p className="text-sm font-bold text-navy">{t.supervisor} & Office</p>
        {contacts?.supervisor?.phone && (
          <a
            href={`tel:${contacts.supervisor.phone}`}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white"
          >
            <Phone className="h-4 w-4" />
            {t.callSupervisor} ({contacts.supervisor.name})
          </a>
        )}
        {contacts?.branch?.phone && (
          <a
            href={`tel:${contacts.branch.phone}`}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-navy/20 bg-white px-4 text-sm font-bold text-navy"
          >
            <Phone className="h-4 w-4" />
            Call Office ({contacts.branch.name})
          </a>
        )}
      </Card>

      {/* My Complaint */}
      <Card className="space-y-3 p-4">
        <p className="text-sm font-bold text-navy">{t.myComplaint}</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: "salary", label: "सैलरी / Salary" },
            { id: "attendance", label: "हाजिरी / Attendance" },
            { id: "harassment", label: "सुरक्षा / Safety" },
            { id: "uniform", label: "वर्दी / Uniform" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setCategory(opt.id)}
              className={`min-h-[44px] rounded-lg border px-2 text-xs font-bold ${
                category === opt.id ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <Input
          className="min-h-[48px]"
          placeholder={lang === "hi" ? "अपनी शिकायत लिखें..." : "Write your complaint..."}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
        />
        <Button className="min-h-[48px] w-full" disabled={desc.trim().length < 4 || grvMut.isPending} onClick={() => grvMut.mutate()}>
          {t.submit}
        </Button>

        {(grvData?.grievances || []).slice(0, 5).map((g) => (
          <div key={g.id} className="rounded-lg bg-cloud p-2.5 text-xs">
            <div className="flex justify-between font-bold text-navy">
              <span>{g.category}</span>
              <span>{g.status}</span>
            </div>
            <p className="text-slate">{g.description}</p>
          </div>
        ))}
      </Card>
    </div>
  );
}

// ─── MODULE 10: MY PROFILE ────────────────────────────────────────────────────

export function SimpleEmployeeProfilePage() {
  const { lang, setLang, audioAssist, setAudioAssist, t } = useSimpleEmployee();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [phoneReq, setPhoneReq] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "profile"],
    queryFn: () => api<{ employee: any; email: string; documents: any[]; equipment: any[] }>("/employee/profile"),
  });

  const changeMut = useMutation({
    mutationFn: () =>
      api("/employee/profile/change-requests", {
        method: "POST",
        body: JSON.stringify({ phone: phoneReq }),
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setPhoneReq("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const emp = data?.employee;

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-navy">{t.profile}</h1>

      <Card className="space-y-2 p-4">
        <p className="text-base font-bold text-navy">{emp?.full_name}</p>
        <p className="text-sm text-slate">
          {emp?.employee_code} · {emp?.designation}
        </p>
        <p className="text-sm text-slate">{emp?.branch_name || "Main Branch"}</p>
        <p className="text-sm text-slate">{emp?.phone || data?.email}</p>
      </Card>

      <Card className="space-y-3 p-4">
        <p className="text-sm font-bold text-navy">Language & Audio</p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            className="min-h-[48px]"
            variant={lang === "hi" ? "default" : "outline"}
            onClick={() => setLang("hi")}
          >
            हिंदी (Hindi)
          </Button>
          <Button
            className="min-h-[48px]"
            variant={lang === "en" ? "default" : "outline"}
            onClick={() => setLang("en")}
          >
            English
          </Button>
        </div>
        <label className="flex min-h-[44px] items-center justify-between rounded-lg border border-navy/10 px-3 text-sm font-semibold">
          <span>Audio Assistance ({t.listen})</span>
          <input type="checkbox" checked={audioAssist} onChange={(e) => setAudioAssist(e.target.checked)} />
        </label>
      </Card>

      <Card className="space-y-3 p-4">
        <p className="text-sm font-bold text-navy">Request Phone Number Update</p>
        <Input
          className="min-h-[48px]"
          placeholder="New mobile number"
          value={phoneReq}
          onChange={(e) => setPhoneReq(e.target.value)}
        />
        <Button className="min-h-[48px] w-full" disabled={phoneReq.trim().length < 6 || changeMut.isPending} onClick={() => changeMut.mutate()}>
          {t.submit}
        </Button>
      </Card>

      <Button
        variant="danger"
        className="min-h-[52px] w-full text-base font-bold"
        onClick={() => {
          localStorage.removeItem("sentricore_emp_offline_att");
          void logout().then(() => navigate("/login/employee"));
        }}
      >
        <LogOut className="h-5 w-5" />
        {t.logout}
      </Button>
    </div>
  );
}
