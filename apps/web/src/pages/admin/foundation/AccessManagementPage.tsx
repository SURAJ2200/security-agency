import {
  ADMIN_MODULES,
  ADMIN_MODULE_LABELS,
  ADMIN_MODULE_PARENTS,
  ADMIN_NAV_GROUPS,
  DEFAULT_ROLE_PERMISSIONS,
  hasModulePermission,
  type AdminModule,
  type DataAccessScope,
  type ModulePermissionMap,
  type PermissionAction,
  type RbacAction,
  type Role,
} from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, LayoutDashboard, Plus, Shield, UserCheck, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function AccessManagementPage() {
  const qc = useQueryClient();
  const { refresh } = useAuth();
  const [tab, setTab] = useState<"roles" | "dashboards" | "users">("roles");
  const [selectedRoleCode, setSelectedRoleCode] = useState("hr_manager");
  const [showNewRole, setShowNewRole] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({
    code: "",
    name: "",
    description: "",
    portalAccess: "employee",
    dataScope: "assigned",
  });

  const [roleDraft, setRoleDraft] = useState<{
    name: string;
    portalAccess: string;
    dataScope: DataAccessScope;
    isActive: boolean;
    adminPermissions: ModulePermissionMap;
    employeeModules: Record<string, { enabled: boolean; actions: RbacAction[]; scope: DataAccessScope }>;
    dashboardWidgets: string[];
  } | null>(null);

  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [creatingUser, setCreatingUser] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    email: "",
    fullName: "",
    phone: "",
    password: "",
    employeeId: "",
    clientId: "",
    departmentId: "",
    designationId: "",
    branchId: "",
    reportingManagerId: "",
    roles: ["workforce_employee"] as string[],
    portalAccess: "employee",
  });

  const { data: meta, isLoading: metaLoading } = useQuery({
    queryKey: ["admin", "rbac", "metadata"],
    queryFn: () => api<any>("/admin/rbac/metadata"),
  });

  const { data: rolesData, isLoading: rolesLoading } = useQuery({
    queryKey: ["admin", "rbac", "roles"],
    queryFn: () => api<{ roles: any[] }>("/admin/rbac/roles"),
  });

  const { data: usersData } = useQuery({
    queryKey: ["admin", "rbac", "users"],
    queryFn: () => api<{ users: any[] }>("/admin/rbac/users"),
  });

  const roles = rolesData?.roles || [];
  const activeRole = roles.find((r) => r.code === selectedRoleCode) || roles[0];

  useEffect(() => {
    if (activeRole) {
      const rawPerms =
        activeRole.permissions && Object.keys(activeRole.permissions).length > 0
          ? activeRole.permissions
          : (DEFAULT_ROLE_PERMISSIONS[activeRole.code as Role] ?? {});
      setRoleDraft({
        name: activeRole.name,
        portalAccess: activeRole.portal_access || "employee",
        dataScope: (activeRole.data_scope || "own") as DataAccessScope,
        isActive: activeRole.is_active === 1,
        adminPermissions: JSON.parse(JSON.stringify(rawPerms)) as ModulePermissionMap,
        employeeModules: activeRole.employeeModules || {},
        dashboardWidgets: activeRole.dashboardWidgets || [],
      });
    }
  }, [activeRole?.code, rolesData]);

  const saveRoleMut = useMutation({
    mutationFn: () =>
      api(`/admin/rbac/roles/${activeRole.code}`, {
        method: "PATCH",
        json: roleDraft,
      }),
    onSuccess: async () => {
      toast.success("Role permissions updated successfully.");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "rbac", "roles"] }),
        qc.invalidateQueries({ queryKey: ["roles"] }),
        refresh(),
      ]);
    },
    onError: (e: Error) => toast.error(e.message || "Failed to update role permissions."),
  });

  const createRoleMut = useMutation({
    mutationFn: () =>
      api("/admin/rbac/roles", {
        method: "POST",
        body: JSON.stringify({
          ...newRoleForm,
          employeeModules: { dashboard: { enabled: true, actions: ["view"], scope: newRoleForm.dataScope } },
          dashboardWidgets: ["notif_tasks"],
        }),
      }),
    onSuccess: (res: any) => {
      toast.success("Custom role created");
      setShowNewRole(false);
      setSelectedRoleCode(res.code);
      setNewRoleForm({ code: "", name: "", description: "", portalAccess: "employee", dataScope: "assigned" });
      qc.invalidateQueries({ queryKey: ["admin", "rbac", "roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createUserMut = useMutation({
    mutationFn: () =>
      api("/admin/rbac/users", {
        method: "POST",
        body: JSON.stringify({
          ...newUserForm,
          employeeId: newUserForm.employeeId || null,
          clientId: newUserForm.clientId || null,
          departmentId: newUserForm.departmentId || null,
          designationId: newUserForm.designationId || null,
          branchId: newUserForm.branchId || null,
          reportingManagerId: newUserForm.reportingManagerId || null,
        }),
      }),
    onSuccess: () => {
      toast.success("User account created");
      setCreatingUser(false);
      setNewUserForm((prev) => ({ ...prev, email: "", fullName: "", phone: "", password: "" }));
      qc.invalidateQueries({ queryKey: ["admin", "rbac", "users"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateUserMut = useMutation({
    mutationFn: () =>
      api(`/admin/rbac/users/${editingUser.id}/access`, {
        method: "PATCH",
        body: JSON.stringify({
          employeeId: editingUser.employee_id || null,
          clientId: editingUser.client_id || null,
          departmentId: editingUser.department_id || null,
          designationId: editingUser.designation_id || null,
          branchId: editingUser.branch_id || null,
          reportingManagerId: editingUser.reporting_manager_id || null,
          roles: editingUser.roles,
          portalAccess: editingUser.portal_access || "employee",
          isActive: Boolean(editingUser.is_active),
          overrides: editingUser.overrides || [],
        }),
      }),
    onSuccess: () => {
      toast.success("User access, roles & overrides updated");
      setEditingUser(null);
      qc.invalidateQueries({ queryKey: ["admin", "rbac", "users"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (metaLoading || rolesLoading) return <Skeleton className="h-72 w-full" />;
  const modules: any[] = meta?.modules || [];
  const actions: RbacAction[] = meta?.actions || [];
  const scopes: DataAccessScope[] = meta?.scopes || [];
  const widgets: any[] = meta?.widgets || [];

  const enabledSidebarPreview = modules.filter((m) => roleDraft?.employeeModules?.[m.key]?.enabled);
  const adminNavPreview = ADMIN_NAV_GROUPS.filter((g) =>
    g.pages.some((p) => hasModulePermission(roleDraft?.adminPermissions, p.module, p.action || "view")),
  );
  const adminDashboardEnabled = hasModulePermission(roleDraft?.adminPermissions, "command_center", "view");

  function toggleAdminModule(mod: AdminModule) {
    if (!roleDraft) return;
    const cur = roleDraft.adminPermissions[mod] ?? [];
    const enabled = cur.includes("view");
    const nextAdmin = { ...roleDraft.adminPermissions };
    const nextEmp = { ...roleDraft.employeeModules };

    if (enabled) {
      nextAdmin[mod] = cur.filter((a) => a !== "view");
      if (mod === "command_center") {
        // Keep organization child permissions intact in draft so re-enabling Dashboard restores them
        const prevDash = nextEmp.dashboard;
        nextEmp.dashboard = {
          enabled: false,
          actions: prevDash?.actions ?? ["view"],
          scope: prevDash?.scope ?? roleDraft.dataScope,
        };
      }
    } else {
      nextAdmin[mod] = Array.from(new Set<PermissionAction>(["view", ...cur]));
      if (mod === "command_center") {
        const prevDash = nextEmp.dashboard;
        nextEmp.dashboard = {
          enabled: true,
          actions: prevDash?.actions?.length ? prevDash.actions : ["view"],
          scope: prevDash?.scope ?? roleDraft.dataScope,
        };
      }
    }
    setRoleDraft({ ...roleDraft, adminPermissions: nextAdmin, employeeModules: nextEmp });
  }

  function toggleAdminAction(mod: AdminModule, action: PermissionAction) {
    if (!roleDraft) return;
    if (action === "view") {
      toggleAdminModule(mod);
      return;
    }
    const cur = roleDraft.adminPermissions[mod] ?? [];
    const has = cur.includes(action);
    const nextActs = has ? cur.filter((a) => a !== action) : Array.from(new Set<PermissionAction>([...cur, action]));
    setRoleDraft({
      ...roleDraft,
      adminPermissions: {
        ...roleDraft.adminPermissions,
        [mod]: nextActs,
      },
    });
  }

  function toggleModule(modKey: string) {
    if (!roleDraft) return;
    const prev = roleDraft.employeeModules[modKey];
    const next = { ...roleDraft.employeeModules };
    const nextAdmin = { ...roleDraft.adminPermissions };
    const turningOff = Boolean(prev?.enabled);

    if (turningOff) {
      next[modKey] = {
        enabled: false,
        actions: prev?.actions ?? ["view"],
        scope: prev?.scope ?? roleDraft.dataScope,
      };
      if (modKey === "dashboard" && nextAdmin.command_center) {
        nextAdmin.command_center = nextAdmin.command_center.filter((a) => a !== "view");
      }
    } else {
      next[modKey] = {
        enabled: true,
        actions: prev?.actions?.length ? prev.actions : ["view"],
        scope: prev?.scope ?? roleDraft.dataScope,
      };
      if (modKey === "dashboard") {
        nextAdmin.command_center = Array.from(new Set<PermissionAction>(["view", ...(nextAdmin.command_center ?? [])]));
      }
    }
    setRoleDraft({ ...roleDraft, employeeModules: next, adminPermissions: nextAdmin });
  }

  function toggleModuleAction(modKey: string, action: RbacAction) {
    if (!roleDraft) return;
    const prev = roleDraft.employeeModules[modKey] || { enabled: true, actions: ["view"], scope: roleDraft.dataScope };
    const has = prev.actions.includes(action);
    const nextActs = has ? prev.actions.filter((a) => a !== action) : [...prev.actions, action];
    setRoleDraft({
      ...roleDraft,
      employeeModules: {
        ...roleDraft.employeeModules,
        [modKey]: { ...prev, enabled: nextActs.length > 0, actions: nextActs },
      },
    });
  }

  function setModuleScope(modKey: string, scope: DataAccessScope) {
    if (!roleDraft) return;
    const prev = roleDraft.employeeModules[modKey] || { enabled: true, actions: ["view"], scope };
    setRoleDraft({
      ...roleDraft,
      employeeModules: {
        ...roleDraft.employeeModules,
        [modKey]: { ...prev, scope },
      },
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dynamic RBAC & Dashboard Management"
        description="Centralized Super Admin control for custom roles, granular module/action permissions, data scopes, dashboard widgets, and employee user assignments."
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setCreatingUser((v) => !v)}>
              <Plus className="h-4 w-4" />
              Assign Employee User
            </Button>
            <Button size="sm" onClick={() => setShowNewRole((v) => !v)}>
              <Plus className="h-4 w-4" />
              Create Custom Role
            </Button>
          </div>
        }
      />

      {showNewRole && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Create Custom Role</CardTitle>
          <div className="grid gap-3 md:grid-cols-4">
            <Input
              placeholder="Role Code (e.g. regional_auditor)"
              value={newRoleForm.code}
              onChange={(e) => setNewRoleForm({ ...newRoleForm, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })}
            />
            <Input
              placeholder="Display Name"
              value={newRoleForm.name}
              onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })}
            />
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={newRoleForm.portalAccess}
              onChange={(e) => setNewRoleForm({ ...newRoleForm, portalAccess: e.target.value })}
            >
              <option value="employee">Employee Portal</option>
              <option value="admin">Admin Center</option>
              <option value="supervisor">Supervisor Portal</option>
              <option value="client">Client Portal</option>
            </select>
            <select
              className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
              value={newRoleForm.dataScope}
              onChange={(e) => setNewRoleForm({ ...newRoleForm, dataScope: e.target.value })}
            >
              {scopes.map((s) => (
                <option key={s} value={s}>
                  Scope: {s}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowNewRole(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={!newRoleForm.code || !newRoleForm.name || createRoleMut.isPending} onClick={() => createRoleMut.mutate()}>
              Create Role
            </Button>
          </div>
        </Card>
      )}

      {creatingUser && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>Create & Assign Portal User</CardTitle>
          <div className="grid gap-3 md:grid-cols-3">
            <Input placeholder="Full Name *" value={newUserForm.fullName} onChange={(e) => setNewUserForm({ ...newUserForm, fullName: e.target.value })} />
            <Input placeholder="Email *" value={newUserForm.email} onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })} />
            <Input placeholder="Phone" value={newUserForm.phone} onChange={(e) => setNewUserForm({ ...newUserForm, phone: e.target.value })} />
            <Input type="password" placeholder="Initial Password (min 8 chars) *" value={newUserForm.password} onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })} />
            <select className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm" value={newUserForm.employeeId} onChange={(e) => setNewUserForm({ ...newUserForm, employeeId: e.target.value })}>
              <option value="">Link Employee Record (Optional)</option>
              {(meta?.employees || []).map((emp: any) => (
                <option key={emp.id} value={emp.id}>{emp.full_name} ({emp.employee_code})</option>
              ))}
            </select>
            <select className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm" value={newUserForm.clientId} onChange={(e) => setNewUserForm({ ...newUserForm, clientId: e.target.value })}>
              <option value="">Link Client Org (Optional)</option>
              {(meta?.clients || []).map((cli: any) => (
                <option key={cli.id} value={cli.id}>{cli.name}</option>
              ))}
            </select>
            <select className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm" value={newUserForm.branchId} onChange={(e) => setNewUserForm({ ...newUserForm, branchId: e.target.value })}>
              <option value="">Assign Branch</option>
              {(meta?.branches || []).map((b: any) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <select className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm" value={newUserForm.departmentId} onChange={(e) => setNewUserForm({ ...newUserForm, departmentId: e.target.value })}>
              <option value="">Assign Department</option>
              {(meta?.departments || []).map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm" value={newUserForm.designationId} onChange={(e) => setNewUserForm({ ...newUserForm, designationId: e.target.value })}>
              <option value="">Assign Designation</option>
              {(meta?.designations || []).map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm" value={newUserForm.reportingManagerId} onChange={(e) => setNewUserForm({ ...newUserForm, reportingManagerId: e.target.value })}>
              <option value="">Reporting Manager</option>
              {(meta?.managers || []).map((m: any) => (
                <option key={m.id} value={m.id}>{m.full_name}</option>
              ))}
            </select>
            <select className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm" value={newUserForm.portalAccess} onChange={(e) => setNewUserForm({ ...newUserForm, portalAccess: e.target.value })}>
              <option value="employee">Employee Portal</option>
              <option value="admin">Admin Center</option>
              <option value="supervisor">Supervisor Portal</option>
              <option value="client">Client Portal</option>
            </select>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold text-navy">Assign Role(s):</p>
            <div className="flex flex-wrap gap-2">
              {roles.map((r) => {
                const selected = newUserForm.roles.includes(r.code);
                return (
                  <button
                    key={r.code}
                    type="button"
                    onClick={() =>
                      setNewUserForm({
                        ...newUserForm,
                        roles: selected ? newUserForm.roles.filter((c) => c !== r.code) : [...newUserForm.roles, r.code],
                      })
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${selected ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"}`}
                  >
                    {r.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setCreatingUser(false)}>Cancel</Button>
            <Button size="sm" disabled={!newUserForm.email || !newUserForm.fullName || newUserForm.password.length < 8 || newUserForm.roles.length === 0 || createUserMut.isPending} onClick={() => createUserMut.mutate()}>
              Create User Account
            </Button>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={tab === "roles" ? "default" : "outline"} onClick={() => setTab("roles")}>
          <Shield className="h-4 w-4" />
          Role & Module Permissions
        </Button>
        <Button size="sm" variant={tab === "dashboards" ? "default" : "outline"} onClick={() => setTab("dashboards")}>
          <LayoutDashboard className="h-4 w-4" />
          Dashboard Configuration
        </Button>
        <Button size="sm" variant={tab === "users" ? "default" : "outline"} onClick={() => setTab("users")}>
          <Users className="h-4 w-4" />
          User Assignment & Overrides
        </Button>
      </div>

      {(tab === "roles" || tab === "dashboards") && roleDraft && activeRole && (
        <div className="grid min-w-0 gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            <Card className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    className="h-10 max-w-full rounded-md border border-navy/15 bg-white px-3 text-sm font-semibold text-navy"
                    value={activeRole.code}
                    onChange={(e) => setSelectedRoleCode(e.target.value)}
                  >
                    {roles.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.name} ({r.code}) {r.is_active === 1 ? "" : "[INACTIVE]"}
                      </option>
                    ))}
                  </select>
                  <select
                    className="h-10 rounded-md border border-navy/15 bg-white px-3 text-xs"
                    value={roleDraft.portalAccess}
                    onChange={(e) => setRoleDraft({ ...roleDraft, portalAccess: e.target.value })}
                  >
                    <option value="employee">Portal: Employee</option>
                    <option value="admin">Portal: Admin</option>
                    <option value="supervisor">Portal: Supervisor</option>
                    <option value="client">Portal: Client</option>
                  </select>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-navy">
                    <input
                      type="checkbox"
                      checked={roleDraft.isActive}
                      onChange={(e) => setRoleDraft({ ...roleDraft, isActive: e.target.checked })}
                    />
                    Active Role
                  </label>
                </div>
                <Button
                  size="sm"
                  isLoading={saveRoleMut.isPending}
                  loadingText="Saving..."
                  onClick={() => saveRoleMut.mutate()}
                >
                  <Check className="h-4 w-4" />
                  Save Changes
                </Button>
              </div>

              {tab === "roles" && (
                <div className="space-y-6">
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-navy">Admin Portal &amp; Command Permissions</h3>
                        <p className="text-xs text-slate">
                          Disabling <strong>Dashboard &amp; Command Center</strong> automatically hides and blocks child <strong>Organization</strong> routes while preserving saved child permissions until re-enabled.
                        </p>
                      </div>
                    </div>
                    <div className="premium-scroll-x overflow-x-auto rounded-lg border border-navy/10">
                      <table className="w-full min-w-[680px] text-left text-xs">
                        <thead className="border-b border-navy/10 bg-cloud uppercase text-slate">
                          <tr>
                            <th className="px-3 py-2">Admin Module</th>
                            {(["view", "create", "edit", "approve", "export"] as PermissionAction[]).map((a) => (
                              <th key={a} className="px-2 py-2 text-center">
                                {a}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy/10">
                          {ADMIN_MODULES.map((mod) => {
                            const parentMod = ADMIN_MODULE_PARENTS[mod];
                            const parentBlocked = parentMod
                              ? !hasModulePermission(roleDraft.adminPermissions, parentMod, "view")
                              : false;
                            const rawList = roleDraft.adminPermissions[mod] ?? [];
                            const viewChecked = !parentBlocked && rawList.includes("view");
                            const isSuperLocked = activeRole.code === "super_admin";
                            return (
                              <tr key={mod} className={viewChecked ? "bg-royal/5" : parentBlocked ? "bg-slate-50/70 opacity-70" : ""}>
                                <td className="px-3 py-2 font-medium text-navy">
                                  <div className={parentMod ? "pl-5" : ""}>
                                    <label className="flex cursor-pointer items-center gap-2">
                                      <input
                                        type="checkbox"
                                        disabled={isSuperLocked || parentBlocked}
                                        checked={viewChecked}
                                        onChange={() => toggleAdminModule(mod)}
                                      />
                                      <span>
                                        {parentMod ? `↳ ${ADMIN_MODULE_LABELS[mod]}` : mod === "command_center" ? "Dashboard & Command Center" : ADMIN_MODULE_LABELS[mod]}
                                      </span>
                                    </label>
                                    {mod === "command_center" && (
                                      <p className="mt-0.5 pl-6 text-[11px] font-normal text-slate">
                                        Parent module for Command Center, Organization &amp; Dashboard widgets
                                      </p>
                                    )}
                                    {parentBlocked && (
                                      <p className="mt-0.5 pl-6 text-[11px] font-normal text-amber-700">
                                        Disabled because Dashboard is off (saved configuration preserved)
                                      </p>
                                    )}
                                  </div>
                                </td>
                                {(["view", "create", "edit", "approve", "export"] as PermissionAction[]).map((act) => (
                                  <td key={act} className="px-2 py-2 text-center">
                                    <input
                                      type="checkbox"
                                      aria-label={`${ADMIN_MODULE_LABELS[mod]} ${act}`}
                                      disabled={isSuperLocked || parentBlocked || (act !== "view" && !viewChecked)}
                                      checked={!parentBlocked && rawList.includes(act)}
                                      onChange={() => toggleAdminAction(mod, act)}
                                    />
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-navy">Employee Self-Service Modules</h3>
                    <div className="premium-scroll-x overflow-x-auto rounded-lg border border-navy/10">
                  <table className="w-full min-w-[720px] text-left text-xs">
                    <thead className="border-b border-navy/10 bg-cloud uppercase text-slate">
                      <tr>
                        <th className="px-3 py-2">Module</th>
                        <th className="px-3 py-2">Scope</th>
                        {actions.map((a) => (
                          <th key={a} className="px-2 py-2 text-center">
                            {a}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy/10">
                      {modules.map((m) => {
                        const rule = roleDraft.employeeModules[m.key];
                        const enabled = Boolean(rule?.enabled);
                        return (
                          <tr key={m.key} className={enabled ? "bg-royal/5" : ""}>
                            <td className="px-3 py-2 font-medium text-navy">
                              <label className="flex cursor-pointer items-center gap-2">
                                <input type="checkbox" checked={enabled} onChange={() => toggleModule(m.key)} />
                                {m.label}
                              </label>
                            </td>
                            <td className="px-3 py-2">
                              <select
                                disabled={!enabled}
                                className="rounded border border-navy/15 bg-white px-1.5 py-1 text-xs"
                                value={rule?.scope || roleDraft.dataScope}
                                onChange={(e) => setModuleScope(m.key, e.target.value as DataAccessScope)}
                              >
                                {scopes.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </td>
                            {actions.map((act) => (
                              <td key={act} className="px-2 py-2 text-center">
                                <input
                                  type="checkbox"
                                  disabled={!enabled}
                                  checked={Boolean(rule?.actions?.includes(act))}
                                  onChange={() => toggleModuleAction(m.key, act)}
                                />
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                  </div>
                </div>
              )}

              {tab === "dashboards" && (
                <div className="grid gap-3 md:grid-cols-2">
                  {widgets.map((w) => {
                    const checked = roleDraft.dashboardWidgets.includes(w.key);
                    return (
                      <label
                        key={w.key}
                        className={`flex cursor-pointer items-center justify-between rounded-lg border p-3 text-sm ${
                          checked ? "border-royal bg-royal/5 font-medium text-navy" : "border-navy/10 text-slate"
                        }`}
                      >
                        <div>
                          <p>{w.label}</p>
                          <p className="text-[11px] uppercase text-slate">{w.type}</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setRoleDraft({
                              ...roleDraft,
                              dashboardWidgets: checked
                                ? roleDraft.dashboardWidgets.filter((k) => k !== w.key)
                                : [...roleDraft.dashboardWidgets, w.key],
                            })
                          }
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* Live Sidebar Preview */}
          <Card className="h-fit min-w-0 space-y-4 bg-navy text-cloud lg:sticky lg:top-24">
            <div className="border-b border-white/10 pb-3">
              <p className="text-xs uppercase tracking-wider text-cloud/60">Sidebar Preview</p>
              <p className="mt-1 text-base font-bold text-white">{roleDraft.name}</p>
              <p className="text-xs text-cloud/70">
                {adminNavPreview.length} admin groups · Dashboard {adminDashboardEnabled ? "On" : "Off"}
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-cloud/50">Admin Navigation</p>
              {adminNavPreview.map((g, idx) => (
                <div
                  key={g.id}
                  className={`flex items-center justify-between rounded-md px-3 py-1.5 text-xs ${
                    idx === 0 ? "bg-royal font-semibold text-white" : "text-cloud/85 hover:bg-white/10"
                  }`}
                >
                  <span>{g.label}</span>
                  <span className="text-[10px] opacity-70">{g.pages.length}</span>
                </div>
              ))}
              {adminNavPreview.length === 0 && (
                <p className="py-2 text-xs text-cloud/60">No Admin groups visible.</p>
              )}
            </div>
            <div className="border-t border-white/10 pt-3">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-cloud/50">
                Employee Portal ({enabledSidebarPreview.length}/{modules.length})
              </p>
              <div className="premium-scroll-y max-h-[240px] space-y-1 overflow-y-auto pr-1">
              {enabledSidebarPreview.map((m, idx) => (
                <div
                  key={m.key}
                  className={`flex items-center justify-between rounded-md px-3 py-2 text-sm ${
                    idx === 0 ? "bg-royal text-white font-semibold" : "text-cloud/85 hover:bg-white/10"
                  }`}
                >
                  <span>{m.label}</span>
                  <span className="text-[10px] uppercase opacity-70">{roleDraft.employeeModules[m.key]?.scope}</span>
                </div>
              ))}
              {enabledSidebarPreview.length === 0 && (
                <p className="py-4 text-center text-xs text-cloud/60">No modules enabled for this role.</p>
              )}
            </div>
            </div>
          </Card>
        </div>
      )}

      {tab === "users" && (
        <div className="space-y-4">
          {editingUser && (
            <Card className="space-y-3 border-royal/30 bg-royal/5">
              <div className="flex items-center justify-between">
                <CardTitle>Edit Access — {editingUser.full_name} ({editingUser.email})</CardTitle>
                <Button size="sm" variant="ghost" onClick={() => setEditingUser(null)}>Close</Button>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <select className="h-10 rounded-md border border-navy/15 bg-white px-3 text-sm" value={editingUser.employee_id || ""} onChange={(e) => setEditingUser({ ...editingUser, employee_id: e.target.value || null })}>
                  <option value="">No Linked Employee</option>
                  {(meta?.employees || []).map((emp: any) => <option key={emp.id} value={emp.id}>{emp.full_name} ({emp.employee_code})</option>)}
                </select>
                <select className="h-10 rounded-md border border-navy/15 bg-white px-3 text-sm" value={editingUser.client_id || ""} onChange={(e) => setEditingUser({ ...editingUser, client_id: e.target.value || null })}>
                  <option value="">No Linked Client Org</option>
                  {(meta?.clients || []).map((cli: any) => <option key={cli.id} value={cli.id}>{cli.name}</option>)}
                </select>
                <select className="h-10 rounded-md border border-navy/15 bg-white px-3 text-sm" value={editingUser.branch_id || ""} onChange={(e) => setEditingUser({ ...editingUser, branch_id: e.target.value || null })}>
                  <option value="">No Branch</option>
                  {(meta?.branches || []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <select className="h-10 rounded-md border border-navy/15 bg-white px-3 text-sm" value={editingUser.department_id || ""} onChange={(e) => setEditingUser({ ...editingUser, department_id: e.target.value || null })}>
                  <option value="">No Department</option>
                  {(meta?.departments || []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select className="h-10 rounded-md border border-navy/15 bg-white px-3 text-sm" value={editingUser.portal_access || "employee"} onChange={(e) => setEditingUser({ ...editingUser, portal_access: e.target.value })}>
                  <option value="employee">Employee Portal</option>
                  <option value="admin">Admin Center</option>
                  <option value="supervisor">Supervisor Portal</option>
                  <option value="client">Client Portal</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                {roles.map((r) => {
                  const selected = (editingUser.roles || []).includes(r.code);
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() =>
                        setEditingUser({
                          ...editingUser,
                          roles: selected ? editingUser.roles.filter((c: string) => c !== r.code) : [...editingUser.roles, r.code],
                        })
                      }
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium ${selected ? "border-royal bg-royal text-white" : "border-navy/15 bg-white text-navy"}`}
                    >
                      {r.name}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input type="checkbox" checked={Boolean(editingUser.is_active)} onChange={(e) => setEditingUser({ ...editingUser, is_active: e.target.checked ? 1 : 0 })} />
                  Account Active
                </label>
                <Button size="sm" disabled={updateUserMut.isPending} onClick={() => updateUserMut.mutate()}>
                  <UserCheck className="h-4 w-4" />
                  Save User Access
                </Button>
              </div>
            </Card>
          )}

          <Card className="premium-scroll-x min-w-0 overflow-x-auto p-0">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Roles</th>
                  <th className="px-4 py-3">Portal</th>
                  <th className="px-4 py-3">Branch / Dept</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {(usersData?.users || []).map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-navy">{u.full_name}</div>
                      <div className="text-xs text-slate">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-navy">{(u.roles || []).join(", ")}</td>
                    <td className="px-4 py-3 text-xs uppercase text-slate">{u.portal_access || "auto"}</td>
                    <td className="px-4 py-3 text-xs text-slate">
                      {u.branch_name || "—"} · {u.department_name || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.is_active ? "active" : "suspended"} />
                    </td>
                    <td className="px-4 py-3">
                      <Button size="sm" variant="outline" onClick={() => setEditingUser(u)}>
                        Manage Access
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
