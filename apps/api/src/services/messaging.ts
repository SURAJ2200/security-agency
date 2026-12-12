import { db, id } from "../db/index.js";

export type Channel = "email" | "sms" | "whatsapp";

export type MessagePayload = {
  to: string;
  subject?: string;
  body: string;
  channel: Channel;
  notificationId?: string;
};

/**
 * Provider adapters. Without credentials, messages are logged as demo deliveries.
 */
export async function sendMessage(payload: MessagePayload) {
  const provider =
    payload.channel === "email"
      ? process.env.EMAIL_PROVIDER || "demo"
      : payload.channel === "sms"
        ? process.env.SMS_PROVIDER || "demo"
        : process.env.WHATSAPP_PROVIDER || "demo";

  const configured =
    (payload.channel === "email" && !!process.env.EMAIL_API_KEY) ||
    (payload.channel === "sms" && !!process.env.SMS_API_KEY) ||
    (payload.channel === "whatsapp" && !!process.env.WHATSAPP_API_KEY);

  let status = "queued_demo";
  let lastError: string | null = null;

  if (configured && provider !== "demo") {
    // Placeholder for real provider HTTP calls.
    status = "sent";
  } else {
    status = "queued_demo";
    lastError = "No provider credentials configured — demo adapter only";
  }

  if (payload.notificationId) {
    await db.prepare(
      `INSERT INTO notification_deliveries (id, notification_id, channel, status, provider, attempts, last_error)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
    ).run(
      id("ndl_"),
      payload.notificationId,
      payload.channel,
      status,
      provider,
      lastError,
    );
  }

  return { status, provider, configured };
}

export async function retryFailedDeliveries(limit = 20) {
  const rows = (await db
    .prepare(
      `SELECT * FROM notification_deliveries
       WHERE status IN ('queued_demo','failed') AND attempts < 3
       ORDER BY created_at ASC LIMIT ?`,
    )
    .all(limit)) as Array<{ id: string; attempts: number }>;

  for (const row of rows) {
    await db.prepare(
      `UPDATE notification_deliveries SET attempts = ?, status = 'queued_demo', last_error = ?
       WHERE id = ?`,
    ).run(row.attempts + 1, "Retry scheduled via demo adapter", row.id);
  }
  return { retried: rows.length };
}
