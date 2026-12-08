import { Hono } from "hono";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { requireAuth } from "../middleware/auth.js";
import { audit } from "../services/audit.js";

export const uploadRoutes = new Hono();

const ALLOWED_TYPES = ["image/jpeg", "image/png", "application/pdf"];

function sign(objectKey: string, expiresAt: number) {
  const secret = process.env.UPLOAD_SIGNING_SECRET || process.env.JWT_SECRET || "demo-upload-secret";
  return createHmac("sha256", secret).update(`${objectKey}:${expiresAt}`).digest("hex");
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

uploadRoutes.post("/signed-url", requireAuth, async (c) => {
  const user = c.get("user");
  const body = await c.req.json();
  const contentType = String(body.contentType || "");
  const filename = String(body.filename || "upload.bin");

  if (!ALLOWED_TYPES.includes(contentType)) {
    return c.json({ error: "Unsupported file type" }, 400);
  }
  if (/\.(exe|sh|bat|js|php)$/i.test(filename)) {
    return c.json({ error: "Executable uploads are blocked" }, 400);
  }

  const objectKey = `private/${user.organization_id || "org"}/${user.id}/${Date.now()}-${randomBytes(4).toString("hex")}-${filename}`;
  const expiresAt = Date.now() + 10 * 60 * 1000;
  const signature = sign(objectKey, expiresAt);

  await audit(user.id, "signed_url", "upload", objectKey, { contentType, expiresAt });

  return c.json({
    uploadUrl: `/api/uploads/demo-put?key=${encodeURIComponent(objectKey)}&exp=${expiresAt}&sig=${signature}`,
    objectKey,
    expiresAt,
    note: "Signed URL required. Demo sink does not persist binary bodies.",
  });
});

uploadRoutes.put("/demo-put", async (c) => {
  const key = c.req.query("key") || "";
  const exp = Number(c.req.query("exp") || 0);
  const sig = c.req.query("sig") || "";

  if (!key || !exp || !sig) {
    return c.json({ error: "Unauthorized", message: "Signed upload URL required" }, 401);
  }
  if (Date.now() > exp) {
    return c.json({ error: "Unauthorized", message: "Signed URL expired" }, 401);
  }
  if (!safeEqual(sign(key, exp), sig)) {
    return c.json({ error: "Unauthorized", message: "Invalid upload signature" }, 401);
  }

  return c.json({ ok: true, stored: false, mode: "demo", objectKey: key });
});
