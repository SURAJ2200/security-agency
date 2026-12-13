import { exportDirectory } from "@/lib/directory-export";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Edit2, Eye, FileText, Play, Plus, Printer, RefreshCw, Send, ShieldAlert, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ContractFormModal } from "@/components/admin/ContractFormModal";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { openContractPdfWindow } from "@/lib/contractPdf";
import { formatINR } from "@/lib/utils";
import { useAuth } from "@/lib/auth";

export function AllClientsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);


  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-clients", page, search],
    placeholderData: (prev) => prev,
    queryFn: () => api<{ clients: any[]; hasMore: boolean }>(`/clients/admin?page=${page}&search=${encodeURIComponent(search)}`),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/clients/admin", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Client created");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["admin-clients"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "client_code", header: "Client ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.client_code || row.original.id.slice(0, 8)}</span> },
    {
      accessorKey: "name",
      header: "Company",
      cell: ({ row }) => (
        <Link to={`/app/admin/clients/${row.original.id}`} className="font-medium text-royal hover:underline">
          {row.original.name}
        </Link>
      ),
    },
    { accessorKey: "industry", header: "Industry", cell: ({ row }) => row.original.industry || "—" },
    { accessorKey: "active_sites", header: "Sites" },
    { accessorKey: "deployed_workforce", header: "Deployed" },
    { accessorKey: "active_contracts", header: "Contracts" },
    { accessorKey: "outstanding_balance", header: "Outstanding", cell: ({ row }) => formatINR(row.original.outstanding_balance || 0) },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "View",
      cell: ({ row }) => (
        <Link to={`/app/admin/clients/${row.original.id}`}>
          <Button size="icon" variant="ghost" aria-label="View client"><Eye className="h-4 w-4" /></Button>
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Clients"
        description="Manage enterprise clients, active sites, contracts and billing summaries."
        breadcrumbs={[{ label: "Client Management" }, { label: "All Clients" }]}
        actions={
          can("clients", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Add Client
            </Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <CardTitle className="mb-3">Create Client</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                name: fd.get("name"),
                industry: fd.get("industry") || null,
                gstin: fd.get("gstin") || null,
                billing_address: fd.get("billing_address") || null,
                payment_terms: fd.get("payment_terms") || "Net 30",
              });
            }}
          >
            <Input name="name" placeholder="Client Legal / Display Name *" required />
            <Input name="industry" placeholder="Industry" />
            <Input name="gstin" placeholder="GSTIN" />
            <Input name="billing_address" placeholder="Billing Address" className="md:col-span-2" />
            <Input name="payment_terms" placeholder="Payment Terms" defaultValue="Net 30" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Client</Button>
            </div>
          </form>
        </Card>
      )}

      <div className="flex items-center justify-between gap-3">
        <Button variant="outline"
          disabled={page === 1 || isLoading}
          onClick={() => setPage(p => Math.max(1, p - 1))}>
          Previous
        </Button>
        <span className="text-sm">Page {page}</span>
        <Button variant="outline"
          disabled={!data?.hasMore || isLoading}
          onClick={() => setPage(p => p + 1)}>
          Next
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <form className="flex gap-2" onSubmit={e => {
          e.preventDefault();
          setPage(1);
          setSearch(searchInput.trim());
        }}>
          <Input
            placeholder="Search all records..."
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
          />
          <Button type="submit">Search</Button>
        </form>
        <Button variant="outline" onClick={() => {
          setSearchInput("");
          setSearch("");
          setPage(1);
        }}>Clear</Button>
        <Button variant="outline" disabled={exporting}
          onClick={async () => {
            if (exporting) return;
            setExporting(true);
            try {
              await exportDirectory(
                `/clients/admin?search=${encodeURIComponent(search)}`, "clients", ["client_code", "name", "industry", "active_sites", "deployed_workforce", "active_contracts", "outstanding_balance", "status"], "rajcommando-clients.csv"
              );
              toast.success("Clients CSV downloaded");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Export failed");
            } finally {
              setExporting(false);
            }
          }}>
          {exporting ? "Exporting..." : "Download CSV (All)"}
        </Button>
        <Button variant="outline" disabled={exporting}
          onClick={async () => {
            if (exporting) return;
            setExporting(true);
            try {
              await exportDirectory(
                `/clients/admin?search=${encodeURIComponent(search)}`,
                "clients",
                ["client_code", "name", "industry", "active_sites", "deployed_workforce", "active_contracts", "outstanding_balance", "status"],
                "rajcommando-clients.pdf",
                {
                  format: "pdf",
                  title: "Clients Directory Report",
                  filtersSummary: search ? `Search: "${search}"` : "All Authorized Clients",
                },
              );
              toast.success("Clients PDF downloaded");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "PDF export failed");
            } finally {
              setExporting(false);
            }
          }}>
          {exporting ? "Exporting..." : "Download PDF (All)"}
        </Button>
      </div>
      <p className="text-xs text-slategray">
        Global search covers all authorized records. Table sorting applies to the loaded page.
      </p>
      <DataTable
        data={data?.clients ?? []}
        columns={columns}
        loading={isLoading}
        fetching={isFetching}
        error={error ? (error as Error).message : null}
        onRetry={() => void refetch()}
        exportFilename={`sentricore-clients-page-${page}.csv`}
      />
    </div>
  );
}

