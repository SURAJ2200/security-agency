import { Hono } from "hono";
import {
  ADMIN_MODULE_LABELS,
  ADMIN_MODULES,
  PERMISSION_ACTIONS,
  adminUserInviteSchema,
  adminUserUpdateSchema,
  roleCreateSchema,
  rolePermissionsUpdateSchema,
  securityPolicyUpdateSchema,
  systemSettingsUpdateSchema,
  maintenanceSettingsUpdateSchema,
} from "@sentricore/shared";
import { randomBytes } from "node:crypto";
import { db, hashToken, id, nowIso } from "../db/index.js";
import {
  assertBranchAccess,
  isOrgWideUser,
  requireAuth,
  requirePermission,
} from "../middleware/auth.js";
import { hasModulePermission } from "@sentricore/shared";
import { auditExtended, recordSecurityEvent } from "../services/audit.js";
import { computeEffectiveAccess } from "../services/rbac.js";
import { createAndSendInvitation, resendInvitation } from "../services/email/invitation-service.js";
import {
  envMaintenanceOverride,
  getMaintenanceSettings,
  saveMaintenanceSettings,
} from "../services/maintenance.js";

export const adminFoundationRoutes = new Hono();

// --- Admin Users & Invitations ---
adminFoundationRoutes.get("/users", requirePermission("administration", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);
  const search = c.req.query("q")?.trim().toLowerCase() || "";
  const roleFilter = c.req.query("role") || "";
  const statusFilter = c.req.query("status") || "";

  let sql = `
    SELECT u.id, u.email, u.full_name, u.phone, u.role, u.organization_id, u.branch_id,
           b.name as branch_name, u.locale, u.mfa_enabled, u.is_active, u.is_demo,
           u.last_login_at, u.created_at, u.updated_at
    FROM users u
    LEFT JOIN branches b ON b.id = u.branch_id
    WHERE u.organization_id = ?
  `;
  const params: unknown[] = [user.organization_id];
  if (!orgWide && user.branch_id) {
    sql += ` AND u.branch_id = ?`;
    params.push(user.branch_id);
  }
  if (roleFilter && roleFilter !== "all") {
    sql += ` AND u.role = ?`;
    params.push(roleFilter);
  }
  if (statusFilter === "active") {
    sql += ` AND u.is_active = 1`;
  } else if (statusFilter === "suspended") {
    sql += ` AND u.is_active = 0`;
  }
  if (search) {
    sql += ` AND (lower(u.full_name) LIKE ? OR lower(u.email) LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`);
  }
  sql += ` ORDER BY u.created_at DESC`;

  const users = await db.prepare(sql).all(...params);
  const invitations = await db
    .prepare(
      `SELECT i.id, i.email, i.full_name, i.phone, i.role, i.branch_id, b.name as branch_name,
              i.status, i.expires_at, i.created_at
       FROM user_invitations i
       LEFT JOIN branches b ON b.id = i.branch_id
       WHERE i.organization_id = ?
       ORDER BY i.created_at DESC LIMIT 50`,
    )
    .all(user.organization_id);

  return c.json({ users, invitations });
});

async function resolveInvitePermissions(actor: Parameters<typeof computeEffectiveAccess>[1] & { id: string }, accessFromCtx: Awaited<ReturnType<typeof computeEffectiveAccess>> | undefined) {
  const access = accessFromCtx ?? (await computeEffectiveAccess(actor.id, actor));
  const perms = access?.adminPermissions;
  return {
    canAdminInvite: Boolean(access?.isSuperAdmin) || hasModulePermission(perms, "administration", "create"),
    canHrInvite:
      hasModulePermission(perms, "employees", "create") ||
      hasModulePermission(perms, "hr", "create"),
    canEditInvite:
      Boolean(access?.isSuperAdmin) ||
      hasModulePermission(perms, "administration", "edit") ||
      hasModulePermission(perms, "employees", "edit") ||
      hasModulePermission(perms, "hr", "edit"),
  };
}

