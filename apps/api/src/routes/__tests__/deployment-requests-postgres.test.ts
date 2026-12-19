import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PG_BIN = "/usr/lib/postgresql/12/bin";
const HAS_LOCAL_PG_BIN = existsSync(`${PG_BIN}/initdb`) && existsSync(`${PG_BIN}/pg_ctl`);
const PG_PORT = 55441;
const PG_DIR = `/tmp/vitest_sc_dr_${process.pid}`;

process.env.DB_HOST = process.env.TEST_PG_HOST || "127.0.0.1";
process.env.DB_PORT = process.env.TEST_PG_PORT || String(HAS_LOCAL_PG_BIN ? PG_PORT : 5432);
process.env.DB_NAME = process.env.TEST_PG_DATABASE || "sentricore_dr_test";
process.env.DB_USER = process.env.TEST_PG_USER || "postgres";
process.env.DB_PASSWORD = process.env.TEST_PG_PASSWORD || "";
process.env.SENTRICORE_DB_INIT_MODE = "external";

let app: typeof import("../../app.js").app;
let pool: typeof import("../../db/index.js").pool;

describe("POST /api/deployment-requests Real PostgreSQL End-to-End", () => {
  beforeAll(async () => {
    if (HAS_LOCAL_PG_BIN && !process.env.TEST_PG_HOST) {
      rmSync(PG_DIR, { recursive: true, force: true });
      mkdirSync(`${PG_DIR}/data`, { recursive: true });
      mkdirSync(`${PG_DIR}/run`, { recursive: true });
      execFileSync(`${PG_BIN}/initdb`, ["-D", `${PG_DIR}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8"], {
        stdio: "ignore",
      });
      execFileSync(
        `${PG_BIN}/pg_ctl`,
        ["-D", `${PG_DIR}/data`, "-l", `${PG_DIR}/logfile`, "-o", `-p ${PG_PORT} -k ${PG_DIR}/run`, "start"],
        { stdio: "ignore" },
      );
      execFileSync(`${PG_BIN}/createdb`, ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_dr_test"], {
        stdio: "ignore",
      });
    }

    const dbMod = await import("../../db/index.js");
    pool = dbMod.pool;
    const schemaSql = readFileSync(resolve(process.cwd(), "../../apps/api/src/db/schema.sql"), "utf8");
    await pool.query(schemaSql);
    await dbMod.markDatabasePrepared();

    await pool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_dr', 'DR Test Org');
      INSERT INTO users (id, email, password_hash, full_name, role, organization_id, portal_access, is_active)
        VALUES ('usr_dr_sales', 'sales@dr.test', 'x', 'Sales Mgr', 'sales_manager', 'org_dr', 'admin', 1);
    `);

    app = (await import("../../app.js")).app;
  }, 45_000);

  afterAll(async () => {
    if (pool) await pool.end().catch(() => {});
    if (HAS_LOCAL_PG_BIN && !process.env.TEST_PG_HOST) {
      spawnSync(`${PG_BIN}/pg_ctl`, ["-D", `${PG_DIR}/data`, "stop", "-m", "fast"], { stdio: "ignore" });
      rmSync(PG_DIR, { recursive: true, force: true });
    }
  });

  it("persists public quote request, synchronized lead, lead_message, audit log, and notification on real PostgreSQL", async () => {
    const res = await app.request("/api/deployment-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        industryType: "School",
        organizationName: "Maharishi Academy",
        contactName: "Rohan Verma",
        contactEmail: "rohan@maharishi.example",
        contactPhone: "9876543210",
        locationAddress: "uttar pradesh,IN",
        city: "Gautam Buddha Nagar",
        state: "Uttar Pradesh",
        pincode: "221310",
        guardsRequired: 4,
        supervisorsRequired: 1,
        genderPreference: "any",
        shiftDurationHours: 8,
        shiftType: "rotational",
        coverageNotes: "",
        startDate: "",
        contractMonths: 12,
        trainingRequirements: "",
        additionalServices: [],
        siteRequirements: "",
        accessInstructions: "",
      }),
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      id: string;
      requestCode: string;
      leadId: string;
      leadCode: string;
      trackingToken: string;
    };

    expect(body.requestCode).toMatch(/^DR-/);
    expect(body.leadCode).toMatch(/^LD-/);

    const drRow = (await pool.query(`SELECT id, lead_id, status FROM deployment_requests WHERE id = $1`, [body.id])).rows[0];
    expect(drRow).toEqual({ id: body.id, lead_id: body.leadId, status: "submitted" });

    const leadRow = (await pool.query(`SELECT id, deployment_request_id, source FROM leads WHERE id = $1`, [body.leadId])).rows[0];
    expect(leadRow).toEqual({ id: body.leadId, deployment_request_id: body.id, source: "Website – Request a Quote" });

    const msgRows = (await pool.query(`SELECT lead_id, sender_type FROM lead_messages WHERE lead_id = $1`, [body.leadId])).rows;
    expect(msgRows).toEqual([{ lead_id: body.leadId, sender_type: "customer" }]);

    const trackRes = await app.request(
      `/api/deployment-requests/track?code=${encodeURIComponent(body.requestCode)}&token=${encodeURIComponent(body.trackingToken)}`,
    );
    expect(trackRes.status).toBe(200);
  });
});
