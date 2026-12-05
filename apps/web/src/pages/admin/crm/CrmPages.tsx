import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowRight, CheckCircle2, ClipboardCheck, FileText, Plus, Printer } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/utils";
import { useAuth } from "@/lib/auth";

const LEAD_STATUS_META: Record<string, { label: string; meaning: string }> = {
  new: { label: "New", meaning: "Customer has made an enquiry." },
  assigned: { label: "Assigned", meaning: "Sales executive is assigned." },
  contacted: { label: "Contacted", meaning: "Customer has been contacted." },
  qualified: { label: "Qualified", meaning: "Customer has a genuine requirement." },
  quotation_sent: { label: "Quotation Sent", meaning: "Pricing has been shared." },
  negotiation: { label: "Negotiation", meaning: "Price or terms are being discussed." },
  follow_up: { label: "Follow-up", meaning: "Waiting for customer response." },
  won: { label: "Won", meaning: "Customer confirms the deal." },
  lost: { label: "Lost", meaning: "Customer rejects the deal." },
};

const LEAD_TRANSITIONS: Record<string, string[]> = {
  new: ["assigned", "contacted", "qualified", "lost"],
  assigned: ["contacted", "qualified", "follow_up", "lost"],
  contacted: ["qualified", "quotation_sent", "follow_up", "lost"],
  qualified: ["quotation_sent", "negotiation", "follow_up", "won", "lost"],
  proposal: ["negotiation", "follow_up", "won", "lost"],
  quotation_sent: ["negotiation", "follow_up", "won", "lost"],
  negotiation: ["quotation_sent", "follow_up", "won", "lost"],
  follow_up: ["contacted", "qualified", "quotation_sent", "negotiation", "won", "lost"],
  won: [],
  lost: ["assigned", "contacted", "follow_up"],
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
    { accessorKey: "lead_code", header: "Lead ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.lead_code || row.original.id.slice(0, 8)}</span> },
    {
      accessorKey: "name",
      header: "Contact & Company",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.organization || row.original.name}</p>
          <p className="text-xs text-slategray">{row.original.name} · {row.original.phone || row.original.email}</p>
        </div>
      ),
    },
    { accessorKey: "service_requirement", header: "Service", cell: ({ row }) => row.original.service_requirement || row.original.source },
    { accessorKey: "location", header: "Location", cell: ({ row }) => row.original.location || "—" },
    {
      accessorKey: "assigned_name",
      header: "Sales Executive",
      cell: ({ row }) => {
        const l = row.original;
        if (!can("crm", "edit")) {
          return <span className="text-xs">{l.assigned_name || "Unassigned"}</span>;
        }
        return (
          <select
            aria-label={`Assign executive for ${l.name}`}
            value={l.assigned_to || ""}
            disabled={assignMutation.isPending}
            onChange={(e) => {
              if (e.target.value) {
                assignMutation.mutate({ id: l.id, assignedTo: e.target.value });
              }
            }}
            className="h-8 max-w-[160px] rounded-md border border-navy/15 bg-white px-2 text-xs"
          >
            <option value="">Unassigned</option>
            {executives.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.full_name}
              </option>
            ))}
          </select>
        );
      },
    },
    { accessorKey: "priority", header: "Priority", cell: ({ row }) => <StatusBadge status={row.original.priority || "medium"} /> },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const st = row.original.status;
        const meta = LEAD_STATUS_META[st];
        return (
          <div title={meta?.meaning}>
            <StatusBadge status={st} label={meta?.label} />
            {row.original.lost_reason && st === "lost" && (
              <p className="mt-1 max-w-[160px] truncate text-[11px] text-rose-600" title={row.original.lost_reason}>
                {row.original.lost_reason}
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "Workflow",
      enableHiding: false,
      cell: ({ row }) => {
        const l = row.original;
        const nextStatuses = LEAD_TRANSITIONS[l.status] ?? [];
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {can("crm", "edit") && nextStatuses.length > 0 && (
              <select
                aria-label={`Update status for ${l.name}`}
                value=""
                disabled={statusMutation.isPending}
                onChange={(e) => {
                  const next = e.target.value;
                  if (!next) return;
                  if (next === "lost") {
                    setLostTarget({ id: l.id, name: l.organization || l.name });
                    setLostReason("");
                  } else {
                    statusMutation.mutate({ id: l.id, status: next });
                  }
                }}
                className="h-8 rounded-md border border-navy/15 bg-white px-2 text-xs"
              >
                <option value="">Move status…</option>
                {nextStatuses.map((st) => (
                  <option key={st} value={st}>
                    {LEAD_STATUS_META[st]?.label || st}
                  </option>
                ))}
              </select>
            )}
            {!l.converted_request_id && l.status !== "lost" && can("crm", "create") && (
              <Button size="sm" onClick={() => convertMutation.mutate(l.id)} className="gap-1">
                Convert <ArrowRight className="h-3 w-3" />
              </Button>
            )}
            {l.converted_request_id && <span className="text-xs text-emerald-700 font-medium">Converted</span>}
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

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-deployment-requests"],
    queryFn: () => api<{ requests: any[] }>("/deployment-requests"),
  });

  const scheduleSurveyMutation = useMutation({
    mutationFn: (deploymentRequestId: string) =>
      api("/crm/site-surveys", {
        method: "POST",
        json: {
          deploymentRequestId,
          scheduledAt: new Date(Date.now() + 86400_000).toISOString(),
          findings: "Scheduled by Sales/Operations",
        },
      }),
    onSuccess: () => {
      toast.success("Site survey scheduled");
      void qc.invalidateQueries({ queryKey: ["crm-deployment-requests"] });
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
    },
    onError: (err: Error) => toast.error(err.message),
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
      cell: ({ row }) =>
        row.original.status === "submitted" && can("crm", "edit") ? (
          <Button size="sm" variant="outline" onClick={() => scheduleSurveyMutation.mutate(row.original.id)}>
            Schedule Survey
          </Button>
        ) : null,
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
    </div>
  );
}

export function SiteSurveysPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [completing, setCompleting] = useState<any | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-surveys"],
    queryFn: () => api<{ surveys: any[] }>("/crm/site-surveys"),
  });

  const { data: surveyorData } = useQuery({
    queryKey: ["crm-surveyors"],
    queryFn: () => api<{ surveyors: Array<{ id: string; full_name: string; role: string }> }>("/crm/surveyors"),
  });
  const surveyors = surveyorData?.surveyors ?? [];

  const assignSurveyorMutation = useMutation({
    mutationFn: ({ id, surveyorId }: { id: string; surveyorId: string }) =>
      api(`/crm/site-surveys/${id}/assign`, { method: "POST", json: { surveyorId } }),
    onSuccess: () => {
      toast.success("Surveyor assigned");
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const completeMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`/crm/site-surveys/${id}/complete`, { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Survey findings submitted");
      setCompleting(null);
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approved" | "changes_requested" }) =>
      api(`/crm/site-surveys/${id}/review`, { method: "POST", json: { decision } }),
    onSuccess: () => {
      toast.success("Survey review recorded");
      void qc.invalidateQueries({ queryKey: ["crm-surveys"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "request_code", header: "Request", cell: ({ row }) => <span className="font-mono text-xs">{row.original.request_code}</span> },
    {
      accessorKey: "organization_name",
      header: "Site / Client",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.organization_name}</p>
          {(row.original.city || row.original.state) && (
            <p className="text-xs text-slategray">{[row.original.city, row.original.state].filter(Boolean).join(", ")}</p>
          )}
        </div>
      ),
    },
    {
      accessorKey: "surveyor_name",
      header: "Assigned Surveyor",
      cell: ({ row }) => {
        const s = row.original;
        if (!can("crm", "edit")) {
          return <span className="text-xs">{s.surveyor_name || "Unassigned"}</span>;
        }
        return (
          <select
            aria-label={`Assign surveyor for ${s.organization_name}`}
            value={s.surveyor_id || ""}
            disabled={assignSurveyorMutation.isPending}
            onChange={(e) => {
              if (e.target.value) {
                assignSurveyorMutation.mutate({ id: s.id, surveyorId: e.target.value });
              }
            }}
            className="h-8 max-w-[170px] rounded-md border border-navy/15 bg-white px-2 text-xs"
          >
            <option value="">Assign surveyor…</option>
            {surveyors.map((sv) => (
              <option key={sv.id} value={sv.id}>
                {sv.full_name}
              </option>
            ))}
          </select>
        );
      },
    },
    { accessorKey: "scheduled_at", header: "Scheduled", cell: ({ row }) => row.original.scheduled_at ? new Date(row.original.scheduled_at).toLocaleDateString() : "—" },
    { accessorKey: "recommended_guards", header: "Rec. Manpower", cell: ({ row }) => `${row.original.recommended_guards || 0}G / ${row.original.recommended_supervisors || 0}S` },
    { accessorKey: "status", header: "Survey Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "review_status", header: "Review", cell: ({ row }) => <StatusBadge status={row.original.review_status || "pending"} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex gap-1">
          {row.original.status === "scheduled" && can("crm", "edit") && (
            <Button size="sm" variant="outline" onClick={() => setCompleting(row.original)}>
              Submit Findings
            </Button>
          )}
          {row.original.status === "completed" && row.original.review_status === "pending" && can("crm", "approve") && (
            <Button size="sm" onClick={() => reviewMutation.mutate({ id: row.original.id, decision: "approved" })}>
              Approve
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site Surveys"
        description="Assign surveyors, record field security assessments, risk observations and manpower recommendations."
        breadcrumbs={[{ label: "Sales & CRM", to: "/app/admin/crm" }, { label: "Site Surveys" }]}
      />

      {completing && (
        <Card>
          <CardTitle className="mb-3">Submit Survey Findings — {completing.organization_name}</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              completeMutation.mutate({
                id: completing.id,
                body: {
                  entry_exit_observations: fd.get("entry_exit_observations"),
                  existing_arrangements: fd.get("existing_arrangements") || null,
                  risk_observations: fd.get("risk_observations"),
                  recommended_guards: Number(fd.get("recommended_guards")),
                  recommended_supervisors: Number(fd.get("recommended_supervisors")),
                  equipment_requirements: fd.get("equipment_requirements") || null,
                  recommendations: fd.get("recommendations"),
                },
              });
            }}
          >
            <Input name="entry_exit_observations" placeholder="Entry & Exit Observations *" required />
            <Input name="existing_arrangements" placeholder="Existing Security Arrangements" />
            <Input name="risk_observations" placeholder="Risk Observations *" required />
            <Input name="equipment_requirements" placeholder="Equipment Requirements" />
            <Input name="recommended_guards" type="number" placeholder="Recommended Guards *" min={1} required />
            <Input name="recommended_supervisors" type="number" placeholder="Recommended Supervisors *" min={0} required />
            <Input name="recommendations" placeholder="Overall Recommendations" className="md:col-span-2" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCompleting(null)}>Cancel</Button>
              <Button type="submit" disabled={completeMutation.isPending}>Submit Findings</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        data={data?.surveys ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-surveys.csv"
      />
    </div>
  );
}

export function QuotationsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-quotations"],
    queryFn: () => api<{ quotations: any[] }>("/crm/quotations"),
  });

  const { data: reqData } = useQuery({
    queryKey: ["crm-deployment-requests"],
    queryFn: () => api<{ requests: any[] }>("/deployment-requests"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/crm/quotations", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Quotation created and sent");
      setCreateOpen(false);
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

  const columns: ColumnDef<any>[] = [
    { accessorKey: "quote_code", header: "Quote No.", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.quote_code}</span> },
    { accessorKey: "organization_name", header: "Client / Prospect" },
    { accessorKey: "version_number", header: "Ver.", cell: ({ row }) => `v${row.original.version_number || 1}` },
    { accessorKey: "amount", header: "Total (INR)", cell: ({ row }) => formatINR(row.original.amount) },
    { accessorKey: "valid_until", header: "Valid Until" },
    { accessorKey: "approval_status", header: "Approval", cell: ({ row }) => <StatusBadge status={row.original.approval_status || "pending"} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.approval_status !== "approved" && can("crm", "approve") && (
            <Button size="sm" variant="outline" onClick={() => approveMutation.mutate(row.original.id)}>
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
            </Button>
          )}
          {row.original.status !== "superseded" && can("crm", "approve") && (
            <Button size="sm" onClick={() => convertContractMutation.mutate(row.original.id)}>
              <FileText className="mr-1 h-3.5 w-3.5" /> Convert to Contract
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => window.print()} aria-label="Print quotation">
            <Printer className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotations"
        description="Commercial proposals, versioned pricing, approvals and contract conversion."
        breadcrumbs={[{ label: "Sales & CRM", to: "/app/admin/crm" }, { label: "Quotations" }]}
        actions={
          can("crm", "create") ? (
            <Button onClick={() => setCreateOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Prepare Quotation
            </Button>
          ) : null
        }
      />

      {createOpen && (
        <Card>
          <CardTitle className="mb-3">Prepare Quotation</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const qty = Number(fd.get("quantity"));
              const rate = Number(fd.get("unitPrice"));
              createMutation.mutate({
                deploymentRequestId: fd.get("deploymentRequestId"),
                amount: qty * rate,
                currency: "INR",
                validUntil: fd.get("validUntil"),
                notes: fd.get("notes") || undefined,
                lineItems: [{ description: String(fd.get("description")), quantity: qty, unitPrice: rate }],
              });
            }}
          >
            <select name="deploymentRequestId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Deployment Request *</option>
              {(reqData?.requests ?? []).map((r) => (
                <option key={r.id} value={r.id}>{r.request_code} — {r.organization_name}</option>
              ))}
            </select>
            <Input name="description" placeholder="Service Line Description *" defaultValue="Manned Guarding Services (Monthly)" required />
            <Input name="validUntil" type="date" required />
            <Input name="quantity" type="number" placeholder="Quantity (Personnel) *" min={1} defaultValue={4} required />
            <Input name="unitPrice" type="number" placeholder="Monthly Rate per Guard (INR) *" min={1000} defaultValue={22000} required />
            <Input name="notes" placeholder="Payment / Service Terms" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Create Quotation</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        data={data?.quotations ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-quotations.csv"
      />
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

  if (isLoading) return <Skeleton className="h-64 w-full" />;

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

  const { data, isLoading, error } = useQuery({
    queryKey: ["crm-followups"],
    queryFn: () => api<{ followups: any[] }>("/leads/followups"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/leads/followups", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Follow-up scheduled");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["crm-followups"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => api(`/leads/followups/${id}/complete`, { method: "POST", json: { outcome: "Completed" } }),
    onSuccess: () => {
      toast.success("Follow-up completed");
      void qc.invalidateQueries({ queryKey: ["crm-followups"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "followup_type", header: "Type", cell: ({ row }) => <span className="capitalize">{row.original.followup_type}</span> },
    { accessorKey: "lead_name", header: "Lead / Prospect", cell: ({ row }) => row.original.lead_org || row.original.lead_name || "General" },
    { accessorKey: "scheduled_at", header: "Scheduled", cell: ({ row }) => new Date(row.original.scheduled_at).toLocaleString() },
    { accessorKey: "priority", header: "Priority", cell: ({ row }) => <StatusBadge status={row.original.priority} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) =>
        row.original.status === "scheduled" && can("crm", "edit") ? (
          <Button size="sm" variant="outline" onClick={() => completeMutation.mutate(row.original.id)}>
            <ClipboardCheck className="mr-1 h-3.5 w-3.5" /> Complete
          </Button>
        ) : null,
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
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                followupType: fd.get("followupType"),
                scheduledAt: fd.get("scheduledAt"),
                priority: fd.get("priority"),
                notes: fd.get("notes"),
              });
            }}
          >
            <select name="followupType" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="call">Phone Call</option>
              <option value="meeting">Site Meeting</option>
              <option value="email">Email Follow-up</option>
            </select>
            <Input name="scheduledAt" type="datetime-local" required />
            <select name="priority" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="low">Low</option>
            </select>
            <Input name="notes" placeholder="Notes / Agenda" className="md:col-span-3" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.followups ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
