import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function AllDeploymentsPage() {
  const { can } = useAuth();
  const { data, isLoading, error } = useQuery({
    queryKey: ["deployment-plans"],
    queryFn: () => api<{ plans: any[] }>("/deployments/plans"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "plan_code", header: "Deployment ID", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.plan_code}</span> },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "contract_code", header: "Contract", cell: ({ row }) => <span className="font-mono text-xs">{row.original.contract_code}</span> },
    { accessorKey: "required_guards", header: "Required" },
    { accessorKey: "assigned_count", header: "Assigned" },
    { accessorKey: "vacancies", header: "Vacancies", cell: ({ row }) => <span className={row.original.vacancies > 0 ? "font-bold text-amber-700" : "text-emerald-700"}>{row.original.vacancies}</span> },
    { accessorKey: "status", header: "Coverage Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Deployments"
        description="Site-level deployment plans, staffing coverage and vacancy tracking."
        breadcrumbs={[{ label: "Deployment Management" }, { label: "All Deployments" }]}
        actions={
          can("deployments", "create") ? (
            <Link to="/app/admin/deployments/new">
              <Button className="gap-1.5"><Plus className="h-4 w-4" /> Create Deployment</Button>
            </Link>
          ) : null
        }
      />
      <DataTable data={data?.plans ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} exportFilename="sentricore-deployments.csv" />
    </div>
  );
}

