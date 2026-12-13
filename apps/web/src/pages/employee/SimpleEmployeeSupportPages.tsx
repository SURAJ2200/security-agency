import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertOctagon,
  CheckCircle2,
  FileText,
  LogOut,
  Package,
  Phone,
  Printer,
  QrCode,
  Shield,
  UserCheck,
  Volume2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSimpleEmployee } from "@/components/layout/SimpleEmployeeLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CardSkeleton, FormSkeleton, ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { translateEmpStatus } from "@/lib/employee-i18n";

// ─── MODULE 06: MY ID CARD ────────────────────────────────────────────────────

export function SimpleEmployeeIdCardPage() {
  const { lang, t } = useSimpleEmployee();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["employee", "id-card"],
    queryFn: () => api<{ employee: any; card: any; qrReference: string }>("/employee/id-card"),
  });

  if (isLoading) return <FormSkeleton fields={4} columns={1} withSubmit={false} />;
  if (isError || !data?.employee || !data?.card) {
    return (
      <Card className="mx-auto max-w-md space-y-3 p-6 text-center">
        <p className="text-sm font-semibold text-navy">{t.cardUnavailable}</p>
        <Button variant="outline" onClick={() => void refetch()}>
          {t.retry}
        </Button>
      </Card>
    );
  }
  const emp = data.employee;
  const card = data.card;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-navy md:text-xl">{t.idCard}</h1>
        <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          {t.printPdf}
        </Button>
      </div>

      <Card className="overflow-hidden border-2 border-navy p-0">
        <div className="flex items-center justify-between bg-navy px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-gold" />
            <span className="text-base font-bold">{t.sentricoreSecurity}</span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              card.status === "active" ? "bg-emerald-500 text-white" : "bg-red-500 text-white"
            }`}
          >
            {translateEmpStatus(card.status, lang).toUpperCase()}
          </span>
        </div>

        <div className="grid gap-6 p-6 md:grid-cols-2 md:items-center">
          <div className="space-y-3 text-center">
            <div className="mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-navy/20 bg-cloud text-2xl font-bold text-navy">
              {emp.photo_url ? (
                <img src={emp.photo_url} alt={emp.full_name} className="h-full w-full object-cover object-[50%_20%]" />
              ) : (
                (emp.full_name || "EM").slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <p className="text-xl font-bold text-navy">{emp.full_name}</p>
              <p className="text-sm font-semibold text-royal">{emp.designation || t.securityPersonnel}</p>
              <p className="font-mono text-sm text-slate">{emp.employee_code}</p>
              {emp.branch_name && <p className="text-xs text-slate">{emp.branch_name}</p>}
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-lg bg-cloud p-3 text-sm text-slate">
              <p className="font-semibold text-navy">
                {t.cardNo}: {card.card_number}
              </p>
              <p>
                {t.issued}: {card.issued_at}
              </p>
              <p>
                {t.validUntil}: {card.expires_at}
              </p>
            </div>

            <div className="flex flex-col items-center gap-1 rounded-lg border border-navy/10 p-3">
              <QrCode className="h-14 w-14 text-navy" />
              <p className="font-mono text-[11px] text-slate">{data.qrReference}</p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ─── MODULE 07: PATROL AND TASKS ──────────────────────────────────────────────

export function SimpleEmployeeTasksPage() {
  const { t } = useSimpleEmployee();
  const qc = useQueryClient();
  const [cpQr, setCpQr] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "tasks"],
    queryFn: () => api<{ tasks: any[]; checkpoints: any[]; patrolLogs: any[] }>("/employee/tasks"),
  });

  const completeMut = useMutation({
    mutationFn: (id: string) => api(`/employee/tasks/${id}/complete`, { method: "POST", json: {} }),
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
        json: { checkpointId, qrToken: cpQr.trim() || undefined },
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setCpQr("");
      qc.invalidateQueries({ queryKey: ["employee", "tasks"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const tasks = data?.tasks || [];
  const checkpoints = data?.checkpoints || [];
  const logs = data?.patrolLogs || [];

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-bold text-navy md:text-xl">{t.tasks}</h1>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3 p-4 md:p-5">
          <p className="text-sm font-bold text-navy">{t.todaysTasks}</p>
          {tasks.map((task) => (
            <div key={task.id} className="flex items-center justify-between gap-2 rounded-lg border border-navy/10 p-3">
              <div>
                <p className="font-semibold text-navy">{task.title}</p>
                {task.instructions && <p className="text-xs text-slate">{task.instructions}</p>}
              </div>
              {task.status === "completed" ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  {t.doneLabel}
                </span>
              ) : (
                <Button size="sm" className="min-h-[44px]" onClick={() => completeMut.mutate(task.id)}>
                  {t.completeBtn}
                </Button>
              )}
            </div>
          ))}
          {tasks.length === 0 && <p className="text-sm text-slate">{t.noTasksAssigned}</p>}
        </Card>

        {checkpoints.length > 0 && (
          <Card className="space-y-3 p-4 md:p-5">
            <p className="text-sm font-bold text-navy">
              {t.patrol} ({logs.length}/{checkpoints.length})
            </p>
            <Input
              className="min-h-[48px]"
              placeholder={t.checkpointQrPlaceholder}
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
                    {t.scanVerifyBtn}
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

// ─── MODULE 08: MESSAGES ──────────────────────────────────────────────────────

export function SimpleEmployeeMessagesPage() {
  const { t, speak } = useSimpleEmployee();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "messages"],
    queryFn: () => api<{ notifications: any[]; announcements: any[]; nextBoundaryAt?: string | null }>("/employee/messages"),
    refetchInterval: 45_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!data?.nextBoundaryAt) return;
    const ms = Date.parse(data.nextBoundaryAt) - Date.now();
    if (!Number.isFinite(ms) || ms > 3_600_000) return;
    const timer = window.setTimeout(() => {
      void qc.invalidateQueries({ queryKey: ["employee", "messages"] });
    }, Math.max(500, ms + 250));
    return () => window.clearTimeout(timer);
  }, [data?.nextBoundaryAt, qc]);

  const readMut = useMutation({
    mutationFn: (id: string) => api(`/employee/messages/${id}/read`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["employee", "messages"] });
      qc.invalidateQueries({ queryKey: ["employee", "home"] });
    },
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const notifications = data?.notifications || [];
  const announcements = data?.announcements || [];

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-bold text-navy md:text-xl">{t.messages}</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <p className="text-sm font-bold uppercase text-slate">{t.notificationsTitle}</p>
          {notifications.map((n) => (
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
                    {t.markRead}
                  </Button>
                )}
              </div>
            </Card>
          ))}
          {notifications.length === 0 && (
            <Card className="p-6 text-center text-sm text-slate">{t.noMessages}</Card>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-sm font-bold uppercase text-slate">{t.announcementsTitle}</p>
          {announcements.map((a) => (
            <Card key={a.id} className="space-y-1 p-4">
              <p className="font-bold text-navy">{a.title}</p>
              <p className="text-sm text-slate">{a.message}</p>
              <p className="text-xs text-slate">{a.published_at || a.created_at}</p>
            </Card>
          ))}
          {announcements.length === 0 && (
            <Card className="p-6 text-center text-sm text-slate">{t.noAnnouncements}</Card>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── MODULE 09: INCIDENT REPORTS, HELP AND EMERGENCY ──────────────────────────

export function SimpleEmployeeHelpPage() {
  const { lang, t, online } = useSimpleEmployee();
  const qc = useQueryClient();
  const [category, setCategory] = useState("salary");
  const [desc, setDesc] = useState("");
  const [sosCat, setSosCat] = useState("Security Incident");
  const [sosDesc, setSosDesc] = useState("");

  const { data: contacts } = useQuery({
    queryKey: ["employee", "help", "contacts"],
    queryFn: () => api<{ supervisor: any; branch: any; emergencyIndiaNumber: string }>("/employee/help/contacts"),
  });

  const { data: grvData } = useQuery({
    queryKey: ["employee", "grievances"],
    queryFn: () => api<{ grievances: any[] }>("/employee/grievances"),
  });

  const grvMut = useMutation({
    mutationFn: () =>
      api("/employee/grievances", { method: "POST", json: { category, description: desc } }),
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
        json: {
          category: sosCat,
          description: sosDesc.trim() || `Employee report: ${sosCat}`,
        },
      }),
    onSuccess: (res: any) => {
      toast.success(`${t.reportedPrefix} (${res.incident_code})`);
      setSosDesc("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const grievances = grvData?.grievances || [];
  const openCount = grievances.filter((g) => g.status === "open").length;
  const activeSosLabel = t.sosCategories.find((item) => item.value === sosCat)?.label || sosCat;

  return (
    <div className="space-y-6">
      <div className="hidden gap-4 md:grid md:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.submittedReports}</p>
          <p className="mt-1 text-2xl font-bold text-navy">{grievances.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.openIssues}</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{openCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase text-slate">{t.supervisor}</p>
          <p className="mt-1 text-base font-bold text-navy">{contacts?.supervisor?.name || t.controlRoom}</p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          {/* Emergency / Site Incident Section */}
          <Card className="space-y-3 border-2 border-red-500 bg-red-50 p-4">
            <p className="flex items-center gap-2 text-base font-bold text-red-900">
              <AlertOctagon className="h-5 w-5" />
              {t.emergencyHelp} & {t.siteIncident}
            </p>
            <a
              href="tel:112"
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-bold text-white"
            >
              <Phone className="h-5 w-5" />
              {t.call112}
            </a>
            <div className="grid grid-cols-2 gap-2">
              {t.sosCategories.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setSosCat(c.value)}
                  className={`min-h-[44px] rounded-lg border px-2 text-xs font-bold ${
                    sosCat === c.value ? "border-red-700 bg-red-700 text-white" : "border-red-200 bg-white text-red-900"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <Input
              className="min-h-[48px] bg-white"
              placeholder={t.incidentDetailsPlaceholder}
              value={sosDesc}
              onChange={(e) => setSosDesc(e.target.value)}
            />
            <Button
              variant="danger"
              className="min-h-[48px] w-full text-sm font-bold"
              disabled={!online || sosMut.isPending}
              onClick={() => sosMut.mutate()}
            >
              {online ? `${t.sendSentricoreAlert} (${activeSosLabel})` : t.noInternet}
            </Button>
          </Card>

          {/* Call Supervisor & Office */}
          <Card className="space-y-3 p-4">
            <p className="text-sm font-bold text-navy">{t.supervisorOfficeContacts}</p>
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
                {t.callOffice} ({contacts.branch.name})
              </a>
            )}
          </Card>

          {/* My Complaint Form */}
          <Card className="space-y-3 p-4">
            <p className="text-sm font-bold text-navy">{t.myComplaint}</p>
            <div className="grid grid-cols-2 gap-2">
              {t.complaintCategories.map((opt) => (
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
              placeholder={t.writeComplaintPlaceholder}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
            />
            <Button
              className="min-h-[48px] w-full"
              disabled={desc.trim().length < 4 || grvMut.isPending}
              onClick={() => grvMut.mutate()}
            >
              {t.submit}
            </Button>
          </Card>
        </div>

        {/* Right: Report & Grievance History Table (Desktop) / Cards (Mobile) */}
        <div className="lg:col-span-7">
          <Card className="space-y-3 p-4 md:p-5">
            <p className="text-base font-bold text-navy">{t.complaintIncidentHistory}</p>
            {grievances.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate">{t.noComplaintsYet}</p>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                      <tr>
                        <th className="px-3 py-2">{t.category}</th>
                        <th className="px-3 py-2">{t.description}</th>
                        <th className="px-3 py-2">{t.status}</th>
                        <th className="px-3 py-2">{t.resolution}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy/10">
                      {grievances.map((g) => (
                        <tr key={g.id}>
                          <td className="px-3 py-2.5 font-semibold uppercase text-navy">
                            {translateEmpStatus(g.category, lang)}
                          </td>
                          <td className="px-3 py-2.5 text-slate">{g.description}</td>
                          <td className="px-3 py-2.5">
                            <span className="rounded-full bg-cloud px-2.5 py-0.5 text-xs font-bold uppercase text-navy">
                              {translateEmpStatus(g.status, lang)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-slate">{g.resolution_notes || t.pendingReview}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-2 md:hidden">
                  {grievances.slice(0, 8).map((g) => (
                    <div key={g.id} className="rounded-lg bg-cloud p-3 text-xs">
                      <div className="flex justify-between font-bold text-navy">
                        <span className="uppercase">{translateEmpStatus(g.category, lang)}</span>
                        <span>{translateEmpStatus(g.status, lang)}</span>
                      </div>
                      <p className="mt-1 text-slate">{g.description}</p>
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

// ─── MODULE 10: MY PROFILE (Fixed Missing Employee Data & Responsive Desktop) ─

export function SimpleEmployeeProfilePage() {
  const { lang, setLang, audioAssist, setAudioAssist, t } = useSimpleEmployee();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [phoneReq, setPhoneReq] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["employee", "profile", user?.id],
    queryFn: () =>
      api<{ employee: any; email: string; documents: any[]; equipment: any[]; changeRequests: any[] }>(
        "/employee/profile",
      ),
    enabled: Boolean(user),
  });

  const changeMut = useMutation({
    mutationFn: () =>
      api("/employee/profile/change-requests", {
        method: "POST",
        json: { phone: phoneReq },
      }),
    onSuccess: () => {
      toast.success(t.successSaved);
      setPhoneReq("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <CardSkeleton lines={2} />
        <ListSkeleton rows={4} />
      </div>
    );
  }

  const emp = data?.employee;
  const fullName = emp?.full_name || user?.full_name || t.unavailable;
  const empCode = emp?.employee_code || null;
  const designation = emp?.designation || null;
  const branchName = emp?.branch_name || null;
  const contactPhone = emp?.phone || user?.phone || null;
  const contactEmail = data?.email || user?.email || null;
  const documents = data?.documents || [];
  const equipment = data?.equipment || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-navy md:text-xl">{t.profile}</h1>
        {isError && (
          <Button size="sm" variant="outline" onClick={() => void refetch()}>
            {t.retry}
          </Button>
        )}
      </div>

      {/* Professional Profile Header */}
      <Card className="flex flex-col gap-4 bg-navy p-5 text-white md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-royal text-xl font-bold">
            {emp?.photo_url ? (
              <img src={emp.photo_url} alt={fullName} className="h-full w-full object-cover object-[50%_20%]" />
            ) : (
              fullName.slice(0, 2).toUpperCase()
            )}
          </div>
          <div>
            <p className="text-xl font-bold">{fullName}</p>
            <p className="text-sm text-cloud/80">
              {[designation, empCode].filter(Boolean).join(" · ") || t.activeEmployee}
            </p>
            <p className="text-xs text-cloud/70">
              {[branchName, contactEmail].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        {emp?.status && (
          <span className="w-fit rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold uppercase text-emerald-200">
            {translateEmpStatus(emp.status, lang)}
          </span>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Actual Employee Details, Documents, Equipment */}
        <div className="space-y-4 lg:col-span-6">
          <Card className="space-y-3 p-4 md:p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-navy">
              <UserCheck className="h-4 w-4 text-royal" />
              {t.myDetails}
            </p>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate">{t.fullName}</dt>
                <dd className="font-semibold text-navy">{fullName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">{t.employeeId}</dt>
                <dd className="font-mono font-semibold text-navy">{empCode || t.notAssigned}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">{t.designation}</dt>
                <dd className="font-semibold text-navy">{designation || t.notAssigned}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">{t.branch}</dt>
                <dd className="font-semibold text-navy">{branchName || t.notAssigned}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">{t.mobileNumber}</dt>
                <dd className="font-semibold text-navy">{contactPhone || t.notProvided}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">{t.email}</dt>
                <dd className="truncate font-semibold text-navy">{contactEmail || t.notProvided}</dd>
              </div>
            </dl>
          </Card>

          <Card className="space-y-3 p-4 md:p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-navy">
              <FileText className="h-4 w-4 text-royal" />
              {t.myDocuments} ({documents.length})
            </p>
            {documents.length > 0 ? (
              <div className="divide-y divide-navy/10 text-sm">
                {documents.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between py-2">
                    <span className="font-medium text-navy">{doc.doc_type}</span>
                    <span className="rounded bg-cloud px-2 py-0.5 text-xs font-semibold text-slate">
                      {translateEmpStatus(doc.status, lang)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate">{t.noDocumentsUploaded}</p>
            )}
          </Card>

          {equipment.length > 0 && (
            <Card className="space-y-3 p-4 md:p-5">
              <p className="flex items-center gap-2 text-sm font-bold text-navy">
                <Package className="h-4 w-4 text-royal" />
                {t.issuedEquipment}
              </p>
              <div className="divide-y divide-navy/10 text-sm">
                {equipment.map((eq) => (
                  <div key={eq.id} className="flex items-center justify-between py-2">
                    <span className="font-medium text-navy">
                      {eq.name} (x{eq.quantity})
                    </span>
                    <span className="text-xs text-slate">{eq.assigned_at}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right: Language, Audio Assistance, Contact Update Form & Logout */}
        <div className="space-y-4 lg:col-span-6">
          <Card className="space-y-3 p-4 md:p-5">
            <p className="text-sm font-bold text-navy">{t.languageAndAudio}</p>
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
              <span>
                {t.audioAssistance} ({t.listen})
              </span>
              <input type="checkbox" checked={audioAssist} onChange={(e) => setAudioAssist(e.target.checked)} />
            </label>
          </Card>

          <Card className="space-y-3 p-4 md:p-5">
            <p className="text-sm font-bold text-navy">{t.requestMobileUpdate}</p>
            <Input
              className="min-h-[48px]"
              placeholder={t.newMobilePlaceholder}
              value={phoneReq}
              onChange={(e) => setPhoneReq(e.target.value)}
            />
            <Button
              className="min-h-[48px] w-full md:w-auto"
              disabled={phoneReq.trim().length < 6 || changeMut.isPending}
              onClick={() => changeMut.mutate()}
            >
              {t.submit}
            </Button>
          </Card>

          <Button
            variant="danger"
            className="min-h-[52px] w-full text-base font-bold"
            onClick={() => {
              localStorage.removeItem("sentricore_emp_offline_att");
              void logout().then(() => navigate("/"));
            }}
          >
            <LogOut className="h-5 w-5" />
            {t.logout}
          </Button>
        </div>
      </div>
    </div>
  );
}
