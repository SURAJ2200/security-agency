import { Hono } from "hono";
import {
  acceptInvitationSchema,
  changePasswordSchema,
  loginSchema,
  passwordResetConfirmSchema,
  profileUpdateSchema,
} from "@sentricore/shared";
import { randomBytes } from "node:crypto";
import { db, hashPassword, hashToken, id, nowIso, verifyPassword, type DbUser } from "../db/index.js";
import { getBearer, getRoleRecord, loadUserByToken, requireAuth } from "../middleware/auth.js";
import { audit, auditExtended, recordSecurityEvent } from "../services/audit.js";
import { computeEffectiveAccess } from "../services/rbac.js";

export const authRoutes = new Hono();

async function attachPermissions(user: Omit<DbUser, "password_hash">) {
  const roleRec = await getRoleRecord(user.role);
  const access = await computeEffectiveAccess(user.id);
  return {
    ...user,
    permissions: access?.adminPermissions ?? roleRec.permissions,
    scope: roleRec.scope,
    roles: access?.roles ?? [user.role],
    portalAccess: access?.portalAccess ?? "employee",
    employeeModules: access?.employeeModules ?? {},
    dashboardWidgets: access?.dashboardWidgets ?? [],
  };
}

authRoutes.post("/login", async (c) => {
  const body = loginSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const email = body.data.email.trim().toLowerCase();
  const user = (await db
    .prepare(`SELECT * FROM users WHERE email = ?`)
    .get(email)) as (DbUser & { failed_login_attempts?: number; locked_until?: string | null }) | undefined;

  if (!user) {
    await recordSecurityEvent({
      eventType: "login_failed",
      severity: "warning",
      details: { email, reason: "unknown_user" },
    });
    return c.json({ error: "Invalid credentials" }, 401);
  }

  if (user.is_active !== 1) {
    await recordSecurityEvent({
      organizationId: user.organization_id,
      userId: user.id,
      eventType: "login_blocked_suspended",
      severity: "warning",
      details: { email },
    });
    return c.json({ error: "Account is suspended. Contact your administrator." }, 403);
  }

  if (user.locked_until && user.locked_until > nowIso()) {
    return c.json({ error: "Account temporarily locked due to repeated failed logins." }, 423);
  }

  if (!verifyPassword(body.data.password, user.password_hash)) {
    const attempts = (user.failed_login_attempts ?? 0) + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 30 * 60_000).toISOString() : null;
    await db.prepare(`UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?`).run(
      attempts,
      lockedUntil,
      user.id,
    );
    await recordSecurityEvent({
      organizationId: user.organization_id,
      userId: user.id,
      eventType: lockedUntil ? "account_locked" : "login_failed",
      severity: lockedUntil ? "critical" : "warning",
      details: { email, attempts },
    });
    return c.json({ error: "Invalid credentials" }, 401);
  }

  await db.prepare(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?`,
  ).run(nowIso(), user.id);

  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();
  await db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
  ).run(id("ses_"), user.id, hashToken(token), expires);

  await auditExtended({
    actorUserId: user.id,
    action: "login",
    entityType: "session",
    entityId: user.id,
    organizationId: user.organization_id,
    branchId: user.branch_id,
  });
  await recordSecurityEvent({
    organizationId: user.organization_id,
    userId: user.id,
    eventType: "login_success",
    severity: "info",
    details: { role: user.role },
  });

  const { password_hash: _, ...safe } = user;
  return c.json({ token, expiresAt: expires, user: await attachPermissions(safe) });
});

authRoutes.post("/logout", requireAuth, async (c) => {
  const token = getBearer(c);
  const user = c.get("user");
  if (token) {
    await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(token));
  }
  await auditExtended({
    actorUserId: user.id,
    action: "logout",
    entityType: "session",
    entityId: user.id,
    organizationId: user.organization_id,
    branchId: user.branch_id,
  });
  return c.json({ ok: true });
});

authRoutes.get("/session", async (c) => {
  const token = getBearer(c);
  if (!token) return c.json({ user: null });
  const user = await loadUserByToken(token);
  if (!user) return c.json({ user: null });
  return c.json({ user: await attachPermissions(user) });
});

authRoutes.put("/profile", requireAuth, async (c) => {
  const user = c.get("user");
  const body = profileUpdateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  await db.prepare(
    `UPDATE users SET full_name = ?, phone = ?, locale = ?, updated_at = ? WHERE id = ?`,
  ).run(body.data.full_name, body.data.phone ?? null, body.data.locale, nowIso(), user.id);

  await auditExtended({
    actorUserId: user.id,
    action: "profile_updated",
    entityType: "user",
    entityId: user.id,
    organizationId: user.organization_id,
    branchId: user.branch_id,
    newValue: body.data,
  });

  const updated = (await db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id)) as DbUser;
  const { password_hash: _, ...safe } = updated;
  return c.json({ user: await attachPermissions(safe) });
});

authRoutes.post("/change-password", requireAuth, async (c) => {
  const user = c.get("user");
  const body = changePasswordSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const row = (await db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id)) as DbUser | undefined;
  if (!row || !verifyPassword(body.data.currentPassword, row.password_hash)) {
    return c.json({ error: "Current password is incorrect" }, 400);
  }

  await db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
    hashPassword(body.data.newPassword),
    nowIso(),
    user.id,
  );
  // Revoke other sessions
  const currentToken = getBearer(c);
  if (currentToken) {
    await db.prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`).run(
      user.id,
      hashToken(currentToken),
    );
  }

  await recordSecurityEvent({
    organizationId: user.organization_id,
    userId: user.id,
    eventType: "password_changed",
    severity: "info",
  });
  await auditExtended({
    actorUserId: user.id,
    action: "password_changed",
    entityType: "user",
    entityId: user.id,
    organizationId: user.organization_id,
    branchId: user.branch_id,
  });

  return c.json({ ok: true });
});

