import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";

const supabaseMocks = vi.hoisted(() => ({
  createSignedUrl: vi.fn(),
  createSignedUploadUrl: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: supabaseMocks.createClient,
}));
vi.mock("../../middleware/auth.js", () => ({
  requireAuth: async (_c: unknown, next: () => Promise<void>) => next(),
}));
vi.mock("../../services/audit.js", () => ({ audit: vi.fn(async () => {}) }));

import { getSigningSecret, uploadRoutes } from "../uploads.js";

function makeApp(user: Record<string, unknown>) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("user", user as any);
    await next();
  });
  app.route("/uploads", uploadRoutes);
  return app;
}

describe("private upload security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("UPLOAD_SIGNING_SECRET", "");
    vi.stubEnv("JWT_SECRET", "a-separate-jwt-secret");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  });

  it("rejects the legacy default upload signing secret", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPLOAD_SIGNING_SECRET", "Secret123");
    vi.stubEnv("JWT_SECRET", "a-valid-separate-jwt-secret");

    expect(getSigningSecret()).toBeNull();
  });

  it("rejects placeholder signing configuration", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPLOAD_SIGNING_SECRET", "change-me-in-production");

    expect(getSigningSecret()).toBeNull();
  });

  it("requires dedicated signing configuration in production without JWT fallback", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPLOAD_SIGNING_SECRET", "");
    vi.stubEnv("JWT_SECRET", "jwt-must-never-be-used-for-uploads");

    const app = makeApp({ id: "usr_1", organization_id: "org_1" });
    const response = await app.request("/uploads/download-url?key=private/org_1/file.pdf");

    expect(response.status).toBe(503);
  });

  it("fails closed for a missing organization ID", async () => {
    vi.stubEnv("UPLOAD_SIGNING_SECRET", "local-test-upload-signing-secret");
    const app = makeApp({ id: "usr_1", organization_id: null });

    const response = await app.request("/uploads/download-url?key=private/org_1/file.pdf");

    expect(response.status).toBe(403);
  });

  it("blocks cross-organization download keys", async () => {
    vi.stubEnv("UPLOAD_SIGNING_SECRET", "local-test-upload-signing-secret");
    const app = makeApp({ id: "usr_1", organization_id: "org_a" });

    const response = await app.request("/uploads/download-url?key=private/org_b/file.pdf");

    expect(response.status).toBe(403);
  });

  it("issues a local HMAC URL only for an organization-owned key", async () => {
    vi.stubEnv("UPLOAD_SIGNING_SECRET", "local-test-upload-signing-secret");
    const app = makeApp({ id: "usr_1", organization_id: "org_a" });

    const response = await app.request("/uploads/download-url?key=private/org_a/file.pdf");
    const json = await response.json() as any;

    expect(response.status).toBe(200);
    expect(json.provider).toBe("local_hmac");
    expect(json.downloadUrl).toContain("sig=");
  });

  it("preserves Supabase signed URL behavior", async () => {
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-test-key");
    supabaseMocks.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://project.supabase.co/storage/v1/object/sign/private/org_a/file.pdf" },
      error: null,
    });
    supabaseMocks.createClient.mockReturnValue({
      storage: {
        from: vi.fn(() => ({
          createSignedUrl: supabaseMocks.createSignedUrl,
          createSignedUploadUrl: supabaseMocks.createSignedUploadUrl,
        })),
      },
    });

    const app = makeApp({ id: "usr_1", organization_id: "org_a" });
    const response = await app.request("/uploads/download-url?key=private/org_a/file.pdf");
    const json = await response.json() as any;

    expect(response.status).toBe(200);
    expect(json.provider).toBe("supabase");
    expect(json.downloadUrl).toContain("signed");
    expect(supabaseMocks.createSignedUrl).toHaveBeenCalledWith("private/org_a/file.pdf", 600);
  });

  it("rejects an empty organization ID on signed upload creation", async () => {
    vi.stubEnv("UPLOAD_SIGNING_SECRET", "local-test-upload-signing-secret");
    const app = makeApp({ id: "usr_1", organization_id: "" });

    const response = await app.request("/uploads/signed-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentType: "application/pdf", filename: "file.pdf" }),
    });

    expect(response.status).toBe(403);
  });
});
