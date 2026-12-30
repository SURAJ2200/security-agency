import { PORTAL_BY_ROLE, ROLE_LABELS, ROLES, type Role } from "@sentricore/shared";
import { randomBytes } from "node:crypto";
import { db, hashPassword, hashToken, id, nowIso, verifyPassword, type DbUser } from "../../db/index.js";
import { auditExtended } from "../audit.js";
import { assertBranchAccess } from "../../middleware/auth.js";
import { computeEffectiveAccess } from "../rbac.js";
import { emailService } from "./email-service.js";

export interface InvitationRow {
  id: string;
  organization_id: string;
  branch_id: string | null;
  email: string;
  full_name: string;
  phone: string | null;
  role: string;
  designation: string | null;
  client_id: string | null;
  employee_id: string | null;
  invited_by: string | null;
  invited_by_name: string | null;
  organization_name: string | null;
  accepted_user_id: string | null;
  token_hash: string;
  status: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  resent_count: number;
  last_sent_at: string | null;
  created_at: string;
}

export function resolveServerPortalDestination(role: string, portalAccess?: string | null): string {
  const effectivePortal =
    (PORTAL_BY_ROLE as Record<string, string>)[role] ?? portalAccess ?? "employee";
  if (effectivePortal === "admin") return "/app/admin/dashboard";
  if (effectivePortal === "client") return "/app/client/dashboard";
  if (effectivePortal === "supervisor") return "/app/supervisor/dashboard";
  if (effectivePortal === "applicant") return "/careers";
  return "/app/employee/dashboard";
}

function getRoleDisplayLabel(role: string): string {
  return (ROLE_LABELS as Record<string, string>)[role] || role;
}

