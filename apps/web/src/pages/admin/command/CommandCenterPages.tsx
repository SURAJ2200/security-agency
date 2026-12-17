import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, CheckCircle2, ChevronRight, Plus, Shield, UserCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, UpdatingIndicator } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api, getFriendlyErrorMessage } from "@/lib/api";
import { formatINR } from "@/lib/utils";

export function CommandOverviewPage() {
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["command-overview"],
    queryFn: () => api<{ kpis: Record<string, number>; charts: { branchPerformance: any[]; incidentTrends: any[] } }>("/command/overview"),
  });

  if (isLoading) return <DashboardSkeleton metrics={8} charts={2} rows={0} />;
  if (error || !data?.kpis) {
    return (
      <Card className="space-y-3 border-rose-300 bg-rose-50 p-6 text-rose-700" role="alert">
        <p className="font-semibold">Failed to load Command Center.</p>
        <p className="text-sm">{getFriendlyErrorMessage(error)}</p>
        <Button size="sm" variant="outline" onClick={() => void refetch()}>
          Retry
        </Button>
      </Card>
    );
  }

  const k = data.kpis;
  const overviewCards = [
    {
      label: "Guards",
      total: k.activeGuards ?? 0,
      subtitle: `${k.deployedGuards ?? 0} deployed · ${k.availableGuards ?? 0} available`,
      cta: "View guards details",
      to: "/app/admin/employees?role=guard",
      Icon: Shield,
    },
    {
      label: "Supervisors",
      total: k.activeSupervisors ?? 0,
      subtitle: `${k.deployedSupervisors ?? 0} deployed · ${k.availableSupervisors ?? 0} available`,
      cta: "View supervisors details",
      to: "/app/admin/employees?role=supervisor",
      Icon: UserCheck,
    },
    {
      label: "Clients",
      total: k.activeClients ?? 0,
      subtitle: `${k.activeSites ?? 0} sites · ${k.activeContracts ?? 0} contracts`,
      cta: "View clients details",
      to: "/app/admin/clients",
      Icon: Building2,
    },
  ];
  const kpiCards = [
    { label: "Active Employees", value: k.activeEmployees, to: "/app/admin/employees" },
    { label: "Deployed Workforce", value: k.deployedWorkforce, to: "/app/admin/deployments" },
    { label: "Available Workforce", value: k.availableWorkforce, to: "/app/admin/deployments/availability" },
    { label: "Active Clients", value: k.activeClients, to: "/app/admin/clients" },
    { label: "Active Contracts", value: k.activeContracts, to: "/app/admin/clients/contracts" },
    { label: "Active Sites", value: k.activeSites, to: "/app/admin/clients/sites" },
    { label: "Guards On Duty Today", value: k.guardsOnDuty, to: "/app/admin/attendance" },
    { label: "Uncovered Shifts", value: k.uncoveredShifts, to: "/app/admin/rosters/uncovered" },
    { label: "Pending Leave", value: k.pendingLeave, to: "/app/admin/hr" },
    { label: "Pending Replacements", value: k.pendingReplacements, to: "/app/admin/replacements" },
    { label: "Open Incidents", value: k.openIncidents, to: "/app/admin/incidents" },
    { label: "Invoiced Revenue", value: formatINR(k.totalInvoiced), to: "/app/admin/finance" },
    { label: "Payments Received", value: formatINR(k.paymentsReceived), to: "/app/admin/finance/payments" },
    { label: "Outstanding Receivables", value: formatINR(k.outstandingReceivables), to: "/app/admin/finance/outstanding" },
    { label: "Approved Payroll Costs", value: formatINR(k.payrollCosts), to: "/app/admin/payroll" },
    { label: "Expiring Compliance (90d)", value: k.expiringCompliance, to: "/app/admin/compliance/expiring" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Command Center Overview"
        description="Live database-driven operational, workforce and financial KPIs."
        breadcrumbs={[{ label: "Command Center" }, { label: "Overview" }]}
        actions={<UpdatingIndicator active={isFetching && !isLoading} />}
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {overviewCards.map(({ label, total, subtitle, cta, to, Icon }) => (
          <Link key={label} to={to} className="group block min-w-0 transition-transform hover:-translate-y-0.5">
            <Card className="flex h-full flex-col justify-between p-5 hover:border-royal/40">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slategray">{label}</p>
                  <p className="mt-1.5 font-display text-3xl font-bold text-navy">{total}</p>
                  <p className="mt-1 text-xs text-slategray">{subtitle}</p>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-navy">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-royal group-hover:underline">
                <span>{cta}</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {kpiCards.map((card) => (
          <Link key={card.label} to={card.to} className="block min-w-0 transition-transform hover:-translate-y-0.5">
            <Card className="h-full min-w-0 hover:border-royal/40">
              <p className="text-xs leading-snug text-slategray">{card.label}</p>
              <p className="mt-1 break-words font-display text-xl font-bold text-navy sm:text-2xl">{card.value}</p>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle className="mb-4">Branch Workforce & Deployments</CardTitle>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.branchPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="employees" name="Employees" fill="#86242A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="deployments" name="Deployments" fill="#C5A45D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardTitle className="mb-4">Incident Severity Distribution</CardTitle>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.incidentTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="severity" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Incidents" fill="#1E242B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function LiveOperationsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["command-live"],
    queryFn: () => api<{ activeShifts: any[]; openIncidents: any[] }>("/command/live"),
  });

  const shiftCols: ColumnDef<any>[] = [
    { accessorKey: "shift_date", header: "Date" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "employee_name", header: "Guard", cell: ({ row }) => row.original.employee_name || "UNCOVERED" },
    { accessorKey: "start_time", header: "Shift", cell: ({ row }) => `${row.original.start_time} - ${row.original.end_time}` },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.uncovered ? "warning" : row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Live Operations" description="Active shifts, uncovered posts and open field incidents." breadcrumbs={[{ label: "Command Center", to: "/app/admin/dashboard" }, { label: "Live Operations" }]} />
      <DataTable data={data?.activeShifts ?? []} columns={shiftCols} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function MyTasksPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["command-tasks"], queryFn: () => api<{ tasks: any[] }>("/command/tasks") });
  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/command/tasks", { method: "POST", json: body }),
    onSuccess: () => { toast.success("Task created"); setOpen(false); void qc.invalidateQueries({ queryKey: ["command-tasks"] }); },
  });
  const completeMutation = useMutation({
    mutationFn: (id: string) => api(`/command/tasks/${id}/complete`, { method: "POST", json: {} }),
    onSuccess: () => { toast.success("Task completed"); void qc.invalidateQueries({ queryKey: ["command-tasks"] }); },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "task_code", header: "Task ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.task_code}</span> },
    { accessorKey: "title", header: "Title" },
    { accessorKey: "priority", header: "Priority", cell: ({ row }) => <StatusBadge status={row.original.priority} /> },
    { accessorKey: "due_date", header: "Due Date", cell: ({ row }) => row.original.due_date || "—" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) => row.original.status !== "completed" ? <Button size="sm" onClick={() => completeMutation.mutate(row.original.id)}><CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Complete</Button> : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Tasks"
        description="Operational action items and follow-up tasks."
        breadcrumbs={[{ label: "Command Center", to: "/app/admin/dashboard" }, { label: "My Tasks" }]}
        actions={<Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> New Task</Button>}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({ title: fd.get("title"), priority: fd.get("priority"), dueDate: fd.get("dueDate") || undefined });
            }}
          >
            <Input name="title" placeholder="Task Title *" required />
            <select name="priority" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="low">Low</option>
            </select>
            <Input name="dueDate" type="date" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save Task</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.tasks ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ApprovalCenterPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["command-approvals"], queryFn: () => api<{ approvals: any[] }>("/command/approvals") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "module", header: "Module", cell: ({ row }) => <StatusBadge status="info" label={row.original.module} /> },
    { accessorKey: "code", header: "Reference / Requester" },
    { accessorKey: "value", header: "Amount", cell: ({ row }) => row.original.value ? formatINR(row.original.value) : "—" },
    { accessorKey: "created_at", header: "Submitted", cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Approval Center" description="Centralized queue of pending quotations, leave, attendance corrections and payroll runs." breadcrumbs={[{ label: "Command Center", to: "/app/admin/dashboard" }, { label: "Approval Center" }]} />
      <DataTable data={data?.approvals ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ActivityFeedPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["command-activity"], queryFn: () => api<{ events: any[] }>("/command/activity") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "created_at", header: "Time", cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
    { accessorKey: "actor_name", header: "Actor", cell: ({ row }) => row.original.actor_name || "System" },
    { accessorKey: "action", header: "Event", cell: ({ row }) => <span className="font-mono text-xs">{row.original.action}</span> },
    { accessorKey: "entity_type", header: "Module" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Activity Feed" description="Authorized business events across all RajCommando modules." breadcrumbs={[{ label: "Command Center", to: "/app/admin/dashboard" }, { label: "Activity Feed" }]} />
      <DataTable data={data?.events ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
