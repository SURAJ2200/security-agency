import { exportDirectory } from "@/lib/directory-export";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Eye, Plus, Printer, Shield } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function AllEmployeesPage() {
  const { can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawRole = searchParams.get("role");
  const roleFilter = rawRole === "guard" || rawRole === "supervisor" ? rawRole : "all";
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  const setRoleFilter = (next: "all" | "guard" | "supervisor") => {
    setPage(1);
    const params = new URLSearchParams(searchParams);
    if (next === "all") params.delete("role");
    else params.set("role", next);
    setSearchParams(params, { replace: true });
  };

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-employees", statusFilter, roleFilter, page, search],
    placeholderData: (prev) => prev,
    queryFn: () =>
      api<{ employees: any[]; hasMore: boolean }>(
        `/employees/admin?status=${statusFilter}&role=${roleFilter}&page=${page}&search=${encodeURIComponent(search)}`,
      ),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.employee_code}</span> },
    {
      accessorKey: "full_name",
      header: "Employee",
      cell: ({ row }) => (
        <Link to={`/app/admin/employees/${row.original.id}`} className="font-medium text-royal hover:underline">
          {row.original.full_name}
        </Link>
      ),
    },
    { accessorKey: "designation", header: "Designation" },
    { accessorKey: "branch_name", header: "Branch", cell: ({ row }) => row.original.branch_name || "—" },
    { accessorKey: "assigned_site", header: "Assigned Site", cell: ({ row }) => row.original.assigned_site || "Unassigned" },
    { accessorKey: "verification_status", header: "Verification", cell: ({ row }) => <StatusBadge status={row.original.verification_status} /> },
    { accessorKey: "training_status", header: "Training", cell: ({ row }) => <StatusBadge status={row.original.training_status} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "View",
      cell: ({ row }) => (
        <Link to={`/app/admin/employees/${row.original.id}`}>
          <Button size="icon" variant="ghost" aria-label="View employee"><Eye className="h-4 w-4" /></Button>
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={roleFilter === "guard" ? "Guards Directory" : roleFilter === "supervisor" ? "Supervisors Directory" : "All Employees"}
        description="Workforce directory with verification, training, branch and site assignment status."
        breadcrumbs={[
          { label: "Employee Management" },
          { label: roleFilter === "guard" ? "Guards" : roleFilter === "supervisor" ? "Supervisors" : "All Employees" },
        ]}
        actions={
          can("employees", "create") ? (
            <Link to="/app/admin/employees/new">
              <Button className="gap-1.5"><Plus className="h-4 w-4" /> Add Employee</Button>
            </Link>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "all", label: "All Employees" },
            { id: "guard", label: "Guards" },
            { id: "supervisor", label: "Supervisors" },
          ] as const
        ).map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant={roleFilter === item.id ? "default" : "outline"}
            onClick={() => setRoleFilter(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button variant="outline"
          disabled={page === 1 || isLoading}
          onClick={() => setPage(p => Math.max(1, p - 1))}>
          Previous
        </Button>
        <span className="text-sm">Page {page}</span>
        <Button variant="outline"
          disabled={!data?.hasMore || isLoading}
          onClick={() => setPage(p => p + 1)}>
          Next
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <form className="flex gap-2" onSubmit={e => {
          e.preventDefault();
          setPage(1);
          setSearch(searchInput.trim());
        }}>
          <Input
            placeholder="Search all records..."
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
          />
          <Button type="submit">Search</Button>
        </form>
        <Button variant="outline" onClick={() => {
          setSearchInput("");
          setSearch("");
          setPage(1);
        }}>Clear</Button>
        <Button variant="outline" disabled={exporting}
          onClick={async () => {
            if (exporting) return;
            setExporting(true);
            try {
              await exportDirectory(
                `/employees/admin?status=${statusFilter}&role=${roleFilter}&search=${encodeURIComponent(search)}`, "employees", ["employee_code", "full_name", "designation", "branch_name", "assigned_site", "status", "verification_status", "training_status"], "rajcommando-employees.csv"
              );
              toast.success("Employees CSV downloaded");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Export failed");
            } finally {
              setExporting(false);
            }
          }}>
          {exporting ? "Exporting..." : "Download CSV (All)"}
        </Button>
        <Button variant="outline" disabled={exporting}
          onClick={async () => {
            if (exporting) return;
            setExporting(true);
            try {
              await exportDirectory(
                `/employees/admin?status=${statusFilter}&role=${roleFilter}&search=${encodeURIComponent(search)}`,
                "employees",
                ["employee_code", "full_name", "designation", "branch_name", "assigned_site", "status", "verification_status", "training_status"],
                "rajcommando-employees.pdf",
                {
                  format: "pdf",
                  title: "Employees Directory Report",
                  filtersSummary: [
                    `Status: ${statusFilter}`,
                    search ? `Search: "${search}"` : null,
                  ].filter(Boolean).join(" | "),
                },
              );
              toast.success("Employees PDF downloaded");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "PDF export failed");
            } finally {
              setExporting(false);
            }
          }}>
          {exporting ? "Exporting..." : "Download PDF (All)"}
        </Button>
      </div>
      <p className="text-xs text-slategray">
        Global search covers all authorized records. Table sorting applies to the loaded page.
      </p>
      <DataTable
        data={data?.employees ?? []}
        columns={columns}
        loading={isLoading}
        fetching={isFetching}
        error={error ? (error as Error).message : null}
        onRetry={() => void refetch()}
        exportFilename={`sentricore-employees-page-${page}.csv`}
        toolbarExtra={
          <select
            aria-label="Filter employees by status"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="inactive">Exited / Inactive</option>
          </select>
        }
      />
    </div>
  );
}

