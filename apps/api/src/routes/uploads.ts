import { createClient } from "@supabase/supabase-js";
import { Hono } from "hono";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { requireAuth } from "../middleware/auth.js";
import { audit } from "../services/audit.js";

export const uploadRoutes = new Hono();

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const INSECURE_SIGNING_SECRETS = new Set([
  "Secret123",
  "change-me-in-production",
  "set-strong-one-time-setup-secret",
]);

function isProductionEnvironment(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
}

export function getSigningSecret(): string | null {
  const dedicatedSecret = process.env.UPLOAD_SIGNING_SECRET?.trim();
  if (!dedicatedSecret) return null;
  if (INSECURE_SIGNING_SECRETS.has(dedicatedSecret)) return null;

  if (isProductionEnvironment()) {
    return dedicatedSecret;
  }

  // Local HMAC signing may be disabled explicitly or use a dedicated secret.
  // Development fallback to JWT_SECRET is intentionally prohibited too so
  // upload signing is always isolated from authentication signing.
  return dedicatedSecret;
}

function getSupabaseStorageClient() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

function sign(objectKey: string, expiresAt: number) {
  const secret = getSigningSecret();
  if (!secret) return null;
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
  if (typeof user.organization_id !== "string" || !user.organization_id.trim()) {
    return c.json({ error: "Forbidden: organization context is required" }, 403);
  }
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Invalid upload request" }, 400);
  }
  const contentType = String(body.contentType || "");
  const filename = String(body.filename || "upload.bin").replace(/[^a-zA-Z0-9._-]/g, "_");

  if (!ALLOWED_TYPES.includes(contentType)) {
    return c.json({ error: "Unsupported file type" }, 400);
  }
  if (/\.(exe|sh|bat|js|php)$/i.test(filename)) {
    return c.json({ error: "Executable uploads are blocked" }, 400);
  }

  const organizationId = user.organization_id.trim();
  const objectKey = `private/${organizationId}/${user.id}/${Date.now()}-${randomBytes(4).toString("hex")}-${filename}`;
  const expiresAt = Date.now() + 10 * 60 * 1000;

  const supabase = getSupabaseStorageClient();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "sentricore-evidence";
  if (supabase) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(objectKey);
    if (!error && data?.signedUrl) {
      await audit(user.id, "signed_url", "upload", objectKey, { contentType, expiresAt, provider: "supabase" });
      return c.json({
        uploadUrl: data.signedUrl,
        objectKey,
        expiresAt,
        provider: "supabase",
        note: "Private Supabase Storage signed upload URL issued.",
      });
    }
  }

  const signature = sign(objectKey, expiresAt);
  if (!signature) {
    return c.json({ error: "Upload storage is not configured" }, 503);
  }
  await audit(user.id, "signed_url", "upload", objectKey, { contentType, expiresAt, provider: "local_hmac" });

  return c.json({
    uploadUrl: `/api/uploads/demo-put?key=${encodeURIComponent(objectKey)}&exp=${expiresAt}&sig=${signature}`,
    objectKey,
    expiresAt,
    provider: "local_hmac",
    note: "Signed URL required. Demo sink does not persist binary bodies unless Supabase Storage credentials are configured.",
  });
});

uploadRoutes.get("/download-url", requireAuth, async (c) => {
  const user = c.get("user");
  const key = c.req.query("key") || "";
  if (typeof user.organization_id !== "string" || !user.organization_id.trim()) {
    return c.json({ error: "Forbidden or invalid object key" }, 403);
  }

  const organizationId = user.organization_id.trim();
  const organizationPrefix = `private/${organizationId}/`;
  if (!key || key.includes("..") || !key.startsWith(organizationPrefix)) {
    return c.json({ error: "Forbidden or invalid object key" }, 403);
  }

  const supabase = getSupabaseStorageClient();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "sentricore-evidence";
  if (supabase) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(key, 600);
    if (!error && data?.signedUrl) {
      await audit(user.id, "signed_download_url", "upload", key, { provider: "supabase" });
      return c.json({ downloadUrl: data.signedUrl, objectKey: key, expiresInSeconds: 600, provider: "supabase" });
    }
  }

  const expiresAt = Date.now() + 10 * 60 * 1000;
  const sig = sign(key, expiresAt);
  if (!sig) {
    return c.json({ error: "Upload storage is not configured" }, 503);
  }
  return c.json({
    downloadUrl: `/api/uploads/demo-put?key=${encodeURIComponent(key)}&exp=${expiresAt}&sig=${sig}`,
    objectKey: key,
    expiresInSeconds: 600,
    provider: "local_hmac",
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
  const expectedSignature = sign(key, exp);
  if (!expectedSignature || !safeEqual(expectedSignature, sig)) {
    return c.json({ error: "Unauthorized", message: "Invalid upload signature" }, 401);
  }

  return c.json({ ok: true, stored: false, mode: "demo", objectKey: key });
});
