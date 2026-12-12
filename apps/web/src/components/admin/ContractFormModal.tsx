import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { openContractPdfWindow } from "@/lib/contractPdf";
import { formatINR } from "@/lib/utils";

type ContractPrefill = {
  quotationId: string;
  quoteCode: string;
  quotationVersion: number;
  leadId: string | null;
  leadCode: string | null;
  deploymentRequestId: string;
  requestCode: string;
  siteSurveyId: string | null;
  surveyCode: string | null;
  companyName: string;
  contactPerson: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  billingAddress: string | null;
  serviceLocation: string | null;
  salesExecutiveId: string | null;
  salesExecutiveName: string | null;
  startDate: string;
  contractMonths: number;
  serviceTitle: string;
  billingCycle: string;
  lineItems: Array<{
    designation?: string;
    description: string;
    quantity: number;
    unitPrice: number;
    billingUnit?: string;
  }>;
  guardsCount: number;
  supervisorsCount: number;
  totalManpower: number;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  monthlyAmount: number;
  contractValue: number;
  paymentTerms: string;
  serviceTerms: string;
  additionalTerms: string;
};

function addMonths(dateStr: string, months: number): string {
  if (!dateStr) return "";
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return "";
  dt.setMonth(dt.getMonth() + Math.max(1, months));
  return dt.toISOString().slice(0, 10);
}

