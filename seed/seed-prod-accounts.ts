import { pool, hashPassword } from "./index.js";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";

async function main() {
  const conn = await pool.connect();
  const credentials: string[] = [
    "role,email,password"
  ];

  const file = `${homedir()}/sentricore-e2e-accounts-${Date.now()}.csv`;

  try {
    await conn.query("BEGIN");
    await conn.query("SET LOCAL lock_timeout = '5s'");
    await conn.query("SET LOCAL statement_timeout = '30s'");
    await conn.query("SELECT pg_advisory_xact_lock(72612026)");

    const identity = await conn.query(
      "SELECT current_database() AS name"
    );

    if (
      process.env.NODE_ENV !== "production" ||
      identity.rows[0].name !== "postgres"
    ) {
      throw new Error("Unexpected database");
    }

    const org = "org_491d428266cd1bae";
    const branch = "br_223c4ebc424990f4";

    const employees = await conn.query(`
      SELECT id, full_name, email, designation, user_id
      FROM employees
      WHERE organization_id = $1
        AND branch_id = $2
        AND id ~ '^emp_e2e_(guard|sup)_[0-9]+$'
        AND full_name LIKE 'E2E TEST %'
    `, [org, branch]);

    const clients = await conn.query(`
      SELECT id, name, email
      FROM clients
      WHERE organization_id = $1
        AND branch_id = $2
        AND id ~ '^cli_e2e_[0-9]+$'
        AND name LIKE 'E2E TEST %'
    `, [org, branch]);

    if (
      employees.rows.length !== 30 ||
      clients.rows.length !== 5
    ) {
      throw new Error("Unexpected master data counts");
    }

    let created = 0;

    async function createAccount(
      id: string,
      email: string,
      name: string,
      role: string,
      employeeId: string | null,
      clientId: string | null
    ) {
      if (!email.endsWith("@example.invalid")) {
        throw new Error("Non-test email detected");
      }

      const password =
        randomBytes(24).toString("base64url") + "Aa1!";

      const result = await conn.query(`
        INSERT INTO users (
          id, email, password_hash, full_name,
          role, organization_id, branch_id,
          employee_id, client_id,
          is_demo, is_active, email_verified, locale
        )
        VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,1,0,0,'en'
        )
        ON CONFLICT (id) DO NOTHING
        RETURNING id
      `, [
        id, email, hashPassword(password),
        name, role, org, branch,
        employeeId, clientId
      ]);

      if (result.rowCount) {
        credentials.push(`${role},${email},${password}`);
        created++;
      } else {
        const existing = await conn.query(`
          SELECT id FROM users
          WHERE id = $1 AND email = $2
            AND role = $3 AND is_demo = 1
            AND organization_id = $4
            AND employee_id IS NOT DISTINCT FROM $5
            AND client_id IS NOT DISTINCT FROM $6
        `, [id, email, role, org, employeeId, clientId]);

        if (existing.rowCount !== 1) {
          throw new Error("Account ID collision");
        }
      }
    }

    for (const e of employees.rows) {
      const uid = `usr_${e.id}`;

      if (e.user_id && e.user_id !== uid) {
        throw new Error("Employee already linked to another account");
      }

      const role = e.id.startsWith("emp_e2e_sup_")
        ? "field_supervisor"
        : "security_guard";

      await createAccount(
        uid, e.email, e.full_name,
        role, e.id, null
      );

      await conn.query(`
        UPDATE employees SET user_id = $1
        WHERE id = $2
          AND (user_id IS NULL OR user_id = $1)
      `, [uid, e.id]);
    }

    for (const c of clients.rows) {
      const uid = `usr_${c.id}`;

      await createAccount(
        uid, c.email, c.name,
        "client_org_admin", null, c.id
      );

      await conn.query(`
        INSERT INTO client_account_memberships (
          id, user_id, client_id, role, status
        )
        VALUES ($1,$2,$3,'client_org_admin','active')
        ON CONFLICT (user_id, client_id) DO NOTHING
      `, [`mem_${c.id}`, uid, c.id]);
    }

    if (created > 0) {
      writeFileSync(file, credentials.join("\n") + "\n", {
        mode: 0o600,
        flag: "wx"
      });
    }

    await conn.query("COMMIT");

    console.log("===== ACCOUNTS CREATED =====");
    console.log("New accounts:", created);

    if (created > 0) {
      console.log("Private credentials file:", file);
    }

    console.log("New accounts are disabled.");
    console.log("SUCCESS: TEST PORTAL ACCOUNTS CREATED");

  } catch (error) {
    await conn.query("ROLLBACK");
    console.error("FAILED: TRANSACTION ROLLED BACK");
    throw error;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
