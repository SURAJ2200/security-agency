import { db, id, nowIso } from "../../db/index.js";
import { recordEmailDeliveryEvent, type EmailDeliveryEventType } from "./email-events.js";
import {
  redactSensitiveForLogs,
  sanitizeMetadataForLogs,
  type EmailTemplateKey,
} from "./email-validation.js";

export type OutboxCategory =
  | "email_verification"
  | "otp_verification"
  | "password_reset"
  | "user_invitation"
  | "site_update"
  | "test";

export type OutboxStatus =
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "bounced"
  | "complained"
  | "failed"
  | "unconfigured"
  | "suppressed";

export interface OutboxRecord {
  id: string;
  organization_id: string | null;
  user_id: string | null;
  category: OutboxCategory;
  template_key: EmailTemplateKey;
  recipient_email: string;
  recipient_name: string | null;
  subject: string;
  idempotency_key: string | null;
  provider: string;
  provider_message_id: string | null;
  status: OutboxStatus;
  attempts: number;
  max_attempts: number;
  next_retry_at: string | null;
  last_error: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  failed_at: string | null;
  retry_payload_json: string | null;
  metadata_json: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const SENSITIVE_CATEGORIES = new Set<OutboxCategory>([
  "otp_verification",
  "password_reset",
  "email_verification",
  "user_invitation",
]);

export async function createOrGetOutboxEntry(input: {
  organizationId?: string | null;
  userId?: string | null;
  category: OutboxCategory;
  templateKey: EmailTemplateKey;
  recipientEmail: string;
  recipientName?: string | null;
  subject: string;
  idempotencyKey?: string | null;
  provider: string;
  retryPayload?: {
    variables: Record<string, unknown>;
  } | null;
  metadata?: Record<string, unknown>;
  createdBy?: string | null;
  maxAttempts?: number;
}): Promise<{ outbox: OutboxRecord; deduplicated: boolean }> {
  const cleanEmail = input.recipientEmail.trim().toLowerCase();
  const safeSubject = redactSensitiveForLogs(input.subject).slice(0, 300);
  const safeMeta = sanitizeMetadataForLogs(input.metadata);
  const idempKey = input.idempotencyKey?.trim() || null;

  if (idempKey) {
    const existing = (await db
      .prepare(`SELECT * FROM email_outbox WHERE idempotency_key = ? LIMIT 1`)
      .get(idempKey)) as OutboxRecord | undefined;
    if (existing) {
      return { outbox: existing, deduplicated: true };
    }
  }

  // Never persist raw retry payloads containing sensitive tokens/OTPs.
  const storedRetryPayload =
    input.retryPayload && !SENSITIVE_CATEGORIES.has(input.category)
      ? JSON.stringify({ variables: sanitizeMetadataForLogs(input.retryPayload.variables) })
      : null;

  const outboxId = id("eob_");
  const now = nowIso();

  try {
    await db
      .prepare(
        `INSERT INTO email_outbox
         (id, organization_id, user_id, category, template_key, recipient_email, recipient_name, subject,
          idempotency_key, provider, status, attempts, max_attempts, retry_payload_json, metadata_json,
          created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        outboxId,
        input.organizationId ?? null,
        input.userId ?? null,
        input.category,
        input.templateKey,
        cleanEmail,
        input.recipientName ?? null,
        safeSubject,
        idempKey,
        input.provider,
        input.maxAttempts ?? 3,
        storedRetryPayload,
        JSON.stringify(safeMeta),
        input.createdBy ?? null,
        now,
        now,
      );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (idempKey && msg.toLowerCase().includes("unique")) {
      const existing = (await db
        .prepare(`SELECT * FROM email_outbox WHERE idempotency_key = ? LIMIT 1`)
        .get(idempKey)) as OutboxRecord | undefined;
      if (existing) {
        return { outbox: existing, deduplicated: true };
      }
    }
    throw err;
  }

  await recordEmailDeliveryEvent({
    outboxId,
    provider: input.provider,
    eventType: "queued",
    payload: { category: input.category, templateKey: input.templateKey },
  });

  const outbox = (await db
    .prepare(`SELECT * FROM email_outbox WHERE id = ?`)
    .get(outboxId)) as OutboxRecord;
  return { outbox, deduplicated: false };
}

export async function markOutboxAttemptResult(input: {
  outboxId: string;
  provider: string;
  status: OutboxStatus;
  providerMessageId?: string | null;
  error?: string | null;
  retryable?: boolean;
  attemptsIncrement?: boolean;
}): Promise<OutboxRecord | undefined> {
  const current = (await db
    .prepare(`SELECT * FROM email_outbox WHERE id = ?`)
    .get(input.outboxId)) as OutboxRecord | undefined;
  if (!current) return undefined;

  const now = nowIso();
  const nextAttempts = input.attemptsIncrement === false ? current.attempts : Number(current.attempts || 0) + 1;
  const safeError = input.error ? redactSensitiveForLogs(input.error).slice(0, 500) : null;
  const canRetry =
    input.status === "failed" &&
    input.retryable === true &&
    nextAttempts < Number(current.max_attempts || 3);
  const backoffSeconds = Math.min(3600, 60 * Math.pow(2, Math.max(0, nextAttempts - 1)));
  const nextRetryAt = canRetry ? new Date(Date.now() + backoffSeconds * 1000).toISOString() : null;

  await db
    .prepare(
      `UPDATE email_outbox
       SET status = ?,
           provider_message_id = COALESCE(?, provider_message_id),
           attempts = ?,
           next_retry_at = ?,
           last_error = ?,
           sent_at = CASE WHEN ? = 'sent' THEN COALESCE(sent_at, ?) ELSE sent_at END,
           delivered_at = CASE WHEN ? = 'delivered' THEN COALESCE(delivered_at, ?) ELSE delivered_at END,
           failed_at = CASE WHEN ? IN ('failed', 'bounced', 'complained') THEN ? ELSE failed_at END,
           updated_at = ?
       WHERE id = ?`,
    )
    .run(
      input.status,
      input.providerMessageId ?? null,
      nextAttempts,
      nextRetryAt,
      safeError,
      input.status,
      now,
      input.status,
      now,
      input.status,
      now,
      now,
      input.outboxId,
    );

  const eventMap: Record<OutboxStatus, EmailDeliveryEventType> = {
    queued: "queued",
    sending: "queued",
    sent: "sent",
    delivered: "delivered",
    bounced: "bounced",
    complained: "complained",
    failed: "failed",
    unconfigured: "unconfigured",
    suppressed: "suppressed",
  };

  await recordEmailDeliveryEvent({
    outboxId: input.outboxId,
    provider: input.provider,
    providerMessageId: input.providerMessageId ?? null,
    eventType: eventMap[input.status] ?? "failed",
    payload: safeError ? { error: safeError, retryable: Boolean(input.retryable) } : {},
  });

  return (await db.prepare(`SELECT * FROM email_outbox WHERE id = ?`).get(input.outboxId)) as OutboxRecord;
}

export async function applyResendWebhookEvent(input: {
  type: string;
  data?: {
    email_id?: string;
    to?: string[];
    reason?: string;
    bounce?: { message?: string };
  };
}): Promise<{ matched: boolean; outboxId?: string; status?: OutboxStatus }> {
  const messageId = input.data?.email_id?.trim();
  if (!messageId) return { matched: false };

  const outbox = (await db
    .prepare(`SELECT * FROM email_outbox WHERE provider_message_id = ? LIMIT 1`)
    .get(messageId)) as OutboxRecord | undefined;
  if (!outbox) return { matched: false };

  const eventType = input.type.toLowerCase();
  let statusUpdate: OutboxStatus | null = null;
  let deliveryEvent: EmailDeliveryEventType = "delivery_delayed";
  let errorText: string | null = null;

  if (eventType === "email.delivered") {
    statusUpdate = "delivered";
    deliveryEvent = "delivered";
  } else if (eventType === "email.bounced") {
    statusUpdate = "bounced";
    deliveryEvent = "bounced";
    errorText = input.data?.bounce?.message || input.data?.reason || "Email bounced";
  } else if (eventType === "email.complained") {
    statusUpdate = "complained";
    deliveryEvent = "complained";
    errorText = "Recipient marked message as spam";
  } else if (eventType === "email.failed") {
    statusUpdate = "failed";
    deliveryEvent = "failed";
    errorText = input.data?.reason || "Provider delivery failed";
  } else if (eventType === "email.sent") {
    statusUpdate = "sent";
    deliveryEvent = "sent";
  } else if (eventType === "email.delivery_delayed") {
    deliveryEvent = "delivery_delayed";
  }

  const now = nowIso();
  if (statusUpdate) {
    await db
      .prepare(
        `UPDATE email_outbox
         SET status = ?,
             last_error = COALESCE(?, last_error),
             delivered_at = CASE WHEN ? = 'delivered' THEN COALESCE(delivered_at, ?) ELSE delivered_at END,
             failed_at = CASE WHEN ? IN ('bounced', 'complained', 'failed') THEN COALESCE(failed_at, ?) ELSE failed_at END,
             updated_at = ?
         WHERE id = ?`,
      )
      .run(
        statusUpdate,
        errorText ? redactSensitiveForLogs(errorText) : null,
        statusUpdate,
        now,
        statusUpdate,
        now,
        now,
        outbox.id,
      );
  }

  await recordEmailDeliveryEvent({
    outboxId: outbox.id,
    provider: outbox.provider,
    providerMessageId: messageId,
    eventType: deliveryEvent,
    payload: { webhookType: input.type, reason: errorText },
  });

  return { matched: true, outboxId: outbox.id, status: statusUpdate ?? outbox.status };
}

export async function listEmailDeliveryLogs(input: {
  organizationId: string;
  page?: number;
  pageSize?: number;
  status?: string;
  category?: string;
  search?: string;
}) {
  const page = Math.max(1, Number(input.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(input.pageSize) || 25));
  const offset = (page - 1) * pageSize;

  const where: string[] = ["organization_id = ?"];
  const params: unknown[] = [input.organizationId];

  if (input.status && input.status !== "all") {
    where.push("status = ?");
    params.push(input.status);
  }
  if (input.category && input.category !== "all") {
    where.push("category = ?");
    params.push(input.category);
  }
  if (input.search?.trim()) {
    const q = `%${input.search.trim().toLowerCase()}%`;
    where.push("(LOWER(recipient_email) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(COALESCE(provider_message_id, '')) LIKE ?)");
    params.push(q, q, q);
  }

  const whereSql = where.join(" AND ");
  const countRow = (await db
    .prepare(`SELECT COUNT(*)::int AS total FROM email_outbox WHERE ${whereSql}`)
    .get(...params)) as { total: number } | undefined;

  const rows = (await db
    .prepare(
      `SELECT id, organization_id, user_id, category, template_key, recipient_email, recipient_name,
              subject, provider, provider_message_id, status, attempts, max_attempts, next_retry_at,
              last_error, sent_at, delivered_at, failed_at, metadata_json,
              CASE WHEN retry_payload_json IS NOT NULL THEN 1 ELSE 0 END AS can_retry,
              created_at, updated_at
       FROM email_outbox
       WHERE ${whereSql}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, pageSize, offset)) as Array<Record<string, unknown>>;

  return {
    items: rows.map((r) => ({
      id: r.id,
      category: r.category,
      templateKey: r.template_key,
      recipientEmail: r.recipient_email,
      recipientName: r.recipient_name,
      subject: redactSensitiveForLogs(String(r.subject || "")),
      provider: r.provider,
      providerMessageId: r.provider_message_id,
      status: r.status,
      attempts: Number(r.attempts || 0),
      maxAttempts: Number(r.max_attempts || 3),
      nextRetryAt: r.next_retry_at,
      failureReason: r.last_error ? redactSensitiveForLogs(String(r.last_error)) : null,
      sentAt: r.sent_at,
      deliveredAt: r.delivered_at,
      failedAt: r.failed_at,
      canRetry: Number(r.can_retry || 0) === 1 && ["failed", "unconfigured"].includes(String(r.status)),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
    total: Number(countRow?.total || 0),
    page,
    pageSize,
  };
}
