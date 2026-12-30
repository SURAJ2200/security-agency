import { db, id, nowIso } from "../../db/index.js";
import { isQaExternalSideEffectsDisabled } from "../qa-context.js";
import { recordEmailDeliveryEvent, recordProviderOutcome } from "./email-events.js";
import {
  createOrGetOutboxEntry,
  markOutboxAttemptResult,
  type OutboxCategory,
  type OutboxRecord,
  type OutboxStatus,
} from "./email-queue.js";
import { renderEmailFromTemplate } from "./email-template-renderer.js";
import { isValidEmailAddress, type EmailTemplateKey } from "./email-validation.js";
import type { EmailProviderAdapter, ProviderConfigurationStatus } from "./providers/email-provider.js";
import { ResendProvider } from "./providers/resend-provider.js";
import { GmailSmtpProvider } from "./providers/gmail-smtp-provider.js";

export interface SendTemplatedEmailInput {
  organizationId?: string | null;
  userId?: string | null;
  category: OutboxCategory;
  templateKey: EmailTemplateKey;
  to: string;
  recipientName?: string | null;
  variables: Record<string, unknown>;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
  createdBy?: string | null;
  dataScope?: string | null;
}

export interface SendTemplatedEmailResult {
  ok: boolean;
  outboxId: string;
  status: OutboxStatus;
  deduplicated?: boolean;
  providerMessageId?: string;
  message: string;
  configured: boolean;
}

interface ProviderSettingsRow {
  id: string;
  organization_id: string;
  provider: string;
  from_email: string | null;
  from_name: string | null;
  reply_to_email: string | null;
  app_base_url: string | null;
  is_enabled: number;
  domain_verification_status: string;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_failure_reason: string | null;
  updated_at: string;
}

export class EmailService {
  private providerOverride: EmailProviderAdapter | null = null;

  setProvider(adapter: EmailProviderAdapter | null): void {
    this.providerOverride = adapter;
  }

  getProvider(): EmailProviderAdapter {
    if (this.providerOverride) return this.providerOverride;
    return new ResendProvider();
  }

  private providerForName(name?: string | null): EmailProviderAdapter {
    if (this.providerOverride) return this.providerOverride;
    return name === "gmail-smtp" ? new GmailSmtpProvider() : new ResendProvider();
  }

  async getProviderSettingsRow(organizationId?: string | null): Promise<ProviderSettingsRow | null> {
    if (!organizationId) return null;
    const row = (await db
      .prepare(`SELECT * FROM email_provider_settings WHERE organization_id = ? LIMIT 1`)
      .get(organizationId)) as ProviderSettingsRow | undefined;
    return row ?? null;
  }

  async getConfigurationStatus(organizationId?: string | null): Promise<
    ProviderConfigurationStatus & {
      lastSuccessAt: string | null;
      lastFailureAt: string | null;
      lastFailureReason: string | null;
    }
  > {
    const row = await this.getProviderSettingsRow(organizationId);
    const provider = this.providerForName(row?.provider);
    const status = provider.getConfigurationStatus({
      fromEmail: row?.from_email ?? null,
      fromName: row?.from_name ?? null,
      replyToEmail: row?.reply_to_email ?? null,
      appBaseUrl: row?.app_base_url ?? null,
      enabled: row ? Number(row.is_enabled) === 1 : true,
      domainVerificationStatus: row?.domain_verification_status ?? null,
    });

    return {
      ...status,
      lastSuccessAt: row?.last_success_at ?? null,
      lastFailureAt: row?.last_failure_at ?? null,
      lastFailureReason: row?.last_failure_reason ?? null,
    };
  }

