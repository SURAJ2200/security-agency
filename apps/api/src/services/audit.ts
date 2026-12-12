import { db, id, nowIso } from "../db/index.js";

const SENSITIVE_KEYS = new Set([
  "password",
  "password_hash",
  "newPassword",
  "currentPassword",
  "token",
  "token_hash",
  "secret",
  "api_key",
  "apiKey",
  "bank_account",
  "account_number",
  "ifsc",
  "aadhaar",
]);

export function redactSensitive<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitive(item)) as unknown as T;
  }
  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k) || k.toLowerCase().includes("secret") || k.toLowerCase().includes("token")) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactSensitive(v);
      }
    }
    return out as T;
  }
  return input;
}

export async function audit(
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId?: string,
  meta?: Record<string, unknown>,
) {
  const safeMeta = redactSensitive(meta || {});
  await db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, meta, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id("aud_"),
    actorUserId,
    action,
    entityType,
    entityId || null,
    JSON.stringify(safeMeta),
    nowIso(),
  );
}

export async function auditExtended(params: {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  organizationId?: string | null;
  branchId?: string | null;
  requestId?: string | null;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
  meta?: Record<string, unknown>;
}) {
  await db.prepare(
    `INSERT INTO audit_logs (
       id, actor_user_id, action, entity_type, entity_id,
       organization_id, branch_id, request_id, previous_value, new_value, reason, meta, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id("aud_"),
    params.actorUserId,
    params.action,
    params.entityType,
    params.entityId ?? null,
    params.organizationId ?? null,
    params.branchId ?? null,
    params.requestId ?? null,
    params.previousValue !== undefined ? JSON.stringify(redactSensitive(params.previousValue)) : null,
    params.newValue !== undefined ? JSON.stringify(redactSensitive(params.newValue)) : null,
    params.reason ?? null,
    JSON.stringify(redactSensitive(params.meta ?? {})),
    nowIso(),
  );
}

export async function recordSecurityEvent(params: {
  organizationId?: string | null;
  userId?: string | null;
  eventType: string;
  severity?: "info" | "warning" | "critical";
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown>;
}) {
  await db.prepare(
    `INSERT INTO security_events (id, organization_id, user_id, event_type, severity, ip_address, user_agent, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id("sec_"),
    params.organizationId ?? null,
    params.userId ?? null,
    params.eventType,
    params.severity ?? "info",
    params.ipAddress ?? null,
    params.userAgent ?? null,
    JSON.stringify(redactSensitive(params.details ?? {})),
    nowIso(),
  );
}
