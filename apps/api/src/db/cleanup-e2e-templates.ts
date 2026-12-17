import { pool } from "./index.js";

async function main() {
  const apply = process.argv.includes("--apply");
  const conn = await pool.connect();

  try {
    await conn.query("BEGIN");
    await conn.query("SET LOCAL lock_timeout = '5s'");
    await conn.query("SET LOCAL statement_timeout = '30s'");

    const db = await conn.query(
      "SELECT current_database() AS name"
    );

    if (
      process.env.NODE_ENV !== "production" ||
      db.rows[0].name !== "postgres"
    ) {
      throw new Error("Unexpected database environment");
    }

    const targets = `
      (id = 'stpl_2cb55da7c2857b9f'
        AND code = 'E2E-DAY-01')
      OR
      (id = 'stpl_0c9ffd599c2455f0'
        AND code = 'E2E-EVE-01')
      OR
      (id = 'stpl_e075b66ccc1ed502'
        AND code = 'E2E-NIGHT-01')
    `;

    const rows = await conn.query(`
      SELECT id, code, name
      FROM shift_templates
      WHERE ${targets}
      FOR UPDATE
    `);

    console.table(rows.rows);

    const refs = await conn.query(`
      SELECT conrelid::regclass::text AS child_table
      FROM pg_constraint
      WHERE contype = 'f'
        AND confrelid = 'public.shift_templates'::regclass
    `);

    if (refs.rowCount) {
      console.table(refs.rows);
      throw new Error("Template dependencies require review");
    }

    if (apply) {
      const result = await conn.query(`
        DELETE FROM shift_templates
        WHERE ${targets}
      `);

      await conn.query("COMMIT");
      console.log("Deleted templates:", result.rowCount);
      console.log("CLEANUP SUCCESSFUL");
    } else {
      await conn.query("ROLLBACK");
      console.log("DRY RUN COMPLETE - NO DATA MODIFIED");
    }
  } catch (error) {
    await conn.query("ROLLBACK");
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
