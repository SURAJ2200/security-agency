import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PG_BIN = "/usr/lib/postgresql/12/bin";
const HAS_LOCAL_PG_BIN = existsSync(`${PG_BIN}/initdb`) && existsSync(`${PG_BIN}/pg_ctl`);
const PG_PORT = 55440;
const PG_DIR = `/tmp/vitest_sc_seq_${process.pid}`;

process.env.DB_HOST = process.env.TEST_PG_HOST || "127.0.0.1";
process.env.DB_PORT = process.env.TEST_PG_PORT || String(HAS_LOCAL_PG_BIN ? PG_PORT : 5432);
process.env.DB_NAME = process.env.TEST_PG_DATABASE || "sentricore_seq_test";
process.env.DB_USER = process.env.TEST_PG_USER || "postgres";
process.env.DB_PASSWORD = process.env.TEST_PG_PASSWORD || "";
process.env.SENTRICORE_DB_INIT_MODE = "external";
process.env.AUTH_SKIP_EMAIL_VERIFICATION = "true";

let app: typeof import("../../app.js").app;
let pool: typeof import("../../db/index.js").pool;
let classifyConfirmedSyntheticRecords: typeof import("../../services/data-isolation.js").classifyConfirmedSyntheticRecords;

const ADMIN_TOKEN = "seq-admin-token";

function auth(token = ADMIN_TOKEN) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function sha(t: string) {
  return createHash("sha256").update(t).digest("hex");
}

function extractNum(code: string): number {
  const m = /^[GSC]-(\d+)$/.exec(code);
  if (!m) throw new Error(`Invalid sequential code: ${code}`);
  return Number(m[1]);
}

