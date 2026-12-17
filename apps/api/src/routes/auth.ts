import { Hono } from "hono";
import {
  acceptInvitationSchema,
  bootstrapAdminSchema,
  changePasswordSchema,
  loginSchema,
  passwordResetConfirmSchema,
  profileUpdateSchema,
  signupSchema,
} from "@sentricore/shared";
import { randomBytes } from "node:crypto";
import { db, hashPassword, hashToken, id, nowIso, verifyPassword, type DbUser } from "../db/index.js";
import { getBearer, getRoleRecord, loadUserByToken, requireAuth } from "../middleware/auth.js";
import { audit, auditExtended, recordSecurityEvent } from "../services/audit.js";
import { allocateEmployeeDisplayCode } from "../services/display-id.js";
import { computeEffectiveAccess, ensureDefaultRbacRoles } from "../services/rbac.js";

export const authRoutes = new Hono();

const BOOTSTRAP_LOCK_KEY = 94827101;

const SIGNUP_ROLE_MAP = {
  employee: { role: "security_guard", portalAccess: "employee" },
  supervisor: { role: "field_supervisor", portalAccess: "supervisor" },
  client: { role: "client_org_admin", portalAccess: "client" },
} as const;

function isVerificationBypassEnabled(): boolean {
  return process.env.AUTH_SKIP_EMAIL_VERIFICATION === "true";
}

function isSetupEnabled(): boolean {
  return process.env.INITIAL_SETUP_ENABLED === "true";
}

async function isSetupCompleted(): Promise<boolean> {
  const marker = await db.prepare(
    "SELECT key FROM system_settings WHERE key = ?"
  ).get("installation.completed");

  if (marker) return true;

  const row = (await db.prepare(
    "SELECT COUNT(*) as c FROM users WHERE role = 'super_admin'"
  ).get()) as { c: number };

  return Number(row.c) > 0;
}

class HttpFlowError extends Error {
  status: 400 | 403 | 409 | 503;
  constructor(status: 400 | 403 | 409 | 503, message: string) {
    super(message);
    this.status = status;
  }
}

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

authRoutes.get("/setup-status", async (c) => {
  c.header("Cache-Control", "no-store");

  return c.json({
    setupRequired: !(await isSetupCompleted()),
    setupEnabled: isSetupEnabled(),
  });
});

