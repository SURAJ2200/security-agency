import { CLIENT_SERVICE_REQUEST_STAGES } from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, FileText, MapPin, Plus, Printer, RefreshCw, Shield, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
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
      toast.success("New site request submitted for RajCommando review");
      setShowNewSite(false);
      setTab("requests");
      qc.invalidateQueries({ queryKey: ["client", "site-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) {
    return <ListSkeleton rows={5} withAction />;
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
      toast.success("Site update request sent to RajCommando");
      setShowUpdate(false);
      setRequestedChanges("");
      qc.invalidateQueries({ queryKey: ["client", "site-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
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

// ─── Module 04: Deployment Requests (Read-Only Tracking) ──────────────────────

export function ClientDeploymentRequestsPage() {
  const { selectedClientId, session } = useClientPortal();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get("id"));

  useEffect(() => {
    const paramId = searchParams.get("id");
    if (paramId && paramId !== selectedId) {
      setSelectedId(paramId);
    }
  }, [searchParams, selectedId]);

  const closeDetails = () => {
    setSelectedId(null);
    if (searchParams.has("id")) {
      searchParams.delete("id");
      setSearchParams(searchParams, { replace: true });
    }
  };

  const { data, isLoading } = useQuery({
    queryKey: ["client", "deployment-requests", selectedClientId],
    queryFn: () => api<{ requests: any[] }>(`/client/deployment-requests${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(session),
  });

  const {
    data: detailData,
    isLoading: detailLoading,
    isError: detailError,
    error: detailErrorValue,
    refetch: retryDetails,
  } = useQuery({
    queryKey: ["client", "deployment-request", selectedId, selectedClientId],
    queryFn: () => api<any>(`/client/deployment-requests/${selectedId}${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(selectedId && session),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const requests = data?.requests || [];
  const stageLabelMap = Object.fromEntries(CLIENT_SERVICE_REQUEST_STAGES.map((s) => [s.key, s.label]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deployment Requests"
        description="Track your security requests from consultation and site survey through quotation, contract, and live deployment."
      />

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
            <tr>
              <th className="px-4 py-3">Request ID</th>
              <th className="px-4 py-3">Service Location</th>
              <th className="px-4 py-3">Requested Manpower</th>
              <th className="px-4 py-3">Expected Start Date</th>
              <th className="px-4 py-3">Current Status</th>
              <th className="px-4 py-3">Quotation Status</th>
              <th className="px-4 py-3">Last Updated</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/10">
            {requests.map((r) => {
              const statusKey = r.customer_status || "request_submitted";
              const statusLabel = stageLabelMap[statusKey] || String(statusKey).replace(/_/g, " ");
              const quotationText = r.quote_status
                ? String(r.quote_status).replace(/_/g, " ")
                : r.quotation_count > 0
                  ? `${r.quotation_count} Issued`
                  : "Pending";
              return (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <span className="font-mono text-xs font-semibold text-navy">{r.request_code}</span>
                    {r.dr_request_code && r.dr_request_code !== r.request_code && (
                      <p className="font-mono text-[10px] text-slate">{r.dr_request_code}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate">
                    {[r.city, r.state].filter(Boolean).join(", ") || r.location_address || "—"}
                  </td>
                  <td className="px-4 py-3">
                    {r.guards_not_sure ? "Need Consultation" : `${r.guards_required ?? 0}G / ${r.supervisors_required ?? 0}S`}
                  </td>
                  <td className="px-4 py-3 text-slate">{r.start_date || "TBD"}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={statusKey} label={statusLabel} />
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-slate">{quotationText}</td>
                  <td className="px-4 py-3 text-xs text-slate">
                    {r.updated_at ? new Date(r.updated_at).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Button size="sm" variant="outline" onClick={() => setSelectedId(r.id)}>
                      View Details
                    </Button>
                  </td>
                </tr>
              );
            })}
            {requests.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center">
                  <p className="text-sm font-medium text-navy">No security or deployment requests yet.</p>
                  <p className="mt-1 text-xs text-slate">
                    Use &ldquo;+ Request Security Services&rdquo; on your{" "}
                    <Link to="/app/client/dashboard" className="font-semibold text-royal hover:underline">
                      Client Dashboard
                    </Link>{" "}
                    to submit a new requirement.
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {selectedId && detailLoading && (
        <ListSkeleton rows={3} />
      )}

      {selectedId && detailError && (
        <Card className="space-y-3">
          <CardTitle>Unable to load request details</CardTitle>
          <p className="text-sm text-slate">
            {detailErrorValue instanceof Error
              ? detailErrorValue.message : "Request failed"}
          </p>
          <div className="flex gap-2">
            <Button onClick={() => retryDetails()}>Retry</Button>
            <Button variant="outline" onClick={closeDetails}>Close</Button>
          </div>
        </Card>
      )}

      {selectedId && detailData?.request && (
        <Card className="space-y-5 border-navy/15">
          <div className="flex items-start justify-between border-b border-navy/10 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-royal">
                  Security Request: {detailData.request.request_code}
                </span>
                {detailData.request.dr_request_code && (
                  <span className="rounded bg-navy/5 px-2 py-0.5 font-mono text-xs font-semibold text-navy">
                    Deployment Request: {detailData.request.dr_request_code}
                  </span>
                )}
              </div>
              <CardTitle className="mt-1">
                {detailData.request.organization_name || "Security Requirement"} —{" "}
                {detailData.request.service_type || detailData.request.industry_type || "Deployment Request"}
              </CardTitle>
              <p className="text-xs text-slate">
                Submitted {detailData.request.created_at ? new Date(detailData.request.created_at).toLocaleDateString() : "—"} · Status:{" "}
                <span className="font-semibold text-navy">
                  {stageLabelMap[detailData.request.customer_status || "request_submitted"] || detailData.request.customer_status}
                </span>
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={closeDetails}>
              Close
            </Button>
          </div>

          <div className="grid gap-4 text-sm md:grid-cols-3">
            <div>
              <p className="text-xs text-slate">Location &amp; Address</p>
              <p className="font-medium text-navy">{detailData.request.location_address}</p>
              <p className="text-xs text-slate">
                {detailData.request.city}, {detailData.request.state} — {detailData.request.pincode}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate">Requested &amp; Confirmed Manpower</p>
              <p className="font-medium text-navy">
                {detailData.request.guards_not_sure
                  ? "Requested: Need Consultation"
                  : `Requested: ${detailData.request.guards_required} Guards, ${detailData.request.supervisors_required} Supervisors`}
              </p>
              {detailData.request.confirmed_guards != null && (
                <p className="text-xs font-medium text-emerald-700">
                  Confirmed: {detailData.request.confirmed_guards} Guards, {detailData.request.confirmed_supervisors ?? 0} Supervisors
                </p>
              )}
              <p className="text-xs text-slate">
                {detailData.request.shift_type} · Expected Start {detailData.request.start_date || detailData.request.expected_start_date} ({detailData.request.contract_months}m)
              </p>
            </div>
            <div>
              <p className="text-xs text-slate">Contact &amp; Organization</p>
              <p className="font-medium text-navy">{detailData.request.organization_name}</p>
              <p className="text-xs text-slate">
                {detailData.request.contact_name} · {detailData.request.contact_phone}
              </p>
            </div>
          </div>

          {detailData.request.site_requirements && (
            <div className="rounded-lg bg-cloud p-3 text-xs text-navy">
              <p className="font-semibold">Additional Requirements</p>
              <p className="mt-1 whitespace-pre-wrap text-slate">{detailData.request.site_requirements}</p>
            </div>
          )}

          <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-navy/10 p-3">
              <p className="text-slate">Site Survey Progress</p>
              <p className="mt-1 font-semibold text-navy">
                {(detailData.surveys || [])[0]
                  ? `${detailData.surveys[0].survey_code || "Survey"} · ${String(detailData.surveys[0].status).replace(/_/g, " ")}`
                  : "Pending Lead Qualification"}
              </p>
            </div>
            <div className="rounded-lg border border-navy/10 p-3">
              <p className="text-slate">Quotation Progress</p>
              <p className="mt-1 font-semibold text-navy">
                {(detailData.quotations || [])[0]
                  ? `${detailData.quotations[0].quote_code} · ${detailData.quotations[0].status}`
                  : "No Quotation Issued Yet"}
              </p>
            </div>
            <div className="rounded-lg border border-navy/10 p-3">
              <p className="text-slate">Contract Progress</p>
              <p className="mt-1 font-semibold text-navy">
                {(detailData.contracts || [])[0]
                  ? `${detailData.contracts[0].contract_code} · ${detailData.contracts[0].status}`
                  : "Pending Acceptance"}
              </p>
            </div>
            <div className="rounded-lg border border-navy/10 p-3">
              <p className="text-slate">Deployment Progress</p>
              <p className="mt-1 font-semibold text-navy">
                {(detailData.deployments || [])[0]
                  ? `${detailData.deployments[0].deployment_code || "Active"} · ${detailData.deployments[0].status}`
                  : "Not Scheduled Yet"}
              </p>
            </div>
          </div>

          <div className="space-y-3 border-t border-navy/10 pt-4">
            <CardTitle>Site Survey Details</CardTitle>
            {(detailData.surveys || []).length === 0 && (
              <p className="text-sm text-slate">
                Your site survey has not been scheduled yet.
              </p>
            )}
            {(detailData.surveys || []).map((survey: any) => (
              <div key={survey.id} className="space-y-3 rounded-lg border border-navy/10 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{survey.survey_code || "Site Survey"}</span>
                  <StatusBadge status={survey.status} />
                </div>
                <div className="grid gap-3 text-sm md:grid-cols-2">
                  <div>
                    <p className="text-xs text-slate">Scheduled Date &amp; Time</p>
                    <p>{survey.scheduled_at ? new Date(survey.scheduled_at).toLocaleString() : "Pending"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate">Completed On</p>
                    <p>{survey.completed_at ? new Date(survey.completed_at).toLocaleString() : "Pending"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate">Survey Review</p>
                    <StatusBadge status={survey.review_status || "pending"} />
                  </div>
                  {survey.review_status === "approved" && (
                    <div>
                      <p className="text-xs text-slate">Recommended Manpower</p>
                      <p>{survey.recommended_guards ?? "Pending"} Guards / {survey.recommended_supervisors ?? "Pending"} Supervisors</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-navy/10 pt-4">
            <CardTitle>Quotation Details</CardTitle>
            {(detailData.quotations || []).length === 0 && (
              <p className="text-sm text-slate">
                Your approved quotation has not been issued yet.
              </p>
            )}
            {(detailData.quotations || []).map((q: any) => (
              <div key={q.id} className="space-y-3 rounded-lg border border-navy/10 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{q.quote_code} · V{q.version_number}</span>
                  <StatusBadge status={q.status} />
                </div>
                <p className="text-sm">{q.service_title}</p>
                <div className="grid gap-3 text-sm md:grid-cols-2">
                  <div>
                    <p className="text-xs text-slate">Monthly Charges</p>
                    <p className="text-lg font-bold">{q.currency || "INR"} {Number(q.monthly_total).toLocaleString("en-IN")}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate">Contract Value</p>
                    <p className="text-lg font-bold">{q.currency || "INR"} {Number(q.contract_total).toLocaleString("en-IN")}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate">Valid Until</p>
                    <p>{q.valid_until || "Not specified"}</p>
                  </div>
                </div>
                <Link
                  to={`/app/client/quotations?id=${encodeURIComponent(q.id)}`}
                  className="inline-flex rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white"
                >
                  View Full Quotation
                </Link>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate">Workflow Synchronization</p>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {CLIENT_SERVICE_REQUEST_STAGES.map((stage, idx) => {
                const currentIdx = CLIENT_SERVICE_REQUEST_STAGES.findIndex(
                  (s) => s.key === (detailData.request.customer_status || "submitted"),
                );
                const done = currentIdx >= idx;
                return (
                  <div
                    key={stage.key}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      done ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-navy/10 bg-white text-slate"
                    }`}
                  >
                    <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${done ? "text-emerald-600" : "text-slate-300"}`} />
                    <span className="font-medium">{stage.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {(detailData.history || []).length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate">Request History</p>
              <ul className="space-y-1 text-xs text-slate">
                {detailData.history.map((h: any) => (
                  <li key={h.id} className="flex items-center justify-between rounded bg-cloud px-3 py-1.5">
                    <span className="font-medium capitalize text-navy">{String(h.action || "").replace(/_/g, " ")}</span>
                    <span>{h.created_at ? new Date(h.created_at).toLocaleString() : ""}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ─── Module 05: Quotations ───────────────────────────────────────────────────

export function ClientQuotationsPage() {
  const { session, selectedClientId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<any | null>(null);
  const [responseNotes, setResponseNotes] = useState("");
  const [quoteSearchParams] = useSearchParams();
  const linkedQuoteId = quoteSearchParams.get("id");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["client", "quotations", selectedClientId],
    queryFn: () => api<{ quotations: any[] }>(`/client/quotations${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(session) && canClient("client.quotations.read"),
  });

  useEffect(() => {
    if (!linkedQuoteId || !data?.quotations) return;
    const linkedQuote = data.quotations.find((q) => q.id === linkedQuoteId);
    if (linkedQuote) setSelected(linkedQuote);
  }, [linkedQuoteId, data]);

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
      qc.invalidateQueries({ queryKey: ["client", "dashboard"] });
      qc.invalidateQueries({ queryKey: ["client", "deployment-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  if (isError) return (
    <Card className="space-y-3 p-4">
      <CardTitle>Unable to load quotations</CardTitle>
      <p>{error instanceof Error ? error.message : "Request failed"}</p>
      <Button onClick={() => refetch()}>Retry</Button>
    </Card>
  );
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
                Valid until {selected.valid_until} · Sales Executive: {selected.sales_executive_name || "RajCommando Sales"}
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
                  onClick={async () => {
                    const ok = await confirmAction({
                      title: "Reject Quotation",
                      description: `Reject quotation ${selected.quotation_number || selected.id}?`,
                      confirmText: "Reject Quotation",
                      variant: "danger",
                    });
                    if (ok) respondMut.mutate({ id: selected.id, action: "reject" });
                  }}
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
  const { session, selectedClientId, canClient } = useClientPortal();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<any | null>(null);
  const [renewalNotes, setRenewalNotes] = useState("");
  const [signerName, setSignerName] = useState("");
  const [signatureConsent, setSignatureConsent] = useState(false);

  const signMut = useMutation({
    mutationFn: () =>
      api(`/client/contracts/${selected.id}/sign${clientQueryParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          signerName: signerName.trim(),
          consent: signatureConsent,
          version: Number(selected.version_number),
        }),
      }),
    onSuccess: () => {
      toast.success("Agreement signed successfully");
      setSelected(null);
      setSignerName("");
      setSignatureConsent(false);
      qc.invalidateQueries({ queryKey: ["client", "contracts"] });
      qc.invalidateQueries({ queryKey: ["client", "dashboard"] });
      qc.invalidateQueries({ queryKey: ["client", "deployment-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["client", "contracts", selectedClientId],
    queryFn: () => api<{ contracts: any[]; renewals: any[] }>(`/client/contracts${clientQueryParams(selectedClientId)}`),
    enabled: Boolean(session) && canClient("client.contracts.read"),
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

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  if (isError) return (
    <Card className="space-y-3 p-4">
      <CardTitle>Unable to load contracts</CardTitle>
      <p>{error instanceof Error ? error.message : "Request failed"}</p>
      <Button onClick={() => refetch()}>Retry</Button>
    </Card>
  );
  const contracts = data?.contracts || [];
  const renewals = data?.renewals || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contracts & Renewals"
        description="Review issued security service agreements and track signing and activation."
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
                  <p className="mt-1 text-xs text-slate">
                    Signing: {String(ct.signing_status || "pending").replace(/_/g, " ")}
                  </p>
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

          <div className="space-y-4 border-t border-navy/10 pt-4">
            <CardTitle>Full Security Services Agreement</CardTitle>

            <div className="grid gap-4 rounded-lg bg-cloud p-4 text-sm md:grid-cols-2">
              <div>
                <p className="text-xs text-slate">Customer Organization</p>
                <p>{selected.company_name || "Not specified"}</p>
              </div>
              <div>
                <p className="text-xs text-slate">Contract Version</p>
                <p>V{selected.version_number}</p>
              </div>
              <div>
                <p className="text-xs text-slate">Service Location</p>
                <p>{selected.service_location || "Not specified"}</p>
              </div>
              <div>
                <p className="text-xs text-slate">Service Type</p>
                <p>{selected.service_type || "Not specified"}</p>
              </div>
            </div>

            <CardTitle>Commercial Details</CardTitle>

            <div className="grid gap-4 rounded-lg bg-cloud p-4 text-sm md:grid-cols-3">
              {[
                ["Subtotal", selected.subtotal],
                ["Discount", selected.discount_amount],
                ["Taxable Amount", selected.taxable_amount],
                ["GST Amount", selected.tax_amount],
                ["Monthly Amount", selected.monthly_amount],
                ["Total Contract Value", selected.contract_value],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-xs text-slate">{label}</p>
                  <p className="font-semibold">
                    {value == null ? "Not specified" : formatInr(Number(value))}
                  </p>
                </div>
              ))}
            </div>

            <CardTitle>Terms and Conditions</CardTitle>

            {[
              ["Scope of Services", selected.scope_of_services],
              ["Duty Hours", selected.duty_hours],
              ["Service Obligations", selected.service_obligations],
              ["Attendance Requirements", selected.attendance_requirements],
              ["Replacement Policy", selected.replacement_policy],
              ["Customer Responsibilities", selected.client_responsibilities],
              ["Agency Responsibilities", selected.agency_responsibilities],
              ["Service Level Agreement", selected.sla_requirements],
              ["Payment Terms", selected.payment_terms],
              ["Termination Conditions", selected.termination_conditions],
              ["Renewal Conditions", selected.renewal_conditions],
              ["Additional Terms", selected.additional_terms],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-navy/10 p-4">
                <p className="font-semibold text-navy">{label}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate">
                  {value || "Not specified in agreement"}
                </p>
              </div>
            ))}

            <CardTitle>Authorized Signatories</CardTitle>
            <div className="grid gap-4 text-sm md:grid-cols-2">
              <div className="rounded-lg border border-navy/10 p-4">
                <p className="font-semibold">Customer Representative</p>
                <p>{selected.customer_rep_name || "Not specified"}</p>
                <p>{selected.customer_rep_designation || ""}</p>
                <p>Signature date: {selected.customer_signed_at || "Pending"}</p>
              </div>
              <div className="rounded-lg border border-navy/10 p-4">
                <p className="font-semibold">Company Representative</p>
                <p>{selected.company_rep_name || "Not specified"}</p>
                <p>{selected.company_rep_designation || ""}</p>
                <p>Signature date: {selected.company_signed_at || "Pending"}</p>
              </div>
            </div>
          </div>

          {selected.status === "sent_for_signature" && !selected.customer_signed_at && (
            <div key={selected.id} className="space-y-4 rounded-lg border border-navy/10 p-5">
              <CardTitle>Sign Security Services Agreement</CardTitle>

              <label className="block text-sm font-semibold">
                Type your full name
                <input
                  className="mt-2 w-full rounded-lg border p-3"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder="Authorized representative name"
                  maxLength={150}
                />
              </label>

              <div className="rounded-lg bg-cloud p-5 text-center">
                <p className="font-serif text-3xl italic">
                  {signerName || "Your signature"}
                </p>
                <p className="mt-2 text-xs text-slate">Typed signature</p>
              </div>

              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={signatureConsent}
                  onChange={(e) => setSignatureConsent(e.target.checked)}
                />
                I am authorized to sign this agreement. I have reviewed
                its terms and agree to sign electronically.
              </label>

              <Button
                disabled={
                  signerName.trim().length < 2 ||
                  !signatureConsent ||
                  signMut.isPending
                }
                onClick={async () => {
                  const ok = await confirmAction({
                    title: "Confirm Agreement Signature",
                    description: "Confirm signing this agreement? Your digital signature timestamp will be recorded.",
                    confirmText: "Confirm & Sign",
                    variant: "info",
                  });
                  if (ok) {
                    signMut.mutate();
                  }
                }}
              >
                {signMut.isPending ? "Signing..." : "Sign Agreement"}
              </Button>
            </div>
          )}

          {selected.customer_signed_at && (
            <div className="rounded-lg border border-green-200 bg-green-50 p-4">
              <p className="font-semibold">Customer Signature Recorded</p>
              <p>{selected.customer_rep_name}</p>
              <p>{selected.customer_signed_at}</p>
              <p className="text-sm">
                {selected.company_signed_at
                  ? "Company signature recorded"
                  : "Awaiting company signature"}
              </p>
            </div>
          )}

          {selected.status === "active" && canClient("client.contracts.respond") && (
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
