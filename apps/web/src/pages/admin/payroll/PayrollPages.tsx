import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Eye, Lock, Plus, Printer, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { confirmAction, promptAction } from "@/components/ui/confirm-modal";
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
    { accessorKey: "calculation_method", header: "Method", cell: ({ row }) => row.original.calculation_method || "hourly_prorated_monthly" },
    { accessorKey: "basic_salary", header: "Basic", cell: ({ row }) => formatINR(row.original.basic_salary) },
    { accessorKey: "hra", header: "HRA", cell: ({ row }) => formatINR(row.original.hra) },
    { accessorKey: "overtime_hourly_rate", header: "OT/Hr", cell: ({ row }) => formatINR(row.original.overtime_hourly_rate || 0) },
    { accessorKey: "effective_from", header: "Effective From" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Salary Structures"
        description="Effective-dated salary templates with component breakdown, calculation method and statutory rules."
        breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Salary Structures" }]}
        actions={can("payroll", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> New Structure</Button> : null}
      />
      {open && (
        <Card className="p-4">
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                name: fd.get("name"),
                designation: fd.get("designation"),
                calculationMethod: fd.get("calculationMethod"),
                basicSalary: Number(fd.get("basicSalary")),
                hra: Number(fd.get("hra") || 0),
                conveyance: Number(fd.get("conveyance") || 0),
                specialAllowance: Number(fd.get("specialAllowance") || 0),
                overtimeHourlyRate: Number(fd.get("overtimeHourlyRate") || 0),
                epfRate: Number(fd.get("epfRate") || 12),
                esiRate: Number(fd.get("esiRate") || 0.75),
                effectiveFrom: fd.get("effectiveFrom"),
              });
            }}
          >
            <Input name="name" placeholder="Structure Name *" required />
            <Input name="designation" placeholder="Designation *" defaultValue="Security Guard" required />
            <select name="calculationMethod" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="hourly_prorated_monthly">Hourly Prorated Monthly</option>
              <option value="hourly">Hourly Rate</option>
              <option value="daily_wage">Daily Wage</option>
            </select>
            <Input name="basicSalary" type="number" placeholder="Basic Salary (INR) *" required />
            <Input name="hra" type="number" placeholder="HRA (INR)" defaultValue={0} />
            <Input name="conveyance" type="number" placeholder="Conveyance (INR)" defaultValue={0} />
            <Input name="specialAllowance" type="number" placeholder="Special Allowance" defaultValue={0} />
            <Input name="overtimeHourlyRate" type="number" placeholder="OT Hourly Rate (INR)" defaultValue={0} />
            <Input name="epfRate" type="number" step="0.01" placeholder="EPF %" defaultValue={12} />
            <Input name="esiRate" type="number" step="0.01" placeholder="ESI %" defaultValue={0.75} />
            <Input name="effectiveFrom" type="date" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save Structure</Button>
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
  const [scope, setScope] = useState<"production" | "test">("production");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["payroll-runs", scope],
    queryFn: () => api<{ runs: any[] }>(`/payroll?scope=${scope}`),
  });

  const { data: runDetail } = useQuery({
    queryKey: ["payroll-run-detail", selectedRunId],
    queryFn: () => api<{ run: any; payslips: any[] }>(`/payroll/admin/runs/${selectedRunId}/details`),
    enabled: Boolean(selectedRunId),
  });

  const runMutation = useMutation({
    mutationFn: (month: string) => api("/payroll/run", { method: "POST", json: { periodMonth: month, scope } }),
    onSuccess: () => {
      toast.success("Payroll draft generated from finalized attendance");
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
      void qc.invalidateQueries({ queryKey: ["payroll-payslips"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => api(`/payroll/${id}/approve`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Payroll approved and payslips released");
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
      void qc.invalidateQueries({ queryKey: ["payroll-payslips"] });
      void qc.invalidateQueries({ queryKey: ["payroll-run-detail"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api(`/payroll/admin/runs/${id}/reject`, { method: "POST", json: { reason } }),
    onSuccess: () => {
      toast.success("Payroll run rejected");
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const closeMutation = useMutation({
    mutationFn: (id: string) => api(`/payroll/admin/runs/${id}/close`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Payroll period closed");
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "data_scope", header: "Scope", cell: ({ row }) => <StatusBadge status={row.original.data_scope || "production"} /> },
    { accessorKey: "employee_count", header: "Employees" },
    { accessorKey: "gross_amount", header: "Gross", cell: ({ row }) => formatINR(row.original.gross_amount ?? row.original.total_amount) },
    { accessorKey: "net_amount", header: "Net Payable", cell: ({ row }) => <span className="font-semibold">{formatINR(row.original.net_amount ?? row.original.total_amount)}</span> },
    { accessorKey: "generation_source", header: "Source" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Lifecycle Actions",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={() => setSelectedRunId(row.original.id)} className="gap-1">
            <Eye className="h-3.5 w-3.5" /> Inspect
          </Button>
          {["draft", "pending_approval"].includes(row.original.status) && can("payroll", "approve") && (
            <>
              <Button
                size="sm"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: "Approve Payroll Run",
                    description: `Approve payroll run for ${row.original.period_month} (${row.original.employee_count ?? 0} employees, Net ${formatINR(row.original.net_amount)}) and release payslips?`,
                    confirmText: "Approve Payroll",
                    variant: "default",
                  });
                  if (ok) approveMutation.mutate(row.original.id);
                }}
                className="gap-1"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const reason = await promptAction({
                    title: "Reject Payroll Run",
                    description: "Enter the rejection reason for this payroll run.",
                    inputLabel: "Rejection Reason",
                    placeholder: "Reason for rejecting payroll...",
                    variant: "danger",
                    confirmText: "Reject Payroll",
                  });
                  if (reason?.trim()) rejectMutation.mutate({ id: row.original.id, reason: reason.trim() });
                }}
                className="gap-1 text-red-700"
              >
                <XCircle className="h-3.5 w-3.5" /> Reject
              </Button>
            </>
          )}
          {row.original.status === "paid" && can("payroll", "finalize") && (
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Close Paid Payroll Month",
                  description: `Close payroll month ${row.original.period_month}? Closed cycles become immutable.`,
                  confirmText: "Close Month",
                  variant: "warning",
                });
                if (ok) closeMutation.mutate(row.original.id);
              }}
              className="gap-1"
            >
              <Lock className="h-3.5 w-3.5" /> Close Month
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Payroll Runs" description="Inspect verified attendance-driven payroll runs, approve with maker-checker separation, and close paid cycles." breadcrumbs={[{ label: "Payroll" }, { label: "Payroll Runs" }]} />
      {can("payroll", "create") && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
            <option value="production">Production Scope</option>
            <option value="test">Test Scope (Isolated)</option>
          </select>
          <Input type="month" value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} className="w-44" />
          <Button onClick={() => runMutation.mutate(periodMonth)} disabled={runMutation.isPending}>Generate Draft Payroll</Button>
        </Card>
      )}
      <DataTable data={data?.runs ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />

      {selectedRunId && runDetail && (
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-navy">
                Payroll Run Breakdown — {runDetail.run.period_month} ({runDetail.run.data_scope})
              </h3>
              <p className="text-xs text-slategray">
                Calc v{runDetail.run.calculation_version} • Policy v{runDetail.run.salary_policy_version} • Source: {runDetail.run.generation_source}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setSelectedRunId(null)}>Close Detail</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slategray">
                <tr>
                  <th className="px-2.5 py-2">Emp ID</th>
                  <th className="px-2.5 py-2">Employee</th>
                  <th className="px-2.5 py-2">Reg Hrs</th>
                  <th className="px-2.5 py-2">OT Hrs</th>
                  <th className="px-2.5 py-2">Short</th>
                  <th className="px-2.5 py-2">Gross</th>
                  <th className="px-2.5 py-2">EPF + ESI</th>
                  <th className="px-2.5 py-2">Net</th>
                  <th className="px-2.5 py-2">Pay Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(runDetail.payslips || []).map((p: any) => {
                  let d: any = {};
                  try { d = JSON.parse(String(p.details || "{}")); } catch { d = {}; }
                  return (
                    <tr key={p.id}>
                      <td className="px-2.5 py-2 font-mono">{p.employee_code}</td>
                      <td className="px-2.5 py-2 font-medium text-navy">{p.full_name}</td>
                      <td className="px-2.5 py-2">{((d.verifiedRegularPayableMinutes || 0) / 60).toFixed(2)}h</td>
                      <td className="px-2.5 py-2">{((d.approvedOvertimeMinutes || 0) / 60).toFixed(2)}h</td>
                      <td className="px-2.5 py-2">{((d.shortMinutes || 0) / 60).toFixed(2)}h</td>
                      <td className="px-2.5 py-2">{formatINR(p.gross)}</td>
                      <td className="px-2.5 py-2">{formatINR(Number(p.epf || 0) + Number(p.esi || 0))}</td>
                      <td className="px-2.5 py-2 font-bold text-navy">{formatINR(p.net)}</td>
                      <td className="px-2.5 py-2"><StatusBadge status={p.payment_status || "unpaid"} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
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
      cell: ({ row }) =>
        row.original.status === "pending" && can("payroll", "approve") ? (
          <Button
            size="sm"
            onClick={async () => {
              const ok = await confirmAction({
                title: "Approve Salary Adjustment",
                description: `Approve ${row.original.adjustment_type} of ${formatINR(row.original.amount)} for ${row.original.full_name} (${row.original.period_month})?`,
                confirmText: "Approve Adjustment",
                variant: "default",
              });
              if (ok) approveMutation.mutate(row.original.id);
            }}
          >
            Approve
          </Button>
        ) : null,
    },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Salary Adjustments" description="Bonuses, arrears, reimbursements and lawful deductions applied once per payroll run." breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Adjustments" }]} />
      <DataTable data={data?.adjustments ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function StatutoryComponentsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [openPolicyForm, setOpenPolicyForm] = useState(false);

  const { data } = useQuery({ queryKey: ["payroll-statutory"], queryFn: () => api<{ policy: any; components: any[]; notice: string }>("/payroll/admin/statutory") });
  const createPolicyMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/payroll/admin/policies", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Versioned payroll policy saved");
      setOpenPolicyForm(false);
      void qc.invalidateQueries({ queryKey: ["payroll-statutory"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const validateMutation = useMutation({
    mutationFn: (id: string) => api(`/payroll/admin/policies/${id}/validate`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Payroll policy validated for production execution");
      void qc.invalidateQueries({ queryKey: ["payroll-statutory"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "code", header: "Code" },
    { accessorKey: "name", header: "Component" },
    { accessorKey: "enabled", header: "Active", cell: ({ row }) => <Badge variant={row.original.enabled ? "success" : "default"}>{row.original.enabled ? "Enabled" : "Disabled"}</Badge> },
    { accessorKey: "employeeRate", header: "Employee %", cell: ({ row }) => `${row.original.employeeRate}%` },
    { accessorKey: "employerRate", header: "Employer %", cell: ({ row }) => `${row.original.employerRate}%` },
    { accessorKey: "wageCeiling", header: "Wage Ceiling", cell: ({ row }) => formatINR(row.original.wageCeiling) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Statutory & Payroll Policies"
        description="Effective-dated organization payroll policy, statutory ceilings and HR/Finance validation."
        breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Statutory" }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {can("payroll", "create") && (
              <Button size="sm" variant="outline" onClick={() => setOpenPolicyForm((v) => !v)} className="gap-1">
                <Plus className="h-3.5 w-3.5" /> New Policy Version
              </Button>
            )}
            {data?.policy && !data.policy.is_validated && can("payroll", "approve") && (
              <Button size="sm" onClick={() => validateMutation.mutate(data.policy.id)} className="gap-1">
                <ShieldCheck className="h-3.5 w-3.5" /> Validate Policy
              </Button>
            )}
          </div>
        }
      />
      {data?.notice && <Card className="border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">{data.notice}</Card>}
      {openPolicyForm && (
        <Card className="p-4">
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createPolicyMutation.mutate({
                calculationMethod: fd.get("calculationMethod"),
                standardMonthlyHours: Number(fd.get("standardMonthlyHours") || 0) || null,
                overtimeMultiplier: Number(fd.get("overtimeMultiplier") || 0) || null,
                roundingMode: fd.get("roundingMode"),
                epfWageCeiling: Number(fd.get("epfWageCeiling") || 15000),
                esiWageCeiling: Number(fd.get("esiWageCeiling") || 21000),
              });
            }}
          >
            <select name="calculationMethod" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="hourly_prorated_monthly">Hourly Prorated Monthly</option>
              <option value="hourly">Hourly</option>
              <option value="daily_wage">Daily Wage</option>
            </select>
            <Input name="standardMonthlyHours" type="number" placeholder="Std Monthly Hrs (optional)" />
            <Input name="overtimeMultiplier" type="number" step="0.1" placeholder="OT Multiplier (e.g. 1.5 / 2)" />
            <select name="roundingMode" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="nearest_rupee">Nearest Rupee</option>
              <option value="paise_half_up">Exact Paise Half-Up</option>
            </select>
            <Input name="epfWageCeiling" type="number" defaultValue={15000} placeholder="EPF Wage Ceiling" />
            <Input name="esiWageCeiling" type="number" defaultValue={21000} placeholder="ESI Wage Ceiling" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenPolicyForm(false)}>Cancel</Button>
              <Button type="submit">Save Policy Version</Button>
            </div>
          </form>
        </Card>
      )}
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
  const [scope, setScope] = useState<"production" | "test">("production");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["payroll-payslips", scope],
    queryFn: () => api<{ payslips: any[] }>(`/payroll/admin/payslips?scope=${scope}`),
  });

  const payMutation = useMutation({
    mutationFn: (payslipId: string) =>
      api("/payroll/admin/payments", {
        method: "POST",
        json: { payslipId, idempotencyKey: `ui-pay:${payslipId}` },
      }),
    onSuccess: () => {
      toast.success("Salary payment recorded");
      void qc.invalidateQueries({ queryKey: ["payroll-payments"] });
      void qc.invalidateQueries({ queryKey: ["payroll-payslips"] });
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const bulkPayMutation = useMutation({
    mutationFn: (payslipIds: string[]) =>
      api("/payroll/admin/payments/bulk", {
        method: "POST",
        json: { payslipIds, idempotencyKey: `ui-bulk:${Date.now()}` },
      }),
    onSuccess: (res: any) => {
      toast.success(`Processed ${res.succeeded?.length ?? 0} payment(s)`);
      setSelectedIds([]);
      void qc.invalidateQueries({ queryKey: ["payroll-payments"] });
      void qc.invalidateQueries({ queryKey: ["payroll-payslips"] });
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    {
      id: "select",
      header: "",
      cell: ({ row }) =>
        ["approved", "finalized", "partially_paid"].includes(row.original.run_status) && row.original.payment_status !== "paid" ? (
          <input
            type="checkbox"
            checked={selectedIds.includes(row.original.id)}
            onChange={(e) =>
              setSelectedIds((prev) => (e.target.checked ? [...prev, row.original.id] : prev.filter((id) => id !== row.original.id)))
            }
          />
        ) : null,
    },
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "gross", header: "Gross", cell: ({ row }) => formatINR(row.original.gross) },
    { accessorKey: "deductions", header: "Deductions", cell: ({ row }) => formatINR(row.original.deductions) },
    { accessorKey: "net", header: "Net Payable", cell: ({ row }) => <span className="font-bold">{formatINR(row.original.net)}</span> },
    { accessorKey: "payment_status", header: "Payment", cell: ({ row }) => <StatusBadge status={row.original.payment_status || "unpaid"} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex gap-1">
          {["approved", "finalized", "partially_paid"].includes(row.original.run_status) &&
            row.original.payment_status !== "paid" &&
            can("payroll", "approve") && (
              <Button
                size="sm"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: "Confirm Salary Disbursement",
                    description: `Record payment of ${formatINR(row.original.net)} to ${row.original.full_name} (${row.original.employee_code}) for ${row.original.period_month}?`,
                    confirmText: "Record Payment",
                    variant: "warning",
                  });
                  if (ok) payMutation.mutate(row.original.id);
                }}
                className="gap-1"
              >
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
      <PageHeader
        title="Payslips"
        description="Employee payslips with statutory breakdown, payment reconciliation and print-ready layout."
        breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Payslips" }]}
        actions={
          selectedIds.length > 0 && can("payroll", "approve") ? (
            <Button
              size="sm"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Confirm Bulk Salary Disbursement",
                  description: `Process salary disbursement for ${selectedIds.length} selected payslip(s)?`,
                  confirmText: `Pay ${selectedIds.length} Payslip(s)`,
                  variant: "warning",
                });
                if (ok) bulkPayMutation.mutate(selectedIds);
              }}
              disabled={bulkPayMutation.isPending}
            >
              Pay Selected ({selectedIds.length})
            </Button>
          ) : null
        }
      />
      <DataTable
        data={data?.payslips ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename={`sentricore-payslips-${scope}.csv`}
        toolbarExtra={
          <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="h-9 rounded-lg border border-navy/15 px-2.5 text-xs">
            <option value="production">Production Scope</option>
            <option value="test">Test Scope (Simulated Only)</option>
          </select>
        }
      />
    </div>
  );
}

export function SalaryPaymentRecordsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [scope, setScope] = useState<"production" | "test">("production");
  const { data, isLoading, error } = useQuery({
    queryKey: ["payroll-payments", scope],
    queryFn: () => api<{ payments: any[] }>(`/payroll/admin/payments?scope=${scope}`),
  });
  const retryMutation = useMutation({
    mutationFn: (id: string) => api(`/payroll/admin/payments/${id}/retry`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Failed payment retried");
      void qc.invalidateQueries({ queryKey: ["payroll-payments"] });
      void qc.invalidateQueries({ queryKey: ["payroll-payslips"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "amount", header: "Paid Amount", cell: ({ row }) => formatINR(row.original.amount) },
    { accessorKey: "method", header: "Method" },
    { accessorKey: "payment_date", header: "Payment Date" },
    { accessorKey: "reference", header: "Reference", cell: ({ row }) => <span className="font-mono text-xs">{row.original.reference}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Reconcile",
      cell: ({ row }) =>
        row.original.status === "failed" && can("payroll", "approve") ? (
          <Button size="sm" variant="outline" onClick={() => retryMutation.mutate(row.original.id)} className="gap-1">
            <RotateCcw className="h-3.5 w-3.5" /> Retry
          </Button>
        ) : null,
    },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Salary Payment Records" description="Verified salary disbursements with idempotent references and failed payment recovery." breadcrumbs={[{ label: "Payroll", to: "/app/admin/payroll" }, { label: "Payments" }]} />
      <DataTable
        data={data?.payments ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        toolbarExtra={
          <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="h-9 rounded-lg border border-navy/15 px-2.5 text-xs">
            <option value="production">Production Scope</option>
            <option value="test">Test Scope (Simulated Only)</option>
          </select>
        }
      />
    </div>
  );
}
