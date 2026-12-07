import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ClipboardList, Download, RefreshCw } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";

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

  if (isLoading) return <Skeleton className="h-64 w-full" />;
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
              Export CSV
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
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    siteId: "",
    requestType: "extra_guard",
    priority: "medium",
    effectiveDate: "",
    description: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["client", "service-requests", selectedClientId, selectedSiteId],
    queryFn: () => api<{ requests: any[] }>(`/client/service-requests${buildParams(selectedClientId, selectedSiteId)}`),
    enabled: Boolean(selectedClientId),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api(`/client/service-requests${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          ...form,
          siteId: form.siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id),
        }),
      }),
    onSuccess: () => {
      toast.success("Service request submitted");
      setShowForm(false);
      setForm((f) => ({ ...f, description: "" }));
      qc.invalidateQueries({ queryKey: ["client", "service-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const requests = data?.requests || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service Requests"
        description="Request additional guards, temporary event security, patrol frequency changes, or site services."
        actions={
          canClient("client.services.request") ? (
            <Button size="sm" onClick={() => setShowForm((v) => !v)}>
              <ClipboardList className="h-4 w-4" />
              New Service Request
            </Button>
          ) : null
        }
      />

      {showForm && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Submit Service Request</CardTitle>
          <div className="grid gap-3 md:grid-cols-4">
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={form.siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id || "")}
              onChange={(e) => setForm({ ...form, siteId: e.target.value })}
            >
              {(session?.sites || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={form.requestType}
              onChange={(e) => setForm({ ...form, requestType: e.target.value })}
            >
              <option value="extra_guard">Extra Guard Coverage</option>
              <option value="event_security">Temporary Event Security</option>
              <option value="patrol_upgrade">Patrol Frequency Upgrade</option>
              <option value="equipment_support">Equipment / Access Support</option>
              <option value="other">Other Service Request</option>
            </select>
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent</option>
            </select>
            <Input
              type="date"
              value={form.effectiveDate}
              onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })}
            />
          </div>
          <Input
            placeholder="Describe service requirements..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={form.description.trim().length < 4 || createMut.isPending} onClick={() => createMut.mutate()}>
              Submit Request
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Request ID</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Resolution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {requests.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{r.request_code}</td>
                <td className="px-4 py-3 text-navy">{r.request_type}</td>
                <td className="px-4 py-3 text-slate">{r.site_name || "All Sites"}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={r.priority} />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={r.approval_status} />
                </td>
                <td className="px-4 py-3 text-xs text-slate">{r.resolution || r.description}</td>
              </tr>
            ))}
            {requests.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate">
                  No service requests submitted.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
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

  if (isLoading) return <Skeleton className="h-64 w-full" />;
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