export async function createAndSendInvitation(input: {
  actor: {
    id: string;
    full_name: string;
    role: string;
    organization_id: string | null;
    branch_id?: string | null;
  };
  email: string;
  fullName: string;
  phone?: string | null;
  role: string;
  designation?: string | null;
  branchId?: string | null;
  clientId?: string | null;
  employeeId?: string | null;
  allowExistingUser?: boolean;
}) {
  if (!ROLES.includes(input.role as Role)) {
    throw new Error("Invalid role for invitation");
  }
  if (input.role === "super_admin" && input.actor.role !== "super_admin") {
    const err = new Error("Privilege escalation prevented");
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  const orgId = input.actor.organization_id;
  if (!orgId) {
    throw new Error("Organization scope is required to create an invitation");
  }

  const branchId = input.branchId ?? input.actor.branch_id ?? null;
  if (branchId && !(await assertBranchAccess(input.actor as never, branchId))) {
    const err = new Error("Cross-branch invitation denied");
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  const email = input.email.trim().toLowerCase();
  const existingUser = (await db
    .prepare(`SELECT id, organization_id, is_demo FROM users WHERE LOWER(email) = ? LIMIT 1`)
    .get(email)) as { id: string; organization_id: string | null; is_demo: number } | undefined;

  if (existingUser && !input.allowExistingUser) {
    // Allow inviting existing user if not conflicting with another org, OR follow explicit opt-in
    if (existingUser.organization_id && existingUser.organization_id !== orgId) {
      const err = new Error("This email belongs to a different organization");
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }
  }

  const orgRow = (await db
    .prepare(`SELECT id, name FROM organizations WHERE id = ? LIMIT 1`)
    .get(orgId)) as { id: string; name: string } | undefined;
  const organizationName = orgRow?.name || "SentriCore";

  const rawToken = randomBytes(24).toString("hex");
  const invId = id("inv_");
  const expiresHours = 72;
  const expiresAtDate = new Date(Date.now() + 1000 * 60 * 60 * expiresHours);
  const expiresAt = expiresAtDate.toISOString();
  const now = nowIso();

  await db.transaction(async () => {
    // Supersede older pending invitations for same org + email so only latest token stays active
    await db
      .prepare(
        `UPDATE user_invitations
         SET status = 'revoked', revoked_at = ?, revoked_by = ?, revocation_reason = 'Superseded by new invitation', updated_at = ?
         WHERE organization_id = ? AND LOWER(email) = ? AND status = 'pending'`,
      )
      .run(now, input.actor.id, now, orgId, email);

    await db
      .prepare(
        `INSERT INTO user_invitations
         (id, organization_id, branch_id, email, full_name, phone, role, designation, client_id, employee_id,
          invited_by, invited_by_name, organization_name, token_hash, status, expires_at, resent_count, last_sent_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 0, ?, ?, ?)`,
      )
      .run(
        invId,
        orgId,
        branchId,
        email,
        input.fullName.trim(),
        input.phone?.trim() || null,
        input.role,
        input.designation?.trim() || getRoleDisplayLabel(input.role),
        input.clientId ?? null,
        input.employeeId ?? null,
        input.actor.id,
        input.actor.full_name,
        organizationName,
        hashToken(rawToken),
        expiresAt,
        now,
        now,
        now,
      );
  })();

  const appBaseUrl = await emailService.getAppBaseUrl(orgId);
  const acceptUrl = `${appBaseUrl}/accept-invitation?token=${rawToken}`;
  const expiresAtLabel = expiresAtDate.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  const emailResult = await emailService.sendTemplatedEmail({
    organizationId: orgId,
    userId: existingUser?.id ?? null,
    category: "user_invitation",
    templateKey: "user_invitation",
    to: email,
    recipientName: input.fullName.trim(),
    idempotencyKey: `invite:${invId}:initial`,
    createdBy: input.actor.id,
    dataScope: existingUser?.is_demo === 1 ? "test" : "production",
    metadata: {
      invitationId: invId,
      role: input.role,
    },
    variables: {
      recipientName: input.fullName.trim(),
      recipientEmail: email,
      inviterName: input.actor.full_name,
      organizationName,
      roleName: getRoleDisplayLabel(input.role),
      designation: input.designation?.trim() || getRoleDisplayLabel(input.role),
      acceptUrl,
      expiresInHours: String(expiresHours),
      expiresAtLabel: `${expiresAtLabel} IST`,
      securityNotice:
        "This invitation link is single-use and confidential. Do not forward this email. Employee onboarding checks remain enforced after login.",
    },
  });

  await auditExtended({
    actorUserId: input.actor.id,
    action: "user_invited",
    entityType: "user_invitation",
    entityId: invId,
    organizationId: orgId,
    branchId,
    newValue: { email, role: input.role, branchId, emailStatus: emailResult.status },
  });

  return {
    invitation: {
      id: invId,
      email,
      full_name: input.fullName.trim(),
      role: input.role,
      designation: input.designation?.trim() || getRoleDisplayLabel(input.role),
      organization_name: organizationName,
      invited_by_name: input.actor.full_name,
      status: "pending",
      expires_at: expiresAt,
      account_exists: Boolean(existingUser),
    },
    emailDelivery: {
      ok: emailResult.ok,
      status: emailResult.status,
      configured: emailResult.configured,
      message: emailResult.message,
      outboxId: emailResult.outboxId,
    },
    devInviteToken: process.env.NODE_ENV === "production" ? undefined : rawToken,
  };
}

export async function resendInvitation(input: {
  invitationId: string;
  actor: { id: string; full_name: string; organization_id: string | null };
}) {
  const orgId = input.actor.organization_id;
  if (!orgId) {
    throw new Error("Organization scope is required");
  }
  const inv = (await db
    .prepare(`SELECT * FROM user_invitations WHERE id = ? AND organization_id = ? LIMIT 1`)
    .get(input.invitationId, orgId)) as InvitationRow | undefined;

  if (!inv) {
    const err = new Error("Invitation not found");
    (err as Error & { statusCode?: number }).statusCode = 404;
    throw err;
  }
  if (inv.status !== "pending") {
    const err = new Error(`Only pending invitations can be resent (current status: ${inv.status})`);
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const rawToken = randomBytes(24).toString("hex");
  const expiresHours = 72;
  const expiresAtDate = new Date(Date.now() + 1000 * 60 * 60 * expiresHours);
  const expiresAt = expiresAtDate.toISOString();
  const now = nowIso();
  const nextCount = Number(inv.resent_count || 0) + 1;

  await db
    .prepare(
      `UPDATE user_invitations
       SET token_hash = ?, expires_at = ?, resent_count = ?, last_sent_at = ?, updated_at = ?
       WHERE id = ? AND status = 'pending'`,
    )
    .run(hashToken(rawToken), expiresAt, nextCount, now, now, inv.id);

  const appBaseUrl = await emailService.getAppBaseUrl(inv.organization_id);
  const acceptUrl = `${appBaseUrl}/accept-invitation?token=${rawToken}`;
  const expiresAtLabel = expiresAtDate.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  const emailResult = await emailService.sendTemplatedEmail({
    organizationId: inv.organization_id,
    category: "user_invitation",
    templateKey: "user_invitation",
    to: inv.email,
    recipientName: inv.full_name,
    idempotencyKey: `invite:${inv.id}:resend:${nextCount}`,
    createdBy: input.actor.id,
    metadata: { invitationId: inv.id, resendNumber: nextCount },
    variables: {
      recipientName: inv.full_name,
      recipientEmail: inv.email,
      inviterName: inv.invited_by_name || input.actor.full_name,
      organizationName: inv.organization_name || "SentriCore",
      roleName: getRoleDisplayLabel(inv.role),
      designation: inv.designation || getRoleDisplayLabel(inv.role),
      acceptUrl,
      expiresInHours: String(expiresHours),
      expiresAtLabel: `${expiresAtLabel} IST`,
      securityNotice:
        "This updated invitation supersedes earlier links and can only be accepted once.",
    },
  });

  await auditExtended({
    actorUserId: input.actor.id,
    action: "invitation_resent",
    entityType: "user_invitation",
    entityId: inv.id,
    organizationId: inv.organization_id,
    newValue: { resentCount: nextCount, emailStatus: emailResult.status },
  });

  return {
    ok: true,
    expiresAt,
    resentCount: nextCount,
    emailDelivery: {
      ok: emailResult.ok,
      status: emailResult.status,
      configured: emailResult.configured,
      message: emailResult.message,
    },
    devInviteToken: process.env.NODE_ENV === "production" ? undefined : rawToken,
  };
}

export async function inspectInvitationToken(rawToken: string) {
  const token = rawToken.trim();
  if (!token || token.length < 10) {
    return { valid: false, status: "invalid", message: "Invalid invitation link." };
  }

  const inv = (await db
    .prepare(
      `SELECT i.*, o.name AS org_name_live, u_inv.full_name AS inviter_live
       FROM user_invitations i
       LEFT JOIN organizations o ON o.id = i.organization_id
       LEFT JOIN users u_inv ON u_inv.id = i.invited_by
       WHERE i.token_hash = ?
       LIMIT 1`,
    )
    .get(hashToken(token))) as
    | (InvitationRow & { org_name_live?: string | null; inviter_live?: string | null })
    | undefined;

  if (!inv) {
    return { valid: false, status: "invalid", message: "Invitation not found or link is invalid." };
  }

  const now = nowIso();
  if (inv.status === "accepted") {
    return { valid: false, status: "accepted", message: "This invitation has already been accepted." };
  }
  if (inv.status === "revoked") {
    return { valid: false, status: "revoked", message: "This invitation has been revoked by an administrator." };
  }
  if (inv.status === "expired" || inv.expires_at <= now) {
    if (inv.status === "pending") {
      await db
        .prepare(`UPDATE user_invitations SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'`)
        .run(now, inv.id);
    }
    return { valid: false, status: "expired", message: "This invitation has expired. Ask your administrator to resend it." };
  }

  const existingUser = (await db
    .prepare(`SELECT id, full_name, organization_id FROM users WHERE LOWER(email) = ? LIMIT 1`)
    .get(inv.email.toLowerCase())) as { id: string; full_name: string; organization_id: string | null } | undefined;

  return {
    valid: true,
    status: "pending",
    invitation: {
      id: inv.id,
      email: inv.email,
      fullName: inv.full_name,
      role: inv.role,
      roleLabel: getRoleDisplayLabel(inv.role),
      designation: inv.designation || getRoleDisplayLabel(inv.role),
      organizationName: inv.organization_name || inv.org_name_live || "SentriCore",
      inviterName: inv.invited_by_name || inv.inviter_live || "Administrator",
      expiresAt: inv.expires_at,
      accountExists: Boolean(existingUser),
      crossOrgConflict: Boolean(
        existingUser?.organization_id && existingUser.organization_id !== inv.organization_id,
      ),
    },
  };
}

export async function acceptInvitationForNewAccount(input: {
  token: string;
  password: string;
  fullName?: string;
}) {
  const now = nowIso();
  const tokenHash = hashToken(input.token.trim());
  const sessionToken = randomBytes(32).toString("hex");
  const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();

  const result = await db.transaction(async () => {
    const inv = (await db
      .prepare(
        `SELECT * FROM user_invitations WHERE token_hash = ? FOR UPDATE`,
      )
      .get(tokenHash)) as InvitationRow | undefined;

    if (!inv || inv.status !== "pending" || inv.expires_at <= now) {
      const err = new Error("Invalid, used, revoked, or expired invitation");
      (err as Error & { statusCode?: number }).statusCode = 400;
      throw err;
    }

    if (!ROLES.includes(inv.role as Role)) {
      const err = new Error("Invitation references an invalid role");
      (err as Error & { statusCode?: number }).statusCode = 400;
      throw err;
    }

    const existing = await db
      .prepare(`SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`)
      .get(inv.email.toLowerCase());
    if (existing) {
      const err = new Error("An account already exists for this email. Please sign in to accept.");
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const userId = id("usr_");
    const portalAccess = (PORTAL_BY_ROLE as Record<string, string>)[inv.role] ?? "employee";
    const resolvedFullName = input.fullName?.trim() || inv.full_name;

    await db
      .prepare(
        `INSERT INTO users
         (id, email, password_hash, full_name, phone, role, portal_access, organization_id, branch_id,
          client_id, employee_id, locale, is_active, email_verified, email_verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en', 1, 1, ?)`,
      )
      .run(
        userId,
        inv.email.toLowerCase(),
        hashPassword(input.password),
        resolvedFullName,
        inv.phone,
        inv.role,
        portalAccess,
        inv.organization_id,
        inv.branch_id,
        inv.client_id,
        inv.employee_id,
        now,
      );

    await db
      .prepare(
        `INSERT INTO user_roles (id, user_id, role_code, is_primary, assigned_by)
         VALUES (?, ?, ?, 1, ?)
         ON CONFLICT (user_id, role_code) DO NOTHING`,
      )
      .run(id("ur_"), userId, inv.role, inv.invited_by);

    await db
      .prepare(
        `UPDATE user_invitations
         SET status = 'accepted', accepted_at = ?, accepted_user_id = ?, updated_at = ?
         WHERE id = ? AND status = 'pending'`,
      )
      .run(now, userId, now, inv.id);

    await db
      .prepare(`INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`)
      .run(id("ses_"), userId, hashToken(sessionToken), sessionExpires);

    return { userId, inv };
  })();

  await auditExtended({
    actorUserId: result.userId,
    action: "invitation_accepted",
    entityType: "user_invitation",
    entityId: result.inv.id,
    organizationId: result.inv.organization_id,
    branchId: result.inv.branch_id,
    newValue: { mode: "new_account", role: result.inv.role },
  });

  const user = (await db.prepare(`SELECT * FROM users WHERE id = ?`).get(result.userId)) as DbUser;
  const access = await computeEffectiveAccess(user.id);
  const redirectTo = resolveServerPortalDestination(user.role, access?.portalAccess ?? user.portal_access);

  return {
    token: sessionToken,
    expiresAt: sessionExpires,
    user,
    redirectTo,
  };
}

export async function acceptInvitationForExistingAccount(input: {
  token: string;
  password?: string;
  authenticatedUser?: { id: string; email: string } | null;
}) {
  const now = nowIso();
  const tokenHash = hashToken(input.token.trim());
  const sessionToken = randomBytes(32).toString("hex");
  const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();

  const result = await db.transaction(async () => {
    const inv = (await db
      .prepare(`SELECT * FROM user_invitations WHERE token_hash = ? FOR UPDATE`)
      .get(tokenHash)) as InvitationRow | undefined;

    if (!inv || inv.status !== "pending" || inv.expires_at <= now) {
      const err = new Error("Invalid, used, revoked, or expired invitation");
      (err as Error & { statusCode?: number }).statusCode = 400;
      throw err;
    }

    const user = (await db
      .prepare(`SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1`)
      .get(inv.email.toLowerCase())) as DbUser | undefined;

    if (!user || Number(user.is_active) !== 1) {
      const err = new Error("Account not found or inactive");
      (err as Error & { statusCode?: number }).statusCode = 404;
      throw err;
    }

    if (user.organization_id && user.organization_id !== inv.organization_id) {
      const err = new Error("Account belongs to a different organization and cannot accept this invitation");
      (err as Error & { statusCode?: number }).statusCode = 403;
      throw err;
    }

    const sessionMatches =
      input.authenticatedUser &&
      input.authenticatedUser.email.toLowerCase() === inv.email.toLowerCase();

    if (!sessionMatches) {
      if (!input.password || !verifyPassword(input.password, user.password_hash)) {
        const err = new Error("Invalid password for existing account");
        (err as Error & { statusCode?: number }).statusCode = 401;
        throw err;
      }
    }

    const nextPortal = (PORTAL_BY_ROLE as Record<string, string>)[inv.role] ?? user.portal_access;

    await db
      .prepare(
        `UPDATE users
         SET organization_id = COALESCE(organization_id, ?),
             branch_id = COALESCE(?, branch_id),
             client_id = COALESCE(?, client_id),
             employee_id = COALESCE(?, employee_id),
             role = ?,
             portal_access = ?,
             email_verified = 1,
             email_verified_at = COALESCE(email_verified_at, ?),
             updated_at = ?
         WHERE id = ?`,
      )
      .run(
        inv.organization_id,
        inv.branch_id,
        inv.client_id,
        inv.employee_id,
        inv.role,
        nextPortal,
        now,
        now,
        user.id,
      );

    await db
      .prepare(
        `INSERT INTO user_roles (id, user_id, role_code, is_primary, assigned_by)
         VALUES (?, ?, ?, 1, ?)
         ON CONFLICT (user_id, role_code) DO NOTHING`,
      )
      .run(id("ur_"), user.id, inv.role, inv.invited_by);

    await db
      .prepare(
        `UPDATE user_invitations
         SET status = 'accepted', accepted_at = ?, accepted_user_id = ?, updated_at = ?
         WHERE id = ? AND status = 'pending'`,
      )
      .run(now, user.id, now, inv.id);

    await db
      .prepare(`INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`)
      .run(id("ses_"), user.id, hashToken(sessionToken), sessionExpires);

    return { userId: user.id, inv };
  })();

  await auditExtended({
    actorUserId: result.userId,
    action: "invitation_accepted",
    entityType: "user_invitation",
    entityId: result.inv.id,
    organizationId: result.inv.organization_id,
    branchId: result.inv.branch_id,
    newValue: { mode: "existing_account", role: result.inv.role },
  });

  const user = (await db.prepare(`SELECT * FROM users WHERE id = ?`).get(result.userId)) as DbUser;
  const access = await computeEffectiveAccess(user.id);
  const redirectTo = resolveServerPortalDestination(user.role, access?.portalAccess ?? user.portal_access);

  return {
    token: sessionToken,
    expiresAt: sessionExpires,
    user,
    redirectTo,
  };
}
