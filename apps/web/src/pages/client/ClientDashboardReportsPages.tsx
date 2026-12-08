import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertTriangle, BarChart3, Building2, Download, Printer, ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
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

function formatInr(val?: number | null) {
  return `₹${Number(val || 0).toLocaleString("en-IN")}`;
}

// ─── Module 01: Client Dashboard ─────────────────────────────────────────────

export function ClientDashboardPage() {
  const { selectedClientId, selectedSiteId, canClient, session } = useClientPortal();

  const { data, isLoading } = useQuery({
    queryKey: ["client", "dashboard", selectedClientId, selectedSiteId],
    queryFn: () =>
      api<{ metrics: any; attendanceTrend: any[]; recentIncidents: any[]; isProspect?: boolean; recentServiceRequests?: any[] }>(
        `/client/dashboard${buildParams(selectedClientId, selectedSiteId)}`,
      ),
    enabled: Boolean(session),
  });

  if (isLoading) return <Skeleton className="h-72 w-full" />;
  const m = data?.metrics || {};
  const trend = data?.attendanceTrend || [];
  const incidents = data?.recentIncidents || [];
  const isProspect = Boolean(session?.isProspect || data?.isProspect);
  const recentRequests = data?.recentServiceRequests || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${session?.client?.display_name || session?.client?.name || session?.userProfile?.fullName || "Client Portal"}`}
        description={
          isProspect
            ? "Submit security service requirements, track consultation & site survey progress, and review proposals."
            : "Real-time security coverage, attendance compliance, active incidents, and commercial overview."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {canClient("client.services.request") && (
              <Link to="/app/client/service-requests?new=1">
                <Button size="sm">+ Request Security Services</Button>
              </Link>
            )}
            {!isProspect && (
              <Link to="/app/client/dashboard/live">
                <Button size="sm" variant="outline">
                  <Activity className="h-4 w-4" />
                  Live Operations
                </Button>
              </Link>
            )}
            {canClient("client.incidents.create") && (
              <Link to="/app/client/incidents">
                <Button size="sm" variant="danger">
                  <AlertTriangle className="h-4 w-4" />
                  Report Incident
                </Button>
              </Link>
            )}
          </div>
        }
      />

      {isProspect && (
        <Card className="border-royal/25 bg-gradient-to-r from-navy to-slate-900 text-white">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-gold">Prospect Account</p>
              <h2 className="font-display text-lg font-bold">Ready to deploy trained security personnel at your site?</h2>
              <p className="text-xs text-slate-300">
                Submit your security service requirements. Our sales & operations team will review, schedule a site survey, and share a formal quotation.
              </p>
            </div>
            <Link to="/app/client/deployment-requests?new=1" className="shrink-0">
              <Button size="sm" className="bg-gold text-navy hover:bg-gold/90">
                Request Security Services
              </Button>
            </Link>
          </div>
          {recentRequests.length > 0 && (
            <div className="mt-4 border-t border-white/10 pt-3">
              <p className="mb-2 text-xs font-semibold text-slate-300">Recent Service Requests</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {recentRequests.slice(0, 3).map((sr: any) => (
                  <Link
                    key={sr.id}
                    to="/app/client/service-requests"
                    className="rounded-lg border border-white/15 bg-white/5 p-2.5 text-xs transition hover:bg-white/10"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-gold">{sr.request_code}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] capitalize">
                        {String(sr.customer_status || sr.approval_status || "submitted").replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 truncate font-medium text-white">{sr.service_type || sr.request_type}</p>
                    <p className="truncate text-[11px] text-slate-300">{sr.city || sr.service_location || "Location pending"}</p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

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
                  <Bar dataKey="present" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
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

  if (isLoading) return <Skeleton className="h-64 w-full" />;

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

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const rows = data?.rows || [];
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  const history = data?.exportHistory || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Generate operational, workforce, attendance, and billing reports with CSV/PDF export."
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => { exportMut.mutate("pdf"); window.print(); }}>
              <Printer className="h-4 w-4" />
              Print / PDF
            </Button>
            <Button size="sm" onClick={downloadCsv}>
              <Download className="h-4 w-4" />
              Export CSV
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
