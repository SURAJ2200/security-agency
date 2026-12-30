import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db/index.js";
import { requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import {
  applyResendWebhookEvent,
  listEmailDeliveryLogs,
} from "../services/email/email-queue.js";
import { emailService } from "../services/email/email-service.js";
import {
  ensureDefaultTemplatesSeeded,
  getResolvedTemplate,
  renderEmailFromTemplate,
  restoreDefaultEmailTemplate,
  saveEmailTemplate,
} from "../services/email/email-template-renderer.js";
import {
  ALLOWED_TEMPLATE_VARIABLES,
  EMAIL_TEMPLATE_KEYS,
  type EmailTemplateKey,
} from "../services/email/email-validation.js";
import { verifyResendWebhookSignature } from "../services/email/providers/resend-provider.js";
import { getBuiltInTemplate } from "../services/email/templates/index.js";
import {
  resolveEmailBranding,
  upsertEmailBranding,
} from "../services/email/templates/layouts/email-branding.js";

export const emailAdminRoutes = new Hono();

const updateProviderSchema = z.object({
  provider: z.enum(["resend", "gmail-smtp"]).optional(),
  fromEmail: z.string().email().optional().nullable().or(z.literal("")),
  fromName: z.string().max(120).optional().nullable(),
  replyToEmail: z.string().email().optional().nullable().or(z.literal("")),
  appBaseUrl: z.string().url().optional().nullable().or(z.literal("")),
  isEnabled: z.boolean().optional(),
});
const testEmailSchema = z.object({ to: z.string().email() });

const updateBrandingSchema = z.object({
  companyName: z.string().min(2).max(160).optional(),
  logoUrl: z.string().max(500).optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).optional(),
  supportEmail: z.string().email().optional(),
  footerText: z.string().max(500).optional(),
  copyrightText: z.string().max(200).optional(),
});

const updateTemplateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  subjectTemplate: z.string().min(2).max(300),
  htmlTemplate: z.string().min(10).max(50000),
  textTemplate: z.string().min(5).max(30000),
  isActive: z.boolean().optional(),
  changeNote: z.string().max(300).optional(),
});

const previewTemplateSchema = z.object({
  subjectTemplate: z.string().optional(),
  htmlTemplate: z.string().optional(),
  textTemplate: z.string().optional(),
  sampleOverrides: z.record(z.string()).optional(),
  sendTestTo: z.string().email().optional(),
});

function isValidTemplateKey(key: string): key is EmailTemplateKey {
  return (EMAIL_TEMPLATE_KEYS as readonly string[]).includes(key);
}

function getOrgId(actor: { organization_id: string | null }): string {
  if (!actor.organization_id) {
    throw new Error("Organization scope is required");
  }
  return actor.organization_id;
}

emailAdminRoutes.get("/admin/overview", requirePermission("administration", "view"), async (c) => {
  const actor = c.get("user");
  await ensureDefaultTemplatesSeeded(actor.organization_id);

  const [providerStatus, branding, statsRows] = await Promise.all([
    emailService.getConfigurationStatus(actor.organization_id),
    resolveEmailBranding(actor.organization_id),
    db
      .prepare(
        `SELECT status, COUNT(*)::int AS count
         FROM email_outbox
         WHERE organization_id = ?
         GROUP BY status`,
      )
      .all(actor.organization_id) as Promise<Array<{ status: string; count: number }>>,
  ]);

  const counts = Object.fromEntries(statsRows.map((r) => [r.status, Number(r.count)]));
  return c.json({
    provider: providerStatus,
    branding,
    stats: {
      sent: (counts.sent || 0) + (counts.delivered || 0),
      delivered: counts.delivered || 0,
      failed: (counts.failed || 0) + (counts.bounced || 0) + (counts.complained || 0),
      unconfigured: counts.unconfigured || 0,
      suppressed: counts.suppressed || 0,
      queued: counts.queued || 0,
    },
  });
});

emailAdminRoutes.get("/admin/provider", requirePermission("administration", "view"), async (c) => {
  const actor = c.get("user");
  const status = await emailService.getConfigurationStatus(actor.organization_id);
  const branding = await resolveEmailBranding(actor.organization_id);
  return c.json({ provider: status, branding });
});

