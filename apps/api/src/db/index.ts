import dotenv from "dotenv";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool, types, type PoolClient, type QueryResult } from "pg";
import { getQaVirtualNow } from "../services/qa-context.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load root .env when running inside monorepo packages (apps/api), then fallback to cwd
const rootEnvPath = resolve(__dirname, "../../../../.env");
if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}
dotenv.config();

// Parse PostgreSQL int8 (COUNT, etc.) and numeric (SUM/DECIMAL) as JS numbers for parity with SQLite
types.setTypeParser(20, (val) => parseInt(val, 10));
types.setTypeParser(1700, (val) => parseFloat(val));

function configuredPoolSize(fallback: number): number {
  const value = Number(process.env.DB_POOL_MAX || fallback);

  if (!Number.isSafeInteger(value) || value < 1 || value > 50) {
    throw new Error("DB_POOL_MAX must be an integer between 1 and 50");
  }

  return value;
}

function resolveDatabaseSslConfig(useSslByDefault: boolean): false | { rejectUnauthorized: boolean; ca?: string } | undefined {
  const certInline = process.env.DATABASE_CA_CERT?.trim();
  const certPath = process.env.DATABASE_CA_CERT_PATH?.trim() || process.env.PGSSLROOTCERT?.trim();
  let ca: string | undefined;

  if (certInline) {
    ca = certInline.replace(/\\n/g, "\n");
  } else if (certPath && existsSync(certPath)) {
    ca = readFileSync(certPath, "utf8");
  }

  if (ca) {
    return {
      ca,
      rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
    };
  }

  if (!useSslByDefault) {
    return undefined;
  }

  // Only allow insecure fallback if explicitly requested or running with default unconfigured Supabase pooler URL without CA.
  // When DB_SSL_REJECT_UNAUTHORIZED=true is set, enforce system CA bundle verification.
  const rejectUnauthorized =
    process.env.DB_SSL_REJECT_UNAUTHORIZED === "true" ? true : false;
  return { rejectUnauthorized };
}

function createPool(): Pool {
  const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";

  if (isProduction) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL environment variable is required in production");
    }
    return new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: resolveDatabaseSslConfig(true),
      max: configuredPoolSize(process.env.VERCEL === "1" ? 5 : 15),
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      keepAlive: true,
    });
  }

  if (process.env.DB_HOST) {
    const ssl = resolveDatabaseSslConfig(false);
    return new Pool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME || "sentricore",
      user: process.env.DB_USER || "postgres",
      password: process.env.DB_PASSWORD || "",
      ...(ssl ? { ssl } : {}),
      max: configuredPoolSize(10),
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      keepAlive: true,
    });
  }

  if (process.env.DATABASE_URL) {
    const useSsl =
      process.env.DATABASE_URL.includes("supabase.com") ||
      process.env.DATABASE_URL.includes("sslmode=require");
    return new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: resolveDatabaseSslConfig(useSsl),
      max: configuredPoolSize(10),
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      keepAlive: true,
    });
  }

  throw new Error(
    "PostgreSQL connection config missing. Set DB_HOST/DB_NAME/DB_USER/DB_PASSWORD or DATABASE_URL.",
  );
}

export const pool = createPool();
const txStorage = new AsyncLocalStorage<PoolClient>();

function resolveSchemaModules(): Array<{ name: string; path: string }> {
  const candidates = [
    join(__dirname, "schema"),
    join(process.cwd(), "apps/api/src/db/schema"),
    join(process.cwd(), "src/db/schema"),
  ];
  for (const candidate of candidates) {
    const manifestPath = join(candidate, "modules.json");
    if (!existsSync(manifestPath)) continue;

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { modules?: unknown };
    if (!Array.isArray(manifest.modules) || manifest.modules.length === 0) {
      throw new Error(`Invalid schema module manifest: ${manifestPath}`);
    }

    return manifest.modules.map((name: unknown) => {
      if (typeof name !== "string" || name !== name.split(/[\\/]/).at(-1) || !name.endsWith(".sql")) {
        throw new Error(`Invalid SQL schema module name in ${manifestPath}`);
      }
      const path = join(candidate, name);
      if (!existsSync(path)) throw new Error(`Missing SQL schema module: ${path}`);
      return { name, path };
    });
  }
  throw new Error(`Could not locate schema modules. Checked: ${candidates.join(", ")}`);
}

