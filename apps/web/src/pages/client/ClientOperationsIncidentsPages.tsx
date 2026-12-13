import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, CheckCircle2, ClipboardCheck, ShieldAlert, Waypoints } from "lucide-react";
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

function buildParams(selectedClientId?: string | null, selectedSiteId?: string | null) {
  const sp = new URLSearchParams();
  if (selectedClientId) sp.set("clientId", selectedClientId);
  if (selectedSiteId && selectedSiteId !== "all") sp.set("siteId", selectedSiteId);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

// ─── Module 13: Patrols & Inspections ────────────────────────────────────────

export function ClientOperationsPage() {
  const { selectedClientId, selectedSiteId, session, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"patrols" | "inspections" | "actions">("patrols");
  const [showReq, setShowReq] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [reason, setReason] = useState("");
  const [preferredDate, setPreferredDate] = useState("");

  const { data: patrolData, isLoading } = useQuery({
    queryKey: ["client", "patrols", selectedClientId, selectedSiteId],
    queryFn: () => api<{ checkpoints: any[]; logs: any[] }>(`/client/operations/patrols${buildParams(selectedClientId, selectedSiteId)}`),
    enabled: Boolean(selectedClientId),
  });

  const { data: inspData } = useQuery({
    queryKey: ["client", "inspections", selectedClientId, selectedSiteId],
    queryFn: () =>
      api<{ inspections: any[]; correctiveActions: any[]; inspectionRequests: any[] }>(
        `/client/operations/inspections${buildParams(selectedClientId, selectedSiteId)}`,
      ),
    enabled: Boolean(selectedClientId),
  });

  const reqMut = useMutation({
    mutationFn: () =>
      api(`/client/operations/inspections/request${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          siteId: siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id),
          reason,
          preferredDate: preferredDate || null,
        }),
      }),
    onSuccess: () => {
      toast.success("Site inspection request submitted");
      setShowReq(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["client", "inspections"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const checkpoints = patrolData?.checkpoints || [];
  const logs = patrolData?.logs || [];
  const inspections = inspData?.inspections || [];
  const actions = inspData?.correctiveActions || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Patrols & Inspections"
        description="Review patrol checkpoint scans, supervisor site inspections, and corrective actions."
        actions={
          canClient("client.requests.create") ? (
            <Button size="sm" onClick={() => setShowReq((v) => !v)}>
              <ClipboardCheck className="h-4 w-4" />
              Request Inspection
            </Button>
          ) : null
        }
      />

      {showReq && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Request Site Inspection</CardTitle>
          <div className="grid gap-3 md:grid-cols-3">
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id || "")}
              onChange={(e) => setSiteId(e.target.value)}
            >
              {(session?.sites || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <Input type="date" value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} />
            <Input placeholder="Inspection reason / focus area..." value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowReq(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={reason.trim().length < 4 || reqMut.isPending} onClick={() => reqMut.mutate()}>
              Submit Request
            </Button>
          </div>
        </Card>
      )}

      <div className="flex gap-2">
        <Button size="sm" variant={tab === "patrols" ? "default" : "outline"} onClick={() => setTab("patrols")}>
          <Waypoints className="h-4 w-4" />
          Patrol Logs ({logs.length})
        </Button>
        <Button size="sm" variant={tab === "inspections" ? "default" : "outline"} onClick={() => setTab("inspections")}>
          Inspections ({inspections.length})
        </Button>
        <Button size="sm" variant={tab === "actions" ? "default" : "outline"} onClick={() => setTab("actions")}>
          Corrective Actions ({actions.length})
        </Button>
      </div>

      {tab === "patrols" && (
        <div className="space-y-4">
          <Card className="space-y-2">
            <CardTitle>Configured Patrol Checkpoints ({checkpoints.length})</CardTitle>
            <div className="flex flex-wrap gap-2">
              {checkpoints.map((cp) => (
                <span key={cp.id} className="rounded-md border border-navy/10 bg-cloud px-2.5 py-1 text-xs text-navy">
                  #{cp.sequence_no} {cp.name} · {cp.site_name}
                </span>
              ))}
              {checkpoints.length === 0 && <p className="text-xs text-slate">No checkpoints configured.</p>}
            </div>
          </Card>

          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                <tr>
                  <th className="px-4 py-3">Scanned At</th>
                  <th className="px-4 py-3">Site</th>
                  <th className="px-4 py-3">Checkpoint</th>
                  <th className="px-4 py-3">Guard</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-mono text-xs text-navy">{l.scanned_at}</td>
                    <td className="px-4 py-3 text-slate">{l.site_name}</td>
                    <td className="px-4 py-3 font-medium text-navy">{l.checkpoint_name}</td>
                    <td className="px-4 py-3 text-slate">
                      {l.employee_name} ({l.employee_code})
                    </td>
                    <td className="px-4 py-3 text-xs text-slate">{l.notes || "Scanned on schedule"}</td>
                  </tr>
                ))}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate">
                      No patrol scans recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === "inspections" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Site</th>
                <th className="px-4 py-3">Supervisor</th>
                <th className="px-4 py-3">Findings</th>
                <th className="px-4 py-3">Compliance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {inspections.map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-3 font-mono text-xs text-navy">{i.created_at}</td>
                  <td className="px-4 py-3 font-medium text-navy">{i.site_name}</td>
                  <td className="px-4 py-3 text-slate">{i.supervisor_name || "Operations"}</td>
                  <td className="px-4 py-3 text-slate">{i.findings}</td>
                  <td className="px-4 py-3 text-xs">
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Uniform: {i.uniform_compliant ? "OK" : "Issue"} · Gear: {i.equipment_compliant ? "OK" : "Issue"}
                    </span>
                  </td>
                </tr>
              ))}
              {inspections.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate">
                    No site inspections recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "actions" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Action Code</th>
                <th className="px-4 py-3">Site</th>
                <th className="px-4 py-3">Issue</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {actions.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{a.action_code}</td>
                  <td className="px-4 py-3 text-slate">{a.site_name}</td>
                  <td className="px-4 py-3 text-navy">{a.issue}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={a.priority} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={a.status} />
                  </td>
                </tr>
              ))}
              {actions.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate">
                    No corrective actions found.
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

// ─── Module 14: Incidents & Emergencies ──────────────────────────────────────

export function ClientIncidentsPage() {
  const { selectedClientId, selectedSiteId, session, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [isEmergency, setIsEmergency] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [category, setCategory] = useState("Unauthorized Access");
  const [severity, setSeverity] = useState("medium");
  const [description, setDescription] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "incidents", selectedClientId, selectedSiteId],
    queryFn: () => api<{ incidents: any[] }>(`/client/incidents${buildParams(selectedClientId, selectedSiteId)}`),
    enabled: Boolean(selectedClientId),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api(`/client/incidents${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          siteId: siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id),
          category: isEmergency ? "Emergency Alert" : category,
          severity: isEmergency ? "critical" : severity,
          description,
          isEmergency,
        }),
      }),
    onSuccess: () => {
      toast.success(isEmergency ? "Emergency alert queued to RajCommando Command Center" : "Incident reported");
      setShowForm(false);
      setIsEmergency(false);
      setDescription("");
      qc.invalidateQueries({ queryKey: ["client", "incidents"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const incidents = data?.incidents || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incidents & Emergencies"
        description="Track site security incidents, emergency escalations, and RajCommando resolution updates."
        actions={
          canClient("client.incidents.create") ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  setIsEmergency(true);
                  setShowForm(true);
                }}
              >
                <AlertOctagon className="h-4 w-4" />
                Emergency Alert
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setIsEmergency(false);
                  setShowForm((v) => !v);
                }}
              >
                <ShieldAlert className="h-4 w-4" />
                Report Incident
              </Button>
            </div>
          ) : null
        }
      />

      {showForm && (
        <Card className={`space-y-3 ${isEmergency ? "border-red-500/40 bg-red-50" : "border-royal/30 bg-royal/5"}`}>
          <CardTitle>{isEmergency ? "Trigger Emergency Escalation Alert" : "Report Security Incident"}</CardTitle>
          <div className="grid gap-3 md:grid-cols-3">
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id || "")}
              onChange={(e) => setSiteId(e.target.value)}
            >
              {(session?.sites || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {!isEmergency && (
              <>
                <Input placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
                <select
                  className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </>
            )}
          </div>
          <Input
            placeholder={isEmergency ? "Describe the emergency situation immediately..." : "Describe the incident..."}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant={isEmergency ? "danger" : "default"}
              disabled={description.trim().length < 4 || createMut.isPending}
              onClick={() => createMut.mutate()}
            >
              {isEmergency ? "Send Emergency Alert" : "Submit Incident"}
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Severity</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Description / Resolution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {incidents.map((inc) => (
              <tr key={inc.id}>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">
                  {inc.incident_code}
                  {inc.is_emergency ? <span className="ml-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] text-white">SOS</span> : null}
                </td>
                <td className="px-4 py-3 text-slate">{inc.site_name}</td>
                <td className="px-4 py-3 font-medium text-navy">{inc.category}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={inc.severity} />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={inc.status} />
                </td>
                <td className="px-4 py-3 text-xs text-slate">
                  <div>{inc.description}</div>
                  {inc.resolution_notes && <div className="mt-1 font-medium text-emerald-700">Resolution: {inc.resolution_notes}</div>}
                </td>
              </tr>
            ))}
            {incidents.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate">
                  No incidents reported.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
