import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Lock, Plus, Printer } from "lucide-react";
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
import { formatINR } from "@/lib/utils";

export function SalaryStructuresPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["payroll-structures"], queryFn: () => api<{ structures: any[] }>("/payroll/admin/structures") });
  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/payroll/admin/structures", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Salary structure saved");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["payroll-structures"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "name", header: "Structure Name" },
    { accessorKey: "designation", header: "Designation" },
    { accessorKey: "basic_salary", header: "Basic", cell: ({ row }) => formatINR(row.original.basic_salary) },
    { accessorKey: "hra", header: "HRA", cell: ({ row }) => formatINR(row.original.hra) },
    { accessorKey: "epf_rate", header: "EPF %", cell: ({ row }) => `${row.original.epf_rate}%` },
    { accessorKey: "effective_from", header: "Effective From" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Salary Structures"
        description="Effective-dated salary templates by designation."
        breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Salary Structures" }]}
        actions={can("payroll", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> New Structure</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                name: fd.get("name"),
                designation: fd.get("designation"),
                basicSalary: Number(fd.get("basicSalary")),
                hra: Number(fd.get("hra") || 0),
                effectiveFrom: fd.get("effectiveFrom"),
              });
            }}
          >
            <Input name="name" placeholder="Structure Name *" required />
            <Input name="designation" placeholder="Designation *" defaultValue="Security Guard" required />
            <Input name="basicSalary" type="number" placeholder="Basic Salary (INR) *" required />
            <Input name="hra" type="number" placeholder="HRA (INR)" defaultValue={3000} />
            <Input name="effectiveFrom" type="date" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.structures ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function PayrollRunsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));

  const { data, isLoading, error } = useQuery({ queryKey: ["payroll-runs"], queryFn: () => api<{ runs: any[] }>("/payroll") });
  const runMutation = useMutation({
    mutationFn: (month: string) => api("/payroll/run", { method: "POST", json: { periodMonth: month } }),
    onSuccess: () => {
      toast.success("Payroll draft generated");
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
      void qc.invalidateQueries({ queryKey: ["payroll-payslips"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const finalizeMutation = useMutation({
    mutationFn: (id: string) => api(`/payroll/admin/runs/${id}/finalize`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Payroll run finalized and locked");
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "total_amount", header: "Net Payable", cell: ({ row }) => formatINR(row.original.total_amount) },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "created_at", header: "Created", cell: ({ row }) => new Date(row.original.created_at).toLocaleDateString() },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status !== "finalized" && can("payroll", "finalize") ? (
          <Button size="sm" onClick={() => finalizeMutation.mutate(row.original.id)} className="gap-1">
            <Lock className="h-3.5 w-3.5" /> Finalize
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Payroll Runs" description="Generate payroll from attendance & salary structures with maker-checker finalization." breadcrumbs={[{ label: "Payroll" }, { label: "Payroll Runs" }]} />
      {can("payroll", "create") && (
        <Card className="flex flex-wrap items-center gap-3">
          <Input type="month" value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} className="w-44" />
          <Button onClick={() => runMutation.mutate(periodMonth)} disabled={runMutation.isPending}>Generate Draft Payroll</Button>
        </Card>
      )}
      <DataTable data={data?.runs ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function SalaryAdjustmentsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["payroll-adjustments"], queryFn: () => api<{ adjustments: any[] }>("/payroll/admin/adjustments") });
  const approveMutation = useMutation({
    mutationFn: (id: string) => api(`/payroll/admin/adjustments/${id}/approve`, { method: "POST" }),
    onSuccess: () => { toast.success("Adjustment approved"); void qc.invalidateQueries({ queryKey: ["payroll-adjustments"] }); },
  });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "adjustment_type", header: "Type" },
    { accessorKey: "amount", header: "Amount", cell: ({ row }) => formatINR(row.original.amount) },
    { accessorKey: "reason", header: "Reason" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) => row.original.status === "pending" && can("payroll", "approve") ? <Button size="sm" onClick={() => approveMutation.mutate(row.original.id)}>Approve</Button> : null,
    },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Salary Adjustments" description="Bonuses, arrears, reimbursements and lawful deductions." breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Adjustments" }]} />
      <DataTable data={data?.adjustments ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function StatutoryComponentsPage() {
  const { data } = useQuery({ queryKey: ["payroll-statutory"], queryFn: () => api<{ components: any[]; notice: string }>("/payroll/admin/statutory") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "code", header: "Code" },
    { accessorKey: "name", header: "Component" },
    { accessorKey: "employeeRate", header: "Employee %", cell: ({ row }) => `${row.original.employeeRate}%` },
    { accessorKey: "employerRate", header: "Employer %", cell: ({ row }) => `${row.original.employerRate}%` },
    { accessorKey: "wageCeiling", header: "Wage Ceiling", cell: ({ row }) => formatINR(row.original.wageCeiling) },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Statutory Components" description="Configurable EPF and ESI contribution rules." breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Statutory" }]} />
      {data?.notice && <Card className="border-amber-300 bg-amber-50 text-xs text-amber-900">{data.notice}</Card>}
      <DataTable data={data?.components ?? []} columns={columns} />
    </div>
  );
}

export function PayrollApprovalPage() {
  return <PayrollRunsPage />;
}

export function PayslipsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["payroll-payslips"], queryFn: () => api<{ payslips: any[] }>("/payroll/admin/payslips") });
  const payMutation = useMutation({
    mutationFn: (payslipId: string) => api("/payroll/admin/payments", { method: "POST", json: { payslipId } }),
    onSuccess: () => {
      toast.success("Salary payment recorded");
      void qc.invalidateQueries({ queryKey: ["payroll-payments"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "gross", header: "Gross", cell: ({ row }) => formatINR(row.original.gross) },
    { accessorKey: "deductions", header: "Deductions", cell: ({ row }) => formatINR(row.original.deductions) },
    { accessorKey: "net", header: "Net Payable", cell: ({ row }) => <span className="font-bold">{formatINR(row.original.net)}</span> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex gap-1">
          {row.original.run_status === "finalized" && can("payroll", "approve") && (
            <Button size="sm" onClick={() => payMutation.mutate(row.original.id)} className="gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Record Payment
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => window.print()} aria-label="Print payslip"><Printer className="h-3.5 w-3.5" /></Button>
        </div>
      ),
    },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Payslips" description="Employee payslips with statutory breakdown and print-ready layout." breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Payslips" }]} />
      <DataTable data={data?.payslips ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} exportFilename="sentricore-payslips.csv" />
    </div>
  );
}

export function SalaryPaymentRecordsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["payroll-payments"], queryFn: () => api<{ payments: any[] }>("/payroll/admin/payments") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "amount", header: "Paid Amount", cell: ({ row }) => formatINR(row.original.amount) },
    { accessorKey: "payment_date", header: "Payment Date" },
    { accessorKey: "reference", header: "Reference", cell: ({ row }) => <span className="font-mono text-xs">{row.original.reference}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Salary Payment Records" description="Verified salary disbursements separated from payroll calculation." breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Payments" }]} />
      <DataTable data={data?.payments ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