  async updateProviderSettings(
    organizationId: string,
    input: {
      fromEmail?: string | null;
      fromName?: string | null;
      replyToEmail?: string | null;
      appBaseUrl?: string | null;
      isEnabled?: boolean;
      provider?: "resend" | "gmail-smtp";
    },
    actorUserId: string,
  ) {
    const now = nowIso();
    const existing = await this.getProviderSettingsRow(organizationId);
    const fromEmail =
      input.fromEmail !== undefined ? input.fromEmail?.trim() || null : (existing?.from_email ?? null);
    if (fromEmail && !isValidEmailAddress(fromEmail)) {
      throw new Error("Invalid sender email address");
    }
    const replyToEmail =
      input.replyToEmail !== undefined
        ? input.replyToEmail?.trim() || null
        : (existing?.reply_to_email ?? null);
    if (replyToEmail && !isValidEmailAddress(replyToEmail)) {
      throw new Error("Invalid reply-to email address");
    }

    const fromName =
      input.fromName !== undefined ? input.fromName?.trim() || null : (existing?.from_name ?? null);
    const appBaseUrl =
      input.appBaseUrl !== undefined
        ? input.appBaseUrl?.trim().replace(/\/+$/, "") || null
        : (existing?.app_base_url ?? null);
    const isEnabled =
      input.isEnabled !== undefined ? (input.isEnabled ? 1 : 0) : (existing?.is_enabled ?? 1);

    await db
      .prepare(
        `INSERT INTO email_provider_settings
         (id, organization_id, provider, from_email, from_name, reply_to_email, app_base_url, is_enabled, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (organization_id) DO UPDATE SET
           provider = EXCLUDED.provider,
           from_email = EXCLUDED.from_email,
           from_name = EXCLUDED.from_name,
           reply_to_email = EXCLUDED.reply_to_email,
           app_base_url = EXCLUDED.app_base_url,
           is_enabled = EXCLUDED.is_enabled,
           updated_by = EXCLUDED.updated_by,
           updated_at = EXCLUDED.updated_at`,
      )
      .run(
        id("eps_"),
        organizationId,
        input.provider ?? existing?.provider ?? "resend",
        fromEmail,
        fromName,
        replyToEmail,
        appBaseUrl,
        isEnabled,
        actorUserId,
        now,
        now,
      );

    return this.getConfigurationStatus(organizationId);
  }

  async verifyDomainStatus(organizationId: string) {
    const settings = await this.getProviderSettingsRow(organizationId);
    const provider = this.providerForName(settings?.provider);
    const cfg = await this.getConfigurationStatus(organizationId);
    if (!provider.verifyDomain) {
      return { status: cfg.domainVerificationStatus, details: "Domain check not supported by provider" };
    }
    const result = await provider.verifyDomain(cfg.fromEmail);
    const now = nowIso();
    await db
      .prepare(
        `INSERT INTO email_provider_settings
         (id, organization_id, provider, domain_verification_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (organization_id) DO UPDATE SET
           domain_verification_status = EXCLUDED.domain_verification_status,
           updated_at = EXCLUDED.updated_at`,
      )
      .run(id("eps_"), organizationId, provider.name, result.status, now, now);
    return result;
  }

  async verifyProviderConnection(organizationId: string) {
    const row = await this.getProviderSettingsRow(organizationId);
    const provider = this.providerForName(row?.provider);
    if (!provider.verifyConnection) return { ok: false, details: "Connection verification is not supported by this provider." };
    return provider.verifyConnection();
  }

  async sendTestEmail(organizationId: string, to: string) {
    if (!isValidEmailAddress(to)) throw new Error("Enter a valid test recipient email address");
    const cfg = await this.getConfigurationStatus(organizationId);
    const row = await this.getProviderSettingsRow(organizationId);
    const provider = this.providerForName(row?.provider);
    if (!cfg.enabled) return { ok: false, message: "Email sending is disabled by administrator" };
    if (!cfg.configured || !cfg.fromEmail) return { ok: false, message: `Email provider is not configured (missing: ${cfg.missing.join(", ")})` };
    const from = cfg.fromName ? `${cfg.fromName} <${cfg.fromEmail}>` : cfg.fromEmail;
    const result = await provider.send({ from, to, replyTo: cfg.replyToEmail, subject: "SentriCore email delivery test",
      text: "This is a test email from SentriCore Admin Email Provider Configuration.",
      html: "<p>This is a test email from SentriCore Admin Email Provider Configuration.</p>" });
    return { ok: result.ok, message: result.ok ? "Test email accepted by provider." : (result.error || "Test email delivery failed.") };
  }

