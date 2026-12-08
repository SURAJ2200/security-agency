import { Hono } from "hono";
import { db, nowIso } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";

export const notificationRoutes = new Hono();

notificationRoutes.use("*", requireAuth);

notificationRoutes.get("/", async (c) => {
  const user = c.get("user");
  const rows = await db
    .prepare(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
    )
    .all(user.id) as Array<Record<string, unknown>>;
  return c.json({
    notifications: rows.map((r) => ({ ...r, meta: JSON.parse(String(r.meta || "{}")) })),
  });
});

notificationRoutes.post("/:id/read", async (c) => {
  const user = c.get("user");
  await db.prepare(
    `UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?`,
  ).run(nowIso(), c.req.param("id"), user.id);
  return c.json({ ok: true });
});

notificationRoutes.post("/read-all", async (c) => {
  const user = c.get("user");
  await db.prepare(
    `UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`,
  ).run(nowIso(), user.id);
  return c.json({ ok: true });
});