emailAdminRoutes.put(
  "/admin/provider",
  requirePermission("administration", "manage_permissions"),
  async (c) => {
    const actor = c.get("user");
    const orgId = getOrgId(actor);
    const parsed = updateProviderSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

    try {
      const updated = await emailService.updateProviderSettings(
        orgId,
        {
          fromEmail: parsed.data.fromEmail === "" ? null : parsed.data.fromEmail,
          provider: parsed.data.provider,
          fromName: parsed.data.fromName,
          replyToEmail: parsed.data.replyToEmail === "" ? null : parsed.data.replyToEmail,
          appBaseUrl: parsed.data.appBaseUrl === "" ? null : parsed.data.appBaseUrl,
          isEnabled: parsed.data.isEnabled,
        },
        actor.id,
      );

      await auditExtended({
        actorUserId: actor.id,
        action: "email_provider_settings_updated",
        entityType: "email_provider_settings",
        entityId: orgId,
        organizationId: orgId,
        newValue: {
          fromEmail: updated.fromEmail,
          replyToEmail: updated.replyToEmail,
          enabled: updated.enabled,
          appBaseUrl: updated.appBaseUrl,
        },
      });

      return c.json({ provider: updated });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Failed to update settings" }, 400);
    }
  },
);

emailAdminRoutes.post("/admin/provider/verify-connection", requirePermission("administration", "manage_permissions"), async (c) => {
  const actor = c.get("user");
  const result = await emailService.verifyProviderConnection(getOrgId(actor));
  return c.json({ verification: result });
});

emailAdminRoutes.post("/admin/provider/test-email", requirePermission("administration", "manage_permissions"), async (c) => {
  const actor = c.get("user");
  const parsed = testEmailSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const result = await emailService.sendTestEmail(getOrgId(actor), parsed.data.to);
  return c.json({ delivery: result }, result.ok ? 200 : 400);
});

emailAdminRoutes.post(
  "/admin/provider/verify-domain",
  requirePermission("administration", "manage_permissions"),
  async (c) => {
    const actor = c.get("user");
    const orgId = getOrgId(actor);
    const result = await emailService.verifyDomainStatus(orgId);
    const provider = await emailService.getConfigurationStatus(orgId);
    return c.json({ verification: result, provider });
  },
);

emailAdminRoutes.put("/admin/branding", requirePermission("administration", "edit"), async (c) => {
  const actor = c.get("user");
  const orgId = getOrgId(actor);
  const parsed = updateBrandingSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const branding = await upsertEmailBranding(orgId, parsed.data, actor.id);
  await auditExtended({
    actorUserId: actor.id,
    action: "email_branding_updated",
    entityType: "email_branding_settings",
    entityId: orgId,
    organizationId: orgId,
  });
  return c.json({ branding });
});

emailAdminRoutes.get("/admin/templates", requirePermission("administration", "view"), async (c) => {
  const actor = c.get("user");
  await ensureDefaultTemplatesSeeded(actor.organization_id);

  const templates = await Promise.all(
    EMAIL_TEMPLATE_KEYS.map((key) => getResolvedTemplate(key, actor.organization_id)),
  );
  return c.json({ templates });
});

emailAdminRoutes.get("/admin/templates/:key", requirePermission("administration", "view"), async (c) => {
  const actor = c.get("user");
  const key = c.req.param("key") ?? "";
  if (!isValidTemplateKey(key)) return c.json({ error: "Unknown email template" }, 404);

  await ensureDefaultTemplatesSeeded(actor.organization_id);
  const template = await getResolvedTemplate(key, actor.organization_id);
  const versions = await db
    .prepare(
      `SELECT v.id, v.version, v.subject_template, v.change_note, v.created_at, u.full_name AS changed_by_name
       FROM email_template_versions v
       LEFT JOIN users u ON u.id = v.changed_by
       WHERE v.template_id = ?
       ORDER BY v.version DESC LIMIT 20`,
    )
    .all(template.id);

  return c.json({
    template,
    allowedVariables: ALLOWED_TEMPLATE_VARIABLES[key],
    sampleData: getBuiltInTemplate(key).sampleData,
    versions,
  });
});

emailAdminRoutes.put("/admin/templates/:key", requirePermission("administration", "edit"), async (c) => {
  const actor = c.get("user");
  const orgId = getOrgId(actor);
  const key = c.req.param("key") ?? "";
  if (!isValidTemplateKey(key)) return c.json({ error: "Unknown email template" }, 404);

  const parsed = updateTemplateSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  try {
    const saved = await saveEmailTemplate({
      organizationId: orgId,
      templateKey: key,
      name: parsed.data.name,
      subjectTemplate: parsed.data.subjectTemplate,
      htmlTemplate: parsed.data.htmlTemplate,
      textTemplate: parsed.data.textTemplate,
      isActive: parsed.data.isActive,
      changeNote: parsed.data.changeNote,
      actorUserId: actor.id,
    });

    await auditExtended({
      actorUserId: actor.id,
      action: "email_template_updated",
      entityType: "email_template",
      entityId: saved.id,
      organizationId: orgId,
      newValue: { templateKey: key, version: saved.version, isActive: saved.isActive },
    });

    return c.json({ template: saved });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Template validation failed" }, 400);
  }
});

