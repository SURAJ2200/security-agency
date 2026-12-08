import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";

export const publicRoutes = new Hono();

publicRoutes.get("/jobs", async (c) => {
  const jobs = await db
    .prepare(`SELECT id, title, location, description, created_at FROM job_listings WHERE status = 'open'`)
    .all();
  return c.json({ jobs });
});

publicRoutes.post("/jobs/:id/apply", async (c) => {
  const body = await c.req.json();
  const job = await db.prepare(`SELECT id FROM job_listings WHERE id = ? AND status = 'open'`).get(c.req.param("id"));
  if (!job) return c.json({ error: "Job not found" }, 404);
  const appId = id("app_");
  await db.prepare(
    `INSERT INTO job_applications (id, job_listing_id, applicant_name, email, phone, status, notes, created_at)
     VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?)`,
  ).run(
    appId,
    c.req.param("id"),
    body.applicantName,
    body.email,
    body.phone,
    body.notes || null,
    nowIso(),
  );
  return c.json({ id: appId }, 201);
});

publicRoutes.get("/settings/branding", async (c) => {
  const org = await db
    .prepare(
      `SELECT id, name, legal_name, display_name, tagline, email, phone, website, logo_url
       FROM organizations LIMIT 1`,
    )
    .get() as
    | {
        id: string;
        name: string;
        legal_name: string | null;
        display_name: string | null;
        tagline: string | null;
        email: string | null;
        phone: string | null;
        website: string | null;
        logo_url: string | null;
      }
    | undefined;
  const row = await db.prepare(`SELECT value FROM system_settings WHERE key = 'branding'`).get() as
    | { value: string }
    | undefined;
  const fallback = row ? JSON.parse(row.value) : {};
  return c.json({
    branding: {
      ...fallback,
      name: org?.display_name || org?.name || fallback.name || "SentriCore Security",
      legalName: org?.legal_name || org?.name || fallback.legalName || "SentriCore Security",
      tagline: org?.tagline || fallback.tagline || "Smarter Security. Stronger Protection.",
      email: org?.email || fallback.email || null,
      phone: org?.phone || fallback.phone || null,
      website: org?.website || fallback.website || null,
      logoUrl: org?.logo_url || fallback.logoUrl || null,
    },
  });
});