  async getAppBaseUrl(organizationId?: string | null): Promise<string> {
    const cfg = await this.getConfigurationStatus(organizationId);
    return cfg.appBaseUrl || "http://localhost:5173";
  }

  async sendTemplatedEmail(input: SendTemplatedEmailInput): Promise<SendTemplatedEmailResult> {
    if (!isValidEmailAddress(input.to)) {
      throw new Error("Invalid recipient email address");
    }

    const rendered = await renderEmailFromTemplate({
      templateKey: input.templateKey,
      organizationId: input.organizationId,
      variables: input.variables,
    });

    const config = await this.getConfigurationStatus(input.organizationId);
    const row = await this.getProviderSettingsRow(input.organizationId);
    const provider = this.providerForName(row?.provider);

    const { outbox, deduplicated } = await createOrGetOutboxEntry({
      organizationId: input.organizationId,
      userId: input.userId,
      category: input.category,
      templateKey: input.templateKey,
      recipientEmail: input.to,
      recipientName: input.recipientName,
      subject: rendered.subject,
      idempotencyKey: input.idempotencyKey,
      provider: provider.name,
      retryPayload: { variables: input.variables },
      metadata: {
        ...input.metadata,
        templateActive: rendered.isActive,
        dataScope: input.dataScope ?? "production",
      },
      createdBy: input.createdBy,
    });

    if (deduplicated && ["sent", "delivered"].includes(outbox.status)) {
      return {
        ok: true,
        outboxId: outbox.id,
        status: outbox.status,
        deduplicated: true,
        providerMessageId: outbox.provider_message_id ?? undefined,
        message: "Email already dispatched for this idempotency key",
        configured: config.configured,
      };
    }

    // Never send real external emails in QA isolation mode or for test-scoped records.
    if (isQaExternalSideEffectsDisabled() || input.dataScope === "test") {
      await markOutboxAttemptResult({
        outboxId: outbox.id,
        provider: provider.name,
        status: "suppressed",
        error: "External email suppressed in test/QA isolation mode",
        retryable: false,
        attemptsIncrement: false,
      });
      return {
        ok: false,
        outboxId: outbox.id,
        status: "suppressed",
        message: "External email suppressed in test/QA isolation mode",
        configured: config.configured,
      };
    }

    if (!rendered.isActive) {
      await markOutboxAttemptResult({
        outboxId: outbox.id,
        provider: provider.name,
        status: "suppressed",
        error: `Template ${input.templateKey} is inactive`,
        retryable: false,
        attemptsIncrement: false,
      });
      return {
        ok: false,
        outboxId: outbox.id,
        status: "suppressed",
        message: `Email template '${input.templateKey}' is currently disabled`,
        configured: config.configured,
      };
    }

    if (!config.enabled || !config.configured || !config.fromEmail) {
      const reason = !config.enabled
        ? "Email sending is disabled by administrator"
        : `Email provider unconfigured (missing: ${config.missing.join(", ") || "configuration"})`;
      await markOutboxAttemptResult({
        outboxId: outbox.id,
        provider: provider.name,
        status: "unconfigured",
        error: reason,
        retryable: false,
        attemptsIncrement: false,
      });
      return {
        ok: false,
        outboxId: outbox.id,
        status: "unconfigured",
        message: reason,
        configured: false,
      };
    }

    const fromFormatted = config.fromName
      ? `${config.fromName} <${config.fromEmail}>`
      : config.fromEmail;

    const sendRes = await provider.send({
      from: fromFormatted,
      to: input.to.trim().toLowerCase(),
      replyTo: config.replyToEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: outbox.idempotency_key ?? outbox.id,
      tags: [
        { name: "category", value: input.category },
        { name: "template", value: input.templateKey },
      ],
    });

    if (!sendRes.ok) {
      await markOutboxAttemptResult({
        outboxId: outbox.id,
        provider: provider.name,
        status: sendRes.status === "unconfigured" ? "unconfigured" : "failed",
        error: sendRes.error || "Email provider failed to accept message",
        retryable: sendRes.retryable ?? true,
      });
      await recordProviderOutcome({
        organizationId: input.organizationId,
        provider: provider.name,
        success: false,
        failureReason: sendRes.error,
      });
      return {
        ok: false,
        outboxId: outbox.id,
        status: sendRes.status === "unconfigured" ? "unconfigured" : "failed",
        message: sendRes.error || "Email delivery failed",
        configured: sendRes.status !== "unconfigured",
      };
    }

    await markOutboxAttemptResult({
      outboxId: outbox.id,
      provider: provider.name,
      status: "sent",
      providerMessageId: sendRes.providerMessageId ?? null,
    });
    await recordProviderOutcome({
      organizationId: input.organizationId,
      provider: provider.name,
      success: true,
    });

    return {
      ok: true,
      outboxId: outbox.id,
      status: "sent",
      providerMessageId: sendRes.providerMessageId,
      message: "Email accepted by provider",
      configured: true,
    };
  }

