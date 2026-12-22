#!/usr/bin/env node
/**
 * SentriCore Single-Command Automated QA Runner (`pnpm qa`)
 * Executes:
 *   1. Full monorepo build (`pnpm build`)
 *   2. Workspace lint (`pnpm lint`)
 *   3. Full API & Real PostgreSQL test suite (`pnpm --filter @sentricore/api test`)
 *   4. Ephemeral isolated PostgreSQL + API + Web static bundle + Headless Chromium Browser E2E verification
 * Generates `qa-reports/qa-report.json`, `qa-reports/qa-report.html`, and failed screenshots in `qa-reports/screenshots/`.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import { extname, join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const REPORTS_DIR = join(ROOT, "qa-reports");
const SCREENSHOTS_DIR = join(REPORTS_DIR, "screenshots");
mkdirSync(SCREENSHOTS_DIR, { recursive: true });

const SKIP_STATIC_STEPS = process.argv.includes("--browser-only");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function findChromiumBinary() {
  if (process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }
  const cacheRoot = join(os.homedir(), ".cache/ms-playwright");
  if (existsSync(cacheRoot)) {
    const dirs = readdirSync(cacheRoot).filter((d) => d.startsWith("chromium"));
    for (const d of dirs) {
      const candidate = join(cacheRoot, d, "chrome-linux/chrome");
      if (existsSync(candidate)) return candidate;
    }
  }
  for (const bin of ["google-chrome", "chromium", "chromium-browser"]) {
    const res = spawnSync("which", [bin], { encoding: "utf8" });
    if (res.status === 0 && res.stdout.trim()) return res.stdout.trim();
  }
  return null;
}

function runCommandStep(name, cmd, args) {
  const startedAt = Date.now();
  const res = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
  const durationMs = Date.now() - startedAt;
  const ok = res.status === 0;
  return {
    name,
    status: ok ? "passed" : "failed",
    durationMs,
    exitCode: res.status ?? 1,
    summary: (res.stdout || "").split("\n").slice(-12).join("\n"),
    error: ok ? null : (res.stderr || res.stdout || "").slice(-1500),
  };
}

class MinimalCdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.events = new Map();
  }

  async connect() {
    if (typeof globalThis.WebSocket !== "function") {
      throw new Error("Node WebSocket global required (Node 21+)");
    }
    await new Promise((resolveConn, rejectConn) => {
      const ws = new globalThis.WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener("open", () => resolveConn());
      ws.addEventListener("error", (err) => rejectConn(err));
      ws.addEventListener("message", (evt) => {
        const msg = JSON.parse(String(evt.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
          else res(msg.result);
        } else if (msg.method && this.events.has(msg.method)) {
          for (const fn of this.events.get(msg.method)) fn(msg.params);
        }
      });
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    }
    return res?.result?.value;
  }

  async screenshot(filePath) {
    const res = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(filePath, Buffer.from(res.data, "base64"));
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

async function waitForCondition(fn, timeoutMs = 10000, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn().catch(() => false);
    if (val) return val;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

function sha(t) {
  return createHash("sha256").update(t).digest("hex");
}

async function runBrowserSuite() {
  const pgBin = "/usr/lib/postgresql/12/bin";
  const chromeBin = findChromiumBinary();
  if (!chromeBin) {
    return [
      {
        name: "Browser E2E Suite",
        status: "skipped",
        durationMs: 0,
        error: "Chromium binary not found",
      },
    ];
  }
  if (!existsSync(`${pgBin}/initdb`)) {
    return [
      {
        name: "Browser E2E Suite",
        status: "skipped",
        durationMs: 0,
        error: "PostgreSQL 12 local binary not installed for disposable DB",
      },
    ];
  }

  const webDist = join(ROOT, "apps/web/dist");
  const apiEntry = join(ROOT, "apps/api/dist/index.js");
  if (!existsSync(webDist) || !existsSync(apiEntry)) {
    return [
      {
        name: "Browser E2E Suite",
        status: "failed",
        durationMs: 0,
        error: "Build artifacts missing; run pnpm build first",
      },
    ];
  }

  const qaPgPort = 55449;
  const qaWebPort = 55179;
  const qaPgDir = `/tmp/qa_sc_pg_${process.pid}`;
  const qaChromeDir = `/tmp/qa_sc_chrome_${process.pid}`;
  let httpServer = null;
  let chromeProc = null;
  let pgPool = null;
  const results = [];

  try {
    // 1. Start isolated ephemeral Postgres cluster
    rmSync(qaPgDir, { recursive: true, force: true });
    mkdirSync(`${qaPgDir}/data`, { recursive: true });
    mkdirSync(`${qaPgDir}/run`, { recursive: true });
    execFileSync(`${pgBin}/initdb`, ["-D", `${qaPgDir}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8"], { stdio: "ignore" });
    execFileSync(`${pgBin}/pg_ctl`, ["-D", `${qaPgDir}/data`, "-l", `${qaPgDir}/logfile`, "-o", `-p ${qaPgPort} -k ${qaPgDir}/run`, "start"], { stdio: "ignore" });
    execFileSync(`${pgBin}/createdb`, ["-h", "127.0.0.1", "-p", String(qaPgPort), "-U", "postgres", "sentricore_qa"], { stdio: "ignore" });

    process.env.DB_HOST = "127.0.0.1";
    process.env.DB_PORT = String(qaPgPort);
    process.env.DB_NAME = "sentricore_qa";
    process.env.DB_USER = "postgres";
    process.env.DB_PASSWORD = "";
    process.env.SENTRICORE_DB_INIT_MODE = "external";
    process.env.JWT_SECRET = "qa-runner-secret-at-least-32-chars";

    const dbMod = await import(join(ROOT, "apps/api/dist/db/index.js"));
    pgPool = dbMod.pool;
    const schemaDir = join(ROOT, "apps/api/src/db/schema");
    const { modules } = JSON.parse(readFileSync(join(schemaDir, "modules.json"), "utf8"));
    for (const m of modules) {
      await pgPool.query(readFileSync(join(schemaDir, m), "utf8"));
    }
    for (const mig of [
      "supabase/migrations/20261216000001_simplified_operational_workflow.sql",
      "supabase/migrations/20261216000002_phase2_attendance_payroll_automation.sql",
      "supabase/migrations/20261217000001_cron_reliability_and_dirty_queue.sql",
      "supabase/migrations/20261217000002_manual_attendance_and_stabilization.sql",
      "supabase/migrations/20261221000002_performance_and_stabilization_indexes.sql",
    ]) {
      await pgPool.query(readFileSync(join(ROOT, mig), "utf8"));
    }
    dbMod.markDatabasePrepared();

    // Seed QA fixtures covering BUG-001..008, BUG-011, BUG-013 across all portals
    const todayIst = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const adminToken = "qa-admin-token";
    const supToken = "qa-sup-token";
    const empToken = "qa-emp-token";
    const clientToken = "qa-client-token";

    await pgPool.query(`
      INSERT INTO organizations (id, name) VALUES ('org_qa', 'SentriCore QA Org');
      INSERT INTO branches (id, organization_id, name, code, city, state, status) VALUES ('br_qa', 'org_qa', 'HQ', 'HQ', 'Noida', 'UP', 'active');
      INSERT INTO users (id, email, full_name, password_hash, role, portal_access, organization_id, branch_id, is_active, is_demo) VALUES
        ('u_adm_qa', 'adm@qa.local', 'QA Admin', 'x', 'super_admin', 'admin', 'org_qa', 'br_qa', 1, 0),
        ('u_sup_qa', 'sup@qa.local', 'Rajesh Sup', 'x', 'field_supervisor', 'supervisor', 'org_qa', 'br_qa', 1, 1),
        ('u_emp_qa', 'emp@qa.local', 'Deepak Guard', 'x', 'security_guard', 'employee', 'org_qa', 'br_qa', 1, 1),
        ('u_cli_qa', 'cli@qa.local', 'QA Client', 'x', 'client_org_admin', 'client', 'org_qa', 'br_qa', 1, 1);

      INSERT INTO employees (id, user_id, organization_id, branch_id, employee_code, full_name, designation, phone, status, training_status, verification_status, hire_date, data_scope) VALUES
        ('emp_sup_qa', 'u_sup_qa', 'org_qa', 'br_qa', 'S-1', 'Rajesh Sharma', 'Field Supervisor', '9999990001', 'active', 'completed', 'verified', '2026-01-01', 'test'),
        ('emp_g1_qa', 'u_emp_qa', 'org_qa', 'br_qa', 'G-1', 'Deepak Verma', 'Security Guard', '9999990002', 'active', 'completed', 'verified', '2026-01-01', 'test');

      UPDATE users SET employee_id = 'emp_sup_qa' WHERE id = 'u_sup_qa';
      UPDATE users SET employee_id = 'emp_g1_qa' WHERE id = 'u_emp_qa';

      INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES
        ('s_adm_qa', 'u_adm_qa', '${sha(adminToken)}', '2028-01-01T00:00:00.000Z'),
        ('s_sup_qa', 'u_sup_qa', '${sha(supToken)}', '2028-01-01T00:00:00.000Z'),
        ('s_emp_qa', 'u_emp_qa', '${sha(empToken)}', '2028-01-01T00:00:00.000Z'),
        ('s_cli_qa', 'u_cli_qa', '${sha(clientToken)}', '2028-01-01T00:00:00.000Z');

      INSERT INTO clients (id, organization_id, branch_id, client_code, name, status, data_scope, is_demo) VALUES
        ('cl_qa', 'org_qa', 'br_qa', 'C-1', 'QA Apex Tower', 'active', 'test', 1);
      UPDATE users SET client_id = 'cl_qa' WHERE id = 'u_cli_qa';
      INSERT INTO client_sites (id, client_id, branch_id, name, address, city, state, status, latitude, longitude, geofence_radius_m, qr_token, required_guards, required_supervisors, data_scope) VALUES
        ('site_qa', 'cl_qa', 'br_qa', 'QA Main Gate', 'Sector 62', 'Noida', 'UP', 'active', 28.62, 77.36, 200, 'qr_qa', 2, 1, 'test');
      INSERT INTO client_account_memberships (id, client_id, user_id, role, status) VALUES ('cam_qa', 'cl_qa', 'u_cli_qa', 'client_org_admin', 'active');
      INSERT INTO supervisor_site_assignments (id, supervisor_employee_id, site_id, status, effective_from) VALUES
        ('ssa_qa', 'emp_sup_qa', 'site_qa', 'active', '2026-01-01');
      INSERT INTO contracts (id, client_id, contract_code, start_date, end_date, amount, status, approval_status, guards_count, supervisors_count, data_scope) VALUES
        ('ctr_qa', 'cl_qa', 'CTR-QA-1', '2026-01-01', '2028-01-01', 120000, 'active', 'approved', 2, 1, 'test');
      INSERT INTO deployments (id, organization_id, contract_id, client_id, site_id, employee_id, supervisor_id, designation, shift_start, shift_end, start_date, end_date, status, pending_shift_assignment, data_scope) VALUES
        ('dep_qa_g1', 'org_qa', 'ctr_qa', 'cl_qa', 'site_qa', 'emp_g1_qa', 'emp_sup_qa', 'Security Guard', '08:00', '20:00', '2026-01-01', '2028-01-01', 'active', 0, 'test');
      INSERT INTO shifts (id, deployment_id, site_id, employee_id, supervisor_id, shift_group_id, name, shift_date, start_time, end_time, break_minutes, status) VALUES
        ('sh_qa_g1', 'dep_qa_g1', 'site_qa', 'emp_g1_qa', 'emp_sup_qa', 'grp_qa_1', 'Night Shift', '${todayIst}', '20:00', '08:00', 0, 'scheduled');
      INSERT INTO attendance (id, employee_id, site_id, shift_id, deployment_id, client_id, supervisor_id, type, recorded_at, duty_date, scheduled_start_time, scheduled_end_time, scheduled_work_minutes, validation_status, flagged, flag_reason, accuracy_meters, data_scope) VALUES
        ('att_qa_ci', 'emp_g1_qa', 'site_qa', 'sh_qa_g1', 'dep_qa_g1', 'cl_qa', 'emp_sup_qa', 'check_in', '${todayIst}T02:30:00.000Z', '${todayIst}', '08:00', '20:00', 720, 'needs_review', 1, 'Weak GPS signal', 310, 'test');
    `);

    // 2. Start unified Node HTTP server serving /api/* (Hono app) + built apps/web/dist SPA
    const { app } = await import(join(ROOT, "apps/api/dist/app.js"));
    httpServer = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || "/", `http://127.0.0.1:${qaWebPort}`);
        if (url.pathname.startsWith("/api")) {
          const chunks = [];
          for await (const ch of req) chunks.push(ch);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(",") : String(v));
          }
          const hReq = new Request(url.toString(), {
            method: req.method,
            headers,
            body: ["GET", "HEAD"].includes(req.method || "GET") ? undefined : body,
          });
          const hRes = await app.fetch(hReq);
          if (hRes.status >= 400) {
            const errClone = hRes.clone();
            console.error(`[QA API ${hRes.status}] ${req.method} ${url.pathname}:`, (await errClone.text()).slice(0, 300));
          }
          res.statusCode = hRes.status;
          hRes.headers.forEach((v, k) => res.setHeader(k, v));
          const buf = Buffer.from(await hRes.arrayBuffer());
          res.end(buf);
          return;
        }
        let filePath = join(webDist, url.pathname === "/" ? "index.html" : url.pathname);
        if (!existsSync(filePath) || readdirCheckIsDir(filePath)) {
          filePath = join(webDist, "index.html");
        }
        res.setHeader("Content-Type", MIME[extname(filePath)] || "application/octet-stream");
        res.end(readFileSync(filePath));
      } catch (e) {
        res.statusCode = 500;
        res.end(String(e));
      }
    });

    function readdirCheckIsDir(p) {
      try {
        readdirSync(p);
        return true;
      } catch {
        return false;
      }
    }

    await new Promise((r) => httpServer.listen(qaWebPort, "127.0.0.1", r));

    // 3. Launch Headless Chromium via CDP
    rmSync(qaChromeDir, { recursive: true, force: true });
    mkdirSync(qaChromeDir, { recursive: true });
    const cdpPort = 55333 + (process.pid % 1000);
    chromeProc = spawn(
      chromeBin,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-crash-reporter",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        `--remote-debugging-port=${cdpPort}`,
        "--remote-allow-origins=*",
        `--user-data-dir=${qaChromeDir}`,
        "--window-size=1440,900",
        "about:blank",
      ],
      {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          HOME: qaChromeDir,
          XDG_CONFIG_HOME: qaChromeDir,
          XDG_CACHE_HOME: qaChromeDir,
        },
      },
    );

    const pages = await waitForCondition(async () => {
      const r = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
      if (!r.ok) return false;
      const arr = await r.json();
      return Array.isArray(arr) && arr.length > 0 ? arr : false;
    }, 15000);
    if (!pages) throw new Error("Chromium CDP startup timeout");
    const target = pages.find((p) => p.type === "page") || pages[0];
    const cdp = new MinimalCdpClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    // In sandboxed Linux environments without an external route, Chromium may report navigator.onLine === false
    // even though 127.0.0.1 loopback works cleanly. Ensure local QA tests can reach /api/*.
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { Object.defineProperty(Navigator.prototype, 'onLine', { get: () => true, configurable: true }); } catch {}`,
    });

    const baseUrl = `http://127.0.0.1:${qaWebPort}`;
    // Navigate once to origin so localStorage is scoped to http://127.0.0.1
    await cdp.send("Page.navigate", { url: `${baseUrl}/` });
    await waitForCondition(() => cdp.evalJs(`document.readyState === 'complete'`), 8000);

    async function runBrowserCheck(name, slug, { token, path, checkExpr }) {
      const t0 = Date.now();
      try {
        await cdp.send("Network.setExtraHTTPHeaders", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (token) {
          await cdp.evalJs(`localStorage.setItem('sentricore_token', ${JSON.stringify(token)})`);
        } else {
          await cdp.evalJs(`localStorage.removeItem('sentricore_token')`);
        }
        await cdp.send("Page.navigate", { url: `${baseUrl}${path}` });
        const ok = await waitForCondition(() => cdp.evalJs(checkExpr), 10000);
        if (!ok) {
          const textSample = await cdp.evalJs(`document.body.innerText.slice(0, 600)`);
          throw new Error(`Condition false for ${path}. Body preview: ${textSample}`);
        }
        results.push({ name, status: "passed", durationMs: Date.now() - t0, error: null });
      } catch (err) {
        const shot = join(SCREENSHOTS_DIR, `${slug}.png`);
        await cdp.screenshot(shot).catch(() => {});
        results.push({
          name,
          status: "failed",
          durationMs: Date.now() - t0,
          screenshot: shot,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    await runBrowserCheck("Public Landing Page renders cleanly", "public-home", {
      token: null,
      path: "/",
      checkExpr: `document.body.innerText.trim().length > 50`,
    });

    await runBrowserCheck("Admin Duty Roster shows Compact Summary & Calendar without bulk daily rows", "admin-rosters", {
      token: adminToken,
      path: "/app/admin/rosters",
      checkExpr: `document.body.innerText.includes('Client & Site Assignment Summary') && document.body.innerText.includes('Duty Calendar') && document.body.innerText.includes('QA Apex Tower') && document.body.innerText.includes('Clear Filters') && !document.body.innerText.includes('Deepak Verma')`,
    });

    await runBrowserCheck("Admin Duty Roster Selected Date Modal shows Day/Night Tabs & Actions", "admin-roster-date-modal", {
      token: adminToken,
      path: `/app/admin/rosters?date=${encodeURIComponent(todayIst)}`,
      checkExpr: `document.body.innerText.includes('All Shifts') && document.body.innerText.includes('Day Shift') && document.body.innerText.includes('Night Shift') && document.body.innerText.includes('Deepak Verma') && document.body.innerText.includes('20:00') && document.body.innerText.includes('Edit Shift') && document.body.innerText.includes('Replace Guard') && document.body.innerText.includes('Assign Supervisor')`,
    });

    await runBrowserCheck("Admin Clients table shows unified manpower coverage columns", "admin-clients", {
      token: adminToken,
      path: "/app/admin/clients",
      checkExpr: `document.body.innerText.toLowerCase().includes('guards (assigned / required)') && document.body.innerText.toLowerCase().includes('supervisors (assigned / required)') && document.body.innerText.includes('QA Apex Tower')`,
    });

    await runBrowserCheck("Admin Direct Add Shift opens single-form assignment without prerequisite blocker", "admin-direct-add-shift", {
      token: adminToken,
      path: "/app/admin/rosters?clientId=cl_qa&siteId=site_qa&assign=1",
      checkExpr: `document.body.innerText.includes('Direct Manpower & Duty Shift Assignment') && document.body.innerText.includes('Reporting Supervisor (Oversight)') && document.body.innerText.includes('Remaining Guard Vacancies') && document.body.innerText.includes('CTR-QA-1')`,
    });

    await runBrowserCheck("Admin Consolidated Attendance renders All Dates & Outstanding Requests (BUG-006/007/008)", "admin-attendance", {
      token: adminToken,
      path: "/app/admin/duty/attendance",
      checkExpr: `document.body.innerText.includes('Outstanding Requests') && document.body.innerText.includes('All Dates') && document.body.innerText.includes('IST')`,
    });

    await runBrowserCheck("Supervisor My Guards shows authoritative 20:00-08:00 shift (BUG-001/004/005)", "supervisor-workforce", {
      token: supToken,
      path: "/app/supervisor/workforce",
      checkExpr: `document.body.innerText.includes('Deepak Verma') && document.body.innerText.includes('20:00') && document.body.innerText.includes('08:00')`,
    });

    await runBrowserCheck("Employee Attendance History formats timestamps in IST (BUG-003)", "employee-attendance", {
      token: empToken,
      path: "/app/employee/attendance",
      checkExpr: `document.body.innerText.includes('QA Main Gate') && document.body.innerText.includes('IST') && !document.body.innerText.includes('.000Z')`,
    });

    await runBrowserCheck("Client Workforce shows authoritative 20:00-08:00 shift (BUG-001)", "client-workforce", {
      token: clientToken,
      path: "/app/client/workforce",
      checkExpr: `document.body.innerText.includes('Deepak Verma') && document.body.innerText.includes('20:00')`,
    });

    cdp.close();
  } catch (err) {
    results.push({
      name: "Browser E2E Environment Setup",
      status: "failed",
      durationMs: 0,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    httpServer?.close();
    chromeProc?.kill("SIGKILL");
    await pgPool?.end().catch(() => {});
    if (existsSync(`${qaPgDir}/data`)) {
      try {
        execFileSync(`${pgBin}/pg_ctl`, ["-D", `${qaPgDir}/data`, "-m", "immediate", "stop"], { stdio: "ignore" });
      } catch {
        // ignore
      }
    }
    rmSync(qaPgDir, { recursive: true, force: true });
    rmSync(qaChromeDir, { recursive: true, force: true });
  }

  return results;
}

async function main() {
  const startedAt = new Date().toISOString();
  const steps = [];

  if (!SKIP_STATIC_STEPS) {
    steps.push(runCommandStep("Full Monorepo Build", "pnpm", ["build"]));
    steps.push(runCommandStep("Workspace ESLint & Oxlint", "pnpm", ["lint"]));
    steps.push(runCommandStep("API Unit & Real PostgreSQL Test Suite", "pnpm", ["--filter", "@sentricore/api", "test"]));
  }

  const browserResults = await runBrowserSuite();
  steps.push(...browserResults);

  const summary = {
    generatedAt: new Date().toISOString(),
    startedAt,
    total: steps.length,
    passed: steps.filter((s) => s.status === "passed").length,
    failed: steps.filter((s) => s.status === "failed").length,
    skipped: steps.filter((s) => s.status === "skipped").length,
    steps,
  };

  writeFileSync(join(REPORTS_DIR, "qa-report.json"), JSON.stringify(summary, null, 2));
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>SentriCore Automated QA Report</title>
<style>body{font-family:system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem;color:#0f172a}
.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700}
.passed{background:#dcfce7;color:#166534}.failed{background:#fee2e2;color:#991b1b}.skipped{background:#fef3c7;color:#92400e}
table{width:100%;border-collapse:collapse;margin-top:1rem}th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:14px}
th{background:#f8fafc}</style></head>
<body><h1>SentriCore Automated QA Report</h1>
<p>Generated: ${summary.generatedAt} | Total: ${summary.total} | Passed: <b>${summary.passed}</b> | Failed: <b>${summary.failed}</b> | Skipped: ${summary.skipped}</p>
<table><thead><tr><th>Check</th><th>Status</th><th>Duration</th><th>Details</th></tr></thead><tbody>
${steps
  .map(
    (s) =>
      `<tr><td>${s.name}</td><td><span class="badge ${s.status}">${s.status.toUpperCase()}</span></td><td>${s.durationMs || 0} ms</td><td><pre style="white-space:pre-wrap;margin:0;font-size:12px">${(s.error || "OK").replaceAll("<", "&lt;")}</pre></td></tr>`,
  )
  .join("\n")}
</tbody></table></body></html>`;
  writeFileSync(join(REPORTS_DIR, "qa-report.html"), html);

  console.log(`\nQA Runner complete: ${summary.passed}/${summary.total} passed, ${summary.failed} failed, ${summary.skipped} skipped`);
  console.log(`Reports saved to qa-reports/qa-report.json & qa-reports/qa-report.html`);
  if (summary.failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
