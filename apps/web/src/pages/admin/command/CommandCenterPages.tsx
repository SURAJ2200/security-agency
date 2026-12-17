import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, CheckCircle2, ChevronRight, Plus, Shield, UserCheck, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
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

type OverviewSection = "guards" | "supervisors" | "clients";

export function CommandOverviewPage() {
  const [selectedSection, setSelectedSection] = useState<OverviewSection | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["command-overview"],
    queryFn: () => api<{ kpis: Record<string, number>; charts: { branchPerformance: any[]; incidentTrends: any[] } }>("/command/overview"),
  });

  const detailsQuery = useQuery({
    queryKey: ["command-overview-details", selectedSection],
    queryFn: () => api<{ type: OverviewSection; rows: any[] }>(`/command/overview/details?type=${selectedSection}`),
    enabled: Boolean(selectedSection),
  });

  if (isLoading) return <DashboardSkeleton metrics={3} charts={0} rows={4} />;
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
  const kpiCards: Array<{
    key: OverviewSection;
    label: string;
    value: number;
    subtitle: string;
    icon: typeof Shield;
    fullPageTo: string;
  }> = [
    {
      key: "guards",
      label: "Guards",
      value: Number(k.activeGuards ?? 0),
      subtitle: `${Number(k.deployedGuards ?? 0)} deployed · ${Number(k.availableGuards ?? 0)} available`,
      icon: Shield,
      fullPageTo: "/app/admin/employees",
    },
    {
      key: "supervisors",
      label: "Supervisors",
      value: Number(k.activeSupervisors ?? 0),
      subtitle: `${Number(k.deployedSupervisors ?? 0)} deployed · ${Number(k.availableSupervisors ?? 0)} available`,
      icon: UserCheck,
      fullPageTo: "/app/admin/employees",
    },
    {
      key: "clients",
      label: "Clients",
      value: Number(k.activeClients ?? 0),
      subtitle: `${Number(k.activeSites ?? 0)} sites · ${Number(k.activeContracts ?? 0)} contracts`,
      icon: Building2,
      fullPageTo: "/app/admin/clients",
    },
  ];

  const guardCols: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.employee_code}</span> },
    {
      accessorKey: "full_name",
      header: "Guard Name",
      cell: ({ row }) => (
        <Link to={`/app/admin/employees/${row.original.id}`} className="font-medium text-royal hover:underline">
          {row.original.full_name}
        </Link>
      ),
    },
    { accessorKey: "designation", header: "Designation" },
    { accessorKey: "assigned_client", header: "Client", cell: ({ row }) => row.original.assigned_client || "Unassigned" },
    { accessorKey: "assigned_site", header: "Site", cell: ({ row }) => row.original.assigned_site || "—" },
    { accessorKey: "supervisor_name", header: "Supervisor", cell: ({ row }) => row.original.supervisor_name || "Admin Managed" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  const supervisorCols: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.employee_code}</span> },
    {
      accessorKey: "full_name",
      header: "Supervisor Name",
      cell: ({ row }) => (
        <Link to={`/app/admin/employees/${row.original.id}`} className="font-medium text-royal hover:underline">
          {row.original.full_name}
        </Link>
      ),
    },
    { accessorKey: "designation", header: "Designation" },
    { accessorKey: "assigned_sites", header: "Assigned Sites", cell: ({ row }) => row.original.assigned_sites || "Unassigned" },
    { accessorKey: "guards_count", header: "Guards Managed", cell: ({ row }) => Number(row.original.guards_count || 0) },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  const clientCols: ColumnDef<any>[] = [
    { accessorKey: "client_code", header: "Code", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.client_code || "—"}</span> },
    {
      accessorKey: "name",
      header: "Client Name",
      cell: ({ row }) => (
        <Link to={`/app/admin/clients/${row.original.id}`} className="font-medium text-royal hover:underline">
          {row.original.name}
        </Link>
      ),
    },
    { accessorKey: "sites_count", header: "Sites", cell: ({ row }) => Number(row.original.sites_count || 0) },
    { accessorKey: "active_contracts", header: "Contracts", cell: ({ row }) => Number(row.original.active_contracts || 0) },
    { accessorKey: "assigned_guards", header: "Assigned Guards", cell: ({ row }) => Number(row.original.assigned_guards || 0) },
    { accessorKey: "assigned_supervisors", header: "Supervisors", cell: ({ row }) => Number(row.original.assigned_supervisors || 0) },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  const activeCardMeta = kpiCards.find((c) => c.key === selectedSection);
  const detailCols =
    selectedSection === "guards" ? guardCols : selectedSection === "supervisors" ? supervisorCols : clientCols;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Command Center Overview"
        description="Click Guards, Supervisors, or Clients to view their live details."
        breadcrumbs={[{ label: "Command Center" }, { label: "Overview" }]}
        actions={<UpdatingIndicator active={isFetching && !isLoading} />}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const active = selectedSection === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setSelectedSection((prev) => (prev === card.key ? null : card.key))}
              className="block w-full text-left transition-transform hover:-translate-y-0.5 focus:outline-none"
            >
              <Card
                className={`h-full transition-colors ${
                  active ? "border-royal bg-royal/[0.03] ring-1 ring-royal/30" : "hover:border-royal/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-slategray">{card.label}</p>
                    <p className="mt-1 font-display text-3xl font-bold text-navy">{card.value}</p>
                    <p className="mt-1 text-xs text-slategray">{card.subtitle}</p>
                  </div>
                  <div className={`rounded-lg p-2.5 ${active ? "bg-royal text-white" : "bg-cloud text-navy"}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-1 text-xs font-medium text-royal">
                  <span>{active ? "Showing details below" : `View ${card.label.toLowerCase()} details`}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </div>
              </Card>
            </button>
          );
        })}
      </div>

      {selectedSection && activeCardMeta && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{activeCardMeta.label} Details</CardTitle>
              <p className="text-xs text-slategray">{activeCardMeta.subtitle}</p>
            </div>
            <div className="flex items-center gap-2">
              <Link to={activeCardMeta.fullPageTo}>
                <Button size="sm" variant="outline">
                  Open {activeCardMeta.label} Directory
                </Button>
              </Link>
              <Button size="icon" variant="ghost" aria-label="Close details" onClick={() => setSelectedSection(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <DataTable
            data={detailsQuery.data?.rows ?? []}
            columns={detailCols}
            loading={detailsQuery.isLoading}
            error={detailsQuery.error ? getFriendlyErrorMessage(detailsQuery.error) : null}
          />
        </Card>
      )}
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
