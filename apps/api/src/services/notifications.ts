import { db, id, nowIso } from "../db/index.js";

export type NotifyInput = {
  userId: string;
  title: string;
  body: string;
  category: string;
  meta?: Record<string, unknown>;
  channels?: Array<"in_app" | "email" | "sms" | "whatsapp">;
};

export function notify(input: NotifyInput) {
  const notificationId = id("ntf_");
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, body, category, meta, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    notificationId,
    input.userId,
    input.title,
    input.body,
    input.category,
    JSON.stringify(input.meta || {}),
    nowIso(),
  );

  const channels = input.channels || ["in_app", "email"];
  for (const channel of channels) {
    const status = channel === "in_app" ? "delivered" : "queued_demo";
    db.prepare(
      `INSERT INTO notification_deliveries (id, notification_id, channel, status, provider, attempts)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      id("ndl_"),
      notificationId,
      channel,
      status,
      channel === "in_app" ? "app" : "demo_adapter",
      channel === "in_app" ? 1 : 0,
    );
  }

  return notificationId;
}

export function notifyRole(role: string, payload: Omit<NotifyInput, "userId">) {
  const users = db
    .prepare(`SELECT id FROM users WHERE role = ? AND is_active = 1`)
    .all(role) as Array<{ id: string }>;
  return users.map((u) => notify({ ...payload, userId: u.id }));
}
