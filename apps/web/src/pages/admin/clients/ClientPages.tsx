import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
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

export function AllClientsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-clients"],
    queryFn: () => api<{ clients: any[] }>("/clients/admin"),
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

      <DataTable
        data={data?.clients ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-clients.csv"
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

  if (isLoading) return <Skeleton className="h-64 w-full" />;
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
  const { data: clientsData } = useQuery({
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
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-contracts"],
    queryFn: () => api<{ contracts: any[] }>("/clients/admin/contracts"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "contract_code", header: "Contract ID", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.contract_code}</span> },
    { accessorKey: "client_name", header: "Client" },
    { accessorKey: "quote_code", header: "Quotation", cell: ({ row }) => <span className="font-mono text-xs">{row.original.quote_code || "—"}</span> },
    { accessorKey: "start_date", header: "Start Date" },
    { accessorKey: "end_date", header: "Expiry Date" },
    { accessorKey: "amount", header: "Contract Value", cell: ({ row }) => formatINR(row.original.amount) },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Contracts" description="Active and historical client service agreements linked to approved quotations." breadcrumbs={[{ label: "Client Management", to: "/app/admin/clients" }, { label: "Contracts" }]} />
      <DataTable data={data?.contracts ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} exportFilename="sentricore-contracts.csv" />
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
