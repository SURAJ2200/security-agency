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
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function ShiftTemplatesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["roster-templates"],
    queryFn: () => api<{ templates: any[] }>("/rosters/templates"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/rosters/templates", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Shift template created");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["roster-templates"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "code", header: "Code", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.code}</span> },
    { accessorKey: "name", header: "Template Name" },
    { accessorKey: "start_time", header: "Start" },
    { accessorKey: "end_time", header: "End" },
    { accessorKey: "is_overnight", header: "Overnight", cell: ({ row }) => (row.original.is_overnight ? "Yes" : "No") },
    { accessorKey: "grace_minutes", header: "Grace (min)" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shift Templates"
        description="Configure day, night and overnight shift templates with grace and break policies."
        breadcrumbs={[{ label: "Shift & Roster", to: "/app/admin/rosters" }, { label: "Shift Templates" }]}
        actions={
          can("rosters", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> New Template</Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                code: fd.get("code"),
                name: fd.get("name"),
                startTime: fd.get("startTime"),
                endTime: fd.get("endTime"),
              });
            }}
          >
            <Input name="code" placeholder="Code (e.g. NIGHT-12) *" required />
            <Input name="name" placeholder="Name (e.g. Night Shift) *" required />
            <Input name="startTime" type="time" defaultValue="20:00" required />
            <Input name="endTime" type="time" defaultValue="08:00" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save Template</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.templates ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function DutyRosterPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["roster-shifts"], queryFn: () => api<{ shifts: any[] }>("/rosters/shifts") });
  const { data: assignData } = useQuery({ queryKey: ["deployment-assignments"], queryFn: () => api<{ assignments: any[] }>("/deployments/assignments") });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/rosters/shifts", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Shift scheduled");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["roster-shifts"] });
      void qc.invalidateQueries({ queryKey: ["roster-uncovered"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "shift_date", header: "Date" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "employee_name", header: "Assigned Guard", cell: ({ row }) => row.original.employee_name || <span className="font-semibold text-rose-600">UNCOVERED</span> },
    { accessorKey: "start_time", header: "Timing", cell: ({ row }) => `${row.original.start_time} - ${row.original.end_time}` },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.uncovered ? "warning" : row.original.status} label={row.original.uncovered ? "Uncovered" : row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Duty Roster"
        description="Schedule shifts with automatic conflict, leave and overnight overlap validation."
        breadcrumbs={[{ label: "Shift & Roster" }, { label: "Duty Roster" }]}
        actions={
          can("rosters", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Schedule Shift</Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const depId = String(fd.get("deploymentId"));
              const dep = (assignData?.assignments ?? []).find((a) => a.id === depId);
              if (!dep) return;
              createMutation.mutate({
                deploymentId: dep.id,
                siteId: dep.site_id,
                employeeId: dep.employee_id,
                shiftDate: fd.get("shiftDate"),
                startTime: fd.get("startTime"),
                endTime: fd.get("endTime"),
              });
            }}
          >
            <select name="deploymentId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm md:col-span-2" required>
              <option value="">Select Active Assignment *</option>
              {(assignData?.assignments ?? []).filter((a) => a.status === "active").map((a) => (
                <option key={a.id} value={a.id}>{a.full_name} @ {a.site_name}</option>
              ))}
            </select>
            <Input name="shiftDate" type="date" required />
            <div className="flex gap-2">
              <Input name="startTime" type="time" defaultValue="08:00" required />
              <Input name="endTime" type="time" defaultValue="20:00" required />
            </div>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Schedule</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.shifts ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} exportFilename="sentricore-roster.csv" />
    </div>
  );
}

export function ShiftAssignmentsPage() {
  return <DutyRosterPage />;
}

export function UncoveredShiftsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["roster-uncovered"],
    queryFn: () => api<{ uncoveredShifts: any[] }>("/rosters/uncovered"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "shift_date", header: "Date" },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "start_time", header: "Timing", cell: ({ row }) => `${row.original.start_time} - ${row.original.end_time}` },
    { accessorKey: "status", header: "Status", cell: () => <StatusBadge status="warning" label="Uncovered" /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Uncovered Shifts" description="Shifts requiring immediate guard assignment or replacement." breadcrumbs={[{ label: "Shift & Roster", to: "/app/admin/rosters" }, { label: "Uncovered Shifts" }]} />
      <DataTable data={data?.uncoveredShifts ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ShiftChangesPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["roster-changes"],
    queryFn: () => api<{ changes: any[] }>("/rosters/changes"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "shift_date", header: "Shift Date" },
    { accessorKey: "change_type", header: "Type" },
    { accessorKey: "reason", header: "Reason" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Shift Changes" description="Shift swap, reassignment and cancellation history." breadcrumbs={[{ label: "Shift & Roster", to: "/app/admin/rosters" }, { label: "Shift Changes" }]} />
      <DataTable data={data?.changes ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