  async retryOutboxEntry(outboxId: string, organizationId: string): Promise<SendTemplatedEmailResult> {
    const row = (await db
      .prepare(`SELECT * FROM email_outbox WHERE id = ? AND organization_id = ? LIMIT 1`)
      .get(outboxId, organizationId)) as OutboxRecord | undefined;

    if (!row) {
      throw new Error("Delivery log record not found");
    }
    if (["sent", "delivered"].includes(row.status)) {
      return {
        ok: true,
        outboxId: row.id,
        status: row.status,
        deduplicated: true,
        providerMessageId: row.provider_message_id ?? undefined,
        message: "Email was already sent",
        configured: true,
      };
    }
    if (!row.retry_payload_json) {
      throw new Error(
        "Sensitive one-time security emails (OTP, password reset, verification, invitation) cannot be raw-replayed from logs. Trigger a fresh request or resend invitation instead.",
      );
    }

    const parsedPayload = JSON.parse(row.retry_payload_json) as { variables?: Record<string, unknown> };
    const config = await this.getConfigurationStatus(organizationId);
    const settings = await this.getProviderSettingsRow(organizationId);
    const provider = this.providerForName(settings?.provider);

    if (!config.enabled || !config.configured || !config.fromEmail) {
      throw new Error(`Email provider is not configured (missing: ${config.missing.join(", ")})`);
    }

    const rendered = await renderEmailFromTemplate({
      templateKey: row.template_key,
      organizationId,
      variables: parsedPayload.variables || {},
    });

    await recordEmailDeliveryEvent({
      outboxId: row.id,
      provider: provider.name,
      eventType: "retried",
    });

    const fromFormatted = config.fromName
      ? `${config.fromName} <${config.fromEmail}>`
      : config.fromEmail;

    const sendRes = await provider.send({
      from: fromFormatted,
      to: row.recipient_email,
      replyTo: config.replyToEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: `${row.id}_retry_${Number(row.attempts || 0) + 1}`,
    });

    if (!sendRes.ok) {
      await markOutboxAttemptResult({
        outboxId: row.id,
        provider: provider.name,
        status: "failed",
        error: sendRes.error || "Retry failed",
        retryable: sendRes.retryable ?? true,
      });
      await recordProviderOutcome({
        organizationId,
        provider: provider.name,
        success: false,
        failureReason: sendRes.error,
      });
      return {
        ok: false,
        outboxId: row.id,
        status: "failed",
        message: sendRes.error || "Retry failed",
        configured: config.configured,
      };
    }

    await markOutboxAttemptResult({
      outboxId: row.id,
      provider: provider.name,
      status: "sent",
      providerMessageId: sendRes.providerMessageId ?? null,
    });
    await recordProviderOutcome({
      organizationId,
      provider: provider.name,
      success: true,
    });

    return {
      ok: true,
      outboxId: row.id,
      status: "sent",
      providerMessageId: sendRes.providerMessageId,
      message: "Email retried and accepted by provider",
      configured: true,
    };
  }
}

export const emailService = new EmailService();
