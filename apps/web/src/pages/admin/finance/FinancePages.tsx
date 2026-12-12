import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Printer } from "lucide-react";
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

export function FinanceOverviewPage() {
  const { data } = useQuery({ queryKey: ["finance-overview"], queryFn: () => api<{ overview: any; notice: string }>("/finance/admin/overview") });
  const o = data?.overview ?? {};
  return (
    <div className="space-y-6">
      <PageHeader title="Finance Overview" description="Operational billing, collections, receivables and cost summary." breadcrumbs={[{ label: "Finance" }, { label: "Overview" }]} />
      {data?.notice && <Card className="border-amber-300 bg-amber-50 text-xs text-amber-900">{data.notice}</Card>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><p className="text-xs text-slategray">Total Invoiced</p><p className="mt-1 text-2xl font-bold">{formatINR(o.totalInvoiced || 0)}</p></Card>
        <Card><p className="text-xs text-slategray">Payments Received</p><p className="mt-1 text-2xl font-bold text-emerald-600">{formatINR(o.paymentsReceived || 0)}</p></Card>
        <Card><p className="text-xs text-slategray">Outstanding Receivables</p><p className="mt-1 text-2xl font-bold text-amber-600">{formatINR(o.outstandingBalances || 0)}</p></Card>
        <Card><p className="text-xs text-slategray">Credit Notes Issued</p><p className="mt-1 text-2xl font-bold">{formatINR(o.creditNotes || 0)}</p></Card>
        <Card><p className="text-xs text-slategray">Approved Payroll Costs</p><p className="mt-1 text-2xl font-bold">{formatINR(o.payrollCosts || 0)}</p></Card>
        <Card><p className="text-xs text-slategray">Recorded Expenses</p><p className="mt-1 text-2xl font-bold">{formatINR(o.recordedExpenses || 0)}</p></Card>
      </div>
    </div>
  );
}

export function InvoicesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["finance-invoices"], queryFn: () => api<{ invoices: any[] }>("/finance/admin/invoices") });
  const { data: clientsData } = useQuery({ enabled: open, queryKey: ["admin-clients"], queryFn: () => api<{ clients: any[] }>("/clients/admin") });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/finance/invoices", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Invoice issued");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["finance-invoices"] });
      void qc.invalidateQueries({ queryKey: ["finance-overview"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "invoice_code", header: "Invoice No.", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.invoice_code}</span> },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "total_amount", header: "Total (incl. GST)", cell: ({ row }) => formatINR(row.original.total_amount) },
    { accessorKey: "paid_amount", header: "Paid", cell: ({ row }) => formatINR(row.original.paid_amount) },
    { accessorKey: "balance_due", header: "Balance Due", cell: ({ row }) => <span className="font-semibold">{formatINR(row.original.balance_due)}</span> },
    { accessorKey: "due_date", header: "Due Date" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { id: "actions", header: "Print", cell: () => <Button size="sm" variant="ghost" onClick={() => window.print()} aria-label="Print invoice"><Printer className="h-3.5 w-3.5" /></Button> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Issue GST-compliant client invoices and track balances."
        breadcrumbs={[{ label: "Finance", to: "/app/admin/finance/overview" }, { label: "Invoices" }]}
        actions={can("finance", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Create Invoice</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                clientId: fd.get("clientId"),
                amount: Number(fd.get("amount")),
                dueDate: fd.get("dueDate"),
                periodMonth: fd.get("periodMonth"),
              });
            }}
          >
            <select name="clientId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Client *</option>
              {(clientsData?.clients ?? []).map((cl) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
            </select>
            <Input name="amount" type="number" placeholder="Base Amount (INR) *" required />
            <Input name="dueDate" type="date" required />
            <Input name="periodMonth" placeholder="YYYY-MM" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Issue Invoice</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.invoices ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} exportFilename="sentricore-invoices.csv" />
    </div>
  );
}

