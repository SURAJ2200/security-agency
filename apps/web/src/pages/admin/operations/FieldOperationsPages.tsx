import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Plus } from "lucide-react";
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

export function SupervisorsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["ops-supervisors"], queryFn: () => api<{ supervisors: any[] }>("/operations/admin/supervisors") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Supervisor" },
    { accessorKey: "branch_name", header: "Branch", cell: ({ row }) => row.original.branch_name || "—" },
    { accessorKey: "assigned_sites", header: "Assigned Sites" },
    { accessorKey: "total_inspections", header: "Inspections" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Field Supervisors" description="Supervisor profiles, site coverage and inspection workload." breadcrumbs={[{ label: "Field Operations" }, { label: "Supervisors" }]} />
      <DataTable data={data?.supervisors ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function PatrolCheckpointsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["ops-checkpoints"], queryFn: () => api<{ checkpoints: any[] }>("/operations/admin/checkpoints") });
  const { data: siteData } = useQuery({ enabled: open, queryKey: ["admin-client-sites"], queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites") });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/operations/admin/checkpoints", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Checkpoint created");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["ops-checkpoints"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "name", header: "Checkpoint Name" },
    { accessorKey: "qr_token", header: "QR Token", cell: ({ row }) => <span className="font-mono text-xs">{row.original.qr_token}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Patrol Checkpoints"
        description="Manage site patrol QR checkpoints and verification codes."
        breadcrumbs={[{ label: "Field Operations", to: "/app/admin/operations" }, { label: "Checkpoints" }]}
        actions={can("operations", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Add Checkpoint</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({ siteId: fd.get("siteId"), name: fd.get("name") });
            }}
          >
            <select name="siteId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Site *</option>
              {(siteData?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <Input name="name" placeholder="Checkpoint Name (e.g. Gate 2 North) *" required />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.checkpoints ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function PatrolLogsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["ops-patrol-logs"], queryFn: () => api<{ logs: any[] }>("/operations/admin/patrols") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "scanned_at", header: "Timestamp", cell: ({ row }) => new Date(row.original.scanned_at).toLocaleString() },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "checkpoint_name", header: "Checkpoint" },
    { accessorKey: "guard_name", header: "Guard" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Patrol Logs" description="Checkpoint scan history and patrol verification." breadcrumbs={[{ label: "Field Operations", to: "/app/admin/operations" }, { label: "Patrol Logs" }]} />
      <DataTable data={data?.logs ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function SiteInspectionsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["ops-inspections"], queryFn: () => api<{ inspections: any[] }>("/operations/admin/inspections") });
  const { data: siteData } = useQuery({ enabled: open, queryKey: ["admin-client-sites"], queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites") });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/operations/admin/inspections", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Inspection recorded");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["ops-inspections"] });
      void qc.invalidateQueries({ queryKey: ["ops-corrective-actions"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "inspected_at", header: "Date", cell: ({ row }) => new Date(row.original.inspected_at).toLocaleString() },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "uniform_ok", header: "Uniform", cell: ({ row }) => <StatusBadge status={row.original.uniform_ok ? "active" : "warning"} label={row.original.uniform_ok ? "OK" : "Issue"} /> },
    { accessorKey: "equipment_ok", header: "Equipment", cell: ({ row }) => <StatusBadge status={row.original.equipment_ok ? "active" : "warning"} label={row.original.equipment_ok ? "OK" : "Issue"} /> },
    { accessorKey: "notes", header: "Observations", cell: ({ row }) => row.original.notes || "—" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site Inspections"
        description="Supervisor inspection checklists with automatic corrective action generation."
        breadcrumbs={[{ label: "Field Operations", to: "/app/admin/operations" }, { label: "Site Inspections" }]}
        actions={can("operations", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Record Inspection</Button> : null}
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
                uniformOk: fd.get("uniformOk") === "on",
                equipmentOk: fd.get("equipmentOk") === "on",
                notes: fd.get("notes"),
              });
            }}
          >
            <select name="siteId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Site *</option>
              {(siteData?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <Input name="notes" placeholder="Inspection Notes" className="md:col-span-2" />
            <div className="col-span-full flex gap-6 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="uniformOk" defaultChecked /> Uniform Compliant</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="equipmentOk" defaultChecked /> Equipment Compliant</label>
            </div>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Submit Inspection</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.inspections ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function CorrectiveActionsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["ops-corrective-actions"], queryFn: () => api<{ actions: any[] }>("/operations/admin/corrective-actions") });

  const closeMutation = useMutation({
    mutationFn: (id: string) => api(`/operations/admin/corrective-actions/${id}/close`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Corrective action verified & closed");
      void qc.invalidateQueries({ queryKey: ["ops-corrective-actions"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "action_code", header: "ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.action_code}</span> },
    { accessorKey: "source_type", header: "Source" },
    { accessorKey: "site_name", header: "Site", cell: ({ row }) => row.original.site_name || "—" },
    { accessorKey: "issue", header: "Issue" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status !== "verified_closed" && can("operations", "approve") ? (
          <Button
            size="sm"
            onClick={async () => {
              const ok = await confirmAction({
                title: "Verify & Close Corrective Action",
                description: `Verify and close corrective action ${row.original.action_code}?`,
                confirmText: "Verify & Close",
                variant: "default",
              });
              if (ok) closeMutation.mutate(row.original.id);
            }}
          >
            <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Verify & Close
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Corrective Actions" description="Track remediation of inspection and incident findings." breadcrumbs={[{ label: "Field Operations", to: "/app/admin/operations" }, { label: "Corrective Actions" }]} />
      <DataTable data={data?.actions ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
