import { CLIENT_PERMISSIONS, CLIENT_ROLE_PERMISSIONS } from "@sentricore/shared";
import { Hono } from "hono";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db, hashPassword, id, nowIso } from "../../db/index.js";
import { requireClientPerm, resolveClientContext, siteFilterSql } from "../../middleware/client-scope.js";
import { auditExtended } from "../../services/audit.js";

export const clientFoundationRoutes = new Hono();

clientFoundationRoutes.get("/session", async (c) => {
  const user = c.get("user");
  const ctx = await resolveClientContext(c);
  if ("error" in ctx) return c.json({ error: ctx.error }, ctx.status);

  if (ctx.isProspect || !ctx.clientId) {
    return c.json({
      activeClientId: "",
      isProspect: true,
      role: ctx.role,
      isAdminPreview: false,
      client: null,
      userProfile: {
        fullName: user.full_name,
        email: user.email,
        phone: user.phone || "",
      },
      memberships: [],
      sites: [],
      permissions: [
        "client.requests.read",
        "client.quotations.read",
        "client.quotations.respond",
        "client.contracts.read",
      ],
    });
  }

  const client = await db
    .prepare(
      `SELECT c.id, c.client_code, c.name, c.display_name, c.legal_name, c.logo_url, c.industry, c.status,
              b.name as branch_name
       FROM clients c
       LEFT JOIN branches b ON b.id = c.branch_id
       WHERE c.id = ?`,
    )
    .get(ctx.clientId);

  const memberships = ctx.isAdminPreview
    ? await db.prepare(`SELECT id as client_id, name as client_name, client_code FROM clients ORDER BY name ASC`).all()
    : await db
        .prepare(
          `SELECT m.client_id, m.role, c.name as client_name, c.client_code
           FROM client_account_memberships m
           JOIN clients c ON c.id = m.client_id
           WHERE m.user_id = ? AND m.status = 'active'`,
        )
        .all(user.id);

  const filter = siteFilterSql(ctx, "id");
  const sites = await db
    .prepare(
      `SELECT id, site_code, name, city, state, status, required_guards, required_supervisors
       FROM client_sites
       WHERE client_id = ?${filter.clause}
       ORDER BY name ASC`,
    )
    .all(ctx.clientId, ...filter.params);

  const basePerms = ctx.isAdminPreview
    ? [...CLIENT_PERMISSIONS]
    : [...(CLIENT_ROLE_PERMISSIONS[ctx.role] ?? []), ...ctx.delegatedPermissions];

  return c.json({
    activeClientId: ctx.clientId,
    isProspect: false,
    role: ctx.role,
    isAdminPreview: ctx.isAdminPreview,
    client,
    userProfile: {
      fullName: user.full_name,
      email: user.email,
      phone: user.phone || "",
    },
    memberships,
    sites,
    permissions: Array.from(new Set(basePerms)),
  });
});

clientFoundationRoutes.get("/organization", requireClientPerm("client.organization.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const org = await db
    .prepare(
      `SELECT c.id, c.client_code, c.name, c.display_name, c.legal_name, c.logo_url, c.industry,
              c.registered_address, c.billing_address, c.gstin, c.email, c.phone, c.payment_terms, c.status,
              b.name as branch_name, b.city as branch_city,
              am.id as account_manager_id, am.full_name as account_manager_name,
              am.email as account_manager_email, am.phone as account_manager_phone
       FROM clients c
       LEFT JOIN branches b ON b.id = c.branch_id
       LEFT JOIN users am ON am.id = c.account_manager_id
       WHERE c.id = ?`,
    )
    .get(ctx.clientId);

  const filter = siteFilterSql(ctx, "id");
  const siteCount = await db
    .prepare(`SELECT COUNT(*) as c FROM client_sites WHERE client_id = ? AND status = 'active'${filter.clause}`)
    .get(ctx.clientId, ...filter.params) as { c: number };
  const contractCount = await db
    .prepare(`SELECT COUNT(*) as c FROM contracts WHERE client_id = ? AND status = 'active'`)
    .get(ctx.clientId) as { c: number };

  return c.json({
    organization: org,
    stats: {
      activeSites: siteCount.c,
      activeContracts: contractCount.c,
    },
  });
});