adminFoundationRoutes.post("/users/invite", requireAuth, async (c) => {
  const actor = c.get("user");
  const { canAdminInvite, canHrInvite } = await resolveInvitePermissions(actor, c.get("access"));
  if (!canAdminInvite && !canHrInvite) {
    return c.json({ error: "Forbidden", message: "Missing invitation permission" }, 403);
  }

  const body = adminUserInviteSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const d = body.data;
  if (
    !canAdminInvite &&
    ["super_admin", "branch_admin", "operations_manager", "hr_manager", "finance_manager", "sales_manager"].includes(
      d.role,
    )
  ) {
    return c.json({ error: "Forbidden", message: "HR role cannot invite administrative accounts" }, 403);
  }

  try {
    const result = await createAndSendInvitation({
      actor,
      email: d.email,
      fullName: d.full_name,
      phone: d.phone,
      role: d.role,
      designation: d.designation,
      branchId: d.branch_id,
      clientId: d.client_id,
      employeeId: d.employee_id,
      allowExistingUser: d.allow_existing_user ?? true,
    });
    return c.json(result, 201);
  } catch (err) {
    const status = ((err as Error & { statusCode?: number }).statusCode ?? 400) as 400 | 403 | 409;
    return c.json({ error: err instanceof Error ? err.message : "Failed to invite user" }, status);
  }
});

adminFoundationRoutes.post("/invitations/:id/resend", requireAuth, async (c) => {
  const actor = c.get("user");
  const { canEditInvite } = await resolveInvitePermissions(actor, c.get("access"));
  if (!canEditInvite) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const invId = c.req.param("id") ?? "";
  try {
    const res = await resendInvitation({ invitationId: invId, actor });
    return c.json(res);
  } catch (err) {
    const status = ((err as Error & { statusCode?: number }).statusCode ?? 400) as 400 | 404;
    return c.json({ error: err instanceof Error ? err.message : "Failed to resend invitation" }, status);
  }
});

adminFoundationRoutes.post("/invitations/:id/revoke", requireAuth, async (c) => {
  const actor = c.get("user");
  const { canEditInvite } = await resolveInvitePermissions(actor, c.get("access"));
  if (!canEditInvite) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const invId = c.req.param("id");
  const inv = await db
    .prepare(`SELECT * FROM user_invitations WHERE id = ? AND organization_id = ?`)
    .get(invId, actor.organization_id);
  if (!inv) return c.json({ error: "Invitation not found" }, 404);
  const now = nowIso();
  await db
    .prepare(`UPDATE user_invitations SET status = 'revoked', revoked_at = ?, revoked_by = ?, updated_at = ? WHERE id = ?`)
    .run(now, actor.id, now, invId);
  await auditExtended({
    actorUserId: actor.id,
    action: "invitation_revoked",
    entityType: "user_invitation",
    entityId: invId,
    organizationId: actor.organization_id,
  });
  return c.json({ ok: true });
});

