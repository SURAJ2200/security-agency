import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertOctagon,
  ArrowLeftRight,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  LogOut,
  MapPin,
  Phone,
  RefreshCw,
  User,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSupervisorPortal } from "@/components/layout/SupervisorLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, FormSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { translateSupStatus } from "@/lib/supervisor-i18n";

export function downloadCsvContent(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── MODULE 01: DASHBOARD ─────────────────────────────────────────────────────

export function SupervisorDashboardPage() {
  const { selectedSiteId, lang, t, canSup, online } = useSupervisorPortal();
  const [opsModalOpen, setOpsModalOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor", "dashboard", selectedSiteId],
    queryFn: () =>
      api<{
        today: string;
        emptyState: boolean;
        metrics: Record<string, number>;
        sites: any[];
        upcomingShifts: any[];
        recentIncidents: any[];
        dailyReportStatus: any[];
        notifications: any[];
        opsManagers: any[];
      }>(`/supervisor/dashboard?siteId=${encodeURIComponent(selectedSiteId)}`),
    refetchInterval: online ? 15_000 : false,
    refetchIntervalInBackground: false,
  });

  if (isLoading) return <DashboardSkeleton metrics={8} charts={1} rows={4} />;

  if (!data || data.emptyState) {
    return (
      <Card className="mx-auto max-w-2xl space-y-4 p-8 text-center">
        <MapPin className="mx-auto h-10 w-10 text-royal" />
        <h1 className="text-xl font-bold text-navy dark:text-white">{t.noAssignedSitesTitle}</h1>
        <p className="text-sm text-slate">{t.noAssignedSitesBody}</p>
        <Link to="/app/supervisor/profile">
          <Button variant="outline">{t.myProfile}</Button>
        </Link>
      </Card>
    );
  }

  const m = data.metrics;
  const kpis = [
    { label: lang === "hi" ? "आवंटित साइटें" : "Assigned Sites", val: m.assignedSites, to: "/app/supervisor/sites", tone: "text-navy" },
    { label: lang === "hi" ? "आवंटित स्टाफ" : "Assigned Workforce", val: m.assignedWorkforce, to: "/app/supervisor/workforce", tone: "text-navy" },
    { label: lang === "hi" ? "आज निर्धारित गार्ड" : "Scheduled Today", val: m.scheduledGuardsToday, to: "/app/supervisor/duty-shifts", tone: "text-royal" },
    { label: lang === "hi" ? "ड्यूटी पर मौजूद" : "Currently On Duty", val: m.onDutyGuards, to: "/app/supervisor/attendance", tone: "text-emerald-700" },
    { label: lang === "hi" ? "चेक-आउट पूर्ण" : "Checked Out", val: m.checkedOutGuards, to: "/app/supervisor/attendance", tone: "text-slate" },
    { label: lang === "hi" ? "विलंब से आए" : "Late Arrivals", val: m.lateEmployees, to: "/app/supervisor/attendance", tone: "text-amber-600" },
    { label: lang === "hi" ? "अनुपस्थित" : "Absent Today", val: m.absentEmployees, to: "/app/supervisor/attendance", tone: "text-red-600" },
    { label: lang === "hi" ? "स्वीकृत छुट्टी पर" : "Approved Leave", val: m.employeesOnLeave, to: "/app/supervisor/leave", tone: "text-blue-600" },
    { label: lang === "hi" ? "हाजिरी सत्यापन बाकी" : "Pending Verification", val: m.pendingAttendanceVerification, to: "/app/supervisor/attendance", tone: "text-amber-700" },
    { label: lang === "hi" ? "खाली शिफ्ट" : "Uncovered Shifts", val: m.uncoveredShifts, to: "/app/supervisor/replacements", tone: "text-red-600" },
    { label: lang === "hi" ? "लंबित छुट्टी" : "Pending Leave", val: m.pendingLeaveRequests, to: "/app/supervisor/leave", tone: "text-amber-600" },
    { label: lang === "hi" ? "लंबित रिप्लेसमेंट" : "Pending Replacements", val: m.pendingReplacementRequests, to: "/app/supervisor/replacements", tone: "text-amber-600" },
    { label: lang === "hi" ? "छूटी गश्त" : "Missed Patrols", val: m.missedPatrols, to: "/app/supervisor/operations?tab=patrols", tone: "text-red-600" },
    { label: lang === "hi" ? "लंबित निरीक्षण" : "Pending Inspections", val: m.pendingInspections, to: "/app/supervisor/operations?tab=inspections", tone: "text-amber-600" },
    { label: lang === "hi" ? "खुली घटनाएं" : "Open Incidents", val: m.openIncidents, to: "/app/supervisor/incidents", tone: "text-red-600" },
    { label: lang === "hi" ? "आपातकालीन अलर्ट" : "Unack. Emergencies", val: m.unacknowledgedEmergencies, to: "/app/supervisor/incidents", tone: "text-red-700" },
  ];

  const chartData = data.sites.map((s) => ({
    name: String(s.name).slice(0, 14),
    Assigned: Number(s.assigned_count || 0),
    OnDuty: Number(s.on_duty_count || 0),
  }));

  return (
    <div className="space-y-6">
      {/* Header Row & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">
            {lang === "hi" ? "दैनिक फील्ड संचालन" : "Field Operations Overview"}
          </h1>
          <p className="text-xs text-slate">
            {lang === "hi" ? `लाइव ड्यूटी स्थिति · ${data.today}` : `Live Today Duty Snapshot · ${data.today}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canSup("supervisor.attendance.verify") && (
            <Link to="/app/supervisor/attendance">
              <Button size="sm" variant="outline">
                <Clock className="h-3.5 w-3.5" />
                {lang === "hi" ? "हाजिरी सत्यापित करें" : "Verify Attendance"}
              </Button>
            </Link>
          )}
          {canSup("supervisor.leave.review") && (
            <Link to="/app/supervisor/leave">
              <Button size="sm" variant="outline">
                <CalendarCheck className="h-3.5 w-3.5" />
                {lang === "hi" ? "छुट्टी समीक्षा" : "Review Leave"}
              </Button>
            </Link>
          )}
          {canSup("supervisor.replacements.request") && (
            <Link to="/app/supervisor/replacements">
              <Button size="sm" variant="outline">
                <RefreshCw className="h-3.5 w-3.5" />
                {lang === "hi" ? "रिप्लेसमेंट अनुरोध" : "Request Replacement"}
              </Button>
            </Link>
          )}
          {canSup("supervisor.inspections.create") && (
            <Link to="/app/supervisor/operations?tab=inspections">
              <Button size="sm" variant="outline">
                <ClipboardCheck className="h-3.5 w-3.5" />
                {lang === "hi" ? "निरीक्षण करें" : "Conduct Inspection"}
              </Button>
            </Link>
          )}
          {canSup("supervisor.incidents.create") && (
            <Link to="/app/supervisor/incidents">
              <Button size="sm" variant="danger">
                <AlertOctagon className="h-3.5 w-3.5" />
                {lang === "hi" ? "घटना रिपोर्ट" : "Report Incident"}
              </Button>
            </Link>
          )}
          {canSup("supervisor.reports.submit") && (
            <Link to="/app/supervisor/reports">
              <Button size="sm">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {lang === "hi" ? "दैनिक रिपोर्ट" : "Submit Daily Report"}
              </Button>
            </Link>
          )}
          <Button size="sm" variant="outline" onClick={() => setOpsModalOpen((v) => !v)}>
            <Phone className="h-3.5 w-3.5" />
            {lang === "hi" ? "ऑपरेशंस मैनेजर" : "Operations Manager"}
          </Button>
        </div>
      </div>

      {opsModalOpen && (
        <Card className="border-royal/30 bg-royal/5 p-4">
          <p className="text-sm font-bold">{lang === "hi" ? "ऑपरेशंस मैनेजर संपर्क" : "Authorized Operations Contacts"}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.opsManagers.map((om) => (
              <div key={om.id} className="flex items-center justify-between rounded-lg bg-white p-3 text-sm dark:bg-slate-900">
                <div>
                  <p className="font-semibold">{om.full_name}</p>
                  <p className="text-xs text-slate">{om.email}</p>
                </div>
                {om.phone && (
                  <a href={`tel:${om.phone}`} className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
                    Call
                  </a>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Database-Driven Operational KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-8">
        {kpis.map((k) => (
          <Link key={k.label} to={k.to}>
            <Card className="h-full p-3 transition-colors hover:border-royal">
              <p className="text-[11px] font-semibold uppercase text-slate">{k.label}</p>
              <p className={`mt-1 text-2xl font-bold ${k.tone}`}>{k.val ?? 0}</p>
            </Card>
          </Link>
        ))}
      </div>

      {/* Coverage Chart + Site Health Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">{lang === "hi" ? "साइटवार लाइव कवरेज" : "Site Coverage Today"}</h2>
            <Link to="/app/supervisor/sites" className="text-xs font-semibold text-royal hover:underline">
              View Sites →
            </Link>
          </div>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="Assigned" fill="#64748B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="OnDuty" fill="#86242A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="space-y-3 p-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">
              {lang === "hi" ? "आवंटित साइटें व दैनिक रिपोर्ट स्थिति" : "Assigned Sites & Daily Report Status"}
            </h2>
            <Link to="/app/supervisor/reports" className="text-xs font-semibold text-royal hover:underline">
              Daily Reports →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2">Site</th>
                  <th className="px-3 py-2">Workforce</th>
                  <th className="px-3 py-2">Open Incidents</th>
                  <th className="px-3 py-2">Daily Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {data.sites.map((s) => {
                  const rep = data.dailyReportStatus.find((r) => r.site_id === s.id);
                  return (
                    <tr key={s.id}>
                      <td className="px-3 py-2 font-semibold">
                        <Link to={`/app/supervisor/sites/${s.id}`} className="text-royal hover:underline">
                          {s.name}
                        </Link>
                        <p className="text-xs text-slate">{s.client_name}</p>
                      </td>
                      <td className="px-3 py-2">
                        {s.on_duty_count || 0} on duty / {s.assigned_count || 0} assigned
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={s.open_incidents > 0 ? "danger" : "default"}>{s.open_incidents || 0}</Badge>
                      </td>
                      <td className="px-3 py-2">
                        <Badge>{translateSupStatus(rep?.status || "pending", lang)}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Upcoming Shifts, Recent Incidents, Notifications */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="space-y-3 p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">{lang === "hi" ? "आगामी शिफ्ट" : "Upcoming Duty Shifts"}</h2>
            <Link to="/app/supervisor/duty-shifts" className="text-xs font-semibold text-royal hover:underline">
              Roster →
            </Link>
          </div>
          {data.upcomingShifts.length === 0 ? (
            <p className="text-sm text-slate">No upcoming shifts scheduled.</p>
          ) : (
            <div className="divide-y divide-navy/10 text-sm">
              {data.upcomingShifts.slice(0, 6).map((sh) => (
                <div key={sh.id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="font-semibold">
                      {sh.employee_name || (
                        <span className="text-red-600">{lang === "hi" ? "खाली शिफ्ट" : "Uncovered Shift"}</span>
                      )}
                    </p>
                    <p className="text-xs text-slate">
                      {sh.site_name} · {sh.shift_date} ({sh.start_time}–{sh.end_time})
                    </p>
                  </div>
                  <Badge variant={sh.uncovered ? "danger" : "default"}>
                    {translateSupStatus(sh.uncovered ? "uncovered" : sh.status, lang)}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3 p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">{lang === "hi" ? "हालिया घटनाएं" : "Recent Incidents"}</h2>
            <Link to="/app/supervisor/incidents" className="text-xs font-semibold text-royal hover:underline">
              View All →
            </Link>
          </div>
          {data.recentIncidents.length === 0 ? (
            <p className="text-sm text-slate">No incidents recorded across assigned sites.</p>
          ) : (
            <div className="space-y-2 text-sm">
              {data.recentIncidents.slice(0, 5).map((inc) => (
                <div key={inc.id} className="rounded-lg bg-cloud p-2.5 dark:bg-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold">{inc.incident_code}</span>
                    <Badge variant={inc.is_emergency ? "danger" : "default"}>
                      {translateSupStatus(inc.status, lang)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate">
                    {inc.site_name} · {inc.category} ({inc.severity})
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3 p-4 lg:col-span-3">
          <h2 className="text-sm font-bold">{t.notifications}</h2>
          {data.notifications.length === 0 ? (
            <p className="text-sm text-slate">{t.noNotifications}</p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.notifications.slice(0, 5).map((n) => (
                <div key={n.id} className="rounded-lg border border-navy/10 p-2.5">
                  <p className="font-semibold">{n.title}</p>
                  <p className="mt-0.5 text-slate">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// ─── MODULE 11: MY PROFILE ────────────────────────────────────────────────────

export function SupervisorProfilePage() {
  const { lang, setLang, dark, setDark, t } = useSupervisorPortal();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [phoneReq, setPhoneReq] = useState("");
  const [reasonReq, setReasonReq] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor", "profile"],
    queryFn: () => api<any>("/supervisor/profile"),
  });

  const reqMut = useMutation({
    mutationFn: () =>
      api("/supervisor/profile/change-requests", {
        method: "POST",
        json: { phone: phoneReq, reason: reasonReq || "Supervisor contact update" },
      }),
    onSuccess: () => {
      toast.success("Contact update request submitted to HR");
      setPhoneReq("");
      setReasonReq("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "profile"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const prefMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api("/supervisor/preferences", { method: "PATCH", json: payload }),
    onSuccess: () => {
      toast.success("Preferences updated");
      void qc.invalidateQueries({ queryKey: ["supervisor", "profile"] });
    },
  });

  if (isLoading) return <FormSkeleton fields={4} columns={2} withSubmit={false} />;

  const u = data?.user;
  const emp = data?.employee;
  const prefs = data?.preferences || {};
  const assignedSites = data?.assignedSites || [];
  const opsContacts = data?.opsContacts || [];

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">{t.myProfile}</h1>

      <Card className="flex flex-col gap-4 bg-navy p-5 text-white md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-royal text-xl font-bold">
            {(emp?.full_name || u?.full_name || "SP").slice(0, 2).toUpperCase()}
          </div>
          <div>
            <p className="text-xl font-bold">{emp?.full_name || u?.full_name}</p>
            <p className="text-sm text-cloud/80">
              {emp?.designation || "Field Supervisor"} · {emp?.employee_code || u?.role}
            </p>
            <p className="text-xs text-cloud/70">
              {emp?.branch_name || "Operations"} · {u?.email}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="success">{u?.is_active ? "Active" : "Suspended"}</Badge>
          {data?.canSwitchToEmployee && (
            <Button size="sm" variant="outline" className="text-navy" onClick={() => navigate("/app/employee")}>
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {t.switchToEmployee}
            </Button>
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <Card className="space-y-3 p-5">
            <p className="flex items-center gap-2 text-sm font-bold">
              <User className="h-4 w-4 text-royal" />
              Supervisor Identity & Reporting
            </p>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate">Full Name</dt>
                <dd className="font-semibold">{emp?.full_name || u?.full_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">Employee ID</dt>
                <dd className="font-mono font-semibold">{emp?.employee_code || "Unlinked"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">Branch</dt>
                <dd className="font-semibold">{emp?.branch_name || "Not specified"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">Contact Phone</dt>
                <dd className="font-semibold">{emp?.phone || u?.phone || "Not set"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">Reporting Operations Manager</dt>
                <dd className="font-semibold">{emp?.reporting_manager_name || opsContacts[0]?.full_name || "Operations Desk"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate">Branch / Office Phone</dt>
                <dd className="font-semibold">
                  {emp?.branch_phone ? (
                    <a href={`tel:${emp.branch_phone}`} className="text-royal hover:underline">
                      {emp.branch_phone}
                    </a>
                  ) : (
                    "Unavailable"
                  )}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="space-y-3 p-5">
            <p className="flex items-center gap-2 text-sm font-bold">
              <Building2 className="h-4 w-4 text-royal" />
              Assigned Sites ({assignedSites.length})
            </p>
            {assignedSites.length === 0 ? (
              <p className="text-sm text-slate">No active site assignments.</p>
            ) : (
              <div className="divide-y divide-navy/10 text-sm">
                {assignedSites.map((s: any) => (
                  <div key={s.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-semibold">{s.name}</p>
                      <p className="text-xs text-slate">
                        {s.client_name} · {s.city}
                      </p>
                    </div>
                    <Badge>{s.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-6">
          <Card className="space-y-3 p-5">
            <p className="text-sm font-bold">Language, Theme & Notification Preferences</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant={lang === "en" ? "default" : "outline"} onClick={() => setLang("en")}>
                English
              </Button>
              <Button variant={lang === "hi" ? "default" : "outline"} onClick={() => setLang("hi")}>
                हिंदी (Hindi)
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant={!dark ? "default" : "outline"} onClick={() => setDark(false)}>
                Light Theme
              </Button>
              <Button variant={dark ? "default" : "outline"} onClick={() => setDark(true)}>
                Dark Theme
              </Button>
            </div>
            <div className="space-y-2 pt-2 text-sm">
              {[
                { key: "in_app", label: "In-app operational alerts" },
                { key: "email", label: "Email digest & incident alerts" },
                { key: "sms", label: "SMS escalation alerts" },
                { key: "daily_report_reminder", label: "Daily operational report reminder" },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center justify-between rounded-lg border border-navy/10 px-3 py-2">
                  <span>{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={prefs[opt.key] !== 0}
                    onChange={(e) => prefMut.mutate({ [opt.key]: e.target.checked })}
                  />
                </label>
              ))}
            </div>
          </Card>

          <Card className="space-y-3 p-5">
            <p className="text-sm font-bold">Request Contact Information Update</p>
            <Input
              placeholder="New mobile number"
              value={phoneReq}
              onChange={(e) => setPhoneReq(e.target.value)}
            />
            <Input
              placeholder="Reason (optional)"
              value={reasonReq}
              onChange={(e) => setReasonReq(e.target.value)}
            />
            <Button disabled={phoneReq.trim().length < 6 || reqMut.isPending} onClick={() => reqMut.mutate()}>
              {t.submit}
            </Button>
          </Card>

          <Button
            variant="danger"
            className="w-full"
            onClick={() => {
              localStorage.removeItem("sc_sup_insp_drafts");
              localStorage.removeItem("sc_sup_daily_drafts");
              void logout().then(() => navigate("/"));
            }}
          >
            <LogOut className="h-4 w-4" />
            {t.logout}
          </Button>
        </div>
      </div>
    </div>
  );
}
