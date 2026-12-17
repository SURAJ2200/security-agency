import { pool } from "./index.js";

const ORG = "org_491d428266cd1bae";
const APPLY = process.argv.includes("--apply");

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("Production environment required");
  }

  const c = await pool.connect();

  try {
    await c.query("BEGIN");
    await c.query("SET LOCAL lock_timeout = '10s'");

    await c.query(`
      LOCK TABLE employees, clients
      IN SHARE ROW EXCLUSIVE MODE
    `);

    const database = await c.query(
      "SELECT current_database() AS name"
    );

    if (database.rows[0].name !== "postgres") {
      throw new Error("Unexpected database");
    }

    const columns = await c.query(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('employees', 'clients')
        AND column_name IN (
          'employee_code', 'client_code', 'code'
        )
    `);

    const employeeColumn = columns.rows.find(
      r => r.table_name === "employees"
        && r.column_name === "employee_code"
    )?.column_name || columns.rows.find(
      r => r.table_name === "employees"
        && r.column_name === "code"
    )?.column_name;

    const clientColumn = columns.rows.find(
      r => r.table_name === "clients"
        && r.column_name === "client_code"
    )?.column_name || columns.rows.find(
      r => r.table_name === "clients"
        && r.column_name === "code"
    )?.column_name;

    if (!employeeColumn || !clientColumn) {
      throw new Error("Display code columns not found");
    }

    const mappings = [
      ...Array.from({ length: 25 }, (_, i) => ({
        table: "employees",
        column: employeeColumn,
        id: `emp_e2e_guard_${i + 1}`,
        oldCode: `E2E-G-${i + 1}`,
        newCode: `G-${i + 1}`
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        table: "employees",
        column: employeeColumn,
        id: `emp_e2e_sup_${i + 1}`,
        oldCode: `E2E-SUP-${i + 1}`,
        newCode: `S-${i + 1}`
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        table: "clients",
        column: clientColumn,
        id: `cli_e2e_${i + 1}`,
        oldCode: `E2E-CLI-${i + 1}`,
        newCode: `C-${i + 1}`
      }))
    ];

    console.log(
      APPLY ? "\n=== APPLY MODE ===" : "\n=== DRY RUN ==="
    );

    const results = [];

    for (const m of mappings) {
      const current = await c.query(`
        SELECT id, ${m.column} AS current_code
        FROM ${m.table}
        WHERE id = $1
          AND organization_id = $2
          AND data_scope = 'test'
      `, [m.id, ORG]);

      if (current.rows.length !== 1) {
        throw new Error(`Record not found: ${m.id}`);
      }

      const oldCode = current.rows[0].current_code;

      if (
        oldCode !== m.oldCode &&
        oldCode !== m.newCode
      ) {
        throw new Error(
          `Unexpected existing code: ${m.id} / ${oldCode}`
        );
      }

      const duplicate = await c.query(`
        SELECT id FROM ${m.table}
        WHERE UPPER(${m.column}) = UPPER($1)
          AND id <> $2
      `, [m.newCode, m.id]);

      if (duplicate.rows.length > 0) {
        throw new Error(
          `Code already exists: ${m.newCode}`
        );
      }

      const updated = await c.query(`
        UPDATE ${m.table}
        SET ${m.column} = $1
        WHERE id = $2
          AND organization_id = $3
          AND data_scope = 'test'
      `, [m.newCode, m.id, ORG]);

      if (updated.rowCount !== 1) {
        throw new Error(`Update failed: ${m.id}`);
      }

      results.push({
        id: m.id,
        previous: oldCode,
        new: m.newCode
      });
    }

    for (const m of mappings) {
      const verified = await c.query(`
        SELECT id FROM ${m.table}
        WHERE id = $1
          AND ${m.column} = $2
          AND data_scope = 'test'
          AND organization_id = $3
      `, [m.id, m.newCode, ORG]);

      if (verified.rows.length !== 1) {
        throw new Error(
          `Verification failed: ${m.id}`
        );
      }
    }

    console.table(results);
    console.log("Verified records:", results.length);

    if (APPLY) {
      await c.query("COMMIT");
      console.log("\nCODE UPDATE SUCCESSFUL");
      console.log("25 Guards: G-1 to G-25");
      console.log("5 Supervisors: S-1 to S-5");
      console.log("5 Clients: C-1 to C-5");
    } else {
      await c.query("ROLLBACK");
      console.log("\nDRY RUN SUCCESSFUL");
      console.log("NO PERMANENT CHANGES");
    }

  } catch (error) {
    await c.query("ROLLBACK");
    console.error("TRANSACTION ROLLED BACK");
    throw error;
  } finally {
    c.release();
  }
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