adminFoundationRoutes.put("/users/:id", requirePermission("administration", "edit"), async (c) => {
  const actor = c.get("user");
  const targetId = c.req.param("id");
  const target = await db
    .prepare(`SELECT * FROM users WHERE id = ? AND organization_id = ?`)
    .get(targetId, actor.organization_id) as
    | { id: string; role: string; branch_id: string | null; is_active: number; full_name: string }
    | undefined;
  if (!target) return c.json({ error: "User not found" }, 404);
  if (!await assertBranchAccess(actor, target.branch_id)) {
    return c.json({ error: "Forbidden", message: "Cross-branch access denied" }, 403);
  }

  const body = adminUserUpdateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);
  const d = body.data;

  // Prevent privilege escalation
  if (d.role === "super_admin" && actor.role !== "super_admin") {
    return c.json({ error: "Forbidden", message: "Only Super Admin can assign Super Admin role" }, 403);
  }
  if (target.role === "super_admin" && actor.role !== "super_admin") {
    return c.json({ error: "Forbidden", message: "Only Super Admin can modify a Super Admin" }, 403);
  }

  // Protect last active super_admin from role downgrade or deactivation
  if (
    target.role === "super_admin" &&
    ((d.role && d.role !== "super_admin") || d.is_active === false)
  ) {
    const activeSuperAdmins = (
      await db
        .prepare(`SELECT COUNT(*) as c FROM users WHERE organization_id = ? AND role = 'super_admin' AND is_active = 1`)
        .get(actor.organization_id) as { c: number }
    ).c;
    if (activeSuperAdmins <= 1) {
      return c.json({ error: "Cannot remove or deactivate the last active Super Admin" }, 409);
    }
  }

  await db.prepare(
    `UPDATE users SET
       full_name = COALESCE(?, full_name),
       phone = COALESCE(?, phone),
       role = COALESCE(?, role),
       branch_id = COALESCE(?, branch_id),
       is_active = COALESCE(?, is_active),
       locale = COALESCE(?, locale),
       updated_at = ?
     WHERE id = ?`,
  ).run(
    d.full_name ?? null,
    d.phone === undefined ? null : d.phone,
    d.role ?? null,
    d.branch_id === undefined ? null : d.branch_id,
    d.is_active === undefined ? null : d.is_active ? 1 : 0,
    d.locale ?? null,
    nowIso(),
    targetId,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: "admin_user_updated",
    entityType: "user",
    entityId: targetId,
    organizationId: actor.organization_id,
    branchId: target.branch_id,
    previousValue: { role: target.role, is_active: target.is_active, branch_id: target.branch_id },
    newValue: d,
  });

  const updated = await db
    .prepare(
      `SELECT id, email, full_name, phone, role, organization_id, branch_id, locale, mfa_enabled, is_active, last_login_at
       FROM users WHERE id = ?`,
    )
    .get(targetId);
  return c.json({ user: updated });
});

adminFoundationRoutes.post("/users/:id/suspend", requirePermission("administration", "edit"), async (c) => {
  const actor = c.get("user");
  const targetId = c.req.param("id");
  const target = await db
    .prepare(`SELECT id, role, branch_id, is_active FROM users WHERE id = ? AND organization_id = ?`)
    .get(targetId, actor.organization_id) as
    | { id: string; role: string; branch_id: string | null; is_active: number }
    | undefined;
  if (!target) return c.json({ error: "User not found" }, 404);
  if (!await assertBranchAccess(actor, target.branch_id)) return c.json({ error: "Forbidden" }, 403);
  if (target.id === actor.id) return c.json({ error: "Cannot suspend your own account" }, 400);

  if (target.role === "super_admin") {
    if (actor.role !== "super_admin") return c.json({ error: "Forbidden" }, 403);
    const activeCount = (
      await db
        .prepare(`SELECT COUNT(*) as c FROM users WHERE organization_id = ? AND role = 'super_admin' AND is_active = 1`)
        .get(actor.organization_id) as { c: number }
    ).c;
    if (activeCount <= 1) {
      return c.json({ error: "Cannot suspend the last active Super Admin" }, 409);
    }
  }

  await db.transaction(async () => {
    await db.prepare(`UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?`).run(nowIso(), targetId);
    await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
  })();

  await recordSecurityEvent({
    organizationId: actor.organization_id,
    userId: targetId,
    eventType: "user_suspended",
    severity: "warning",
    details: { suspended_by: actor.id },
  });
  await auditExtended({
    actorUserId: actor.id,
    action: "user_suspended",
    entityType: "user",
    entityId: targetId,
    organizationId: actor.organization_id,
  });
  return c.json({ ok: true });
});