authRoutes.post("/password-reset-request", async (c) => {
  const payload = (await c.req.json().catch(() => ({}))) as { email?: string };
  const email = typeof payload.email === "string" ? payload.email.toLowerCase().trim() : "";
  if (email) {
    const user = (await db.prepare(`SELECT id, organization_id FROM users WHERE email = ? AND is_active = 1`).get(email)) as
      | { id: string; organization_id: string | null }
      | undefined;
    if (user) {
      const rawToken = randomBytes(24).toString("hex");
      const expiresAt = new Date(Date.now() + 1000 * 60 * 60).toISOString();
      await db.prepare(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
      ).run(id("prt_"), user.id, hashToken(rawToken), expiresAt);
      await recordSecurityEvent({
        organizationId: user.organization_id,
        userId: user.id,
        eventType: "password_reset_requested",
        severity: "info",
      });
    }
  }
  await audit(null, "password_reset_requested", "user", email || "unknown", { at: nowIso() });
  return c.json({
    ok: true,
    message: "If an account exists, a reset link would be emailed via the configured provider.",
  });
});

authRoutes.post("/password-reset-confirm", async (c) => {
  const body = passwordResetConfirmSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const tokenRow = (await db
    .prepare(
      `SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')`,
    )
    .get(hashToken(body.data.token))) as { id: string; user_id: string } | undefined;

  if (!tokenRow) {
    return c.json({ error: "Invalid or expired reset token" }, 400);
  }

  await db.transaction(async () => {
    await db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
      hashPassword(body.data.newPassword),
      nowIso(),
      tokenRow.user_id,
    );
    await db.prepare(`UPDATE password_reset_tokens SET used_at = ? WHERE id = ?`).run(nowIso(), tokenRow.id);
    await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(tokenRow.user_id);
  })();

  await recordSecurityEvent({
    userId: tokenRow.user_id,
    eventType: "password_reset_completed",
    severity: "info",
  });
  return c.json({ ok: true });
});

authRoutes.post("/accept-invitation", async (c) => {
  const body = acceptInvitationSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.flatten() }, 400);

  const inv = (await db
    .prepare(
      `SELECT * FROM user_invitations WHERE token_hash = ? AND status = 'pending' AND expires_at > datetime('now')`,
    )
    .get(hashToken(body.data.token))) as
    | {
        id: string;
        organization_id: string;
        branch_id: string | null;
        email: string;
        full_name: string;
        phone: string | null;
        role: string;
      }
    | undefined;

  if (!inv) {
    return c.json({ error: "Invalid or expired invitation" }, 400);
  }

  const existing = await db.prepare(`SELECT id FROM users WHERE email = ?`).get(inv.email.toLowerCase());
  if (existing) {
    return c.json({ error: "User already exists for this email" }, 409);
  }

  const userId = id("usr_");
  const fullName = body.data.full_name?.trim() || inv.full_name;
  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();

  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, phone, role, organization_id, branch_id, locale, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en', 1)`,
    ).run(
      userId,
      inv.email.toLowerCase(),
      hashPassword(body.data.password),
      fullName,
      inv.phone,
      inv.role,
      inv.organization_id,
      inv.branch_id,
    );
    await db.prepare(`UPDATE user_invitations SET status = 'accepted', accepted_at = ? WHERE id = ?`).run(
      nowIso(),
      inv.id,
    );
    await db.prepare(`INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`).run(
      id("ses_"),
      userId,
      hashToken(sessionToken),
      expires,
    );
  })();

  await auditExtended({
    actorUserId: userId,
    action: "invitation_accepted",
    entityType: "user",
    entityId: userId,
    organizationId: inv.organization_id,
    branchId: inv.branch_id,
  });

  const user = (await db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId)) as DbUser;
  const { password_hash: _, ...safe } = user;
  return c.json({ token: sessionToken, expiresAt: expires, user: await attachPermissions(safe) }, 201);
});
