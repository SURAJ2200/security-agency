import { calculateQuotationTotals } from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowRight, Calendar, CheckCircle2, ChevronDown, ClipboardCheck, Edit2, Eye, FileText, Lock, MoreVertical, Plus, Printer, Send, Trash2, Unlock, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ContractFormModal } from "@/components/admin/ContractFormModal";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, ListSkeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { openQuotationPdfWindow } from "@/lib/quotationPdf";
import { formatINR } from "@/lib/utils";
import { useAuth } from "@/lib/auth";

const LEAD_STATUS_META: Record<string, { label: string; meaning: string; pill: string }> = {
  new: { label: "New", meaning: "Lead has just been created.", pill: "border-sky-200 bg-sky-50 text-sky-700" },
  assigned: { label: "Assigned", meaning: "Sales executive is assigned.", pill: "border-indigo-200 bg-indigo-50 text-indigo-700" },
  contacted: { label: "Contacted", meaning: "Customer has been contacted.", pill: "border-cyan-200 bg-cyan-50 text-cyan-700" },
  qualified: { label: "Qualified", meaning: "Customer has confirmed a genuine requirement.", pill: "border-teal-200 bg-teal-50 text-teal-700" },
  survey_scheduled: { label: "Survey Scheduled", meaning: "Site survey appointment is booked.", pill: "border-blue-200 bg-blue-50 text-blue-700" },
  survey_completed: { label: "Survey Completed", meaning: "Survey officer has submitted findings.", pill: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  quotation_sent: { label: "Quotation Sent", meaning: "Service pricing has been shared.", pill: "border-violet-200 bg-violet-50 text-violet-700" },
  negotiation: { label: "Negotiation", meaning: "Customer is discussing pricing.", pill: "border-amber-200 bg-amber-50 text-amber-700" },
  follow_up: { label: "Follow-up", meaning: "Waiting for customer response.", pill: "border-orange-200 bg-orange-50 text-orange-700" },
  on_hold: { label: "On Hold", meaning: "Customer has delayed the decision.", pill: "border-slate-200 bg-slate-100 text-slate-700" },
  won: { label: "Won", meaning: "Business deal is confirmed.", pill: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  lost: { label: "Lost", meaning: "Customer has rejected the deal.", pill: "border-rose-200 bg-rose-50 text-rose-700" },
};

export function LeadsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [lostTarget, setLostTarget] = useState<{ id: string; name: string } | null>(null);
  const [lostReason, setLostReason] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-leads", statusFilter],
    queryFn: () => api<{ leads: any[] }>(`/leads?status=${statusFilter}`),
  });

  const { data: execData } = useQuery({
    queryKey: ["crm-lead-executives"],
    queryFn: () => api<{ executives: Array<{ id: string; full_name: string; role: string }> }>("/leads/executives"),
  });
  const executives = execData?.executives ?? [];

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/leads/admin", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Lead created");
      setFormOpen(false);
      void qc.invalidateQueries({ queryKey: ["crm-leads"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const assignMutation = useMutation({
    mutationFn: ({ id, assignedTo }: { id: string; assignedTo: string }) =>
      api(`/leads/${id}/assign`, { method: "POST", json: { assignedTo } }),
    onSuccess: () => {
      toast.success("Sales executive assigned");
      void qc.invalidateQueries({ queryKey: ["crm-leads"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status, lostReason }: { id: string; status: string; lostReason?: string }) =>
      api(`/leads/${id}/status`, { method: "POST", json: { status, lostReason } }),
    onSuccess: () => {
      toast.success("Lead status updated");
      setLostTarget(null);
      setLostReason("");
      void qc.invalidateQueries({ queryKey: ["crm-leads"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const convertMutation = useMutation({
    mutationFn: (id: string) => api(`/leads/${id}/convert`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Converted to deployment request");
      void qc.invalidateQueries({ queryKey: ["crm-leads"] });
      void qc.invalidateQueries({ queryKey: ["crm-deployment-requests"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "lead_code",
      header: "Lead ID",
      cell: ({ row }) => (
        <span className="whitespace-nowrap font-mono text-xs font-semibold text-slate-700">
          {row.original.lead_code || row.original.id.slice(0, 8)}
        </span>
      ),
    },
    {
      accessorKey: "name",
      header: "Contact & Company",
      cell: ({ row }) => (
        <div className="max-w-[195px]">
          <p className="truncate font-semibold text-slate-900" title={row.original.organization || row.original.name}>
            {row.original.organization || row.original.name}
          </p>
          <p className="truncate text-xs text-slate-500" title={`${row.original.name} · ${row.original.phone || row.original.email}`}>
            {row.original.name} · {row.original.phone || row.original.email}
          </p>
        </div>
      ),
    },
    {
      accessorKey: "service_requirement",
      header: "Requirement",
      cell: ({ row }) => (
        <div className="max-w-[165px]">
          <p className="truncate text-xs font-medium text-slate-800" title={row.original.service_requirement || row.original.source}>
            {row.original.service_requirement || row.original.source}
          </p>
          <p className="truncate text-xs text-slate-500" title={row.original.location || ""}>
            {row.original.location || "—"}
          </p>
          {(row.original.source === "Client Portal" || row.original.service_request_code) && (
            <span className="mt-1 inline-block rounded bg-royal/10 px-1.5 py-0.5 text-[10px] font-semibold text-royal">
              {row.original.service_request_code ? `Client Portal · ${row.original.service_request_code}` : "Client Portal"}
            </span>
          )}
          {row.original.source === "Website – Request a Quote" && !row.original.service_request_code && (
            <span className="mt-1 inline-block rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#6D1D22]">
              Website – Request a Quote
            </span>
          )}
        </div>
      ),
    },
    {
      accessorKey: "assigned_name",
      header: "Executive",
      cell: ({ row }) => {
        const l = row.original;
        if (!can("crm", "edit")) {
          return <span className="whitespace-nowrap text-xs font-medium text-slate-700">{l.assigned_name || "Unassigned"}</span>;
        }
        return (
          <div className="relative inline-flex items-center">
            <span className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 transition hover:border-slate-300">
              <span className="max-w-[115px] truncate">{l.assigned_name || "Unassigned"}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            </span>
            <select
              aria-label={`Assign executive for ${l.name}`}
              value={l.assigned_to || ""}
              disabled={assignMutation.isPending}
              onChange={(e) => {
                if (e.target.value) {
                  assignMutation.mutate({ id: l.id, assignedTo: e.target.value });
                }
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            >
              <option value="">Unassigned</option>
              {executives.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.full_name}
                </option>
              ))}
            </select>
          </div>
        );
      },
    },
    {
      accessorKey: "priority",
      header: "Priority",
      cell: ({ row }) => (
        <div className="whitespace-nowrap">
          <StatusBadge status={row.original.priority || "medium"} />
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const l = row.original;
        const st = l.status;
        const meta = LEAD_STATUS_META[st];
        return (
          <div className="whitespace-nowrap" title={meta?.meaning}>
            {can("crm", "edit") ? (
              <div className="relative inline-flex items-center">
                <span
                  className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition ${meta?.pill || "border-slate-200 bg-slate-50 text-slate-700"}`}
                >
                  <span>{meta?.label || st}</span>
                  <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
                </span>
                <select
                  aria-label={`Update status for ${l.name}`}
                  value={st}
                  disabled={statusMutation.isPending}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (!next || next === st) return;
                    if (next === "lost") {
                      setLostTarget({ id: l.id, name: l.organization || l.name });
                      setLostReason("");
                    } else {
                      statusMutation.mutate({ id: l.id, status: next });
                    }
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {Object.entries(LEAD_STATUS_META).map(([key, item]) => (
                    <option key={key} value={key} className="bg-white text-slate-900">
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <StatusBadge status={st} label={meta?.label} />
            )}
            {l.lost_reason && st === "lost" && (
              <p className="mt-1 max-w-[145px] truncate text-[11px] text-rose-600" title={l.lost_reason}>
                {l.lost_reason}
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "Action",
      enableHiding: false,
      cell: ({ row }) => {
        const l = row.original;
        return (
          <div className="flex items-center whitespace-nowrap">
            {!l.converted_request_id && l.status === "qualified" && l.assigned_to && can("crm", "create") ? (
              <Button size="sm" onClick={() => convertMutation.mutate(l.id)} className="h-8 gap-1 rounded-lg px-2.5 text-xs shadow-sm">
                Convert <ArrowRight className="h-3 w-3" />
              </Button>
            ) : l.converted_request_id ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3 w-3" /> Converted
              </span>
            ) : (
              <span className="text-xs text-slate-400">—</span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads"
        description="Manage inbound inquiries, sales executive assignment, lead stages and conversion to deployment requests."
        breadcrumbs={[{ label: "Sales & CRM" }, { label: "Leads" }]}
        actions={
          can("crm", "create") ? (
            <Button onClick={() => setFormOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> New Lead
            </Button>
          ) : null
        }
      />

      {formOpen && (
        <Card>
          <CardTitle className="mb-3">Create Lead</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                name: fd.get("name"),
                email: fd.get("email"),
                phone: fd.get("phone"),
                organization: fd.get("organization") || null,
                industry: fd.get("industry") || null,
                service_requirement: fd.get("service_requirement") || null,
                estimated_manpower: Number(fd.get("estimated_manpower") || 0),
                location: fd.get("location") || null,
                priority: fd.get("priority") || "medium",
                assigned_to: fd.get("assigned_to") || null,
              });
            }}
          >
            <Input name="name" placeholder="Contact Person *" required />
            <Input name="organization" placeholder="Company / Organization" />
            <Input name="email" type="email" placeholder="Email *" required />
            <Input name="phone" placeholder="Phone *" required />
            <Input name="industry" placeholder="Industry" />
            <Input name="service_requirement" placeholder="Service Requirement (e.g. Manned Guarding)" />
            <Input name="estimated_manpower" type="number" placeholder="Est. Manpower" min={0} />
            <Input name="location" placeholder="City / Location" />
            <select name="priority" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="low">Low Priority</option>
            </select>
            <select name="assigned_to" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="">Assign Sales Executive (Optional — stays New)</option>
              {executives.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.full_name}
                </option>
              ))}
            </select>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Lead</Button>
            </div>
          </form>
        </Card>
      )}

      {lostTarget && (
        <Card className="border-rose-200 bg-rose-50/40">
          <CardTitle className="mb-2 text-base">Mark Lead as Lost — {lostTarget.name}</CardTitle>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!lostReason.trim()) return;
              statusMutation.mutate({ id: lostTarget.id, status: "lost", lostReason: lostReason.trim() });
            }}
          >
            <Input
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              placeholder="Reason customer rejected the deal *"
              required
              className="min-w-[260px] flex-1 bg-white"
            />
            <Button type="button" variant="outline" onClick={() => setLostTarget(null)}>Cancel</Button>
            <Button type="submit" className="bg-rose-600 text-white hover:bg-rose-700" disabled={statusMutation.isPending || !lostReason.trim()}>
              Confirm Lost
            </Button>
          </form>
        </Card>
      )}

      <DataTable
        data={data?.leads ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-leads.csv"
        toolbarExtra={
          <select
            aria-label="Filter leads by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-xs"
          >
            <option value="all">All Statuses</option>
            {Object.entries(LEAD_STATUS_META).map(([value, meta]) => (
              <option key={value} value={value}>
                {meta.label}
              </option>
            ))}
          </select>
        }
      />
    </div>
  );
}

export function DeploymentRequestsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [schedulingReq, setSchedulingReq] = useState<any | null>(null);
  const [surveyorId, setSurveyorId] = useState("");
  const [surveyDate, setSurveyDate] = useState("");
  const [surveyTime, setSurveyTime] = useState("10:00");
  const [surveyInstructions, setSurveyInstructions] = useState("");
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-deployment-requests"],
    queryFn: () => api<{ requests: any[] }>("/deployment-requests"),
  });

  const { data: surveyorData } = useQuery({
    queryKey: ["crm-surveyors"],
    queryFn: () => api<{ surveyors: Array<{ id: string; full_name: string; role: string }> }>("/crm/surveyors"),
    enabled: Boolean(schedulingReq),
  });
  const surveyors = surveyorData?.surveyors ?? [];

  const openScheduleModal = (req: any) => {
    const tomorrow = new Date(Date.now() + 86400_000);
    const localDate = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    setSchedulingReq(req);
    setSurveyorId("");
    setSurveyDate(localDate);
    setSurveyTime("10:00");
    setSurveyInstructions("");
    setScheduleError(null);
  };

  const scheduleSurveyMutation = useMutation({
    mutationFn: (payload: {
      deploymentRequestId: string;
      surveyorId: string;
      scheduledAt: string;
      surveyInstructions?: string;
    }) =>
      api("/crm/site-surveys", {
        method: "POST",
        json: payload,
      }),
    onSuccess: () => {
      toast.success("Site survey scheduled");
      setSchedulingReq(null);
      setScheduleError(null);
      void qc.invalidateQueries({ queryKey: ["crm-deployment-requests"] });
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
    },
    onError: (err: Error) => {
      setScheduleError(err.message);
      toast.error(err.message);
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "request_code", header: "Request ID", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.request_code}</span> },
    {
      accessorKey: "organization_name",
      header: "Client / Prospect",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.organization_name}</p>
          <p className="text-xs text-slategray">{row.original.city}, {row.original.state}</p>
        </div>
      ),
    },
    { accessorKey: "guards_required", header: "Manpower", cell: ({ row }) => `${row.original.guards_required}G / ${row.original.supervisors_required}S` },
    { accessorKey: "start_date", header: "Start Date" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: ({ row }) => {
        if (row.original.status === "submitted" && can("crm", "edit")) {
          return (
            <Button size="sm" variant="outline" onClick={() => openScheduleModal(row.original)}>
              <Calendar className="mr-1 h-3.5 w-3.5" /> Schedule Survey
            </Button>
          );
        }
        if (row.original.status === "site_survey" || row.original.status === "survey_approved") {
          return (
            <Button size="sm" variant="ghost" onClick={() => navigate("/app/admin/crm/site-surveys")}>
              <Eye className="mr-1 h-3.5 w-3.5" /> View Survey
            </Button>
          );
        }
        return null;
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deployment Requests"
        description="Review prospect and client manpower deployment requests and initiate site surveys."
        breadcrumbs={[{ label: "Sales & CRM", to: "/app/admin/crm" }, { label: "Deployment Requests" }]}
      />
      <DataTable
        data={data?.requests ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-deployment-requests.csv"
      />

      {schedulingReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-survey-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 id="schedule-survey-title" className="font-display text-lg font-bold text-slate-900">
                  Schedule Site Survey
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Assign a survey officer and confirm the site assessment date and time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSchedulingReq(null)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Deployment Request Details
              </p>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Deployment Request ID</dt>
                  <dd className="font-mono text-xs font-semibold text-slate-900">{schedulingReq.request_code}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Company Name</dt>
                  <dd className="font-medium text-slate-900">{schedulingReq.organization_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Contact Person</dt>
                  <dd className="font-medium text-slate-900">
                    {schedulingReq.contact_name || "—"}
                    {schedulingReq.contact_phone ? ` · ${schedulingReq.contact_phone}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Requested Manpower</dt>
                  <dd className="font-medium text-slate-900">
                    {schedulingReq.guards_required || 0} Guards / {schedulingReq.supervisors_required || 0} Supervisors
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Site Location</dt>
                  <dd className="font-medium text-slate-900">
                    {[schedulingReq.location_address, schedulingReq.city, schedulingReq.state, schedulingReq.pincode]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </dd>
                </div>
              </dl>
            </div>

            {scheduleError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {scheduleError}
              </div>
            )}

            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                setScheduleError(null);
                if (!surveyorId) {
                  setScheduleError("Please select a Survey Officer.");
                  return;
                }
                if (!surveyDate || !surveyTime) {
                  setScheduleError("Please select both Survey Date and Survey Time.");
                  return;
                }
                const scheduledAt = new Date(`${surveyDate}T${surveyTime}`).toISOString();
                scheduleSurveyMutation.mutate({
                  deploymentRequestId: schedulingReq.id,
                  surveyorId,
                  scheduledAt,
                  surveyInstructions: surveyInstructions.trim() || undefined,
                });
              }}
            >
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Survey Officer *</label>
                <select
                  required
                  value={surveyorId}
                  onChange={(e) => setSurveyorId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
                >
                  <option value="">Select survey officer…</option>
                  {surveyors.map((sv) => (
                    <option key={sv.id} value={sv.id}>
                      {sv.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">Survey Date *</label>
                  <Input
                    type="date"
                    required
                    value={surveyDate}
                    onChange={(e) => setSurveyDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">Survey Time *</label>
                  <Input
                    type="time"
                    required
                    value={surveyTime}
                    onChange={(e) => setSurveyTime(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Survey Instructions</label>
                <Textarea
                  rows={3}
                  value={surveyInstructions}
                  onChange={(e) => setSurveyInstructions(e.target.value)}
                  placeholder="Special perimeter focus, gate checkpoints, client contact instructions…"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <Button type="button" variant="outline" onClick={() => setSchedulingReq(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={scheduleSurveyMutation.isPending}>
                  {scheduleSurveyMutation.isPending ? "Scheduling..." : "Schedule Survey"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function SiteSurveysPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [activeSurvey, setActiveSurvey] = useState<any | null>(null);
  const [surveyModalMode, setSurveyModalMode] = useState<"fill" | "view" | "reschedule" | null>(null);
  const [surveyFormError, setSurveyFormError] = useState<string | null>(null);

  // Fill Survey state
  const [entryExitObs, setEntryExitObs] = useState("");
  const [existingArrangements, setExistingArrangements] = useState("");
  const [riskObs, setRiskObs] = useState("");
  const [recommendedGuards, setRecommendedGuards] = useState("1");
  const [recommendedSupervisors, setRecommendedSupervisors] = useState("0");
  const [equipmentReq, setEquipmentReq] = useState("");
  const [recommendations, setRecommendations] = useState("");

  // Reschedule state
  const [reschedSurveyorId, setReschedSurveyorId] = useState("");
  const [reschedDate, setReschedDate] = useState("");
  const [reschedTime, setReschedTime] = useState("10:00");
  const [reschedInstructions, setReschedInstructions] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-surveys"],
    queryFn: () => api<{ surveys: any[] }>("/crm/site-surveys"),
  });

  const { data: surveyorData } = useQuery({
    queryKey: ["crm-surveyors"],
    queryFn: () => api<{ surveyors: Array<{ id: string; full_name: string; role: string }> }>("/crm/surveyors"),
  });
  const surveyors = surveyorData?.surveyors ?? [];

  const openSurveyModal = (survey: any, mode: "fill" | "view" | "reschedule") => {
    setActiveSurvey(survey);
    setSurveyModalMode(mode);
    setSurveyFormError(null);

    if (mode === "reschedule") {
      const dt = survey.scheduled_at ? new Date(survey.scheduled_at) : new Date(Date.now() + 86400_000);
      const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString();
      setReschedSurveyorId(survey.surveyor_id || "");
      setReschedDate(localIso.slice(0, 10));
      setReschedTime(localIso.slice(11, 16) || "10:00");
      setReschedInstructions(survey.survey_instructions || "");
    } else {
      setEntryExitObs(survey.entry_exit_observations || "");
      setExistingArrangements(survey.existing_arrangements || "");
      setRiskObs(survey.risk_observations || "");
      setRecommendedGuards(
        survey.recommended_guards ? String(survey.recommended_guards) : String(survey.guards_required || 1),
      );
      setRecommendedSupervisors(
        survey.recommended_supervisors !== null && survey.recommended_supervisors !== undefined
          ? String(survey.recommended_supervisors)
          : String(survey.supervisors_required || 0),
      );
      setEquipmentReq(survey.equipment_requirements || "");
      setRecommendations(survey.recommendations || "");
    }
  };

  const closeSurveyModal = () => {
    setActiveSurvey(null);
    setSurveyModalMode(null);
    setSurveyFormError(null);
  };

  const assignSurveyorMutation = useMutation({
    mutationFn: ({ id, surveyorId }: { id: string; surveyorId: string }) =>
      api(`/crm/site-surveys/${id}/assign`, { method: "POST", json: { surveyorId } }),
    onSuccess: () => {
      toast.success("Surveyor assigned");
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveSurveyMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`/crm/site-surveys/${id}`, { method: "PATCH", json: body }),
    onSuccess: (_res, variables) => {
      toast.success(
        variables.body.mode === "submit_and_complete"
          ? "Survey findings submitted & completed"
          : "Survey details saved (In Progress)",
      );
      closeSurveyModal();
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
    },
    onError: (err: Error) => {
      setSurveyFormError(err.message);
      toast.error(err.message);
    },
  });

  const rescheduleMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`/crm/site-surveys/${id}/reschedule`, { method: "PATCH", json: body }),
    onSuccess: () => {
      toast.success("Site survey rescheduled");
      closeSurveyModal();
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
    },
    onError: (err: Error) => {
      setSurveyFormError(err.message);
      toast.error(err.message);
    },
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approved" | "changes_requested" }) =>
      api(`/crm/site-surveys/${id}/review`, { method: "POST", json: { decision } }),
    onSuccess: () => {
      toast.success("Survey review recorded");
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
      void qc.invalidateQueries({ queryKey: ["crm-deployment-requests"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleSaveSurvey = (mode: "save_details" | "submit_and_complete") => {
    if (!activeSurvey) return;
    setSurveyFormError(null);

    const guards = Number(recommendedGuards || 0);
    const supervisors = Number(recommendedSupervisors || 0);

    if (mode === "submit_and_complete") {
      if (!entryExitObs.trim() || !riskObs.trim() || guards < 1) {
        const msg =
          "Entry & exit observations, risk observations, and at least 1 recommended guard are required to complete.";
        setSurveyFormError(msg);
        toast.error(msg);
        return;
      }
    }

    saveSurveyMutation.mutate({
      id: activeSurvey.id,
      body: {
        mode,
        entry_exit_observations: entryExitObs.trim() || null,
        existing_arrangements: existingArrangements.trim() || null,
        risk_observations: riskObs.trim() || null,
        recommended_guards: Number.isNaN(guards) ? 0 : guards,
        recommended_supervisors: Number.isNaN(supervisors) ? 0 : supervisors,
        equipment_requirements: equipmentReq.trim() || null,
        recommendations: recommendations.trim() || null,
      },
    });
  };

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "request_code",
      header: "Survey / Request",
      cell: ({ row }) => (
        <div className="whitespace-nowrap">
          <p className="font-mono text-xs font-semibold text-slate-900">
            {row.original.survey_code || row.original.request_code}
          </p>
          <p className="font-mono text-[11px] text-slate-500">{row.original.request_code}</p>
        </div>
      ),
    },
    {
      accessorKey: "organization_name",
      header: "Site / Client",
      cell: ({ row }) => {
        const loc = [row.original.city, row.original.state].filter(Boolean).join(", ");
        return (
          <div className="max-w-[145px]">
            <p className="truncate font-semibold text-slate-900" title={row.original.organization_name}>
              {row.original.organization_name}
            </p>
            {loc && (
              <p className="truncate text-xs text-slate-500" title={loc}>
                {loc}
              </p>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: "surveyor_name",
      header: "Survey Officer",
      cell: ({ row }) => {
        const s = row.original;
        if (!can("crm", "edit") || s.status === "completed") {
          return (
            <span className="block max-w-[115px] truncate text-xs font-medium text-slate-700" title={s.surveyor_name || "Unassigned"}>
              {s.surveyor_name || "Unassigned"}
            </span>
          );
        }
        return (
          <div className="relative inline-flex items-center">
            <span className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-800 transition hover:border-slate-300">
              <span className="max-w-[95px] truncate">{s.surveyor_name || "Assign"}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            </span>
            <select
              aria-label={`Assign surveyor for ${s.organization_name}`}
              value={s.surveyor_id || ""}
              disabled={assignSurveyorMutation.isPending}
              onChange={(e) => {
                if (e.target.value) {
                  assignSurveyorMutation.mutate({ id: s.id, surveyorId: e.target.value });
                }
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            >
              <option value="">Assign officer…</option>
              {surveyors.map((sv) => (
                <option key={sv.id} value={sv.id}>
                  {sv.full_name}
                </option>
              ))}
            </select>
          </div>
        );
      },
    },
    {
      accessorKey: "scheduled_at",
      header: "Scheduled",
      cell: ({ row }) => {
        if (!row.original.scheduled_at) return <span className="text-xs text-slate-400">—</span>;
        const dt = new Date(row.original.scheduled_at);
        return (
          <div className="whitespace-nowrap text-xs">
            <p className="font-medium text-slate-800">{dt.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })}</p>
            <p className="text-[11px] text-slate-500">{dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
        );
      },
    },
    {
      accessorKey: "recommended_guards",
      header: "Manpower",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs font-medium text-slate-700">
          {row.original.recommended_guards || 0}G / {row.original.recommended_supervisors || 0}S
        </span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-1 whitespace-nowrap">
          <StatusBadge status={row.original.status} />
          <span className="text-[11px] text-slate-500 capitalize">
            Review: {(row.original.review_status || "pending").replaceAll("_", " ")}
          </span>
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: ({ row }) => {
        const s = row.original;
        const isEditable = s.status === "scheduled" || s.status === "in_progress";
        return (
          <div className="flex items-center gap-1 whitespace-nowrap">
            {isEditable && can("crm", "edit") && (
              <>
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => openSurveyModal(s, "fill")}>
                  <ClipboardCheck className="mr-1 h-3 w-3" /> Fill Survey
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-1.5 text-xs" title="View Details" aria-label="View Details" onClick={() => openSurveyModal(s, "view")}>
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-1.5 text-xs" title="Reschedule Survey" aria-label="Reschedule Survey" onClick={() => openSurveyModal(s, "reschedule")}>
                  <Calendar className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
            {(!isEditable || !can("crm", "edit")) && (
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => openSurveyModal(s, "view")}>
                <Eye className="mr-1 h-3 w-3" /> View Details
              </Button>
            )}
            {s.status === "completed" && s.review_status === "pending" && can("crm", "approve") && (
              <Button size="sm" className="h-7 px-2.5 text-xs" onClick={() => reviewMutation.mutate({ id: s.id, decision: "approved" })}>
                Approve
              </Button>
            )}
            {s.status === "completed" && s.review_status === "approved" && can("crm", "create") && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => navigate(`/app/admin/crm/quotations?requestId=${s.deployment_request_id}`)}
              >
                <FileText className="mr-1 h-3 w-3" /> Quote
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site Surveys"
        description="Assign survey officers, record field security assessments, risk observations and manpower recommendations."
        breadcrumbs={[{ label: "Sales & CRM", to: "/app/admin/crm" }, { label: "Site Surveys" }]}
      />

      <DataTable
        data={data?.surveys ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-surveys.csv"
      />

      {activeSurvey && surveyModalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="survey-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 id="survey-modal-title" className="font-display text-lg font-bold text-slate-900">
                    {surveyModalMode === "fill"
                      ? "Fill Site Survey Findings"
                      : surveyModalMode === "reschedule"
                        ? "Reschedule Site Survey"
                        : "Site Survey Details"}
                  </h2>
                  <StatusBadge status={activeSurvey.status} />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {activeSurvey.organization_name} · {activeSurvey.survey_code || activeSurvey.request_code}
                </p>
              </div>
              <button
                type="button"
                onClick={closeSurveyModal}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Scheduled Survey Information
              </p>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Deployment Request ID</dt>
                  <dd className="font-mono text-xs font-semibold text-slate-900">{activeSurvey.request_code}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Company & Contact</dt>
                  <dd className="font-medium text-slate-900">
                    {activeSurvey.organization_name}
                    {activeSurvey.contact_name ? ` (${activeSurvey.contact_name})` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Assigned Survey Officer</dt>
                  <dd className="font-medium text-slate-900">{activeSurvey.surveyor_name || "Unassigned"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Scheduled Date & Time</dt>
                  <dd className="font-medium text-slate-900">
                    {activeSurvey.scheduled_at ? new Date(activeSurvey.scheduled_at).toLocaleString() : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Requested Manpower</dt>
                  <dd className="font-medium text-slate-900">
                    {activeSurvey.guards_required || 0} Guards / {activeSurvey.supervisors_required || 0} Supervisors
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Site Location</dt>
                  <dd className="font-medium text-slate-900">
                    {[activeSurvey.location_address, activeSurvey.city, activeSurvey.state, activeSurvey.pincode]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Survey Instructions</dt>
                  <dd className="font-medium text-slate-800">{activeSurvey.survey_instructions || "Not recorded"}</dd>
                </div>
              </dl>
            </div>

            {surveyFormError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {surveyFormError}
              </div>
            )}

            {surveyModalMode === "reschedule" ? (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSurveyFormError(null);
                  if (!reschedDate || !reschedTime) {
                    setSurveyFormError("Survey Date and Time are required.");
                    return;
                  }
                  const scheduledAt = new Date(`${reschedDate}T${reschedTime}`).toISOString();
                  rescheduleMutation.mutate({
                    id: activeSurvey.id,
                    body: {
                      scheduledAt,
                      surveyorId: reschedSurveyorId || null,
                      surveyInstructions: reschedInstructions.trim() || null,
                    },
                  });
                }}
              >
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">Survey Officer</label>
                  <select
                    value={reschedSurveyorId}
                    onChange={(e) => setReschedSurveyorId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
                  >
                    <option value="">Keep current / Unassigned</option>
                    {surveyors.map((sv) => (
                      <option key={sv.id} value={sv.id}>
                        {sv.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">New Survey Date *</label>
                    <Input type="date" required value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">New Survey Time *</label>
                    <Input type="time" required value={reschedTime} onChange={(e) => setReschedTime(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">Survey Instructions</label>
                  <Textarea
                    rows={3}
                    value={reschedInstructions}
                    onChange={(e) => setReschedInstructions(e.target.value)}
                    placeholder="Updated instructions for the survey officer…"
                  />
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                  <Button type="button" variant="outline" onClick={closeSurveyModal}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={rescheduleMutation.isPending}>
                    {rescheduleMutation.isPending ? "Saving..." : "Save Reschedule"}
                  </Button>
                </div>
              </form>
            ) : surveyModalMode === "fill" ? (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveSurvey("submit_and_complete");
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Entry & Exit Observations *
                    </label>
                    <Textarea
                      rows={2}
                      value={entryExitObs}
                      onChange={(e) => setEntryExitObs(e.target.value)}
                      placeholder="Main gates, loading bays, visitor access points…"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Existing Security Arrangements
                    </label>
                    <Textarea
                      rows={2}
                      value={existingArrangements}
                      onChange={(e) => setExistingArrangements(e.target.value)}
                      placeholder="CCTV coverage, fencing, current guard posts…"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">Risk Observations *</label>
                    <Textarea
                      rows={2}
                      value={riskObs}
                      onChange={(e) => setRiskObs(e.target.value)}
                      placeholder="Blind spots, lighting gaps, perimeter vulnerabilities…"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">Equipment Requirements</label>
                    <Textarea
                      rows={2}
                      value={equipmentReq}
                      onChange={(e) => setEquipmentReq(e.target.value)}
                      placeholder="Walkie-talkies, HHMD, guard tour tags, torches…"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">Recommended Guards *</label>
                    <Input
                      type="number"
                      min={1}
                      value={recommendedGuards}
                      onChange={(e) => setRecommendedGuards(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">Recommended Supervisors *</label>
                    <Input
                      type="number"
                      min={0}
                      value={recommendedSupervisors}
                      onChange={(e) => setRecommendedSupervisors(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">Overall Recommendations</label>
                  <Textarea
                    rows={2}
                    value={recommendations}
                    onChange={(e) => setRecommendations(e.target.value)}
                    placeholder="Recommended shift pattern, deployment strategy and site readiness…"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                  <Button type="button" variant="outline" onClick={closeSurveyModal}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saveSurveyMutation.isPending}
                    onClick={() => handleSaveSurvey("save_details")}
                  >
                    Save Details
                  </Button>
                  <Button type="submit" disabled={saveSurveyMutation.isPending}>
                    {saveSurveyMutation.isPending ? "Submitting..." : "Submit & Complete"}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Survey Findings & Recommendations
                  </p>
                  <dl className="grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-slate-500">Entry & Exit Observations</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap font-medium text-slate-900">
                        {activeSurvey.entry_exit_observations || "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Existing Security Arrangements</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap font-medium text-slate-900">
                        {activeSurvey.existing_arrangements || "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Risk Observations</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap font-medium text-slate-900">
                        {activeSurvey.risk_observations || "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Equipment Requirements</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap font-medium text-slate-900">
                        {activeSurvey.equipment_requirements || "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Recommended Manpower</dt>
                      <dd className="mt-0.5 font-medium text-slate-900">
                        {activeSurvey.recommended_guards || 0} Guards / {activeSurvey.recommended_supervisors || 0} Supervisors
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Completed By & At</dt>
                      <dd className="mt-0.5 font-medium text-slate-900">
                        {activeSurvey.completed_by_name || "Not recorded"}
                        {activeSurvey.completed_at ? ` · ${new Date(activeSurvey.completed_at).toLocaleString()}` : ""}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-slate-500">Overall Recommendations</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap font-medium text-slate-900">
                        {activeSurvey.recommendations || "Not recorded"}
                      </dd>
                    </div>
                  </dl>
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                  {activeSurvey.status === "completed" &&
                    activeSurvey.review_status === "approved" &&
                    can("crm", "create") && (
                      <Button
                        onClick={() => {
                          closeSurveyModal();
                          navigate(`/app/admin/crm/quotations?requestId=${activeSurvey.deployment_request_id}`);
                        }}
                      >
                        <FileText className="mr-1.5 h-3.5 w-3.5" /> Prepare Quotation
                      </Button>
                    )}
                  <Button type="button" variant="outline" onClick={closeSurveyModal}>
                    Close
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type QuoteFormLineItem = {
  id: string;
  category: "guard" | "supervisor" | "service";
  designation: string;
  description: string;
  quantity: number;
  unitPrice: number;
  billingUnit: string;
  isManpowerLocked: boolean;
};

type QuotePrefill = {
  leadId: string | null;
  leadCode: string | null;
  deploymentRequestId: string;
  requestCode: string;
  siteSurveyId: string | null;
  surveyCode: string | null;
  surveyStatus: string | null;
  surveyReviewStatus: string | null;
  companyName: string;
  contactPerson: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  serviceLocation: string | null;
  salesExecutiveId: string | null;
  salesExecutiveName: string | null;
  expectedStartDate: string;
  contractMonths: number;
  approvedGuards: number;
  approvedSupervisors: number;
};

function buildDefaultLineItems(guards: number, supervisors: number): QuoteFormLineItem[] {
  const items: QuoteFormLineItem[] = [];
  if (guards > 0) {
    items.push({
      id: "li-guard",
      category: "guard",
      designation: "Security Guard",
      description: "Trained PSARA-compliant uniformed security guard (8-hr shift)",
      quantity: guards,
      unitPrice: 22000,
      billingUnit: "Per Month",
      isManpowerLocked: true,
    });
  }
  if (supervisors > 0) {
    items.push({
      id: "li-sup",
      category: "supervisor",
      designation: "Site Supervisor",
      description: "Field security supervisor for shift inspection & reporting",
      quantity: supervisors,
      unitPrice: 28000,
      billingUnit: "Per Month",
      isManpowerLocked: true,
    });
  }
  if (items.length === 0) {
    items.push({
      id: "li-service-1",
      category: "service",
      designation: "Security Services",
      description: "Manned guarding and site protection service",
      quantity: 1,
      unitPrice: 22000,
      billingUnit: "Per Month",
      isManpowerLocked: false,
    });
  }
  return items;
}

export function QuotationsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialRequestId = searchParams.get("requestId") || "";
  const [contractQuotationId, setContractQuotationId] = useState<string | null>(null);
  const [openMenuQuoteId, setOpenMenuQuoteId] = useState<string | null>(null);

  const [formMode, setFormMode] = useState<"create" | "edit" | "revise" | null>(
    initialRequestId ? "create" : null,
  );
  const [editingQuote, setEditingQuote] = useState<any | null>(null);
  const [viewingQuote, setViewingQuote] = useState<any | null>(null);
  const [respondingQuote, setRespondingQuote] = useState<any | null>(null);
  const [responseStatus, setResponseStatus] = useState<"negotiation" | "accepted" | "rejected" | "expired">("accepted");
  const [responseNotes, setResponseNotes] = useState("");

  const [selectedRequestId, setSelectedRequestId] = useState(initialRequestId);
  const [prefill, setPrefill] = useState<QuotePrefill | null>(null);
  const [prefillLoading, setPrefillLoading] = useState(false);

  const [quotationDate, setQuotationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState(() =>
    new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10),
  );
  const [serviceTitle, setServiceTitle] = useState("Manned Guarding & Security Services");
  const [serviceStartDate, setServiceStartDate] = useState("");
  const [contractMonths, setContractMonths] = useState("12");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "quarterly" | "annual" | "one_time">("monthly");
  const [lineItems, setLineItems] = useState<QuoteFormLineItem[]>([]);
  const [manpowerUnlocked, setManpowerUnlocked] = useState(false);
  const [manpowerOverrideReason, setManpowerOverrideReason] = useState("");
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("fixed");
  const [discountValue, setDiscountValue] = useState("0");
  const [taxTreatment, setTaxTreatment] = useState<"gst_18" | "igst_18" | "gst_5" | "exempt">("gst_18");
  const [paymentTerms, setPaymentTerms] = useState("Monthly billing; payment due within 15 days of invoice date.");
  const [serviceTerms, setServiceTerms] = useState(
    "Includes PSARA-verified personnel, statutory PF/ESIC compliance, and 24x7 control room support.",
  );
  const [notes, setNotes] = useState("");
  const [internalRemarks, setInternalRemarks] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-quotations"],
    queryFn: () => api<{ quotations: any[] }>("/crm/quotations"),
  });

  const { data: reqData } = useQuery({
    queryKey: ["crm-deployment-requests"],
    queryFn: () => api<{ requests: any[] }>("/deployment-requests"),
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

  const loadPrefill = async (requestId: string, resetItems = true) => {
    if (!requestId) {
      setPrefill(null);
      if (resetItems) setLineItems([]);
      return;
    }
    setPrefillLoading(true);
    try {
      const res = await api<{ prefill: QuotePrefill }>(`/crm/quotations/prefill/${requestId}`);
      setPrefill(res.prefill);
      if (resetItems) {
        setServiceStartDate(res.prefill.expectedStartDate);
        setContractMonths(String(res.prefill.contractMonths || 12));
        setLineItems(buildDefaultLineItems(res.prefill.approvedGuards, res.prefill.approvedSupervisors));
        setManpowerUnlocked(false);
        setManpowerOverrideReason("");
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPrefillLoading(false);
    }
  };

  useEffect(() => {
    if (initialRequestId) {
      setFormMode("create");
      setEditingQuote(null);
      setSelectedRequestId(initialRequestId);
      void loadPrefill(initialRequestId, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRequestId]);

  const openCreateForm = () => {
    setFormMode("create");
    setEditingQuote(null);
    setSelectedRequestId("");
    setPrefill(null);
    setQuotationDate(new Date().toISOString().slice(0, 10));
    setValidUntil(new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10));
    setServiceTitle("Manned Guarding & Security Services");
    setServiceStartDate("");
    setContractMonths("12");
    setBillingCycle("monthly");
    setLineItems([]);
    setManpowerUnlocked(false);
    setManpowerOverrideReason("");
    setDiscountType("fixed");
    setDiscountValue("0");
    setTaxTreatment("gst_18");
    setPaymentTerms("Monthly billing; payment due within 15 days of invoice date.");
    setServiceTerms("Includes PSARA-verified personnel, statutory PF/ESIC compliance, and 24x7 control room support.");
    setNotes("");
    setInternalRemarks("");
    setFormError(null);
  };

  const openFromExistingQuote = (q: any, mode: "edit" | "revise") => {
    setFormMode(mode);
    setEditingQuote(q);
    setSelectedRequestId(q.deployment_request_id);
    setQuotationDate(q.quotation_date || new Date().toISOString().slice(0, 10));
    setValidUntil(q.valid_until || new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10));
    setServiceTitle(q.service_title || "Manned Guarding & Security Services");
    setServiceStartDate(q.service_start_date || "");
    setContractMonths(String(q.contract_months || 12));
    setBillingCycle(q.billing_cycle || "monthly");
    setDiscountType(q.discount_type || "fixed");
    setDiscountValue(String(q.discount_value ?? q.discount_amount ?? 0));
    setTaxTreatment(q.tax_treatment || "gst_18");
    setPaymentTerms(q.payment_terms || "");
    setServiceTerms(q.service_terms || "");
    setNotes(q.notes || "");
    setInternalRemarks(q.internal_remarks || "");
    setManpowerOverrideReason(q.manpower_override_reason || "");
    setManpowerUnlocked(Boolean(q.manpower_override_reason));
    setLineItems(
      (q.line_items || []).map((li: any, idx: number) => ({
        id: li.id || `li-${idx}`,
        category: li.category || "service",
        designation: li.designation || li.description || "Security Service",
        description: li.description || "",
        quantity: Number(li.quantity || 1),
        unitPrice: Number(li.unitPrice || 0),
        billingUnit: li.billingUnit || "Per Month",
        isManpowerLocked: Boolean(li.isManpowerLocked ?? (li.category === "guard" || li.category === "supervisor")),
      })),
    );
    setFormError(null);
    void loadPrefill(q.deployment_request_id, false);
  };

  const closeForm = () => {
    setFormMode(null);
    setEditingQuote(null);
    setFormError(null);
    if (searchParams.has("requestId")) {
      searchParams.delete("requestId");
      setSearchParams(searchParams, { replace: true });
    }
  };

  const totals = calculateQuotationTotals({
    lineItems: lineItems.map((li) => ({ quantity: Number(li.quantity || 0), unitPrice: Number(li.unitPrice || 0) })),
    discountType,
    discountValue: Number(discountValue || 0),
    taxTreatment,
    contractMonths: Number(contractMonths || 12),
    billingCycle,
  });

  const saveQuoteMutation = useMutation({
    mutationFn: async ({ mode, payload }: { mode: "draft" | "finalize"; payload: Record<string, unknown> }) => {
      if (formMode === "edit" && editingQuote) {
        return api(`/crm/quotations/${editingQuote.id}`, { method: "PATCH", json: { ...payload, mode } });
      }
      if (formMode === "revise" && editingQuote) {
        return api(`/crm/quotations/${editingQuote.id}/revise`, { method: "POST", json: { ...payload, mode } });
      }
      return api("/crm/quotations", { method: "POST", json: { ...payload, mode } });
    },
    onSuccess: (_res, variables) => {
      toast.success(
        formMode === "revise"
          ? "Quotation revised"
          : variables.mode === "draft"
            ? "Quotation saved as draft"
            : "Quotation finalized & created",
      );
      closeForm();
      void qc.invalidateQueries({ queryKey: ["crm-quotations"] });
      void qc.invalidateQueries({ queryKey: ["crm-deployment-requests"] });
      void qc.invalidateQueries({ queryKey: ["crm-leads"] });
    },
    onError: (err: Error) => {
      setFormError(err.message);
      toast.error(err.message);
    },
  });

  const sendMutation = useMutation({
    mutationFn: (id: string) => api(`/crm/quotations/${id}/send`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Quotation sent to customer");
      void qc.invalidateQueries({ queryKey: ["crm-quotations"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => api(`/crm/quotations/${id}/approve`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Quotation approved");
      void qc.invalidateQueries({ queryKey: ["crm-quotations"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const responseMutation = useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: string; notes: string }) =>
      api(`/crm/quotations/${id}/response`, { method: "POST", json: { status, responseNotes: notes } }),
    onSuccess: () => {
      toast.success("Customer response recorded");
      setRespondingQuote(null);
      setResponseNotes("");
      void qc.invalidateQueries({ queryKey: ["crm-quotations"] });
      void qc.invalidateQueries({ queryKey: ["crm-leads"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const convertContractMutation = useMutation({
    mutationFn: (quotationId: string) =>
      api("/crm/contracts/approve", { method: "POST", json: { quotationId } }),
    onSuccess: () => {
      toast.success("Contract created and approved");
      void qc.invalidateQueries({ queryKey: ["crm-quotations"] });
      void qc.invalidateQueries({ queryKey: ["admin-contracts"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const validateAndSubmit = (mode: "draft" | "finalize") => {
    setFormError(null);
    if (!selectedRequestId) {
      setFormError("Please select a Deployment Request.");
      return;
    }
    if (!validUntil) {
      setFormError("Valid Until date is required.");
      return;
    }
    if (lineItems.length === 0) {
      setFormError("At least one service line item is required.");
      return;
    }
    for (const li of lineItems) {
      if (!li.description.trim() || Number(li.quantity) <= 0 || Number(li.unitPrice) < 0) {
        setFormError("Every line item must have a description, quantity > 0, and unit rate >= 0.");
        return;
      }
    }
    const discVal = Number(discountValue || 0);
    if (discVal < 0 || (discountType === "percent" && discVal > 100) || (discountType === "fixed" && discVal > totals.subtotal)) {
      setFormError("Discount value is invalid for the current subtotal.");
      return;
    }
    if (manpowerUnlocked && !manpowerOverrideReason.trim()) {
      setFormError("Please enter a Manpower Override Reason when modifying approved quantities.");
      return;
    }

    saveQuoteMutation.mutate({
      mode,
      payload: {
        deploymentRequestId: selectedRequestId,
        leadId: prefill?.leadId ?? editingQuote?.lead_id ?? null,
        siteSurveyId: prefill?.siteSurveyId ?? editingQuote?.site_survey_id ?? null,
        salesExecutiveId: prefill?.salesExecutiveId ?? editingQuote?.sales_executive_id ?? null,
        quotationDate,
        validUntil,
        serviceTitle: serviceTitle.trim() || "Manned Guarding & Security Services",
        serviceStartDate: serviceStartDate || prefill?.expectedStartDate || quotationDate,
        contractMonths: Number(contractMonths || 12),
        billingCycle,
        discountType,
        discountValue: discVal,
        taxTreatment,
        amount: totals.monthlyTotal,
        currency: "INR",
        paymentTerms: paymentTerms.trim() || null,
        serviceTerms: serviceTerms.trim() || null,
        notes: notes.trim() || null,
        internalRemarks: internalRemarks.trim() || null,
        manpowerOverrideReason: manpowerOverrideReason.trim() || null,
        lineItems: lineItems.map((li) => ({
          id: li.id,
          category: li.category,
          designation: li.designation,
          description: li.description,
          quantity: Number(li.quantity),
          unitPrice: Number(li.unitPrice),
          billingUnit: li.billingUnit,
          isManpowerLocked: li.isManpowerLocked,
        })),
      },
    });
  };

  const handleDownloadPdf = (q: any) => {
    try {
      const items = q.line_items || [];
      const subtotal = Number(q.subtotal || q.amount || 0);
      const discountAmount = Number(q.discount_amount || 0);
      const taxableAmount = Number(q.taxable_amount || Math.max(0, subtotal - discountAmount));
      const taxRate = Number(q.tax_rate ?? 18);
      const taxAmount = Number(q.tax_amount || 0);
      const monthlyTotal = Number(q.monthly_total || q.amount || 0);
      const contractTotal = Number(q.contract_total || monthlyTotal * Number(q.contract_months || 12));
      openQuotationPdfWindow({
        quoteCode: q.quote_code,
        versionNumber: q.version_number,
        quotationDate: q.quotation_date || q.created_at?.slice(0, 10),
        validUntil: q.valid_until,
        serviceTitle: q.service_title,
        serviceStartDate: q.service_start_date,
        contractMonths: q.contract_months,
        billingCycle: q.billing_cycle,
        companyName: q.organization_name,
        contactPerson: q.contact_name,
        contactEmail: q.contact_email,
        contactPhone: q.contact_phone,
        serviceLocation: [q.location_address, q.city, q.state, q.pincode].filter(Boolean).join(", "),
        requestCode: q.request_code,
        leadCode: q.lead_code,
        surveyCode: q.survey_code,
        salesExecutiveName: q.sales_executive_name,
        lineItems: items,
        subtotal,
        discountAmount,
        taxableAmount,
        taxRate,
        taxAmount,
        monthlyTotal,
        contractTotal,
        paymentTerms: q.payment_terms,
        serviceTerms: q.service_terms,
        notes: q.notes,
        branding: brandingData?.branding ?? null,
      });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handlePreviewDraftPdf = () => {
    if (!prefill && !editingQuote) {
      toast.error("Select a Deployment Request first to preview.");
      return;
    }
    try {
      openQuotationPdfWindow({
        quoteCode: editingQuote?.quote_code || "DRAFT-PREVIEW",
        versionNumber: editingQuote?.version_number || 1,
        quotationDate,
        validUntil,
        serviceTitle,
        serviceStartDate,
        contractMonths: Number(contractMonths || 12),
        billingCycle,
        companyName: prefill?.companyName || editingQuote?.organization_name || "Customer",
        contactPerson: prefill?.contactPerson || editingQuote?.contact_name,
        contactEmail: prefill?.contactEmail || editingQuote?.contact_email,
        contactPhone: prefill?.contactPhone || editingQuote?.contact_phone,
        serviceLocation: prefill?.serviceLocation,
        requestCode: prefill?.requestCode || editingQuote?.request_code,
        leadCode: prefill?.leadCode || editingQuote?.lead_code,
        surveyCode: prefill?.surveyCode || editingQuote?.survey_code,
        salesExecutiveName: prefill?.salesExecutiveName || editingQuote?.sales_executive_name,
        lineItems,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxableAmount: totals.taxableAmount,
        taxRate: totals.taxRate,
        taxAmount: totals.taxAmount,
        monthlyTotal: totals.monthlyTotal,
        contractTotal: totals.contractTotal,
        paymentTerms,
        serviceTerms,
        notes,
        branding: brandingData?.branding ?? null,
      });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "quote_code",
      header: "Quotation",
      cell: ({ row }) => (
        <div className="whitespace-nowrap">
          <p className="font-mono text-xs font-semibold text-slate-900">{row.original.quote_code}</p>
          <p className="text-[11px] text-slate-500">v{row.original.version_number || 1}</p>
        </div>
      ),
    },
    {
      accessorKey: "organization_name",
      header: "Customer & Request",
      cell: ({ row }) => (
        <div className="max-w-[145px]">
          <p className="truncate font-semibold text-slate-900" title={row.original.organization_name}>
            {row.original.organization_name}
          </p>
          <p className="truncate font-mono text-[11px] text-slate-500">{row.original.request_code}</p>
        </div>
      ),
    },
    {
      accessorKey: "amount",
      header: "Amount & Manpower",
      cell: ({ row }) => {
        const items: any[] = row.original.line_items || [];
        const g = items.filter((i) => i.category === "guard").reduce((s, i) => s + Number(i.quantity || 0), 0);
        const sup = items.filter((i) => i.category === "supervisor").reduce((s, i) => s + Number(i.quantity || 0), 0);
        return (
          <div className="whitespace-nowrap text-xs">
            <p className="font-semibold text-slate-900">{formatINR(row.original.monthly_total || row.original.amount)}</p>
            <p className="text-[11px] text-slate-500">
              {g || row.original.guards_required || 0}G / {sup || row.original.supervisors_required || 0}S · {row.original.billing_cycle || "monthly"}
            </p>
          </div>
        );
      },
    },
    {
      accessorKey: "sales_executive_name",
      header: "Executive & Validity",
      cell: ({ row }) => (
        <div className="max-w-[130px] whitespace-nowrap text-xs">
          <p className="truncate font-medium text-slate-800" title={row.original.sales_executive_name || row.original.created_by_name || ""}>
            {row.original.sales_executive_name || row.original.created_by_name || "—"}
          </p>
          <p className="text-[11px] text-slate-500">
            Valid{" "}
            {row.original.valid_until
              ? new Date(row.original.valid_until).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })
              : "—"}
          </p>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-1 whitespace-nowrap">
          <StatusBadge status={row.original.status} />
          <span className="text-[11px] capitalize text-slate-500">
            Approval: {row.original.approval_status || "pending"}
          </span>
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: ({ row }) => {
        const q = row.original;
        const canCreateContract = q.status === "accepted" && q.approval_status === "approved" && !q.existing_contract_id;
        const canApprove = ["draft", "revised", "sent"].includes(q.status) && q.approval_status !== "approved" && can("crm", "approve");
        const canSend = (q.status === "draft" || q.status === "revised") && q.approval_status === "approved" && can("crm", "edit");
        const canRespond = ["sent", "negotiation"].includes(q.status) && q.approval_status === "approved" && can("crm", "edit");
        const canRevise = ["sent", "negotiation", "rejected", "expired"].includes(q.status) && can("crm", "create");
        const canEditDraft = q.status === "draft" && can("crm", "edit");
        const menuOpen = openMenuQuoteId === q.id;

        return (
          <div className="relative flex items-center gap-1 whitespace-nowrap">
            {canCreateContract && can("crm", "approve") ? (
              <Button size="sm" className="h-7 px-2 text-xs" onClick={() => setContractQuotationId(q.id)}>
                <FileText className="mr-1 h-3 w-3" /> Create Contract
              </Button>
            ) : q.existing_contract_id ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => navigate(`/app/admin/clients/contracts?contractId=${q.existing_contract_id}`)}
              >
                <Eye className="mr-1 h-3 w-3" /> View Contract
              </Button>
            ) : canApprove ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: "Approve Commercial Quotation",
                    description: `Approve quotation ${q.quotation_number || q.id} for sending/conversion?`,
                    confirmText: "Approve Quotation",
                    variant: "default",
                  });
                  if (ok) approveMutation.mutate(q.id);
                }}
              >
                <CheckCircle2 className="mr-1 h-3 w-3" /> Approve
              </Button>
            ) : canSend ? (
              <Button size="sm" className="h-7 px-2 text-xs" onClick={() => sendMutation.mutate(q.id)}>
                <Send className="mr-1 h-3 w-3" /> Send
              </Button>
            ) : canRespond ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setRespondingQuote(q);
                  setResponseStatus("accepted");
                  setResponseNotes(q.customer_response_notes || "");
                }}
              >
                Response
              </Button>
            ) : null}

            <Button size="sm" variant="ghost" className="h-7 px-1.5" title="View Details" onClick={() => setViewingQuote(q)}>
              <Eye className="h-3.5 w-3.5" />
            </Button>

            <div className="relative">
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-1.5"
                title="More actions"
                aria-label="More quotation actions"
                onClick={() => setOpenMenuQuoteId(menuOpen ? null : q.id)}
              >
                <MoreVertical className="h-3.5 w-3.5" />
              </Button>
              {menuOpen && (
                <div
                  className="absolute right-0 top-full z-30 mt-1 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
                  onMouseLeave={() => setOpenMenuQuoteId(null)}
                >
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                    onClick={() => {
                      setOpenMenuQuoteId(null);
                      setViewingQuote(q);
                    }}
                  >
                    <Eye className="h-3.5 w-3.5" /> View Details
                  </button>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                    onClick={() => {
                      setOpenMenuQuoteId(null);
                      handleDownloadPdf(q);
                    }}
                  >
                    <Printer className="h-3.5 w-3.5" /> Download PDF
                  </button>
                  {canEditDraft && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                      onClick={() => {
                        setOpenMenuQuoteId(null);
                        openFromExistingQuote(q, "edit");
                      }}
                    >
                      <Edit2 className="h-3.5 w-3.5" /> Edit Draft
                    </button>
                  )}
                  {canRespond && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                      onClick={() => {
                        setOpenMenuQuoteId(null);
                        setRespondingQuote(q);
                        setResponseStatus("accepted");
                        setResponseNotes(q.customer_response_notes || "");
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Record Response
                    </button>
                  )}
                  {canRevise && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                      onClick={() => {
                        setOpenMenuQuoteId(null);
                        openFromExistingQuote(q, "revise");
                      }}
                    >
                      <FileText className="h-3.5 w-3.5" /> Revise Quotation
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotations"
        description="Commercial proposals, dynamic service pricing, GST calculations, revisions and contract conversion."
        breadcrumbs={[{ label: "Sales & CRM", to: "/app/admin/crm" }, { label: "Quotations" }]}
        actions={
          can("crm", "create") ? (
            <Button onClick={() => (formMode ? closeForm() : openCreateForm())} className="gap-1.5">
              <Plus className="h-4 w-4" /> Prepare Quotation
            </Button>
          ) : null
        }
      />

      {formMode && (
        <Card className="border-slate-200 p-6">
          <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <CardTitle>
                {formMode === "edit"
                  ? `Edit Draft Quotation — ${editingQuote?.quote_code}`
                  : formMode === "revise"
                    ? `Revise Quotation — ${editingQuote?.quote_code} → v${(editingQuote?.version_number || 1) + 1}`
                    : "Prepare Quotation"}
              </CardTitle>
              <p className="mt-1 text-xs text-slate-500">
                All commercial totals are calculated automatically and validated on save.
              </p>
            </div>
            <button type="button" onClick={closeForm} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {formError}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {/* 1. Customer & Reference Information */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  1. Customer & Reference Information
                </p>
                <div className="mb-3">
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">Deployment Request *</label>
                  <select
                    value={selectedRequestId}
                    disabled={formMode !== "create"}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedRequestId(id);
                      void loadPrefill(id, true);
                    }}
                    className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm disabled:bg-slate-100"
                  >
                    <option value="">Select Deployment Request…</option>
                    {(reqData?.requests ?? []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.request_code} — {r.organization_name} ({r.status.replaceAll("_", " ")})
                      </option>
                    ))}
                  </select>
                </div>

                {prefillLoading ? (
                  <ListSkeleton rows={2} />
                ) : prefill ? (
                  <dl className="grid gap-3 border-t border-slate-200 pt-3 text-xs sm:grid-cols-3">
                    <div>
                      <dt className="text-slate-500">Lead ID</dt>
                      <dd className="font-mono font-semibold text-slate-900">{prefill.leadCode || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Deployment Request ID</dt>
                      <dd className="font-mono font-semibold text-slate-900">{prefill.requestCode}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Site Survey ID</dt>
                      <dd className="font-mono font-semibold text-slate-900">
                        {prefill.surveyCode || "Not scheduled"}
                        {prefill.surveyReviewStatus ? ` (${prefill.surveyReviewStatus})` : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Company Name</dt>
                      <dd className="font-semibold text-slate-900">{prefill.companyName}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Contact Person</dt>
                      <dd className="font-medium text-slate-900">
                        {prefill.contactPerson || "—"} {prefill.contactPhone ? `· ${prefill.contactPhone}` : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Sales Executive</dt>
                      <dd className="font-medium text-slate-900">{prefill.salesExecutiveName || "Unassigned"}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-slate-500">Service Location</dt>
                      <dd className="font-medium text-slate-900">{prefill.serviceLocation || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Approved Manpower</dt>
                      <dd className="font-semibold text-emerald-700">
                        {prefill.approvedGuards} Guards / {prefill.approvedSupervisors} Supervisors
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </div>

              {/* 2. Quotation Information */}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  2. Quotation Information
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Quotation ID</label>
                    <Input value={editingQuote?.quote_code || "Auto-generated"} readOnly className="bg-slate-50 font-mono text-xs" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Quotation Date *</label>
                    <Input type="date" value={quotationDate} onChange={(e) => setQuotationDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Valid Until *</label>
                    <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">Service Title *</label>
                    <Input value={serviceTitle} onChange={(e) => setServiceTitle(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Service Start Date</label>
                    <Input type="date" value={serviceStartDate} onChange={(e) => setServiceStartDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Contract Duration (Months)</label>
                    <Input type="number" min={1} max={120} value={contractMonths} onChange={(e) => setContractMonths(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Billing Cycle</label>
                    <select
                      value={billingCycle}
                      onChange={(e) => setBillingCycle(e.target.value as any)}
                      className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="quarterly">Quarterly</option>
                      <option value="annual">Annual</option>
                      <option value="one_time">One-time</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 3. Dynamic Service Line Items */}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    3. Service Line Items
                  </p>
                  <div className="flex items-center gap-2">
                    {can("crm", "approve") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => setManpowerUnlocked((v) => !v)}
                      >
                        {manpowerUnlocked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        {manpowerUnlocked ? "Lock Approved Qty" : "Override Approved Qty"}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs"
                      onClick={() =>
                        setLineItems((prev) => [
                          ...prev,
                          {
                            id: `li-${Date.now()}`,
                            category: "service",
                            designation: "",
                            description: "",
                            quantity: 1,
                            unitPrice: 0,
                            billingUnit: "Per Month",
                            isManpowerLocked: false,
                          },
                        ])
                      }
                    >
                      <Plus className="h-3 w-3" /> Add Line Item
                    </Button>
                  </div>
                </div>

                {manpowerUnlocked && (
                  <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <label className="mb-1 block text-xs font-medium text-amber-900">
                      Manpower Override Reason * (required when changing approved survey quantities)
                    </label>
                    <Input
                      value={manpowerOverrideReason}
                      onChange={(e) => setManpowerOverrideReason(e.target.value)}
                      placeholder="Explain why quantity differs from approved site survey…"
                      className="bg-white"
                    />
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-2">Service / Designation</th>
                        <th className="py-2 pr-2">Description</th>
                        <th className="py-2 pr-2 w-20">Qty</th>
                        <th className="py-2 pr-2 w-28">Unit Rate (₹)</th>
                        <th className="py-2 pr-2 w-28">Billing Unit</th>
                        <th className="py-2 pr-2 text-right">Amount</th>
                        <th className="py-2 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lineItems.map((item, idx) => {
                        const qtyLocked = item.isManpowerLocked && !manpowerUnlocked;
                        const rowAmount = Number(item.quantity || 0) * Number(item.unitPrice || 0);
                        return (
                          <tr key={item.id}>
                            <td className="py-2 pr-2">
                              <Input
                                value={item.designation}
                                onChange={(e) =>
                                  setLineItems((prev) =>
                                    prev.map((li, i) => (i === idx ? { ...li, designation: e.target.value } : li)),
                                  )
                                }
                                placeholder="Designation"
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <Input
                                value={item.description}
                                onChange={(e) =>
                                  setLineItems((prev) =>
                                    prev.map((li, i) => (i === idx ? { ...li, description: e.target.value } : li)),
                                  )
                                }
                                placeholder="Service description *"
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <Input
                                type="number"
                                min={1}
                                value={item.quantity}
                                readOnly={qtyLocked}
                                title={qtyLocked ? "Locked to approved site survey quantity" : undefined}
                                onChange={(e) =>
                                  setLineItems((prev) =>
                                    prev.map((li, i) => (i === idx ? { ...li, quantity: Number(e.target.value) } : li)),
                                  )
                                }
                                className={`h-8 text-xs ${qtyLocked ? "bg-slate-100 text-slate-600" : ""}`}
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <Input
                                type="number"
                                min={0}
                                value={item.unitPrice}
                                onChange={(e) =>
                                  setLineItems((prev) =>
                                    prev.map((li, i) => (i === idx ? { ...li, unitPrice: Number(e.target.value) } : li)),
                                  )
                                }
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <select
                                value={item.billingUnit}
                                onChange={(e) =>
                                  setLineItems((prev) =>
                                    prev.map((li, i) => (i === idx ? { ...li, billingUnit: e.target.value } : li)),
                                  )
                                }
                                className="h-8 w-full rounded-md border border-navy/15 bg-white px-2 text-xs"
                              >
                                <option value="Per Month">Per Month</option>
                                <option value="Per Shift">Per Shift</option>
                                <option value="One-time">One-time</option>
                              </select>
                            </td>
                            <td className="py-2 pr-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                              {formatINR(rowAmount)}
                            </td>
                            <td className="py-2 text-right">
                              {lineItems.length > 1 && !qtyLocked && (
                                <button
                                  type="button"
                                  onClick={() => setLineItems((prev) => prev.filter((_, i) => i !== idx))}
                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  aria-label="Remove line item"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 5. Payment & Service Terms */}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  4. Payment, Terms & Internal Remarks
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Payment Terms</label>
                    <Textarea rows={2} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Service Terms & Conditions</label>
                    <Textarea rows={2} value={serviceTerms} onChange={(e) => setServiceTerms(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Additional Notes (Customer-facing)</label>
                    <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Internal Remarks (Hidden from PDF)
                    </label>
                    <Textarea
                      rows={2}
                      value={internalRemarks}
                      onChange={(e) => setInternalRemarks(e.target.value)}
                      placeholder="Margin notes, approval context (never shown to customer)…"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Live Commercial Summary Sidebar */}
            <div className="space-y-4">
              <div className="sticky top-20 rounded-xl border border-slate-200 bg-slate-50 p-5">
                <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Live Commercial Summary
                </p>

                <div className="space-y-3 text-sm">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Discount Type</label>
                      <select
                        value={discountType}
                        onChange={(e) => setDiscountType(e.target.value as "fixed" | "percent")}
                        className="h-8 w-full rounded-md border border-navy/15 bg-white px-2 text-xs"
                      >
                        <option value="fixed">Fixed (₹)</option>
                        <option value="percent">Percent (%)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Discount Value</label>
                      <Input
                        type="number"
                        min={0}
                        max={discountType === "percent" ? 100 : undefined}
                        value={discountValue}
                        onChange={(e) => setDiscountValue(e.target.value)}
                        className="h-8 bg-white text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">GST / Tax Treatment</label>
                    <select
                      value={taxTreatment}
                      onChange={(e) => setTaxTreatment(e.target.value as any)}
                      className="h-8 w-full rounded-md border border-navy/15 bg-white px-2 text-xs"
                    >
                      <option value="gst_18">CGST + SGST (18%)</option>
                      <option value="igst_18">IGST (18%)</option>
                      <option value="gst_5">GST (5%)</option>
                      <option value="exempt">Tax Exempt (0%)</option>
                    </select>
                  </div>

                  <dl className="space-y-2 border-t border-slate-200 pt-3 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Subtotal</dt>
                      <dd className="font-medium text-slate-900">{formatINR(totals.subtotal)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Discount</dt>
                      <dd className="font-medium text-rose-600">-{formatINR(totals.discountAmount)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Taxable Amount</dt>
                      <dd className="font-medium text-slate-900">{formatINR(totals.taxableAmount)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">GST / Tax ({totals.taxRate}%)</dt>
                      <dd className="font-medium text-slate-900">{formatINR(totals.taxAmount)}</dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                      <dt>Monthly Grand Total</dt>
                      <dd className="text-royal">{formatINR(totals.monthlyTotal)}</dd>
                    </div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700">
                      <dt>Total Contract Value ({contractMonths || 12} mo)</dt>
                      <dd>{formatINR(totals.contractTotal)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 flex flex-col gap-2 border-t border-slate-200 pt-4">
                  <Button type="button" onClick={() => validateAndSubmit("finalize")} disabled={saveQuoteMutation.isPending}>
                    {saveQuoteMutation.isPending ? "Saving..." : formMode === "revise" ? "Create Revision" : "Save for Approval"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => validateAndSubmit("draft")}
                    disabled={saveQuoteMutation.isPending}
                  >
                    Save Draft
                  </Button>
                  <Button type="button" variant="ghost" onClick={handlePreviewDraftPdf}>
                    <Printer className="mr-1.5 h-3.5 w-3.5" /> Preview Quotation
                  </Button>
                  <Button type="button" variant="ghost" onClick={closeForm}>
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      <DataTable
        data={data?.quotations ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-quotations.csv"
      />

      {viewingQuote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quote-view-title"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 id="quote-view-title" className="font-display text-lg font-bold text-slate-900">
                    Quotation {viewingQuote.quote_code} (v{viewingQuote.version_number || 1})
                  </h2>
                  <StatusBadge status={viewingQuote.status} />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {viewingQuote.organization_name} · Request: {viewingQuote.request_code}
                  {viewingQuote.survey_code ? ` · Survey: ${viewingQuote.survey_code}` : ""}
                  {viewingQuote.lead_code ? ` · Lead: ${viewingQuote.lead_code}` : ""}
                </p>
              </div>
              <button type="button" onClick={() => setViewingQuote(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
                <div><dt className="text-slate-500">Service Title</dt><dd className="font-semibold text-slate-900">{viewingQuote.service_title || "Manned Guarding"}</dd></div>
                <div><dt className="text-slate-500">Quotation Date</dt><dd className="font-medium text-slate-900">{viewingQuote.quotation_date || viewingQuote.created_at?.slice(0, 10)}</dd></div>
                <div><dt className="text-slate-500">Valid Until</dt><dd className="font-medium text-slate-900">{viewingQuote.valid_until}</dd></div>
                <div><dt className="text-slate-500">Start Date & Duration</dt><dd className="font-medium text-slate-900">{viewingQuote.service_start_date || "—"} ({viewingQuote.contract_months || 12} mo)</dd></div>
                <div><dt className="text-slate-500">Sales Executive</dt><dd className="font-medium text-slate-900">{viewingQuote.sales_executive_name || viewingQuote.created_by_name || "—"}</dd></div>
                <div><dt className="text-slate-500">Approval</dt><dd className="font-medium capitalize text-slate-900">{viewingQuote.approval_status || "pending"} {viewingQuote.approved_by_name ? `(${viewingQuote.approved_by_name})` : ""}</dd></div>
              </dl>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Service</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Rate</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(viewingQuote.line_items || []).map((li: any, idx: number) => (
                      <tr key={idx}>
                        <td className="px-3 py-2">
                          <p className="font-semibold text-slate-900">{li.designation || li.description}</p>
                          {li.designation && <p className="text-slate-500">{li.description}</p>}
                        </td>
                        <td className="px-3 py-2 text-right">{li.quantity}</td>
                        <td className="px-3 py-2 text-right">{formatINR(li.unitPrice)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatINR(Number(li.quantity || 0) * Number(li.unitPrice || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-slate-500">Payment Terms</p>
                  <p className="font-medium text-slate-900">{viewingQuote.payment_terms || "Not recorded"}</p>
                  <p className="mt-2 text-slate-500">Service Terms</p>
                  <p className="font-medium text-slate-900">{viewingQuote.service_terms || "Not recorded"}</p>
                  {viewingQuote.internal_remarks && (
                    <>
                      <p className="mt-2 text-amber-700">Internal Remarks (Staff Only)</p>
                      <p className="font-medium text-slate-900">{viewingQuote.internal_remarks}</p>
                    </>
                  )}
                </div>
                <dl className="space-y-1.5">
                  <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd>{formatINR(viewingQuote.subtotal || viewingQuote.amount)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">Discount</dt><dd>-{formatINR(viewingQuote.discount_amount || 0)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">GST ({viewingQuote.tax_rate ?? 18}%)</dt><dd>{formatINR(viewingQuote.tax_amount || 0)}</dd></div>
                  <div className="flex justify-between border-t pt-1.5 text-sm font-bold"><dt>Monthly Grand Total</dt><dd>{formatINR(viewingQuote.monthly_total || viewingQuote.amount)}</dd></div>
                  <div className="flex justify-between font-semibold"><dt>Contract Value</dt><dd>{formatINR(viewingQuote.contract_total || viewingQuote.amount)}</dd></div>
                </dl>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-4">
              <Button variant="outline" onClick={() => handleDownloadPdf(viewingQuote)}>
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Download PDF
              </Button>
              <Button variant="outline" onClick={() => setViewingQuote(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {respondingQuote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
            <h3 className="font-display text-base font-bold text-slate-900">
              Record Customer Response — {respondingQuote.quote_code}
            </h3>
            <form
              className="mt-4 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                responseMutation.mutate({
                  id: respondingQuote.id,
                  status: responseStatus,
                  notes: responseNotes,
                });
              }}
            >
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Customer Status *</label>
                <select
                  value={responseStatus}
                  onChange={(e) => setResponseStatus(e.target.value as any)}
                  className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
                >
                  <option value="accepted">Accepted (Customer confirms proposal)</option>
                  <option value="negotiation">Negotiation (Price/terms under discussion)</option>
                  <option value="rejected">Rejected (Customer declined)</option>
                  <option value="expired">Expired</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Customer Notes</label>
                <Textarea
                  rows={3}
                  value={responseNotes}
                  onChange={(e) => setResponseNotes(e.target.value)}
                  placeholder="Summary of customer feedback or approval confirmation…"
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setRespondingQuote(null)}>Cancel</Button>
                <Button type="submit" disabled={responseMutation.isPending}>Save Response</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {contractQuotationId && (
        <ContractFormModal
          mode="create"
          quotationId={contractQuotationId}
          onClose={() => setContractQuotationId(null)}
        />
      )}
    </div>
  );
}

export function SalesPipelinePage() {
  const { data, isLoading } = useQuery({
    queryKey: ["crm-pipeline"],
    queryFn: () =>
      api<{
        leadsByStatus: Array<{ status: string; count: number }>;
        requestsByStatus: Array<{ status: string; count: number }>;
        quoteSummary: Array<{ status: string; count: number; value: number }>;
      }>("/crm/pipeline"),
  });

  if (isLoading) return <DashboardSkeleton metrics={4} charts={0} rows={4} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Pipeline"
        description="Real-time stage distribution across leads, deployment requests and quotations."
        breadcrumbs={[{ label: "Sales & CRM", to: "/app/admin/crm" }, { label: "Sales Pipeline" }]}
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardTitle className="mb-3">Lead Stages</CardTitle>
          <div className="space-y-2 text-sm">
            {(data?.leadsByStatus ?? []).map((s) => (
              <div key={s.status} className="flex items-center justify-between border-b border-navy/10 py-1.5 last:border-0">
                <StatusBadge status={s.status} />
                <span className="font-bold">{s.count}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardTitle className="mb-3">Deployment Request Stages</CardTitle>
          <div className="space-y-2 text-sm">
            {(data?.requestsByStatus ?? []).map((s) => (
              <div key={s.status} className="flex items-center justify-between border-b border-navy/10 py-1.5 last:border-0">
                <StatusBadge status={s.status} />
                <span className="font-bold">{s.count}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardTitle className="mb-3">Quotation Pipeline Value</CardTitle>
          <div className="space-y-2 text-sm">
            {(data?.quoteSummary ?? []).map((q) => (
              <div key={q.status} className="flex items-center justify-between border-b border-navy/10 py-1.5 last:border-0">
                <StatusBadge status={q.status} />
                <span className="font-bold">{q.count} · {formatINR(q.value)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function FollowUpsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState("");
  const [selectedExecId, setSelectedExecId] = useState("");
  const [autoFilledExec, setAutoFilledExec] = useState(false);
  const [activeFollowup, setActiveFollowup] = useState<any | null>(null);
  const [modalMode, setModalMode] = useState<"fill" | "view" | null>(null);
  const [conversationNotes, setConversationNotes] = useState("");
  const [outcome, setOutcome] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [interactionAt, setInteractionAt] = useState("");
  const [callDurationMinutes, setCallDurationMinutes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const openFollowupModal = (record: any, mode: "fill" | "view") => {
    setActiveFollowup(record);
    setModalMode(mode);
    setFormError(null);
    setConversationNotes(record.conversation_notes || "");
    setOutcome(record.outcome || "");
    setNextAction(record.next_action || "");
    const defaultLocalNow = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setInteractionAt(record.interaction_at || (mode === "fill" ? defaultLocalNow : ""));
    setCallDurationMinutes(
      record.call_duration_minutes !== null && record.call_duration_minutes !== undefined
        ? String(record.call_duration_minutes)
        : "",
    );
  };

  const closeFollowupModal = () => {
    setActiveFollowup(null);
    setModalMode(null);
    setFormError(null);
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-followups"],
    queryFn: () => api<{ followups: any[] }>("/leads/followups"),
  });

  const { data: leadsData } = useQuery({
    queryKey: ["crm-leads", "all"],
    queryFn: () => api<{ leads: any[] }>("/leads?status=all"),
    enabled: open,
  });

  const { data: execData } = useQuery({
    queryKey: ["crm-lead-executives"],
    queryFn: () => api<{ executives: Array<{ id: string; full_name: string; role: string }> }>("/leads/executives"),
    enabled: open,
  });

  const leads = leadsData?.leads ?? [];
  const executives = execData?.executives ?? [];

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/leads/followups", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Follow-up scheduled");
      setOpen(false);
      setSelectedLeadId("");
      setSelectedExecId("");
      setAutoFilledExec(false);
      void qc.invalidateQueries({ queryKey: ["crm-followups"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateFollowupMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api<{ ok: boolean; status: string }>(`/leads/followups/${id}`, { method: "PATCH", json: body }),
    onSuccess: (_res, variables) => {
      toast.success(
        variables.body.mode === "save_and_complete"
          ? "Follow-up completed"
          : "Follow-up details saved (In Progress)",
      );
      closeFollowupModal();
      void qc.invalidateQueries({ queryKey: ["crm-followups"] });
    },
    onError: (err: Error) => {
      setFormError(err.message);
      toast.error(err.message);
    },
  });

  const handleSaveFollowup = (mode: "save_details" | "save_and_complete") => {
    if (!activeFollowup) return;
    setFormError(null);

    if (mode === "save_and_complete") {
      if (!conversationNotes.trim() || !outcome.trim() || !nextAction.trim()) {
        const msg = "Please fill in Discussion / Conversation Notes, Customer Response / Outcome, and Next Action before completing.";
        setFormError(msg);
        toast.error(msg);
        return;
      }
    }

    const durationNum = callDurationMinutes.trim() ? Number(callDurationMinutes) : null;
    if (durationNum !== null && (Number.isNaN(durationNum) || durationNum < 0 || durationNum > 1440)) {
      const msg = "Call duration must be between 0 and 1440 minutes.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    updateFollowupMutation.mutate({
      id: activeFollowup.id,
      body: {
        mode,
        conversationNotes: conversationNotes.trim() || null,
        outcome: outcome.trim() || null,
        nextAction: nextAction.trim() || null,
        interactionAt: interactionAt.trim() || null,
        callDurationMinutes: durationNum,
      },
    });
  };

  const columns: ColumnDef<any>[] = [
    { accessorKey: "followup_type", header: "Type", cell: ({ row }) => <span className="capitalize">{row.original.followup_type}</span> },
    {
      accessorKey: "lead_name",
      header: "Lead / Prospect",
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.lead_org || row.original.lead_name || "General"}</p>
          {row.original.lead_code && <p className="font-mono text-xs text-slate-500">{row.original.lead_code}</p>}
        </div>
      ),
    },
    { accessorKey: "assigned_name", header: "Sales Executive", cell: ({ row }) => row.original.assigned_name || "—" },
    { accessorKey: "scheduled_at", header: "Scheduled", cell: ({ row }) => new Date(row.original.scheduled_at).toLocaleString() },
    { accessorKey: "priority", header: "Priority", cell: ({ row }) => <StatusBadge status={row.original.priority} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: ({ row }) => {
        const f = row.original;
        const isEditableStatus = f.status === "scheduled" || f.status === "in_progress";
        if (isEditableStatus && can("crm", "edit")) {
          return (
            <Button size="sm" variant="outline" onClick={() => openFollowupModal(f, "fill")}>
              <ClipboardCheck className="mr-1 h-3.5 w-3.5" /> Fill Follow-up
            </Button>
          );
        }
        return (
          <Button size="sm" variant="ghost" onClick={() => openFollowupModal(f, "view")}>
            <Eye className="mr-1 h-3.5 w-3.5" /> View Details
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Follow-ups"
        description="Track scheduled sales calls, meetings and overdue prospect follow-ups."
        breadcrumbs={[{ label: "Sales & CRM", to: "/app/admin/crm" }, { label: "Follow-ups" }]}
        actions={
          can("crm", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Schedule Follow-up
            </Button>
          ) : null
        }
      />

      {open && (
        <Card className="max-w-3xl">
          <CardTitle className="mb-4">Schedule Follow-up</CardTitle>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                leadId: selectedLeadId || undefined,
                assignedTo: selectedExecId || undefined,
                followupType: fd.get("followupType"),
                scheduledAt: fd.get("scheduledAt"),
                priority: fd.get("priority"),
                notes: fd.get("notes"),
              });
            }}
          >
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Select Lead / Prospect *</label>
              <select
                required
                value={selectedLeadId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedLeadId(id);
                  const found = leads.find((l) => l.id === id);
                  if (found?.assigned_to) {
                    setSelectedExecId(found.assigned_to);
                    setAutoFilledExec(true);
                  } else {
                    setAutoFilledExec(false);
                  }
                }}
                className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
              >
                <option value="">Select a lead / prospect…</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.organization || l.name} — {l.lead_code || l.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700">Assigned Sales Executive *</label>
                {autoFilledExec && <span className="text-[11px] font-medium text-emerald-600">Auto-filled from lead</span>}
              </div>
              <select
                required
                value={selectedExecId}
                onChange={(e) => {
                  setSelectedExecId(e.target.value);
                  setAutoFilledExec(false);
                }}
                className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
              >
                <option value="">Select sales executive…</option>
                {executives.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Follow-up Type *</label>
                <select name="followupType" required className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm">
                  <option value="call">Phone Call</option>
                  <option value="meeting">Site Meeting</option>
                  <option value="email">Email Follow-up</option>
                  <option value="whatsapp">WhatsApp / Message</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Priority</label>
                <select name="priority" defaultValue="medium" className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm">
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Scheduled Date & Time *</label>
              <Input name="scheduledAt" type="datetime-local" required />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Notes / Agenda</label>
              <Input name="notes" placeholder="Discuss guard requirements, budget and duty timings." />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Saving..." : "Save Follow-up"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.followups ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />

      {activeFollowup && modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="followup-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 id="followup-modal-title" className="font-display text-lg font-bold text-slate-900">
                    {modalMode === "fill" ? "Fill Follow-up Details" : "Follow-up Details"}
                  </h2>
                  <StatusBadge status={activeFollowup.status} />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {activeFollowup.lead_org || activeFollowup.lead_name || "General Prospect"}
                  {activeFollowup.lead_code ? ` · ${activeFollowup.lead_code}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={closeFollowupModal}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Scheduled Information
                </p>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-500">Lead ID & Company</dt>
                    <dd className="font-medium text-slate-900">
                      {activeFollowup.lead_code || activeFollowup.lead_id || "—"} · {activeFollowup.lead_org || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Contact Person</dt>
                    <dd className="font-medium text-slate-900">
                      {activeFollowup.lead_name || "—"}
                      {activeFollowup.lead_phone ? ` · ${activeFollowup.lead_phone}` : ""}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Assigned Sales Executive</dt>
                    <dd className="font-medium text-slate-900">{activeFollowup.assigned_name || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Follow-up Type & Priority</dt>
                    <dd className="flex items-center gap-2 font-medium capitalize text-slate-900">
                      <span>{activeFollowup.followup_type}</span>
                      <StatusBadge status={activeFollowup.priority || "medium"} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Scheduled Date & Time</dt>
                    <dd className="font-medium text-slate-900">
                      {activeFollowup.scheduled_at ? new Date(activeFollowup.scheduled_at).toLocaleString() : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Original Notes / Agenda</dt>
                    <dd className="font-medium text-slate-800">{activeFollowup.notes || "Not recorded"}</dd>
                  </div>
                </dl>
              </div>

              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}

              {modalMode === "fill" ? (
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveFollowup("save_and_complete");
                  }}
                >
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Discussion / Conversation Notes *
                    </label>
                    <Textarea
                      value={conversationNotes}
                      onChange={(e) => setConversationNotes(e.target.value)}
                      rows={3}
                      placeholder="Summarize what was discussed with the customer (requirements, budget, objections, timelines)..."
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Customer Response / Outcome *
                      </label>
                      <Input
                        value={outcome}
                        onChange={(e) => setOutcome(e.target.value)}
                        placeholder="e.g. Interested, Requested revised quote"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Next Action *
                      </label>
                      <Input
                        value={nextAction}
                        onChange={(e) => setNextAction(e.target.value)}
                        placeholder="e.g. Schedule site survey / Send proposal"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Actual Interaction Date & Time
                      </label>
                      <Input
                        type="datetime-local"
                        value={interactionAt}
                        onChange={(e) => setInteractionAt(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Call Duration (minutes, optional)
                      </label>
                      <Input
                        type="number"
                        min={0}
                        max={1440}
                        value={callDurationMinutes}
                        onChange={(e) => setCallDurationMinutes(e.target.value)}
                        placeholder="e.g. 15"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                    <Button type="button" variant="outline" onClick={closeFollowupModal}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={updateFollowupMutation.isPending}
                      onClick={() => handleSaveFollowup("save_details")}
                    >
                      Save Details
                    </Button>
                    <Button type="submit" disabled={updateFollowupMutation.isPending}>
                      {updateFollowupMutation.isPending ? "Saving..." : "Save & Complete"}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Customer Conversation Details
                    </p>
                    <dl className="grid gap-3 text-sm sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-slate-500">Discussion / Conversation Notes</dt>
                        <dd className="mt-0.5 whitespace-pre-wrap font-medium text-slate-900">
                          {activeFollowup.conversation_notes || "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Customer Response / Outcome</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {activeFollowup.outcome || "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Next Action</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {activeFollowup.next_action || "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Actual Interaction Date & Time</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {activeFollowup.interaction_at
                            ? new Date(activeFollowup.interaction_at).toLocaleString()
                            : "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Call Duration</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {activeFollowup.call_duration_minutes !== null &&
                          activeFollowup.call_duration_minutes !== undefined
                            ? `${activeFollowup.call_duration_minutes} min`
                            : "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Completed By</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {activeFollowup.completed_by_name || "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Completed At</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">
                          {activeFollowup.completed_at
                            ? new Date(activeFollowup.completed_at).toLocaleString()
                            : "Not recorded"}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex justify-end border-t border-slate-200 pt-4">
                    <Button type="button" variant="outline" onClick={closeFollowupModal}>
                      Close
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
