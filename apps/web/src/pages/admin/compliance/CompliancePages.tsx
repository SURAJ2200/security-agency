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

export function AgencyLicensesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["cmp-records"], queryFn: () => api<{ records: any[]; notice: string }>("/compliance/admin/records") });
  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/compliance/admin/records", { method: "POST", json: body }),
    onSuccess: () => { toast.success("Compliance record saved"); setOpen(false); void qc.invalidateQueries({ queryKey: ["cmp-records"] }); },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "title", header: "License / Record" },
    { accessorKey: "category", header: "Category" },
    { accessorKey: "state_code", header: "Jurisdiction", cell: ({ row }) => row.original.state_code || "National" },
    { accessorKey: "expires_at", header: "Expiry Date", cell: ({ row }) => row.original.expires_at || "—" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agency Licenses"
        description="Track agency registrations, statutory licenses and renewal dates."
        breadcrumbs={[{ label: "Compliance" }, { label: "Agency Licenses" }]}
        actions={can("compliance", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Add Record</Button> : null}
      />
      {data?.notice && <Card className="border-amber-300 bg-amber-50 text-xs text-amber-900">{data.notice}</Card>}
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({ title: fd.get("title"), category: fd.get("category"), stateCode: fd.get("stateCode") || undefined, expiresAt: fd.get("expiresAt") || undefined });
            }}
          >
            <Input name="title" placeholder="License Title *" required />
            <Input name="category" placeholder="Category (e.g. PSARA) *" defaultValue="PSARA" required />
            <Input name="stateCode" placeholder="State Code (e.g. DL, MH)" />
            <Input name="expiresAt" type="date" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.records ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function PsaraRecordsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["cmp-psara"], queryFn: () => api<{ records: any[] }>("/compliance/admin/records?category=PSARA") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "title", header: "PSARA License" },
    { accessorKey: "state_code", header: "State" },
    { accessorKey: "expires_at", header: "Expiry Date" },
    { accessorKey: "notes", header: "Notes", cell: ({ row }) => row.original.notes || "—" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="PSARA Records" description="State-specific Private Security Agencies (Regulation) Act licensing." breadcrumbs={[{ label: "Compliance", to: "/app/admin/compliance" }, { label: "PSARA Records" }]} />
      <DataTable data={data?.records ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function EmployeeCompliancePage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["cmp-employees"], queryFn: () => api<{ employees: any[] }>("/compliance/admin/employees") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "designation", header: "Designation" },
    { accessorKey: "verification_status", header: "Verification", cell: ({ row }) => <StatusBadge status={row.original.verification_status} /> },
    { accessorKey: "training_status", header: "Training", cell: ({ row }) => <StatusBadge status={row.original.training_status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Employee Compliance" description="Verification and mandatory training readiness across active workforce." breadcrumbs={[{ label: "Compliance", to: "/app/admin/compliance" }, { label: "Employee Compliance" }]} />
      <DataTable data={data?.employees ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function InsurancePage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["cmp-insurance"], queryFn: () => api<{ policies: any[] }>("/compliance/admin/insurance") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "policy_number", header: "Policy No.", cell: ({ row }) => <span className="font-mono text-xs">{row.original.policy_number}</span> },
    { accessorKey: "provider", header: "Provider" },
    { accessorKey: "policy_type", header: "Type" },
    { accessorKey: "expiry_date", header: "Expiry Date" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Insurance Policies" description="Corporate liability and workforce insurance coverage." breadcrumbs={[{ label: "Compliance", to: "/app/admin/compliance" }, { label: "Insurance" }]} />
      <DataTable data={data?.policies ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ExpiringDocumentsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["cmp-expiring"], queryFn: () => api<{ expiring: any[] }>("/compliance/admin/expiring") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "title", header: "Document / Policy" },
    { accessorKey: "category", header: "Category / Owner" },
    { accessorKey: "expires_at", header: "Expiry Date" },
    { id: "status", header: "Status", cell: () => <StatusBadge status="warning" label="Expiring <= 90d" /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Expiring Documents" description="Licenses, insurance policies and employee documents expiring within 90 days." breadcrumbs={[{ label: "Compliance", to: "/app/admin/compliance" }, { label: "Expiring Documents" }]} />
      <DataTable data={data?.expiring ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