const orgUpdateSchema = z.object({
  display_name: z.string().min(2).max(200).optional(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
});

clientFoundationRoutes.patch("/organization", requireClientPerm("client.organization.update"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = orgUpdateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  const prev = await db.prepare(`SELECT display_name, email, phone FROM clients WHERE id = ?`).get(ctx.clientId);
  await db.prepare(
    `UPDATE clients SET
       display_name = COALESCE(?, display_name),
       email = COALESCE(?, email),
       phone = COALESCE(?, phone)
     WHERE id = ?`,
  ).run(d.display_name?.trim() || null, d.email?.trim() || null, d.phone?.trim() || null, ctx.clientId);

  await auditExtended({
    actorUserId: actor.id,
    action: "client_organization_updated",
    entityType: "client",
    entityId: ctx.clientId,
    previousValue: prev,
    newValue: d,
  });

  return c.json({ ok: true });
});

// Contacts
clientFoundationRoutes.get("/contacts", requireClientPerm("client.organization.read"), async (c) => {
  const ctx = c.get("clientCtx");
  const contacts = await db
    .prepare(
      `SELECT cc.*, s.name as site_name
       FROM client_contacts cc
       LEFT JOIN client_sites s ON s.id = cc.site_id
       WHERE cc.client_id = ?
       ORDER BY cc.is_primary DESC, cc.name ASC`,
    )
    .all(ctx.clientId);
  return c.json({ contacts });
});

const contactSchema = z.object({
  name: z.string().min(2).max(160),
  designation: z.string().max(120).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  site_id: z.string().optional().nullable(),
  contact_type: z.string().max(60).default("site"),
  billing_responsibility: z.boolean().optional().default(false),
  escalation_responsibility: z.boolean().optional().default(false),
});

clientFoundationRoutes.post("/contacts", requireClientPerm("client.organization.update"), async (c) => {
  const ctx = c.get("clientCtx");
  const parsed = contactSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  if (d.site_id) {
    const validSite = await db
      .prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`)
      .get(d.site_id, ctx.clientId);
    if (!validSite) return c.json({ error: "Invalid site for organization" }, 400);
  }

  const cid = id("cc_");
  await db.prepare(
    `INSERT INTO client_contacts (
       id, client_id, site_id, name, designation, email, phone, contact_type,
       billing_responsibility, escalation_responsibility, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
  ).run(
    cid,
    ctx.clientId,
    d.site_id || null,
    d.name.trim(),
    d.designation?.trim() || null,
    d.email?.trim() || null,
    d.phone?.trim() || null,
    d.contact_type,
    d.billing_responsibility ? 1 : 0,
    d.escalation_responsibility ? 1 : 0,
  );
  return c.json({ id: cid }, 201);
});

clientFoundationRoutes.patch("/contacts/:id", requireClientPerm("client.organization.update"), async (c) => {
  const ctx = c.get("clientCtx");
  const contactId = c.req.param("id");
  const existing = await db
    .prepare(`SELECT id FROM client_contacts WHERE id = ? AND client_id = ?`)
    .get(contactId, ctx.clientId);
  if (!existing) return c.json({ error: "Contact not found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
  await db.prepare(
    `UPDATE client_contacts SET
       name = COALESCE(?, name),
       designation = COALESCE(?, designation),
       email = COALESCE(?, email),
       phone = COALESCE(?, phone),
       status = COALESCE(?, status)
     WHERE id = ? AND client_id = ?`,
  ).run(
    body.name?.trim() || null,
    body.designation?.trim() || null,
    body.email?.trim() || null,
    body.phone?.trim() || null,
    body.status || null,
    contactId,
    ctx.clientId,
  );
  return c.json({ ok: true });
});

// Client Users (Site Managers & Delegated Org Users)
clientFoundationRoutes.get("/users", requireClientPerm("client.users.manage"), async (c) => {
  const ctx = c.get("clientCtx");
  const users = await db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, m.role, u.is_active, u.last_login_at, m.status as membership_status
       FROM client_account_memberships m
       JOIN users u ON u.id = m.user_id
       WHERE m.client_id = ?
       ORDER BY u.full_name ASC`,
    )
    .all(ctx.clientId) as Array<Record<string, any>>;

  const scopes = await db
    .prepare(
      `SELECT uss.user_id, uss.site_id, s.name as site_name
       FROM user_site_scopes uss
       JOIN client_sites s ON s.id = uss.site_id
       WHERE uss.client_id = ?`,
    )
    .all(ctx.clientId) as Array<{ user_id: string; site_id: string; site_name: string }>;

  return c.json({
    users: users.map((u) => ({
      ...u,
      assignedSites: scopes.filter((s) => s.user_id === u.id),
    })),
  });
});

const inviteClientUserSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(160),
  phone: z.string().max(30).optional().nullable(),
  password: z.string().min(8).optional(),
  role: z.enum(["client_site_manager", "client_org_admin"]).default("client_site_manager"),
  siteIds: z.array(z.string()).default([]),
});

clientFoundationRoutes.post("/users/invite", requireClientPerm("client.users.manage"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const parsed = inviteClientUserSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const email = d.email.trim().toLowerCase();

  // Verify all siteIds belong to this client
  for (const sid of d.siteIds) {
    const ok = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(sid, ctx.clientId);
    if (!ok) return c.json({ error: "Invalid site assignment for this client" }, 400);
  }

  const existingUser = await db.prepare(`SELECT id, role, client_id FROM users WHERE email = ?`).get(email) as
    | { id: string; role: string; client_id: string | null }
    | undefined;
  if (existingUser && !["client_org_admin", "client_site_manager"].includes(existingUser.role)) {
    return c.json({ error: "Cannot invite internal RajCommando staff as client portal user" }, 400);
  }

  const org = await db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string } | undefined;
  let userId = existingUser?.id;
  let generatedPassword: string | undefined;
  if (!userId) {
    userId = id("usr_");
    const rawPassword = d.password || randomBytes(12).toString("base64url");
    if (!d.password) generatedPassword = rawPassword;
    const now = nowIso();
    await db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, phone, role, organization_id, client_id, is_active, email_verified, email_verified_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`,
    ).run(
      userId,
      email,
      hashPassword(rawPassword),
      d.fullName.trim(),
      d.phone?.trim() || null,
      d.role,
      org?.id || null,
      ctx.clientId,
      now,
    );
  }

  await db.prepare(
    `INSERT INTO client_account_memberships (id, user_id, client_id, role, status)
     VALUES (?, ?, ?, ?, 'active')
     ON CONFLICT(user_id, client_id) DO UPDATE SET role = excluded.role, status = 'active'`,
  ).run(id("cam_"), userId, ctx.clientId, d.role);

  await db.prepare(`DELETE FROM user_site_scopes WHERE user_id = ? AND client_id = ?`).run(userId, ctx.clientId);
  for (const sid of d.siteIds) {
    await db.prepare(`INSERT INTO user_site_scopes (id, user_id, client_id, site_id) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, site_id) DO NOTHING`).run(
      id("uss_"),
      userId,
      ctx.clientId,
      sid,
    );
  }

  await auditExtended({
    actorUserId: actor.id,
    action: "client_user_invited",
    entityType: "user",
    entityId: userId,
    newValue: { email, role: d.role, clientId: ctx.clientId, siteIds: d.siteIds },
  });

  return c.json({ id: userId, email, role: d.role, status: "active", temporaryPassword: generatedPassword }, 201);
});

clientFoundationRoutes.patch("/users/:id", requireClientPerm("client.users.manage"), async (c) => {
  const ctx = c.get("clientCtx");
  const actor = c.get("user");
  const targetUserId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    role?: "client_site_manager" | "client_org_admin";
    isActive?: boolean;
    siteIds?: string[];
  };

  if (targetUserId === actor.id && body.isActive === false) {
    return c.json({ error: "You cannot suspend your own account" }, 400);
  }

  const membership = await db
    .prepare(`SELECT id, role FROM client_account_memberships WHERE user_id = ? AND client_id = ?`)
    .get(targetUserId, ctx.clientId) as { id: string; role: string } | undefined;
  if (!membership) return c.json({ error: "Client user not found in this organization" }, 404);

  if (body.role && ["client_site_manager", "client_org_admin"].includes(body.role)) {
    await db.prepare(`UPDATE client_account_memberships SET role = ? WHERE id = ?`).run(body.role, membership.id);
    await db.prepare(`UPDATE users SET role = ? WHERE id = ? AND client_id = ?`).run(body.role, targetUserId, ctx.clientId);
  }

  if (typeof body.isActive === "boolean") {
    await db.prepare(`UPDATE users SET is_active = ? WHERE id = ? AND client_id = ?`).run(
      body.isActive ? 1 : 0,
      targetUserId,
      ctx.clientId,
    );
    await db.prepare(`UPDATE client_account_memberships SET status = ? WHERE id = ?`).run(
      body.isActive ? "active" : "suspended",
      membership.id,
    );
  }

  if (Array.isArray(body.siteIds)) {
    for (const sid of body.siteIds) {
      const ok = await db.prepare(`SELECT id FROM client_sites WHERE id = ? AND client_id = ?`).get(sid, ctx.clientId);
      if (!ok) return c.json({ error: "Invalid site assignment" }, 400);
    }
    await db.prepare(`DELETE FROM user_site_scopes WHERE user_id = ? AND client_id = ?`).run(targetUserId, ctx.clientId);
    for (const sid of body.siteIds) {
      await db.prepare(`INSERT INTO user_site_scopes (id, user_id, client_id, site_id) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, site_id) DO NOTHING`).run(
        id("uss_"),
        targetUserId,
        ctx.clientId,
        sid,
      );
    }
  }

  await auditExtended({
    actorUserId: actor.id,
    action: "client_user_updated",
    entityType: "user",
    entityId: targetUserId,
    newValue: body,
  });

  return c.json({ ok: true });
});

// Account Settings & Preferences
clientFoundationRoutes.get("/settings", async (c) => {
  const user = c.get("user");
  const ctx = await resolveClientContext(c);
  if ("error" in ctx) return c.json({ error: ctx.error }, ctx.status);

  const prefs = await db
    .prepare(`SELECT * FROM client_notification_preferences WHERE user_id = ?`)
    .get(user.id) as Record<string, any> | undefined;

  return c.json({
    profile: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      phone: user.phone,
      role: user.role,
      locale: user.locale || "en",
    },
    preferences: prefs || {
      in_app: 1,
      email: 1,
      sms: 0,
      whatsapp: 0,
      billing_reminders: 1,
      service_updates: 1,
      attendance_summaries: 1,
      operational_alerts: 1,
      date_format: "dd/MM/yyyy",
      theme: "system",
    },
  });
});

