import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { db } from "../db/index.js";
import {
  executeAutomationJob,
  getOrCreateAutomationSettings,
  processDueAutomationRetries,
  type CronJobType,
} from "../services/cron-automation.js";
import type { DataScope } from "../services/data-isolation.js";

export const cronRoutes = new Hono();

function verifyCronSecret(authHeader: string | undefined): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return {
      ok: false,
      status: 503,
      error: "CRON_SECRET is not configured for server-to-server scheduler execution",
    };
  }
  const token = String(authHeader || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return { ok: false, status: 401, error: "Unauthorized cron invocation" };
  }
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Invalid cron authorization token" };
  }
  return { ok: true };
}

async function handleScheduledCron(jobType: CronJobType, c: any) {
  const auth = verifyCronSecret(c.req.header("Authorization"));
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }

  const reqOrgId = c.req.query("organizationId");
  const scopeParam = c.req.query("scope");
  const orgs = reqOrgId
    ? ((await db.prepare(`SELECT id FROM organizations WHERE id = ?`).all(reqOrgId)) as Array<{ id: string }>)
    : ((await db.prepare(`SELECT id FROM organizations`).all()) as Array<{ id: string }>);

  const executionSource = c.req.header("x-vercel-cron") ? "vercel_cron" : "external_cron";
  const results: Array<Record<string, any>> = [];

  for (const org of orgs) {
    const settings = await getOrCreateAutomationSettings(org.id);
    const scopes: DataScope[] = [];
    if (scopeParam === "production" || scopeParam === "test") {
      scopes.push(scopeParam);
    } else {
      if (settings.process_production_scope) scopes.push("production");
      if (settings.process_test_scope) scopes.push("test");
    }

    for (const dataScope of scopes) {
      try {
        // Also pick up any overdue automatic retries cleanly
        if (jobType !== "dispatch") {
          await processDueAutomationRetries({ organizationId: org.id, dataScope }).catch(() => {});
        }
        const res = await executeAutomationJob({
          organizationId: org.id,
          jobType,
          executionSource,
          dataScope,
        });
        results.push({ organizationId: org.id, dataScope, ...res });
      } catch (err) {
        results.push({
          organizationId: org.id,
          dataScope,
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return c.json({ ok: true, jobType, executionSource, results });
}

cronRoutes.get("/dispatch", (c) => handleScheduledCron("dispatch", c));
cronRoutes.post("/dispatch", (c) => handleScheduledCron("dispatch", c));
cronRoutes.get("/tick", (c) => handleScheduledCron("tick", c));
cronRoutes.post("/tick", (c) => handleScheduledCron("tick", c));
cronRoutes.get("/morning", (c) => handleScheduledCron("morning", c));
cronRoutes.post("/morning", (c) => handleScheduledCron("morning", c));
cronRoutes.get("/night", (c) => handleScheduledCron("night", c));
cronRoutes.post("/night", (c) => handleScheduledCron("night", c));