export function AddEmployeeWizardPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<Record<string, string>>({
    preferred_language: "en",
    employment_type: "full_time",
    designation: "Security Guard",
  });

  const setField = (k: string, v: string) => setForm((prev) => ({ ...prev, [k]: v }));

  const createMutation = useMutation({
    mutationFn: (status: "active" | "draft") =>
      api<{ id: string; employeeCode?: string }>("/employees/admin", { method: "POST", json: { ...form, status } }),
    onSuccess: (res) => {
      toast.success(res?.employeeCode ? `Employee saved (${res.employeeCode})` : "Employee onboarding saved");
      void qc.invalidateQueries({ queryKey: ["admin-employees"] });
      navigate("/app/admin/employees");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const steps = [
    "1. Personal Info",
    "2. Employment",
    "3. Emergency Contact",
    "4. Bank & Statutory",
    "5. Equipment & Review",
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Add Employee (Onboarding Wizard)"
        description="Multi-step employee onboarding with draft saving and restricted confidential storage."
        breadcrumbs={[{ label: "Employee Management", to: "/app/admin/employees" }, { label: "Add Employee" }]}
      />

      <div className="flex flex-wrap gap-2">
        {steps.map((label, idx) => (
          <Button
            key={label}
            size="sm"
            variant={step === idx + 1 ? "default" : "outline"}
            onClick={() => setStep(idx + 1)}
          >
            {label}
          </Button>
        ))}
      </div>

      <Card>
        {step === 1 && (
          <div className="grid gap-3 md:grid-cols-2">
            <Input placeholder="Full Name *" value={form.full_name || ""} onChange={(e) => setField("full_name", e.target.value)} />
            <Input placeholder="Phone *" value={form.phone || ""} onChange={(e) => setField("phone", e.target.value)} />
            <Input type="email" placeholder="Email" value={form.email || ""} onChange={(e) => setField("email", e.target.value)} />
            <Input type="date" placeholder="Date of Birth" value={form.date_of_birth || ""} onChange={(e) => setField("date_of_birth", e.target.value)} />
            <Input placeholder="Residential Address" className="md:col-span-2" value={form.address || ""} onChange={(e) => setField("address", e.target.value)} />
          </div>
        )}
        {step === 2 && (
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              label="Employee ID (Auto-generated)"
              value={
                /supervisor/i.test(form.designation || "")
                  ? "Auto-generated on save (S-…)"
                  : "Auto-generated on save (G-…)"
              }
              readOnly
              disabled
              className="font-mono"
            />
            <Input placeholder="Designation *" value={form.designation || ""} onChange={(e) => setField("designation", e.target.value)} />
            <Input type="date" placeholder="Joining Date" value={form.hire_date || ""} onChange={(e) => setField("hire_date", e.target.value)} />
            <select value={form.employment_type || "full_time"} onChange={(e) => setField("employment_type", e.target.value)} className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="full_time">Full Time</option>
              <option value="contract">Contract</option>
            </select>
          </div>
        )}
        {step === 3 && (
          <div className="grid gap-3 md:grid-cols-3">
            <Input placeholder="Emergency Contact Name" value={form.emergency_contact_name || ""} onChange={(e) => setField("emergency_contact_name", e.target.value)} />
            <Input placeholder="Relationship" value={form.emergency_contact_relation || ""} onChange={(e) => setField("emergency_contact_relation", e.target.value)} />
            <Input placeholder="Emergency Phone" value={form.emergency_contact_phone || ""} onChange={(e) => setField("emergency_contact_phone", e.target.value)} />
          </div>
        )}
        {step === 4 && (
          <div className="grid gap-3 md:grid-cols-3">
            <Input placeholder="Bank Name" value={form.bank_name || ""} onChange={(e) => setField("bank_name", e.target.value)} />
            <Input placeholder="Account Number (Masked/Last 4)" value={form.account_number_masked || ""} onChange={(e) => setField("account_number_masked", e.target.value)} />
            <Input placeholder="IFSC Code" value={form.ifsc_code || ""} onChange={(e) => setField("ifsc_code", e.target.value)} />
            <Input placeholder="UAN Number" value={form.uan_number || ""} onChange={(e) => setField("uan_number", e.target.value)} />
            <Input placeholder="ESIC Number" value={form.esic_number || ""} onChange={(e) => setField("esic_number", e.target.value)} />
          </div>
        )}
        {step === 5 && (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Input placeholder="Uniform Size (e.g. L / 40)" value={form.uniform_size || ""} onChange={(e) => setField("uniform_size", e.target.value)} />
              <Input placeholder="Shoe Size (e.g. UK 9)" value={form.shoe_size || ""} onChange={(e) => setField("shoe_size", e.target.value)} />
            </div>
            <div className="rounded-lg bg-cloud p-3 text-xs text-slategray">
              <p className="font-semibold text-navy">Review Summary</p>
              <p>Name: {form.full_name || "—"} · Designation: {form.designation} · Phone: {form.phone || "—"}</p>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-navy/10 pt-4">
          <Button variant="outline" disabled={step === 1} onClick={() => setStep((s) => s - 1)}>Previous</Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => createMutation.mutate("draft")} disabled={!form.full_name || createMutation.isPending}>
              Save Draft
            </Button>
            {step < 5 ? (
              <Button onClick={() => setStep((s) => s + 1)}>Next Step</Button>
            ) : (
              <Button onClick={() => createMutation.mutate("active")} disabled={!form.full_name || createMutation.isPending}>
                Complete Onboarding
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

function EmployeeDetailReadOnlyPage() {
  const { id } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-employee-detail", id],
    queryFn: () => api<any>(`/employees/admin/detail/${id}`),
    enabled: Boolean(id),
  });

  if (isLoading) return <DashboardSkeleton metrics={4} charts={0} rows={3} />;
  if (error || !data?.employee) return <Card className="border-rose-300 bg-rose-50 text-rose-700">Employee not found.</Card>;

  const e = data.employee;
  return (
    <div className="space-y-6">
      <PageHeader
        title={e.full_name}
        description={`${e.employee_code} · ${e.designation}`}
        breadcrumbs={[{ label: "Employee Management", to: "/app/admin/employees" }, { label: e.full_name }]}
        actions={<StatusBadge status={e.status} />}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle className="mb-3">Employment & Eligibility</CardTitle>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slategray">Verification</dt><dd><StatusBadge status={e.verification_status} /></dd></div>
            <div className="flex justify-between"><dt className="text-slategray">Training</dt><dd><StatusBadge status={e.training_status} /></dd></div>
            <div className="flex justify-between"><dt className="text-slategray">Phone</dt><dd>{e.phone || "—"}</dd></div>
            <div className="flex justify-between"><dt className="text-slategray">Hire Date</dt><dd>{e.hire_date || "—"}</dd></div>
          </dl>
        </Card>
        <Card>
          <CardTitle className="mb-3">Confidential Details (HR / Super Admin Only)</CardTitle>
          {data.privateDetails ? (
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slategray">Emergency Contact</dt><dd>{data.privateDetails.emergency_contact_name || "—"} ({data.privateDetails.emergency_contact_phone || "—"})</dd></div>
              <div className="flex justify-between"><dt className="text-slategray">Bank / IFSC</dt><dd>{data.privateDetails.bank_name || "—"} · {data.privateDetails.ifsc_code || "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-slategray">Uniform / Shoe</dt><dd>{data.privateDetails.uniform_size || "—"} / {data.privateDetails.shoe_size || "—"}</dd></div>
            </dl>
          ) : (
            <p className="text-xs text-slategray">Restricted or not recorded.</p>
          )}
        </Card>
      </div>
    </div>
  );
}

export function EmployeeDocumentsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["employee-documents"],
    queryFn: () => api<{ documents: any[] }>("/employees/admin/documents"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "doc_type", header: "Document Type" },
    { accessorKey: "expires_at", header: "Expiry Date", cell: ({ row }) => row.original.expires_at || "N/A" },
    { accessorKey: "review_status", header: "Review", cell: ({ row }) => <StatusBadge status={row.original.review_status || "pending"} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Employee Documents" description="Confidential identity, police verification and compliance document registry." breadcrumbs={[{ label: "Employee Management", to: "/app/admin/employees" }, { label: "Documents" }]} />
      <DataTable data={data?.documents ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function VerificationPage() {
  const { can } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["employee-verifications"],
    queryFn: () => api<{ verifications: any[] }>("/employees/admin/verifications"),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "verified" | "rejected" }) =>
      api(`/employees/admin/verifications/${id}/review`, { method: "POST", json: { status } }),
    onSuccess: () => {
      toast.success("Verification updated");
      void qc.invalidateQueries({ queryKey: ["employee-verifications"] });
      void qc.invalidateQueries({ queryKey: ["admin-employees"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "verification_type", header: "Check Type", cell: ({ row }) => <span className="capitalize">{row.original.verification_type}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Review",
      cell: ({ row }) =>
        row.original.status !== "verified" && can("employees", "approve") ? (
          <div className="flex gap-1">
            <Button size="sm" onClick={() => reviewMutation.mutate({ id: row.original.id, status: "verified" })}>Verify</Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Reject Verification Check",
                  description: `Reject ${row.original.verification_type} verification for ${row.original.full_name} (${row.original.employee_code})?`,
                  confirmText: "Reject Verification",
                  variant: "danger",
                });
                if (ok) reviewMutation.mutate({ id: row.original.id, status: "rejected" });
              }}
            >
              Reject
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Background Verification" description="Identity, address and police verification tracking." breadcrumbs={[{ label: "Employee Management", to: "/app/admin/employees" }, { label: "Verification" }]} />
      <DataTable data={data?.verifications ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function TrainingPage() {
  const { can } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["employee-training"],
    queryFn: () => api<{ training: any[] }>("/employees/admin/training"),
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => api(`/employees/admin/training/${id}/complete`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Training marked completed");
      void qc.invalidateQueries({ queryKey: ["employee-training"] });
      void qc.invalidateQueries({ queryKey: ["admin-employees"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "title", header: "Program" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status !== "completed" && can("employees", "edit") ? (
          <Button size="sm" onClick={() => completeMutation.mutate(row.original.id)}>
            <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Complete
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Training Records" description="Mandatory induction, PSARA and site safety training." breadcrumbs={[{ label: "Employee Management", to: "/app/admin/employees" }, { label: "Training" }]} />
      <DataTable data={data?.training ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function DigitalIdCardsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [selectedEmp, setSelectedEmp] = useState("");

  const { data } = useQuery({
    queryKey: ["employee-id-cards"],
    queryFn: () => api<{ cards: any[] }>("/employees/admin/id-cards"),
  });
  const { data: empData } = useQuery({
    queryKey: ["admin-employees", "active"],
    queryFn: () => api<{ employees: any[] }>("/employees/admin?status=active"),
  });

  const issueMutation = useMutation({
    mutationFn: (employeeId: string) => api("/employees/admin/id-cards", { method: "POST", json: { employeeId } }),
    onSuccess: () => {
      toast.success("Digital ID Card issued");
      void qc.invalidateQueries({ queryKey: ["employee-id-cards"] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Digital ID Cards"
        description="Issue, preview and revoke non-sensitive employee verification ID cards."
        breadcrumbs={[{ label: "Employee Management", to: "/app/admin/employees" }, { label: "Digital ID Cards" }]}
      />

      {can("employees", "create") && (
        <Card className="flex flex-wrap items-center gap-3">
          <select value={selectedEmp} onChange={(e) => setSelectedEmp(e.target.value)} className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
            <option value="">Select Employee to Issue ID Card</option>
            {(empData?.employees ?? []).map((e) => (
              <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
            ))}
          </select>
          <Button disabled={!selectedEmp || issueMutation.isPending} onClick={() => issueMutation.mutate(selectedEmp)}>
            Issue ID Card
          </Button>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {(data?.cards ?? []).map((c) => (
          <Card key={c.id} className="border-navy/20">
            <div className="flex items-center justify-between border-b border-navy/10 pb-2">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-navy">
                <Shield className="h-4 w-4 text-royal" /> RajCommando Security
              </div>
              <StatusBadge status={c.status} />
            </div>
            <div className="mt-3 space-y-1 text-sm">
              <p className="font-bold">{c.full_name}</p>
              <p className="text-xs text-slategray">{c.designation} · {c.employee_code}</p>
              <p className="font-mono text-xs">Card: {c.card_number}</p>
              <p className="font-mono text-xs text-slategray">Ref: {c.verification_ref} · Exp: {c.expires_at}</p>
            </div>
            <div className="mt-3 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => window.print()} className="gap-1">
                <Printer className="h-3.5 w-3.5" /> Print
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function DeploymentHistoryPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["employee-deployment-history"],
    queryFn: () => api<{ history: any[] }>("/employees/admin/deployment-history"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "start_date", header: "Start Date" },
    { accessorKey: "end_date", header: "End Date", cell: ({ row }) => row.original.end_date || "Current" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Deployment History" description="Past and active employee site assignments." breadcrumbs={[{ label: "Employee Management", to: "/app/admin/employees" }, { label: "Deployment History" }]} />
      <DataTable data={data?.history ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function EmployeeExitPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["employee-exits"],
    queryFn: () => api<{ exits: any[] }>("/employees/admin/exits"),
  });
  const { data: empData } = useQuery({ enabled: open,
    queryKey: ["admin-employees", "active"],
    queryFn: () => api<{ employees: any[] }>("/employees/admin?status=active"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/employees/admin/exits", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Exit request initiated");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["employee-exits"] });
    },
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => api(`/employees/admin/exits/${id}/complete`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Exit completed. Access deactivated; historical records preserved.");
      void qc.invalidateQueries({ queryKey: ["employee-exits"] });
      void qc.invalidateQueries({ queryKey: ["admin-employees"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "exit_type", header: "Exit Type", cell: ({ row }) => <span className="capitalize">{row.original.exit_type}</span> },
    { accessorKey: "exit_date", header: "Exit Date" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status !== "completed" && can("employees", "approve") ? (
          <Button
            size="sm"
            onClick={async () => {
              const ok = await confirmAction({
                title: "Complete Clearance & Employee Exit",
                description: `Finalize exit for ${row.original.full_name} (${row.original.employee_code})? Access will be deactivated while historical records remain preserved.`,
                confirmText: "Complete Exit",
                variant: "danger",
              });
              if (ok) completeMutation.mutate(row.original.id);
            }}
          >
            Complete Clearance & Exit
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Exit"
        description="Manage resignations, clearances, equipment return and access deactivation while preserving historical records."
        breadcrumbs={[{ label: "Employee Management", to: "/app/admin/employees" }, { label: "Employee Exit" }]}
        actions={
          can("employees", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Initiate Exit
            </Button>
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
                employeeId: fd.get("employeeId"),
                exitType: fd.get("exitType"),
                exitDate: fd.get("exitDate"),
                reason: fd.get("reason"),
              });
            }}
          >
            <select name="employeeId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Employee *</option>
              {(empData?.employees ?? []).map((e) => (
                <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>
              ))}
            </select>
            <select name="exitType" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="resignation">Resignation</option>
              <option value="termination">Termination</option>
              <option value="retirement">Retirement</option>
            </select>
            <Input name="exitDate" type="date" required />
            <Input name="reason" placeholder="Reason *" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Submit Exit</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.exits ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}


export function EmployeeDetailPage() {
  return (
    <div className="space-y-6">
      <EmployeeDetailReadOnlyPage />
      <EmployeeOnboardingActions />
    </div>
  );
}

function EmployeeOnboardingActions() {
  const params = useParams();
  const employeeId = params.id || params.employeeId ||
    Object.values(params)[0] || "";

  const { can } = useAuth();
  const qc = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [verificationNotes, setVerificationNotes] = useState("");
  const [trainingTitle, setTrainingTitle] = useState("");
  const [trainingNotes, setTrainingNotes] = useState("");
  const [verified, setVerified] = useState(false);
  const [trained, setTrained] = useState(false);
  const [activationConfirmed, setActivationConfirmed] = useState(false);

  const url = `/employees/admin/${employeeId}/hr-onboarding`;

  const { data, isLoading, error } = useQuery({
    queryKey: ["employee-hr-onboarding", employeeId],
    queryFn: () => api<{ employee: any }>(url),
    enabled: Boolean(employeeId)
  });

  const mutation = useMutation({
    mutationFn: (json: Record<string, any>) =>
      api(url, { method: "POST", json }),
    onSuccess: () => {
      toast.success("Employee onboarding updated");
      setEditing(false);
      const affectedKeys = [
        ["employee-hr-onboarding", employeeId],
        ["admin-employee-detail", employeeId],
        ["admin-employees"],
        ["employee-verifications"],
        ["employee-training"],
        ["workforce-availability"],
        ["deployment-assignments"],
        ["deployment-plans"],
      ];

      for (const queryKey of affectedKeys) {
        void qc.invalidateQueries({ queryKey });
      }
    },
    onError: (err: Error) => toast.error(err.message)
  });

  if (isLoading) return <ListSkeleton rows={3} />;
  if (error) return <Card>{(error as Error).message}</Card>;

  const e = data?.employee;
  if (!e) return null;

  const allowed = can("employees", "approve");
  const profileReady = Boolean(e.full_name && e.phone && e.hire_date);
  const verificationReady = e.verification_status === "verified";
  const trainingReady = e.training_status === "completed";
  const draft = e.status === "draft";
  const busy = mutation.isPending;

  return (
    <Card className="space-y-5">
      <CardTitle>HR Onboarding & Deployment Eligibility</CardTitle>

      <div className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">1. Employment Details</h3>
          <StatusBadge status={profileReady ? "completed" : "pending"} />
        </div>

        {allowed && draft && !editing && (
          <Button variant="outline" onClick={() => {
            setForm({
              full_name: e.full_name || "",
              phone: e.phone || "",
              hire_date: String(e.hire_date || "").slice(0, 10),
              employment_type:
                String(e.employment_type || "")
                  .trim()
                  .toLowerCase()
                  .replace(/[\s-]+/g, "_") === "contract"
                  ? "contract"
                  : "full_time"
            });
            setEditing(true);
          }}>Edit Profile</Button>
        )}

        {editing && (
          <div className="grid gap-3 md:grid-cols-2">
            {[
              ["full_name", "Full Name", "text"],
              ["phone", "Phone", "tel"],
              ["hire_date", "Joining Date", "date"]
            ].map(([key, label, type]) => (
              <label key={key} className="space-y-1 text-sm">
                <span>{label}</span>
                <Input type={type} value={form[key] || ""}
                  onChange={(ev) => setForm(p => ({
                    ...p, [key]: ev.target.value
                  }))} />
              </label>
            ))}

            <label className="space-y-1 text-sm">
              <span>Employment Type</span>
              <select className="h-10 w-full rounded-lg border px-3"
                value={form.employment_type}
                onChange={ev => setForm(p => ({
                  ...p, employment_type: ev.target.value
                }))}>
                <option value="full_time">Full Time</option>
                <option value="contract">Contract</option>
              </select>
            </label>

            <div className="flex gap-2">
              <Button disabled={busy} onClick={() =>
                mutation.mutate({ ...form, action: "profile" })
              }>Save Profile</Button>
              <Button variant="outline" onClick={() =>
                setEditing(false)
              }>Cancel</Button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">2. Background Verification</h3>
          <StatusBadge status={e.verification_status} />
        </div>

        {allowed && draft && !verificationReady && (
          <>
            <textarea className="min-h-24 w-full rounded-lg border p-3 text-sm"
              placeholder="Record actual identity, address, police/background verification and evidence references"
              value={verificationNotes}
              onChange={ev => setVerificationNotes(ev.target.value)} />

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={verified}
                onChange={ev => setVerified(ev.target.checked)} />
              I confirm all required verification checks are complete.
            </label>

            <Button disabled={busy || !verified || verificationNotes.trim().length < 20}
              onClick={() => mutation.mutate({
                action: "verify",
                notes: verificationNotes,
                confirmed: verified
              })}>Approve Verification</Button>
          </>
        )}
      </div>

      <div className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">3. Training & Certification</h3>
          <StatusBadge status={e.training_status} />
        </div>

        {allowed && draft && !trainingReady && (
          <>
            <Input placeholder="Completed training program"
              value={trainingTitle}
              onChange={ev => setTrainingTitle(ev.target.value)} />

            <textarea className="min-h-20 w-full rounded-lg border p-3 text-sm"
              placeholder="Actual training date, trainer and completion evidence reference"
              value={trainingNotes}
              onChange={ev => setTrainingNotes(ev.target.value)} />

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={trained}
                onChange={ev => setTrained(ev.target.checked)} />
              I confirm all mandatory training is complete.
            </label>

            <Button disabled={busy || !trained || !trainingTitle.trim() ||
              trainingNotes.trim().length < 20}
              onClick={() => mutation.mutate({
                action: "training",
                title: trainingTitle,
                notes: trainingNotes,
                confirmed: trained
              })}>Record Training Completion</Button>
          </>
        )}
      </div>

      <div className="space-y-3 rounded-lg border p-4">
        <h3 className="font-semibold">4. Employee Activation</h3>

        {e.status === "active" ? (
          <p className="text-sm text-green-700">
            Employee is active. Check workforce availability before assignment.
          </p>
        ) : (
          <p className="text-sm">
            {profileReady && verificationReady && trainingReady
              ? "Onboarding requirements completed."
              : "Complete employment details, verification and training first."}
          </p>
        )}

        {allowed && draft && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={activationConfirmed}
                onChange={ev => setActivationConfirmed(ev.target.checked)} />
              Authorize employee activation for workforce deployment.
            </label>

            <Button disabled={busy || !profileReady || !verificationReady ||
              !trainingReady || !activationConfirmed}
              onClick={() => mutation.mutate({
                action: "activate", confirmed: true
              })}>Activate Employee</Button>
          </>
        )}
      </div>
    </Card>
  );
}