function normalizeParams(args: unknown[]): unknown[] {
  const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  return flat.map((v) => {
    if (v === undefined) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    return v;
  });
}

function replacePositionalPlaceholders(sql: string): string {
  let out = "";
  let idx = 1;
  let i = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      out += ch;
      if (ch === "\n") inLineComment = false;
      i++;
      continue;
    }

    if (inBlockComment) {
      out += ch;
      if (ch === "*" && next === "/") {
        out += "/";
        inBlockComment = false;
        i += 2;
        continue;
      }
      i++;
      continue;
    }

    if (inSingleQuote) {
      out += ch;
      if (ch === "'" && next === "'") {
        out += "'";
        i += 2;
        continue;
      }
      if (ch === "'") inSingleQuote = false;
      i++;
      continue;
    }

    if (inDoubleQuote) {
      out += ch;
      if (ch === '"' && next === '"') {
        out += '"';
        i += 2;
        continue;
      }
      if (ch === '"') inDoubleQuote = false;
      i++;
      continue;
    }

    if (ch === "-" && next === "-") {
      out += "--";
      inLineComment = true;
      i += 2;
      continue;
    }
    if (ch === "/" && next === "*") {
      out += "/*";
      inBlockComment = true;
      i += 2;
      continue;
    }
    if (ch === "'") {
      out += ch;
      inSingleQuote = true;
      i++;
      continue;
    }
    if (ch === '"') {
      out += ch;
      inDoubleQuote = true;
      i++;
      continue;
    }
    if (ch === "?") {
      out += `$${idx++}`;
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

export function translateSql(rawSql: string): string {
  let sql = rawSql
    .replace(
      /datetime\(\s*'now'\s*\)/gi,
      `to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    )
    .replace(
      /datetime\(\s*'now'\s*,\s*'([^']+)'\s*\)/gi,
      (_m, offset: string) =>
        `to_char((CURRENT_TIMESTAMP + interval '${offset}') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    )
    .replace(/date\(\s*'now'\s*\)/gi, `(CURRENT_DATE::text)`)
    .replace(
      /date\(\s*'now'\s*,\s*'([^']+)'\s*\)/gi,
      (_m, offset: string) => `((CURRENT_DATE + interval '${offset}')::date::text)`,
    );

  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(sql)) {
    sql = sql.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i, "INSERT INTO");
    if (!/\bON\s+CONFLICT\b/i.test(sql)) {
      sql = sql.replace(/;\s*$/, "") + " ON CONFLICT DO NOTHING";
    }
  }

  return replacePositionalPlaceholders(sql);
}

// Cache SQL translation only, never query results or authorization data.
const translatedSqlCache = new Map<string, string>();
function cachedTranslation(sql: string): string {
  const existing = translatedSqlCache.get(sql);
  if (existing !== undefined) return existing;
  const translated = translateSql(sql);
  if (sql.length <= 16384) {
    if (translatedSqlCache.size >= 512) {
      const oldest = translatedSqlCache.keys().next().value;
      if (oldest !== undefined) translatedSqlCache.delete(oldest);
    }
    translatedSqlCache.set(sql, translated);
  }
  return translated;
}

async function runQuery(sql: string, params: unknown[]): Promise<QueryResult> {
  const client = txStorage.getStore();
  const executor = client ?? pool;
  return executor.query(cachedTranslation(sql), normalizeParams(params));
}

export type RunResult = {
  changes: number;
};

export const db = {
  prepare(sql: string) {
    return {
      async get(...params: unknown[]): Promise<Record<string, any> | undefined> {
        const res = await runQuery(sql, params);
        return res.rows[0] as Record<string, any> | undefined;
      },
      async all(...params: unknown[]): Promise<Array<Record<string, any>>> {
        const res = await runQuery(sql, params);
        return res.rows as Array<Record<string, any>>;
      },
      async run(...params: unknown[]): Promise<RunResult> {
        const res = await runQuery(sql, params);
        return { changes: res.rowCount ?? 0 };
      },
    };
  },
  async exec(sql: string): Promise<void> {
    const client = txStorage.getStore();
    const executor = client ?? pool;
    await executor.query(sql);
  },
  transaction<T>(fn: () => Promise<T>): () => Promise<T> {
    return async () => {
      const existing = txStorage.getStore();
      if (existing) {
        const sp = `sp_${randomBytes(4).toString("hex")}`;
        await existing.query(`SAVEPOINT ${sp}`);
        try {
          const result = await fn();
          await existing.query(`RELEASE SAVEPOINT ${sp}`);
          return result;
        } catch (err) {
          await existing.query(`ROLLBACK TO SAVEPOINT ${sp}`);
          throw err;
        }
      }

      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await txStorage.run(client, fn);
        await client.query("COMMIT");
        return result;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    };
  },
};

