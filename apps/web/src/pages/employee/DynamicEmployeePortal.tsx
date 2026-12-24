import { EMPLOYEE_PORTAL_MODULES, type EmployeeModuleKey } from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileText, Plus, Printer, ShieldAlert, XCircle } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useEmployeePortal } from "@/components/layout/EmployeeLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { downloadTablePdf } from "@/lib/tablePdf";

const CARD_META: Record<string, { label: string; route?: string }> = {
  kpi_my_leads: { label: "Assigned Leads", route: "/app/employee/m/leads" },
  kpi_assigned_surveys: { label: "Assigned Site Surveys", route: "/app/employee/m/site_surveys" },
  kpi_quotations: { label: "Quotations", route: "/app/employee/m/quotations" },
  kpi_employees: { label: "Active Workforce", route: "/app/employee/m/employees" },
  kpi_pending_leaves: { label: "Pending Leave Requests", route: "/app/employee/m/leave" },
  kpi_attendance_today: { label: "Today's Attendance", route: "/app/employee/m/attendance" },
  kpi_pending_payroll: { label: "Payroll Runs", route: "/app/employee/m/payroll" },
  kpi_unpaid_invoices: { label: "Pending Invoices", route: "/app/employee/m/invoices" },
  kpi_open_incidents: { label: "Open Incidents", route: "/app/employee/m/incidents" },
};

