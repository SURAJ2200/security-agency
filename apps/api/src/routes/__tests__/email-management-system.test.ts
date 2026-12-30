import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailProviderAdapter, SendEmailRequest, SendEmailResponse } from "../../services/email/providers/email-provider.js";

const windows = process.platform === "win32";
const PG_BIN = process.env.PG_BIN || (windows ? "C:/Program Files/PostgreSQL/17/bin" : "/usr/lib/postgresql/12/bin");
const pgTool = (name: string) => resolve(PG_BIN, name + (windows ? ".exe" : ""));
const HAS_LOCAL_PG_BIN = ["initdb", "pg_ctl", "createdb"].every((name) => existsSync(pgTool(name)));
const PG_PORT = 55449;
let PG_DIR: string;

process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = String(PG_PORT);
process.env.DB_NAME = "sentricore_email_mgmt_test";
process.env.DB_USER = "postgres";
process.env.DB_PASSWORD = "";
process.env.SENTRICORE_DB_INIT_MODE = "external";
process.env.JWT_SECRET = "vitest-email-jwt-secret";
process.env.EMAIL_WEBHOOK_SECRET = "whsec_dml0ZXN0LXNlY3JldC1rZXktMTIzNDU2";
process.env.APP_BASE_URL = "https://portal.sentricore.local";

let app: typeof import("../../app.js").app;
let pool: typeof import("../../db/index.js").pool;
let emailService: typeof import("../../services/email/email-service.js").emailService;
let ResendProvider: typeof import("../../services/email/providers/resend-provider.js").ResendProvider;
let GmailSmtpProvider: typeof import("../../services/email/providers/gmail-smtp-provider.js").GmailSmtpProvider;
let verifyResendWebhookSignature: typeof import("../../services/email/providers/resend-provider.js").verifyResendWebhookSignature;
let hashPasswordFn: typeof import("../../db/index.js").hashPassword;

const capturedEmails: Array<SendEmailRequest & { messageId: string }> = [];
let mockFailNext = false;

class MockEmailProvider implements EmailProviderAdapter {
  readonly name = "resend";
  isConfigured() {
    return true;
  }
  getConfigurationStatus(overrides?: Record<string, unknown>) {
    return {
      provider: "resend",
      configured: true,
      enabled: true,
      status: "ready" as const,
      missing: [],
      fromEmail: (overrides?.fromEmail as string) || "noreply@sentricore.local",
      fromName: (overrides?.fromName as string) || "RajCommando Test",
      replyToEmail: (overrides?.replyToEmail as string) || "support@sentricore.local",
      domainVerificationStatus: "verified",
      appBaseUrl: "https://portal.sentricore.local",
      webhookConfigured: true,
    };
  }
  async send(request: SendEmailRequest): Promise<SendEmailResponse> {
    if (mockFailNext) {
      mockFailNext = false;
      return {
        ok: false,
        status: "failed",
        provider: "resend",
        httpStatus: 503,
        error: "Simulated transient Resend outage",
        retryable: true,
      };
    }
    const messageId = `re_msg_${capturedEmails.length + 1}`;
    capturedEmails.push({ ...request, messageId });
    return {
      ok: true,
      status: "sent",
      provider: "resend",
      providerMessageId: messageId,
      httpStatus: 200,
    };
  }
}

const SA_TOKEN = "email-sa-token";
const HR_TOKEN = "email-hr-token";
const SUP_TOKEN = "email-sup-token";
const CLIENT_TOKEN = "email-client-token";
const ORG2_ADMIN_TOKEN = "email-org2-token";