export function ContractFormModal({
  mode,
  quotationId,
  contract,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit" | "view";
  quotationId?: string;
  contract?: any;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const isReadOnly = mode === "view";

  const { data: prefillData, isLoading: prefillLoading } = useQuery({
    queryKey: ["contract-prefill", quotationId],
    queryFn: () => api<{ prefill: ContractPrefill }>(`/crm/contracts/prefill/${quotationId}`),
    enabled: mode === "create" && Boolean(quotationId),
  });

  const { data: brandingData } = useQuery({
    queryKey: ["public-branding"],
    queryFn: () =>
      api<{
        branding: {
          name?: string;
          legalName?: string;
          tagline?: string;
          email?: string | null;
          phone?: string | null;
          website?: string | null;
          logoUrl?: string | null;
        } | null;
      }>("/public/settings/branding"),
  });

  const prefill = prefillData?.prefill;
  const source = mode === "create" ? prefill : contract;

  const [contractTitle, setContractTitle] = useState("");
  const [contractType, setContractType] = useState("Security Services Agreement");
  const [contractDate, setContractDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startDate, setStartDate] = useState("");
  const [contractMonths, setContractMonths] = useState("12");
  const [endDate, setEndDate] = useState("");
  const [serviceType, setServiceType] = useState("Manned Guarding & Security Services");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "quarterly" | "annual" | "one_time">("monthly");
  const [noticePeriodDays, setNoticePeriodDays] = useState("30");
  const [renewalTerms, setRenewalTerms] = useState("Auto-renewable with 30 days prior written notice.");

  const [paymentTerms, setPaymentTerms] = useState("");
  const [paymentDueDays, setPaymentDueDays] = useState("15");
  const [billingFrequency, setBillingFrequency] = useState("monthly");
  const [scopeOfServices, setScopeOfServices] = useState("");
  const [dutyHours, setDutyHours] = useState("24x7 rotational 8-hour shifts (3 shifts per day)");
  const [attendanceRequirements, setAttendanceRequirements] = useState("GPS & biometric/QR patrol attendance verified daily");
  const [replacementPolicy, setReplacementPolicy] = useState("Guaranteed replacement within 4 hours for unplanned absence.");
  const [clientResponsibilities, setClientResponsibilities] = useState("Provide safe guard post, drinking water, and site access credentials.");
  const [agencyResponsibilities, setAgencyResponsibilities] = useState("Deploy PSARA-verified uniformed personnel with statutory PF/ESIC compliance.");
  const [slaRequirements, setSlaRequirements] = useState("99% shift fill rate and immediate incident escalation within 15 minutes.");
  const [terminationConditions, setTerminationConditions] = useState("Either party may terminate with 30 days written notice.");
  const [renewalConditions, setRenewalConditions] = useState("Annual rate revision subject to minimum wage notifications.");
  const [additionalTerms, setAdditionalTerms] = useState("");
  const [internalRemarks, setInternalRemarks] = useState("");

  const [customerRepName, setCustomerRepName] = useState("");
  const [customerRepDesignation, setCustomerRepDesignation] = useState("");
  const [companyRepName, setCompanyRepName] = useState("");
  const [companyRepDesignation, setCompanyRepDesignation] = useState("Authorized Signatory");
  const [supportingDocument, setSupportingDocument] = useState<string | null>(null);
  const [signedDocument, setSignedDocument] = useState<string | null>(null);
  const [customerSignedAt, setCustomerSignedAt] = useState("");
  const [companySignedAt, setCompanySignedAt] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === "create" && prefill) {
      setContractTitle(`${prefill.companyName} — Security Services Agreement`);
      setServiceType(prefill.serviceTitle || "Manned Guarding & Security Services");
      setStartDate(prefill.startDate);
      const months = prefill.contractMonths || 12;
      setContractMonths(String(months));
      setEndDate(addMonths(prefill.startDate, months));
      setBillingCycle((prefill.billingCycle as any) || "monthly");
      setBillingFrequency(prefill.billingCycle || "monthly");
      setPaymentTerms(prefill.paymentTerms || "Monthly billing; payment due within 15 days of invoice date.");
      setScopeOfServices(
        `Deployment of ${prefill.guardsCount} Security Guards and ${prefill.supervisorsCount} Supervisors at ${prefill.serviceLocation || prefill.companyName}.`,
      );
      setAdditionalTerms(prefill.additionalTerms || prefill.serviceTerms || "");
      setCustomerRepName(prefill.contactPerson || "");
    } else if ((mode === "edit" || mode === "view") && contract) {
      setContractTitle(contract.contract_title || `${contract.client_name || contract.company_name} Agreement`);
      setContractType(contract.contract_type || "Security Services Agreement");
      setContractDate(contract.contract_date || contract.created_at?.slice(0, 10) || "");
      setStartDate(contract.start_date || "");
      setContractMonths(String(contract.contract_months || 12));
      setEndDate(contract.end_date || "");
      setServiceType(contract.service_type || "Manned Guarding & Security Services");
      setBillingCycle(contract.billing_cycle || "monthly");
      setNoticePeriodDays(String(contract.notice_period_days ?? 30));
      setRenewalTerms(contract.renewal_terms || "");
      setPaymentTerms(contract.payment_terms || "");
      setPaymentDueDays(String(contract.payment_due_days ?? 15));
      setBillingFrequency(contract.billing_frequency || "monthly");
      setScopeOfServices(contract.scope_of_services || "");
      setDutyHours(contract.duty_hours || "");
      setAttendanceRequirements(contract.attendance_requirements || "");
      setReplacementPolicy(contract.replacement_policy || "");
      setClientResponsibilities(contract.client_responsibilities || "");
      setAgencyResponsibilities(contract.agency_responsibilities || "");
      setSlaRequirements(contract.sla_requirements || "");
      setTerminationConditions(contract.termination_conditions || "");
      setRenewalConditions(contract.renewal_conditions || "");
      setAdditionalTerms(contract.additional_terms || "");
      setInternalRemarks(contract.internal_remarks || "");
      setCustomerRepName(contract.customer_rep_name || "");
      setCustomerRepDesignation(contract.customer_rep_designation || "");
      setCompanyRepName(contract.company_rep_name || "");
      setCompanyRepDesignation(contract.company_rep_designation || "");
      setSupportingDocument(contract.supporting_document || null);
      setSignedDocument(contract.signed_document || null);
      setCustomerSignedAt(contract.customer_signed_at || "");
      setCompanySignedAt(contract.company_signed_at || "");
    }
  }, [mode, prefill, contract]);

  const handleStartOrDurationChange = (nextStart: string, nextMonths: string) => {
    setStartDate(nextStart);
    setContractMonths(nextMonths);
    const m = Number(nextMonths);
    if (nextStart && m >= 1) {
      setEndDate(addMonths(nextStart, m));
    }
  };

  const saveMutation = useMutation({
    mutationFn: async ({ saveMode, payload }: { saveMode: "draft" | "submit_for_approval"; payload: Record<string, unknown> }) => {
      if (mode === "edit" && contract) {
        return api(`/clients/admin/contracts/${contract.id}`, { method: "PATCH", json: { ...payload, mode: saveMode } });
      }
      return api("/crm/contracts", { method: "POST", json: { ...payload, mode: saveMode } });
    },
    onSuccess: (_res, variables) => {
      toast.success(
        variables.saveMode === "draft" ? "Contract saved as draft" : "Contract submitted for approval",
      );
      void qc.invalidateQueries({ queryKey: ["crm-quotations"] });
      void qc.invalidateQueries({ queryKey: ["admin-contracts"] });
      onSaved?.();
      onClose();
    },
    onError: (err: Error) => {
      setFormError(err.message);
      toast.error(err.message);
    },
  });

  const handleSubmit = (saveMode: "draft" | "submit_for_approval") => {
    setFormError(null);
    if (!contractTitle.trim() || !startDate || !endDate || !paymentTerms.trim() || !scopeOfServices.trim()) {
      setFormError("Please complete all required Contract Information, Payment Terms, and Scope of Services fields.");
      return;
    }
    if (endDate < startDate) {
      setFormError("Contract end date must be on or after the start date.");
      return;
    }
    const qId = mode === "create" ? quotationId : contract?.quotation_id;
    if (!qId) {
      setFormError("Missing accepted quotation reference.");
      return;
    }
    saveMutation.mutate({
      saveMode,
      payload: {
        quotationId: qId,
        contractTitle: contractTitle.trim(),
        contractType: contractType.trim() || "Security Services Agreement",
        contractDate,
        startDate,
        endDate,
        contractMonths: Number(contractMonths || 12),
        serviceType: serviceType.trim(),
        billingCycle,
        noticePeriodDays: Number(noticePeriodDays || 30),
        renewalTerms: renewalTerms.trim() || null,
        paymentTerms: paymentTerms.trim(),
        paymentDueDays: Number(paymentDueDays || 15),
        billingFrequency,
        scopeOfServices: scopeOfServices.trim(),
        dutyHours: dutyHours.trim() || null,
        attendanceRequirements: attendanceRequirements.trim() || null,
        replacementPolicy: replacementPolicy.trim() || null,
        clientResponsibilities: clientResponsibilities.trim() || null,
        agencyResponsibilities: agencyResponsibilities.trim() || null,
        slaRequirements: slaRequirements.trim() || null,
        terminationConditions: terminationConditions.trim() || null,
        renewalConditions: renewalConditions.trim() || null,
        additionalTerms: additionalTerms.trim() || null,
        internalRemarks: internalRemarks.trim() || null,
        customerRepName: customerRepName.trim() || null,
        customerRepDesignation: customerRepDesignation.trim() || null,
        companyRepName: companyRepName.trim() || null,
        companyRepDesignation: companyRepDesignation.trim() || null,
        supportingDocument,
        signedDocument,
        customerSignedAt: customerSignedAt || null,
        companySignedAt: companySignedAt || null,
      },
    });
  };

  const handlePreviewPdf = () => {
    if (!source) return;
    try {
      openContractPdfWindow({
        contractCode: contract?.contract_code || "DRAFT-PREVIEW",
        contractTitle: contractTitle || "Security Services Agreement",
        contractType,
        contractDate,
        startDate,
        endDate,
        contractMonths: Number(contractMonths || 12),
        serviceType,
        billingCycle,
        noticePeriodDays: Number(noticePeriodDays || 30),
        companyName: source.companyName || source.company_name || source.client_name || "Customer",
        contactPerson: source.contactPerson ?? source.contact_person,
        contactPhone: source.contactPhone ?? source.contact_phone,
        contactEmail: source.contactEmail ?? source.contact_email,
        billingAddress: source.billingAddress ?? source.billing_address,
        serviceLocation: source.serviceLocation ?? source.service_location,
        quoteCode: source.quoteCode ?? source.quote_code ?? source.quotation_code,
        quotationVersion: source.quotationVersion ?? source.quotation_version ?? 1,
        requestCode: source.requestCode ?? source.request_code,
        surveyCode: source.surveyCode ?? source.survey_code,
        salesExecutiveName: source.salesExecutiveName ?? source.sales_executive_name,
        lineItems: source.lineItems ?? source.line_items ?? [],
        totalManpower: Number(source.totalManpower ?? source.total_manpower ?? 0),
        subtotal: Number(source.subtotal ?? 0),
        discountAmount: Number(source.discountAmount ?? source.discount_amount ?? 0),
        taxableAmount: Number(source.taxableAmount ?? source.taxable_amount ?? 0),
        taxRate: Number(source.taxRate ?? source.tax_rate ?? 18),
        taxAmount: Number(source.taxAmount ?? source.tax_amount ?? 0),
        monthlyAmount: Number(source.monthlyAmount ?? source.monthly_amount ?? source.amount ?? 0),
        contractValue: Number(source.contractValue ?? source.contract_value ?? source.amount ?? 0),
        paymentTerms,
        paymentDueDays: Number(paymentDueDays || 15),
        scopeOfServices,
        dutyHours,
        attendanceRequirements,
        replacementPolicy,
        clientResponsibilities,
        agencyResponsibilities,
        slaRequirements,
        terminationConditions,
        renewalConditions,
        additionalTerms,
        customerRepName,
        customerRepDesignation,
        companyRepName,
        companyRepDesignation,
        customerSignedAt,
        companySignedAt,
        branding: brandingData?.branding ?? null,
      });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const readFileAsDataUrl = (file: File, setter: (val: string) => void) => {
    if (file.size > 350 * 1024) {
      toast.error("File too large", "Please upload a file under 350 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setter(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const lineItems: any[] = source?.lineItems ?? source?.line_items ?? [];
  const approvalHistory: any[] = contract?.approval_history ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contract-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 id="contract-modal-title" className="font-display text-xl font-bold text-slate-900">
                {mode === "create"
                  ? "Create Service Contract"
                  : mode === "edit"
                    ? `Edit Contract — ${contract?.contract_code}`
                    : `Contract Details — ${contract?.contract_code}`}
              </h2>
              {contract?.status && <StatusBadge status={contract.status} />}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Linked to accepted quotation pricing and site survey manpower requirements.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close contract modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === "create" && prefillLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : !source ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            Unable to load accepted quotation details.
          </div>
        ) : (
          <div className="space-y-6">
            {formError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                {formError}
              </div>
            )}

            {/* Section A — Customer & Reference Details */}
            <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Section A — Customer & Reference Details
              </h3>
              <dl className="grid gap-3 text-xs sm:grid-cols-3 lg:grid-cols-4">
                <div><dt className="text-slate-500">Lead ID</dt><dd className="font-mono font-semibold text-slate-900">{source.leadCode ?? source.lead_code ?? "—"}</dd></div>
                <div><dt className="text-slate-500">Quotation ID & Version</dt><dd className="font-mono font-semibold text-slate-900">{source.quoteCode ?? source.quote_code ?? source.quotation_code} (v{source.quotationVersion ?? source.quotation_version ?? 1})</dd></div>
                <div><dt className="text-slate-500">Deployment Request ID</dt><dd className="font-mono font-semibold text-slate-900">{source.requestCode ?? source.request_code ?? "—"}</dd></div>
                <div><dt className="text-slate-500">Site Survey ID</dt><dd className="font-mono font-semibold text-slate-900">{source.surveyCode ?? source.survey_code ?? "—"}</dd></div>
                <div><dt className="text-slate-500">Company Name</dt><dd className="font-semibold text-slate-900">{source.companyName ?? source.company_name ?? source.client_name}</dd></div>
                <div><dt className="text-slate-500">Contact Person</dt><dd className="font-medium text-slate-900">{source.contactPerson ?? source.contact_person ?? "—"}</dd></div>
                <div><dt className="text-slate-500">Phone & Email</dt><dd className="font-medium text-slate-900">{[source.contactPhone ?? source.contact_phone, source.contactEmail ?? source.contact_email].filter(Boolean).join(" · ") || "—"}</dd></div>
                <div><dt className="text-slate-500">Sales Executive</dt><dd className="font-semibold text-royal">{source.salesExecutiveName ?? source.sales_executive_name ?? "Unassigned"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-slate-500">Billing Address</dt><dd className="font-medium text-slate-900">{source.billingAddress ?? source.billing_address ?? "—"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-slate-500">Service Location</dt><dd className="font-medium text-slate-900">{source.serviceLocation ?? source.service_location ?? "—"}</dd></div>
              </dl>
            </section>

            {/* Section B — Contract Information */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Section B — Contract Information
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Contract ID</label>
                  <Input value={contract?.contract_code || "Auto-generated"} readOnly className="bg-slate-50 font-mono text-xs" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">Contract Title *</label>
                  <Input value={contractTitle} disabled={isReadOnly} onChange={(e) => setContractTitle(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Contract Type</label>
                  <Input value={contractType} disabled={isReadOnly} onChange={(e) => setContractType(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Contract Creation Date *</label>
                  <Input type="date" value={contractDate} disabled={isReadOnly} onChange={(e) => setContractDate(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Service Type *</label>
                  <Input value={serviceType} disabled={isReadOnly} onChange={(e) => setServiceType(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Contract Start Date *</label>
                  <Input
                    type="date"
                    value={startDate}
                    disabled={isReadOnly}
                    onChange={(e) => handleStartOrDurationChange(e.target.value, contractMonths)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Duration (Months) *</label>
                  <Input
                    type="number"
                    min={1}
                    max={120}
                    value={contractMonths}
                    disabled={isReadOnly}
                    onChange={(e) => handleStartOrDurationChange(startDate, e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Contract End Date *</label>
                  <Input type="date" value={endDate} disabled={isReadOnly} onChange={(e) => setEndDate(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Billing Cycle</label>
                  <select
                    value={billingCycle}
                    disabled={isReadOnly}
                    onChange={(e) => setBillingCycle(e.target.value as any)}
                    className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm disabled:bg-slate-50"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annual</option>
                    <option value="one_time">One-time</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Notice Period (Days)</label>
                  <Input type="number" min={0} max={365} value={noticePeriodDays} disabled={isReadOnly} onChange={(e) => setNoticePeriodDays(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Renewal Terms</label>
                  <Input value={renewalTerms} disabled={isReadOnly} onChange={(e) => setRenewalTerms(e.target.value)} />
                </div>
              </div>
            </section>

            {/* Section C — Approved Manpower & Pricing (Read-Only Snapshot) */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Section C — Approved Manpower & Pricing (Locked to Accepted Quotation)
                </h3>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  Total Manpower: {source.totalManpower ?? source.total_manpower ?? 0} ({source.guardsCount ?? source.guards_count ?? 0}G / {source.supervisorsCount ?? source.supervisors_count ?? 0}S)
                </span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Service / Designation</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2 text-right">Approved Qty</th>
                      <th className="px-3 py-2 text-right">Unit Rate</th>
                      <th className="px-3 py-2">Billing Unit</th>
                      <th className="px-3 py-2 text-right">Total Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lineItems.map((li, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-semibold text-slate-900">{li.designation || li.description}</td>
                        <td className="px-3 py-2 text-slate-600">{li.description}</td>
                        <td className="px-3 py-2 text-right font-medium">{li.quantity}</td>
                        <td className="px-3 py-2 text-right">{formatINR(li.unitPrice)}</td>
                        <td className="px-3 py-2 text-slate-600">{li.billingUnit || "Per Month"}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {formatINR(Number(li.quantity || 0) * Number(li.unitPrice || 0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <dl className="mt-4 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
                <div><dt className="text-slate-500">Monthly Subtotal</dt><dd className="font-semibold text-slate-900">{formatINR(source.subtotal ?? 0)}</dd></div>
                <div><dt className="text-slate-500">Discount</dt><dd className="font-semibold text-rose-600">-{formatINR(source.discountAmount ?? source.discount_amount ?? 0)}</dd></div>
                <div><dt className="text-slate-500">Taxable Amount</dt><dd className="font-semibold text-slate-900">{formatINR(source.taxableAmount ?? source.taxable_amount ?? 0)}</dd></div>
                <div><dt className="text-slate-500">GST ({source.taxRate ?? source.tax_rate ?? 18}%)</dt><dd className="font-semibold text-slate-900">{formatINR(source.taxAmount ?? source.tax_amount ?? 0)}</dd></div>
                <div><dt className="text-slate-500">Monthly Contract Amt</dt><dd className="font-bold text-royal">{formatINR(source.monthlyAmount ?? source.monthly_amount ?? source.amount ?? 0)}</dd></div>
                <div><dt className="text-slate-500">Total Contract Value</dt><dd className="font-bold text-slate-900">{formatINR(source.contractValue ?? source.contract_value ?? source.amount ?? 0)}</dd></div>
              </dl>
            </section>

            {/* Section D — Payment & Service Terms */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Section D — Payment & Service Terms
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Payment Terms *</label>
                  <Textarea rows={2} value={paymentTerms} disabled={isReadOnly} onChange={(e) => setPaymentTerms(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Payment Due Period (Days)</label>
                    <Input type="number" min={0} value={paymentDueDays} disabled={isReadOnly} onChange={(e) => setPaymentDueDays(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Billing Frequency</label>
                    <Input value={billingFrequency} disabled={isReadOnly} onChange={(e) => setBillingFrequency(e.target.value)} />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">Scope of Services *</label>
                  <Textarea rows={2} value={scopeOfServices} disabled={isReadOnly} onChange={(e) => setScopeOfServices(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Duty Hours & Shift Requirements</label>
                  <Input value={dutyHours} disabled={isReadOnly} onChange={(e) => setDutyHours(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Attendance Requirements</label>
                  <Input value={attendanceRequirements} disabled={isReadOnly} onChange={(e) => setAttendanceRequirements(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Guard Replacement Policy</label>
                  <Textarea rows={2} value={replacementPolicy} disabled={isReadOnly} onChange={(e) => setReplacementPolicy(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Service Level Requirements (SLA)</label>
                  <Textarea rows={2} value={slaRequirements} disabled={isReadOnly} onChange={(e) => setSlaRequirements(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Client Responsibilities</label>
                  <Textarea rows={2} value={clientResponsibilities} disabled={isReadOnly} onChange={(e) => setClientResponsibilities(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Security Agency Responsibilities</label>
                  <Textarea rows={2} value={agencyResponsibilities} disabled={isReadOnly} onChange={(e) => setAgencyResponsibilities(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Termination Conditions</label>
                  <Textarea rows={2} value={terminationConditions} disabled={isReadOnly} onChange={(e) => setTerminationConditions(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Renewal Conditions</label>
                  <Textarea rows={2} value={renewalConditions} disabled={isReadOnly} onChange={(e) => setRenewalConditions(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Additional Terms & Conditions</label>
                  <Textarea rows={2} value={additionalTerms} disabled={isReadOnly} onChange={(e) => setAdditionalTerms(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Internal Remarks (Hidden from Customer PDF)</label>
                  <Textarea rows={2} value={internalRemarks} disabled={isReadOnly} onChange={(e) => setInternalRemarks(e.target.value)} />
                </div>
              </div>
            </section>

            {/* Section E — Documents & Signatories */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Section E — Documents & Signatories
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Customer Representative</label>
                  <Input value={customerRepName} disabled={isReadOnly} onChange={(e) => setCustomerRepName(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Customer Designation</label>
                  <Input value={customerRepDesignation} disabled={isReadOnly} onChange={(e) => setCustomerRepDesignation(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Company Representative</label>
                  <Input value={companyRepName} disabled={isReadOnly} onChange={(e) => setCompanyRepName(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Company Designation</label>
                  <Input value={companyRepDesignation} disabled={isReadOnly} onChange={(e) => setCompanyRepDesignation(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Customer Signature Date</label>
                  <Input type="date" value={customerSignedAt} disabled={isReadOnly} onChange={(e) => setCustomerSignedAt(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Company Signature Date</label>
                  <Input type="date" value={companySignedAt} disabled={isReadOnly} onChange={(e) => setCompanySignedAt(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Supporting Attachment</label>
                  {isReadOnly ? (
                    <p className="pt-2 text-xs text-slate-600">{supportingDocument ? "Attached" : "None"}</p>
                  ) : (
                    <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 text-xs text-slate-600 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{supportingDocument ? "Uploaded (replace)" : "Upload file"}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) readFileAsDataUrl(f, setSupportingDocument);
                        }}
                      />
                    </label>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Signed Contract Upload</label>
                  {isReadOnly ? (
                    signedDocument ? (
                      <a href={signedDocument} download={`${contract?.contract_code || "contract"}-signed`} className="inline-block pt-2 text-xs font-medium text-royal underline">
                        Download Signed File
                      </a>
                    ) : (
                      <p className="pt-2 text-xs text-slate-600">Not uploaded</p>
                    )
                  ) : (
                    <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 text-xs text-slate-600 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{signedDocument ? "Uploaded (replace)" : "Upload signed PDF"}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) readFileAsDataUrl(f, setSignedDocument);
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            </section>

            {isReadOnly && approvalHistory.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Approval & Lifecycle History
                </h3>
                <div className="space-y-2 text-xs">
                  {approvalHistory.map((h, i) => (
                    <div key={i} className="flex items-center justify-between border-b border-slate-200 pb-1.5 last:border-0">
                      <div>
                        <span className="font-semibold capitalize text-slate-900">{String(h.action || "").replaceAll("_", " ")}</span>
                        <span className="text-slate-600"> · {h.by || "System"}</span>
                        {h.remarks ? <span className="text-slate-500"> — {h.remarks}</span> : null}
                      </div>
                      <span className="text-slate-400">{h.at ? new Date(h.at).toLocaleString() : ""}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
              {isReadOnly ? (
                <>
                  <Button type="button" variant="outline" onClick={handlePreviewPdf}>
                    <Printer className="mr-1.5 h-3.5 w-3.5" /> Download PDF
                  </Button>
                  <Button type="button" variant="outline" onClick={onClose}>Close</Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                  <Button type="button" variant="outline" onClick={() => handleSubmit("draft")} disabled={saveMutation.isPending}>
                    Save Draft
                  </Button>
                  <Button type="button" variant="ghost" onClick={handlePreviewPdf}>
                    <Printer className="mr-1.5 h-3.5 w-3.5" /> Preview Contract
                  </Button>
                  <Button type="button" onClick={() => handleSubmit("submit_for_approval")} disabled={saveMutation.isPending}>
                    {saveMutation.isPending ? "Submitting..." : "Submit for Approval"}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