export function DynamicEmployeeDashboard() {
  const { bootstrap, hasEmpPerm } = useEmployeePortal();
  const { data, isLoading } = useQuery({
    queryKey: ["employee", "dashboard", bootstrap?.user?.id],
    queryFn: () =>
      api<{ widgets: string[]; cards: Record<string, any>; charts: Record<string, any[]>; tasks: any[] }>(
        "/employee/dashboard",
      ),
    enabled: Boolean(bootstrap),
  });

  const assignmentQuery = useQuery({
    queryKey: ["employee", "my-assignments", bootstrap?.user?.id],
    queryFn: () => api<{ assignments: any[] }>("/employee/my-assignments"),
    enabled: Boolean(bootstrap?.user?.id),
    staleTime: 30_000,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  const assignments = assignmentQuery.data?.assignments || [];

  if (isLoading) return <DashboardSkeleton metrics={3} charts={0} rows={4} />;
  const widgets = new Set(data?.widgets || bootstrap?.dashboardWidgets || []);
  const cards = data?.cards || {};
  const charts = data?.charts || {};
  const tasks = data?.tasks || [];

  const allowedEmployeeCardKeys = new Set([
    "kpi_attendance_today",
    "kpi_pending_leaves",
    "kpi_pending_payroll",
  ]);
  const cardKeys = Object.keys(cards).filter((k) => k !== "kpi_my_shift" && allowedEmployeeCardKeys.has(k));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Workspace"
        description={`Personalized workspace for ${(bootstrap?.user?.roles || []).join(", ")}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {widgets.has("shortcut_new_lead") && hasEmpPerm("leads", "create") && (
              <Link to="/app/employee/m/leads">
                <Button size="sm">
                  <Plus className="h-4 w-4" />
                  New Lead
                </Button>
              </Link>
            )}
            {widgets.has("shortcut_apply_leave") && hasEmpPerm("leave", "create") && (
              <Link to="/app/employee/m/leave">
                <Button size="sm" variant="outline">
                  Apply Leave
                </Button>
              </Link>
            )}
            {widgets.has("shortcut_checkin") && hasEmpPerm("attendance", "create") && (
              <Link to="/app/employee/legacy-checkin">
                <Button size="sm">Guard Check-in / Check-out</Button>
              </Link>
            )}
          </div>
        }
      />

      <Card className="space-y-4">
        <CardTitle>My Assigned Sites</CardTitle>

        {assignmentQuery.isLoading ? (
          <ListSkeleton rows={2} />
        ) : assignmentQuery.isError ? (
          <div className="space-y-2">
            <p className="text-sm text-red-600">
              Unable to load assigned sites.
            </p>
            <Button size="sm" variant="outline"
              onClick={() => assignmentQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : assignments.length === 0 ? (
          <p className="text-sm text-slate">
            No site assignments yet.
          </p>
        ) : assignments.map((item) => (
          <div key={item.id}
            className="space-y-2 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-navy">
                {item.site_name}
              </p>
              <span className="rounded-full bg-royal/10 px-3 py-1 text-xs font-medium text-royal">
                {item.duty_status}
              </span>
            </div>
            <p className="text-sm text-slate">
              {item.site_address || "Address not available"}
            </p>
            <div className="grid gap-2 text-sm sm:grid-cols-3">
              <div>
                <p className="text-slate">Contract</p>
                <p className="font-medium">{item.contract_code}</p>
              </div>
              <div>
                <p className="text-slate">Duty Start Date</p>
                <p className="font-medium">{item.effective_start}</p>
              </div>
              <div>
                <p className="text-slate">Assigned Timing</p>
                <p className="font-medium">
                  {item.shift_start} - {item.shift_end}
                </p>
              </div>
            </div>
          </div>
        ))}
      </Card>

      {widgets.has("kpi_my_shift") && (
        <Card className="border-royal/30 bg-royal/5">
          <p className="text-xs font-semibold uppercase text-royal">Next Scheduled Shift</p>
          {cards.kpi_my_shift ? (
            <p className="mt-1 text-base font-bold text-navy">
              {cards.kpi_my_shift.site_name} · {cards.kpi_my_shift.shift_date} ({cards.kpi_my_shift.start_time}–
              {cards.kpi_my_shift.end_time})
            </p>
          ) : (
            <p className="mt-1 text-sm text-slate">No upcoming shift assigned.</p>
          )}
        </Card>
      )}

      {cardKeys.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cardKeys.map((key) => {
            const meta = CARD_META[key] || { label: key };
            return (
              <Card key={key} className="space-y-1">
                <p className="text-xs text-slate">{meta.label}</p>
                <p className="text-2xl font-bold text-navy">{cards[key]}</p>
                {meta.route && (
                  <Link to={meta.route} className="text-xs font-medium text-royal hover:underline">
                    Open module →
                  </Link>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {Object.entries(charts).filter(([chartKey]) => chartKey === "chart_attendance_7d").map(([chartKey, chartData]) => (
          <Card key={chartKey} className="space-y-3">
            <CardTitle>{chartKey === "chart_attendance_7d" ? "7-Day Attendance Trend" : "Sales Pipeline"}</CardTitle>
            <div className="h-56 w-full">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate">No data in range.</div>
              )}
            </div>
          </Card>
        ))}

        {widgets.has("notif_tasks") && (
          <Card className="space-y-3">
            <CardTitle>Assigned Tasks & Work Queue</CardTitle>
            <div className="divide-y divide-navy/10 text-sm">
              {tasks.map((t, idx) => (
                <div key={`${t.module}-${t.id}-${idx}`} className="flex items-center justify-between py-2.5">
                  <Link to={`/app/employee/m/${t.module}`} className="font-medium text-navy hover:text-royal">
                    {t.title}
                  </Link>
                  <StatusBadge status={t.status} />
                </div>
              ))}
              {tasks.length === 0 && <p className="py-6 text-center text-slate">No pending assigned tasks.</p>}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

export function DynamicEmployeeModulePage() {
  const { moduleKey } = useParams<{ moduleKey: EmployeeModuleKey }>();
  const { hasEmpPerm } = useEmployeePortal();
  const qc = useQueryClient();
  const [showCreateLead, setShowCreateLead] = useState(false);
  const [leadForm, setLeadForm] = useState({ companyName: "", contactName: "", phone: "", email: "" });

  const modInfo = EMPLOYEE_PORTAL_MODULES.find((m) => m.key === moduleKey);
  const allowed = moduleKey ? hasEmpPerm(moduleKey, "view") : false;

  const { data, isLoading } = useQuery({
    queryKey: ["employee", "module", moduleKey],
    queryFn: () => api<{ moduleKey: string; actions: string[]; scope: string; rows: any[] }>(`/employee/module/${moduleKey}`),
    enabled: Boolean(moduleKey && allowed),
  });

  const createLeadMut = useMutation({
    mutationFn: () =>
      api("/employee/module/leads", {
        method: "POST",
        body: JSON.stringify(leadForm),
      }),
    onSuccess: () => {
      toast.success("Lead created and assigned to you");
      setShowCreateLead(false);
      setLeadForm({ companyName: "", contactName: "", phone: "", email: "" });
      qc.invalidateQueries({ queryKey: ["employee", "module", "leads"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const leaveDecisionMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approve" | "reject" }) =>
      api(`/employee/module/leave/${id}/${decision}`, { method: "POST" }),
    onSuccess: (_, vars) => {
      toast.success(`Leave ${vars.decision}d`);
      qc.invalidateQueries({ queryKey: ["employee", "module", "leave"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const completeSurveyMut = useMutation({
    mutationFn: (id: string) =>
      api(`/employee/module/site_surveys/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completed" }),
      }),
    onSuccess: () => {
      toast.success("Site survey marked completed");
      qc.invalidateQueries({ queryKey: ["employee", "module", "site_surveys"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!allowed) {
    return (
      <Card className="mx-auto max-w-lg space-y-2 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-red-600" />
        <CardTitle>Access Denied</CardTitle>
        <p className="text-sm text-slate">
          You do not have permission to view the {modInfo?.label || moduleKey} module.
        </p>
      </Card>
    );
  }

  if (isLoading) return <TableSkeleton rows={5} columns={5} />;
  const rows = data?.rows || [];
  const actions = data?.actions || [];
  const cols = rows.length > 0 ? Object.keys(rows[0]).filter((k) => k !== "id") : [];

  function exportCsv() {
    if (rows.length === 0) return;
    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${moduleKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportPdf() {
    try {
      const headers = rows.length > 0 ? Object.keys(rows[0]).filter((k) => k !== "id") : ["Records"];
      const formattedHeaders = headers.map((h) =>
        h.replace(/[_-]+/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()),
      );
      const saved = downloadTablePdf({
        title: `${modInfo?.label || moduleKey || "Module"} Report`,
        filtersSummary: `Scope: ${data?.scope || "own"} | Rows: ${rows.length}`,
        headers: formattedHeaders,
        rows: rows.map((r) => headers.map((h) => r[h] ?? "")),
        filename: `rajcommando-${moduleKey || "records"}.pdf`,
      });
      toast.success("PDF downloaded", saved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={modInfo?.label || moduleKey || "Module"}
        description={`Data access scope: ${data?.scope?.toUpperCase()} · Actions: ${actions.join(", ")}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {moduleKey === "leads" && actions.includes("create") && (
              <Button size="sm" onClick={() => setShowCreateLead((v) => !v)}>
                <Plus className="h-4 w-4" />
                New Lead
              </Button>
            )}
            {(actions.includes("export") || actions.includes("download")) && (
              <>
                <Button size="sm" variant="outline" onClick={exportCsv}>
                  <Download className="h-4 w-4" />
                  Download CSV
                </Button>
                <Button size="sm" variant="outline" onClick={exportPdf}>
                  <FileText className="h-4 w-4" />
                  Download PDF
                </Button>
              </>
            )}
            {actions.includes("print") && (
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print
              </Button>
            )}
          </div>
        }
      />

      {showCreateLead && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Create Lead</CardTitle>
          <div className="grid gap-3 md:grid-cols-4">
            <Input
              placeholder="Company Name *"
              value={leadForm.companyName}
              onChange={(e) => setLeadForm({ ...leadForm, companyName: e.target.value })}
            />
            <Input
              placeholder="Contact Name *"
              value={leadForm.contactName}
              onChange={(e) => setLeadForm({ ...leadForm, contactName: e.target.value })}
            />
            <Input
              placeholder="Phone"
              value={leadForm.phone}
              onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })}
            />
            <Input
              placeholder="Email"
              value={leadForm.email}
              onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowCreateLead(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!leadForm.companyName.trim() || !leadForm.contactName.trim() || createLeadMut.isPending}
              onClick={() => createLeadMut.mutate()}
            >
              Save Lead
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        {rows.length > 0 ? (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                {cols.map((c) => (
                  <th key={c} className="px-4 py-3">
                    {c.replace(/_/g, " ")}
                  </th>
                ))}
                {(moduleKey === "leave" || moduleKey === "site_surveys") && <th className="px-4 py-3">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {rows.map((r) => (
                <tr key={r.id}>
                  {cols.map((c) => (
                    <td key={c} className="px-4 py-3 text-navy">
                      {c === "status" || c === "review_status" ? <StatusBadge status={String(r[c] || "")} /> : String(r[c] ?? "—")}
                    </td>
                  ))}
                  {moduleKey === "leave" && (
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        {actions.includes("approve") && r.status === "pending" && (
                          <Button size="sm" onClick={() => leaveDecisionMut.mutate({ id: r.id, decision: "approve" })}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </Button>
                        )}
                        {actions.includes("reject") && r.status === "pending" && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={async () => {
                              const ok = await confirmAction({
                                title: "Reject Leave Request",
                                description: "Reject this employee leave request?",
                                confirmText: "Reject Leave",
                                variant: "danger",
                              });
                              if (ok) leaveDecisionMut.mutate({ id: r.id, decision: "reject" });
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                  {moduleKey === "site_surveys" && (
                    <td className="px-4 py-3">
                      {actions.includes("edit") && r.status !== "completed" && (
                        <Button size="sm" variant="outline" onClick={() => completeSurveyMut.mutate(r.id)}>
                          Mark Completed
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-8 text-center text-sm text-slate">No records available within your access scope.</p>
        )}
      </Card>
    </div>
  );
}

export function EmployeeProfilePage() {
  const { bootstrap } = useEmployeePortal();
  return (
    <div className="space-y-6">
      <PageHeader title="My Profile & Permissions" description="Assigned organization details, roles, and active module scopes." />
      <Card className="grid gap-4 md:grid-cols-3">
        <div>
          <p className="text-xs text-slate">Name</p>
          <p className="font-semibold text-navy">{bootstrap?.user?.full_name}</p>
        </div>
        <div>
          <p className="text-xs text-slate">Email</p>
          <p className="font-semibold text-navy">{bootstrap?.user?.email}</p>
        </div>
        <div>
          <p className="text-xs text-slate">Assigned Roles</p>
          <p className="font-semibold text-navy">{(bootstrap?.user?.roles || []).join(", ")}</p>
        </div>
      </Card>
    </div>
  );
}