export function CreateDeploymentPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: ctrData } = useQuery({ queryKey: ["admin-contracts"], queryFn: () => api<{ contracts: any[] }>("/clients/admin/contracts") });
  const { data: siteData } = useQuery({ queryKey: ["admin-client-sites"], queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites") });


  const [contractId, setContractId] = useState(
    () => new URLSearchParams(window.location.search).get("contractId") || ""
  );

  const [siteId, setSiteId] = useState("");

  const contracts = (ctrData?.contracts ?? []).filter(
    (c) => c.status === "active" && c.approval_status === "approved"
  );

  const selectedContract = contracts.find(
    (c) => c.id === contractId
  );

  const sites = (siteData?.sites ?? []).filter(
    (s) => selectedContract &&
      s.client_id === selectedContract.client_id &&
      s.status === "active"
  );

  const selectedSiteId = sites.some((s) => s.id === siteId)
    ? siteId
    : sites.length === 1 ? sites[0].id : "";

  const requiredGuards = Number(selectedContract?.guards_count ?? 0);
  const requiredSupervisors = Number(selectedContract?.supervisors_count ?? 0);
  const startDate = String(selectedContract?.start_date ?? "").slice(0, 10);

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/deployments/plans", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Deployment plan created");
      void qc.invalidateQueries({ queryKey: ["deployment-plans"] });
      navigate("/app/admin/deployments");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Create Deployment" description="Initialize a site deployment plan from an approved active contract." breadcrumbs={[{ label: "Deployment Management", to: "/app/admin/deployments" }, { label: "Create Deployment" }]} />
      <Card>
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            createMutation.mutate({
              contractId: fd.get("contractId"),
              siteId: fd.get("siteId"),
              requiredGuards: Number(fd.get("requiredGuards")),
              requiredSupervisors: Number(fd.get("requiredSupervisors") || 0),
              startDate: fd.get("startDate"),
            });
          }}
        >
          <label className="space-y-2 text-sm font-medium">
            <span>Approved Active Contract *</span>
            <select
              name="contractId"
              className="h-10 w-full rounded-lg border border-navy/15 px-3"
              value={contractId}
              onChange={(e) => {
                setContractId(e.target.value);
                setSiteId("");
              }}
              required
            >
              <option value="">Select Approved Contract</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.contract_code} — {c.client_name || c.company_name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm font-medium">
            <span>Client Site *</span>
            <select
              name="siteId"
              className="h-10 w-full rounded-lg border border-navy/15 px-3"
              value={selectedSiteId}
              onChange={(e) => setSiteId(e.target.value)}
              disabled={!selectedContract}
              required
            >
              <option value="">Select Client Site</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm font-medium">
            <span>Required Guards *</span>
            <Input
              name="requiredGuards"
              type="number"
              min={0}
              value={requiredGuards}
              readOnly
              required
            />
          </label>

          <label className="space-y-2 text-sm font-medium">
            <span>Required Supervisors</span>
            <Input
              name="requiredSupervisors"
              type="number"
              min={0}
              value={requiredSupervisors}
              readOnly
            />
          </label>

          <label className="space-y-2 text-sm font-medium">
            <span>Deployment Start Date *</span>
            <Input
              name="startDate"
              type="date"
              value={startDate}
              readOnly
              required
            />
          </label>

          {selectedContract && (
            <div className="col-span-full rounded-lg border p-4 text-sm">
              <p className="font-semibold">Approved Contract Requirements</p>
              <p className="mt-1">
                {requiredGuards} Guards / {requiredSupervisors} Supervisors
              </p>
              <p className="mt-1">
                Manpower and start date are inherited from the active contract.
              </p>
            </div>
          )}

          <div className="col-span-full flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => navigate("/app/admin/deployments")}>Cancel</Button>
            <Button type="submit" disabled={
      createMutation.isPending ||
      !selectedContract ||
      !selectedSiteId ||
      !startDate ||
      requiredGuards + requiredSupervisors <= 0
    }>Create Plan</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export function SiteAssignmentsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["deployment-assignments"], queryFn: () => api<{ assignments: any[] }>("/deployments/assignments") });
  const { data: ctrData } = useQuery({ enabled: open, queryKey: ["admin-contracts"], queryFn: () => api<{ contracts: any[] }>("/clients/admin/contracts") });
  const { data: siteData } = useQuery({ enabled: open, queryKey: ["admin-client-sites"], queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites") });
  const { data: empData } = useQuery({ enabled: open, queryKey: ["admin-employees", "active"], queryFn: () => api<{ employees: any[] }>("/employees/admin?status=active") });

  const assignMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/deployments/assignments", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Employee assigned to site");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["deployment-assignments"] });
      void qc.invalidateQueries({ queryKey: ["deployment-plans"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const releaseMutation = useMutation({
    mutationFn: (id: string) => api(`/deployments/assignments/${id}/release`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Assignment released");
      void qc.invalidateQueries({ queryKey: ["deployment-assignments"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "shift_start", header: "Shift", cell: ({ row }) => `${row.original.shift_start} - ${row.original.shift_end}` },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status === "active" && can("deployments", "edit") ? (
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const ok = await confirmAction({
                title: "Release Site Assignment",
                description: `Release ${row.original.full_name} from ${row.original.site_name} (${row.original.client_name})?`,
                confirmText: "Release Assignment",
                variant: "warning",
              });
              if (ok) releaseMutation.mutate(row.original.id);
            }}
          >
            Release
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site Assignments"
        description="Assign verified, eligible employees to active client sites."
        breadcrumbs={[{ label: "Deployment Management", to: "/app/admin/deployments" }, { label: "Site Assignments" }]}
        actions={
          can("deployments", "assign") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Assign Employee</Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <CardTitle className="mb-3">Assign Workforce</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              assignMutation.mutate({
                contractId: fd.get("contractId"),
                siteId: fd.get("siteId"),
                employeeId: fd.get("employeeId"),
                shiftStart: fd.get("shiftStart"),
                shiftEnd: fd.get("shiftEnd"),
              });
            }}
          >
            <select name="contractId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Contract *</option>
              {(ctrData?.contracts ?? []).map((c) => <option key={c.id} value={c.id}>{c.contract_code} — {c.client_name}</option>)}
            </select>
            <select name="siteId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Site *</option>
              {(siteData?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select name="employeeId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Employee *</option>
              {(empData?.employees ?? []).map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
            </select>
            <Input name="shiftStart" type="time" defaultValue="08:00" required />
            <Input name="shiftEnd" type="time" defaultValue="20:00" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={assignMutation.isPending}>Assign</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.assignments ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function WorkforceAvailabilityPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["workforce-availability"],
    queryFn: () => api<{ workforce: any[] }>("/deployments/availability"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "designation", header: "Designation" },
    { accessorKey: "branch_name", header: "Branch", cell: ({ row }) => row.original.branch_name || "—" },
    { accessorKey: "verification_status", header: "Verification", cell: ({ row }) => <StatusBadge status={row.original.verification_status} /> },
    { accessorKey: "active_assignments", header: "Active Sites" },
    { accessorKey: "on_leave_today", header: "Leave Today", cell: ({ row }) => (row.original.on_leave_today > 0 ? "On Leave" : "Available") },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Workforce Availability" description="Eligible personnel availability, verification and current assignment load." breadcrumbs={[{ label: "Deployment Management", to: "/app/admin/deployments" }, { label: "Availability" }]} />
      <DataTable data={data?.workforce ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function DeploymentChangesPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["deployment-changes"],
    queryFn: () => api<{ changes: any[] }>("/deployments/changes"),
  });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "change_type", header: "Change Type" },
    { accessorKey: "description", header: "Description" },
    { accessorKey: "requested_guards", header: "Requested Guards" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Deployment Changes" description="Track manpower and site assignment change requests." breadcrumbs={[{ label: "Deployment Management", to: "/app/admin/deployments" }, { label: "Changes" }]} />
      <DataTable data={data?.changes ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
