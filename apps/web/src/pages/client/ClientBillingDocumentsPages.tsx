import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, FileText, FolderKanban, Printer, Receipt } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";

function buildParams(selectedClientId?: string | null) {
  return selectedClientId ? `?clientId=${encodeURIComponent(selectedClientId)}` : "";
}

function formatInr(val?: number | null) {
  return `₹${Number(val || 0).toLocaleString("en-IN")}`;
}

// ─── Module 15: Billing & Payments ───────────────────────────────────────────

export function ClientBillingPage() {
  const { selectedClientId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"invoices" | "submissions" | "payments" | "credits">("invoices");
  const [payingInvoice, setPayingInvoice] = useState<any | null>(null);
  const [disputingInvoice, setDisputingInvoice] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({
    amount: 0,
    paymentDate: new Date().toISOString().slice(0, 10),
    paymentMethod: "neft",
    utrReference: "",
    notes: "",
  });
  const [disputeReason, setDisputeReason] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "billing", selectedClientId],
    queryFn: () =>
      api<{
        invoices: any[];
        payments: any[];
        paymentSubmissions: any[];
        creditNotes: any[];
        summary: {
          totalInvoiced: number;
          totalPaid: number;
          totalCredits: number;
          totalOutstanding: number;
          pendingVerification: number;
        };
      }>(`/client/billing${buildParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  const submitPayment = useMutation({
    mutationFn: () =>
      api(`/client/billing/payments${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ ...payForm, invoiceId: payingInvoice.id }),
      }),
    onSuccess: () => {
      toast.success("Payment proof submitted (pending RajCommando Finance verification)");
      setPayingInvoice(null);
      setPayForm((f) => ({ ...f, utrReference: "", notes: "" }));
      setTab("submissions");
      qc.invalidateQueries({ queryKey: ["client", "billing"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submitDispute = useMutation({
    mutationFn: () =>
      api(`/client/billing/disputes${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ invoiceId: disputingInvoice.id, reason: disputeReason }),
      }),
    onSuccess: () => {
      toast.success("Billing dispute ticket raised");
      setDisputingInvoice(null);
      setDisputeReason("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <TableSkeleton rows={5} columns={5} />;
  const invoices = data?.invoices || [];
  const payments = data?.payments || [];
  const submissions = data?.paymentSubmissions || [];
  const creditNotes = data?.creditNotes || [];
  const summary = data?.summary || {
    totalInvoiced: 0,
    totalPaid: 0,
    totalCredits: 0,
    totalOutstanding: 0,
    pendingVerification: 0,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing & Payments"
        description="View issued tax invoices, submit payment proofs for Finance verification, and review credit notes."
      />

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <p className="text-xs text-slate">Total Invoiced</p>
          <p className="mt-1 text-2xl font-bold text-navy">{formatInr(summary.totalInvoiced)}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Verified Paid</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{formatInr(summary.totalPaid)}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Outstanding Balance</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{formatInr(summary.totalOutstanding)}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Pending Verification</p>
          <p className="mt-1 text-2xl font-bold text-royal">{formatInr(summary.pendingVerification)}</p>
        </Card>
      </div>

      {payingInvoice && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <div className="flex items-center justify-between">
            <CardTitle>Submit Payment Proof — {payingInvoice.invoice_code}</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setPayingInvoice(null)}>
              Close
            </Button>
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <Input
              type="number"
              min={1}
              placeholder="Amount Paid"
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })}
            />
            <Input
              type="date"
              value={payForm.paymentDate}
              onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
            />
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={payForm.paymentMethod}
              onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
            >
              <option value="neft">NEFT</option>
              <option value="rtgs">RTGS</option>
              <option value="imps">IMPS</option>
              <option value="upi">UPI</option>
              <option value="cheque">Cheque</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
            <Input
              placeholder="UTR / Transaction Reference *"
              value={payForm.utrReference}
              onChange={(e) => setPayForm({ ...payForm, utrReference: e.target.value })}
            />
          </div>
          <Input
            placeholder="Optional remittance notes"
            value={payForm.notes}
            onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setPayingInvoice(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!payForm.utrReference.trim() || payForm.amount <= 0 || submitPayment.isPending}
              onClick={() => submitPayment.mutate()}
            >
              Submit for Verification
            </Button>
          </div>
        </Card>
      )}

      {disputingInvoice && (
        <Card className="space-y-3 border-amber-500/40 bg-amber-50">
          <CardTitle>Raise Billing Dispute — {disputingInvoice.invoice_code}</CardTitle>
          <Input
            placeholder="Describe the invoice discrepancy (manpower hours, GST, rate)..."
            value={disputeReason}
            onChange={(e) => setDisputeReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setDisputingInvoice(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={disputeReason.trim().length < 4 || submitDispute.isPending}
              onClick={() => submitDispute.mutate()}
            >
              Submit Dispute
            </Button>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={tab === "invoices" ? "default" : "outline"} onClick={() => setTab("invoices")}>
          <Receipt className="h-4 w-4" />
          Invoices ({invoices.length})
        </Button>
        <Button size="sm" variant={tab === "submissions" ? "default" : "outline"} onClick={() => setTab("submissions")}>
          <CreditCard className="h-4 w-4" />
          Payment Submissions ({submissions.length})
        </Button>
        <Button size="sm" variant={tab === "payments" ? "default" : "outline"} onClick={() => setTab("payments")}>
          Verified Payments ({payments.length})
        </Button>
        <Button size="sm" variant={tab === "credits" ? "default" : "outline"} onClick={() => setTab("credits")}>
          Credit Notes ({creditNotes.length})
        </Button>
      </div>

      {tab === "invoices" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Total (incl. GST)</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {invoices.map((inv) => {
                const total = Number(inv.amount || 0) + Number(inv.gst_amount || 0);
                const balance = Math.max(0, total - Number(inv.paid_amount || 0));
                return (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{inv.invoice_code}</td>
                    <td className="px-4 py-3 text-slate">{inv.period_month || "—"}</td>
                    <td className="px-4 py-3 font-semibold text-navy">{formatInr(total)}</td>
                    <td className="px-4 py-3 text-emerald-700">{formatInr(inv.paid_amount)}</td>
                    <td className="px-4 py-3 text-slate">{inv.due_date}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => window.print()}>
                          <Printer className="h-3.5 w-3.5" />
                          PDF
                        </Button>
                        {canClient("client.payments.submit") && balance > 0 && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setPayingInvoice(inv);
                              setPayForm((f) => ({ ...f, amount: balance }));
                            }}
                          >
                            Submit Payment
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => setDisputingInvoice(inv)}>
                          Dispute
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate">
                    No issued invoices found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "submissions" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Method & UTR</th>
                <th className="px-4 py-3">Payment Date</th>
                <th className="px-4 py-3">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {submissions.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{s.invoice_code}</td>
                  <td className="px-4 py-3 font-semibold text-navy">{formatInr(s.amount)}</td>
                  <td className="px-4 py-3 text-slate">
                    {String(s.payment_method).toUpperCase()} · {s.utr_reference}
                  </td>
                  <td className="px-4 py-3 text-slate">{s.payment_date}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={s.verification_status} />
                  </td>
                </tr>
              ))}
              {submissions.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate">
                    No payment proofs submitted yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "payments" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Paid At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{p.invoice_code}</td>
                  <td className="px-4 py-3 font-semibold text-emerald-700">{formatInr(p.amount)}</td>
                  <td className="px-4 py-3 text-slate">{p.method}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate">{p.reference || "—"}</td>
                  <td className="px-4 py-3 text-slate">{p.paid_at}</td>
                </tr>
              ))}
              {payments.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate">
                    No verified payments recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "credits" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Credit Note</th>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Total Credit</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {creditNotes.map((cn) => (
                <tr key={cn.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{cn.credit_note_number}</td>
                  <td className="px-4 py-3 text-slate">{cn.invoice_code}</td>
                  <td className="px-4 py-3 text-slate">{cn.reason}</td>
                  <td className="px-4 py-3 font-semibold text-navy">{formatInr(cn.total_amount)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={cn.status} />
                  </td>
                </tr>
              ))}
              {creditNotes.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate">
                    No credit notes issued.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ─── Module 17: Documents Center ─────────────────────────────────────────────

export function ClientDocumentsPage() {
  const { selectedClientId } = useClientPortal();
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "documents", selectedClientId],
    queryFn: () => api<{ documents: any[] }>(`/client/documents${buildParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  if (isLoading) return <TableSkeleton rows={5} columns={5} />;
  const docs = (data?.documents || []).filter((d) => {
    const matchCat = category === "all" || d.category === category;
    const q = search.trim().toLowerCase();
    const matchSearch = !q || `${d.code} ${d.title} ${d.category}`.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents Center"
        description="Access contracts, issued quotations, tax invoices, and RajCommando agency compliance certificates."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {["all", "Contract", "Quotation", "Invoice", "Agency Compliance"].map((cat) => (
            <Button key={cat} size="sm" variant={category === cat ? "default" : "outline"} onClick={() => setCategory(cat)}>
              {cat === "all" ? "All Documents" : cat}
            </Button>
          ))}
        </div>
        <Input
          className="h-9 w-64"
          placeholder="Search document code or title..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {docs.map((d) => (
              <tr key={`${d.category}-${d.id}`}>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-1.5 font-medium text-navy">
                    <FolderKanban className="h-3.5 w-3.5 text-royal" />
                    {d.category}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-navy">{d.code}</td>
                <td className="px-4 py-3 text-slate">{d.title}</td>
                <td className="px-4 py-3 text-xs text-slate">{d.date || d.created_at}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={d.status} />
                </td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="outline" onClick={() => window.print()}>
                    <FileText className="h-3.5 w-3.5" />
                    Print / PDF
                  </Button>
                </td>
              </tr>
            ))}
            {docs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate">
                  No documents match your filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