export async function query<T extends Record<string, any> = Record<string, any>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await runQuery(sql, params);
  return res.rows as T[];
}

export async function queryOne<T extends Record<string, any> = Record<string, any>>(
  sql: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const res = await runQuery(sql, params);
  return res.rows[0] as T | undefined;
}

let schemaReadyPromise: Promise<void> | null = null;

export function databaseSchemaFingerprint(): string {
  const hash = createHash("sha256");
  for (const module of resolveSchemaModules()) {
    hash.update(module.name);
    hash.update("\0");
    hash.update(readFileSync(module.path, "utf8"));
    hash.update("\0");
  }
  return hash.digest("hex");
}

export async function markDatabasePrepared(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sentricore_schema_readiness (
      id TEXT PRIMARY KEY,
      fingerprint TEXT NOT NULL,
      prepared_at TEXT NOT NULL
    )
  `);

  await pool.query(`
    INSERT INTO sentricore_schema_readiness
      (id, fingerprint, prepared_at)
    VALUES ('current', $1, $2)
    ON CONFLICT (id) DO UPDATE SET
      fingerprint = excluded.fingerprint,
      prepared_at = excluded.prepared_at
  `, [databaseSchemaFingerprint(), nowIso()]);
}

export async function verifyDatabasePrepared(): Promise<void> {
  const result = await pool.query<{ fingerprint: string }>(`
    SELECT fingerprint
    FROM sentricore_schema_readiness
    WHERE id = 'current'
  `);

  if (result.rows[0]?.fingerprint !== databaseSchemaFingerprint()) {
    throw new Error("Database migration required");
  }
}

export async function initSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const modules = resolveSchemaModules();
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const module of modules) {
          await client.query(readFileSync(module.path, "utf8"));
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }

      const tplRes = await pool.query<{ c: number }>(`SELECT COUNT(*) as c FROM inspection_templates`);
      if ((tplRes.rows[0]?.c ?? 0) === 0) {
        const defaultChecklist = [
          { key: "required_guards_available", label: "Required guards available" },
          { key: "guards_at_posts", label: "Guards present at assigned posts" },
          { key: "uniform_condition", label: "Uniform condition" },
          { key: "id_cards_available", label: "Employee ID cards available" },
          { key: "required_equipment", label: "Required equipment available" },
          { key: "visitor_register", label: "Visitor register maintained" },
          { key: "entry_exit_procedures", label: "Entry and exit procedures followed" },
          { key: "patrol_completed", label: "Patrol responsibilities completed" },
          { key: "site_instructions_followed", label: "Site instructions followed" },
          { key: "emergency_contacts_available", label: "Relevant emergency contacts available" },
          { key: "outstanding_operational_issues", label: "No critical outstanding operational issues" },
          { key: "overall_inspection_result", label: "Overall inspection result" },
        ];
        await pool.query(
          `INSERT INTO inspection_templates (id, name, description, checklist_json, is_default)
           VALUES ($1, $2, $3, $4, 1)
           ON CONFLICT (id) DO NOTHING`,
          [
            "itpl_default_12",
            "Standard 12-Point Security Site Inspection",
            "Default RajCommando field inspection checklist covering staffing, uniform, ID, equipment, visitor logs, patrols and safety.",
            JSON.stringify(defaultChecklist),
          ],
        );
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const next = scryptSync(password, salt, 64);
  const prev = Buffer.from(hash, "hex");
  return prev.length === next.length && timingSafeEqual(prev, next);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function id(prefix = ""): string {
  return `${prefix}${randomBytes(8).toString("hex")}`;
}

export function nowIso(): string {
  const virtualNow = getQaVirtualNow();
  return (virtualNow ?? new Date()).toISOString();
}

export type DbUser = {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  role: string;
  organization_id: string | null;
  branch_id: string | null;
  client_id: string | null;
  employee_id: string | null;
  locale: string;
  mfa_enabled: number;
  is_active: number;
  department_id?: string | null;
  designation_id?: string | null;
  reporting_manager_id?: string | null;
  portal_access?: string | null;
  email_verified?: number;
  email_verified_at?: string | null;
};
