import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function AllIncidentsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["admin-incidents"], queryFn: () => api<{ incidents: any[] }>("/operations/admin/incidents") });
  const { data: siteData } = useQuery({ enabled: open, queryKey: ["admin-client-sites"], queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites") });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/incidents", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Incident reported");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["admin-incidents"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api(`/operations/admin/incidents/${id}/status`, { method: "POST", json: { status } }),
    onSuccess: () => {
      toast.success("Incident status updated");
      void qc.invalidateQueries({ queryKey: ["admin-incidents"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "incident_code", header: "Incident ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.incident_code}</span> },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "category", header: "Category" },
    { accessorKey: "severity", header: "Severity", cell: ({ row }) => <StatusBadge status={row.original.severity === "critical" ? "critical" : row.original.severity === "high" ? "warning" : "info"} label={row.original.severity} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Workflow",
      cell: ({ row }) =>
        row.original.status !== "closed" && can("incidents", "edit") ? (
          <div className="flex gap-1">
            {row.original.status !== "resolved" && (
              <Button size="sm" onClick={() => statusMutation.mutate({ id: row.original.id, status: "resolved" })}>Resolve</Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Close Security Incident",
                  description: `Close security incident (${row.original.category})? Closed incidents are locked from routine edits.`,
                  confirmText: "Close Incident",
                  variant: "warning",
                });
                if (ok) statusMutation.mutate({ id: row.original.id, status: "closed" });
              }}
            >
              Close
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Incidents"
        description="Track security incidents, investigations and verified closures."
        breadcrumbs={[{ label: "Incidents & Support" }, { label: "All Incidents" }]}
        actions={can("incidents", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Report Incident</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                siteId: fd.get("siteId"),
                category: fd.get("category"),
                severity: fd.get("severity"),
                description: fd.get("description"),
                isEmergency: fd.get("isEmergency") === "on",
              });
            }}
          >
            <select name="siteId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Site *</option>
              {(siteData?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <Input name="category" placeholder="Category (e.g. Unauthorized Access) *" required />
            <select name="severity" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <Input name="description" placeholder="Detailed Description (min 10 chars) *" minLength={10} className="md:col-span-2" required />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isEmergency" /> Mark as Emergency</label>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Submit</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.incidents ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function EmergencyAlertsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-emergencies"], queryFn: () => api<{ emergencies: any[]; notice: string }>("/operations/admin/emergencies") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "incident_code", header: "Alert ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.incident_code}</span> },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "category", header: "Type" },
    { accessorKey: "description", header: "Details" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Emergency Alerts" description="High-priority emergency events and truthful notification delivery statuses." breadcrumbs={[{ label: "Incidents & Support", to: "/app/admin/incidents" }, { label: "Emergency Alerts" }]} />
      {data?.notice && <Card className="border-amber-300 bg-amber-50 text-xs text-amber-900">{data.notice}</Card>}
      <DataTable data={data?.emergencies ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ClientComplaintsPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-complaints"], queryFn: () => api<{ complaints: any[] }>("/operations/admin/complaints") });
  const resolveMutation = useMutation({
    mutationFn: (id: string) => api(`/operations/admin/complaints/${id}/resolve`, { method: "POST" }),
    onSuccess: () => { toast.success("Complaint resolved"); void qc.invalidateQueries({ queryKey: ["admin-complaints"] }); },
  });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "subject", header: "Subject" },
    { accessorKey: "severity", header: "Severity", cell: ({ row }) => <StatusBadge status={row.original.severity} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) => row.original.status !== "resolved" ? <Button size="sm" onClick={() => resolveMutation.mutate(row.original.id)}>Resolve</Button> : null,
    },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Client Complaints" description="Investigate and resolve client service complaints." breadcrumbs={[{ label: "Incidents & Support", to: "/app/admin/incidents" }, { label: "Client Complaints" }]} />
      <DataTable data={data?.complaints ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function SupportTicketsPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-tickets"], queryFn: () => api<{ tickets: any[] }>("/operations/admin/tickets") });
  const closeMutation = useMutation({
    mutationFn: (id: string) => api(`/operations/admin/tickets/${id}/reply`, { method: "POST", json: { message: "Resolved and closed by Admin", closeTicket: true } }),
    onSuccess: () => { toast.success("Ticket closed"); void qc.invalidateQueries({ queryKey: ["admin-tickets"] }); },
  });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "subject", header: "Subject" },
    { accessorKey: "requester_name", header: "Requester", cell: ({ row }) => row.original.requester_name || "—" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status !== "closed" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const ok = await confirmAction({
                title: "Close Support Ticket",
                description: `Close ticket "${row.original.subject}" as resolved?`,
                confirmText: "Close Ticket",
                variant: "warning",
              });
              if (ok) closeMutation.mutate(row.original.id);
            }}
          >
            Close Ticket
          </Button>
        ) : null,
    },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Support Tickets" description="Threaded client and internal support tickets." breadcrumbs={[{ label: "Incidents & Support", to: "/app/admin/incidents" }, { label: "Support Tickets" }]} />
      <DataTable data={data?.tickets ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function EscalationRulesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-escalation-rules"], queryFn: () => api<{ rules: any[] }>("/operations/admin/escalation-rules") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "event_type", header: "Event Type" },
    { accessorKey: "severity", header: "Severity" },
    { accessorKey: "responsible_role", header: "Responsible Role" },
    { accessorKey: "response_deadline_minutes", header: "SLA (min)" },
    { accessorKey: "escalation_target_role", header: "Escalate To" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Escalation Rules" description="Configured SLA response deadlines and escalation targets." breadcrumbs={[{ label: "Incidents & Support", to: "/app/admin/incidents" }, { label: "Escalation Rules" }]} />
      <DataTable data={data?.rules ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