clientFoundationRoutes.patch("/settings", async (c) => {
  const user = c.get("user");
  const ctx = await resolveClientContext(c);
  if ("error" in ctx) return c.json({ error: ctx.error }, ctx.status);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, any>;
  if (body.full_name || body.phone || body.locale) {
    await db.prepare(
      `UPDATE users SET
         full_name = COALESCE(?, full_name),
         phone = COALESCE(?, phone),
         locale = COALESCE(?, locale)
       WHERE id = ?`,
    ).run(body.full_name?.trim() || null, body.phone?.trim() || null, body.locale || null, user.id);
  }

  if (body.preferences) {
    const p = body.preferences;
    // Mandatory operational/security alerts cannot be completely disabled
    await db.prepare(
      `INSERT INTO client_notification_preferences (
         user_id, in_app, email, sms, whatsapp, billing_reminders, service_updates,
         attendance_summaries, operational_alerts, date_format, theme, updated_at
       ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         email = excluded.email,
         sms = excluded.sms,
         whatsapp = excluded.whatsapp,
         billing_reminders = excluded.billing_reminders,
         service_updates = excluded.service_updates,
         attendance_summaries = excluded.attendance_summaries,
         operational_alerts = 1,
         date_format = excluded.date_format,
         theme = excluded.theme,
         updated_at = excluded.updated_at`,
    ).run(
      user.id,
      p.email ? 1 : 0,
      p.sms ? 1 : 0,
      p.whatsapp ? 1 : 0,
      p.billing_reminders ? 1 : 0,
      p.service_updates ? 1 : 0,
      p.attendance_summaries ? 1 : 0,
      p.date_format || "dd/MM/yyyy",
      p.theme || "system",
      nowIso(),
    );
  }

  return c.json({ ok: true });
});
