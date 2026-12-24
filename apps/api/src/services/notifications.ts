import { db, id, nowIso } from "../db/index.js";
import { isQaExternalSideEffectsDisabled } from "./qa-context.js";

export type NotifyInput = {
  userId: string;
  title: string;
  body: string;
  category: string;
  meta?: Record<string, unknown>;
  channels?: Array<"in_app" | "email" | "sms" | "whatsapp">;
  dedupeKey?: string;
};

export async function notify(input: NotifyInput) {
  if (isQaExternalSideEffectsDisabled()) {
    // In QA simulation runs, suppress all external SMS/email/push side effects and prevent notifying real production users
    return id("ntf_qa_suppressed_");
  }
  if (input.dedupeKey) {
    const existing = await db.prepare(`SELECT id FROM notifications WHERE dedupe_key = ? LIMIT 1`).get(input.dedupeKey) as { id: string } | undefined;
    if (existing) return existing.id;
  }
  const notificationId = id("ntf_");
  const channels = input.channels || ["in_app", "email"];

  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO notifications
       (id, user_id, title, body, category, meta, dedupe_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      notificationId,
      input.userId,
      input.title,
      input.body,
      input.category,
      JSON.stringify(input.meta || {}),
      input.dedupeKey || null,
      nowIso(),
    );

    if (channels.length > 0) {
      const rows = channels.map(channel => [
        id("ndl_"),
        notificationId,
        channel,
        channel === "in_app" ? "delivered" : "queued_demo",
        channel === "in_app" ? "app" : "demo_adapter",
        channel === "in_app" ? 1 : 0,
      ]);

      const placeholders = rows
        .map(() => "(?, ?, ?, ?, ?, ?)")
        .join(", ");

      await db.prepare(`
        INSERT INTO notification_deliveries
          (id, notification_id, channel, status, provider, attempts)
        VALUES ${placeholders}
      `).run(...rows.flat());
    }
  })();

  return notificationId;
}

export type NotificationDispatchResult = {
  sentCount: number;
  failedCount: number;
  failures: Array<{ userId: string; title: string; error: string }>;
};

export async function dispatchNotifications(
  items: NotifyInput[],
  maxRetries = 2,
): Promise<NotificationDispatchResult> {
  let sentCount = 0;
  const failures: Array<{ userId: string; title: string; error: string }> = [];

  for (const item of items) {
    let delivered = false;
    let lastErr = "";
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await notify(item);
        delivered = true;
        sentCount += 1;
        break;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 30 * (attempt + 1)));
        }
      }
    }
    if (!delivered) {
      failures.push({ userId: item.userId, title: item.title, error: lastErr || "Delivery failed" });
    }
  }

  return {
    sentCount,
    failedCount: failures.length,
    failures,
  };
}

export async function notifyRole(
  role: string,
  payload: Omit<NotifyInput, "userId">,
  organizationId: string | null
) {
  if (isQaExternalSideEffectsDisabled()) {
    return [];
  }
  if (!organizationId?.trim()) {
    console.error("[notifications] Missing organization scope", { role });
    return [];
  }

  const users = await db.prepare(`
    SELECT id FROM users
    WHERE role = ?
      AND is_active = 1
      AND organization_id = ?
  `).all(role, organizationId) as Array<{ id: string }>;

  if (!users.length) return [];

  const channels = payload.channels || ["in_app", "email"];
  const ids: string[] = [];
  const notifications: unknown[][] = [];
  const deliveries: unknown[][] = [];
  const createdAt = nowIso();
  const meta = JSON.stringify(payload.meta || {});

  for (const user of users) {
    const notificationId = id("ntf_");
    ids.push(notificationId);

    notifications.push([
      notificationId, user.id, payload.title,
      payload.body, payload.category, meta, createdAt
    ]);

    for (const channel of channels) {
      deliveries.push([
        id("ndl_"), notificationId, channel,
        channel === "in_app" ? "delivered" : "queued_demo",
        channel === "in_app" ? "app" : "demo_adapter",
        channel === "in_app" ? 1 : 0
      ]);
    }
  }

  await db.transaction(async () => {
    for (let i = 0; i < notifications.length; i += 1000) {
      const batch = notifications.slice(i, i + 1000);
      const values = batch.map(() =>
        "(?, ?, ?, ?, ?, ?, ?)"
      ).join(", ");

      await db.prepare(`
        INSERT INTO notifications
          (id, user_id, title, body, category, meta, created_at)
        VALUES ${values}
      `).run(...batch.flat());
    }

    for (let i = 0; i < deliveries.length; i += 1000) {
      const batch = deliveries.slice(i, i + 1000);
      const values = batch.map(() =>
        "(?, ?, ?, ?, ?, ?)"
      ).join(", ");

      await db.prepare(`
        INSERT INTO notification_deliveries
          (id, notification_id, channel, status, provider, attempts)
        VALUES ${values}
      `).run(...batch.flat());
    }
  })();

  return ids;
}
