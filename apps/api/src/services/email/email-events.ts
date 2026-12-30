import { db, id, nowIso } from "../../db/index.js";
import { redactSensitiveForLogs, sanitizeMetadataForLogs } from "./email-validation.js";

export type EmailDeliveryEventType =
  | "queued"
  | "sent"
  | "delivered"
  | "delivery_delayed"
  | "bounced"
  | "complained"
  | "failed"
  | "unconfigured"
  | "suppressed"
  | "retried";

export async function recordEmailDeliveryEvent(input: {
  outboxId: string;
  provider: string;
  providerMessageId?: string | null;
  eventType: EmailDeliveryEventType;
  payload?: Record<string, unknown>;
}): Promise<void> {
  const safePayload = sanitizeMetadataForLogs(input.payload);
  await db
    .prepare(
      `INSERT INTO email_delivery_events
       (id, outbox_id, provider, provider_message_id, event_type, payload_json, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id("eev_"),
      input.outboxId,
      input.provider || "resend",
      input.providerMessageId ?? null,
      input.eventType,
      JSON.stringify(safePayload),
      nowIso(),
    );
}

export async function recordProviderOutcome(input: {
  organizationId?: string | null;
  provider: string;
  success: boolean;
  failureReason?: string | null;
}): Promise<void> {
  if (!input.organizationId) return;
  const now = nowIso();
  const safeReason = input.failureReason ? redactSensitiveForLogs(input.failureReason).slice(0, 400) : null;

  await db
    .prepare(
      `INSERT INTO email_provider_settings
       (id, organization_id, provider, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (organization_id) DO NOTHING`,
    )
    .run(id("eps_"), input.organizationId, input.provider, now, now);

  if (input.success) {
    await db
      .prepare(
        `UPDATE email_provider_settings
         SET last_success_at = ?, updated_at = ?
         WHERE organization_id = ?`,
      )
      .run(now, now, input.organizationId);
  } else {
    await db
      .prepare(
        `UPDATE email_provider_settings
         SET last_failure_at = ?, last_failure_reason = ?, updated_at = ?
         WHERE organization_id = ?`,
      )
      .run(now, safeReason, now, input.organizationId);
  }
}