export function PaymentsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["finance-payments"], queryFn: () => api<{ payments: any[] }>("/finance/admin/payments") });
  const { data: invData } = useQuery({ enabled: open, queryKey: ["finance-invoices"], queryFn: () => api<{ invoices: any[] }>("/finance/admin/invoices") });

  const allocateMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/finance/admin/payments/allocate", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Payment allocated and reconciled");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["finance-payments"] });
      void qc.invalidateQueries({ queryKey: ["finance-invoices"] });
      void qc.invalidateQueries({ queryKey: ["finance-overview"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "invoice_code", header: "Invoice", cell: ({ row }) => <span className="font-mono text-xs">{row.original.invoice_code}</span> },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "amount", header: "Amount", cell: ({ row }) => formatINR(row.original.amount) },
    { accessorKey: "method", header: "Method" },
    { accessorKey: "reference", header: "Reference", cell: ({ row }) => row.original.reference || "—" },
    { accessorKey: "paid_at", header: "Date", cell: ({ row }) => new Date(row.original.paid_at).toLocaleDateString() },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Reconciliation"
        description="Record partial or full client payments with over-allocation protection."
        breadcrumbs={[{ label: "Finance", to: "/app/admin/finance/overview" }, { label: "Payments" }]}
        actions={can("finance", "approve") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Record Payment</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              allocateMutation.mutate({
                invoiceId: fd.get("invoiceId"),
                amount: Number(fd.get("amount")),
                method: fd.get("method"),
                reference: fd.get("reference") || undefined,
              });
            }}
          >
            <select name="invoiceId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Unpaid Invoice *</option>
              {(invData?.invoices ?? []).filter((i) => i.balance_due > 0).map((i) => (
                <option key={i.id} value={i.id}>{i.invoice_code} — Due {formatINR(i.balance_due)}</option>
              ))}
            </select>
            <Input name="amount" type="number" step="0.01" placeholder="Amount *" required />
            <select name="method" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
              <option value="upi">UPI</option>
              <option value="cheque">Cheque</option>
            </select>
            <Input name="reference" placeholder="UTR / Reference" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Allocate Payment</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.payments ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function OutstandingBalancesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["finance-invoices"], queryFn: () => api<{ invoices: any[] }>("/finance/admin/invoices") });
  const unpaid = (data?.invoices ?? []).filter((i) => i.balance_due > 0);
  const columns: ColumnDef<any>[] = [
    { accessorKey: "invoice_code", header: "Invoice No.", cell: ({ row }) => <span className="font-mono text-xs">{row.original.invoice_code}</span> },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "due_date", header: "Due Date" },
    { accessorKey: "balance_due", header: "Outstanding", cell: ({ row }) => <span className="font-bold text-rose-700">{formatINR(row.original.balance_due)}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Outstanding Balances" description="Unpaid and partially paid client invoices." breadcrumbs={[{ label: "Finance", to: "/app/admin/finance/overview" }, { label: "Outstanding" }]} />
      <DataTable data={unpaid} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function CreditNotesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["finance-credit-notes"], queryFn: () => api<{ creditNotes: any[] }>("/finance/admin/credit-notes") });
  const { data: invData } = useQuery({ enabled: open, queryKey: ["finance-invoices"], queryFn: () => api<{ invoices: any[] }>("/finance/admin/invoices") });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/finance/admin/credit-notes", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Credit note issued");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["finance-credit-notes"] });
      void qc.invalidateQueries({ queryKey: ["finance-invoices"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "credit_note_number", header: "Credit Note No.", cell: ({ row }) => <span className="font-mono text-xs">{row.original.credit_note_number}</span> },
    { accessorKey: "invoice_code", header: "Original Invoice", cell: ({ row }) => <span className="font-mono text-xs">{row.original.invoice_code}</span> },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "total_amount", header: "Total Credit", cell: ({ row }) => formatINR(row.original.total_amount) },
    { accessorKey: "reason", header: "Reason" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Credit Notes"
        description="Issue credit notes against issued invoices while preserving original billing records."
        breadcrumbs={[{ label: "Finance", to: "/app/admin/finance/overview" }, { label: "Credit Notes" }]}
        actions={can("finance", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Issue Credit Note</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({ invoiceId: fd.get("invoiceId"), amount: Number(fd.get("amount")), reason: fd.get("reason") });
            }}
          >
            <select name="invoiceId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Invoice *</option>
              {(invData?.invoices ?? []).map((i) => <option key={i.id} value={i.id}>{i.invoice_code} — {i.client_name}</option>)}
            </select>
            <Input name="amount" type="number" placeholder="Base Credit Amount *" required />
            <Input name="reason" placeholder="Reason *" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Issue Credit Note</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.creditNotes ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function FinancialReportsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["finance-expenses"], queryFn: () => api<{ expenses: any[] }>("/finance/admin/expenses") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "expense_date", header: "Date" },
    { accessorKey: "category", header: "Category" },
    { accessorKey: "description", header: "Description" },
    { accessorKey: "amount", header: "Amount", cell: ({ row }) => formatINR(row.original.amount) },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Financial Reports & Expenses" description="Recorded operating expenses and financial summary." breadcrumbs={[{ label: "Finance", to: "/app/admin/finance/overview" }, { label: "Financial Reports" }]} />
      <DataTable data={data?.expenses ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} exportFilename="sentricore-expenses.csv" />
    </div>
  );
}
