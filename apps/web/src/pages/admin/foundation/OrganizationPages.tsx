import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, Edit2, Eye, Plus, Archive, Upload, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, FormSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function CompanyProfilePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string>("");
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["organization-profile"],
    queryFn: () => api<{ organization: any; activity: any[] }>("/organization"),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api("/organization", { method: "PUT", json: payload }),
    onSuccess: () => {
      toast.success("Company profile updated");
      setEditing(false);
      void qc.invalidateQueries({ queryKey: ["organization-profile"] });
      void qc.invalidateQueries({ queryKey: ["public-branding"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const org = data?.organization;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Profile"
        description="Manage legal entity details, tax identifiers, registered office and branding."
        breadcrumbs={[{ label: "Organization" }, { label: "Company Profile" }]}
        actions={
          can("organization", "edit") && org && !editing ? (
            <Button
              onClick={() => {
                setLogoUrl(org.logo_url || "");
                setEditing(true);
              }}
              className="gap-1.5"
            >
              <Edit2 className="h-4 w-4" /> Edit Profile
            </Button>
          ) : null
        }
      />

      {isLoading ? (
        <FormSkeleton fields={6} columns={2} withSubmit={false} />
      ) : error ? (
        <Card className="border-rose-300 bg-rose-50 text-rose-700">Failed to load company profile.</Card>
      ) : !org ? null : editing ? (
        <Card>
          <CardTitle className="mb-4">Edit Company Profile</CardTitle>
          <form
            className="grid gap-4 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              saveMutation.mutate({
                legal_name: fd.get("legal_name"),
                display_name: fd.get("display_name"),
                tagline: fd.get("tagline") || null,
                registration_number: fd.get("registration_number") || null,
                email: fd.get("email") || null,
                phone: fd.get("phone") || null,
                website: fd.get("website") || null,
                registered_office: fd.get("registered_office") || null,
                city: fd.get("city") || null,
                state: fd.get("state") || null,
                pin_code: fd.get("pin_code") || null,
                gstin: fd.get("gstin") || null,
                pan: fd.get("pan") || null,
                financial_year: fd.get("financial_year") || "2026-27",
                currency: fd.get("currency") || "INR",
                timezone: fd.get("timezone") || "Asia/Kolkata",
                logo_url: logoUrl.trim() || null,
              });
            }}
          >
            <div className="col-span-full flex flex-wrap items-center gap-4 rounded-xl border border-navy/10 bg-cloud/50 p-4 dark:border-white/10 dark:bg-white/5">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={org.display_name || org.name}
                  className="h-16 w-16 shrink-0 rounded-xl border border-navy/10 bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-navy text-gold">
                  <Building2 className="h-8 w-8" />
                </div>
              )}
              <div className="min-w-[220px] flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 350 * 1024) {
                        toast.error("Logo file too large", "Please choose an image under 350 KB.");
                        e.target.value = "";
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === "string") {
                          setLogoUrl(reader.result);
                        }
                      };
                      reader.readAsDataURL(file);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" /> Upload Logo
                  </Button>
                  {logoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 text-rose-600 hover:text-rose-700"
                      onClick={() => setLogoUrl("")}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </Button>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Logo URL (or upload image above)</label>
                  <Input
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://example.com/logo.png"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Legal Company Name *</label>
              <Input name="legal_name" defaultValue={org.legal_name || org.name} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Display Name *</label>
              <Input name="display_name" defaultValue={org.display_name || org.name} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Tagline</label>
              <Input name="tagline" defaultValue={org.tagline || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Registration Number</label>
              <Input name="registration_number" defaultValue={org.registration_number || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Official Email</label>
              <Input name="email" type="email" defaultValue={org.email || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Phone</label>
              <Input name="phone" defaultValue={org.phone || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Website</label>
              <Input name="website" defaultValue={org.website || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Registered Office</label>
              <Input name="registered_office" defaultValue={org.registered_office || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">City</label>
              <Input name="city" defaultValue={org.city || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">State</label>
              <Input name="state" defaultValue={org.state || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">PIN Code</label>
              <Input name="pin_code" defaultValue={org.pin_code || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">GSTIN</label>
              <Input name="gstin" defaultValue={org.gstin || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">PAN</label>
              <Input name="pan" defaultValue={org.pan || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Financial Year</label>
              <Input name="financial_year" defaultValue={org.financial_year || "2026-27"} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Currency *</label>
              <Input name="currency" defaultValue={org.currency || "INR"} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Timezone *</label>
              <Input name="timezone" defaultValue={org.timezone || "Asia/Kolkata"} required />
            </div>
            <div className="col-span-full flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <div className="flex items-start gap-4">
              {org.logo_url ? (
                <img
                  src={org.logo_url}
                  alt={org.display_name || org.name}
                  className="h-14 w-14 shrink-0 rounded-xl border border-navy/10 bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-navy text-gold">
                  <Building2 className="h-7 w-7" />
                </div>
              )}
              <div>
                <h2 className="font-display text-xl font-bold">{org.display_name || org.name}</h2>
                <p className="text-sm text-slategray">{org.legal_name}</p>
                {org.tagline && <p className="mt-1 text-xs text-royal">{org.tagline}</p>}
              </div>
            </div>
            <dl className="mt-6 grid gap-4 border-t border-navy/10 pt-4 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-slategray">Registration No.</dt><dd className="font-medium">{org.registration_number || "—"}</dd></div>
              <div><dt className="text-xs text-slategray">GSTIN / PAN</dt><dd className="font-medium">{org.gstin || "—"} / {org.pan || "—"}</dd></div>
              <div><dt className="text-xs text-slategray">Email / Phone</dt><dd className="font-medium">{org.email || "—"} · {org.phone || "—"}</dd></div>
              <div><dt className="text-xs text-slategray">Registered Office</dt><dd className="font-medium">{[org.registered_office, org.city, org.state, org.pin_code].filter(Boolean).join(", ") || "—"}</dd></div>
              <div><dt className="text-xs text-slategray">Financial Year</dt><dd className="font-medium">{org.financial_year || "2026-27"}</dd></div>
              <div><dt className="text-xs text-slategray">Currency & Timezone</dt><dd className="font-medium">{org.currency || "INR"} · {org.timezone || "Asia/Kolkata"}</dd></div>
            </dl>
          </Card>

          <Card>
            <CardTitle className="mb-3">Recent Profile Activity</CardTitle>
            <div className="space-y-3 text-xs">
              {(data?.activity ?? []).length === 0 ? (
                <p className="text-slategray">No profile edits recorded yet.</p>
              ) : (
                data?.activity.map((a) => (
                  <div key={a.id} className="border-b border-navy/10 pb-2 last:border-0">
                    <p className="font-medium capitalize">{String(a.action).replaceAll("_", " ")}</p>
                    <p className="text-slategray">{a.actor_name || "System"} · {new Date(a.created_at).toLocaleString()}</p>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

type BranchRow = {
  id: string;
  code: string | null;
  name: string;
  city: string;
  state: string;
  operating_region: string | null;
  manager_name: string | null;
  employee_count: number;
  active_sites: number;
  status: string;
};

export function BranchesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<BranchRow | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<BranchRow | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["branches", statusFilter],
    queryFn: () => api<{ branches: BranchRow[] }>(`/branches?status=${statusFilter}`),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: { id?: string; body: Record<string, unknown> }) =>
      payload.id
        ? api(`/branches/${payload.id}`, { method: "PUT", json: payload.body })
        : api("/branches", { method: "POST", json: payload.body }),
    onSuccess: () => {
      toast.success(editingBranch ? "Branch updated" : "Branch created");
      setFormOpen(false);
      setEditingBranch(null);
      void qc.invalidateQueries({ queryKey: ["branches"] });
      void qc.invalidateQueries({ queryKey: ["admin-branches-selector"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api(`/branches/${id}/archive`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Branch archived");
      setArchiveTarget(null);
      void qc.invalidateQueries({ queryKey: ["branches"] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
      setArchiveTarget(null);
    },
  });

  const branches = data?.branches ?? [];

  const columns: ColumnDef<BranchRow>[] = [
    { accessorKey: "code", header: "Code", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.code || "—"}</span> },
    {
      accessorKey: "name",
      header: "Branch Name",
      cell: ({ row }) => (
        <Link to={`/app/admin/organization/branches/${row.original.id}`} className="font-medium text-royal hover:underline">
          {row.original.name}
        </Link>
      ),
    },
    { accessorKey: "city", header: "Location", cell: ({ row }) => `${row.original.city}, ${row.original.state}` },
    { accessorKey: "manager_name", header: "Manager", cell: ({ row }) => row.original.manager_name || "Unassigned" },
    { accessorKey: "employee_count", header: "Employees" },
    { accessorKey: "active_sites", header: "Active Sites" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Link to={`/app/admin/organization/branches/${row.original.id}`}>
            <Button variant="ghost" size="icon" aria-label="View branch"><Eye className="h-4 w-4" /></Button>
          </Link>
          {can("organization", "edit") && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Edit branch"
              onClick={() => {
                setEditingBranch(row.original);
                setFormOpen(true);
              }}
            >
              <Edit2 className="h-4 w-4" />
            </Button>
          )}
          {can("organization", "archive") && row.original.status !== "archived" && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Archive branch"
              onClick={() => setArchiveTarget(row.original)}
            >
              <Archive className="h-4 w-4 text-rose-600" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches"
        description="Manage regional operating branches, branch managers and operational scope."
        breadcrumbs={[{ label: "Organization", to: "/app/admin/organization" }, { label: "Branches" }]}
        actions={
          can("organization", "create") ? (
            <Button
              onClick={() => {
                setEditingBranch(null);
                setFormOpen(true);
              }}
              className="gap-1.5"
            >
              <Plus className="h-4 w-4" /> Add Branch
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><p className="text-xs text-slategray">Total Branches</p><p className="mt-1 text-2xl font-bold">{branches.length}</p></Card>
        <Card><p className="text-xs text-slategray">Active Branches</p><p className="mt-1 text-2xl font-bold text-emerald-600">{branches.filter((b) => b.status === "active").length}</p></Card>
        <Card><p className="text-xs text-slategray">Total Branch Employees</p><p className="mt-1 text-2xl font-bold">{branches.reduce((s, b) => s + (b.employee_count || 0), 0)}</p></Card>
      </div>

      {formOpen && (
        <Card>
          <CardTitle className="mb-3">{editingBranch ? "Edit Branch" : "Create Branch"}</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              saveMutation.mutate({
                id: editingBranch?.id,
                body: {
                  code: fd.get("code"),
                  name: fd.get("name"),
                  city: fd.get("city"),
                  state: fd.get("state"),
                  operating_region: fd.get("operating_region") || null,
                  address: fd.get("address") || null,
                  pin_code: fd.get("pin_code") || null,
                  phone: fd.get("phone") || null,
                  email: fd.get("email") || "",
                  status: fd.get("status") || "active",
                },
              });
            }}
          >
            <Input name="code" placeholder="Branch Code (e.g. BLR-01) *" defaultValue={editingBranch?.code || ""} required />
            <Input name="name" placeholder="Branch Name *" defaultValue={editingBranch?.name || ""} required />
            <Input name="operating_region" placeholder="Operating Region" defaultValue={editingBranch?.operating_region || ""} />
            <Input name="city" placeholder="City *" defaultValue={editingBranch?.city || ""} required />
            <Input name="state" placeholder="State *" defaultValue={editingBranch?.state || ""} required />
            <Input name="pin_code" placeholder="PIN Code" />
            <Input name="address" placeholder="Address" className="md:col-span-2" />
            <select name="status" defaultValue={editingBranch?.status || "active"} className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <Input name="phone" placeholder="Contact Phone" />
            <Input name="email" type="email" placeholder="Branch Email" />
            <div className="col-span-full flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => { setFormOpen(false); setEditingBranch(null); }}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving..." : "Save Branch"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        data={branches}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-branches.csv"
        toolbarExtra={
          <select
            aria-label="Filter branches by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
          </select>
        }
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Branch"
        description={`Archive "${archiveTarget?.name}"? Branches with active employees or active deployments cannot be archived.`}
        confirmLabel="Archive"
        destructive
        loading={archiveMutation.isPending}
        onConfirm={() => archiveTarget && archiveMutation.mutate(archiveTarget.id)}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}

export function BranchDetailPage() {
  const { id } = useParams();
  const [tab, setTab] = useState<"overview" | "admins" | "employees" | "deployments" | "activity">("overview");
  const { data, isLoading, error } = useQuery({
    queryKey: ["branch-detail", id],
    queryFn: () => api<{ branch: any; admins: any[]; employees: any[]; deployments: any[]; activity: any[] }>(`/branches/${id}`),
    enabled: Boolean(id),
  });

  if (isLoading) return <DashboardSkeleton metrics={4} charts={0} rows={3} />;
  if (error || !data?.branch) {
    return <Card className="border-rose-300 bg-rose-50 text-rose-700">{(error as Error)?.message || "Branch not found"}</Card>;
  }

  const b = data.branch;
  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "admins", label: `Administrators (${data.admins.length})` },
    { key: "employees", label: `Employees (${data.employees.length})` },
    { key: "deployments", label: `Deployments (${data.deployments.length})` },
    { key: "activity", label: `Activity (${data.activity.length})` },
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader
        title={b.name}
        description={`${b.code || "BR"} · ${b.city}, ${b.state}`}
        breadcrumbs={[
          { label: "Organization", to: "/app/admin/organization" },
          { label: "Branches", to: "/app/admin/organization/branches" },
          { label: b.name },
        ]}
        actions={<StatusBadge status={b.status || "active"} />}
      />

      <div className="flex flex-wrap gap-2 border-b border-navy/10 pb-2">
        {tabs.map((t) => (
          <Button
            key={t.key}
            size="sm"
            variant={tab === t.key ? "default" : "ghost"}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "overview" && (
        <Card>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-slategray">Branch Code</dt><dd className="font-mono font-semibold">{b.code || "—"}</dd></div>
            <div><dt className="text-xs text-slategray">Region</dt><dd className="font-medium">{b.operating_region || "—"}</dd></div>
            <div><dt className="text-xs text-slategray">Address</dt><dd className="font-medium">{b.address || `${b.city}, ${b.state}`}</dd></div>
            <div><dt className="text-xs text-slategray">Contact</dt><dd className="font-medium">{b.phone || "—"} · {b.email || "—"}</dd></div>
          </dl>
        </Card>
      )}
      {tab === "admins" && (
        <Card className="space-y-2">
          {data.admins.length === 0 ? <p className="text-sm text-slategray">No branch administrators assigned.</p> : data.admins.map((a) => (
            <div key={a.id} className="flex items-center justify-between border-b border-navy/10 py-2 last:border-0 text-sm">
              <div><p className="font-medium">{a.full_name}</p><p className="text-xs text-slategray">{a.email}</p></div>
              <StatusBadge status={a.role} />
            </div>
          ))}
        </Card>
      )}
      {tab === "employees" && (
        <Card className="space-y-2">
          {data.employees.length === 0 ? <p className="text-sm text-slategray">No employees assigned to this branch.</p> : data.employees.map((e) => (
            <div key={e.id} className="flex items-center justify-between border-b border-navy/10 py-2 last:border-0 text-sm">
              <div><p className="font-medium">{e.full_name}</p><p className="text-xs text-slategray">{e.employee_code} · {e.designation}</p></div>
              <StatusBadge status={e.status} />
            </div>
          ))}
        </Card>
      )}
      {tab === "deployments" && (
        <Card className="space-y-2">
          {data.deployments.length === 0 ? <p className="text-sm text-slategray">No deployments recorded.</p> : data.deployments.map((d) => (
            <div key={d.id} className="flex items-center justify-between border-b border-navy/10 py-2 last:border-0 text-sm">
              <div><p className="font-medium">{d.site_name}</p><p className="text-xs text-slategray">{d.employee_name}</p></div>
              <StatusBadge status={d.status} />
            </div>
          ))}
        </Card>
      )}
      {tab === "activity" && (
        <Card className="space-y-2">
          {data.activity.length === 0 ? <p className="text-sm text-slategray">No activity recorded for this branch.</p> : data.activity.map((a) => (
            <div key={a.id} className="border-b border-navy/10 py-2 last:border-0 text-xs">
              <p className="font-medium">{a.action} · {a.entity_type}</p>
              <p className="text-slategray">{new Date(a.created_at).toLocaleString()}</p>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

type DeptRow = { id: string; code: string; name: string; branch_name: string | null; description: string | null; status: string };

export function DepartmentsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["departments"],
    queryFn: () => api<{ departments: DeptRow[] }>("/departments"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/departments", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Department created");
      setFormOpen(false);
      void qc.invalidateQueries({ queryKey: ["departments"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api(`/departments/${id}/archive`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Department archived");
      void qc.invalidateQueries({ queryKey: ["departments"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<DeptRow>[] = [
    { accessorKey: "code", header: "Code", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.code}</span> },
    { accessorKey: "name", header: "Department" },
    { accessorKey: "branch_name", header: "Branch", cell: ({ row }) => row.original.branch_name || "Organization-wide" },
    { accessorKey: "description", header: "Description", cell: ({ row }) => row.original.description || "—" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) =>
        can("organization", "archive") && row.original.status !== "archived" ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              const ok = await confirmAction({
                title: "Archive Department",
                description: `Archive department "${row.original.name}" (${row.original.code})?`,
                confirmText: "Archive Department",
                variant: "warning",
              });
              if (ok) archiveMutation.mutate(row.original.id);
            }}
          >
            Archive
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Departments"
        description="Manage organizational departments across branches."
        breadcrumbs={[{ label: "Organization", to: "/app/admin/organization" }, { label: "Departments" }]}
        actions={
          can("organization", "create") ? (
            <Button onClick={() => setFormOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Add Department
            </Button>
          ) : null
        }
      />

      {formOpen && (
        <Card>
          <CardTitle className="mb-3">New Department</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                code: fd.get("code"),
                name: fd.get("name"),
                description: fd.get("description") || null,
              });
            }}
          >
            <Input name="code" placeholder="Code (e.g. TRG) *" required />
            <Input name="name" placeholder="Department Name *" required />
            <Input name="description" placeholder="Description" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Create</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        data={data?.departments ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-departments.csv"
      />
    </div>
  );
}

type DesigRow = { id: string; code: string; name: string; department_name: string | null; grade: string | null; required_qualifications: string | null; status: string };

export function DesignationsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["designations"],
    queryFn: () => api<{ designations: DesigRow[] }>("/designations"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/designations", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Designation created");
      setFormOpen(false);
      void qc.invalidateQueries({ queryKey: ["designations"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api(`/designations/${id}/archive`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Designation archived");
      void qc.invalidateQueries({ queryKey: ["designations"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<DesigRow>[] = [
    { accessorKey: "code", header: "Code", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.code}</span> },
    { accessorKey: "name", header: "Designation" },
    { accessorKey: "department_name", header: "Department", cell: ({ row }) => row.original.department_name || "—" },
    { accessorKey: "grade", header: "Grade", cell: ({ row }) => row.original.grade || "—" },
    { accessorKey: "required_qualifications", header: "Qualifications", cell: ({ row }) => row.original.required_qualifications || "—" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) =>
        can("organization", "archive") && row.original.status !== "archived" ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              const ok = await confirmAction({
                title: "Archive Designation",
                description: `Archive designation "${row.original.name}" (${row.original.code})?`,
                confirmText: "Archive Designation",
                variant: "warning",
              });
              if (ok) archiveMutation.mutate(row.original.id);
            }}
          >
            Archive
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Designations"
        description="Define security & workforce roles, grades and qualification requirements."
        breadcrumbs={[{ label: "Organization", to: "/app/admin/organization" }, { label: "Designations" }]}
        actions={
          can("organization", "create") ? (
            <Button onClick={() => setFormOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Add Designation
            </Button>
          ) : null
        }
      />

      {formOpen && (
        <Card>
          <CardTitle className="mb-3">New Designation</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                code: fd.get("code"),
                name: fd.get("name"),
                grade: fd.get("grade") || null,
                required_qualifications: fd.get("required_qualifications") || null,
              });
            }}
          >
            <Input name="code" placeholder="Code (e.g. ASO) *" required />
            <Input name="name" placeholder="Designation Name *" required />
            <Input name="grade" placeholder="Grade (e.g. L2)" />
            <Input name="required_qualifications" placeholder="Required Qualifications" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Create</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        data={data?.designations ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-designations.csv"
      />
    </div>
  );
}