adminFoundationRoutes.post("/users/:id/reactivate", requirePermission("administration", "edit"), async (c) => {
  const actor = c.get("user");
  const targetId = c.req.param("id");
  const target = await db
    .prepare(`SELECT id, branch_id FROM users WHERE id = ? AND organization_id = ?`)
    .get(targetId, actor.organization_id) as { id: string; branch_id: string | null } | undefined;
  if (!target) return c.json({ error: "User not found" }, 404);
  if (!await assertBranchAccess(actor, target.branch_id)) return c.json({ error: "Forbidden" }, 403);

  await db.prepare(`UPDATE users SET is_active = 1, locked_until = NULL, failed_login_attempts = 0, updated_at = ? WHERE id = ?`).run(
    nowIso(),
    targetId,
  );
  await auditExtended({
    actorUserId: actor.id,
    action: "user_reactivated",
    entityType: "user",
    entityId: targetId,
    organizationId: actor.organization_id,
  });
  return c.json({ ok: true });
});

adminFoundationRoutes.post("/users/:id/revoke-sessions", requirePermission("administration", "edit"), async (c) => {
  const actor = c.get("user");
  const targetId = c.req.param("id");
  const target = await db
    .prepare(`SELECT id, branch_id FROM users WHERE id = ? AND organization_id = ?`)
    .get(targetId, actor.organization_id) as { id: string; branch_id: string | null } | undefined;
  if (!target) return c.json({ error: "User not found" }, 404);
  if (!await assertBranchAccess(actor, target.branch_id)) return c.json({ error: "Forbidden" }, 403);

  const info = await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
  await recordSecurityEvent({
    organizationId: actor.organization_id,
    userId: targetId,
    eventType: "sessions_revoked",
    severity: "info",
    details: { revoked_by: actor.id, count: info.changes },
  });
  await auditExtended({
    actorUserId: actor.id,
    action: "sessions_revoked",
    entityType: "user",
    entityId: targetId,
    organizationId: actor.organization_id,
  });
  return c.json({ ok: true, revokedCount: info.changes });
});

// --- Roles & Permissions ---
adminFoundationRoutes.get("/permissions", requirePermission("administration", "view"), async (c) => {
  return c.json({
    modules: ADMIN_MODULES.map((m) => ({ code: m, label: ADMIN_MODULE_LABELS[m] })),
    actions: PERMISSION_ACTIONS,
  });
});

adminFoundationRoutes.get("/roles", requirePermission("administration", "view"), async (c) => {
  const rows = await db.prepare(`SELECT * FROM roles ORDER BY is_system DESC, name ASC`).all() as Array<{
    id: string;
    code: string;
    name: string;
    description: string | null;
    scope: string;
    is_system: number;
    permissions_json: string;
  }>;
  return c.json({
    roles: rows.map((r) => ({
      ...r,
      is_system: r.is_system === 1,
      permissions: JSON.parse(r.permissions_json || "{}"),
    })),
  });
});

adminFoundationRoutes.post("/roles", requirePermission("administration", "manage_permissions"), async (c) => {
  const actor = c.get("user");
  const body = roleCreateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const dup = await db.prepare(`SELECT id FROM roles WHERE code = ?`).get(body.data.code);
  if (dup) return c.json({ error: "Role code already exists" }, 409);

  const roleId = id("role_");
  await db.prepare(
    `INSERT INTO roles (id, code, name, description, scope, is_system, permissions_json)
     VALUES (?, ?, ?, ?, ?, 0, '{}')`,
  ).run(roleId, body.data.code, body.data.name, body.data.description ?? null, body.data.scope);

  await auditExtended({
    actorUserId: actor.id,
    action: "role_created",
    entityType: "role",
    entityId: roleId,
    organizationId: actor.organization_id,
    newValue: body.data,
  });
  return c.json({ id: roleId, ...body.data }, 201);
});