function auth(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function sha(t: string) {
  return createHash("sha256").update(t).digest("hex");
}

function extractUrls(text: string): string[] {
  return text.match(/https?:\/\/[^\s"<]+/g) || [];
}

function extractSixDigitOtp(text: string): string | null {
  const m = text.match(/\b(\d{6})\b/);
  return m ? m[1] : null;
}

describe.skipIf(!HAS_LOCAL_PG_BIN)("Centralized Email Management & Site Updates (Real PostgreSQL)", () => {
  beforeAll(async () => {
    PG_DIR = mkdtempSync(resolve(tmpdir(), "vitest_sc_email_"));
    execFileSync(pgTool("initdb"), ["-D", `${PG_DIR}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8"], {
      stdio: "ignore",
    });
    execFileSync(
      pgTool("pg_ctl"),
      ["-D", `${PG_DIR}/data`, "-l", `${PG_DIR}/logfile`, "-o", `-p ${PG_PORT} -h 127.0.0.1${windows ? "" : " -k " + PG_DIR}`, "start"],
      { stdio: "ignore" },
    );
    execFileSync(pgTool("createdb"), ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_email_mgmt_test"], {
      stdio: "ignore",
    });

    const dbMod = await import("../../db/index.js");
    pool = dbMod.pool;
    hashPasswordFn = dbMod.hashPassword;

    const schemaDir = resolve(process.cwd(), "src/db/schema");
    const { modules } = JSON.parse(readFileSync(resolve(schemaDir, "modules.json"), "utf8")) as { modules: string[] };
    for (const modName of modules) {
      await pool.query(readFileSync(resolve(schemaDir, modName), "utf8"));
    }
    await dbMod.markDatabasePrepared();

    const { ensureDefaultRbacRoles } = await import("../../services/rbac.js");
    await ensureDefaultRbacRoles();

    app = (await import("../../app.js")).app;
    emailService = (await import("../../services/email/email-service.js")).emailService;
    const rp = await import("../../services/email/providers/resend-provider.js");
    ResendProvider = rp.ResendProvider;
    GmailSmtpProvider = (await import("../../services/email/providers/gmail-smtp-provider.js")).GmailSmtpProvider;
    verifyResendWebhookSignature = rp.verifyResendWebhookSignature;

    const pw = hashPasswordFn("Initial@123");

    await pool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_1', 'RajCommando Org 1'), ('org_2', 'Other Security Org 2');
      INSERT INTO branches (id, organization_id, name, code, city, state, status)
      VALUES ('br_1', 'org_1', 'Delhi HQ', 'BR-1', 'Noida', 'UP', 'active');

      INSERT INTO users (id, email, password_hash, full_name, role, portal_access, organization_id, branch_id, is_active, email_verified, is_demo)
      VALUES
        ('usr_sa', 'sa@org1.local', '${pw}', 'Asha SuperAdmin', 'super_admin', 'admin', 'org_1', 'br_1', 1, 1, 0),
        ('usr_hr', 'hr@org1.local', '${pw}', 'Priya HR', 'hr_manager', 'admin', 'org_1', 'br_1', 1, 1, 0),
        ('usr_sup', 'sup@org1.local', '${pw}', 'Rajesh Supervisor', 'field_supervisor', 'supervisor', 'org_1', 'br_1', 1, 0, 0),
        ('usr_cli', 'client@org1.local', '${pw}', 'Client Manager', 'client_org_admin', 'client', 'org_1', NULL, 1, 1, 0),
        ('usr_org2', 'admin@org2.local', '${pw}', 'Org2 Admin', 'super_admin', 'admin', 'org_2', NULL, 1, 1, 0);

      INSERT INTO sessions (id, user_id, token_hash, expires_at)
      VALUES
        ('ses_sa', 'usr_sa', '${sha(SA_TOKEN)}', '2099-01-01T00:00:00.000Z'),
        ('ses_hr', 'usr_hr', '${sha(HR_TOKEN)}', '2099-01-01T00:00:00.000Z'),
        ('ses_sup', 'usr_sup', '${sha(SUP_TOKEN)}', '2099-01-01T00:00:00.000Z'),
        ('ses_cli', 'usr_cli', '${sha(CLIENT_TOKEN)}', '2099-01-01T00:00:00.000Z'),
        ('ses_org2', 'usr_org2', '${sha(ORG2_ADMIN_TOKEN)}', '2099-01-01T00:00:00.000Z');
    `);
  }, 60000);

  beforeEach(() => {
    capturedEmails.length = 0;
    mockFailNext = false;
    emailService.setProvider(new MockEmailProvider());
  });

  afterAll(async () => {
    emailService?.setProvider(null);
    if (pool) await pool.end();
    if (PG_DIR) {
      execFileSync(pgTool("pg_ctl"), ["-D", `${PG_DIR}/data`, "stop", "-m", "immediate"], { stdio: "ignore" });
      rmSync(PG_DIR, { recursive: true, force: true });
    }
  });

  it("reports honest unconfigured provider status and never fakes sent emails when credentials are missing", async () => {
    emailService.setProvider(new ResendProvider({ apiKey: "", fromEmail: "" }));

    const overviewRes = await app.request("/api/email/admin/overview", {
      headers: auth(SA_TOKEN),
    });
    expect(overviewRes.status).toBe(200);
    const overview = await overviewRes.json();
    expect(overview.provider.configured).toBe(false);
    expect(overview.provider.status).toBe("unconfigured");
    expect(overview.provider.missing).toEqual(["RESEND_API_KEY", "EMAIL_FROM"]);

    const res = await emailService.sendTemplatedEmail({
      organizationId: "org_1",
      category: "test",
      templateKey: "email_verification",
      to: "unconf@org1.local",
      variables: {
        recipientName: "Unconf",
        recipientEmail: "unconf@org1.local",
        verificationUrl: "https://portal.sentricore.local/verify-email?token=abc",
        resendUrl: "https://portal.sentricore.local/verify-email",
        expiresInMinutes: "60",
        securityNotice: "Notice",
      },
    });
    expect(res.ok).toBe(false);
    expect(res.configured).toBe(false);
    expect(res.status).toBe("unconfigured");
  });

  it("uses Resend provider with mocked fetch and verifies Svix webhook signature updates", async () => {
    let calledUrl = "";
    const mockedFetch: typeof fetch = async (input) => {
      calledUrl = String(input);
      return new Response(JSON.stringify({ id: "re_mock_webhook_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    emailService.setProvider(
      new ResendProvider({
        apiKey: "re_test_secret_123456789",
        fromEmail: "noreply@sentricore.local",
        webhookSecret: "whsec_dml0ZXN0LXNlY3JldC1rZXktMTIzNDU2",
        fetchImpl: mockedFetch,
      }),
    );

    const sendRes = await emailService.sendTemplatedEmail({
      organizationId: "org_1",
      category: "site_update",
      templateKey: "site_update",
      to: "sup@org1.local",
      variables: {
        recipientName: "Rajesh",
        updateTitle: "Webhook Test",
        updateSummary: "Summary",
        updateBody: "Body",
        updateCategory: "feature",
        updatePriority: "normal",
        publishedAt: "Now",
        portalUrl: "https://portal.sentricore.local",
      },
    });
    expect(calledUrl).toBe("https://api.resend.com/emails");
    expect(sendRes.ok).toBe(true);
    expect(sendRes.providerMessageId).toBe("re_mock_webhook_1");

    // Send signed Resend webhook event
    const svixId = "msg_123";
    const svixTimestamp = String(Math.floor(Date.now() / 1000));
    const payload = JSON.stringify({
      type: "email.delivered",
      data: { email_id: "re_mock_webhook_1", to: ["sup@org1.local"] },
    });
    const key = Buffer.from("dml0ZXN0LXNlY3JldC1rZXktMTIzNDU2", "base64");
    const sig = createHmac("sha256", key).update(`${svixId}.${svixTimestamp}.${payload}`).digest("base64");

    expect(
      verifyResendWebhookSignature({
        payload,
        svixId,
        svixTimestamp,
        svixSignature: `v1,${sig}`,
      }).valid,
    ).toBe(true);

    const webhookRes = await app.request("/api/email/webhook/resend", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": `v1,${sig}`,
      },
      body: payload,
    });
    expect(webhookRes.status).toBe(200);
    const webhookData = await webhookRes.json();
    expect(webhookData.matched).toBe(true);
    expect(webhookData.status).toBe("delivered");
  });

  it("handles universal invitations (new & existing accounts), role-based redirects, one-time use, expiry, and revocation", async () => {
    // 1. Privilege escalation guard: hr_manager cannot invite super_admin
    const escalRes = await app.request("/api/admin/users/invite", {
      method: "POST",
      headers: auth(HR_TOKEN),
      body: JSON.stringify({
        email: "newsa@org1.local",
        full_name: "Escalated",
        role: "super_admin",
      }),
    });
    expect(escalRes.status).toBe(403);

    // 2. HR invites a Field Supervisor
    const invRes = await app.request("/api/admin/users/invite", {
      method: "POST",
      headers: auth(HR_TOKEN),
      body: JSON.stringify({
        email: "new.sup@org1.local",
        full_name: "Vikram Supervisor",
        role: "field_supervisor",
        designation: "Night Patrol Supervisor",
      }),
    });
    expect(invRes.status).toBe(201);
    const invJson = await invRes.json();
    expect(invJson.emailDelivery.ok).toBe(true);
    expect(capturedEmails.length).toBe(1);
    expect(capturedEmails[0].html).toContain("Vikram Supervisor");
    expect(capturedEmails[0].html).toContain("Field Supervisor");

    const inviteUrl = extractUrls(capturedEmails[0].text).find((u) => u.includes("/accept-invitation?token="));
    expect(inviteUrl).toBeDefined();
    const token = new URL(inviteUrl!).searchParams.get("token")!;

    // Inspect invitation publicly
    const inspectRes = await app.request(`/api/auth/invitation?token=${token}`);
    expect(inspectRes.status).toBe(200);
    const inspectData = await inspectRes.json();
    expect(inspectData.valid).toBe(true);
    expect(inspectData.invitation.accountExists).toBe(false);
    expect(inspectData.invitation.role).toBe("field_supervisor");

    // Accept for new user -> backend determines /app/supervisor/dashboard
    const acceptRes = await app.request("/api/auth/accept-invitation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password: "StrongPassword@123" }),
    });
    expect(acceptRes.status).toBe(201);
    const acceptData = await acceptRes.json();
    expect(acceptData.redirectTo).toBe("/app/supervisor/dashboard");

    // One-time acceptance: re-using same token fails
    const reuseRes = await app.request("/api/auth/accept-invitation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password: "AnotherPassword@123" }),
    });
    expect(reuseRes.status).toBe(400);

    // 3. Existing-account invitation acceptance without overwriting password
    const existInvRes = await app.request("/api/admin/users/invite", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        email: "sup@org1.local",
        full_name: "Rajesh Supervisor",
        role: "client_org_admin",
      }),
    });
    expect(existInvRes.status).toBe(201);
    const existToken = new URL(
      extractUrls(capturedEmails[1].text).find((u) => u.includes("/accept-invitation?token="))!,
    ).searchParams.get("token")!;

    const existInspect = await app.request(`/api/auth/invitation?token=${existToken}`).then((r) => r.json());
    expect(existInspect.invitation.accountExists).toBe(true);

    // Reject wrong password
    const badPw = await app.request("/api/auth/accept-invitation-existing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: existToken, password: "WrongPassword" }),
    });
    expect(badPw.status).toBe(401);

    // Accept with existing password
    const okExist = await app.request("/api/auth/accept-invitation-existing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: existToken, password: "Initial@123" }),
    });
    expect(okExist.status).toBe(200);
    const okExistData = await okExist.json();
    expect(okExistData.redirectTo).toBe("/app/client/dashboard");

    // 4. Revocation & Resend flow
    const revInv = await app.request("/api/admin/users/invite", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        email: "revoke.me@org1.local",
        full_name: "Temp Guard",
        role: "security_guard",
      }),
    });
    const revData = await revInv.json();
    const resendRes = await app.request(`/api/admin/invitations/${revData.invitation.id}/resend`, {
      method: "POST",
      headers: auth(SA_TOKEN),
    });
    expect(resendRes.status).toBe(200);
    const updatedToken = new URL(
      extractUrls(capturedEmails[capturedEmails.length - 1].text).find((u) => u.includes("/accept-invitation?token="))!,
    ).searchParams.get("token")!;

    const revokeRes = await app.request(`/api/admin/invitations/${revData.invitation.id}/revoke`, {
      method: "POST",
      headers: auth(SA_TOKEN),
    });
    expect(revokeRes.status).toBe(200);

    const revokedAccept = await app.request(`/api/auth/invitation?token=${updatedToken}`);
    expect(revokedAccept.status).toBe(400);
  });

  it("routes employee invitations through selected Gmail SMTP and never calls Resend", async () => {
    const previousUser = process.env.GMAIL_SMTP_USER;
    const previousPassword = process.env.GMAIL_SMTP_APP_PASSWORD;
    process.env.GMAIL_SMTP_USER = "sentricore-test@gmail.com";
    process.env.GMAIL_SMTP_APP_PASSWORD = "mock-app-password";
    emailService.setProvider(null);
    const savedProvider = await app.request("/api/email/admin/provider", {
      method: "PUT", headers: auth(SA_TOKEN),
      body: JSON.stringify({ provider: "gmail-smtp", fromEmail: "stale-sender@gmail.com", isEnabled: true }),
    });
    expect(savedProvider.status).toBe(200);
    expect((await savedProvider.json()).provider).toMatchObject({ provider: "gmail-smtp", status: "ready", configured: true });
    const loadedProvider = await app.request("/api/email/admin/provider", { headers: auth(SA_TOKEN) });
    expect((await loadedProvider.json()).provider.provider).toBe("gmail-smtp");
    const gmailSend = vi.spyOn(GmailSmtpProvider.prototype, "send").mockResolvedValue({
      ok: true, status: "sent", provider: "gmail-smtp", providerMessageId: "mock-gmail-message",
    });
    const resendSend = vi.spyOn(ResendProvider.prototype, "send").mockResolvedValue({
      ok: false, status: "failed", provider: "resend", error: "Resend must not be called", retryable: false,
    });
    try {
      const response = await app.request("/api/admin/users/invite", {
        method: "POST", headers: auth(HR_TOKEN),
        body: JSON.stringify({ email: "mock.smtp.invitee@org1.local", full_name: "Mock SMTP Invitee", role: "field_supervisor" }),
      });
      expect(response.status).toBe(201);
      expect((await response.json()).emailDelivery.ok).toBe(true);
      expect(gmailSend).toHaveBeenCalledOnce();
      expect(gmailSend.mock.calls[0][0].from).toContain("sentricore-test@gmail.com");
      expect(resendSend).not.toHaveBeenCalled();
      expect(capturedEmails).toHaveLength(0);
      const outbox = await pool.query("SELECT provider FROM email_outbox WHERE recipient_email = $1 ORDER BY created_at DESC LIMIT 1", ["mock.smtp.invitee@org1.local"]);
      expect(outbox.rows[0]?.provider).toBe("gmail-smtp");
    } finally {
      gmailSend.mockRestore();
      resendSend.mockRestore();
      if (previousUser === undefined) delete process.env.GMAIL_SMTP_USER; else process.env.GMAIL_SMTP_USER = previousUser;
      if (previousPassword === undefined) delete process.env.GMAIL_SMTP_APP_PASSWORD; else process.env.GMAIL_SMTP_APP_PASSWORD = previousPassword;
      emailService.setProvider(new MockEmailProvider());
    }
  });

  it("enforces OTP security (cooldown, attempt lock, purpose isolation, single-use) and hides raw OTPs/tokens from logs", async () => {
    const req1 = await app.request("/api/auth/otp/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sup@org1.local", purpose: "email_verification" }),
    });
    expect(req1.status).toBe(200);
    expect(capturedEmails.length).toBe(1);

    const otp = extractSixDigitOtp(capturedEmails[0].text);
    expect(otp).toMatch(/^\d{6}$/);

    // Resend within 60s hits cooldown
    const req2 = await app.request("/api/auth/otp/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sup@org1.local", purpose: "email_verification" }),
    });
    expect(req2.status).toBe(429);

    // Wrong purpose rejected
    const wrongPurpose = await app.request("/api/auth/otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sup@org1.local", purpose: "password_reset", code: otp }),
    });
    expect(wrongPurpose.status).toBe(400);

    // Delivery logs must NEVER contain raw OTP code
    const logsRes = await app.request("/api/email/admin/logs?category=otp_verification", {
      headers: auth(SA_TOKEN),
    }).then((r) => r.json());
    expect(JSON.stringify(logsRes)).not.toContain(otp!);

    // Verify with matching purpose succeeds and sets email_verified = 1
    const okVerify = await app.request("/api/auth/otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sup@org1.local", purpose: "email_verification", code: otp }),
    });
    expect(okVerify.status).toBe(200);

    // Reusing OTP fails
    const replay = await app.request("/api/auth/otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sup@org1.local", purpose: "email_verification", code: otp }),
    });
    expect(replay.status).toBe(400);

    // 5 wrong attempts locks OTP
    await app.request("/api/auth/otp/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "hr@org1.local", purpose: "login" }),
    });
    for (let i = 0; i < 5; i++) {
      await app.request("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "hr@org1.local", purpose: "login", code: "000000" }),
      });
    }
    const lockedRes = await app.request("/api/auth/otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "hr@org1.local",
        purpose: "login",
        code: extractSixDigitOtp(capturedEmails[1].text),
      }),
    });
    expect(lockedRes.status).toBe(400);
    expect((await lockedRes.json()).error).toContain("Too many invalid attempts");
  });

  it("handles email verification links and single-use password reset invalidating active sessions", async () => {
    // Email verification link request + confirm
    await pool.query(`UPDATE users SET email_verified = 0 WHERE id = 'usr_sup'`);
    const evReq = await app.request("/api/auth/email-verification/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "sup@org1.local" }),
    });
    expect(evReq.status).toBe(200);
    const verifyUrl = extractUrls(capturedEmails[0].text).find((u) => u.includes("/verify-email?token="));
    expect(verifyUrl).toBeDefined();
    const evToken = new URL(verifyUrl!).searchParams.get("token")!;

    const evConfirm = await app.request("/api/auth/email-verification/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: evToken }),
    });
    expect(evConfirm.status).toBe(200);
    const evReplay = await app.request("/api/auth/email-verification/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: evToken }),
    });
    expect(evReplay.status).toBe(400);

    // Password reset link request + confirm invalidating existing sessions
    const resetReq = await app.request("/api/auth/password-reset-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "hr@org1.local", mode: "link" }),
    });
    expect(resetReq.status).toBe(200);
    const resetUrl = extractUrls(capturedEmails[1].text).find((u) => u.includes("/reset-password?token="));
    expect(resetUrl).toBeDefined();
    const token = new URL(resetUrl!).searchParams.get("token")!;

    const confirmRes = await app.request("/api/auth/password-reset-confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, newPassword: "NewStrongPassword@999" }),
    });
    expect(confirmRes.status).toBe(200);

    // Token reuse blocked
    const replayReset = await app.request("/api/auth/password-reset-confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, newPassword: "AnotherPassword@888" }),
    });
    expect(replayReset.status).toBe(400);

    // Previous HR session invalidated across protected routes and session endpoint
    const oldSessionCheck = await app.request("/api/auth/session", {
      headers: auth(HR_TOKEN),
    });
    expect((await oldSessionCheck.json()).user).toBeNull();

    const oldProtectedCheck = await app.request("/api/notifications", {
      headers: auth(HR_TOKEN),
    });
    expect(oldProtectedCheck.status).toBe(401);
  });

  it("enforces template XSS/placeholder validation, restore-default, preview-without-send, and outbox retry", async () => {
    // Reject <script> tag and unknown variable
    const badTpl = await app.request("/api/email/admin/templates/email_verification", {
      method: "PUT",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        subjectTemplate: "Test {{unknownVar}}",
        htmlTemplate: "<p>Hello</p><script>alert(1)</script>",
        textTemplate: "Hello",
      }),
    });
    expect(badTpl.status).toBe(400);

    // Preview escapes injected HTML variables & does NOT send real email by default
    const previewRes = await app.request("/api/email/admin/templates/site_update/preview", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        sampleOverrides: { updateTitle: "<img src=x onerror=alert(1)>" },
      }),
    });
    expect(previewRes.status).toBe(200);
    const previewData = await previewRes.json();
    expect(previewData.preview.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(capturedEmails.length).toBe(0);

    // Failed non-secret site_update email retries cleanly once provider recovers
    mockFailNext = true;
    const failedSend = await emailService.sendTemplatedEmail({
      organizationId: "org_1",
      category: "site_update",
      templateKey: "site_update",
      to: "client@org1.local",
      variables: {
        recipientName: "Client",
        updateTitle: "Retry Test",
        updateSummary: "Summary",
        updateBody: "Body",
        updateCategory: "operational",
        updatePriority: "normal",
        publishedAt: "Today",
        portalUrl: "https://portal.sentricore.local",
      },
    });
    expect(failedSend.ok).toBe(false);
    expect(failedSend.status).toBe("failed");

    const retryRes = await app.request(`/api/email/admin/logs/${failedSend.outboxId}/retry`, {
      method: "POST",
      headers: auth(SA_TOKEN),
    });
    expect(retryRes.status).toBe(200);
    expect((await retryRes.json()).status).toBe("sent");
    expect(capturedEmails.length).toBe(1);
  });

  it("publishes site updates with audience targeting, deduplicated notifications, optional email, and tenant isolation", async () => {
    const createPub = await app.request("/api/site-updates/admin", {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({
        title: "Client Portal Maintenance Window",
        summary: "Scheduled sync tonight",
        body: "Portal reports will sync at 23:30 IST.",
        category: "maintenance",
        priority: "high",
        audienceMode: "portal",
        targetRoles: ["client"],
        sendEmail: true,
        publishNow: true,
      }),
    });
    expect(createPub.status).toBe(201);
    const pubJson = await createPub.json();
    expect(pubJson.notificationsDispatched).toBeGreaterThanOrEqual(1);
    expect(pubJson.emailSummary.sent).toBeGreaterThanOrEqual(1);

    // Client user sees update; Org 2 Admin never sees Org 1 update
    const clientFeed = await app.request("/api/site-updates", { headers: auth(CLIENT_TOKEN) }).then((r) => r.json());
    expect(clientFeed.items.some((i: { id: string }) => i.id === pubJson.update.id)).toBe(true);

    const org2Feed = await app.request("/api/site-updates", { headers: auth(ORG2_ADMIN_TOKEN) }).then((r) => r.json());
    expect(org2Feed.items.some((i: { id: string }) => i.id === pubJson.update.id)).toBe(false);

    // Client notification bell received exactly one deduplicated notification
    const notifRes = await app.request("/api/notifications", { headers: auth(CLIENT_TOKEN) }).then((r) => r.json());
    const matchingNotifs = (notifRes.notifications || []).filter(
      (n: { category: string; title: string }) => n.category === "site_update" && n.title === "Client Portal Maintenance Window",
    );
    expect(matchingNotifs.length).toBe(1);

    // Re-publishing does NOT duplicate notifications or resend email
    const emailsBefore = capturedEmails.length;
    await app.request(`/api/site-updates/admin/${pubJson.update.id}/publish`, {
      method: "POST",
      headers: auth(SA_TOKEN),
      body: JSON.stringify({ sendEmail: true }),
    });
    expect(capturedEmails.length).toBe(emailsBefore);

    const notifResAfter = await app.request("/api/notifications", { headers: auth(CLIENT_TOKEN) }).then((r) => r.json());
    const matchingAfter = (notifResAfter.notifications || []).filter(
      (n: { category: string; title: string }) => n.category === "site_update" && n.title === "Client Portal Maintenance Window",
    );
    expect(matchingAfter.length).toBe(1);

    // Client marks site update as read
    const readRes = await app.request(`/api/site-updates/${pubJson.update.id}/read`, {
      method: "POST",
      headers: auth(CLIENT_TOKEN),
    });
    expect(readRes.status).toBe(200);
  });
});
