import { ROLE_LABELS, ROLES, type Role } from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { KeyRound, Plus, ShieldAlert, UserCheck, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type UserRow = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: string;
  branch_id: string | null;
  branch_name: string | null;
  is_active: number;
  is_demo: number;
  created_at: string;
  last_login_at: string | null;
};

export function AdminUsersPage() {
  const { can, user: currentUser } = useAuth();
  const qc = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<UserRow | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-users", currentUser?.id],
    refetchOnMount: "always",
    refetchInterval: 60000,
    queryFn: () => api<{ users: UserRow[]; invitations: any[] }>("/admin/users"),
  });

  const { data: branchesData } = useQuery({
    queryKey: ["admin-branches-selector"],
    queryFn: () => api<{ branches: Array<{ id: string; name: string }> }>("/branches"),
  });

  const inviteMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{
        devInviteToken?: string;
        emailDelivery?: { ok: boolean; status: string; configured: boolean; message: string };
      }>("/admin/users/invite", { method: "POST", json: body }),
    onSuccess: (res) => {
      if (res.emailDelivery && !res.emailDelivery.configured) {
        toast.success("Invitation created (email not sent — Resend provider not configured)");
      } else if (res.emailDelivery && !res.emailDelivery.ok) {
        toast.error(`Invitation created, but email failed: ${res.emailDelivery.message}`);
      } else {
        toast.success("Invitation created and email queued");
      }
      setInviteOpen(false);
      if (res.devInviteToken) setDevToken(res.devInviteToken);
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const resendInviteMutation = useMutation({
    mutationFn: (invId: string) =>
      api<{
        devInviteToken?: string;
        emailDelivery?: { ok: boolean; status: string; configured: boolean; message: string };
      }>(`/admin/invitations/${invId}/resend`, { method: "POST" }),
    onSuccess: (res) => {
      if (res.emailDelivery && !res.emailDelivery.configured) {
        toast.success("Invitation refreshed (provider unconfigured)");
      } else {
        toast.success("Invitation resent");
      }
      if (res.devInviteToken) setDevToken(res.devInviteToken);
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (invId: string) => api(`/admin/invitations/${invId}/revoke`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Invitation revoked");
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const suspendMutation = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}/suspend`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Account deactivated and all sessions ended");
      setSuspendTarget(null);
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
      setSuspendTarget(null);
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}/reactivate`, { method: "POST" }),
    onSuccess: () => {
      toast.success("User reactivated");
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}/revoke-sessions`, { method: "POST" }),
    onSuccess: () => toast.success("Active sessions revoked"),
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<UserRow>[] = [
    {
      id: "user",
      accessorFn: (user) => [user.full_name, user.email, user.phone].filter(Boolean).join(" "),
      header: "User",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">
            {row.original.full_name}{" "}
            {row.original.is_demo === 1 && (
              <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                DEMO
              </span>
            )}
          </p>
          <p className="text-xs text-slategray">{row.original.email}</p>
          {row.original.phone && <p className="text-xs text-slategray">{row.original.phone}</p>}
        </div>
      ),
    },
    {
      id: "role",
      accessorFn: (user) => ROLE_LABELS[user.role as Role] || user.role,
      header: "Role",
    },
    {
      accessorKey: "branch_name",
      header: "Branch Scope",
      cell: ({ row }) => row.original.branch_name || "Organization-wide",
    },
    {
      id: "status",
      accessorFn: (user) => user.is_active === 1 ? "Active" : "Deactivated",
      header: "Status",
      cell: ({ row }) => <StatusBadge status={row.original.is_active === 1 ? "active" : "deactivated"} />,
    },
    {
      accessorKey: "created_at",
      header: "Registered",
      cell: ({ row }) => new Date(row.original.created_at).toLocaleDateString(),
    },
    {
      accessorKey: "last_login_at",
      header: "Last Login",
      cell: ({ row }) =>
        row.original.last_login_at ? new Date(row.original.last_login_at).toLocaleString() : "Never",
    },
    {
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          {can("administration", "edit") && row.original.id !== currentUser?.id && (
            row.original.is_active === 1 ? (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 text-rose-600"
                onClick={() => setSuspendTarget(row.original)}
              >
                <UserX className="h-3.5 w-3.5" /> Deactivate
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 text-emerald-600"
                disabled={reactivateMutation.isPending}
                onClick={() => reactivateMutation.mutate(row.original.id)}
              >
                <UserCheck className="h-3.5 w-3.5" /> Reactivate
              </Button>
            )
          )}
          {can("administration", "edit") && row.original.is_active === 1 && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Revoke Active Sessions",
                  description: `Sign out all active sessions for ${row.original.full_name || row.original.email}?`,
                  confirmText: "Revoke Sessions",
                  variant: "warning",
                });
                if (ok) revokeMutation.mutate(row.original.id);
              }}
            >
              <KeyRound className="h-3.5 w-3.5" /> Revoke Sessions
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="All Users"
        description="Find registered accounts across all roles, review last sign-ins and manage access."
        breadcrumbs={[{ label: "Administration", to: "/app/admin/settings" }, { label: "All Users" }]}
        actions={
          can("administration", "create") ? (
            <Button onClick={() => setInviteOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Invite User
            </Button>
          ) : null
        }
      />

      {devToken && (
        <Card className="border-amber-300 bg-amber-50 text-xs text-amber-900">
          <p className="font-semibold">Development Invitation Token Created</p>
          <p className="mt-1">
            Accept at <code>/accept-invitation?token={devToken}</code>
          </p>
        </Card>
      )}

      {inviteOpen && (
        <Card>
          <CardTitle className="mb-3">Invite User</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              inviteMutation.mutate({
                full_name: fd.get("full_name"),
                email: fd.get("email"),
                phone: fd.get("phone") || null,
                role: fd.get("role"),
                designation: fd.get("designation") || null,
                branch_id: fd.get("branch_id") || null,
              });
            }}
          >
            <Input name="full_name" placeholder="Full Name *" required />
            <Input name="email" type="email" placeholder="Email Address *" required />
            <Input name="phone" placeholder="Phone (+91...)" />
            <select name="role" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              {ROLES.filter((r) => r !== "job_applicant").map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <Input name="designation" placeholder="Designation (optional)" />
            <select name="branch_id" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="">Organization-wide / Default</option>
              {(branchesData?.branches ?? []).map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={inviteMutation.isPending}>Send Invitation</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        data={data?.users ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-users.csv"
        searchPlaceholder="Search name, email, mobile or role"
      />

      {(data?.invitations ?? []).length > 0 && (
        <Card>
          <CardTitle className="mb-3">Recent Invitations</CardTitle>
          <div className="space-y-2 text-sm">
            {data?.invitations.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-navy/10 py-2 last:border-0">
                <div>
                  <p className="font-medium">{inv.full_name} ({inv.email})</p>
                  <p className="text-xs text-slategray">{ROLE_LABELS[inv.role as Role] || inv.role} · Expires {new Date(inv.expires_at).toLocaleDateString()}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={inv.status} />
                  {inv.status === "pending" && can("administration", "edit") && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={resendInviteMutation.isPending}
                        onClick={() => resendInviteMutation.mutate(inv.id)}
                      >
                        Resend
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600"
                        disabled={revokeInviteMutation.isPending}
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: "Revoke Invitation?",
                            description: `Invalidate the invitation sent to ${inv.email}?`,
                            confirmText: "Revoke",
                            variant: "warning",
                          });
                          if (ok) revokeInviteMutation.mutate(inv.id);
                        }}
                      >
                        Revoke
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(suspendTarget)}
        title="Deactivate account?"
        description={`${suspendTarget?.full_name} (${suspendTarget?.email}) will be signed out on all devices and cannot sign in until you reactivate this account.`}
        confirmLabel="Deactivate"
        destructive
        loading={suspendMutation.isPending}
        onConfirm={() => suspendTarget && suspendMutation.mutate(suspendTarget.id)}
        onCancel={() => setSuspendTarget(null)}
      />
    </div>
  );
}

export function RolesPermissionsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [selectedCode, setSelectedCode] = useState<string>("branch_admin");

  const { data: permsMeta } = useQuery({
    queryKey: ["admin-permissions-meta"],
    queryFn: () =>
      api<{ modules: Array<{ code: string; label: string }>; actions: string[] }>("/admin/permissions"),
  });

  const { data: rolesData, isLoading } = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () =>
      api<{
        roles: Array<{
          id: string;
          code: string;
          name: string;
          description: string | null;
          scope: string;
          is_system: boolean;
          permissions: Record<string, string[]>;
        }>;
      }>("/admin/roles"),
  });

  const updatePermsMutation = useMutation({
    mutationFn: ({ code, permissions }: { code: string; permissions: Record<string, string[]> }) =>
      api(`/admin/roles/${code}/permissions`, { method: "PUT", json: { permissions } }),
    onSuccess: () => {
      toast.success("Role permissions updated");
      void qc.invalidateQueries({ queryKey: ["admin-roles"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const activeRole = rolesData?.roles.find((r) => r.code === selectedCode) ?? rolesData?.roles[0];
  const canEditPerms = can("administration", "manage_permissions") && activeRole?.code !== "super_admin";

  const toggleAction = (moduleCode: string, action: string) => {
    if (!activeRole || !canEditPerms) return;
    const current = activeRole.permissions[moduleCode] ?? [];
    const nextList = current.includes(action)
      ? current.filter((a) => a !== action)
      : [...current, action];
    updatePermsMutation.mutate({
      code: activeRole.code,
      permissions: { ...activeRole.permissions, [moduleCode]: nextList },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & Permissions"
        description="Configure granular module permissions and resource scopes."
        breadcrumbs={[{ label: "Administration", to: "/app/admin/settings" }, { label: "Roles & Permissions" }]}
      />

      {isLoading ? (
        <TableSkeleton rows={6} columns={5} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-4">
          <Card className="space-y-2 lg:col-span-1">
            <CardTitle className="mb-2">Roles</CardTitle>
            {(rolesData?.roles ?? []).map((r) => (
              <button
                key={r.code}
                type="button"
                onClick={() => setSelectedCode(r.code)}
                className={`w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                  activeRole?.code === r.code ? "border-royal bg-royal/10" : "border-navy/10 hover:bg-cloud"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{r.name}</span>
                  <StatusBadge status={r.scope} />
                </div>
                <p className="mt-1 text-slategray">{r.description}</p>
              </button>
            ))}
          </Card>

          <Card className="overflow-x-auto lg:col-span-3">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <CardTitle>{activeRole?.name} Permission Matrix</CardTitle>
                <p className="text-xs text-slategray">
                  Scope: {activeRole?.scope} {activeRole?.code === "super_admin" && "· Full access locked"}
                </p>
              </div>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-navy/10 bg-cloud">
                <tr>
                  <th className="px-3 py-2 font-semibold">Module</th>
                  {(permsMeta?.actions ?? []).map((a) => (
                    <th key={a} className="px-2 py-2 text-center font-semibold capitalize">
                      {a.replace("_", " ")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {(permsMeta?.modules ?? []).map((m) => {
                  const granted = activeRole?.permissions[m.code] ?? [];
                  return (
                    <tr key={m.code} className="hover:bg-cloud/50">
                      <td className="px-3 py-2 font-medium">{m.label}</td>
                      {(permsMeta?.actions ?? []).map((a) => (
                        <td key={a} className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${m.label} ${a}`}
                            checked={granted.includes(a)}
                            disabled={!canEditPerms || updatePermsMutation.isPending}
                            onChange={() => toggleAction(m.code, a)}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function MaintenanceSettingsCard() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-maintenance"],
    queryFn: () => api<{ maintenance: any; envForced: boolean }>("/admin/maintenance"),
  });
  const [form, setForm] = useState({ enabled: false, title: "", message: "", restoreAtLocal: "" });

  useEffect(() => {
    const m = data?.maintenance;
    if (!m) return;
    setForm({
      enabled: Boolean(m.enabled),
      title: m.title || "",
      message: m.message || "",
      restoreAtLocal: m.restoreAt ? toLocalDateTimeInput(m.restoreAt) : "",
    });
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/admin/maintenance", { method: "PUT", json: body }),
    onSuccess: (_res, vars) => {
      toast.success(vars.enabled ? "Maintenance mode enabled" : "Maintenance mode disabled");
      void qc.invalidateQueries({ queryKey: ["admin-maintenance"] });
      void qc.invalidateQueries({ queryKey: ["public-maintenance"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Maintenance Mode</CardTitle>
          <p className="mt-1 text-sm text-slategray">
            When enabled, visitors and portal users see a maintenance page and all non-admin APIs return HTTP 503.
            Super Admins keep full access here, so you can never lock yourself out.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            form.enabled ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${form.enabled ? "bg-amber-500" : "bg-emerald-500"}`} />
          {isLoading ? "Checking…" : form.enabled ? "Maintenance ON" : "Maintenance OFF"}
        </span>
      </div>

      {data?.envForced && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Server env override <strong>SENTRICORE_MAINTENANCE_MODE</strong> is set — it takes precedence over this
          setting until the environment variable is removed.
        </p>
      )}

      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate({
            enabled: form.enabled,
            title: form.title,
            message: form.message,
            restoreAt: form.restoreAtLocal ? new Date(form.restoreAtLocal).toISOString() : null,
          });
        }}
      >
        <label className="flex items-center gap-3 text-sm font-medium md:col-span-2">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[#86242A]"
            checked={form.enabled}
            onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
          />
          Enable Maintenance Mode
        </label>
        <div>
          <label className="mb-1 block text-xs font-medium">Maintenance Page Title</label>
          <Input
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            maxLength={120}
            placeholder="We'll be right back"
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Estimated Restoration (optional)</label>
          <Input
            type="datetime-local"
            value={form.restoreAtLocal}
            onChange={(e) => setForm((f) => ({ ...f, restoreAtLocal: e.target.value }))}
          />
        </div>
        <div className="md:col-span-2">
          <label className="mb-1 block text-xs font-medium">Maintenance Message</label>
          <textarea
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            maxLength={1000}
            rows={4}
            required
            className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex justify-end gap-2 md:col-span-2">
          <Button type="submit" disabled={saveMutation.isPending || isLoading}>
            {saveMutation.isPending ? "Saving..." : "Save Maintenance Settings"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function SystemSettingsPage() {
  const { can, user } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["system-settings"],
    queryFn: () => api<{ settings: any; updatedAt: string | null }>("/admin/settings"),
  });

  const saveMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/admin/settings", { method: "PUT", json: body }),
    onSuccess: () => {
      toast.success("System settings saved");
      void qc.invalidateQueries({ queryKey: ["system-settings"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const s = data?.settings ?? {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Typed operational configuration, numbering formats, attendance rules and approval policies."
        breadcrumbs={[{ label: "Administration" }, { label: "System Settings" }]}
      />
      {isLoading ? (
        <FormSkeleton fields={6} columns={2} withSubmit={false} />
      ) : (
        <Card>
          <form
            className="grid gap-4 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              saveMutation.mutate({
                company_timezone: fd.get("company_timezone"),
                currency: fd.get("currency"),
                default_language: fd.get("default_language"),
                date_format: fd.get("date_format"),
                financial_year_start_month: Number(fd.get("financial_year_start_month")),
                invoice_prefix: fd.get("invoice_prefix"),
                quotation_prefix: fd.get("quotation_prefix"),
                employee_prefix: fd.get("employee_prefix"),
                max_upload_mb: Number(fd.get("max_upload_mb")),
                attendance_geofence_default_m: Number(fd.get("attendance_geofence_default_m")),
                attendance_grace_minutes: Number(fd.get("attendance_grace_minutes")),
                require_maker_checker_payroll: fd.get("require_maker_checker_payroll") === "on",
                require_maker_checker_finance: fd.get("require_maker_checker_finance") === "on",
              });
            }}
          >
            <div><label className="mb-1 block text-xs font-medium">Business Timezone</label><Input name="company_timezone" defaultValue={s.company_timezone || "Asia/Kolkata"} required /></div>
            <div><label className="mb-1 block text-xs font-medium">Currency</label><Input name="currency" defaultValue={s.currency || "INR"} required /></div>
            <div>
              <label className="mb-1 block text-xs font-medium">Default Language</label>
              <select name="default_language" defaultValue={s.default_language || "en"} className="h-10 w-full rounded-lg border border-navy/15 px-3 text-sm">
                <option value="en">English</option>
                <option value="hi">Hindi</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Date Format</label>
              <select name="date_format" defaultValue={s.date_format || "DD/MM/YYYY"} className="h-10 w-full rounded-lg border border-navy/15 px-3 text-sm">
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              </select>
            </div>
            <div><label className="mb-1 block text-xs font-medium">FY Start Month (1-12)</label><Input name="financial_year_start_month" type="number" min={1} max={12} defaultValue={s.financial_year_start_month || 4} required /></div>
            <div><label className="mb-1 block text-xs font-medium">Max Upload Size (MB)</label><Input name="max_upload_mb" type="number" min={1} max={50} defaultValue={s.max_upload_mb || 10} required /></div>
            <div><label className="mb-1 block text-xs font-medium">Invoice Prefix</label><Input name="invoice_prefix" defaultValue={s.invoice_prefix || "SC-INV-"} required /></div>
            <div><label className="mb-1 block text-xs font-medium">Quotation Prefix</label><Input name="quotation_prefix" defaultValue={s.quotation_prefix || "SC-QT-"} required /></div>
            <div><label className="mb-1 block text-xs font-medium">Employee ID Prefix</label><Input name="employee_prefix" defaultValue={s.employee_prefix || "SC-EMP-"} required /></div>
            <div><label className="mb-1 block text-xs font-medium">Default Geofence (meters)</label><Input name="attendance_geofence_default_m" type="number" min={20} max={5000} defaultValue={s.attendance_geofence_default_m || 150} required /></div>
            <div><label className="mb-1 block text-xs font-medium">Attendance Grace (minutes)</label><Input name="attendance_grace_minutes" type="number" min={0} max={120} defaultValue={s.attendance_grace_minutes || 15} required /></div>
            <div className="col-span-full flex flex-wrap gap-6 pt-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="require_maker_checker_payroll" defaultChecked={s.require_maker_checker_payroll !== false} />
                Require Maker-Checker Approval for Payroll
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="require_maker_checker_finance" defaultChecked={s.require_maker_checker_finance !== false} />
                Require Maker-Checker Approval for Finance Invoices
              </label>
            </div>
            {can("administration", "edit") && (
              <div className="col-span-full flex justify-end">
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? "Saving..." : "Save Configuration"}
                </Button>
              </div>
            )}
          </form>
        </Card>
      )}
      {user?.role === "super_admin" && <MaintenanceSettingsCard />}
    </div>
  );
}

export function IntegrationsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["admin-integrations"],
    queryFn: () =>
      api<{
        integrations: Array<{
          key: string;
          name: string;
          configured: boolean;
          mode: string;
          secretConfigured: boolean;
        }>;
      }>("/admin/integrations"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations"
        description="External service adapters and credential status. Secrets are stored exclusively on the backend."
        breadcrumbs={[{ label: "Administration", to: "/app/admin/settings" }, { label: "Integrations" }]}
      />
      {isLoading ? (
        <TableSkeleton rows={4} columns={4} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(data?.integrations ?? []).map((item) => (
            <Card key={item.key} className="flex items-center justify-between">
              <div>
                <p className="font-semibold">{item.name}</p>
                <p className="text-xs text-slategray">Mode: {item.mode}</p>
              </div>
              <StatusBadge status={item.configured ? "active" : "warning"} label={item.configured ? "Configured" : "Dev Adapter"} />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function AuditLogsPage() {
  const [entityType, setEntityType] = useState("all");
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-audit-logs", entityType],
    queryFn: () => api<{ logs: any[] }>(`/admin/audit-logs?entityType=${entityType}&limit=200`),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "created_at", header: "Timestamp", cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
    { accessorKey: "actor_name", header: "Actor", cell: ({ row }) => row.original.actor_name || row.original.actor_email || "System" },
    { accessorKey: "action", header: "Action", cell: ({ row }) => <span className="font-mono text-xs">{row.original.action}</span> },
    { accessorKey: "entity_type", header: "Module / Entity" },
    { accessorKey: "entity_id", header: "Record ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.entity_id || "—"}</span> },
    { accessorKey: "meta", header: "Details (Redacted)", cell: ({ row }) => <span className="block max-w-xs truncate font-mono text-xs text-slategray">{row.original.meta}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Immutable, sensitive-field-redacted administrative audit trail."
        breadcrumbs={[{ label: "Administration", to: "/app/admin/settings" }, { label: "Audit Logs" }]}
      />
      <DataTable
        data={data?.logs ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-audit-logs.csv"
        toolbarExtra={
          <select
            aria-label="Filter by entity type"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-xs"
          >
            <option value="all">All Entities</option>
            <option value="session">Session</option>
            <option value="organization">Organization</option>
            <option value="branch">Branch</option>
            <option value="user">User</option>
            <option value="role">Role</option>
            <option value="system_settings">System Settings</option>
          </select>
        }
      />
    </div>
  );
}

export function SecurityPage() {
  const { can } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin-security"],
    queryFn: () => api<{ policy: any; events: any[]; activeSessions: number }>("/admin/security"),
  });

  const savePolicy = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/admin/security/policy", { method: "PUT", json: body }),
    onSuccess: () => {
      toast.success("Security policy updated");
      void qc.invalidateQueries({ queryKey: ["admin-security"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const p = data?.policy ?? {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security & Sessions"
        description="Authentication policies, MFA enforcement, account lockout rules and security events."
        breadcrumbs={[{ label: "Administration", to: "/app/admin/settings" }, { label: "Security" }]}
      />

      {isLoading ? (
        <TableSkeleton rows={4} columns={4} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card><p className="text-xs text-slategray">Active Sessions</p><p className="mt-1 text-2xl font-bold">{data?.activeSessions ?? 0}</p></Card>
            <Card><p className="text-xs text-slategray">Lockout Threshold</p><p className="mt-1 text-2xl font-bold">{p.max_failed_logins || 5} attempts</p></Card>
            <Card><p className="text-xs text-slategray">MFA Policy (Admins)</p><p className="mt-1 text-2xl font-bold">{p.enforce_mfa_admins ? "Required" : "Optional"}</p></Card>
          </div>

          <Card>
            <CardTitle className="mb-3 flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-royal" /> Authentication Policy</CardTitle>
            <form
              className="grid gap-4 md:grid-cols-4"
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                savePolicy.mutate({
                  enforce_mfa_admins: fd.get("enforce_mfa_admins") === "on",
                  session_timeout_minutes: Number(fd.get("session_timeout_minutes")),
                  password_min_length: Number(fd.get("password_min_length")),
                  max_failed_logins: Number(fd.get("max_failed_logins")),
                  lockout_minutes: Number(fd.get("lockout_minutes")),
                });
              }}
            >
              <div><label className="mb-1 block text-xs font-medium">Session Timeout (min)</label><Input name="session_timeout_minutes" type="number" min={15} max={1440} defaultValue={p.session_timeout_minutes || 720} required /></div>
              <div><label className="mb-1 block text-xs font-medium">Min Password Length</label><Input name="password_min_length" type="number" min={8} max={64} defaultValue={p.password_min_length || 8} required /></div>
              <div><label className="mb-1 block text-xs font-medium">Max Failed Logins</label><Input name="max_failed_logins" type="number" min={3} max={20} defaultValue={p.max_failed_logins || 5} required /></div>
              <div><label className="mb-1 block text-xs font-medium">Lockout Duration (min)</label><Input name="lockout_minutes" type="number" min={5} max={1440} defaultValue={p.lockout_minutes || 30} required /></div>
              <label className="col-span-full flex items-center gap-2 text-sm">
                <input type="checkbox" name="enforce_mfa_admins" defaultChecked={Boolean(p.enforce_mfa_admins)} />
                Enforce MFA for Administrative Roles
              </label>
              {can("administration", "manage_permissions") && (
                <div className="col-span-full flex justify-end">
                  <Button type="submit" disabled={savePolicy.isPending}>Update Policy</Button>
                </div>
              )}
            </form>
          </Card>

          <Card>
            <CardTitle className="mb-3">Recent Security Events</CardTitle>
            <div className="space-y-2 text-xs">
              {(data?.events ?? []).length === 0 ? (
                <p className="text-slategray">No security events recorded.</p>
              ) : (
                data?.events.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between border-b border-navy/10 py-2 last:border-0">
                    <div>
                      <p className="font-semibold">{ev.event_type}</p>
                      <p className="text-slategray">{ev.user_name || ev.user_email || "Anonymous"} · {ev.details_json}</p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={ev.severity} />
                      <p className="mt-1 text-slategray">{new Date(ev.created_at).toLocaleString()}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

export function BackupRecoveryPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["admin-backups"],
    queryFn: () => api<{ history: any[]; infrastructureMode: string; notice: string }>("/admin/backups"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backup & Recovery"
        description="Verified backup status, recovery procedures and restore verification logs."
        breadcrumbs={[{ label: "Administration", to: "/app/admin/settings" }, { label: "Backup & Recovery" }]}
      />
      {isLoading ? (
        <TableSkeleton rows={4} columns={4} />
      ) : (
        <>
          <Card className="border-royal/20 bg-royal/5">
            <p className="text-sm font-semibold text-navy">Infrastructure Mode: {data?.infrastructureMode}</p>
            <p className="mt-1 text-xs text-slategray">{data?.notice}</p>
          </Card>
          <Card>
            <CardTitle className="mb-3">Backup Verification History</CardTitle>
            <div className="space-y-2 text-sm">
              {(data?.history ?? []).map((b) => (
                <div key={b.id} className="flex items-center justify-between border-b border-navy/10 py-2 last:border-0">
                  <div>
                    <p className="font-medium">{b.backup_type}</p>
                    <p className="text-xs text-slategray">{b.notes}</p>
                  </div>
                  <div className="text-right">
                    <StatusBadge status={b.status} />
                    <p className="mt-1 text-xs text-slategray">{new Date(b.created_at).toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