adminFoundationRoutes.put("/roles/:code/permissions", requirePermission("administration", "manage_permissions"), async (c) => {
  const actor = c.get("user");
  const code = c.req.param("code");
  if (code === "super_admin") {
    return c.json({ error: "Super Admin permissions are locked to full access" }, 400);
  }
  const role = await db.prepare(`SELECT * FROM roles WHERE code = ?`).get(code) as
    | { id: string; permissions_json: string }
    | undefined;
  if (!role) return c.json({ error: "Role not found" }, 404);

  const body = rolePermissionsUpdateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  await db.prepare(`UPDATE roles SET permissions_json = ?, updated_at = ? WHERE code = ?`).run(
    JSON.stringify(body.data.permissions),
    nowIso(),
    code,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: "role_permissions_updated",
    entityType: "role",
    entityId: role.id,
    organizationId: actor.organization_id,
    previousValue: JSON.parse(role.permissions_json || "{}"),
    newValue: body.data.permissions,
  });

  return c.json({ ok: true, code, permissions: body.data.permissions });
});

// --- System Settings ---
adminFoundationRoutes.get("/settings", requirePermission("administration", "view"), async (c) => {
  const row = await db.prepare(`SELECT value, updated_at FROM system_settings WHERE key = 'system.config'`).get() as
    | { value: string; updated_at: string }
    | undefined;
  const settings = row ? JSON.parse(row.value) : {};
  return c.json({ settings, updatedAt: row?.updated_at ?? null });
});

