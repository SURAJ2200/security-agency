import { CLIENT_SERVICE_REQUEST_STAGES } from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ClipboardList, Download, Eye, FileText, Paperclip, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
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

// ─── Module 10: Attendance & Discrepancies ────────────────────────────────────

export function ClientAttendancePage() {
  const { selectedClientId, selectedSiteId, session, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [from, setFrom] = useState(new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [tab, setTab] = useState<"logs" | "disputes">("logs");
  const [showDispute, setShowDispute] = useState(false);
  const [disputeForm, setDisputeForm] = useState({
    siteId: "",
    employeeId: "",
    shiftDate: new Date().toISOString().slice(0, 10),
    discrepancyType: "wrong_time",
    description: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["client", "attendance", selectedClientId, selectedSiteId, from, to],
    queryFn: () =>
      api<{ records: any[]; disputes: any[]; summary: any }>(
        `/client/attendance${buildParams(selectedClientId, selectedSiteId, { from, to })}`,
      ),
    enabled: Boolean(selectedClientId),
  });

  const { data: wfData } = useQuery({
    queryKey: ["client", "workforce", selectedClientId, selectedSiteId],
    queryFn: () => api<{ workforce: any[] }>(`/client/workforce${buildParams(selectedClientId, selectedSiteId)}`),
    enabled: Boolean(selectedClientId),
  });

  const disputeMut = useMutation({
    mutationFn: () =>
      api(`/client/attendance/disputes${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          ...disputeForm,
          siteId: disputeForm.siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id),
          employeeId: disputeForm.employeeId || wfData?.workforce?.[0]?.id,
        }),
      }),
    onSuccess: () => {
      toast.success("Attendance discrepancy logged for Operations verification");
      setShowDispute(false);
      setTab("disputes");
      setDisputeForm((f) => ({ ...f, description: "" }));
      qc.invalidateQueries({ queryKey: ["client", "attendance"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function exportCsv() {
    const rows = data?.records || [];
    const header = "DateTime,EmployeeCode,EmployeeName,Site,Type,Validation,LateMinutes,OvertimeMinutes\n";
    const lines = rows
      .map((r) =>
        [r.recorded_at, r.employee_code, r.full_name, r.site_name, r.type, r.validation_status, r.late_minutes, r.overtime_minutes]
          .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
          .join(","),
      )
      .join("\n");
    const blob = new Blob([header + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportPdf() {
    try {
      const rows = data?.records || [];
      const saved = downloadTablePdf({
        title: "Client Site Attendance Report",
        filtersSummary: `Date range: ${from} to ${to} | Records: ${rows.length}`,
        headers: ["Date & Time", "Employee Code", "Employee Name", "Site", "Type", "Validation", "Late (min)", "Overtime (min)"],
        rows: rows.map((r) => [
          r.recorded_at,
          r.employee_code,
          r.full_name,
          r.site_name,
          r.type,
          r.validation_status,
          r.late_minutes ?? 0,
          r.overtime_minutes ?? 0,
        ]),
        filename: `rajcommando-attendance-${from}-to-${to}.pdf`,
      });
      toast.success("Attendance PDF downloaded", saved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download PDF");
    }
  }

  if (isLoading) return <ListSkeleton rows={5} />;
  const records = data?.records || [];
  const disputes = data?.disputes || [];
  const summary = data?.summary || { totalRecords: 0, presentToday: 0, lateToday: 0, openDisputes: 0 };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        description="Track live check-ins, daily attendance logs, late arrivals, and report attendance discrepancies."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={exportCsv}>
              <Download className="h-4 w-4" />
              Download CSV
            </Button>
            <Button size="sm" variant="outline" onClick={exportPdf}>
              <FileText className="h-4 w-4" />
              Download PDF
            </Button>
            {canClient("client.attendance.dispute") && (
              <Button size="sm" onClick={() => setShowDispute((v) => !v)}>
                <AlertTriangle className="h-4 w-4" />
                Report Discrepancy
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <p className="text-xs text-slate">Present Today</p>
          <p className="mt-1 text-2xl font-bold text-navy">{summary.presentToday}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Late Arrivals Today</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{summary.lateToday}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Logs in Range</p>
          <p className="mt-1 text-2xl font-bold text-navy">{summary.totalRecords}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Open Discrepancies</p>
          <p className="mt-1 text-2xl font-bold text-royal">{summary.openDisputes}</p>
        </Card>
      </div>

      {showDispute && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Report Attendance Discrepancy</CardTitle>
          <div className="grid gap-3 md:grid-cols-4">
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={disputeForm.siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id || "")}
              onChange={(e) => setDisputeForm({ ...disputeForm, siteId: e.target.value })}
            >
              {(session?.sites || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={disputeForm.employeeId || wfData?.workforce?.[0]?.id || ""}
              onChange={(e) => setDisputeForm({ ...disputeForm, employeeId: e.target.value })}
            >
              {(wfData?.workforce || []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.full_name} ({w.employee_code})
                </option>
              ))}
            </select>
            <Input
              type="date"
              value={disputeForm.shiftDate}
              onChange={(e) => setDisputeForm({ ...disputeForm, shiftDate: e.target.value })}
            />
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={disputeForm.discrepancyType}
              onChange={(e) => setDisputeForm({ ...disputeForm, discrepancyType: e.target.value })}
            >
              <option value="wrong_time">Wrong Check-in / Check-out Time</option>
              <option value="missing_checkin">Missing Check-in</option>
              <option value="early_departure">Early Departure</option>
              <option value="absent_marked">Absent Marked Incorrectly</option>
              <option value="other">Other</option>
            </select>
          </div>
          <Input
            placeholder="Describe the discrepancy in detail..."
            value={disputeForm.description}
            onChange={(e) => setDisputeForm({ ...disputeForm, description: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowDispute(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={disputeForm.description.trim().length < 4 || disputeMut.isPending}
              onClick={() => disputeMut.mutate()}
            >
              Submit Discrepancy
            </Button>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button size="sm" variant={tab === "logs" ? "default" : "outline"} onClick={() => setTab("logs")}>
            Attendance Logs ({records.length})
          </Button>
          <Button size="sm" variant={tab === "disputes" ? "default" : "outline"} onClick={() => setTab("disputes")}>
            Discrepancies ({disputes.length})
          </Button>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Input type="date" className="h-9 w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="text-slate">to</span>
          <Input type="date" className="h-9 w-36" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {tab === "logs" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Site</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Validation</th>
                <th className="px-4 py-3">Late / OT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {records.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono text-xs text-navy">{r.recorded_at}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-navy">{r.full_name}</div>
                    <div className="font-mono text-xs text-slate">{r.employee_code}</div>
                  </td>
                  <td className="px-4 py-3 text-slate">{r.site_name}</td>
                  <td className="px-4 py-3 uppercase text-xs font-semibold text-navy">{r.type}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.validation_status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate">
                    {r.late_minutes ? `${r.late_minutes}m late` : "On time"}
                    {r.overtime_minutes ? ` · ${r.overtime_minutes}m OT` : ""}
                  </td>
                </tr>
              ))}
              {records.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate">
                    No attendance records in this date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "disputes" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Shift Date</th>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Site</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {disputes.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 text-navy">{d.shift_date}</td>
                  <td className="px-4 py-3 font-medium text-navy">{d.employee_name}</td>
                  <td className="px-4 py-3 text-slate">{d.site_name}</td>
                  <td className="px-4 py-3 text-xs uppercase text-slate">{d.discrepancy_type}</td>
                  <td className="px-4 py-3 text-slate">{d.description}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={d.status} />
                  </td>
                </tr>
              ))}
              {disputes.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate">
                    No attendance discrepancies reported.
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

// ─── Module 11: Service Requests ─────────────────────────────────────────────

export function ClientServiceRequestsPage() {
  const { selectedClientId, selectedSiteId, session, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showForm, setShowForm] = useState(() => searchParams.get("new") === "1");
  const [selectedRequest, setSelectedRequest] = useState<any | null>(null);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    siteId: "",
    companyName: "",
    contactPerson: "",
    phoneNumber: "",
    emailAddress: "",
    serviceType: "Manned Guarding",
    industryType: "Corporate & Commercial",
    serviceLocation: "",
    city: "",
    state: "",
    pincode: "",
    guardsRequired: "2",
    supervisorsRequired: "0",
    guardsNotSure: false,
    shiftRequirements: "24x7 (3 Shifts × 8 Hours)",
    expectedStartDate: "",
    expectedDurationMonths: "12",
    additionalRequirements: "",
    supportingAttachments: [] as Array<{ name: string; url: string }>,
  });

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setShowForm(true);
    }
  }, [searchParams]);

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

  const { data, isLoading } = useQuery({
    queryKey: ["client", "service-requests", selectedClientId, selectedSiteId],
    queryFn: () => api<{ requests: any[] }>(`/client/service-requests${buildParams(selectedClientId, selectedSiteId)}`),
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

  const createMut = useMutation({
    mutationFn: () =>
      api<{ request: any; leadCode?: string }>(`/client/service-requests${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          siteId: form.siteId || undefined,
          companyName: form.companyName.trim(),
          contactPerson: form.contactPerson.trim(),
          phoneNumber: form.phoneNumber.trim(),
          emailAddress: form.emailAddress.trim(),
          serviceType: form.serviceType,
          industryType: form.industryType,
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
      }),
    onSuccess: (res) => {
      toast.success(`Service request ${res.request?.request_code || ""} submitted`);
      setShowForm(false);
      if (searchParams.has("new")) {
        searchParams.delete("new");
        setSearchParams(searchParams, { replace: true });
      }
      setForm((f) => ({
        ...f,
        serviceLocation: "",
        city: "",
        state: "",
        pincode: "",
        additionalRequirements: "",
        supportingAttachments: [],
      }));
      qc.invalidateQueries({ queryKey: ["client", "service-requests"] });
      qc.invalidateQueries({ queryKey: ["client", "dashboard"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelMut = useMutation({
    mutationFn: (requestId: string) =>
      api(`/client/service-requests/${requestId}/cancel${buildParams(selectedClientId)}`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Service request cancelled");
      setSelectedRequest(null);
      qc.invalidateQueries({ queryKey: ["client", "service-requests"] });
      qc.invalidateQueries({ queryKey: ["client", "dashboard"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} />;
  const requests = data?.requests || [];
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

  const stageLabelMap = Object.fromEntries(CLIENT_SERVICE_REQUEST_STAGES.map((s) => [s.key, s.label]));
  const cancellableStages = new Set(["submitted", "under_review", "requirement_discussion"]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service Requests"
        description="Submit security service requirements, request consultations, and track deployment progress from review to go-live."
        actions={
          canClient("client.services.request") ? (
            <Button
              size="sm"
              onClick={() => setShowForm((v) => !v)}
            >
              <ClipboardList className="h-4 w-4" />
              + Request Security Services
            </Button>
          ) : null
        }
      />

      {showForm && (
        <Card className="space-y-4 border-royal/30 bg-royal/5">
          <div className="flex items-center justify-between">
            <CardTitle>New Security Service Request</CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setShowForm(false);
                if (searchParams.has("new")) {
                  searchParams.delete("new");
                  setSearchParams(searchParams, { replace: true });
                }
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {(session?.sites?.length ?? 0) > 0 && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Existing Site (Optional)</label>
              <select
                className="h-10 w-full rounded-md border border-navy/15 bg-white px-3 text-sm"
                value={form.siteId}
                onChange={(e) => setForm({ ...form, siteId: e.target.value })}
              >
                <option value="">New Site / Location</option>
                {(session?.sites || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.city ? `(${s.city})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Company Name *</label>
              <Input
                required
                placeholder="Company / Organization Name"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Contact Person *</label>
              <Input
                required
                placeholder="Full Name"
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Phone Number *</label>
              <Input
                required
                placeholder="+91 98XXXXXXXX"
                value={form.phoneNumber}
                onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Email Address *</label>
              <Input
                required
                type="email"
                placeholder="name@company.com"
                value={form.emailAddress}
                onChange={(e) => setForm({ ...form, emailAddress: e.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Service Type *</label>
              <select
                className="h-10 w-full rounded-md border border-navy/15 bg-white px-3 text-sm"
                value={form.serviceType}
                onChange={(e) => setForm({ ...form, serviceType: e.target.value })}
              >
                <option value="Manned Guarding">Manned Guarding</option>
                <option value="Armed Security">Armed Security</option>
                <option value="Corporate & Executive Protection">Corporate & Executive Protection</option>
                <option value="Industrial & Warehouse Security">Industrial & Warehouse Security</option>
                <option value="Residential & Gated Community Security">Residential & Gated Community Security</option>
                <option value="Event Security Management">Event Security Management</option>
                <option value="Electronic Surveillance & Access Control">Electronic Surveillance & Access Control</option>
                <option value="Integrated Facility & Security Services">Integrated Facility & Security Services</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Industry Type *</label>
              <select
                className="h-10 w-full rounded-md border border-navy/15 bg-white px-3 text-sm"
                value={form.industryType}
                onChange={(e) => setForm({ ...form, industryType: e.target.value })}
              >
                <option value="Corporate & Commercial">Corporate & Commercial</option>
                <option value="Manufacturing & Industrial">Manufacturing & Industrial</option>
                <option value="Logistics & Warehousing">Logistics & Warehousing</option>
                <option value="Healthcare & Hospitals">Healthcare & Hospitals</option>
                <option value="Residential & Townships">Residential & Townships</option>
                <option value="Retail & Hospitality">Retail & Hospitality</option>
                <option value="Banking & Financial Services">Banking & Financial Services</option>
                <option value="Education & Campuses">Education & Campuses</option>
                <option value="Events & Venues">Events & Venues</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-4">
              <label className="mb-1 block text-xs font-semibold text-navy">Complete Service Location *</label>
              <Input
                required
                placeholder="Street address, building / plot number, landmark"
                value={form.serviceLocation}
                onChange={(e) => setForm({ ...form, serviceLocation: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">City *</label>
              <Input
                required
                placeholder="City"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">State *</label>
              <Input
                required
                placeholder="State"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">PIN Code *</label>
              <Input
                required
                placeholder="6-digit PIN"
                value={form.pincode}
                onChange={(e) => setForm({ ...form, pincode: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Shift Requirements *</label>
              <select
                className="h-10 w-full rounded-md border border-navy/15 bg-white px-3 text-sm"
                value={form.shiftRequirements}
                onChange={(e) => setForm({ ...form, shiftRequirements: e.target.value })}
              >
                <option value="24x7 (3 Shifts × 8 Hours)">24x7 (3 Shifts × 8 Hours)</option>
                <option value="24x7 (2 Shifts × 12 Hours)">24x7 (2 Shifts × 12 Hours)</option>
                <option value="Day Shift Only (8–12 Hours)">Day Shift Only (8–12 Hours)</option>
                <option value="Night Shift Only (8–12 Hours)">Night Shift Only (8–12 Hours)</option>
                <option value="Custom / Event Schedule">Custom / Event Schedule</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-navy/10 bg-white p-3 space-y-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
              <input
                type="checkbox"
                checked={form.guardsNotSure}
                onChange={(e) => setForm({ ...form, guardsNotSure: e.target.checked })}
              />
              Not Sure — Need Consultation (our security advisor will recommend optimal manpower after site survey)
            </label>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Required Security Guards</label>
                <Input
                  type="number"
                  min={0}
                  disabled={form.guardsNotSure}
                  value={form.guardsNotSure ? "0" : form.guardsRequired}
                  onChange={(e) => setForm({ ...form, guardsRequired: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Required Supervisors</label>
                <Input
                  type="number"
                  min={0}
                  disabled={form.guardsNotSure}
                  value={form.guardsNotSure ? "0" : form.supervisorsRequired}
                  onChange={(e) => setForm({ ...form, supervisorsRequired: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Expected Start Date *</label>
                <Input
                  required
                  type="date"
                  value={form.expectedStartDate}
                  onChange={(e) => setForm({ ...form, expectedStartDate: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Expected Duration (Months)</label>
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={form.expectedDurationMonths}
                  onChange={(e) => setForm({ ...form, expectedDurationMonths: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-navy">Additional Requirements</label>
            <textarea
              rows={3}
              className="w-full rounded-md border border-navy/15 bg-white p-2.5 text-sm focus:border-royal focus:outline-none"
              placeholder="Specify gate count, patrol coverage, language/uniform preferences, CCTV integration, or compliance needs..."
              value={form.additionalRequirements}
              onChange={(e) => setForm({ ...form, additionalRequirements: e.target.value })}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-navy/15 bg-white px-3 py-2 text-xs font-medium text-navy hover:bg-slate-50">
              <Paperclip className="h-3.5 w-3.5" />
              {uploading ? "Uploading attachment..." : "Supporting Attachments (Optional)"}
              <input
                type="file"
                className="hidden"
                disabled={uploading}
                onChange={(e) => handleAttachmentUpload(e.target.files?.[0] || null)}
              />
            </label>
            {form.supportingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {form.supportingAttachments.map((att, idx) => (
                  <span key={`${att.url}-${idx}`} className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-xs text-navy border border-navy/10">
                    {att.name}
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          supportingAttachments: f.supportingAttachments.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <X className="h-3 w-3 text-slate" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setShowForm(false);
                if (searchParams.has("new")) {
                  searchParams.delete("new");
                  setSearchParams(searchParams, { replace: true });
                }
              }}
            >
              Cancel
            </Button>
            <Button size="sm" disabled={!formValid || createMut.isPending || uploading} onClick={() => createMut.mutate()}>
              {createMut.isPending ? "Submitting..." : "Submit Request"}
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Request ID</th>
              <th className="px-4 py-3">Service Type</th>
              <th className="px-4 py-3">Service Location</th>
              <th className="px-4 py-3">Requested Manpower</th>
              <th className="px-4 py-3">Submitted Date</th>
              <th className="px-4 py-3">Current Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {requests.map((r) => {
              const statusKey = r.customer_status || r.approval_status || "submitted";
              const statusText = stageLabelMap[statusKey] || String(statusKey).replace(/_/g, " ");
              const manpowerText = r.guards_not_sure
                ? "Need Consultation"
                : `${r.guards_required ?? 0} Guards${Number(r.supervisors_required || 0) > 0 ? `, ${r.supervisors_required} Supervisors` : ""}`;
              const canCancel = cancellableStages.has(statusKey) && r.approval_status !== "cancelled";
              return (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{r.request_code}</td>
                  <td className="px-4 py-3 font-medium text-navy">{r.service_type || r.request_type}</td>
                  <td className="px-4 py-3 text-slate">
                    {[r.site_name || r.service_location, r.city].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-navy">{manpowerText}</td>
                  <td className="px-4 py-3 text-xs text-slate">
                    {r.created_at ? new Date(r.created_at).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={statusKey} label={statusText} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => setSelectedRequest(r)}>
                        <Eye className="h-3.5 w-3.5" />
                        View Details
                      </Button>
                      {canCancel && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          disabled={cancelMut.isPending}
                          onClick={async () => {
                            const ok = await confirmAction({
                              title: "Cancel Service Request",
                              description: `Cancel service request ${r.request_code || ""}?`,
                              confirmText: "Cancel Request",
                              variant: "warning",
                            });
                            if (ok) cancelMut.mutate(r.id);
                          }}
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {requests.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate">
                  No service requests submitted yet. Click "+ Request Security Services" to get started.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto space-y-4">
            <div className="flex items-start justify-between border-b border-navy/10 pb-3">
              <div>
                <p className="font-mono text-xs font-semibold text-royal">{selectedRequest.request_code}</p>
                <CardTitle>{selectedRequest.service_type || selectedRequest.request_type}</CardTitle>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setSelectedRequest(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div>
                <p className="text-slate">Company & Contact</p>
                <p className="font-semibold text-navy">{selectedRequest.company_name || session?.client?.name || "—"}</p>
                <p className="text-slate">
                  {selectedRequest.contact_name || "—"} · {selectedRequest.contact_phone || "—"}
                </p>
              </div>
              <div>
                <p className="text-slate">Service Location</p>
                <p className="font-semibold text-navy">{selectedRequest.service_location || selectedRequest.site_name || "—"}</p>
                <p className="text-slate">
                  {[selectedRequest.city, selectedRequest.state, selectedRequest.pincode].filter(Boolean).join(", ") || "—"}
                </p>
              </div>
              <div>
                <p className="text-slate">Manpower & Shift</p>
                <p className="font-semibold text-navy">
                  {selectedRequest.guards_not_sure
                    ? "Not Sure — Need Consultation"
                    : `${selectedRequest.guards_required ?? 0} Guards, ${selectedRequest.supervisors_required ?? 0} Supervisors`}
                </p>
                <p className="text-slate">{selectedRequest.shift_requirements || "—"}</p>
              </div>
              <div>
                <p className="text-slate">Start Date & Duration</p>
                <p className="font-semibold text-navy">{selectedRequest.expected_start_date || selectedRequest.effective_date || "—"}</p>
                <p className="text-slate">
                  {selectedRequest.expected_duration_months ? `${selectedRequest.expected_duration_months} months` : "Standard"}
                </p>
              </div>
            </div>

            {selectedRequest.description && (
              <div className="rounded-lg bg-cloud p-3 text-xs text-navy">
                <p className="font-semibold">Additional Requirements</p>
                <p className="mt-1 whitespace-pre-wrap text-slate">{selectedRequest.description}</p>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate">Service Lifecycle Progress</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {CLIENT_SERVICE_REQUEST_STAGES.map((stage, idx) => {
                  const currentIdx = CLIENT_SERVICE_REQUEST_STAGES.findIndex(
                    (s) => s.key === (selectedRequest.customer_status || "submitted"),
                  );
                  const completed = selectedRequest.customer_status !== "cancelled" && currentIdx >= idx;
                  return (
                    <div
                      key={stage.key}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                        completed ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-navy/10 bg-white text-slate"
                      }`}
                    >
                      <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${completed ? "text-emerald-600" : "text-slate-300"}`} />
                      <span className="font-medium">{stage.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

// ─── Module 12: Replacements ─────────────────────────────────────────────────

export function ClientReplacementsPage() {
  const { selectedClientId, selectedSiteId, session, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [reason, setReason] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "replacements", selectedClientId, selectedSiteId],
    queryFn: () => api<{ replacements: any[] }>(`/client/replacements${buildParams(selectedClientId, selectedSiteId)}`),
    enabled: Boolean(selectedClientId),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api(`/client/replacements${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          siteId: siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id),
          reason,
        }),
      }),
    onSuccess: () => {
      toast.success("Guard replacement request submitted");
      setShowForm(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["client", "replacements"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} />;
  const replacements = data?.replacements || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Replacements"
        description="Request standby or permanent guard replacements and track operations assignment."
        actions={
          canClient("client.replacements.request") ? (
            <Button size="sm" onClick={() => setShowForm((v) => !v)}>
              <RefreshCw className="h-4 w-4" />
              Request Replacement
            </Button>
          ) : null
        }
      />

      {showForm && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Request Guard Replacement</CardTitle>
          <select
            className="h-11 w-full rounded-md border border-navy/15 bg-white px-3 text-sm md:w-72"
            value={siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id || "")}
            onChange={(e) => setSiteId(e.target.value)}
          >
            {(session?.sites || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Input
            placeholder="Reason for replacement (e.g. guard absent at Gate 1, skill mismatch)..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={reason.trim().length < 4 || createMut.isPending} onClick={() => createMut.mutate()}>
              Submit Replacement Request
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Assigned Replacement</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Requested At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {replacements.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium text-navy">{r.site_name}</td>
                <td className="px-4 py-3 text-slate">{r.reason}</td>
                <td className="px-4 py-3">
                  {r.assigned_employee_name ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {r.assigned_employee_name} ({r.assigned_employee_code})
                    </span>
                  ) : (
                    <span className="text-slate">Pending assignment</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-4 py-3 text-xs text-slate">{r.created_at}</td>
              </tr>
            ))}
            {replacements.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate">
                  No replacement requests found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