export function ClientDetailPage() {
  const { id } = useParams();
  const [tab, setTab] = useState<"overview" | "contacts" | "sites" | "contracts" | "workforce" | "invoices" | "incidents">("overview");

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-client-detail", id],
    queryFn: () => api<any>(`/clients/admin/detail/${id}`),
    enabled: Boolean(id),
  });

  if (isLoading) return <ListSkeleton rows={5} />;
  if (error || !data?.client) return <Card className="border-rose-300 bg-rose-50 text-rose-700">Client not found.</Card>;

  const c = data.client;
  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "contacts", label: `Contacts (${data.contacts.length})` },
    { key: "sites", label: `Sites (${data.sites.length})` },
    { key: "contracts", label: `Contracts (${data.contracts.length})` },
    { key: "workforce", label: `Workforce (${data.workforce.length})` },
    { key: "invoices", label: `Billing (${data.invoices.length})` },
    { key: "incidents", label: `Incidents (${data.incidents.length})` },
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.name}
        description={`${c.industry || "Enterprise Client"} · GSTIN: ${c.gstin || "N/A"}`}
        breadcrumbs={[
          { label: "Client Management", to: "/app/admin/clients" },
          { label: c.name },
        ]}
        actions={<StatusBadge status={c.status} />}
      />

      <div className="flex flex-wrap gap-2 border-b border-navy/10 pb-2">
        {tabs.map((t) => (
          <Button key={t.key} size="sm" variant={tab === t.key ? "default" : "ghost"} onClick={() => setTab(t.key)}>
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "overview" && (
        <Card>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-slategray">Client Code</dt><dd className="font-mono">{c.client_code || c.id}</dd></div>
            <div><dt className="text-xs text-slategray">Payment Terms</dt><dd>{c.payment_terms || "Net 30"}</dd></div>
            <div><dt className="text-xs text-slategray">Billing Address</dt><dd>{c.billing_address || "—"}</dd></div>
            <div><dt className="text-xs text-slategray">GSTIN</dt><dd>{c.gstin || "—"}</dd></div>
          </dl>
        </Card>
      )}
      {tab === "contacts" && (
        <Card className="space-y-2">
          {data.contacts.map((ct: any) => (
            <div key={ct.id} className="flex justify-between border-b border-navy/10 py-2 text-sm last:border-0">
              <div><p className="font-medium">{ct.name}</p><p className="text-xs text-slategray">{ct.email} · {ct.phone}</p></div>
              <span className="text-xs text-slategray">{ct.title}</span>
            </div>
          ))}
        </Card>
      )}
      {tab === "sites" && (
        <Card className="space-y-2">
          {data.sites.map((s: any) => (
            <div key={s.id} className="flex justify-between border-b border-navy/10 py-2 text-sm last:border-0">
              <div><p className="font-medium">{s.name}</p><p className="text-xs text-slategray">{s.address}, {s.city}</p></div>
              <span className="font-mono text-xs">{s.qr_token}</span>
            </div>
          ))}
        </Card>
      )}
      {tab === "contracts" && (
        <Card className="space-y-2">
          {data.contracts.map((ctr: any) => (
            <div key={ctr.id} className="flex justify-between border-b border-navy/10 py-2 text-sm last:border-0">
              <div><p className="font-mono font-semibold">{ctr.contract_code}</p><p className="text-xs text-slategray">{ctr.start_date} → {ctr.end_date}</p></div>
              <div className="text-right"><p className="font-semibold">{formatINR(ctr.amount)}</p><StatusBadge status={ctr.status} /></div>
            </div>
          ))}
        </Card>
      )}
      {tab === "workforce" && (
        <Card className="space-y-2">
          {data.workforce.map((w: any) => (
            <div key={w.id} className="flex justify-between border-b border-navy/10 py-2 text-sm last:border-0">
              <div><p className="font-medium">{w.full_name}</p><p className="text-xs text-slategray">{w.employee_code} · {w.site_name}</p></div>
              <StatusBadge status={w.status} />
            </div>
          ))}
        </Card>
      )}
      {tab === "invoices" && (
        <Card className="space-y-2">
          {data.invoices.map((inv: any) => (
            <div key={inv.id} className="flex justify-between border-b border-navy/10 py-2 text-sm last:border-0">
              <div><p className="font-mono font-semibold">{inv.invoice_code}</p><p className="text-xs text-slategray">Due {inv.due_date}</p></div>
              <div className="text-right"><p className="font-semibold">{formatINR(inv.amount + inv.gst_amount)}</p><StatusBadge status={inv.status} /></div>
            </div>
          ))}
        </Card>
      )}
      {tab === "incidents" && (
        <Card className="space-y-2">
          {data.incidents.map((inc: any) => (
            <div key={inc.id} className="flex justify-between border-b border-navy/10 py-2 text-sm last:border-0">
              <div><p className="font-medium">{inc.category} · {inc.site_name}</p><p className="text-xs text-slategray">{inc.description}</p></div>
              <StatusBadge status={inc.status} />
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

export function ClientContactsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-client-contacts"],
    queryFn: () => api<{ contacts: any[] }>("/clients/admin/contacts"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "name", header: "Contact Name" },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "title", header: "Designation", cell: ({ row }) => row.original.title || "—" },
    { accessorKey: "email", header: "Email" },
    { accessorKey: "phone", header: "Phone", cell: ({ row }) => row.original.phone || "—" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status || "active"} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Client Contacts" description="Authorized client points of contact for operations, billing and escalations." breadcrumbs={[{ label: "Client Management", to: "/app/admin/clients" }, { label: "Contacts" }]} />
      <DataTable data={data?.contacts ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ClientSitesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-client-sites"],
    queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites"),
  });
  const { data: clientsData } = useQuery({ enabled: open,
    queryKey: ["admin-clients"],
    queryFn: () => api<{ clients: any[] }>("/clients/admin"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/clients/admin/sites", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Site created");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["admin-client-sites"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "site_code", header: "Site Code", cell: ({ row }) => <span className="font-mono text-xs">{row.original.site_code || "—"}</span> },
    { accessorKey: "name", header: "Site Name" },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "city", header: "City", cell: ({ row }) => `${row.original.city}, ${row.original.state}` },
    { accessorKey: "geofence_radius_m", header: "Geofence (m)" },
    { accessorKey: "active_deployments", header: "Active Guards" },
    { accessorKey: "qr_token", header: "QR Token", cell: ({ row }) => <span className="font-mono text-xs">{row.original.qr_token}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Sites"
        description="Manage deployment locations, coordinates, geofence radii and QR verification tokens."
        breadcrumbs={[{ label: "Client Management", to: "/app/admin/clients" }, { label: "Client Sites" }]}
        actions={
          can("clients", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Add Site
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
                clientId: fd.get("clientId"),
                name: fd.get("name"),
                address: fd.get("address"),
                city: fd.get("city"),
                state: fd.get("state"),
                pincode: fd.get("pincode") || undefined,
                latitude: fd.get("latitude") ? Number(fd.get("latitude")) : null,
                longitude: fd.get("longitude") ? Number(fd.get("longitude")) : null,
                geofence_radius_m: Number(fd.get("geofence_radius_m") || 150),
              });
            }}
          >
            <select name="clientId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Client *</option>
              {(clientsData?.clients ?? []).map((cl) => (
                <option key={cl.id} value={cl.id}>{cl.name}</option>
              ))}
            </select>
            <Input name="name" placeholder="Site Name *" required />
            <Input name="address" placeholder="Street Address *" required />
            <Input name="city" placeholder="City *" required />
            <Input name="state" placeholder="State *" required />
            <Input name="pincode" placeholder="PIN Code" />
            <Input name="latitude" type="number" step="any" placeholder="Latitude (manual entry)" />
            <Input name="longitude" type="number" step="any" placeholder="Longitude (manual entry)" />
            <Input name="geofence_radius_m" type="number" defaultValue={150} placeholder="Geofence (m)" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Site</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.sites ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ClientAccountsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-client-accounts"],
    queryFn: () => api<{ accounts: any[] }>("/clients/admin/accounts"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "full_name", header: "User Name" },
    { accessorKey: "email", header: "Email" },
    { accessorKey: "client_name", header: "Client Organization", cell: ({ row }) => row.original.client_name || "—" },
    { accessorKey: "role", header: "Portal Role" },
    { accessorKey: "is_active", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.is_active === 1 ? "active" : "suspended"} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Client Accounts" description="Manage client portal access accounts (Client Portal UI built after Admin Portal completion)." breadcrumbs={[{ label: "Client Management", to: "/app/admin/clients" }, { label: "Client Accounts" }]} />
      <DataTable data={data?.accounts ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ServiceRequestsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-service-requests"],
    queryFn: () => api<{ serviceRequests: any[] }>("/clients/admin/service-requests"),
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) =>
      api(`/clients/admin/service-requests/${id}/resolve`, { method: "POST", json: { status, resolution: `Marked ${status} by Admin` } }),
    onSuccess: () => {
      toast.success("Service request updated");
      void qc.invalidateQueries({ queryKey: ["admin-service-requests"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "request_code", header: "Request ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.request_code}</span> },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "request_type", header: "Type" },
    { accessorKey: "description", header: "Description" },
    { accessorKey: "priority", header: "Priority", cell: ({ row }) => <StatusBadge status={row.original.priority} /> },
    { accessorKey: "approval_status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.approval_status} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) =>
        row.original.approval_status === "pending" && can("clients", "approve") ? (
          <div className="flex gap-1">
            <Button size="sm" onClick={() => resolveMutation.mutate({ id: row.original.id, status: "approved" })}>Approve</Button>
            <Button size="sm" variant="outline" onClick={() => resolveMutation.mutate({ id: row.original.id, status: "rejected" })}>Reject</Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Service Requests" description="Handle manpower additions, reductions, shift changes and site requests." breadcrumbs={[{ label: "Client Management", to: "/app/admin/clients" }, { label: "Service Requests" }]} />
      <DataTable data={data?.serviceRequests ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ContractsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialContractId = searchParams.get("contractId") || "";

  const [modalContract, setModalContract] = useState<{ mode: "view" | "edit"; contract: any } | null>(null);
  const [approvingContract, setApprovingContract] = useState<any | null>(null);
  const [approvalRemarks, setApprovalRemarks] = useState("");
  const [signingContract, setSigningContract] = useState<any | null>(null);
  const [signForm, setSignForm] = useState({
    customerRepName: "",
    customerRepDesignation: "",
    companyRepName: "",
    companyRepDesignation: "",
    customerSignedAt: "",
    companySignedAt: "",
    signedDocument: null as string | null,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-contracts"],
    queryFn: () => api<{ contracts: any[] }>("/clients/admin/contracts"),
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

  useEffect(() => {
    if (initialContractId && data?.contracts) {
      const found = data.contracts.find((c) => c.id === initialContractId);
      if (found) {
        setModalContract({ mode: "view", contract: found });
        searchParams.delete("contractId");
        setSearchParams(searchParams, { replace: true });
      }
    }
  }, [initialContractId, data?.contracts, searchParams, setSearchParams]);

  const submitMutation = useMutation({
    mutationFn: (id: string) => api(`/clients/admin/contracts/${id}/submit`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Contract submitted for approval");
      void qc.invalidateQueries({ queryKey: ["admin-contracts"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, decision, remarks }: { id: string; decision: "approve" | "reject"; remarks: string }) =>
      api(`/clients/admin/contracts/${id}/approve`, { method: "POST", json: { decision, remarks } }),
    onSuccess: (_res, vars) => {
      toast.success(vars.decision === "approve" ? "Contract approved" : "Changes requested / contract returned to draft");
      setApprovingContract(null);
      setApprovalRemarks("");
      void qc.invalidateQueries({ queryKey: ["admin-contracts"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const sendSignatureMutation = useMutation({
    mutationFn: (id: string) => api(`/clients/admin/contracts/${id}/send-signature`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Contract sent for signature");
      void qc.invalidateQueries({ queryKey: ["admin-contracts"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const signMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api(`/clients/admin/contracts/${id}/sign`, { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Signing details recorded");
      setSigningContract(null);
      void qc.invalidateQueries({ queryKey: ["admin-contracts"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const activateMutation = useMutation({
    mutationFn: (id: string) => api(`/clients/admin/contracts/${id}/activate`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Contract activated & client linked");
      void qc.invalidateQueries({ queryKey: ["admin-contracts"] });
      void qc.invalidateQueries({ queryKey: ["admin-clients"] });
      void qc.invalidateQueries({ queryKey: ["crm-deployment-requests"] });
      void qc.invalidateQueries({ queryKey: ["crm-leads"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const renewMutation = useMutation({
    mutationFn: (id: string) => api(`/clients/admin/contracts/${id}/renew`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Contract renewal initiated");
      void qc.invalidateQueries({ queryKey: ["admin-renewals"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const terminateMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api(`/clients/admin/contracts/${id}/terminate`, { method: "POST", json: { status: "terminated", reason } }),
    onSuccess: () => {
      toast.success("Contract terminated");
      void qc.invalidateQueries({ queryKey: ["admin-contracts"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleDownloadPdf = (ctr: any) => {
    try {
      openContractPdfWindow({
        contractCode: ctr.contract_code,
        contractTitle: ctr.contract_title || `${ctr.client_name} Security Services Agreement`,
        contractType: ctr.contract_type,
        contractDate: ctr.contract_date || ctr.created_at?.slice(0, 10),
        startDate: ctr.start_date,
        endDate: ctr.end_date,
        contractMonths: Number(ctr.contract_months || 12),
        serviceType: ctr.service_type,
        billingCycle: ctr.billing_cycle,
        noticePeriodDays: ctr.notice_period_days,
        companyName: ctr.company_name || ctr.client_name,
        contactPerson: ctr.contact_person,
        contactPhone: ctr.contact_phone,
        contactEmail: ctr.contact_email,
        billingAddress: ctr.billing_address,
        serviceLocation: ctr.service_location,
        quoteCode: ctr.quote_code,
        quotationVersion: ctr.quotation_version || 1,
        requestCode: ctr.request_code,
        surveyCode: ctr.survey_code,
        salesExecutiveName: ctr.sales_executive_name,
        lineItems: ctr.line_items || [],
        totalManpower: Number(ctr.total_manpower || 0),
        subtotal: Number(ctr.subtotal || ctr.amount || 0),
        discountAmount: Number(ctr.discount_amount || 0),
        taxableAmount: Number(ctr.taxable_amount || ctr.amount || 0),
        taxRate: Number(ctr.tax_rate ?? 18),
        taxAmount: Number(ctr.tax_amount || 0),
        monthlyAmount: Number(ctr.monthly_amount || ctr.amount || 0),
        contractValue: Number(ctr.contract_value || ctr.amount || 0),
        paymentTerms: ctr.payment_terms,
        paymentDueDays: ctr.payment_due_days,
        scopeOfServices: ctr.scope_of_services,
        dutyHours: ctr.duty_hours,
        attendanceRequirements: ctr.attendance_requirements,
        replacementPolicy: ctr.replacement_policy,
        clientResponsibilities: ctr.client_responsibilities,
        agencyResponsibilities: ctr.agency_responsibilities,
        slaRequirements: ctr.sla_requirements,
        terminationConditions: ctr.termination_conditions,
        renewalConditions: ctr.renewal_conditions,
        additionalTerms: ctr.additional_terms,
        customerRepName: ctr.customer_rep_name,
        customerRepDesignation: ctr.customer_rep_designation,
        companyRepName: ctr.company_rep_name,
        companyRepDesignation: ctr.company_rep_designation,
        customerSignedAt: ctr.customer_signed_at,
        companySignedAt: ctr.company_signed_at,
        branding: brandingData?.branding ?? null,
      });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "contract_code",
      header: "Contract ID",
      cell: ({ row }) => (
        <span className="whitespace-nowrap font-mono text-xs font-semibold text-slate-900">
          {row.original.contract_code}
        </span>
      ),
    },
    {
      accessorKey: "client_name",
      header: "Client & Quote",
      cell: ({ row }) => (
        <div className="max-w-[155px]">
          <p className="truncate font-semibold text-slate-900" title={row.original.client_name}>
            {row.original.client_name}
          </p>
          <p className="truncate font-mono text-[11px] text-slate-500">
            {row.original.quote_code || "—"} {row.original.quotation_version ? `v${row.original.quotation_version}` : ""}
          </p>
        </div>
      ),
    },
    {
      id: "manpower",
      header: "Manpower & Amt",
      cell: ({ row }) => (
        <div className="whitespace-nowrap text-xs">
          <p className="font-semibold text-slate-900">{formatINR(row.original.monthly_amount || row.original.amount)}</p>
          <p className="text-[11px] text-slate-500">
            {row.original.guards_count || 0}G / {row.original.supervisors_count || 0}S
          </p>
        </div>
      ),
    },
    {
      accessorKey: "start_date",
      header: "Term",
      cell: ({ row }) => (
        <div className="whitespace-nowrap text-xs text-slate-700">
          <p>{row.original.start_date}</p>
          <p className="text-[11px] text-slate-500">to {row.original.end_date}</p>
        </div>
      ),
    },
    {
      accessorKey: "sales_executive_name",
      header: "Executive",
      cell: ({ row }) => (
        <span className="block max-w-[105px] truncate text-xs text-slate-700">
          {row.original.sales_executive_name || "—"}
        </span>
      ),
    },
    {
      accessorKey: "approval_status",
      header: "Approval & Sign",
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-1 whitespace-nowrap">
          <StatusBadge status={row.original.approval_status || "pending"} />
          <span className="text-[11px] capitalize text-slate-500">
            Sign: {(row.original.signing_status || "pending").replaceAll("_", " ")}
          </span>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <div className="whitespace-nowrap">
          <StatusBadge status={row.original.status} />
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div className="flex items-center gap-1 whitespace-nowrap">
            <Button size="sm" variant="ghost" className="h-7 px-1.5" title="View Details" onClick={() => setModalContract({ mode: "view", contract: c })}>
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 px-1.5" title="Download PDF" onClick={() => handleDownloadPdf(c)}>
              <Printer className="h-3.5 w-3.5" />
            </Button>
            {c.status === "draft" && can("clients", "edit") && (
              <>
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setModalContract({ mode: "edit", contract: c })}>
                  <Edit2 className="mr-1 h-3 w-3" /> Edit
                </Button>
                <Button size="sm" className="h-7 px-2 text-xs" onClick={() => submitMutation.mutate(c.id)}>
                  <Send className="mr-1 h-3 w-3" /> Submit
                </Button>
              </>
            )}
            {c.status === "pending_approval" && can("clients", "approve") && (
              <Button
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setApprovingContract(c);
                  setApprovalRemarks("");
                }}
              >
                <CheckCircle2 className="mr-1 h-3 w-3" /> Approve / Review
              </Button>
            )}
            {c.status === "approved" && can("clients", "edit") && (
              <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => sendSignatureMutation.mutate(c.id)}>
                <Send className="mr-1 h-3 w-3" /> Send for Sign
              </Button>
            )}
            {c.status === "sent_for_signature" && !c.customer_signed_at && (
              <span className="text-xs text-amber-600">
                Awaiting Customer Signature
              </span>
            )}
            {c.status === "sent_for_signature" && c.customer_signed_at && (c.signed_document || c.signing_status === "partially_signed") && can("clients", "edit") && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setSigningContract(c);
                  setSignForm({
                    customerRepName: c.customer_rep_name || c.contact_person || "",
                    customerRepDesignation: c.customer_rep_designation || "",
                    companyRepName: c.company_rep_name || "",
                    companyRepDesignation: c.company_rep_designation || "Authorized Signatory",
                    customerSignedAt: String(c.customer_signed_at || "").slice(0, 10),
                    companySignedAt: new Date().toISOString().slice(0, 10),
                    signedDocument: c.signed_document || null,
                  });
                }}
              >
                <Upload className="mr-1 h-3 w-3" /> Sign on Behalf of Company
              </Button>
            )}
            {c.status === "signed" && can("clients", "approve") && (
              <Button size="sm" className="h-7 px-2 text-xs" onClick={() => activateMutation.mutate(c.id)}>
                <Play className="mr-1 h-3 w-3" /> Activate
              </Button>
            )}
            {c.status === "active" && (
              <>
                {c.client_id && (
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => navigate(`/app/admin/clients/${c.client_id}`)}>
                    Client
                  </Button>
                )}
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => navigate(`/app/admin/deployments/new?contractId=${encodeURIComponent(c.id)}`)}>
                  Deploy
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-1.5" title="Renew Contract" onClick={() => renewMutation.mutate(c.id)}>
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
                {can("clients", "approve") && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-1.5 text-rose-600 hover:bg-rose-50"
                    title="Terminate Contract"
                    onClick={() => {
                      const reason = window.prompt(`Reason to terminate ${c.contract_code}?`);
                      if (reason) terminateMutation.mutate({ id: c.id, reason });
                    }}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                  </Button>
                )}
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contracts"
        description="Manage service agreements from draft, approval, signatures, and client activation."
        breadcrumbs={[{ label: "Client Management", to: "/app/admin/clients" }, { label: "Contracts" }]}
      />
      <DataTable
        data={data?.contracts ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-contracts.csv"
      />

      {modalContract && (
        <ContractFormModal
          mode={modalContract.mode}
          contract={modalContract.contract}
          onClose={() => setModalContract(null)}
        />
      )}

      {approvingContract && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Contract Approval — {approvingContract.contract_code}
                </h3>
                <p className="text-xs text-slate-500">{approvingContract.client_name}</p>
              </div>
              <button type="button" onClick={() => setApprovingContract(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2">
              <div><dt className="text-slate-500">Approved Manpower</dt><dd className="font-semibold">{approvingContract.guards_count || 0}G / {approvingContract.supervisors_count || 0}S</dd></div>
              <div><dt className="text-slate-500">Duration</dt><dd className="font-semibold">{approvingContract.contract_months || 12} months</dd></div>
              <div><dt className="text-slate-500">Monthly Amount</dt><dd className="font-semibold text-royal">{formatINR(approvingContract.monthly_amount || approvingContract.amount)}</dd></div>
              <div><dt className="text-slate-500">Total Contract Value</dt><dd className="font-bold">{formatINR(approvingContract.contract_value || approvingContract.amount)}</dd></div>
            </dl>
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700">
                Approval Remarks / Rejection Reason
              </label>
              <Textarea
                rows={3}
                value={approvalRemarks}
                onChange={(e) => setApprovalRemarks(e.target.value)}
                placeholder="Enter approval remarks or reason for requesting changes…"
              />
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setApprovingContract(null)}>Cancel</Button>
                <Button
                  type="button"
                  variant="outline"
                  className="border-rose-300 text-rose-700 hover:bg-rose-50"
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate({ id: approvingContract.id, decision: "reject", remarks: approvalRemarks })}
                >
                  Reject / Request Changes
                </Button>
                <Button
                  type="button"
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate({ id: approvingContract.id, decision: "approve", remarks: approvalRemarks })}
                >
                  Approve
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {signingContract && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Record Signing Details — {signingContract.contract_code}
                </h3>
                <p className="text-xs text-slate-500">{signingContract.client_name}</p>
              </div>
              <button type="button" onClick={() => setSigningContract(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!window.confirm(
                  "I confirm that I am authorized to sign this agreement on behalf of the company and accept its terms."
                )) return;
                signMutation.mutate({ id: signingContract.id, body: signForm });
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Customer Representative *</label>
                  <Input required value={signForm.customerRepName} onChange={(e) => setSignForm((s) => ({ ...s, customerRepName: e.target.value }))} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Customer Designation</label>
                  <Input value={signForm.customerRepDesignation} onChange={(e) => setSignForm((s) => ({ ...s, customerRepDesignation: e.target.value }))} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Company Representative *</label>
                  <Input required value={signForm.companyRepName} onChange={(e) => setSignForm((s) => ({ ...s, companyRepName: e.target.value }))} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Company Designation</label>
                  <Input value={signForm.companyRepDesignation} onChange={(e) => setSignForm((s) => ({ ...s, companyRepDesignation: e.target.value }))} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Customer Signature Date *</label>
                  <Input type="date" required value={signForm.customerSignedAt} onChange={(e) => setSignForm((s) => ({ ...s, customerSignedAt: e.target.value }))} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Company Signature Date *</label>
                  <Input type="date" required value={signForm.companySignedAt} onChange={(e) => setSignForm((s) => ({ ...s, companySignedAt: e.target.value }))} />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Signed Contract Upload</label>
                <input
                  type="file"
                  className="block w-full text-xs text-slate-600"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 350 * 1024) {
                      toast.error("Signed contract file must be under 350 KB.");
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === "string") {
                        setSignForm((s) => ({ ...s, signedDocument: reader.result as string }));
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSigningContract(null)}>Cancel</Button>
                <Button type="submit" disabled={signMutation.isPending}>
                  {signMutation.isPending ? "Saving..." : "Save Signing Details"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function RenewalsPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-renewals"],
    queryFn: () => api<{ expiringContracts: any[]; renewals: any[] }>("/clients/admin/renewals"),
  });

  const initiateMutation = useMutation({
    mutationFn: (id: string) => api(`/clients/admin/contracts/${id}/renew`, { method: "POST", json: {} }),
    onSuccess: () => {
      toast.success("Renewal workflow initiated");
      void qc.invalidateQueries({ queryKey: ["admin-renewals"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "contract_code", header: "Contract ID", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.contract_code}</span> },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "end_date", header: "Expiry Date" },
    { accessorKey: "days_remaining", header: "Days Remaining", cell: ({ row }) => `${row.original.days_remaining ?? "—"} days` },
    { accessorKey: "amount", header: "Value", cell: ({ row }) => formatINR(row.original.amount) },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) => (
        <Button size="sm" variant="outline" onClick={() => initiateMutation.mutate(row.original.id)} className="gap-1">
          <RefreshCw className="h-3.5 w-3.5" /> Start Renewal
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Contract Renewals" description="Monitor upcoming contract expiries and manage renewal agreements." breadcrumbs={[{ label: "Client Management", to: "/app/admin/clients" }, { label: "Renewals" }]} />
      <DataTable data={data?.expiringContracts ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