adminFoundationRoutes.put("/settings", requirePermission("administration", "edit"), async (c) => {
  const actor = c.get("user");
  if (!await isOrgWideUser(actor)) {
    return c.json({ error: "Forbidden", message: "Only organization-wide admins can modify system settings" }, 403);
  }
  const body = systemSettingsUpdateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const prevRow = await db.prepare(`SELECT value FROM system_settings WHERE key = 'system.config'`).get() as
    | { value: string }
    | undefined;

  await db.prepare(
    `INSERT INTO system_settings (key, value, updated_at) VALUES ('system.config', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(JSON.stringify(body.data), nowIso());

  await auditExtended({
    actorUserId: actor.id,
    action: "system_settings_updated",
    entityType: "system_settings",
    entityId: "system.config",
    organizationId: actor.organization_id,
    previousValue: prevRow ? JSON.parse(prevRow.value) : null,
    newValue: body.data,
  });
  return c.json({ settings: body.data });
});

// --- Maintenance Mode (Super Admin only — lockout-safe) ---
// Only role "super_admin" may read/update these settings. During an active
// maintenance window the maintenance gate lets Super Admins through, so an
// admin can never be locked out of disabling it here.
adminFoundationRoutes.get("/maintenance", async (c) => {
  const actor = c.get("user");
  if (actor.role !== "super_admin") {
    return c.json({ error: "Forbidden", message: "Only Super Admins can manage maintenance mode" }, 403);
  }
  const maintenance = await getMaintenanceSettings();
  return c.json({ maintenance, envForced: envMaintenanceOverride() !== null });
});

adminFoundationRoutes.put("/maintenance", async (c) => {
  const actor = c.get("user");
  if (actor.role !== "super_admin") {
    return c.json({ error: "Forbidden", message: "Only Super Admins can manage maintenance mode" }, 403);
  }
  const body = maintenanceSettingsUpdateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const previousValue = await getMaintenanceSettings();
  const saved = await saveMaintenanceSettings(body.data);

  await auditExtended({
    actorUserId: actor.id,
    action: saved.enabled ? "maintenance_mode_enabled" : "maintenance_mode_disabled",
    entityType: "system_settings",
    entityId: "maintenance.config",
    organizationId: actor.organization_id,
    previousValue,
    newValue: saved,
  });
  if (saved.enabled) {
    await recordSecurityEvent({
      organizationId: actor.organization_id,
      userId: actor.id,
      eventType: "maintenance_mode_enabled",
      severity: "warning",
      details: { title: saved.title, restoreAt: saved.restoreAt },
    });
  }
  return c.json({ maintenance: saved });
});

// --- Integrations (Sanitized status — no secrets exposed) ---
adminFoundationRoutes.get("/integrations", requirePermission("administration", "view"), async (c) => {
  const integrations = [
    {
      key: "supabase",
      name: "Supabase (Auth, Postgres, Storage, Realtime)",
      configured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY),
      mode: process.env.SUPABASE_URL ? "live" : "local_postgresql",
      secretConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    },
    {
      key: "email",
      name: "Email Provider",
      configured: Boolean(process.env.EMAIL_API_KEY),
      mode: process.env.EMAIL_API_KEY ? process.env.EMAIL_PROVIDER || "configured" : "development_adapter",
      secretConfigured: Boolean(process.env.EMAIL_API_KEY),
    },
    {
      key: "sms",
      name: "SMS Gateway",
      configured: Boolean(process.env.SMS_API_KEY),
      mode: process.env.SMS_API_KEY ? process.env.SMS_PROVIDER || "configured" : "development_adapter",
      secretConfigured: Boolean(process.env.SMS_API_KEY),
    },
    {
      key: "whatsapp",
      name: "WhatsApp Business API",
      configured: Boolean(process.env.WHATSAPP_API_KEY),
      mode: process.env.WHATSAPP_API_KEY ? process.env.WHATSAPP_PROVIDER || "configured" : "development_adapter",
      secretConfigured: Boolean(process.env.WHATSAPP_API_KEY),
    },
    {
      key: "maps",
      name: "Maps & Geocoding",
      configured: Boolean(process.env.MAPS_API_KEY),
      mode: process.env.MAPS_API_KEY ? "configured" : "manual_coordinate_fallback",
      secretConfigured: Boolean(process.env.MAPS_API_KEY),
    },
  ];
  return c.json({ integrations });
});

// --- Audit Logs (Read-only, redacted) ---
adminFoundationRoutes.get("/audit-logs", requirePermission("administration", "view"), async (c) => {
  const user = c.get("user");
  const orgWide = await isOrgWideUser(user);
  const q = c.req.query("q")?.trim().toLowerCase() || "";
  const entityType = c.req.query("entityType") || "";
  const limit = Math.min(Number(c.req.query("limit") || 100), 500);

  let sql = `
    SELECT a.*, u.full_name as actor_name, u.email as actor_email
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_user_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (!orgWide && user.branch_id) {
    sql += ` AND (a.branch_id = ? OR a.actor_user_id = ?)`;
    params.push(user.branch_id, user.id);
  }
  if (entityType && entityType !== "all") {
    sql += ` AND a.entity_type = ?`;
    params.push(entityType);
  }
  if (q) {
    sql += ` AND (lower(a.action) LIKE ? OR lower(a.entity_type) LIKE ? OR lower(COALESCE(u.full_name,'')) LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ` ORDER BY a.created_at DESC LIMIT ?`;
  params.push(limit);

  const logs = await db.prepare(sql).all(...params);
  return c.json({ logs });
});

// --- Security Policies & Events ---
adminFoundationRoutes.get("/security", requirePermission("administration", "view"), async (c) => {
  const user = c.get("user");
  const policyRow = await db.prepare(`SELECT value, updated_at FROM system_settings WHERE key = 'security.policy'`).get() as
    | { value: string; updated_at: string }
    | undefined;
  const events = await db
    .prepare(
      `SELECT s.*, u.full_name as user_name, u.email as user_email
       FROM security_events s
       LEFT JOIN users u ON u.id = s.user_id
       WHERE s.organization_id IS NULL OR s.organization_id = ?
       ORDER BY s.created_at DESC LIMIT 100`,
    )
    .all(user.organization_id);
  const activeSessions = (
    (await db
      .prepare(
        `SELECT COUNT(*) as c FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE u.organization_id = ? AND s.expires_at > datetime('now')`,
      )
      .get(user.organization_id)) as { c: number }
  ).c;

  return c.json({
    policy: policyRow ? JSON.parse(policyRow.value) : {},
    events,
    activeSessions,
  });
});

adminFoundationRoutes.put("/security/policy", requirePermission("administration", "manage_permissions"), async (c) => {
  const actor = c.get("user");
  const body = securityPolicyUpdateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  await db.prepare(
    `INSERT INTO system_settings (key, value, updated_at) VALUES ('security.policy', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(JSON.stringify(body.data), nowIso());

  await recordSecurityEvent({
    organizationId: actor.organization_id,
    userId: actor.id,
    eventType: "security_policy_updated",
    severity: "warning",
    details: body.data,
  });
  await auditExtended({
    actorUserId: actor.id,
    action: "security_policy_updated",
    entityType: "security_policy",
    entityId: "security.policy",
    organizationId: actor.organization_id,
    newValue: body.data,
  });

  return c.json({ policy: body.data });
});

// --- Backup & Recovery History ---
adminFoundationRoutes.get("/backups", requirePermission("administration", "view"), async (c) => {
  const user = c.get("user");
  const history = await db
    .prepare(
      `SELECT b.*, u.full_name as initiated_by_name
       FROM backup_history b
       LEFT JOIN users u ON u.id = b.initiated_by
       WHERE b.organization_id = ?
       ORDER BY b.created_at DESC LIMIT 50`,
    )
    .all(user.organization_id);

  return c.json({
    history,
    infrastructureMode: process.env.NODE_ENV === "production" || process.env.VERCEL === "1" ? "supabase_managed" : "local_postgresql",
    notice:
      "Production database backups and point-in-time recovery must be executed via verified Supabase/PostgreSQL infrastructure procedures.",
  });
});

// --- Global Authorized Search ---
adminFoundationRoutes.get("/search", async (c) => {
  const user = c.get("user");
  const q = c.req.query("q")?.trim().toLowerCase() || "";
  if (q.length < 2) return c.json({ results: [] });

  const orgWide = await isOrgWideUser(user);
  const results: Array<{ type: string; id: string; title: string; subtitle: string; to: string }> = [];

  const branches = await db
    .prepare(
      `SELECT id, name, city, code FROM branches
       WHERE organization_id = ? AND (lower(name) LIKE ? OR lower(COALESCE(code,'')) LIKE ?)
       ${!orgWide && user.branch_id ? "AND id = ?" : ""} LIMIT 5`,
    )
    .all(
      ...([user.organization_id, `%${q}%`, `%${q}%`, ...(!orgWide && user.branch_id ? [user.branch_id] : [])]),
    ) as Array<{ id: string; name: string; city: string; code: string | null }>;

  for (const b of branches) {
    results.push({
      type: "Branch",
      id: b.id,
      title: b.name,
      subtitle: `${b.code || "BR"} · ${b.city}`,
      to: `/app/admin/organization/branches/${b.id}`,
    });
  }

  const employees = await db
    .prepare(
      `SELECT id, full_name, employee_code, designation FROM employees
       WHERE organization_id = ? AND (lower(full_name) LIKE ? OR lower(employee_code) LIKE ?)
       ${!orgWide && user.branch_id ? "AND branch_id = ?" : ""} LIMIT 5`,
    )
    .all(
      ...([user.organization_id, `%${q}%`, `%${q}%`, ...(!orgWide && user.branch_id ? [user.branch_id] : [])]),
    ) as Array<{ id: string; full_name: string; employee_code: string; designation: string }>;

  for (const e of employees) {
    results.push({
      type: "Employee",
      id: e.id,
      title: e.full_name,
      subtitle: `${e.employee_code} · ${e.designation}`,
      to: `/app/admin/employees`,
    });
  }

  const clients = await db
    .prepare(
      `SELECT id, name, industry FROM clients
       WHERE organization_id = ? AND lower(name) LIKE ? LIMIT 5`,
    )
    .all(user.organization_id, `%${q}%`) as Array<{ id: string; name: string; industry: string | null }>;

  for (const cl of clients) {
    results.push({
      type: "Client",
      id: cl.id,
      title: cl.name,
      subtitle: cl.industry || "Client",
      to: `/app/admin/clients`,
    });
  }

  return c.json({ results });
});
