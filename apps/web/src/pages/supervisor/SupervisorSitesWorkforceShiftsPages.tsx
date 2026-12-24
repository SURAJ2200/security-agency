import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CheckCircle2, Clock, MapPin, Moon, Phone, Plus, Users, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  createEmptyShiftGroup,
  DynamicShiftBuilder,
  type ShiftBuilderEmployee,
  type ShiftGroupDraft,
} from "@/components/admin/DynamicShiftBuilder";
import { useSupervisorPortal } from "@/components/layout/SupervisorLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useSubmissionLock } from "@/lib/submission-lock";
import { translateSupStatus } from "@/lib/supervisor-i18n";
import { todayIST } from "@/lib/utils";

// ─── MODULE 02: ASSIGNED SITES LIST ───────────────────────────────────────────

export function SupervisorSitesPage() {
  const { lang, t } = useSupervisorPortal();
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor", "sites"],
    queryFn: () => api<{ sites: any[] }>("/supervisor/sites"),
  });

  if (isLoading) return <ListSkeleton rows={4} />;
  const sites = (data?.sites || []).filter(
    (s) =>
      !search.trim() ||
      String(s.name).toLowerCase().includes(search.toLowerCase()) ||
      String(s.client_name).toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{lang === "hi" ? "आवंटित साइटें" : "Assigned Sites"}</h1>
          <p className="text-xs text-slate">
            {lang === "hi" ? "केवल आपके खाते को आवंटित सुरक्षा साइटें" : "Security sites scoped to your supervisor assignment"}
          </p>
        </div>
        <Input
          className="max-w-xs"
          placeholder={lang === "hi" ? "साइट या क्लाइंट खोजें..." : "Search site or client..."}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {sites.length === 0 ? (
        <Card className="p-8 text-center">
          <MapPin className="mx-auto h-9 w-9 text-royal" />
          <p className="mt-2 font-semibold">{t.noAssignedSitesTitle}</p>
          <p className="mt-1 text-sm text-slate">{t.noAssignedSitesBody}</p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sites.map((s) => (
            <Card key={s.id} className="flex flex-col justify-between space-y-4 p-4">
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs text-slate">{s.site_code || s.id.slice(0, 8)}</span>
                    <h2 className="text-base font-bold text-navy dark:text-white">{s.name}</h2>
                    <p className="text-xs font-medium text-royal">{s.client_name}</p>
                  </div>
                  <Badge variant={s.status === "active" ? "success" : "default"}>{translateSupStatus(s.status, lang)}</Badge>
                </div>
                <p className="text-xs text-slate">
                  {s.address}, {s.city}, {s.state}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg bg-cloud p-2.5 text-center text-xs dark:bg-slate-800">
                <div>
                  <p className="text-slate">Coverage</p>
                  <p className="font-bold text-royal">{s.coverage_percentage}%</p>
                </div>
                <div>
                  <p className="text-slate">On Duty</p>
                  <p className="font-bold text-emerald-700">
                    {s.on_duty_workforce}/{s.assigned_workforce}
                  </p>
                </div>
                <div>
                  <p className="text-slate">Uncovered</p>
                  <p className={`font-bold ${s.uncovered_shifts > 0 ? "text-red-600" : ""}`}>{s.uncovered_shifts}</p>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate">
                <span>Inspection: {translateSupStatus(s.inspection_status, lang)}</span>
                <span>Open incidents: {s.open_incidents}</span>
              </div>

              <Link to={`/app/supervisor/sites/${s.id}`}>
                <Button className="w-full" size="sm">
                  Open Site Command View →
                </Button>
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── MODULE 02B: SITE DETAIL WITH 8 TABS & ISSUE REPORTING ────────────────────

export function SupervisorSiteDetailPage() {
  const { siteId } = useParams<{ siteId: string }>();
  const { lang, canSup } = useSupervisorPortal();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [tab, setTab] = useState<
    "overview" | "workforce" | "shifts" | "attendance" | "patrols" | "inspections" | "incidents" | "reports"
  >("overview");
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueType, setIssueType] = useState("insufficient_manpower");
  const [issuePriority, setIssuePriority] = useState("medium");
  const [issueDesc, setIssueDesc] = useState("");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["supervisor", "site-detail", siteId],
    queryFn: () => api<any>(`/supervisor/sites/${siteId}`),
    enabled: Boolean(siteId),
  });

  const issueMut = useMutation({
    mutationFn: () =>
      api(`/supervisor/sites/${siteId}/issues`, {
        method: "POST",
        json: { issueType, priority: issuePriority, description: issueDesc },
      }),
    onSuccess: () => {
      toast.success("Site issue reported to Operations");
      setIssueOpen(false);
      setIssueDesc("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "site-detail", siteId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  if (isError || !data?.site) {
    return (
      <Card className="p-8 text-center">
        <p className="font-semibold text-red-600">Site unavailable or outside assigned supervisor scope.</p>
        <Button className="mt-3" variant="outline" onClick={() => navigate("/app/supervisor/sites")}>
          Back to Assigned Sites
        </Button>
      </Card>
    );
  }

  const s = data.site;
  const mapHref =
    s.latitude && s.longitude
      ? `https://www.google.com/maps/search/?api=1&query=${s.latitude},${s.longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.name} ${s.address}`)}`;

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "workforce", label: `Workforce (${data.workforce.length})` },
    { id: "shifts", label: `Duty Shifts (${data.shifts.length})` },
    { id: "attendance", label: `Attendance (${data.attendance.length})` },
    { id: "patrols", label: `Patrols (${data.patrols.logs.length})` },
    { id: "inspections", label: `Inspections (${data.inspections.length})` },
    { id: "incidents", label: `Incidents (${data.incidents.length})` },
    { id: "reports", label: `Daily Reports (${data.dailyReports.length})` },
  ] as const;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/app/supervisor/sites" className="text-xs font-semibold text-royal hover:underline">
            ← Assigned Sites
          </Link>
          <h1 className="mt-1 font-display text-2xl font-bold">{s.name}</h1>
          <p className="text-xs text-slate">
            {s.client_name} · {s.address}, {s.city}, {s.state}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a href={mapHref} target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline">
              <MapPin className="h-3.5 w-3.5" /> Open Map
            </Button>
          </a>
          {s.site_contact_phone && (
            <a href={`tel:${s.site_contact_phone}`}>
              <Button size="sm" variant="outline">
                <Phone className="h-3.5 w-3.5" /> Call Site Contact
              </Button>
            </a>
          )}
          <Link to="/app/supervisor/operations?tab=inspections">
            <Button size="sm" variant="outline">Conduct Inspection</Button>
          </Link>
          <Link to="/app/supervisor/incidents">
            <Button size="sm" variant="danger">Report Incident</Button>
          </Link>
          {canSup("supervisor.sites.report_issue") && (
            <Button size="sm" onClick={() => setIssueOpen((v) => !v)}>
              Report Site Issue
            </Button>
          )}
        </div>
      </div>

      {issueOpen && (
        <Card className="space-y-3 border-royal/30 p-4">
          <h2 className="text-sm font-bold">Report Operational Issue to Operations Desk</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <select
              value={issueType}
              onChange={(e) => setIssueType(e.target.value)}
              className="h-10 rounded-md border px-3 text-sm"
            >
              <option value="insufficient_manpower">Insufficient manpower</option>
              <option value="equipment_shortage">Equipment shortage</option>
              <option value="uniform_issue">Uniform issues</option>
              <option value="site_access_problem">Site access problem</option>
              <option value="security_concern">Security concern</option>
              <option value="duty_requirement_change">Duty requirement change</option>
              <option value="other">Other operational issue</option>
            </select>
            <select
              value={issuePriority}
              onChange={(e) => setIssuePriority(e.target.value)}
              className="h-10 rounded-md border px-3 text-sm"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="critical">Critical Priority</option>
            </select>
          </div>
          <Textarea
            placeholder="Describe manpower shortfall, equipment requirement, or operational concern..."
            value={issueDesc}
            onChange={(e) => setIssueDesc(e.target.value)}
          />
          <div className="flex gap-2">
            <Button disabled={issueDesc.trim().length < 5 || issueMut.isPending} onClick={() => issueMut.mutate()}>
              Submit to Operations
            </Button>
            <Button variant="outline" onClick={() => setIssueOpen(false)}>Cancel</Button>
          </div>
        </Card>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-navy/10 pb-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === item.id ? "bg-royal text-white" : "bg-white text-navy hover:bg-cloud dark:bg-slate-900 dark:text-slate-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-4 text-sm">
            <h3 className="font-bold">Site Security Profile</h3>
            <p><strong>Required Guards:</strong> {s.required_guards || 0} · <strong>Supervisors:</strong> {s.required_supervisors || 0}</p>
            <p><strong>Geofence Radius:</strong> {s.geofence_radius_m || 200}m</p>
            <p><strong>Primary Contact:</strong> {s.site_contact_name || "N/A"} {s.site_contact_phone ? `(${s.site_contact_phone})` : ""}</p>
            <p><strong>Emergency Contacts:</strong> {s.emergency_contacts || "India 112 / Control Desk"}</p>
            <div>
              <strong>Post & Duty Instructions:</strong>
              <p className="mt-1 rounded bg-cloud p-2.5 text-xs dark:bg-slate-800">{s.security_instructions || "Follow standard security post order."}</p>
            </div>
          </Card>

          <Card className="space-y-3 p-4 text-sm">
            <h3 className="font-bold">Equipment & Reported Site Issues</h3>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase text-slate">Issued Equipment at Site</p>
              {data.equipmentRequirements.length === 0 ? (
                <p className="text-xs text-slate">No inventory assignments recorded for guards at this site.</p>
              ) : (
                data.equipmentRequirements.map((eq: any) => (
                  <p key={eq.name} className="text-xs">{eq.name} ({eq.category}) — {eq.issued_count} issued</p>
                ))
              )}
            </div>
            <div className="space-y-1.5 pt-2">
              <p className="text-xs font-semibold uppercase text-slate">Recent Operational Issue Reports</p>
              {data.issues.length === 0 ? (
                <p className="text-xs text-slate">No open operational issues.</p>
              ) : (
                data.issues.map((iss: any) => (
                  <div key={iss.id} className="rounded border border-navy/10 p-2 text-xs">
                    <div className="flex justify-between font-bold">
                      <span>{iss.issue_code} · {iss.issue_type.replace(/_/g, " ")}</span>
                      <Badge>{iss.status}</Badge>
                    </div>
                    <p className="mt-0.5 text-slate">{iss.description}</p>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === "workforce" && (
        <Card className="overflow-x-auto p-4">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs uppercase text-slate">
              <tr><th className="py-2">Code</th><th>Guard</th><th>Designation</th><th>Shift</th><th>Verification</th><th>Training</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.workforce.map((w: any) => (
                <tr key={w.id}>
                  <td className="py-2 font-mono text-xs">{w.employee_code}</td>
                  <td className="font-semibold">{w.full_name}</td>
                  <td>{w.designation}</td>
                  <td>{w.shift_start && w.shift_end ? `${w.shift_start}–${w.shift_end}` : w.pending_shift_assignment ? "Pending Shift" : "Unscheduled"}</td>
                  <td><Badge>{w.verification_status}</Badge></td>
                  <td><Badge>{w.training_status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "shifts" && (
        <Card className="overflow-x-auto p-4">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs uppercase text-slate">
              <tr><th className="py-2">Date</th><th>Timing</th><th>Guard</th><th>Status</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.shifts.map((sh: any) => (
                <tr key={sh.id}>
                  <td className="py-2">{sh.shift_date}</td>
                  <td>{sh.start_time}–{sh.end_time}</td>
                  <td>{sh.employee_name || <span className="text-red-600 font-semibold">Uncovered</span>}</td>
                  <td><Badge>{translateSupStatus(sh.status, lang)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "attendance" && (
        <Card className="overflow-x-auto p-4">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs uppercase text-slate">
              <tr><th className="py-2">Guard</th><th>Type</th><th>Recorded</th><th>Verification</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.attendance.map((a: any) => (
                <tr key={a.id}>
                  <td className="py-2 font-semibold">{a.full_name}</td>
                  <td>{a.type}</td>
                  <td className="font-mono text-xs">{a.recorded_at}</td>
                  <td><Badge>{translateSupStatus(a.validation_status, lang)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "patrols" && (
        <Card className="space-y-3 p-4 text-sm">
          <p className="font-bold">Checkpoints ({data.patrols.checkpoints.length}) & Recent Scans</p>
          <div className="divide-y">
            {data.patrols.logs.map((l: any) => (
              <div key={l.id} className="flex justify-between py-2">
                <span>#{l.checkpoint_name} · {l.employee_name}</span>
                <span className="font-mono text-xs text-slate">{l.scanned_at}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "inspections" && (
        <Card className="space-y-2 p-4 text-sm">
          {data.inspections.map((i: any) => (
            <div key={i.id} className="rounded border p-3">
              <div className="flex justify-between font-semibold">
                <span>{i.inspection_code || i.id} ({i.inspection_date || i.created_at.slice(0, 10)})</span>
                <Badge>{i.overall_result || "submitted"}</Badge>
              </div>
              <p className="mt-1 text-xs text-slate">{i.findings}</p>
            </div>
          ))}
        </Card>
      )}

      {tab === "incidents" && (
        <Card className="space-y-2 p-4 text-sm">
          {data.incidents.map((inc: any) => (
            <div key={inc.id} className="rounded border p-3">
              <div className="flex justify-between font-semibold">
                <span>{inc.incident_code} · {inc.category}</span>
                <Badge variant={inc.is_emergency ? "danger" : "default"}>{inc.status}</Badge>
              </div>
              <p className="mt-1 text-xs text-slate">{inc.description}</p>
            </div>
          ))}
        </Card>
      )}

      {tab === "reports" && (
        <Card className="space-y-2 p-4 text-sm">
          {data.dailyReports.map((r: any) => (
            <div key={r.id} className="flex justify-between rounded border p-3">
              <span>{r.report_code} · {r.report_date}</span>
              <Badge>{translateSupStatus(r.status, lang)}</Badge>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

// ─── MODULE 03: MY WORKFORCE & OBSERVATIONS ───────────────────────────────────

export function SupervisorWorkforcePage() {
  const { selectedSiteId, lang, canSup } = useSupervisorPortal();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [obsCategory, setObsCategory] = useState("punctuality");
  const [obsSeverity, setObsSeverity] = useState("info");
  const [obsDesc, setObsDesc] = useState("");
  const [obsSiteId, setObsSiteId] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor", "workforce", selectedSiteId, statusFilter, search, page, pageSize],
    queryFn: () =>
      api<{
        workforce: any[];
        pagination?: { total: number; page: number; pageSize: number; totalPages: number; hasMore: boolean };
      }>(
        `/supervisor/workforce?siteId=${encodeURIComponent(selectedSiteId)}&status=${encodeURIComponent(statusFilter)}&search=${encodeURIComponent(search.trim())}&page=${page}&pageSize=${pageSize}`,
      ),
  });

  const { data: detailData } = useQuery({
    queryKey: ["supervisor", "workforce-detail", selectedEmpId],
    queryFn: () => api<any>(`/supervisor/workforce/${selectedEmpId}`),
    enabled: Boolean(selectedEmpId),
  });

  const obsMut = useMutation({
    mutationFn: () =>
      api(`/supervisor/workforce/${selectedEmpId}/observations`, {
        method: "POST",
        json: {
          siteId: obsSiteId || detailData?.currentAssignments?.[0]?.site_id,
          category: obsCategory,
          observationDate: todayIST(),
          severity: obsSeverity,
          description: obsDesc,
          escalateToOps: obsSeverity === "serious",
        },
      }),
    onSuccess: () => {
      toast.success("Operational observation recorded");
      setObsDesc("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "workforce-detail", selectedEmpId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;

  const list = data?.workforce || [];
  const paginationMeta = data?.pagination;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{lang === "hi" ? "मेरा स्टाफ" : "My Assigned Workforce"}</h1>
          <p className="text-xs text-slate">Operational deployment profiles only (payroll, bank & confidential docs excluded)</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input className="w-56" placeholder="Search name or ID..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="h-10 rounded-md border px-3 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="on_duty">On Duty</option>
            <option value="upcoming">Upcoming Shift</option>
            <option value="awaiting_checkin">Awaiting Check-in</option>
            <option value="awaiting_checkout">Awaiting Checkout</option>
            <option value="off_duty">Off Duty</option>
            <option value="verified">Verified</option>
            <option value="absent">Absent</option>
            <option value="on_leave">On Leave</option>
          </select>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={selectedEmpId ? "lg:col-span-7" : "lg:col-span-12"}>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-cloud text-xs uppercase text-slate dark:bg-slate-800">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Site & Shift</th>
                  <th className="px-4 py-3">Duty Status</th>
                  <th className="px-4 py-3">Verification / Training</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.map((w) => (
                  <tr key={`${w.id}-${w.site_id}`}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{w.full_name}</p>
                      <p className="font-mono text-xs text-slate">
                        {w.employee_code} · {w.designation}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold">{w.site_name}</p>
                      <p className="text-slate">
                        {w.shift_start && w.shift_end
                          ? `${w.shift_start}–${w.shift_end}${w.is_overnight ? " (Overnight)" : ""}`
                          : w.pending_shift_assignment
                            ? "Pending Shift Assignment"
                            : "Unscheduled"}
                      </p>
                      {w.active_shift_name && <p className="text-[11px] text-slate">{w.active_shift_name}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={w.duty_status === "on_duty" || w.operational_status === "verified" ? "success" : w.duty_status === "on_leave" || w.operational_status === "late" || w.operational_status === "missing_checkout" ? "warning" : "default"}>
                        {w.operational_label || translateSupStatus(w.duty_status, lang)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="mr-1 rounded bg-cloud px-1.5 py-0.5">{w.verification_status}</span>
                      <span className="rounded bg-cloud px-1.5 py-0.5">{w.training_status}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => setSelectedEmpId(w.id)}>
                          Profile
                        </Button>
                        {w.phone && (
                          <a href={`tel:${w.phone}`} className="inline-flex h-8 items-center rounded border px-2 text-xs font-semibold hover:bg-cloud">
                            Call
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {list.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate">
                      <Users className="mx-auto mb-2 h-6 w-6" />
                      No workforce assigned for selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {paginationMeta && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-slate-50 px-4 py-2.5 text-xs text-slate">
                <span>
                  Showing {paginationMeta.total === 0 ? 0 : (paginationMeta.page - 1) * paginationMeta.pageSize + 1}–{Math.min(paginationMeta.total, paginationMeta.page * paginationMeta.pageSize)} of {paginationMeta.total}
                </span>
                <div className="flex items-center gap-2">
                  <select className="h-7 rounded border bg-white px-1.5 text-xs" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>
                    {[10, 25, 50, 100].map((sz) => <option key={sz} value={sz}>{sz} / page</option>)}
                  </select>
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
                  <Button size="sm" variant="outline" disabled={!paginationMeta.hasMore} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </Card>
        </div>

        {selectedEmpId && detailData?.employee && (
          <Card className="space-y-4 p-4 lg:col-span-5">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold">{detailData.employee.full_name}</h2>
                <p className="text-xs text-slate">
                  {detailData.employee.designation} · {detailData.employee.employee_code}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedEmpId(null)} className="rounded p-1 hover:bg-cloud">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded bg-cloud p-2.5 dark:bg-slate-800">
                <span className="text-slate">Verification:</span>{" "}
                <strong>{detailData.employee.verification_status}</strong>
              </div>
              <div className="rounded bg-cloud p-2.5 dark:bg-slate-800">
                <span className="text-slate">Training:</span>{" "}
                <strong>{detailData.employee.training_status}</strong>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link to="/app/supervisor/duty-shifts"><Button size="sm" variant="outline">View Duty</Button></Link>
              <Link to="/app/supervisor/attendance"><Button size="sm" variant="outline">Attendance</Button></Link>
              <Link to="/app/supervisor/operations?tab=tasks"><Button size="sm" variant="outline">Assign Task</Button></Link>
              <Link to="/app/supervisor/replacements"><Button size="sm" variant="outline">Replacement</Button></Link>
            </div>

            {canSup("supervisor.workforce.observe") && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-bold uppercase text-slate">Record Workforce Observation</p>
                <div className="grid grid-cols-2 gap-2">
                  <select value={obsCategory} onChange={(e) => setObsCategory(e.target.value)} className="h-9 rounded border px-2 text-xs">
                    <option value="punctuality">Punctuality</option>
                    <option value="uniform_compliance">Uniform Compliance</option>
                    <option value="duty_performance">Duty Performance</option>
                    <option value="equipment_issue">Equipment Issue</option>
                    <option value="training_requirement">Training Requirement</option>
                    <option value="site_conduct">Site Conduct</option>
                  </select>
                  <select value={obsSeverity} onChange={(e) => setObsSeverity(e.target.value)} className="h-9 rounded border px-2 text-xs">
                    <option value="info">Info</option>
                    <option value="minor">Minor Concern</option>
                    <option value="serious">Serious (Escalate to Ops/HR)</option>
                  </select>
                </div>
                {detailData.currentAssignments?.length > 1 && (
                  <select value={obsSiteId} onChange={(e) => setObsSiteId(e.target.value)} className="h-9 w-full rounded border px-2 text-xs">
                    {detailData.currentAssignments.map((a: any) => (
                      <option key={a.site_id} value={a.site_id}>{a.site_name}</option>
                    ))}
                  </select>
                )}
                <Textarea
                  placeholder="Record factual operational observation..."
                  value={obsDesc}
                  onChange={(e) => setObsDesc(e.target.value)}
                />
                <Button size="sm" disabled={obsDesc.trim().length < 5 || obsMut.isPending} onClick={() => obsMut.mutate()}>
                  Save Observation
                </Button>
              </div>
            )}

            <div className="space-y-1.5 border-t pt-3 text-xs">
              <p className="font-bold uppercase text-slate">Recent Observations ({detailData.observations.length})</p>
              {detailData.observations.map((o: any) => (
                <div key={o.id} className="rounded bg-cloud p-2 dark:bg-slate-800">
                  <div className="flex justify-between font-semibold">
                    <span>{o.category}</span>
                    <Badge variant={o.severity === "serious" ? "danger" : "default"}>{o.severity}</Badge>
                  </div>
                  <p className="mt-0.5 text-slate">{o.description}</p>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

// ─── MODULE 04: DUTY SHIFTS & ROSTERS ─────────────────────────────────────────

export function SupervisorDutyShiftsPage() {
  const { session, selectedSiteId, lang, canSup } = useSupervisorPortal();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const { locked: savingBulk, run: runBulkSave } = useSubmissionLock();

  const [viewMode, setViewMode] = useState<"daily" | "weekly" | "monthly" | "site" | "shift">("weekly");
  const [showAssignForm, setShowAssignForm] = useState(searchParams.get("assign") === "1");
  const [assignSiteId, setAssignSiteId] = useState(
    selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id || "",
  );
  const [groups, setGroups] = useState<ShiftGroupDraft[]>([]);
  const bulkKeyRef = useRef<string>(crypto.randomUUID());

  const [editShift, setEditShift] = useState<any | null>(null);
  const [editName, setEditName] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");

  const [targetShift, setTargetShift] = useState<any | null>(null);
  const [changeType, setChangeType] = useState("shift_change");
  const [reqReason, setReqReason] = useState("");
  const [newEmpId, setNewEmpId] = useState("");
  const [reqStart, setReqStart] = useState("");
  const [reqEnd, setReqEnd] = useState("");

  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [weekEnd] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));

  useEffect(() => {
    if (selectedSiteId !== "all") {
      setAssignSiteId(selectedSiteId);
    } else if (!assignSiteId && session?.sites?.[0]?.id) {
      setAssignSiteId(session.sites[0].id);
    }
  }, [selectedSiteId, session?.sites, assignSiteId]);

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor", "shifts", selectedSiteId],
    queryFn: () =>
      api<{ shifts: any[]; pendingGuards?: any[]; changeRequests: any[] }>(
        `/supervisor/shifts?siteId=${encodeURIComponent(selectedSiteId)}`,
      ),
  });

  const eligibleGuardsQuery = useQuery({
    queryKey: ["supervisor", "shifts-eligible", assignSiteId],
    enabled: showAssignForm && Boolean(assignSiteId),
    queryFn: () =>
      api<{ employees: Array<ShiftBuilderEmployee & { contract_id?: string; contract_start?: string; contract_end?: string; dep_start?: string; dep_end?: string }> }>(
        `/supervisor/shifts/eligible?siteId=${encodeURIComponent(assignSiteId)}`,
      ),
  });

  const eligibleGuards = eligibleGuardsQuery.data?.employees ?? [];
  const activeContractBounds = useMemo(() => {
    const first = eligibleGuards[0];
    const min = first?.contract_start ? String(first.contract_start).slice(0, 10) : today;
    const max = first?.contract_end ? String(first.contract_end).slice(0, 10) : weekEnd;
    const defStart = min > today ? min : today <= max ? today : min;
    return { contractId: first?.contract_id || "", min, max, defStart };
  }, [eligibleGuards, today, weekEnd]);

  useEffect(() => {
    if (showAssignForm && groups.length === 0) {
      setGroups([createEmptyShiftGroup(activeContractBounds.defStart || today, activeContractBounds.max || weekEnd, "06:00", "14:00")]);
    }
  }, [showAssignForm, groups.length, activeContractBounds, today, weekEnd]);

  useEffect(() => {
    bulkKeyRef.current = crypto.randomUUID();
  }, [assignSiteId, groups]);

  async function saveSupervisorShifts() {
    await runBulkSave(async () => {
      try {
        const res = await api<any>("/supervisor/shifts/bulk", {
          method: "POST",
          json: {
            siteId: assignSiteId,
            contractId: activeContractBounds.contractId || undefined,
            idempotencyKey: bulkKeyRef.current,
            groups: groups.map((g) => ({
              name: g.name,
              startTime: g.startTime,
              endTime: g.endTime,
              effectiveStart: g.effectiveStart,
              effectiveEnd: g.effectiveEnd,
              recurring: g.recurring,
              workingDays: g.workingDays,
              breakMinutes: g.breakMinutes,
              instructions: g.instructions,
              employeeIds: g.employeeIds,
            })),
          },
        });
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["supervisor", "shifts"] }),
          qc.invalidateQueries({ queryKey: ["supervisor", "workforce"] }),
          qc.invalidateQueries({ queryKey: ["supervisor", "dashboard"] }),
          qc.invalidateQueries({ queryKey: ["roster-shifts"] }),
        ]);
        toast.success(`Saved ${res.shiftIds?.length || 0} shift(s) and notified guards`);
        setShowAssignForm(false);
        setGroups([]);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to save shifts");
      }
    });
  }

  const editShiftMut = useMutation({
    mutationFn: () =>
      api(`/supervisor/shifts/${editShift.id}`, {
        method: "PATCH",
        json: { name: editName, startTime: editStart, endTime: editEnd },
      }),
    onSuccess: () => {
      toast.success("Guard shift updated");
      setEditShift(null);
      void qc.invalidateQueries({ queryKey: ["supervisor", "shifts"] });
      void qc.invalidateQueries({ queryKey: ["roster-shifts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelShiftMut = useMutation({
    mutationFn: (shiftId: string) => api(`/supervisor/shifts/${shiftId}/cancel`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Shift cancelled");
      void qc.invalidateQueries({ queryKey: ["supervisor", "shifts"] });
      void qc.invalidateQueries({ queryKey: ["roster-shifts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { data: wfData } = useQuery({
    queryKey: ["supervisor", "workforce-for-shifts", selectedSiteId],
    queryFn: () => api<{ workforce: any[] }>(`/supervisor/workforce?siteId=${encodeURIComponent(selectedSiteId)}`),
    enabled: Boolean(targetShift),
  });

  const changeMut = useMutation({
    mutationFn: () =>
      api("/supervisor/shift-change-requests", {
        method: "POST",
        json: {
          siteId: targetShift.site_id,
          shiftId: targetShift.id,
          employeeId: targetShift.employee_id,
          newEmployeeId: newEmpId || null,
          changeType,
          effectiveDate: targetShift.shift_date,
          requestedStartTime: reqStart || null,
          requestedEndTime: reqEnd || null,
          reason: reqReason,
        },
      }),
    onSuccess: () => {
      toast.success("Shift change request submitted to Operations");
      setTargetShift(null);
      setReqReason("");
      setNewEmpId("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "shifts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const allShifts = data?.shifts || [];
  const pendingGuards = data?.pendingGuards || [];

  const filteredShifts = allShifts.filter((sh) => {
    if (viewMode === "daily") return sh.shift_date === today;
    if (viewMode === "weekly") return sh.shift_date >= today && sh.shift_date <= weekEnd;
    return true;
  });

  const todayShifts = allShifts.filter((sh) => sh.shift_date === today);
  const checkedInCount = todayShifts.filter((sh) => sh.latest_att_type === "check_in").length;
  const uncoveredCount = todayShifts.filter((sh) => sh.uncovered === 1).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{lang === "hi" ? "ड्यूटी शिफ्ट व रोस्टर" : "Duty Shifts & Roster"}</h1>
          <p className="text-xs text-slate">Manage duty shifts for guards assigned under your supervision ({session?.sites?.length || 0} sites)</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {canSup("supervisor.rosters.create") && (
            <Button size="sm" onClick={() => setShowAssignForm((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> {showAssignForm ? "Close Shift Form" : "Assign Duty Shifts"}
            </Button>
          )}
          {(["daily", "weekly", "monthly", "site", "shift"] as const).map((v) => (
            <Button key={v} size="sm" variant={viewMode === v ? "default" : "outline"} onClick={() => setViewMode(v)}>
              {v.charAt(0).toUpperCase() + v.slice(1)}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card className="p-4"><p className="text-xs text-slate">Today Shifts</p><p className="mt-1 text-2xl font-bold">{todayShifts.length}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate">Checked In</p><p className="mt-1 text-2xl font-bold text-emerald-700">{checkedInCount}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate">Pending Shift Assignment</p><p className="mt-1 text-2xl font-bold text-amber-600">{pendingGuards.length}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate">Uncovered</p><p className="mt-1 text-2xl font-bold text-red-600">{uncoveredCount}</p></Card>
      </div>

      {showAssignForm && (
        <Card className="space-y-4 border-royal/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <h2 className="text-base font-bold text-navy">Assign Multiple Duty Shifts (My Guards)</h2>
              <p className="text-xs text-slate">Create one or more independent shift groups for guards assigned under you at the selected site.</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                className="h-9 rounded-lg border px-2.5 text-sm"
                value={assignSiteId}
                onChange={(e) => {
                  setAssignSiteId(e.target.value);
                  setGroups([]);
                }}
              >
                {(session?.sites || []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.client_name})</option>
                ))}
              </select>
              <Button variant="ghost" size="icon" onClick={() => setShowAssignForm(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {assignSiteId && groups.length > 0 && (
            <>
              <DynamicShiftBuilder
                groups={groups}
                onChange={setGroups}
                guards={eligibleGuards}
                supervisors={[]}
                allowSupervisorScheduling={false}
                minDate={activeContractBounds.min}
                maxDate={activeContractBounds.max}
                defaultStart={activeContractBounds.defStart || today}
                defaultEnd={activeContractBounds.max || weekEnd}
              />
              <div className="flex justify-end gap-2 border-t pt-3">
                <Button variant="outline" onClick={() => setShowAssignForm(false)}>Cancel</Button>
                <Button disabled={savingBulk} isLoading={savingBulk} onClick={saveSupervisorShifts}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Save All Shifts & Notify
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      {pendingGuards.length > 0 && (
        <Card className="space-y-2 border-amber-200 bg-amber-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-amber-900">
              Guards Pending Shift Assignment ({pendingGuards.length})
            </p>
            {canSup("supervisor.rosters.create") && (
              <Button size="sm" onClick={() => setShowAssignForm(true)}>
                Assign Shifts Now
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {pendingGuards.map((pg: any) => (
              <span key={pg.id} className="rounded-full border border-amber-300 bg-white px-2.5 py-1 font-medium text-navy">
                {pg.full_name} ({pg.employee_code}) · {pg.site_name}
              </span>
            ))}
          </div>
        </Card>
      )}

      {editShift && (
        <Card className="space-y-3 border-royal/40 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">
              Edit Future Guard Shift — {editShift.employee_name} ({editShift.shift_date})
            </h2>
            <button type="button" onClick={() => setEditShift(null)}><X className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Shift Name" />
            <Input type="time" value={editStart} onChange={(e) => setEditStart(e.target.value)} />
            <Input type="time" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditShift(null)}>Cancel</Button>
            <Button size="sm" disabled={editShiftMut.isPending} onClick={() => editShiftMut.mutate()}>Save Shift</Button>
          </div>
        </Card>
      )}

      {targetShift && (
        <Card className="space-y-3 border-royal/40 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">
              Request Shift Change — {targetShift.site_name} ({targetShift.shift_date} · {targetShift.start_time}–{targetShift.end_time})
            </h2>
            <button type="button" onClick={() => setTargetShift(null)}><X className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <select value={changeType} onChange={(e) => setChangeType(e.target.value)} className="h-10 rounded border px-2 text-sm">
              <option value="shift_change">Employee Shift Change</option>
              <option value="timing_adjustment">Duty Timing Adjustment</option>
              <option value="temporary_reassignment">Temporary Reassignment</option>
              <option value="additional_manpower">Additional Manpower</option>
              <option value="shift_swap">Shift Swap</option>
              <option value="emergency_coverage">Emergency Coverage</option>
            </select>
            <select value={newEmpId} onChange={(e) => setNewEmpId(e.target.value)} className="h-10 rounded border px-2 text-sm">
              <option value="">Keep / Select replacement employee</option>
              {(wfData?.workforce || []).map((w) => (
                <option key={w.id} value={w.id}>{w.full_name} ({w.employee_code})</option>
              ))}
            </select>
            <div className="flex gap-2">
              <Input type="time" value={reqStart} onChange={(e) => setReqStart(e.target.value)} placeholder="New start" />
              <Input type="time" value={reqEnd} onChange={(e) => setReqEnd(e.target.value)} placeholder="New end" />
            </div>
          </div>
          <Textarea placeholder="Operational reason for Operations Manager approval..." value={reqReason} onChange={(e) => setReqReason(e.target.value)} />
          <Button disabled={reqReason.trim().length < 5 || changeMut.isPending} onClick={() => changeMut.mutate()}>
            Submit Shift Change Request
          </Button>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-cloud text-xs uppercase text-slate dark:bg-slate-800">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Shift &amp; Timing</th>
              <th className="px-4 py-3">Assigned Guard</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filteredShifts.map((sh) => {
              const isFutureEditable = sh.shift_date >= today && sh.status === "scheduled" && sh.employee_id !== session?.user?.employeeId;
              return (
                <tr key={sh.id}>
                  <td className="px-4 py-3 font-medium"><CalendarDays className="mr-1.5 inline h-3.5 w-3.5 text-slate" />{sh.shift_date}</td>
                  <td className="px-4 py-3">{sh.site_name}</td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-semibold">{sh.name || `${sh.start_time}–${sh.end_time}`}</p>
                    <p className="font-mono text-slate">
                      <Clock className="mr-1 inline h-3 w-3" />
                      {sh.start_time}–{sh.end_time}
                      {sh.is_overnight && <Moon className="ml-1 inline h-3 w-3 text-amber-600" />}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {sh.employee_name ? `${sh.employee_name} (${sh.employee_code})` : <span className="font-semibold text-red-600">Uncovered</span>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={sh.uncovered ? "danger" : "default"}>
                      {translateSupStatus(sh.latest_att_type || sh.status, lang)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {canSup("supervisor.rosters.edit") && isFutureEditable && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditShift(sh);
                              setEditName(sh.name || `${sh.start_time}–${sh.end_time}`);
                              setEditStart(sh.start_time);
                              setEditEnd(sh.end_time);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600"
                            onClick={async () => {
                              const ok = await confirmAction({
                                title: "Cancel Guard Shift",
                                description: `Cancel shift (${sh.start_time}–${sh.end_time}) for ${sh.employee_name || "assigned guard"}?`,
                                confirmText: "Cancel Shift",
                                variant: "danger",
                              });
                              if (ok) cancelShiftMut.mutate(sh.id);
                            }}
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                      {canSup("supervisor.rosters.request_change") && (
                        <Button size="sm" variant="outline" onClick={() => setTargetShift(sh)}>
                          <Plus className="h-3.5 w-3.5" /> Change
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredShifts.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate">No shifts match this roster view.</td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {(data?.changeRequests || []).length > 0 && (
        <Card className="space-y-3 p-4">
          <h2 className="text-sm font-bold">Submitted Shift Change Requests</h2>
          <div className="divide-y text-sm">
            {data!.changeRequests.map((scr) => (
              <div key={scr.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold">{scr.site_name} · {scr.change_type.replace(/_/g, " ")} ({scr.effective_date || scr.shift_date})</p>
                  <p className="text-xs text-slate">{scr.reason}</p>
                </div>
                <Badge>{translateSupStatus(scr.status, lang)}</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
