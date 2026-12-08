import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, Camera, CheckCircle2, ClipboardCheck, Download, FileSpreadsheet, Phone, Plus, Printer, ShieldAlert, Trash2 } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useSupervisorPortal } from "@/components/layout/SupervisorLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { translateSupStatus } from "@/lib/supervisor-i18n";
import { downloadCsvContent } from "./SupervisorFoundationPages";

async function uploadEvidencePhoto(file: File): Promise<{ objectKey: string; preview: string }> {
  const signed = await api<{ uploadUrl: string; objectKey: string }>("/uploads/signed-url", {
    method: "POST",
    json: { filename: file.name, contentType: file.type || "image/jpeg" },
  });
  await fetch(signed.uploadUrl, { method: "PUT", body: file });
  const preview = URL.createObjectURL(file);
  return { objectKey: signed.objectKey, preview };
}

// ─── MODULE 08: PATROLS, TASKS, INSPECTIONS & CORRECTIVE ACTIONS ──────────────

export function SupervisorOperationsPage() {
  const { session, selectedSiteId, lang, canSup, online } = useSupervisorPortal();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get("tab") as "patrols" | "inspections" | "tasks" | "corrective") || "patrols";
  const qc = useQueryClient();

  // Patrol Flag state
  const [flagCp, setFlagCp] = useState<any | null>(null);
  const [flagReason, setFlagReason] = useState("");
  const [flagEscalate, setFlagEscalate] = useState(true);

  // Inspection Form state
  const [inspSiteId, setInspSiteId] = useState("");
  const [inspType, setInspType] = useState("routine");
  const [inspFindings, setInspFindings] = useState("");
  const [responses, setResponses] = useState<Record<string, { status: "satisfactory" | "unsatisfactory" | "na"; remarks: string }>>({});
  const [photos, setPhotos] = useState<Array<{ key: string; preview: string }>>([]);

  // Assign Task state
  const [taskSiteId, setTaskSiteId] = useState("");
  const [taskEmpId, setTaskEmpId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskInstr, setTaskInstr] = useState("");
  const [taskDue, setTaskDue] = useState("18:00");

  // Corrective action state
  const [caNotes, setCaNotes] = useState<Record<string, string>>({});

  const { data: patrolData, isLoading } = useQuery({
    queryKey: ["supervisor", "patrols", selectedSiteId],
    queryFn: () => api<{ checkpoints: any[]; logs: any[]; flags: any[]; summary: any }>(`/supervisor/patrols?siteId=${encodeURIComponent(selectedSiteId)}`),
  });

  const { data: tplData } = useQuery({
    queryKey: ["supervisor", "inspection-templates"],
    queryFn: () => api<{ templates: any[] }>("/supervisor/inspection-templates"),
  });

  const { data: inspData } = useQuery({
    queryKey: ["supervisor", "inspections", selectedSiteId],
    queryFn: () => api<{ inspections: any[]; scheduledRequests: any[] }>(`/supervisor/inspections?siteId=${encodeURIComponent(selectedSiteId)}`),
  });

  const { data: tasksData } = useQuery({
    queryKey: ["supervisor", "tasks", selectedSiteId],
    queryFn: () => api<{ tasks: any[] }>(`/supervisor/tasks?siteId=${encodeURIComponent(selectedSiteId)}`),
  });

  const { data: wfData } = useQuery({
    queryKey: ["supervisor", "workforce-for-tasks", selectedSiteId],
    queryFn: () => api<{ workforce: any[] }>(`/supervisor/workforce?siteId=${encodeURIComponent(selectedSiteId)}`),
  });

  const { data: caData } = useQuery({
    queryKey: ["supervisor", "corrective-actions", selectedSiteId],
    queryFn: () => api<{ actions: any[] }>(`/supervisor/corrective-actions?siteId=${encodeURIComponent(selectedSiteId)}`),
  });

  const flagMut = useMutation({
    mutationFn: () =>
      api(`/supervisor/patrols/${flagCp.id}/flag`, {
        method: "POST",
        json: { reason: flagReason, escalate: flagEscalate },
      }),
    onSuccess: () => {
      toast.success("Missed patrol flagged");
      setFlagCp(null);
      setFlagReason("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "patrols"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const defaultChecklist: Array<{ key: string; label: string }> = tplData?.templates?.[0]?.checklist || [];

  const inspMut = useMutation({
    mutationFn: (submitNow: boolean) => {
      const checklistPayload = defaultChecklist.map((item) => ({
        key: item.key,
        label: item.label,
        status: responses[item.key]?.status || "satisfactory",
        remarks: responses[item.key]?.remarks || "",
      }));
      return api("/supervisor/inspections", {
        method: "POST",
        json: {
          siteId: inspSiteId || session?.sites?.[0]?.id,
          inspectionType: inspType,
          checklist: checklistPayload,
          findings: inspFindings,
          photoPaths: photos.map((p) => p.key),
          submitNow,
        },
      });
    },
    onSuccess: (_res, submitNow) => {
      toast.success(submitNow ? "Inspection submitted" : "Inspection draft saved");
      localStorage.removeItem("sc_sup_insp_drafts");
      setInspFindings("");
      setPhotos([]);
      setResponses({});
      void qc.invalidateQueries({ queryKey: ["supervisor", "inspections"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "corrective-actions"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const taskMut = useMutation({
    mutationFn: () =>
      api("/supervisor/tasks", {
        method: "POST",
        json: {
          siteId: taskSiteId || session?.sites?.[0]?.id,
          employeeId: taskEmpId,
          title: taskTitle,
          instructions: taskInstr,
          dueTime: taskDue,
        },
      }),
    onSuccess: () => {
      toast.success("Task assigned — now visible in Employee Duty Shifts");
      setTaskTitle("");
      setTaskInstr("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "tasks"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const caUpdateMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "in_progress" | "pending_verification" }) =>
      api(`/supervisor/corrective-actions/${id}/update`, {
        method: "POST",
        json: { status, evidenceNotes: caNotes[id] || "Progress updated by supervisor", resolutionNotes: caNotes[id] || undefined },
      }),
    onSuccess: () => {
      toast.success("Corrective action progress submitted");
      void qc.invalidateQueries({ queryKey: ["supervisor", "corrective-actions"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-80 w-full rounded-xl" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold">{lang === "hi" ? "गश्त व साइट निरीक्षण" : "Patrols & Inspections"}</h1>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "patrols", label: "Patrol Monitoring" },
            { id: "inspections", label: `Site Inspections (${(inspData?.inspections || []).length})` },
            { id: "tasks", label: `Assigned Tasks (${(tasksData?.tasks || []).length})` },
            { id: "corrective", label: `Corrective Actions (${(caData?.actions || []).length})` },
          ].map((tItem) => (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setSearchParams({ tab: tItem.id })}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                activeTab === tItem.id ? "bg-royal text-white" : "bg-white text-navy hover:bg-cloud dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              {tItem.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === "patrols" && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Card className="p-4"><p className="text-xs text-slate">Expected Checkpoints</p><p className="mt-1 text-2xl font-bold">{patrolData?.summary?.expectedCheckpoints || 0}</p></Card>
            <Card className="p-4"><p className="text-xs text-slate">Completed Today</p><p className="mt-1 text-2xl font-bold text-emerald-700">{patrolData?.summary?.completedCheckpoints || 0}</p></Card>
            <Card className="p-4"><p className="text-xs text-slate">Missed Checkpoints</p><p className="mt-1 text-2xl font-bold text-red-600">{patrolData?.summary?.missedCheckpoints || 0}</p></Card>
          </div>

          {flagCp && (
            <Card className="space-y-2 border-amber-400 bg-amber-50 p-4 text-navy">
              <p className="text-sm font-bold">Flag Missed Patrol — #{flagCp.sequence_no} {flagCp.name} ({flagCp.site_name})</p>
              <Input placeholder="Operational reason..." value={flagReason} onChange={(e) => setFlagReason(e.target.value)} />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={flagEscalate} onChange={(e) => setFlagEscalate(e.target.checked)} />
                Escalate missed patrol to Operations Manager
              </label>
              <div className="flex gap-2">
                <Button size="sm" disabled={!flagReason.trim() || flagMut.isPending} onClick={() => flagMut.mutate()}>Flag Patrol</Button>
                <Button size="sm" variant="outline" onClick={() => setFlagCp(null)}>Cancel</Button>
              </div>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="space-y-2 p-4">
              <h2 className="text-sm font-bold">Site Patrol Checkpoints (QR secrets masked)</h2>
              {(patrolData?.checkpoints || []).map((cp) => (
                <div key={cp.id} className="flex items-center justify-between rounded border p-2.5 text-sm">
                  <div>
                    <p className="font-semibold">#{cp.sequence_no} {cp.name} · {cp.site_name}</p>
                    <p className="text-xs text-slate">{cp.last_scanned_at ? `Last scan: ${cp.last_scanned_by} (${cp.last_scanned_at})` : "Not scanned today"}</p>
                  </div>
                  {canSup("supervisor.patrols.flag") && (
                    <Button size="sm" variant="outline" onClick={() => setFlagCp(cp)}>Flag</Button>
                  )}
                </div>
              ))}
            </Card>
            <Card className="space-y-2 p-4">
              <h2 className="text-sm font-bold">Recent Guard Patrol Logs</h2>
              {(patrolData?.logs || []).map((l) => (
                <div key={l.id} className="flex justify-between border-b py-2 text-xs">
                  <span><strong>{l.checkpoint_name}</strong> ({l.site_name}) — {l.employee_name}</span>
                  <span className="font-mono text-slate">{l.scanned_at}</span>
                </div>
              ))}
            </Card>
          </div>
        </div>
      )}

      {activeTab === "inspections" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="space-y-3 p-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold"><ClipboardCheck className="mr-1.5 inline h-4 w-4 text-royal" /> Conduct 12-Point Site Inspection</h2>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  localStorage.setItem("sc_sup_insp_drafts", JSON.stringify({ inspSiteId, inspFindings, responses }));
                  toast.info("Inspection saved as local offline draft");
                }}
              >
                Save Local Draft
              </Button>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              <select value={inspSiteId || session?.sites?.[0]?.id || ""} onChange={(e) => setInspSiteId(e.target.value)} className="h-10 rounded border px-2 text-sm">
                {(session?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={inspType} onChange={(e) => setInspType(e.target.value)} className="h-10 rounded border px-2 text-sm">
                <option value="routine">Routine Inspection</option>
                <option value="surprise">Surprise Night Audit</option>
                <option value="client_requested">Client Requested Audit</option>
              </select>
            </div>

            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {defaultChecklist.map((item, idx) => {
                const cur = responses[item.key] || { status: "satisfactory", remarks: "" };
                return (
                  <div key={item.key} className="space-y-1.5 rounded border p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{idx + 1}. {item.label}</span>
                      <select
                        value={cur.status}
                        onChange={(e) => setResponses((prev) => ({ ...prev, [item.key]: { ...cur, status: e.target.value as any } }))}
                        className="rounded border px-2 py-1 text-xs"
                      >
                        <option value="satisfactory">Satisfactory</option>
                        <option value="unsatisfactory">Unsatisfactory</option>
                        <option value="na">Not Applicable</option>
                      </select>
                    </div>
                    {cur.status === "unsatisfactory" && (
                      <Input
                        placeholder="Mandatory remark for failed item (creates corrective action)..."
                        value={cur.remarks}
                        onChange={(e) => setResponses((prev) => ({ ...prev, [item.key]: { ...cur, remarks: e.target.value } }))}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <Textarea placeholder="Overall observations & corrective notes..." value={inspFindings} onChange={(e) => setInspFindings(e.target.value)} />

            <div className="space-y-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded border px-3 py-2 text-xs font-semibold hover:bg-cloud">
                <Camera className="h-4 w-4 text-royal" />
                Attach / Capture Inspection Photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      const up = await uploadEvidencePhoto(f);
                      setPhotos((prev) => [...prev, { key: up.objectKey, preview: up.preview }]);
                      toast.success("Photo signed & staged privately");
                    } catch (err: any) {
                      toast.error(err.message || "Photo upload failed");
                    }
                  }}
                />
              </label>
              {photos.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {photos.map((p, i) => (
                    <div key={p.key} className="relative h-16 w-16 overflow-hidden rounded border">
                      <img src={p.preview} alt="Evidence" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute right-0.5 top-0.5 rounded bg-red-600 p-0.5 text-white"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={!online || inspMut.isPending} onClick={() => inspMut.mutate(false)}>
                Save Draft to Server
              </Button>
              <Button disabled={!online || inspMut.isPending} onClick={() => inspMut.mutate(true)}>
                <CheckCircle2 className="h-4 w-4" /> Submit Inspection
              </Button>
            </div>
          </Card>

          <Card className="space-y-3 p-4 lg:col-span-5">
            <h2 className="text-sm font-bold">Inspection History</h2>
            {(inspData?.inspections || []).map((i) => (
              <div key={i.id} className="rounded border p-3 text-xs">
                <div className="flex justify-between font-bold">
                  <span>{i.inspection_code || i.id} · {i.site_name}</span>
                  <Badge variant={i.overall_result === "action_required" ? "danger" : "default"}>{i.status}</Badge>
                </div>
                <p className="mt-1 text-slate">{i.findings}</p>
              </div>
            ))}
          </Card>
        </div>
      )}

      {activeTab === "tasks" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="space-y-3 p-4 lg:col-span-5">
            <h2 className="text-sm font-bold">Assign Operational Task to Guard</h2>
            <p className="text-xs text-slate">Appears directly on the guard&apos;s Employee Portal Duty Shifts view.</p>
            <select value={taskSiteId || session?.sites?.[0]?.id || ""} onChange={(e) => setTaskSiteId(e.target.value)} className="h-10 w-full rounded border px-2 text-sm">
              {(session?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={taskEmpId} onChange={(e) => setTaskEmpId(e.target.value)} className="h-10 w-full rounded border px-2 text-sm">
              <option value="">Select Guard...</option>
              {(wfData?.workforce || []).map((w) => <option key={w.id} value={w.id}>{w.full_name} ({w.employee_code})</option>)}
            </select>
            <Input placeholder="Task title (e.g. Check Perimeter Fence Lighting)" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
            <Textarea placeholder="Instructions..." value={taskInstr} onChange={(e) => setTaskInstr(e.target.value)} />
            <Input type="time" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
            <Button disabled={!taskEmpId || taskTitle.trim().length < 3 || taskMut.isPending} onClick={() => taskMut.mutate()}>
              <Plus className="h-4 w-4" /> Assign Task
            </Button>
          </Card>

          <Card className="space-y-2 p-4 lg:col-span-7">
            <h2 className="text-sm font-bold">Assigned Guard Tasks</h2>
            {(tasksData?.tasks || []).map((tsk) => (
              <div key={tsk.id} className="flex items-center justify-between rounded border p-3 text-xs">
                <div>
                  <p className="font-bold">{tsk.title}</p>
                  <p className="text-slate">{tsk.employee_name} · {tsk.site_name} {tsk.due_time ? `· Due ${tsk.due_time}` : ""}</p>
                </div>
                <Badge variant={tsk.status === "completed" ? "success" : "default"}>{translateSupStatus(tsk.status, lang)}</Badge>
              </div>
            ))}
          </Card>
        </div>
      )}

      {activeTab === "corrective" && (
        <Card className="space-y-3 p-4">
          <h2 className="text-sm font-bold">Corrective Actions Queue</h2>
          {(caData?.actions || []).map((ca) => (
            <div key={ca.id} className="space-y-2 rounded border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{ca.action_code} · {ca.site_name}</span>
                <Badge variant={ca.status === "verified_closed" ? "success" : "warning"}>{translateSupStatus(ca.status, lang)}</Badge>
              </div>
              <p className="text-xs text-slate">{ca.issue}</p>
              {ca.status !== "verified_closed" && canSup("supervisor.corrective_actions.update") && (
                <div className="flex flex-wrap gap-2">
                  <Input
                    className="max-w-sm"
                    placeholder="Resolution / progress notes..."
                    value={caNotes[ca.id] || ""}
                    onChange={(e) => setCaNotes((prev) => ({ ...prev, [ca.id]: e.target.value }))}
                  />
                  <Button size="sm" variant="outline" onClick={() => caUpdateMut.mutate({ id: ca.id, status: "in_progress" })}>
                    Mark In Progress
                  </Button>
                  <Button size="sm" onClick={() => caUpdateMut.mutate({ id: ca.id, status: "pending_verification" })}>
                    Submit for Admin Verification
                  </Button>
                </div>
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

// ─── MODULE 09: INCIDENTS & EMERGENCY ACKNOWLEDGEMENTS ────────────────────────

export function SupervisorIncidentsPage() {
  const { session, selectedSiteId, lang, canSup } = useSupervisorPortal();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [category, setCategory] = useState("Security concern");
  const [severity, setSeverity] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [description, setDescription] = useState("");
  const [immediateAction, setImmediateAction] = useState("");
  const [isEmergency, setIsEmergency] = useState(false);
  const [selectedIncId, setSelectedIncId] = useState<string | null>(null);
  const [updateNotes, setUpdateNotes] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["supervisor", "incidents", selectedSiteId],
    queryFn: () => api<{ incidents: any[]; emergencies: any[] }>(`/supervisor/incidents?siteId=${encodeURIComponent(selectedSiteId)}`),
    refetchInterval: 15_000,
  });

  const { data: detailData } = useQuery({
    queryKey: ["supervisor", "incident-detail", selectedIncId],
    queryFn: () => api<{ incident: any; updates: any[] }>(`/supervisor/incidents/${selectedIncId}`),
    enabled: Boolean(selectedIncId),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api<any>("/supervisor/incidents", {
        method: "POST",
        json: { siteId: siteId || session?.sites?.[0]?.id, category, severity, description, immediateAction, isEmergency },
      }),
    onSuccess: (res) => {
      toast.success(`Incident ${res.incident_code} reported`);
      setShowCreate(false);
      setDescription("");
      setImmediateAction("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "incidents"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const ackMut = useMutation({
    mutationFn: (id: string) => api(`/supervisor/incidents/${id}/acknowledge`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Incident acknowledged");
      void qc.invalidateQueries({ queryKey: ["supervisor", "incidents"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "incident-detail"] });
    },
  });

  const emAckMut = useMutation({
    mutationFn: (id: string) => api(`/supervisor/emergencies/${id}/acknowledge`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Emergency alert acknowledged");
      void qc.invalidateQueries({ queryKey: ["supervisor", "incidents"] });
    },
  });

  const updateMut = useMutation({
    mutationFn: (status?: string) =>
      api(`/supervisor/incidents/${selectedIncId}/updates`, {
        method: "POST",
        json: { notes: updateNotes, status, isClientVisible: true },
      }),
    onSuccess: () => {
      toast.success("Incident timeline updated");
      setUpdateNotes("");
      void qc.invalidateQueries({ queryKey: ["supervisor", "incident-detail", selectedIncId] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "incidents"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const escalateMut = useMutation({
    mutationFn: (id: string) =>
      api(`/supervisor/incidents/${id}/escalate`, { method: "POST", json: { reason: updateNotes || "Escalated by supervisor" } }),
    onSuccess: () => {
      toast.success("Escalated to Operations Manager");
      void qc.invalidateQueries({ queryKey: ["supervisor", "incidents"] });
    },
  });

  if (isLoading) return <Skeleton className="h-80 w-full rounded-xl" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{lang === "hi" ? "घटना व आपातकाल प्रबंधन" : "Incident Reports & Emergencies"}</h1>
          <p className="text-xs text-slate">For immediate life safety emergencies in India, always call <strong>112</strong> directly.</p>
        </div>
        <div className="flex gap-2">
          <a href="tel:112">
            <Button size="sm" variant="danger"><Phone className="h-3.5 w-3.5" /> Call 112</Button>
          </a>
          {canSup("supervisor.incidents.create") && (
            <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
              <Plus className="h-4 w-4" /> Report Incident
            </Button>
          )}
        </div>
      </div>

      {/* Prominent Emergency Alerts Section */}
      {(data?.emergencies || []).length > 0 && (
        <Card className="space-y-2 border-2 border-red-500 bg-red-50 p-4 text-red-950">
          <p className="flex items-center gap-2 text-sm font-bold">
            <AlertOctagon className="h-5 w-5 text-red-600" /> Active Emergency Alerts ({data!.emergencies.length})
          </p>
          {data!.emergencies.map((em) => (
            <div key={em.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-3 text-xs text-navy">
              <div>
                <p className="font-bold">{em.incident_code} · {em.site_name} — {em.category}</p>
                <p className="text-slate">Reporter: {em.reporter_name || "Field Guard"} · Delivery: {em.delivery_status} · {em.acknowledged_at ? `Ack at ${em.acknowledged_at}` : "UNACKNOWLEDGED"}</p>
              </div>
              <div className="flex gap-2">
                {!em.acknowledged_at && (
                  <Button size="sm" variant="danger" onClick={() => emAckMut.mutate(em.id)}>Acknowledge Emergency</Button>
                )}
                {em.reporter_phone && <a href={`tel:${em.reporter_phone}`} className="inline-flex h-8 items-center rounded border px-2 font-semibold">Call Reporter</a>}
              </div>
            </div>
          ))}
        </Card>
      )}

      {showCreate && (
        <Card className="space-y-3 border-royal/40 p-4">
          <h2 className="text-sm font-bold">Report Operational Incident</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <select value={siteId || session?.sites?.[0]?.id || ""} onChange={(e) => setSiteId(e.target.value)} className="h-10 rounded border px-2 text-sm">
              {(session?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 rounded border px-2 text-sm">
              {["Security concern", "Unauthorized access", "Theft or loss", "Fire", "Medical emergency", "Workplace safety issue", "Equipment failure", "Employee conduct", "Other"].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select value={severity} onChange={(e) => setSeverity(e.target.value as any)} className="h-10 rounded border px-2 text-sm">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <Textarea placeholder="Describe what happened..." value={description} onChange={(e) => setDescription(e.target.value)} />
          <Input placeholder="Immediate action taken..." value={immediateAction} onChange={(e) => setImmediateAction(e.target.value)} />
          <label className="flex items-center gap-2 text-xs font-semibold text-red-700">
            <input type="checkbox" checked={isEmergency} onChange={(e) => setIsEmergency(e.target.checked)} />
            Flag as Emergency Alert
          </label>
          <Button disabled={description.trim().length < 10 || createMut.isPending} onClick={() => createMut.mutate()}>Submit Incident</Button>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={selectedIncId ? "lg:col-span-7" : "lg:col-span-12"}>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-cloud text-xs uppercase text-slate dark:bg-slate-800">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Site & Category</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(data?.incidents || []).map((inc) => (
                  <tr key={inc.id}>
                    <td className="px-4 py-3 font-mono text-xs font-bold">{inc.incident_code}</td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold">{inc.site_name} · {inc.category}</p>
                      <p className="text-slate truncate max-w-xs">{inc.description}</p>
                    </td>
                    <td className="px-4 py-3"><Badge variant={inc.severity === "critical" || inc.severity === "high" ? "danger" : "default"}>{inc.severity}</Badge></td>
                    <td className="px-4 py-3"><Badge>{translateSupStatus(inc.status, lang)}</Badge></td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        {!inc.acknowledged_at && (
                          <Button size="sm" variant="outline" onClick={() => ackMut.mutate(inc.id)}>Acknowledge</Button>
                        )}
                        <Button size="sm" onClick={() => setSelectedIncId(inc.id)}>Inspect</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        {selectedIncId && detailData?.incident && (
          <Card className="space-y-3 p-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{detailData.incident.incident_code} — Timeline</h2>
              <Button size="sm" variant="outline" onClick={() => setSelectedIncId(null)}>Close</Button>
            </div>
            <p className="text-xs text-slate">{detailData.incident.description}</p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
              {(detailData.updates || []).map((u) => (
                <div key={u.id} className="rounded bg-cloud p-2 dark:bg-slate-800">
                  <p className="font-semibold">{u.author_name} ({u.update_type})</p>
                  <p>{u.notes}</p>
                </div>
              ))}
            </div>
            <Textarea placeholder="Add investigation update or resolution recommendation..." value={updateNotes} onChange={(e) => setUpdateNotes(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={!updateNotes.trim()} onClick={() => updateMut.mutate(undefined)}>Add Update</Button>
              <Button size="sm" variant="outline" disabled={!updateNotes.trim()} onClick={() => updateMut.mutate("resolution_recommended")}>
                Recommend Resolution
              </Button>
              {canSup("supervisor.incidents.escalate") && (
                <Button size="sm" variant="danger" onClick={() => escalateMut.mutate(selectedIncId)}>
                  <ShieldAlert className="h-3.5 w-3.5" /> Escalate to Ops
                </Button>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

// ─── MODULE 10: DAILY OPERATIONAL REPORTS & EXPORTS ───────────────────────────

export function SupervisorDailyReportsPage() {
  const { session, selectedSiteId, lang, canSup, online } = useSupervisorPortal();
  const qc = useQueryClient();

  const [siteId, setSiteId] = useState("");
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [observations, setObservations] = useState("");
  const [problems, setProblems] = useState("");
  const [actionsTaken, setActionsTaken] = useState("");
  const [equipmentIssues, setEquipmentIssues] = useState("");
  const [manpowerReq, setManpowerReq] = useState("");
  const [recommendations, setRecommendations] = useState("");

  const activeSite = siteId || (selectedSiteId !== "all" ? selectedSiteId : session?.sites?.[0]?.id) || "";

  const { data: previewData } = useQuery({
    queryKey: ["supervisor", "daily-preview", activeSite, reportDate],
    queryFn: () => api<{ metrics: Record<string, number>; existingReport: any }>(`/supervisor/daily-reports/preview?siteId=${encodeURIComponent(activeSite)}&date=${encodeURIComponent(reportDate)}`),
    enabled: Boolean(activeSite),
  });

  const { data: listData, isLoading } = useQuery({
    queryKey: ["supervisor", "daily-reports", selectedSiteId],
    queryFn: () => api<{ reports: any[] }>(`/supervisor/daily-reports?siteId=${encodeURIComponent(selectedSiteId)}`),
  });

  const saveDraftMut = useMutation({
    mutationFn: () =>
      api("/supervisor/daily-reports", {
        method: "POST",
        json: { siteId: activeSite, reportDate, observations, problems, actionsTaken, equipmentIssues, manpowerRequirements: manpowerReq, recommendations },
      }),
    onSuccess: () => {
      toast.success("Daily report draft saved");
      localStorage.removeItem("sc_sup_daily_drafts");
      void qc.invalidateQueries({ queryKey: ["supervisor", "daily-reports"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "daily-preview"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submitMut = useMutation({
    mutationFn: (id: string) => api(`/supervisor/daily-reports/${id}/submit`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Daily report submitted for Operations review");
      void qc.invalidateQueries({ queryKey: ["supervisor", "daily-reports"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "daily-preview"] });
      void qc.invalidateQueries({ queryKey: ["supervisor", "dashboard"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportMut = useMutation({
    mutationFn: (reportType: string) =>
      api<{ csv: string }>("/supervisor/exports", {
        method: "POST",
        json: { reportType, siteId: selectedSiteId, date: reportDate, format: "csv" },
      }),
    onSuccess: (res, reportType) => {
      downloadCsvContent(`supervisor-${reportType}-${reportDate}.csv`, res.csv);
      toast.success("CSV report exported");
    },
  });

  if (isLoading) return <Skeleton className="h-80 w-full rounded-xl" />;
  const m = previewData?.metrics || {};
  const existing = previewData?.existingReport;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{lang === "hi" ? "दैनिक संचालन रिपोर्ट" : "Daily Operational Reports"}</h1>
          <p className="text-xs text-slate">Auto-populated live metrics per site + operational export center</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSup("supervisor.reports.export") &&
            ["daily_attendance", "workforce", "patrols", "inspections", "incidents", "daily_reports"].map((rt) => (
              <Button key={rt} size="sm" variant="outline" onClick={() => exportMut.mutate(rt)}>
                <Download className="h-3.5 w-3.5" /> {rt.replace(/_/g, " ")}
              </Button>
            ))}
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="space-y-3 p-4 lg:col-span-6">
          <h2 className="text-sm font-bold"><FileSpreadsheet className="mr-1.5 inline h-4 w-4 text-royal" /> Prepare Daily Site Report</h2>
          <div className="grid grid-cols-2 gap-2">
            <select value={activeSite} onChange={(e) => setSiteId(e.target.value)} className="h-10 rounded border px-2 text-sm">
              {(session?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <Input type="date" value={reportDate} onChange={(e) => setReportDate(e.target.value)} />
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-lg bg-cloud p-3 text-xs dark:bg-slate-800">
            <span>Scheduled: <strong>{m.scheduledGuardsToday ?? 0}</strong></span>
            <span>On Duty: <strong>{m.onDutyGuards ?? 0}</strong></span>
            <span>Absent: <strong>{m.absentEmployees ?? 0}</strong></span>
            <span>Patrols: <strong>{m.completedPatrols ?? 0}/{m.scheduledPatrols ?? 0}</strong></span>
            <span>Inspections: <strong>{m.completedInspectionsToday ?? 0}</strong></span>
            <span>Open Incidents: <strong>{m.openIncidents ?? 0}</strong></span>
          </div>

          {existing ? (
            <div className="space-y-2 rounded border border-royal/30 bg-royal/5 p-3 text-xs">
              <p className="font-bold">Existing Report: {existing.report_code} ({translateSupStatus(existing.status, lang)})</p>
              <p>{existing.observations || "Draft created for this site and date."}</p>
              {["draft", "returned_for_correction"].includes(existing.status) && (
                <Button size="sm" onClick={() => submitMut.mutate(existing.id)}>Submit Report Now</Button>
              )}
            </div>
          ) : (
            <>
              <Textarea placeholder="General site observations..." value={observations} onChange={(e) => setObservations(e.target.value)} />
              <Textarea placeholder="Operational problems & actions taken..." value={problems} onChange={(e) => setProblems(e.target.value)} />
              <Input placeholder="Equipment issues (if any)" value={equipmentIssues} onChange={(e) => setEquipmentIssues(e.target.value)} />
              <Input placeholder="Manpower requirements / handover instructions" value={manpowerReq} onChange={(e) => setManpowerReq(e.target.value)} />
              <Input placeholder="Actions taken" value={actionsTaken} onChange={(e) => setActionsTaken(e.target.value)} />
              <Input placeholder="Recommendations for Operations Manager" value={recommendations} onChange={(e) => setRecommendations(e.target.value)} />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    localStorage.setItem("sc_sup_daily_drafts", JSON.stringify({ activeSite, reportDate, observations, problems }));
                    toast.info("Saved offline draft");
                  }}
                >
                  Save Offline Draft
                </Button>
                <Button size="sm" disabled={!online || !activeSite || saveDraftMut.isPending} onClick={() => saveDraftMut.mutate()}>
                  Create Server Report
                </Button>
              </div>
            </>
          )}
        </Card>

        <Card className="space-y-3 p-4 lg:col-span-6">
          <h2 className="text-sm font-bold">Report History & Review Status</h2>
          {(listData?.reports || []).length === 0 ? (
            <p className="text-sm text-slate">No daily reports submitted yet.</p>
          ) : (
            <div className="divide-y text-sm">
              {listData!.reports.map((rep) => (
                <div key={rep.id} className="space-y-1 py-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold">{rep.report_code} · {rep.site_name} ({rep.report_date})</span>
                    <Badge variant={rep.status === "accepted" ? "success" : rep.status === "returned_for_correction" ? "danger" : "default"}>
                      {translateSupStatus(rep.status, lang)}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate">{rep.observations || "Auto metrics report"}</p>
                  {rep.review_notes && <p className="text-xs font-semibold text-amber-700">Review Notes: {rep.review_notes}</p>}
                  {["draft", "returned_for_correction"].includes(rep.status) && (
                    <Button size="sm" onClick={() => submitMut.mutate(rep.id)}>Submit Report</Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