emailAdminRoutes.post(
  "/admin/templates/:key/restore-default",
  requirePermission("administration", "edit"),
  async (c) => {
    const actor = c.get("user");
    const orgId = getOrgId(actor);
    const key = c.req.param("key") ?? "";
    if (!isValidTemplateKey(key)) return c.json({ error: "Unknown email template" }, 404);

    const restored = await restoreDefaultEmailTemplate({
      organizationId: orgId,
      templateKey: key,
      actorUserId: actor.id,
    });

    await auditExtended({
      actorUserId: actor.id,
      action: "email_template_restored_default",
      entityType: "email_template",
      entityId: restored.id,
      organizationId: orgId,
      newValue: { templateKey: key, version: restored.version },
    });

    return c.json({ template: restored });
  },
);

emailAdminRoutes.post(
  "/admin/templates/:key/preview",
  requirePermission("administration", "view"),
  async (c) => {
    const actor = c.get("user");
    const key = c.req.param("key") ?? "";
    if (!isValidTemplateKey(key)) return c.json({ error: "Unknown email template" }, 404);

    const parsed = previewTemplateSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

    const builtIn = getBuiltInTemplate(key);
    const variables = {
      ...builtIn.sampleData,
      ...(parsed.data.sampleOverrides || {}),
    };

    const rendered = await renderEmailFromTemplate({
      templateKey: key,
      organizationId: actor.organization_id,
      variables,
      overrideDraft: {
        subjectTemplate: parsed.data.subjectTemplate,
        htmlTemplate: parsed.data.htmlTemplate,
        textTemplate: parsed.data.textTemplate,
      },
    });

    let testSend: Record<string, unknown> | undefined;
    if (parsed.data.sendTestTo) {
      const sendRes = await emailService.sendTemplatedEmail({
        organizationId: actor.organization_id,
        userId: actor.id,
        category: "test",
        templateKey: key,
        to: parsed.data.sendTestTo,
        recipientName: actor.full_name,
        createdBy: actor.id,
        metadata: { testPreview: true },
        variables,
      });
      testSend = sendRes as unknown as Record<string, unknown>;
    }

    return c.json({
      preview: {
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      },
      testSend,
    });
  },
);

emailAdminRoutes.get("/admin/logs", requirePermission("administration", "view"), async (c) => {
  const actor = c.get("user");
  const orgId = getOrgId(actor);
  const page = Number(c.req.query("page") || 1);
  const pageSize = Number(c.req.query("pageSize") || 25);
  const status = c.req.query("status") || "all";
  const category = c.req.query("category") || "all";
  const search = c.req.query("search") || "";

  const result = await listEmailDeliveryLogs({
    organizationId: orgId,
    page,
    pageSize,
    status,
    category,
    search,
  });

  return c.json(result);
});

emailAdminRoutes.post(
  "/admin/logs/:id/retry",
  requirePermission("administration", "edit"),
  async (c) => {
    const actor = c.get("user");
    const orgId = getOrgId(actor);
    const logId = c.req.param("id") ?? "";
    try {
      const res = await emailService.retryOutboxEntry(logId, orgId);
      await auditExtended({
        actorUserId: actor.id,
        action: "email_outbox_retried",
        entityType: "email_outbox",
        entityId: logId,
        organizationId: orgId,
        newValue: { status: res.status },
      });
      return c.json(res);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Retry failed" }, 400);
    }
  },
);

// Public Resend Webhook endpoint verified by Svix HMAC signature
emailAdminRoutes.post("/webhook/resend", async (c) => {
  const rawBody = await c.req.text();
  const verification = verifyResendWebhookSignature({
    payload: rawBody,
    svixId: c.req.header("svix-id"),
    svixTimestamp: c.req.header("svix-timestamp"),
    svixSignature: c.req.header("svix-signature"),
  });

  if (!verification.valid) {
    return c.json({ error: verification.reason || "Unauthorized webhook" }, 401);
  }

  let parsed: { type?: string; data?: { email_id?: string; to?: string[]; reason?: string; bounce?: { message?: string } } };
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  if (!parsed.type) {
    return c.json({ error: "Missing event type" }, 400);
  }

  const outcome = await applyResendWebhookEvent({
    type: parsed.type,
    data: parsed.data,
  });

  return c.json({ received: true, ...outcome });
});
