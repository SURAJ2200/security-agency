import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, MessageSquarePlus, ShieldCheck, Star, Users } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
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

// ─── Module 07: Deployments & Change Requests ────────────────────────────────

export function ClientDeploymentsPage() {
  const { selectedClientId, selectedSiteId, session, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [showChange, setShowChange] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [changeType, setChangeType] = useState("add_guards");
  const [requestedGuards, setRequestedGuards] = useState(1);
  const [description, setDescription] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "deployments", selectedClientId, selectedSiteId],
    queryFn: () =>
      api<{ deployments: any[]; changeRequests: any[] }>(
        `/client/deployments${buildParams(selectedClientId, selectedSiteId)}`,
      ),
    enabled: Boolean(selectedClientId),
  });

  const submitChange = useMutation({
    mutationFn: () =>
      api(`/client/deployments/change-requests${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          siteId: siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id),
          changeType,
          requestedGuards,
          description,
        }),
      }),
    onSuccess: () => {
      toast.success("Deployment change request submitted");
      setShowChange(false);
      setDescription("");
      qc.invalidateQueries({ queryKey: ["client", "deployments"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} />;
  const deployments = data?.deployments || [];
  const changeRequests = data?.changeRequests || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deployments"
        description="Monitor active site deployments, shift assignments, and submit deployment change requests."
        actions={
          canClient("client.requests.create") ? (
            <Button size="sm" onClick={() => setShowChange((v) => !v)}>
              Request Deployment Change
            </Button>
          ) : null
        }
      />

      {showChange && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Submit Deployment Change Request</CardTitle>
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
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={changeType}
              onChange={(e) => setChangeType(e.target.value)}
            >
              <option value="add_guards">Add Guards</option>
              <option value="reduce_guards">Reduce Guards</option>
              <option value="shift_timing">Change Shift Timing</option>
              <option value="post_change">Post Reassignment</option>
              <option value="other">Other</option>
            </select>
            <Input
              type="number"
              min={0}
              placeholder="Requested Guards"
              value={requestedGuards}
              onChange={(e) => setRequestedGuards(Number(e.target.value))}
            />
          </div>
          <Input
            placeholder="Describe the deployment change required..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowChange(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={description.trim().length < 4 || submitChange.isPending} onClick={() => submitChange.mutate()}>
              Submit Request
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Personnel</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Shift</th>
              <th className="px-4 py-3">Supervisor</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {deployments.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-3 font-medium text-navy">{d.site_name}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-navy">{d.full_name}</div>
                  <div className="font-mono text-xs text-slate">{d.employee_code}</div>
                </td>
                <td className="px-4 py-3 text-slate">{d.role_on_site || d.employee_designation}</td>
                <td className="px-4 py-3 text-slate">
                  {d.shift_start}–{d.shift_end}
                </td>
                <td className="px-4 py-3 text-slate">{d.supervisor_name || "—"}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={d.status} />
                </td>
              </tr>
            ))}
            {deployments.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate">
                  No deployments found for this selection.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {changeRequests.length > 0 && (
        <Card className="space-y-3">
          <CardTitle>Deployment Change Requests</CardTitle>
          <div className="divide-y divide-navy/10 text-sm">
            {changeRequests.map((cr) => (
              <div key={cr.id} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-medium text-navy">{cr.site_name || "Site"}</span>
                  <span className="ml-2 text-xs uppercase text-slate">({cr.change_type})</span>
                  <p className="text-xs text-slate">{cr.description}</p>
                </div>
                <StatusBadge status={cr.status} />
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

// ─── Module 08: Security Workforce ───────────────────────────────────────────

export function ClientWorkforcePage() {
  const { selectedClientId, selectedSiteId } = useClientPortal();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"guards" | "supervisors">("guards");
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [comments, setComments] = useState("");

  const { data: wfData, isLoading } = useQuery({
    queryKey: ["client", "workforce", selectedClientId, selectedSiteId],
    queryFn: () => api<{ workforce: any[] }>(`/client/workforce${buildParams(selectedClientId, selectedSiteId)}`),
    enabled: Boolean(selectedClientId),
  });

  const { data: supData } = useQuery({
    queryKey: ["client", "supervisors", selectedClientId],
    queryFn: () => api<{ supervisors: any[] }>(`/client/supervisors${buildParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  const { data: profileData } = useQuery({
    queryKey: ["client", "workforce-profile", selectedEmpId, selectedClientId],
    queryFn: () => api<any>(`/client/workforce/${selectedEmpId}${buildParams(selectedClientId)}`),
    enabled: Boolean(selectedEmpId && selectedClientId),
  });

  const feedbackMut = useMutation({
    mutationFn: () =>
      api(`/client/workforce/${selectedEmpId}/feedback${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ rating, comments }),
      }),
    onSuccess: () => {
      toast.success("Personnel feedback submitted");
      setComments("");
      qc.invalidateQueries({ queryKey: ["client", "workforce-profile", selectedEmpId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} />;
  const workforce = wfData?.workforce || [];
  const supervisors = supData?.supervisors || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security Workforce"
        description="Client-safe profiles, training & verification badges, assigned supervisors, and performance feedback."
      />

      <div className="flex gap-2">
        <Button size="sm" variant={tab === "guards" ? "default" : "outline"} onClick={() => setTab("guards")}>
          <Users className="h-4 w-4" />
          Deployed Personnel ({workforce.length})
        </Button>
        <Button size="sm" variant={tab === "supervisors" ? "default" : "outline"} onClick={() => setTab("supervisors")}>
          <ShieldCheck className="h-4 w-4" />
          Site Supervisors ({supervisors.length})
        </Button>
      </div>

      {tab === "guards" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">Site</th>
                <th className="px-4 py-3">Shift</th>
                <th className="px-4 py-3">Training</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {workforce.map((w) => (
                <tr key={w.deployment_id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-navy">{w.full_name}</div>
                    <div className="font-mono text-xs text-slate">{w.employee_code}</div>
                  </td>
                  <td className="px-4 py-3 text-slate">{w.role_on_site || w.designation}</td>
                  <td className="px-4 py-3 text-slate">{w.site_name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate">
                    {w.shift_start && w.shift_end ? `${w.shift_start}–${w.shift_end}` : w.pending_shift_assignment ? "Pending Shift" : "Unscheduled"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={w.training_status} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={w.verification_status} />
                  </td>
                  <td className="px-4 py-3">
                    <Button size="sm" variant="outline" onClick={() => setSelectedEmpId(w.id)}>
                      Profile & Feedback
                    </Button>
                  </td>
                </tr>
              ))}
              {workforce.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate">
                    No active workforce assigned.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "supervisors" && (
        <div className="grid gap-4 md:grid-cols-2">
          {supervisors.map((s, idx) => (
            <Card key={`${s.id}-${idx}`} className="space-y-1">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-navy">{s.full_name}</h3>
                <span className="font-mono text-xs text-slate">{s.employee_code}</span>
              </div>
              <p className="text-sm text-slate">{s.designation} · {s.site_name}</p>
              <p className="text-xs text-royal">{s.phone || "Work contact via Ops Desk"}</p>
            </Card>
          ))}
          {supervisors.length === 0 && (
            <Card className="md:col-span-2 text-center text-sm text-slate">No supervisors assigned yet.</Card>
          )}
        </div>
      )}

      {selectedEmpId && profileData?.profile && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>
                {profileData.profile.full_name} ({profileData.profile.employee_code})
              </CardTitle>
              <p className="text-xs text-slate">
                {profileData.profile.designation} · {profileData.profile.site_name} · Shift {profileData.profile.shift_start}–{profileData.profile.shift_end}
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setSelectedEmpId(null)}>
              Close
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg bg-cloud p-3 text-sm">
              <p className="font-semibold text-navy">Training & Certifications</p>
              {(profileData.trainings || []).length === 0 ? (
                <p className="mt-1 text-xs text-slate">Standard induction & site briefing completed.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-xs">
                  {profileData.trainings.map((t: any) => (
                    <li key={t.id} className="flex justify-between">
                      <span>{t.course_name}</span>
                      <StatusBadge status={t.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2 rounded-lg border border-navy/10 p-3">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <MessageSquarePlus className="h-4 w-4 text-royal" />
                Submit Client Feedback
              </p>
              <div className="flex items-center gap-2 text-xs">
                <span>Rating:</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={`rounded px-2 py-0.5 ${n <= rating ? "bg-amber-400 text-navy font-semibold" : "bg-cloud text-slate"}`}
                  >
                    <Star className="inline h-3 w-3" /> {n}
                  </button>
                ))}
              </div>
              <Input
                placeholder="Share performance or conduct feedback..."
                value={comments}
                onChange={(e) => setComments(e.target.value)}
              />
              <Button
                size="sm"
                disabled={comments.trim().length < 3 || feedbackMut.isPending}
                onClick={() => feedbackMut.mutate()}
              >
                Submit Feedback
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

// ─── Module 09: Duty Roster ──────────────────────────────────────────────────

export function ClientRostersPage() {
  const { selectedClientId, selectedSiteId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [dateFilter, setDateFilter] = useState("");
  const [shiftToChange, setShiftToChange] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "rosters", selectedClientId, selectedSiteId, dateFilter],
    queryFn: () =>
      api<{ shifts: any[]; shiftChangeRequests: any[] }>(
        `/client/rosters${buildParams(selectedClientId, selectedSiteId, dateFilter ? { date: dateFilter } : undefined)}`,
      ),
    enabled: Boolean(selectedClientId),
  });

  const changeMut = useMutation({
    mutationFn: () =>
      api(`/client/rosters/${shiftToChange}/change-request${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ changeType: "reassign", reason }),
      }),
    onSuccess: () => {
      toast.success("Shift change request submitted");
      setShiftToChange(null);
      setReason("");
      qc.invalidateQueries({ queryKey: ["client", "rosters"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} />;
  const shifts = data?.shifts || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Duty Roster"
        description="View published guard and supervisor shift schedules and request shift adjustments."
        actions={
          <div className="flex items-center gap-2">
            <Input type="date" className="h-9 w-40" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
            {dateFilter && (
              <Button size="sm" variant="ghost" onClick={() => setDateFilter("")}>
                Clear
              </Button>
            )}
          </div>
        }
      />

      {shiftToChange && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Request Shift Change</CardTitle>
          <Input
            placeholder="Reason for shift change or reassignment..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShiftToChange(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={reason.trim().length < 4 || changeMut.isPending} onClick={() => changeMut.mutate()}>
              Submit Shift Change
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Personnel</th>
              <th className="px-4 py-3">Shift Window</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {shifts.map((sh) => (
              <tr key={sh.id}>
                <td className="px-4 py-3 font-medium text-navy">
                  <CalendarClock className="mr-1.5 inline h-3.5 w-3.5 text-royal" />
                  {sh.shift_date}
                </td>
                <td className="px-4 py-3 text-slate">{sh.site_name}</td>
                <td className="px-4 py-3">
                  {sh.full_name ? (
                    <>
                      <span className="font-medium text-navy">{sh.full_name}</span>
                      <span className="ml-1.5 font-mono text-xs text-slate">({sh.employee_code})</span>
                    </>
                  ) : (
                    <span className="text-amber-600">Unassigned</span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate">
                  {sh.start_time}–{sh.end_time}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={sh.uncovered ? "uncovered" : sh.status} />
                </td>
                <td className="px-4 py-3">
                  {canClient("client.requests.create") && (
                    <Button size="sm" variant="outline" onClick={() => setShiftToChange(sh.id)}>
                      Request Change
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {shifts.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate">
                  No published shifts found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
