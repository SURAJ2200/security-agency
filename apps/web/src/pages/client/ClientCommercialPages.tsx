import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, FileText, MapPin, Plus, Printer, RefreshCw, Shield, XCircle } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";

function clientQueryParams(selectedClientId?: string | null, extra?: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  if (selectedClientId) sp.set("clientId", selectedClientId);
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

function parseJsonArray<T = any>(raw: any): T[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const p = JSON.parse(raw);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
}

// ─── Module 03: My Sites ──────────────────────────────────────────────────────

export function ClientSitesPage() {
  const { selectedClientId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"sites" | "requests">("sites");
  const [showNewSite, setShowNewSite] = useState(false);
  const [form, setForm] = useState({
    site_name: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    site_type: "Commercial / IT Park",
    contact_person: "",
    contact_phone: "",
    required_service: "24x7 Manned Guarding",
    estimated_guards: 4,
    estimated_supervisors: 1,
    required_start_date: "",
    special_instructions: "",
  });

  const { data: sitesData, isLoading } = useQuery({
    queryKey: ["client", "sites", selectedClientId],
    queryFn: () => api<{ sites: any[] }>(`/client/sites${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  const { data: reqData } = useQuery({
    queryKey: ["client", "site-requests", selectedClientId],
    queryFn: () => api<{ requests: any[] }>(`/client/sites/requests${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  const submitSiteReq = useMutation({
    mutationFn: () =>
      api(`/client/sites/requests${clientQueryParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ ...form, request_type: "new_site" }),
      }),
    onSuccess: () => {
      toast.success("New site request submitted for SentriCore review");
      setShowNewSite(false);
      setTab("requests");
      qc.invalidateQueries({ queryKey: ["client", "site-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const sites = sitesData?.sites || [];
  const requests = reqData?.requests || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Sites"
        description="View active protected locations, assigned manpower, and submit new site onboarding requests."
        actions={
          canClient("client.sites.request_update") ? (
            <Button size="sm" onClick={() => setShowNewSite((v) => !v)}>
              <Plus className="h-4 w-4" />
              Request New Site
            </Button>
          ) : null
        }
      />

      {showNewSite && (
        <Card className="space-y-4 border-royal/30 bg-royal/5">
          <div className="flex items-center justify-between">
            <CardTitle>Request New Site Onboarding</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setShowNewSite(false)}>
              Close
            </Button>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <Input
              placeholder="Site Name *"
              value={form.site_name}
              onChange={(e) => setForm({ ...form, site_name: e.target.value })}
            />
            <Input
              placeholder="Site Type (e.g. Warehouse, IT Park)"
              value={form.site_type}
              onChange={(e) => setForm({ ...form, site_type: e.target.value })}
            />
            <Input
              placeholder="Required Service"
              value={form.required_service}
              onChange={(e) => setForm({ ...form, required_service: e.target.value })}
            />
            <Input
              className="md:col-span-2"
              placeholder="Full Street Address *"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
            <Input
              placeholder="City *"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
            <Input
              placeholder="State *"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
            />
            <Input
              placeholder="Pincode"
              value={form.pincode}
              onChange={(e) => setForm({ ...form, pincode: e.target.value })}
            />
            <Input
              placeholder="Site Contact Person"
              value={form.contact_person}
              onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
            />
            <Input
              placeholder="Site Contact Phone"
              value={form.contact_phone}
              onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
            />
            <Input
              type="number"
              min={0}
              placeholder="Estimated Guards"
              value={form.estimated_guards}
              onChange={(e) => setForm({ ...form, estimated_guards: Number(e.target.value) })}
            />
            <Input
              type="number"
              min={0}
              placeholder="Estimated Supervisors"
              value={form.estimated_supervisors}
              onChange={(e) => setForm({ ...form, estimated_supervisors: Number(e.target.value) })}
            />
            <Input
              type="date"
              value={form.required_start_date}
              onChange={(e) => setForm({ ...form, required_start_date: e.target.value })}
            />
            <Input
              className="md:col-span-2"
              placeholder="Special security instructions or access notes"
              value={form.special_instructions}
              onChange={(e) => setForm({ ...form, special_instructions: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowNewSite(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!form.site_name.trim() || !form.address.trim() || submitSiteReq.isPending}
              onClick={() => submitSiteReq.mutate()}
            >
              Submit Site Request
            </Button>
          </div>
        </Card>
      )}

      <div className="flex gap-2">
        <Button size="sm" variant={tab === "sites" ? "default" : "outline"} onClick={() => setTab("sites")}>
          Active Sites ({sites.length})
        </Button>
        <Button size="sm" variant={tab === "requests" ? "default" : "outline"} onClick={() => setTab("requests")}>
          Site Requests ({requests.length})
        </Button>
      </div>

      {tab === "sites" && (
        <div className="grid gap-4 md:grid-cols-2">
          {sites.map((s) => (
            <Card key={s.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-royal" />
                    <h3 className="font-semibold text-navy">{s.name}</h3>
                  </div>
                  <p className="mt-0.5 text-xs text-slate">
                    {s.site_code || s.id} · {s.city}, {s.state}
                  </p>
                </div>
                <StatusBadge status={s.status || "active"} />
              </div>
              <p className="text-sm text-slate">{s.address}</p>
              <div className="grid grid-cols-1 gap-2 rounded-lg bg-cloud p-3 text-center text-xs sm:grid-cols-3">
                <div>
                  <p className="text-slate">Required</p>
                  <p className="font-semibold text-navy">
                    {s.required_guards || 0}G / {s.required_supervisors || 0}S
                  </p>
                </div>
                <div>
                  <p className="text-slate">Active Deployed</p>
                  <p className="font-semibold text-navy">{s.active_deployments || 0}</p>
                </div>
                <div>
                  <p className="text-slate">Supervisor</p>
                  <p className="truncate font-semibold text-navy">{s.supervisor_name || "Assigned"}</p>
                </div>
              </div>
              <div className="flex justify-end">
                <Link to={`/app/client/sites/${s.id}`}>
                  <Button size="sm" variant="outline">
                    View Site Details
                  </Button>
                </Link>
              </div>
            </Card>
          ))}
          {sites.length === 0 && (
            <Card className="md:col-span-2 text-center text-sm text-slate">No sites found for your scope.</Card>
          )}
        </div>
      )}

      {tab === "requests" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Site Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Manpower</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Admin Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-navy">{r.site_name}</td>
                  <td className="px-4 py-3 text-slate">{r.request_type === "update_site" ? "Site Update" : "New Site"}</td>
                  <td className="px-4 py-3 text-slate">
                    {r.city || "—"}, {r.state || ""}
                  </td>
                  <td className="px-4 py-3">
                    {r.estimated_guards || 0}G / {r.estimated_supervisors || 0}S
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate">{r.admin_notes || "Pending review"}</td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate">
                    No site requests submitted yet.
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

export function ClientSiteDetailPage() {
  const { siteId } = useParams();
  const { selectedClientId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [showUpdate, setShowUpdate] = useState(false);
  const [requestedChanges, setRequestedChanges] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "site-detail", siteId, selectedClientId],
    queryFn: () => api<any>(`/client/sites/${siteId}${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(siteId && selectedClientId),
  });

  const updateReq = useMutation({
    mutationFn: () =>
      api(`/client/sites/requests${clientQueryParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          request_type: "update_site",
          site_id: siteId,
          site_name: data?.site?.name,
          address: data?.site?.address,
          city: data?.site?.city,
          state: data?.site?.state,
          requested_changes: requestedChanges,
        }),
      }),
    onSuccess: () => {
      toast.success("Site update request sent to SentriCore");
      setShowUpdate(false);
      setRequestedChanges("");
      qc.invalidateQueries({ queryKey: ["client", "site-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const site = data?.site;
  if (!site) return <Card>Site not found or outside your scope.</Card>;

  return (
    <div className="space-y-6">
      <PageHeader
        title={site.name}
        description={`${site.site_code || site.id} · ${site.address}, ${site.city}, ${site.state}`}
        actions={
          <div className="flex gap-2">
            <Link to="/app/client/sites">
              <Button size="sm" variant="outline">
                Back to Sites
              </Button>
            </Link>
            {canClient("client.sites.request_update") && (
              <Button size="sm" onClick={() => setShowUpdate((v) => !v)}>
                Request Site Update
              </Button>
            )}
          </div>
        }
      />

      {showUpdate && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Request Site Details / Guard Count Update</CardTitle>
          <Input
            placeholder="Describe the changes needed (e.g. Gate 2 access hours, guard post relocation)..."
            value={requestedChanges}
            onChange={(e) => setRequestedChanges(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowUpdate(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!requestedChanges.trim() || updateReq.isPending}
              onClick={() => updateReq.mutate()}
            >
              Submit Update Request
            </Button>
          </div>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-xs text-slate">Required Strength</p>
          <p className="mt-1 text-xl font-bold text-navy">
            {site.required_guards || 0} Guards · {site.required_supervisors || 0} Supervisors
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Active Deployments</p>
          <p className="mt-1 text-xl font-bold text-navy">{(data?.deployments || []).length}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate">Assigned Site Supervisor</p>
          <p className="mt-1 text-base font-semibold text-navy">{site.supervisor_name || "Assigned via Ops"}</p>
          <p className="text-xs text-slate">{site.supervisor_phone || ""}</p>
        </Card>
      </div>

      <Card className="space-y-3">
        <CardTitle>Deployed Security Personnel</CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Designation</th>
                <th className="px-3 py-2">Shift</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {(data?.deployments || []).map((d: any) => (
                <tr key={d.id}>
                  <td className="px-3 py-2 font-mono text-xs">{d.employee_code}</td>
                  <td className="px-3 py-2 font-medium text-navy">{d.full_name}</td>
                  <td className="px-3 py-2 text-slate">{d.employee_designation || d.designation}</td>
                  <td className="px-3 py-2 text-slate">{d.shift_start ? `${d.shift_start}–${d.shift_end}` : "Rotational"}</td>
                  <td className="px-3 py-2">
                    <StatusBadge status={d.status} />
                  </td>
                </tr>
              ))}
              {(data?.deployments || []).length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate">
                    No active personnel deployed at this site.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ─── Module 04: Deployment Requests (6-Step Wizard) ───────────────────────────

export function ClientDeploymentRequestsPage() {
  const { selectedClientId, canClient, session } = useClientPortal();
  const qc = useQueryClient();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [form, setForm] = useState({
    industry_type: session?.client?.industry || "Corporate & IT",
    organization_name: session?.client?.name || "",
    contact_name: "",
    contact_email: "",
    contact_phone: "",
    location_address: "",
    city: "",
    state: "",
    pincode: "",
    guards_required: 4,
    supervisors_required: 1,
    gender_preference: "any",
    shift_duration_hours: 8,
    shift_type: "24x7 Rotational",
    coverage_notes: "",
    start_date: new Date().toISOString().slice(0, 10),
    contract_months: 12,
    training_requirements: "",
    additional_services: [] as string[],
    site_requirements: "",
    access_instructions: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["client", "deployment-requests", selectedClientId],
    queryFn: () => api<{ requests: any[] }>(`/client/deployment-requests${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  const { data: detailData } = useQuery({
    queryKey: ["client", "deployment-request", selectedId, selectedClientId],
    queryFn: () => api<any>(`/client/deployment-requests/${selectedId}${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(selectedId && selectedClientId),
  });

  const submitWizard = useMutation({
    mutationFn: () =>
      api(`/client/deployment-requests${clientQueryParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify(form),
      }),
    onSuccess: () => {
      toast.success("Deployment request submitted to SentriCore Sales & Operations");
      setWizardOpen(false);
      setStep(1);
      qc.invalidateQueries({ queryKey: ["client", "deployment-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const requests = data?.requests || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deployment Requests"
        description="Submit new security manpower requests and track site survey and quotation progress."
        actions={
          canClient("client.requests.create") ? (
            <Button
              size="sm"
              onClick={() => {
                setWizardOpen((v) => !v);
                setStep(1);
              }}
            >
              <Plus className="h-4 w-4" />
              New Deployment Request
            </Button>
          ) : null
        }
      />

      {wizardOpen && (
        <Card className="space-y-4 border-royal/30 bg-royal/5">
          <div className="flex items-center justify-between">
            <CardTitle>New Deployment Request — Step {step} of 6</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setWizardOpen(false)}>
              Close
            </Button>
          </div>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className={`h-1.5 flex-1 rounded-full ${n <= step ? "bg-royal" : "bg-navy/15"}`}
              />
            ))}
          </div>

          {step === 1 && (
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                placeholder="Organization Name"
                value={form.organization_name}
                onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
              />
              <Input
                placeholder="Industry Type"
                value={form.industry_type}
                onChange={(e) => setForm({ ...form, industry_type: e.target.value })}
              />
              <Input
                placeholder="Contact Person Name *"
                value={form.contact_name}
                onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
              />
              <Input
                placeholder="Contact Email *"
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
              />
              <Input
                placeholder="Contact Phone *"
                value={form.contact_phone}
                onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
              />
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                className="md:col-span-2"
                placeholder="Deployment Location Address *"
                value={form.location_address}
                onChange={(e) => setForm({ ...form, location_address: e.target.value })}
              />
              <Input placeholder="City *" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              <Input placeholder="State *" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
              <Input placeholder="Pincode *" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} />
            </div>
          )}

          {step === 3 && (
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-slate">Guards Required</label>
                <Input
                  type="number"
                  min={0}
                  value={form.guards_required}
                  onChange={(e) => setForm({ ...form, guards_required: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate">Supervisors Required</label>
                <Input
                  type="number"
                  min={0}
                  value={form.supervisors_required}
                  onChange={(e) => setForm({ ...form, supervisors_required: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate">Gender Preference</label>
                <select
                  className="h-11 w-full rounded-md border border-navy/15 bg-white px-3 text-sm"
                  value={form.gender_preference}
                  onChange={(e) => setForm({ ...form, gender_preference: e.target.value })}
                >
                  <option value="any">Any</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                placeholder="Shift Type (e.g. 24x7 Rotational, Day Shift)"
                value={form.shift_type}
                onChange={(e) => setForm({ ...form, shift_type: e.target.value })}
              />
              <Input
                type="number"
                min={4}
                max={24}
                placeholder="Shift Duration (hours)"
                value={form.shift_duration_hours}
                onChange={(e) => setForm({ ...form, shift_duration_hours: Number(e.target.value) })}
              />
              <Input
                className="md:col-span-2"
                placeholder="Coverage notes (entry gates, patrol frequency)"
                value={form.coverage_notes}
                onChange={(e) => setForm({ ...form, coverage_notes: e.target.value })}
              />
            </div>
          )}

          {step === 5 && (
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate">Expected Start Date</label>
                <Input
                  type="date"
                  value={form.start_date}
                  onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate">Contract Duration (Months)</label>
                <Input
                  type="number"
                  min={1}
                  value={form.contract_months}
                  onChange={(e) => setForm({ ...form, contract_months: Number(e.target.value) })}
                />
              </div>
              <Input
                className="md:col-span-2"
                placeholder="Training / compliance requirements"
                value={form.training_requirements}
                onChange={(e) => setForm({ ...form, training_requirements: e.target.value })}
              />
              <Input
                className="md:col-span-2"
                placeholder="Site requirements & access instructions"
                value={form.site_requirements}
                onChange={(e) => setForm({ ...form, site_requirements: e.target.value })}
              />
            </div>
          )}

          {step === 6 && (
            <div className="rounded-lg border border-navy/10 bg-white p-4 text-sm">
              <p className="font-semibold text-navy">Review Submission</p>
              <div className="mt-2 grid gap-2 md:grid-cols-2 text-slate">
                <p>Contact: {form.contact_name} ({form.contact_phone})</p>
                <p>Location: {form.location_address}, {form.city}, {form.state}</p>
                <p>Manpower: {form.guards_required} Guards · {form.supervisors_required} Supervisors</p>
                <p>Schedule: {form.shift_type} ({form.shift_duration_hours}h) starting {form.start_date}</p>
              </div>
            </div>
          )}

          <div className="flex justify-between">
            <Button size="sm" variant="outline" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
              Previous
            </Button>
            {step < 6 ? (
              <Button size="sm" onClick={() => setStep((s) => Math.min(6, s + 1))}>
                Next Step
              </Button>
            ) : (
              <Button size="sm" disabled={submitWizard.isPending} onClick={() => submitWizard.mutate()}>
                Submit Request
              </Button>
            )}
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Request ID</th>
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Manpower</th>
              <th className="px-4 py-3">Start Date</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Quotes</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {requests.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{r.request_code}</td>
                <td className="px-4 py-3 text-slate">
                  {r.city}, {r.state}
                </td>
                <td className="px-4 py-3">
                  {r.guards_required}G / {r.supervisors_required}S
                </td>
                <td className="px-4 py-3 text-slate">{r.start_date}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-4 py-3 text-slate">{r.quotation_count || 0}</td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="outline" onClick={() => setSelectedId(r.id)}>
                    View Details
                  </Button>
                </td>
              </tr>
            ))}
            {requests.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate">
                  No deployment requests yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {selectedId && detailData?.request && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <CardTitle>Request {detailData.request.request_code}</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setSelectedId(null)}>
              Close
            </Button>
          </div>
          <div className="grid gap-3 text-sm md:grid-cols-3">
            <div>
              <p className="text-xs text-slate">Location</p>
              <p className="font-medium text-navy">{detailData.request.location_address}</p>
            </div>
            <div>
              <p className="text-xs text-slate">Site Surveys</p>
              <p className="font-medium text-navy">{(detailData.surveys || []).length} scheduled/completed</p>
            </div>
            <div>
              <p className="text-xs text-slate">Issued Quotations</p>
              <p className="font-medium text-navy">{(detailData.quotations || []).length} available</p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

// ─── Module 05: Quotations ───────────────────────────────────────────────────

export function ClientQuotationsPage() {
  const { selectedClientId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<any | null>(null);
  const [responseNotes, setResponseNotes] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "quotations", selectedClientId],
    queryFn: () => api<{ quotations: any[] }>(`/client/quotations${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  const respondMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "accept" | "reject" | "request_revision" }) =>
      api(`/client/quotations/${id}/respond${clientQueryParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ action, notes: responseNotes }),
      }),
    onSuccess: (_, vars) => {
      toast.success(`Quotation ${vars.action.replace("_", " ")} recorded`);
      setSelected(null);
      setResponseNotes("");
      qc.invalidateQueries({ queryKey: ["client", "quotations"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const quotations = data?.quotations || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotations"
        description="Review issued commercial proposals, download quotation summaries, and accept or request revisions."
      />

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Quotation ID</th>
              <th className="px-4 py-3">Service Title</th>
              <th className="px-4 py-3">Monthly Total</th>
              <th className="px-4 py-3">Contract Value</th>
              <th className="px-4 py-3">Valid Until</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {quotations.map((q) => (
              <tr key={q.id}>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">
                  {q.quote_code} v{q.version_number || 1}
                </td>
                <td className="px-4 py-3 text-navy">{q.service_title || q.organization_name}</td>
                <td className="px-4 py-3 font-semibold text-navy">{formatInr(q.monthly_total || q.amount)}</td>
                <td className="px-4 py-3 text-slate">{formatInr(q.contract_total || q.amount * (q.contract_months || 12))}</td>
                <td className="px-4 py-3 text-slate">{q.valid_until}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={q.status} />
                </td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="outline" onClick={() => setSelected(q)}>
                    Review
                  </Button>
                </td>
              </tr>
            ))}
            {quotations.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate">
                  No issued quotations available yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {selected && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>
                {selected.quote_code} (v{selected.version_number || 1}) — {selected.service_title || selected.organization_name}
              </CardTitle>
              <p className="text-xs text-slate">
                Valid until {selected.valid_until} · Sales Executive: {selected.sales_executive_name || "SentriCore Sales"}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print / PDF
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                <tr>
                  <th className="px-3 py-2">Service / Designation</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">Qty</th>
                  <th className="px-3 py-2">Rate</th>
                  <th className="px-3 py-2">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {parseJsonArray(selected.line_items).map((item: any, idx: number) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-medium text-navy">{item.designation || item.title || item.service}</td>
                    <td className="px-3 py-2 text-slate">{item.description || "—"}</td>
                    <td className="px-3 py-2">{item.quantity}</td>
                    <td className="px-3 py-2">{formatInr(item.unitRate ?? item.rate)}</td>
                    <td className="px-3 py-2 font-semibold">{formatInr(item.amount ?? item.quantity * (item.unitRate ?? item.rate ?? 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 rounded-lg bg-cloud p-4 text-sm md:grid-cols-4">
            <div>
              <p className="text-xs text-slate">Subtotal</p>
              <p className="font-semibold text-navy">{formatInr(selected.subtotal || selected.amount)}</p>
            </div>
            <div>
              <p className="text-xs text-slate">Discount</p>
              <p className="font-semibold text-navy">{formatInr(selected.discount_amount || 0)}</p>
            </div>
            <div>
              <p className="text-xs text-slate">Taxable + GST ({selected.tax_rate ?? 18}%)</p>
              <p className="font-semibold text-navy">{formatInr(selected.tax_amount || 0)}</p>
            </div>
            <div>
              <p className="text-xs text-slate">Monthly Grand Total</p>
              <p className="text-base font-bold text-royal">{formatInr(selected.monthly_total || selected.amount)}</p>
            </div>
          </div>

          {selected.payment_terms && (
            <p className="text-xs text-slate">
              <span className="font-semibold text-navy">Payment Terms:</span> {selected.payment_terms}
            </p>
          )}
          {selected.service_terms && (
            <p className="text-xs text-slate">
              <span className="font-semibold text-navy">Service Terms:</span> {selected.service_terms}
            </p>
          )}

          {canClient("client.quotations.respond") && ["sent", "revision_requested"].includes(selected.status) && (
            <div className="space-y-3 border-t border-navy/10 pt-3">
              <Input
                placeholder="Optional response notes or revision instructions..."
                value={responseNotes}
                onChange={(e) => setResponseNotes(e.target.value)}
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={respondMut.isPending}
                  onClick={() => respondMut.mutate({ id: selected.id, action: "reject" })}
                >
                  <XCircle className="h-4 w-4" />
                  Reject
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={respondMut.isPending}
                  onClick={() => respondMut.mutate({ id: selected.id, action: "request_revision" })}
                >
                  <RefreshCw className="h-4 w-4" />
                  Request Revision
                </Button>
                <Button
                  size="sm"
                  disabled={respondMut.isPending}
                  onClick={() => respondMut.mutate({ id: selected.id, action: "accept" })}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Accept Quotation
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ─── Module 06: Contracts & Renewals ─────────────────────────────────────────

export function ClientContractsPage() {
  const { selectedClientId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<any | null>(null);
  const [renewalNotes, setRenewalNotes] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["client", "contracts", selectedClientId],
    queryFn: () => api<{ contracts: any[]; renewals: any[] }>(`/client/contracts${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  const renewMut = useMutation({
    mutationFn: (contractId: string) =>
      api(`/client/contracts/${contractId}/renew${clientQueryParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ notes: renewalNotes }),
      }),
    onSuccess: () => {
      toast.success("Contract renewal request submitted");
      setRenewalNotes("");
      qc.invalidateQueries({ queryKey: ["client", "contracts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const contracts = data?.contracts || [];
  const renewals = data?.renewals || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contracts & Renewals"
        description="Review active security service agreements, commercial schedules, SLAs, and request contract renewals."
      />

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Contract ID</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3">Monthly Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {contracts.map((ct) => (
              <tr key={ct.id}>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">{ct.contract_code}</td>
                <td className="px-4 py-3 font-medium text-navy">{ct.contract_title || ct.contract_type || "Security Services Agreement"}</td>
                <td className="px-4 py-3 text-slate">
                  {ct.start_date} to {ct.end_date}
                </td>
                <td className="px-4 py-3 font-semibold text-navy">{formatInr(ct.amount)}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={ct.status} />
                </td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="outline" onClick={() => setSelected(ct)}>
                    View Agreement
                  </Button>
                </td>
              </tr>
            ))}
            {contracts.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate">
                  No issued contracts found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {selected && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>
                {selected.contract_code} — {selected.contract_title || "Security Services Agreement"}
              </CardTitle>
              <p className="text-xs text-slate">
                Term: {selected.start_date} to {selected.end_date} · Billing: {selected.billing_cycle || "monthly"} · Notice: {selected.notice_period_days || 30} days
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>
          </div>

          <div className="grid gap-3 rounded-lg bg-cloud p-4 text-sm md:grid-cols-3">
            <div>
              <p className="text-xs text-slate">Approved Manpower</p>
              <p className="font-semibold text-navy">
                {selected.guards_count || 0} Guards · {selected.supervisors_count || 0} Supervisors
              </p>
            </div>
            <div>
              <p className="text-xs text-slate">Monthly Contract Value</p>
              <p className="font-semibold text-navy">{formatInr(selected.amount)}</p>
            </div>
            <div>
              <p className="text-xs text-slate">Payment Terms</p>
              <p className="font-semibold text-navy">{selected.payment_terms || "Net 30"}</p>
            </div>
          </div>

          {canClient("client.contracts.respond") && (
            <div className="flex flex-wrap items-center gap-2 border-t border-navy/10 pt-3">
              <Input
                className="flex-1"
                placeholder="Renewal notes or proposed changes..."
                value={renewalNotes}
                onChange={(e) => setRenewalNotes(e.target.value)}
              />
              <Button size="sm" disabled={renewMut.isPending} onClick={() => renewMut.mutate(selected.id)}>
                <FileText className="h-4 w-4" />
                Request Renewal
              </Button>
            </div>
          )}
        </Card>
      )}

      {renewals.length > 0 && (
        <Card className="space-y-3">
          <CardTitle>Renewal Requests</CardTitle>
          <div className="divide-y divide-navy/10 text-sm">
            {renewals.map((r) => (
              <div key={r.id} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-mono text-xs font-semibold text-navy">{r.contract_code}</span>
                  <span className="ml-2 text-slate">{r.notes || "Renewal requested"}</span>
                </div>
                <StatusBadge status={r.renewal_status} />
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
