import { pool } from "./index.js";

async function main() {
  const conn = await pool.connect();

  const expected: Record<string, string[]> = {
    deployments: [
      "organization_id",
      "assignment_source",
      "pending_shift_assignment",
      "shift_delegated_to_supervisor",
      "replaced_by_deployment_id",
      "termination_reason",
      "updated_at"
    ],
    shifts: [
      "shift_group_id",
      "supervisor_id",
      "name",
      "effective_start_date",
      "effective_end_date",
      "recurring",
      "working_days",
      "break_minutes",
      "instructions",
      "updated_at"
    ],
    attendance: [
      "deployment_id",
      "client_id",
      "supervisor_id",
      "duty_date",
      "scheduled_start_time",
      "scheduled_end_time",
      "scheduled_work_minutes",
      "actual_work_minutes",
      "short_minutes",
      "potential_overtime_minutes",
      "check_out_id"
    ],
    operational_idempotency: [
      "id",
      "scope",
      "idempotency_key",
      "actor_user_id",
      "response_json",
      "created_at"
    ]
  };

  try {
    await conn.query("BEGIN READ ONLY");

    const identity = await conn.query(
      "SELECT current_database() AS database"
    );

    console.table(identity.rows);

    if (
      process.env.NODE_ENV !== "production" ||
      identity.rows[0].database !== "postgres"
    ) {
      throw new Error("Unexpected database");
    }

    let available = 0;
    let missing = 0;

    for (const [table, columns] of Object.entries(expected)) {
      const result = await conn.query(`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = $1
      `, [table]);

      const existing = new Set(
        result.rows.map(r => r.column_name)
      );

      console.log("\n===== " + table + " =====");

      console.table(columns.map(column => {
        const exists = existing.has(column);

        if (exists) available++;
        else missing++;

        return {
          column,
          status: exists ? "AVAILABLE" : "MISSING"
        };
      }));
    }

    console.log("\n===== PHASE 1 SCHEMA SUMMARY =====");
    console.log("Available columns:", available);
    console.log("Missing columns:", missing);

    console.log(
      missing === 0
        ? "PHASE 1 REQUIRED COLUMNS VERIFIED"
        : "PHASE 1 SCHEMA UPDATE REQUIRED"
    );

    console.log("\n===== EMPLOYEE STATUS =====");

    const employees = await conn.query(`
      SELECT designation, status, COUNT(*) AS total
      FROM employees
      WHERE id ~ '^emp_e2e_(guard|sup)_[0-9]+$'
      GROUP BY designation, status
    `);

    console.table(employees.rows);

    console.log("\n===== TEST SHIFT TEMPLATES =====");

    const templates = await conn.query(`
      SELECT id, code, name
      FROM shift_templates
      WHERE code IN (
        'E2E-DAY-01',
        'E2E-EVE-01',
        'E2E-NIGHT-01'
      )
    `);

    console.table(templates.rows);

    await conn.query("ROLLBACK");

    console.log("\nVERIFICATION COMPLETE");
    console.log("NO DATABASE RECORDS MODIFIED");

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