describe("Automatic Sequential Display ID Generation (Real PostgreSQL)", () => {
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
      execFileSync(`${PG_BIN}/createdb`, ["-h", "127.0.0.1", "-p", String(PG_PORT), "-U", "postgres", "sentricore_seq_test"], {
        stdio: "ignore",
      });
    }

    const dbMod = await import("../../db/index.js");
    pool = dbMod.pool;

    // 1. Load baseline schema WITHOUT the sequential display IDs block so we can seed existing G-1..G-25, S-1..S-5, C-1..C-5 first
    const schemaDir = resolve(process.cwd(), "src/db/schema");
    const schemaManifest = JSON.parse(readFileSync(resolve(schemaDir, "modules.json"), "utf8")) as { modules: string[] };
    for (const moduleName of schemaManifest.modules.filter((name) => name !== "sequential-display-ids.sql")) {
      await pool.query(readFileSync(resolve(schemaDir, moduleName), "utf8"));
    }

    await pool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_seq', 'Sequential Security');
      INSERT INTO branches (id, organization_id, name, code, city, state, status)
        VALUES ('br_seq', 'org_seq', 'Central Branch', 'CTR', 'Noida', 'UP', 'active');
      INSERT INTO users (id, email, password_hash, full_name, role, organization_id, branch_id, portal_access, is_active)
        VALUES ('usr_seq_sa', 'sa@seq.test', 'x', 'Super Admin', 'super_admin', 'org_seq', 'br_seq', 'admin', 1),
               ('usr_seq_sales', 'sales@seq.test', 'x', 'Sales Mgr', 'sales_manager', 'org_seq', 'br_seq', 'admin', 1);
      INSERT INTO sessions (id, user_id, token_hash, expires_at)
        VALUES ('sess_seq_sa', 'usr_seq_sa', '${sha(ADMIN_TOKEN)}', '2030-01-01T00:00:00.000Z');
    `);

    // Seed existing G-1..G-25, S-1..S-5, C-1..C-5 synthetic records
    for (let i = 1; i <= 25; i++) {
      await pool.query(
        `INSERT INTO users (id, email, password_hash, full_name, role, organization_id, branch_id, portal_access, is_active, is_demo)
         VALUES ($1, $2, 'x', $3, 'security_guard', 'org_seq', 'br_seq', 'employee', 1, 1)`,
        [`usr_e2e_g_${i}`, `g${i}@e2e.invalid`, `Existing Guard ${i}`],
      );
      await pool.query(
        `INSERT INTO employees (id, organization_id, branch_id, user_id, employee_code, full_name, designation, status, verification_status, training_status, data_scope, hire_date)
         VALUES ($1, 'org_seq', 'br_seq', $2, $3, $4, 'Security Guard', 'active', 'synthetic_bypass', 'synthetic_bypass', 'test', '2026-01-01')`,
        [`emp_e2e_guard_${i}`, `usr_e2e_g_${i}`, `G-${i}`, `Existing Guard ${i}`],
      );
    }
    for (let i = 1; i <= 5; i++) {
      await pool.query(
        `INSERT INTO employees (id, organization_id, branch_id, user_id, employee_code, full_name, designation, status, verification_status, training_status, data_scope, hire_date)
         VALUES ($1, 'org_seq', 'br_seq', NULL, $2, $3, 'Field Supervisor', 'active', 'synthetic_bypass', 'synthetic_bypass', 'test', '2026-01-01')`,
        [`emp_e2e_sup_${i}`, `S-${i}`, `Existing Supervisor ${i}`],
      );
      await pool.query(
        `INSERT INTO clients (id, organization_id, branch_id, client_code, name, status, data_scope, is_demo)
         VALUES ($1, 'org_seq', 'br_seq', $2, $3, 'active', 'test', 1)`,
        [`cli_e2e_${i}`, `C-${i}`, `Existing Client ${i}`],
      );
    }

    // 2. Apply the new migration on top of the pre-existing data (twice to verify idempotency)
    const migrationSql = readFileSync(
      resolve(process.cwd(), "../../supabase/migrations/20261217000003_sequential_display_ids.sql"),
      "utf8",
    );
    await pool.query(migrationSql);
    await pool.query(migrationSql);
    await dbMod.markDatabasePrepared();

    app = (await import("../../app.js")).app;
    classifyConfirmedSyntheticRecords = (await import("../../services/data-isolation.js")).classifyConfirmedSyntheticRecords;
  }, 45_000);

  afterAll(async () => {
    if (pool) await pool.end().catch(() => {});
    if (HAS_LOCAL_PG_BIN && !process.env.TEST_PG_HOST) {
      spawnSync(`${PG_BIN}/pg_ctl`, ["-D", `${PG_DIR}/data`, "stop", "-m", "fast"], { stdio: "ignore" });
      rmSync(PG_DIR, { recursive: true, force: true });
    }
  });

  it("initializes sequence counters from existing G-25, S-5, C-5 without modifying existing records", async () => {
    const seqRows = (await pool.query(`SELECT sequence_key, prefix, last_value FROM display_id_sequences ORDER BY sequence_key`)).rows;
    expect(seqRows).toEqual([
      { sequence_key: "client", prefix: "C", last_value: 5 },
      { sequence_key: "guard", prefix: "G", last_value: 25 },
      { sequence_key: "supervisor", prefix: "S", last_value: 5 },
    ]);

    const g1 = (await pool.query(`SELECT id, user_id, employee_code, data_scope FROM employees WHERE id = 'emp_e2e_guard_1'`)).rows[0];
    expect(g1).toEqual({ id: "emp_e2e_guard_1", user_id: "usr_e2e_g_1", employee_code: "G-1", data_scope: "test" });

    const c5 = (await pool.query(`SELECT id, client_code, data_scope FROM clients WHERE id = 'cli_e2e_5'`)).rows[0];
    expect(c5).toEqual({ id: "cli_e2e_5", client_code: "C-5", data_scope: "test" });
  });

  it("auto-generates G-26+, S-6+, C-6+ across single create, recruitment conversion, signup, and CRM flows while ignoring manual IDs", async () => {
    // Admin single guard create (ignoring caller-provided employee_code)
    const gRes = await app.request("/api/employees/admin", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({
        full_name: "New Guard 26",
        designation: "Security Guard",
        employee_code: "MANUAL-OVERRIDE-999",
      }),
    });
    expect(gRes.status).toBe(201);
    const gJson = (await gRes.json()) as any;
    expect(gJson.employeeCode).toBe("G-26");

    // Admin single supervisor create
    const sRes = await app.request("/api/employees/admin", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({
        full_name: "New Supervisor 6",
        designation: "Field Supervisor",
        employee_code: "MANUAL-SUP-999",
      }),
    });
    expect(sRes.status).toBe(201);
    const sJson = (await sRes.json()) as any;
    expect(sJson.employeeCode).toBe("S-6");

    // Admin single client create
    const cRes = await app.request("/api/clients/admin", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({
        name: "New Client Six Pvt Ltd",
        client_code: "MANUAL-CLI-999",
        industry: "Logistics",
      }),
    });
    expect(cRes.status).toBe(201);
    const cJson = (await cRes.json()) as any;
    expect(cJson.clientCode).toBe("C-6");

    // Recruitment conversion -> Guard -> G-27
    await pool.query(`
      INSERT INTO job_listings (id, organization_id, branch_id, title, designation, location, description, status)
        VALUES ('job_seq_1', 'org_seq', 'br_seq', 'Night Guard', 'Security Guard', 'Noida', 'Duty', 'open');
      INSERT INTO job_applications (id, job_listing_id, applicant_name, email, phone, status)
        VALUES ('app_seq_1', 'job_seq_1', 'Converted Guard 27', 'conv27@seq.test', '9999900027', 'selected');
    `);
    const convRes = await app.request("/api/recruitment/applications/app_seq_1/convert-to-employee", {
      method: "POST",
      headers: auth(),
    });
    expect(convRes.status).toBe(201);
    const convJson = (await convRes.json()) as any;
    expect(convJson.employeeCode).toBe("G-27");

    // Signup flow -> Field Supervisor -> S-7
    const signSupRes = await app.request("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Signup Supervisor Seven",
        email: "sup7@seq.test",
        phone: "9999900007",
        password: "Password123!",
        confirmPassword: "Password123!",
        accountType: "supervisor",
      }),
    });
    expect(signSupRes.status).toBe(201);
    const signEmp = (await pool.query(
      `SELECT u.id AS user_id, u.employee_id, e.employee_code FROM users u JOIN employees e ON e.id = u.employee_id WHERE u.email = 'sup7@seq.test'`,
    )).rows[0];
    expect(signEmp.employee_code).toBe("S-7");
    expect(signEmp.employee_id).toBeTruthy();

    // CRM contract approval creating new client -> C-7
    await pool.query(`
      INSERT INTO deployment_requests (
        id, request_code, status, industry_type, organization_name, contact_name, contact_email, contact_phone,
        location_address, city, state, pincode, shift_type, start_date, contract_months
      ) VALUES (
        'dreq_seq_1', 'REQ-SEQ-1', 'quoted', 'IT Park', 'CRM Sequential Tech', 'Amit', 'amit@crm.test', '9811111111',
        'Plot 9', 'Noida', 'UP', '201301', '8h', '2027-01-01', 12
      );
      INSERT INTO quotations (
        id, deployment_request_id, quote_code, amount, valid_until, status, approval_status
      ) VALUES (
        'qt_seq_1', 'dreq_seq_1', 'QT-SEQ-1', 50000, '2027-02-01', 'accepted', 'approved'
      );
    `);
    const crmRes = await app.request("/api/crm/contracts/approve", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ quotationId: "qt_seq_1" }),
    });
    expect(crmRes.status).toBe(201);
    const crmJson = (await crmRes.json()) as any;
    const crmClient = (await pool.query(`SELECT client_code FROM clients WHERE id = $1`, [crmJson.clientId])).rows[0];
    expect(crmClient.client_code).toBe("C-7");
  });

  it("never reuses deleted G, S, or C display IDs", async () => {
    // Delete G-27 (app_seq_1 employee), S-6, and C-6
    const emp27 = (await pool.query(`SELECT id FROM employees WHERE employee_code = 'G-27'`)).rows[0];
    await pool.query(`UPDATE job_applications SET converted_employee_id = NULL WHERE converted_employee_id = $1`, [emp27.id]);
    await pool.query(`DELETE FROM employee_private_details WHERE employee_id IN (SELECT id FROM employees WHERE employee_code IN ('G-27', 'S-6'))`);
    await pool.query(`DELETE FROM employees WHERE employee_code IN ('G-27', 'S-6')`);
    await pool.query(`DELETE FROM clients WHERE client_code = 'C-6'`);

    // Next Guard must be G-28 (not G-27), Supervisor must be S-8 (not S-6/S-7), Client must be C-8 (not C-6/C-7)
    const gRes = await app.request("/api/employees/admin", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ full_name: "Post Delete Guard", designation: "Security Guard" }),
    });
    expect(((await gRes.json()) as any).employeeCode).toBe("G-28");

    const sRes = await app.request("/api/employees/admin", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ full_name: "Post Delete Supervisor", designation: "Field Supervisor" }),
    });
    expect(((await sRes.json()) as any).employeeCode).toBe("S-8");

    const cRes = await app.request("/api/clients/admin", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ name: "Post Delete Client" }),
    });
    expect(((await cRes.json()) as any).clientCode).toBe("C-8");
  });

  it("allocates unique monotonic codes under concurrent requests without duplicates", async () => {
    const guardPromises = Array.from({ length: 8 }, (_, idx) =>
      app.request("/api/employees/admin", {
        method: "POST",
        headers: auth(),
        body: JSON.stringify({ full_name: `Concurrent Guard ${idx}`, designation: "Security Guard" }),
      }),
    );
    const supPromises = Array.from({ length: 4 }, (_, idx) =>
      app.request("/api/employees/admin", {
        method: "POST",
        headers: auth(),
        body: JSON.stringify({ full_name: `Concurrent Sup ${idx}`, designation: "Field Supervisor" }),
      }),
    );
    const clientPromises = Array.from({ length: 6 }, (_, idx) =>
      app.request("/api/clients/admin", {
        method: "POST",
        headers: auth(),
        body: JSON.stringify({ name: `Concurrent Client ${idx}` }),
      }),
    );

    const [gResponses, sResponses, cResponses] = await Promise.all([
      Promise.all(guardPromises),
      Promise.all(supPromises),
      Promise.all(clientPromises),
    ]);

    const gCodes = await Promise.all(
      gResponses.map(async (r) => {
        expect(r.status).toBe(201);
        return ((await r.json()) as any).employeeCode as string;
      }),
    );
    const sCodes = await Promise.all(
      sResponses.map(async (r) => {
        expect(r.status).toBe(201);
        return ((await r.json()) as any).employeeCode as string;
      }),
    );
    const cCodes = await Promise.all(
      cResponses.map(async (r) => {
        expect(r.status).toBe(201);
        return ((await r.json()) as any).clientCode as string;
      }),
    );

    expect(new Set(gCodes).size).toBe(8);
    expect(gCodes.map(extractNum).sort((a, b) => a - b)).toEqual([29, 30, 31, 32, 33, 34, 35, 36]);

    expect(new Set(sCodes).size).toBe(4);
    expect(sCodes.map(extractNum).sort((a, b) => a - b)).toEqual([9, 10, 11, 12]);

    expect(new Set(cCodes).size).toBe(6);
    expect(cCodes.map(extractNum).sort((a, b) => a - b)).toEqual([9, 10, 11, 12, 13, 14]);
  });

  it("supports API bulk imports and SQL batch inserts atomically", async () => {
    const bulkEmpRes = await app.request("/api/employees/admin/bulk-import", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({
        employees: [
          { full_name: "Bulk Guard A", designation: "Security Guard" },
          { full_name: "Bulk Sup A", designation: "Field Supervisor" },
          { full_name: "Bulk Guard B", designation: "Head Guard" },
          { full_name: "Bulk Sup B", designation: "Supervisor" },
        ],
      }),
    });
    expect(bulkEmpRes.status).toBe(201);
    const bulkEmpJson = (await bulkEmpRes.json()) as any;
    expect(bulkEmpJson.importedCount).toBe(4);
    expect(bulkEmpJson.employees.map((e: any) => e.employeeCode)).toEqual(["G-37", "S-13", "G-38", "S-14"]);

    const bulkCliRes = await app.request("/api/clients/admin/bulk-import", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({
        clients: [
          { name: "Bulk Client A" },
          { name: "Bulk Client B" },
          { name: "Bulk Client C" },
        ],
      }),
    });
    expect(bulkCliRes.status).toBe(201);
    const bulkCliJson = (await bulkCliRes.json()) as any;
    expect(bulkCliJson.importedCount).toBe(3);
    expect(bulkCliJson.clients.map((c: any) => c.clientCode)).toEqual(["C-15", "C-16", "C-17"]);

    // Direct SQL multi-row batch insert omitting employee_code / client_code triggers PostgreSQL BEFORE INSERT assignment
    const sqlBatchEmp = await pool.query(`
      INSERT INTO employees (id, organization_id, branch_id, full_name, designation, status)
      VALUES
        ('emp_sql_batch_1', 'org_seq', 'br_seq', 'SQL Batch Guard', 'Security Guard', 'active'),
        ('emp_sql_batch_2', 'org_seq', 'br_seq', 'SQL Batch Sup', 'Field Supervisor', 'active')
      RETURNING id, employee_code
    `);
    expect(sqlBatchEmp.rows).toEqual([
      { id: "emp_sql_batch_1", employee_code: "G-39" },
      { id: "emp_sql_batch_2", employee_code: "S-15" },
    ]);

    const sqlBatchCli = await pool.query(`
      INSERT INTO clients (id, organization_id, branch_id, name, status)
      VALUES
        ('cli_sql_batch_1', 'org_seq', 'br_seq', 'SQL Batch Client 1', 'active'),
        ('cli_sql_batch_2', 'org_seq', 'br_seq', 'SQL Batch Client 2', 'active')
      RETURNING id, client_code
    `);
    expect(sqlBatchCli.rows).toEqual([
      { id: "cli_sql_batch_1", client_code: "C-18" },
      { id: "cli_sql_batch_2", client_code: "C-19" },
    ]);
  });

  it("preserves production/test data isolation independently of G/S/C prefixes and remains compatible with listing APIs", async () => {
    await classifyConfirmedSyntheticRecords("org_seq");

    const syntheticGuard = (await pool.query(`SELECT employee_code, data_scope FROM employees WHERE id = 'emp_e2e_guard_1'`)).rows[0];
    const prodGuard = (await pool.query(`SELECT employee_code, data_scope FROM employees WHERE employee_code = 'G-26'`)).rows[0];
    const prodClient = (await pool.query(`SELECT client_code, data_scope FROM clients WHERE client_code = 'C-8'`)).rows[0];

    expect(syntheticGuard).toEqual({ employee_code: "G-1", data_scope: "test" });
    expect(prodGuard).toEqual({ employee_code: "G-26", data_scope: "production" });
    expect(prodClient).toEqual({ client_code: "C-8", data_scope: "production" });

    const guardsListRes = await app.request("/api/employees/admin?role=guard", { headers: auth() });
    expect(guardsListRes.status).toBe(200);
    const guardsList = ((await guardsListRes.json()) as any).employees as any[];
    expect(guardsList.some((e) => e.employee_code === "G-26")).toBe(true);
    expect(guardsList.some((e) => e.employee_code === "S-8")).toBe(false);

    const supsListRes = await app.request("/api/employees/admin?role=supervisor", { headers: auth() });
    expect(supsListRes.status).toBe(200);
    const supsList = ((await supsListRes.json()) as any).employees as any[];
    expect(supsList.some((e) => e.employee_code === "S-8")).toBe(true);
    expect(supsList.some((e) => e.employee_code === "G-26")).toBe(false);

    const clientsListRes = await app.request("/api/clients/admin", { headers: auth() });
    expect(clientsListRes.status).toBe(200);
    const clientsList = ((await clientsListRes.json()) as any).clients as any[];
    expect(clientsList.some((c) => c.client_code === "C-8")).toBe(true);
  });
});