authRoutes.post("/setup-admin", async (c) => {
  if (await isSetupCompleted()) {
    return c.json({ error: "Initial setup already completed." }, 409);
  }

  if (!isSetupEnabled()) {
    return c.json({ error: "Initial setup is disabled." }, 403);
  }

  const parsed = bootstrapAdminSchema.safeParse(
    await c.req.json().catch(() => ({}))
  );

  if (!parsed.success) {
    return c.json({ error: parsed.error.flatten() }, 400);
  }

  const d = parsed.data;

  const email = d.email.trim().toLowerCase();
  const userId = id("usr_");
  const now = nowIso();

  try {
    await db.transaction(async () => {
      // Transaction-scoped advisory lock prevents concurrent requests creating multiple initial Super Admins
      await db.prepare(`SELECT pg_advisory_xact_lock(${BOOTSTRAP_LOCK_KEY})`).get();

      if (await isSetupCompleted()) {
        throw new HttpFlowError(
          409,
          "Initial Super Admin setup has already been completed."
        );
      }

      const existingEmail = await db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
      if (existingEmail) {
        throw new HttpFlowError(409, "A user with this email already exists.");
      }

      await ensureDefaultRbacRoles();

      let org = (await db.prepare(`SELECT id FROM organizations LIMIT 1`).get()) as { id: string } | undefined;
      let orgId = org?.id;
      if (!orgId) {
        orgId = id("org_");
        await db.prepare(
          `INSERT INTO organizations (
             id, name, legal_name, display_name, tagline, email, phone,
             city, state, financial_year, currency, timezone, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-27', 'INR', 'Asia/Kolkata', ?)`,
        ).run(
          orgId,
          d.organizationName,
          d.legalName?.trim() || d.organizationName,
          d.organizationName,
          "Smarter Security. Stronger Protection.",
          email,
          d.phone,
          d.branchCity,
          d.branchState,
          now,
        );
      }

      let branch = (await db
        .prepare(`SELECT id FROM branches WHERE organization_id = ? LIMIT 1`)
        .get(orgId)) as { id: string } | undefined;
      let branchId = branch?.id;
      if (!branchId) {
        branchId = id("br_");
        await db.prepare(
          `INSERT INTO branches (id, organization_id, code, name, city, state, phone, email, status)
           VALUES (?, ?, 'HQ-01', ?, ?, ?, ?, ?, 'active')`,
        ).run(branchId, orgId, d.branchName, d.branchCity, d.branchState, d.phone, email);
      }

      const baseSettings: Record<string, unknown> = {
        "system.config": {
          company_timezone: "Asia/Kolkata",
          currency: "INR",
          default_language: "en",
          date_format: "DD/MM/YYYY",
          financial_year_start_month: 4,
          invoice_prefix: "SC-INV-",
          quotation_prefix: "SC-QT-",
          employee_prefix: "SC-EMP-",
          max_upload_mb: 10,
          attendance_geofence_default_m: 150,
          attendance_grace_minutes: 15,
          require_maker_checker_payroll: true,
          require_maker_checker_finance: true,
        },
        "security.policy": {
          enforce_mfa_admins: false,
          session_timeout_minutes: 720,
          password_min_length: 8,
          max_failed_logins: 5,
          lockout_minutes: 30,
        },
        branding: {
          name: d.organizationName,
          legalName: d.legalName?.trim() || d.organizationName,
          tagline: "Smarter Security. Stronger Protection.",
          email,
          phone: d.phone,
          demoMode: false,
        },
      };

      for (const [k, v] of Object.entries(baseSettings)) {
        await db.prepare(
          `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING`,
        ).run(k, JSON.stringify(v), now);
      }

      const ltCount = (await db
        .prepare(`SELECT COUNT(*) as c FROM leave_types WHERE organization_id = ?`)
        .get(orgId)) as { c: number };
      if (ltCount.c === 0) {
        await db.prepare(
          `INSERT INTO leave_types (id, organization_id, name, code, paid, annual_allowance) VALUES (?, ?, 'Casual Leave', 'CL', 1, 12)`,
        ).run(id("lt_"), orgId);
        await db.prepare(
          `INSERT INTO leave_types (id, organization_id, name, code, paid, annual_allowance) VALUES (?, ?, 'Sick Leave', 'SL', 1, 8)`,
        ).run(id("lt_"), orgId);
        await db.prepare(
          `INSERT INTO leave_types (id, organization_id, name, code, paid, annual_allowance) VALUES (?, ?, 'Earned Leave', 'EL', 1, 15)`,
        ).run(id("lt_"), orgId);
      }

      const deptCount = (await db
        .prepare(`SELECT COUNT(*) as c FROM departments WHERE organization_id = ?`)
        .get(orgId)) as { c: number };
      if (deptCount.c === 0) {
        const opsDeptId = id("dept_");
        const hrDeptId = id("dept_");
        const finDeptId = id("dept_");
        const salesDeptId = id("dept_");
        for (const dept of [
          [opsDeptId, "OPS", "Field Operations", "Guarding, patrol and site supervision"],
          [hrDeptId, "HR", "Human Resources", "Recruitment, onboarding, verification and leave"],
          [finDeptId, "FIN", "Finance & Payroll", "Billing, collections, payroll and compliance"],
          [salesDeptId, "SLS", "Sales & Client Relations", "Lead acquisition, surveys and contracts"],
        ]) {
          await db.prepare(
            `INSERT INTO departments (id, organization_id, branch_id, code, name, description, status)
             VALUES (?, ?, ?, ?, ?, ?, 'active')`,
          ).run(dept[0], orgId, branchId, dept[1], dept[2], dept[3]);
        }
        for (const des of [
          ["SG", "Security Guard", "L1"],
          ["HG", "Head Guard", "L2"],
          ["FS", "Field Supervisor", "L3"],
          ["SO", "Security Officer", "L4"],
          ["OM", "Operations Manager", "L5"],
        ]) {
          await db.prepare(
            `INSERT INTO designations (id, organization_id, department_id, code, name, grade, status)
             VALUES (?, ?, ?, ?, ?, ?, 'active')`,
          ).run(id("des_"), orgId, opsDeptId, des[0], des[1], des[2]);
        }
      }

      await db.prepare(
        `INSERT INTO users (
           id, email, password_hash, full_name, phone, role, organization_id, branch_id,
           portal_access, locale, is_active, is_demo, email_verified, email_verified_at
         ) VALUES (?, ?, ?, ?, ?, 'super_admin', ?, ?, 'admin', 'en', 1, 0, 1, ?)`,
      ).run(userId, email, hashPassword(d.password), d.fullName, d.phone, orgId, branchId, now);

      await db.prepare(
        `INSERT INTO user_roles (id, user_id, role_code, is_primary, assigned_by)
         VALUES (?, ?, 'super_admin', 1, ?) ON CONFLICT (user_id, role_code) DO NOTHING`,
      ).run(id("ur_"), userId, userId);



      await db.prepare(
        `INSERT INTO system_settings (key, value, updated_at)
         VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING`
      ).run("installation.completed", "true", now);

      await auditExtended({
        actorUserId: userId,
        action: "setup_admin_completed",
        entityType: "organization",
        entityId: orgId,
        organizationId: orgId,
        branchId,
        newValue: { email, organizationName: d.organizationName, branchName: d.branchName },
      });

      await recordSecurityEvent({
        organizationId: orgId,
        userId,
        eventType: "setup_admin_completed",
        severity: "info",
        details: { email },
      });
    })();
  } catch (err) {
    if (err instanceof HttpFlowError) {
      return c.json({ error: err.message }, err.status);
    }
    throw err;
  }

  return c.json({ ok: true, setupCompleted: true }, 201);
});

