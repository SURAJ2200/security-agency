import { CLIENT_SERVICE_REQUEST_STAGES } from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertTriangle, BarChart3, Building2, CheckCircle2, ClipboardList, Download, FileSignature, FileSpreadsheet, FileText, MapPin, Paperclip, Printer, ShieldCheck, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { downloadTablePdf } from "@/lib/tablePdf";

function buildParams(selectedClientId?: string | null, selectedSiteId?: string | null, extra?: Record<string, string>) {
  const sp = new URLSearchParams();
  if (selectedClientId) sp.set("clientId", selectedClientId);
  if (selectedSiteId && selectedSiteId !== "all") sp.set("siteId", selectedSiteId);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) sp.set(k, v);
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

function formatInr(val?: number | null) {
  return `₹${Number(val || 0).toLocaleString("en-IN")}`;
}

// ─── Module 01: Client Dashboard ─────────────────────────────────────────────

export function ClientDashboardPage() {
  const { selectedClientId, selectedSiteId, canClient, session } = useClientPortal();
  const qc = useQueryClient();
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    companyName: "",
    contactPerson: "",
    phoneNumber: "",
    emailAddress: "",
    industryType: "Corporate & Commercial",
    serviceType: "Manned Guarding",
    serviceLocation: "",
    city: "",
    state: "",
    pincode: "",
    guardsRequired: "2",
    supervisorsRequired: "0",
    guardsNotSure: false,
    shiftRequirements: "24x7 (3 Shifts × 8 Hours)",
    expectedStartDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
    expectedDurationMonths: "12",
    additionalRequirements: "",
    supportingAttachments: [] as Array<{ name: string; url: string }>,
  });

  useEffect(() => {
    if (!session) return;
    setForm((f) => ({
      ...f,
      companyName: f.companyName || session.client?.display_name || session.client?.name || "",
      contactPerson: f.contactPerson || session.userProfile?.fullName || "",
      phoneNumber: f.phoneNumber || session.userProfile?.phone || "",
      emailAddress: f.emailAddress || session.userProfile?.email || "",
    }));
  }, [session]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["client", "dashboard", selectedClientId, selectedSiteId],
    queryFn: () =>
      api<{ metrics: any; attendanceTrend: any[]; recentIncidents: any[]; isProspect?: boolean; recentServiceRequests?: any[] }>(
        `/client/dashboard${buildParams(selectedClientId, selectedSiteId)}`,
      ),
    enabled: Boolean(session),
  });

  const handleAttachmentUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const signed = await api<{ uploadUrl: string; publicUrl: string }>("/uploads/signed-url", {
        method: "POST",
        body: JSON.stringify({ fileName: file.name, contentType: file.type || "application/octet-stream", folder: "service-requests" }),
      });
      await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      setForm((f) => ({
        ...f,
        supportingAttachments: [...f.supportingAttachments, { name: file.name, url: signed.publicUrl }],
      }));
      toast.success(`Attached ${file.name}`);
    } catch (e: any) {
      toast.error(e?.message || "Attachment upload failed");
    } finally {
      setUploading(false);
    }
  };

  const submitSecurityRequest = useMutation({
    mutationFn: () =>
      api<{ id: string; request_code: string; lead_code?: string }>(
        `/client/service-requests${buildParams(selectedClientId)}`,
        {
          method: "POST",
          body: JSON.stringify({
            companyName: form.companyName.trim(),
            contactPerson: form.contactPerson.trim(),
            phoneNumber: form.phoneNumber.trim(),
            emailAddress: form.emailAddress.trim(),
            industryType: form.industryType,
            serviceType: form.serviceType,
            serviceLocation: form.serviceLocation.trim(),
            city: form.city.trim(),
            state: form.state.trim(),
            pincode: form.pincode.trim(),
            guardsRequired: form.guardsNotSure ? 0 : Math.max(0, Number(form.guardsRequired) || 0),
            supervisorsRequired: form.guardsNotSure ? 0 : Math.max(0, Number(form.supervisorsRequired) || 0),
            guardsNotSure: form.guardsNotSure,
            shiftRequirements: form.shiftRequirements,
            expectedStartDate: form.expectedStartDate,
            expectedDurationMonths: Math.max(1, Number(form.expectedDurationMonths) || 12),
            additionalRequirements: form.additionalRequirements.trim(),
            supportingAttachments: form.supportingAttachments,
          }),
        },
      ),
    onSuccess: (res) => {
      setSubmittedRef(res.request_code);
      setShowRequestForm(false);
      toast.success(`Security request ${res.request_code} submitted`);
      setForm((f) => ({
        ...f,
        serviceLocation: "",
        city: "",
        state: "",
        pincode: "",
        additionalRequirements: "",
        supportingAttachments: [],
      }));
      void qc.invalidateQueries({ queryKey: ["client", "dashboard"] });
      void qc.invalidateQueries({ queryKey: ["client", "deployment-requests"] });
      void qc.invalidateQueries({ queryKey: ["client", "service-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <DashboardSkeleton metrics={4} charts={1} rows={3} />;

  if (isError && !data) {
    return (
      <Card className="space-y-3 border-red-200">
        <CardTitle>Unable to load dashboard</CardTitle>
        <p className="text-sm text-red-700">
          Your security request may already be saved.
          Please do not submit a duplicate request.
        </p>
        <p className="text-xs text-slate">
          {error instanceof Error ? error.message : "Dashboard API failed"}
        </p>
        <Button size="sm" onClick={() => void refetch()}>
          Retry
        </Button>
        <Link to="/app/client/deployment-requests">
          <Button size="sm" variant="outline">
            View Deployment Requests
          </Button>
        </Link>
      </Card>
    );
  }

  const m = data?.metrics || {};
  const trend = data?.attendanceTrend || [];
  const incidents = data?.recentIncidents || [];
  const isProspect = Boolean(session?.isProspect || data?.isProspect);
  const recentRequests = data?.recentServiceRequests || [];
  const stageLabelMap = Object.fromEntries(CLIENT_SERVICE_REQUEST_STAGES.map((s) => [s.key, s.label]));
  const formValid =
    form.companyName.trim().length >= 2 &&
    form.contactPerson.trim().length >= 2 &&
    form.phoneNumber.trim().length >= 7 &&
    form.emailAddress.includes("@") &&
    form.serviceLocation.trim().length >= 4 &&
    form.city.trim().length >= 2 &&
    form.state.trim().length >= 2 &&
    form.pincode.trim().length >= 4 &&
    Boolean(form.expectedStartDate);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${session?.client?.display_name || session?.client?.name || session?.userProfile?.fullName || "Client Portal"}`}
        description={
          isProspect
            ? "Submit security requirements, track consultation & site survey progress, and review proposals."
            : "Real-time security coverage, attendance compliance, active incidents, and commercial overview."
        }
        actions={
          !isProspect ? (
            <div className="flex flex-wrap gap-2">
              <Link to="/app/client/dashboard/live">
                <Button size="sm" variant="outline">
                  <Activity className="h-4 w-4" />
                  Live Operations
                </Button>
              </Link>
              {canClient("client.incidents.create") && (
                <Link to="/app/client/incidents">
                  <Button size="sm" variant="danger">
                    <AlertTriangle className="h-4 w-4" />
                    Report Incident
                  </Button>
                </Link>
              )}
            </div>
          ) : undefined
        }
      />

      <Card className="border-[#E2E5E9] bg-[#F5F4F0] text-[#222222]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#86242A]">
              {isProspect ? "Welcome to RajCommando" : "Expand Security Coverage"}
            </p>
            <h2 className="font-display text-lg font-semibold text-[#222222]">
              {isProspect
                ? "Ready to deploy trained security personnel at your site?"
                : "Need security personnel for a new site or additional deployment?"}
            </h2>
            <p className="text-xs text-[#555555]">
              Submit your security requirement. Our sales &amp; operations team will review, schedule a site survey, and share a formal quotation.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setSubmittedRef(null);
              setShowRequestForm((v) => !v);
            }}
            className="shrink-0"
          >
            + Request Security Services
          </Button>
        </div>
      </Card>

      {submittedRef && (
        <Card className="border-emerald-200 bg-emerald-50">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="text-sm font-semibold text-emerald-950">
                  Security Request Submitted — Reference <span className="font-mono">{submittedRef}</span>
                </p>
                <p className="text-xs text-emerald-800">
                  Our Sales team has received your requirement and will review it shortly. Track real-time progress in Deployment Requests.
                </p>
              </div>
            </div>
            <Link to="/app/client/deployment-requests">
              <Button size="sm" variant="outline">
                Track Request
              </Button>
            </Link>
          </div>
        </Card>
      )}

      {showRequestForm && (
        <Card className="space-y-4 border-royal/30 bg-royal/5">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Request Security Services</CardTitle>
              <p className="text-xs text-slate">No existing contract or active site is required.</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setShowRequestForm(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Company Name *</label>
              <Input required placeholder="Company Name" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Contact Person *</label>
              <Input required placeholder="Full Name" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Phone Number *</label>
              <Input required placeholder="+91 98XXXXXXXX" value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Email Address *</label>
              <Input required type="email" placeholder="name@company.com" value={form.emailAddress} onChange={(e) => setForm({ ...form, emailAddress: e.target.value })} />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Industry Type *</label>
              <select className="h-10 w-full rounded-md border border-navy/15 bg-white px-3 text-sm" value={form.industryType} onChange={(e) => setForm({ ...form, industryType: e.target.value })}>
                <option value="Corporate & Commercial">Corporate &amp; Commercial</option>
                <option value="Manufacturing & Industrial">Manufacturing &amp; Industrial</option>
                <option value="Logistics & Warehousing">Logistics &amp; Warehousing</option>
                <option value="Healthcare & Hospitals">Healthcare &amp; Hospitals</option>
                <option value="Residential & Townships">Residential &amp; Townships</option>
                <option value="Retail & Hospitality">Retail &amp; Hospitality</option>
                <option value="Banking & Financial Services">Banking &amp; Financial Services</option>
                <option value="Education & Campuses">Education &amp; Campuses</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Service Type *</label>
              <select className="h-10 w-full rounded-md border border-navy/15 bg-white px-3 text-sm" value={form.serviceType} onChange={(e) => setForm({ ...form, serviceType: e.target.value })}>
                <option value="Manned Guarding">Manned Guarding</option>
                <option value="Armed Security">Armed Security</option>
                <option value="Corporate & Executive Protection">Corporate &amp; Executive Protection</option>
                <option value="Industrial & Warehouse Security">Industrial &amp; Warehouse Security</option>
                <option value="Residential & Gated Community Security">Residential &amp; Gated Community Security</option>
                <option value="Event Security Management">Event Security Management</option>
                <option value="Electronic Surveillance & Access Control">Electronic Surveillance &amp; Access Control</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-4">
              <label className="mb-1 block text-xs font-semibold text-navy">Complete Service Address *</label>
              <Input required placeholder="Street address, building / plot number, landmark" value={form.serviceLocation} onChange={(e) => setForm({ ...form, serviceLocation: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">City *</label>
              <Input required placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">State *</label>
              <Input required placeholder="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">PIN Code *</label>
              <Input required placeholder="PIN Code" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Shift Requirements *</label>
              <select className="h-10 w-full rounded-md border border-navy/15 bg-white px-3 text-sm" value={form.shiftRequirements} onChange={(e) => setForm({ ...form, shiftRequirements: e.target.value })}>
                <option value="24x7 (3 Shifts × 8 Hours)">24x7 (3 Shifts × 8 Hours)</option>
                <option value="24x7 (2 Shifts × 12 Hours)">24x7 (2 Shifts × 12 Hours)</option>
                <option value="Day Shift Only">Day Shift Only</option>
                <option value="Night Shift Only">Night Shift Only</option>
                <option value="Custom Schedule">Custom Schedule</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-navy/10 bg-white p-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
              <input type="checkbox" checked={form.guardsNotSure} onChange={(e) => setForm({ ...form, guardsNotSure: e.target.checked })} />
              Not Sure — Need Consultation
            </label>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Required Security Guards</label>
                <Input type="number" min={0} disabled={form.guardsNotSure} value={form.guardsNotSure ? "0" : form.guardsRequired} onChange={(e) => setForm({ ...form, guardsRequired: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Required Supervisors</label>
                <Input type="number" min={0} disabled={form.guardsNotSure} value={form.guardsNotSure ? "0" : form.supervisorsRequired} onChange={(e) => setForm({ ...form, supervisorsRequired: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Expected Start Date *</label>
                <Input required type="date" value={form.expectedStartDate} onChange={(e) => setForm({ ...form, expectedStartDate: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Expected Service Duration (Months)</label>
                <Input type="number" min={1} max={120} value={form.expectedDurationMonths} onChange={(e) => setForm({ ...form, expectedDurationMonths: e.target.value })} />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-navy">Additional Requirements</label>
            <textarea
              rows={3}
              className="w-full rounded-md border border-navy/15 bg-white p-2.5 text-sm focus:border-royal focus:outline-none"
              placeholder="Gate count, patrol coverage, CCTV integration, or compliance notes..."
              value={form.additionalRequirements}
              onChange={(e) => setForm({ ...form, additionalRequirements: e.target.value })}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-navy/15 bg-white px-3 py-2 text-xs font-medium text-navy hover:bg-slate-50">
              <Paperclip className="h-3.5 w-3.5" />
              {uploading ? "Uploading document..." : "Supporting Documents (Optional)"}
              <input type="file" className="hidden" disabled={uploading} onChange={(e) => handleAttachmentUpload(e.target.files?.[0] || null)} />
            </label>
            {form.supportingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {form.supportingAttachments.map((att, idx) => (
                  <span key={`${att.url}-${idx}`} className="inline-flex items-center gap-1 rounded border border-navy/10 bg-white px-2 py-1 text-xs text-navy">
                    {att.name}
                    <button type="button" onClick={() => setForm((f) => ({ ...f, supportingAttachments: f.supportingAttachments.filter((_, i) => i !== idx) }))}>
                      <X className="h-3 w-3 text-slate" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowRequestForm(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={!formValid || submitSecurityRequest.isPending || uploading} onClick={() => submitSecurityRequest.mutate()}>
              {submitSecurityRequest.isPending ? "Submitting..." : "Submit Request"}
            </Button>
          </div>
        </Card>
      )}

      {isProspect ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs text-slate">Submitted Requests</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-navy">
                <ClipboardList className="h-5 w-5 text-royal" />
                {m.submittedRequests ?? recentRequests.length}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-slate">Scheduled Surveys</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-navy">
                <MapPin className="h-5 w-5 text-royal" />
                {m.scheduledSurveys ?? 0}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-slate">Received Quotations</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-navy">
                <FileSpreadsheet className="h-5 w-5 text-royal" />
                {m.receivedQuotations ?? 0}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-slate">Pending Contracts</p>
              <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-navy">
                <FileSignature className="h-5 w-5 text-royal" />
                {m.pendingContracts ?? 0}
              </p>
            </Card>
          </div>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <CardTitle>Recent Requests</CardTitle>
              <Link to="/app/client/deployment-requests" className="text-xs font-medium text-royal hover:underline">
                View All in Deployment Requests
              </Link>
            </div>
            {recentRequests.length > 0 ? (
              <div className="divide-y divide-navy/10 text-sm">
                {recentRequests.map((sr: any) => {
                  const statusKey = sr.customer_status || "request_submitted";
                  const statusLabel = stageLabelMap[statusKey] || String(statusKey).replace(/_/g, " ");
                  return (
                    <div key={sr.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <span className="font-mono text-xs font-semibold text-navy">{sr.request_code}</span>
                        <span className="ml-2 font-medium text-navy">{sr.service_type || "Security Services"}</span>
                        <p className="text-xs text-slate">
                          {[sr.city, sr.state].filter(Boolean).join(", ") || "Location pending"} ·{" "}
                          {sr.guards_not_sure ? "Need Consultation" : `${sr.guards_required ?? 0} Guards`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={statusKey} label={statusLabel} />
                        <Link to={`/app/client/deployment-requests?id=${encodeURIComponent(sr.id)}`}>
                          <Button size="sm" variant="outline">
                            Track
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-slate">
                No security requests submitted yet. Use &ldquo;+ Request Security Services&rdquo; above to submit your requirements.
              </p>
            )}
          </Card>
        </>
      ) : (
        <>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-xs text-slate">Active Sites</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-navy">
            <Building2 className="h-5 w-5 text-royal" />
            {m.activeDeploymentLocations ?? 0}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Assigned Personnel</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-navy">
            <Users className="h-5 w-5 text-royal" />
            {m.totalAssignedPersonnel ?? 0}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate">On Duty Today</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-emerald-700">
            <ShieldCheck className="h-5 w-5" />
            {m.currentlyOnDuty ?? 0} ({m.attendancePercentage ?? 0}%)
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Open Incidents</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{m.openIncidents ?? 0}</p>
        </Card>
      </div>

      {canClient("client.billing.read") && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <p className="text-xs text-slate">Pending Quotations</p>
            <p className="mt-1 text-xl font-bold text-navy">{m.pendingQuotations ?? 0}</p>
          </Card>
          <Card>
            <p className="text-xs text-slate">Unpaid Invoices</p>
            <p className="mt-1 text-xl font-bold text-navy">{m.unpaidInvoicesCount ?? 0}</p>
          </Card>
          <Card>
            <p className="text-xs text-slate">Outstanding Balance</p>
            <p className="mt-1 text-xl font-bold text-royal">{formatInr(m.outstandingAmount)}</p>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <CardTitle>7-Day Attendance Check-ins</CardTitle>
          <div className="h-56 w-full">
            {trend.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="present" fill="#86242A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate">
                No attendance check-ins recorded in the last 7 days.
              </div>
            )}
          </div>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <CardTitle>Recent Site Incidents</CardTitle>
            <Link to="/app/client/incidents" className="text-xs font-medium text-royal hover:underline">
              View All
            </Link>
          </div>
          <div className="divide-y divide-navy/10 text-sm">
            {incidents.map((inc) => (
              <div key={inc.id} className="flex items-center justify-between py-2.5">
                <div>
                  <span className="font-mono text-xs font-semibold text-navy">{inc.incident_code}</span>
                  <span className="ml-2 text-navy">{inc.category}</span>
                  <p className="text-xs text-slate">{inc.site_name}</p>
                </div>
                <StatusBadge status={inc.status} />
              </div>
            ))}
            {incidents.length === 0 && <p className="py-8 text-center text-slate">No recent incidents reported.</p>}
          </div>
        </Card>
      </div>
        </>
      )}
    </div>
  );
}

export function ClientLiveOperationsPage() {
  const { selectedClientId, selectedSiteId } = useClientPortal();
  const { data, isLoading } = useQuery({
    queryKey: ["client", "dashboard-live", selectedClientId, selectedSiteId],
    queryFn: () =>
      api<{ activeShifts: any[]; recentPatrols: any[]; activeIncidents: any[] }>(
        `/client/dashboard/live${buildParams(selectedClientId, selectedSiteId)}`,
      ),
    enabled: Boolean(selectedClientId),
  });

  if (isLoading) {
    return (
      <div className="grid gap-6 lg:grid-cols-3">
        <ListSkeleton rows={4} />
        <ListSkeleton rows={4} />
        <ListSkeleton rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Operations Monitor"
        description="Today's active shifts, recent patrol checkpoint scans, and open site incidents."
        actions={
          <Link to="/app/client/dashboard">
            <Button size="sm" variant="outline">
              Back to Dashboard
            </Button>
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="space-y-3">
          <CardTitle>Today's Shifts ({(data?.activeShifts || []).length})</CardTitle>
          <div className="divide-y divide-navy/10 text-sm">
            {(data?.activeShifts || []).map((s) => (
              <div key={s.id} className="py-2">
                <p className="font-medium text-navy">{s.employee_name || "Unassigned"}</p>
                <p className="text-xs text-slate">
                  {s.site_name} · {s.start_time}–{s.end_time}
                </p>
              </div>
            ))}
            {(data?.activeShifts || []).length === 0 && <p className="py-4 text-xs text-slate">No shifts scheduled today.</p>}
          </div>
        </Card>

        <Card className="space-y-3">
          <CardTitle>Recent Patrol Scans ({(data?.recentPatrols || []).length})</CardTitle>
          <div className="divide-y divide-navy/10 text-sm">
            {(data?.recentPatrols || []).map((p) => (
              <div key={p.id} className="py-2">
                <p className="font-medium text-navy">{p.checkpoint_name}</p>
                <p className="text-xs text-slate">
                  {p.site_name} · {p.employee_name} · {p.scanned_at}
                </p>
              </div>
            ))}
            {(data?.recentPatrols || []).length === 0 && <p className="py-4 text-xs text-slate">No patrol scans yet.</p>}
          </div>
        </Card>

        <Card className="space-y-3">
          <CardTitle>Open Incidents ({(data?.activeIncidents || []).length})</CardTitle>
          <div className="divide-y divide-navy/10 text-sm">
            {(data?.activeIncidents || []).map((i) => (
              <div key={i.id} className="flex items-center justify-between py-2">
                <div>
                  <p className="font-medium text-navy">{i.category}</p>
                  <p className="text-xs text-slate">{i.site_name}</p>
                </div>
                <StatusBadge status={i.severity} />
              </div>
            ))}
            {(data?.activeIncidents || []).length === 0 && <p className="py-4 text-xs text-slate">No open incidents.</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ─── Module 18: Reports & Analytics ──────────────────────────────────────────

export function ClientReportsPage() {
  const { selectedClientId, selectedSiteId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [reportType, setReportType] = useState<"attendance" | "workforce" | "operations" | "financials">("attendance");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "reports", reportType, selectedClientId, selectedSiteId],
    queryFn: () =>
      api<{ type: string; rows: any[]; exportHistory: any[] }>(
        `/client/reports${buildParams(selectedClientId, selectedSiteId, { type: reportType })}`,
      ),
    enabled: Boolean(selectedClientId),
  });

  const exportMut = useMutation({
    mutationFn: (format: "csv" | "pdf") =>
      api(`/client/reports/export${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ reportName: `${reportType}_report`, format, filters: { siteId: selectedSiteId } }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["client", "reports"] }),
  });

  function downloadCsv() {
    const rows = data?.rows || [];
    if (rows.length === 0) {
      toast.error("No rows to export");
      return;
    }
    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sentricore-${reportType}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
    exportMut.mutate("csv");
    toast.success("Report exported to CSV");
  }

  function downloadPdf() {
    try {
      const rows = data?.rows || [];
      const headers = rows.length > 0 ? Object.keys(rows[0]) : ["Report Data"];
      const formattedHeaders = headers.map((h) =>
        h.replace(/[_-]+/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()),
      );
      const saved = downloadTablePdf({
        title: `Client ${reportType.replace(/[_-]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase())} Report`,
        filtersSummary: `Site filter: ${selectedSiteId || "All Sites"} | Matching rows: ${rows.length}`,
        headers: formattedHeaders,
        rows: rows.map((r) => headers.map((h) => r[h] ?? "")),
        filename: `rajcommando-${reportType}-report.pdf`,
      });
      exportMut.mutate("pdf");
      toast.success("Report exported to PDF", saved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
    }
  }

  if (isLoading) return <TableSkeleton rows={6} columns={5} />;
  const rows = data?.rows || [];
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  const history = data?.exportHistory || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Generate operational, workforce, attendance, and billing reports with CSV/PDF export."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={downloadCsv}>
              <Download className="h-4 w-4" />
              Download CSV
            </Button>
            <Button size="sm" onClick={downloadPdf}>
              <FileText className="h-4 w-4" />
              Download PDF
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        {[
          { id: "attendance", label: "Attendance Report" },
          { id: "workforce", label: "Workforce Roster" },
          { id: "operations", label: "Incidents & Ops" },
          ...(canClient("client.billing.read") ? [{ id: "financials", label: "Financials & Invoices" }] : []),
        ].map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={reportType === t.id ? "default" : "outline"}
            onClick={() => setReportType(t.id as any)}
          >
            <BarChart3 className="h-4 w-4" />
            {t.label}
          </Button>
        ))}
      </div>

      <Card className="overflow-x-auto p-0">
        {rows.length > 0 ? (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                {columns.map((col) => (
                  <th key={col} className="px-4 py-3">
                    {col.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {rows.slice(0, 50).map((r, idx) => (
                <tr key={idx}>
                  {columns.map((col) => (
                    <td key={col} className="px-4 py-2.5 text-navy">
                      {String(r[col] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-8 text-center text-sm text-slate">No records available for this report.</p>
        )}
      </Card>

      {history.length > 0 && (
        <Card className="space-y-3">
          <CardTitle>Recent Export History</CardTitle>
          <div className="divide-y divide-navy/10 text-sm">
            {history.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-medium text-navy">{h.report_name}</span>
                  <span className="ml-2 uppercase text-xs text-slate">({h.format})</span>
                </div>
                <span className="text-xs text-slate">{h.created_at}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