authRoutes.post("/signup", async (c) => {
  const parsed = signupSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  const email = d.email.trim().toLowerCase();
  const existing = await db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) {
    return c.json({ error: "An account with this email address already exists." }, 409);
  }

  const mapped = SIGNUP_ROLE_MAP[d.accountType];
  const skipVerification = isVerificationBypassEnabled();
  const userId = id("usr_");
  const now = nowIso();
  const sessionToken = skipVerification ? randomBytes(32).toString("hex") : null;
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();

  await db.transaction(async () => {
    const org = (await db.prepare(`SELECT id FROM organizations LIMIT 1`).get()) as { id: string } | undefined;

    await db.prepare(
      `INSERT INTO users (
         id, email, password_hash, full_name, phone, role, organization_id,
         portal_access, locale, is_active, is_demo, email_verified, email_verified_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en', 1, 0, ?, ?)`,
    ).run(
      userId,
      email,
      hashPassword(d.password),
      d.fullName,
      d.phone,
      mapped.role,
      org?.id ?? null,
      mapped.portalAccess,
      skipVerification ? 1 : 0,
      skipVerification ? now : null,
    );

    await db.prepare(
      `INSERT INTO user_roles (id, user_id, role_code, is_primary, assigned_by)
       VALUES (?, ?, ?, 1, ?) ON CONFLICT (user_id, role_code) DO NOTHING`,
    ).run(id("ur_"), userId, mapped.role, userId);


    // Create a linked HR profile for workforce registrations.
    // Registration alone does not establish employment eligibility.
    if (
      mapped.role === "security_guard" ||
      mapped.role === "field_supervisor"
    ) {
      if (!org?.id) {
        throw new Error("Employee registration requires an organization");
      }

      const employeeId = id("emp_");
      const designation = mapped.role === "security_guard"
        ? "Security Guard"
        : "Field Supervisor";
      const employeeCode = await allocateEmployeeDisplayCode(designation, mapped.role);

      await db.prepare(
        `INSERT INTO employees (
          id, organization_id, user_id,
          employee_code, full_name, designation,
          phone, email, status,
          verification_status, training_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        employeeId,
        org.id,
        userId,
        employeeCode,
        d.fullName,
        designation,
        d.phone,
        email,
        "draft",
        "pending",
        "pending"
      );

      await db.prepare(
        `INSERT INTO employee_private_details (employee_id)
         VALUES (?)`
      ).run(employeeId);

      await db.prepare(
        `UPDATE users SET employee_id = ?
         WHERE id = ? AND employee_id IS NULL`
      ).run(employeeId, userId);

      await auditExtended({
        actorUserId: userId,
        action: "employee_profile_created_on_signup",
        entityType: "employee",
        entityId: employeeId,
        organizationId: org.id,
        newValue: {
          employeeCode,
          designation,
          status: "draft"
        }
      });
    }

    if (sessionToken) {
      await db.prepare(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
      ).run(id("ses_"), userId, hashToken(sessionToken), expires);
    }

    await auditExtended({
      actorUserId: userId,
      action: "public_signup",
      entityType: "user",
      entityId: userId,
      organizationId: org?.id ?? null,
      newValue: { email, accountType: d.accountType, role: mapped.role, emailVerified: skipVerification },
    });

    await recordSecurityEvent({
      organizationId: org?.id ?? null,
      userId,
      eventType: "user_registered",
      severity: "info",
      details: { accountType: d.accountType, role: mapped.role, verificationBypassed: skipVerification },
    });
  })();

  if (!sessionToken) {
    return c.json(
      {
        requiresVerification: true,
        message: "Account registered. Email verification is required before signing in.",
        user: {
          id: userId,
          email,
          full_name: d.fullName,
          role: mapped.role,
          portalAccess: mapped.portalAccess,
        },
      },
      201,
    );
  }

  const created = (await db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId)) as DbUser;
  const { password_hash: _, ...safe } = created;
  return c.json(
    {
      requiresVerification: false,
      token: sessionToken,
      expiresAt: expires,
      user: await attachPermissions(safe),
    },
    201,
  );
});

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
    return c.json({ error: "Invalid email or password" }, 401);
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
    return c.json({ error: "Invalid email or password" }, 401);
  }

  if (!isVerificationBypassEnabled() && user.email_verified === 0) {
    await recordSecurityEvent({
      organizationId: user.organization_id,
      userId: user.id,
      eventType: "login_blocked_unverified",
      severity: "warning",
      details: { email },
    });
    return c.json({ error: "Email verification is required before signing in." }, 403);
  }

  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();

  await db.prepare(`
    WITH updated_user AS (
      UPDATE users
      SET failed_login_attempts = 0,
          locked_until = NULL,
          last_login_at = ?
      WHERE id = ?
      RETURNING id
    )
    INSERT INTO sessions (id, user_id, token_hash, expires_at)
    SELECT ?, id, ?, ? FROM updated_user
  `).run(
    nowIso(), user.id,
    id("ses_"), hashToken(token), expires
  );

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
    const user = (await db
      .prepare(`SELECT id, organization_id FROM users WHERE email = ? AND is_active = 1`)
      .get(email)) as { id: string; organization_id: string | null } | undefined;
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
  const now = nowIso();

  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, phone, role, organization_id, branch_id, locale, is_active, email_verified, email_verified_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en', 1, 1, ?)`,
    ).run(
      userId,
      inv.email.toLowerCase(),
      hashPassword(body.data.password),
      fullName,
      inv.phone,
      inv.role,
      inv.organization_id,
      inv.branch_id,
      now,
    );
    await db.prepare(`UPDATE user_invitations SET status = 'accepted', accepted_at = ? WHERE id = ?`).run(
      now,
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
