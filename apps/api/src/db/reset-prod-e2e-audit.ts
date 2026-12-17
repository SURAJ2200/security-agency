import { pool } from "./index.js";

async function main() {
  const conn = await pool.connect();

  const employeeIds = [
    ...Array.from({ length: 25 }, (_, i) =>
      `emp_e2e_guard_${i + 1}`),
    ...Array.from({ length: 5 }, (_, i) =>
      `emp_e2e_sup_${i + 1}`)
  ];

  const siteIds = Array.from(
    { length: 5 }, (_, i) => `site_e2e_${i + 1}`
  );

  const contractIds = Array.from(
    { length: 5 }, (_, i) => `ctr_e2e_${i + 1}`
  );

  async function show(
    title: string,
    sql: string,
    params: unknown[] = []
  ) {
    console.log("\n===== " + title + " =====");
    const result = await conn.query(sql, params);
    console.table(result.rows);
    console.log("Total:", result.rowCount);
  }

  try {
    await conn.query(
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
    );

    await conn.query(
      "SET LOCAL statement_timeout = '30s'"
    );

    const db = await conn.query(
      "SELECT current_database() AS name"
    );

    if (
      process.env.NODE_ENV !== "production" ||
      db.rows[0].name !== "postgres"
    ) {
      throw new Error("Unexpected database environment");
    }

    await show("E2E EMPLOYEES", `
      SELECT id, employee_code, full_name,
             status, training_status,
             verification_status,
             CASE WHEN COALESCE(phone, '') = ''
                  THEN 'missing'
                  ELSE 'available'
             END AS phone_status
      FROM employees
      WHERE id = ANY($1::text[])
      ORDER BY employee_code
    `, [employeeIds]);

    await show("EMPLOYEE STATUS SUMMARY", `
      SELECT designation, status, COUNT(*) AS total
      FROM employees
      WHERE id = ANY($1::text[])
      GROUP BY designation, status
    `, [employeeIds]);

    await show("E2E CLIENTS", `
      SELECT id, name, status
      FROM clients
      WHERE id = ANY($1::text[])
    `, [
      Array.from({ length: 5 }, (_, i) =>
        `cli_e2e_${i + 1}`)
    ]);

    await show("E2E CONTRACTS", `
      SELECT id, contract_code, status
      FROM contracts
      WHERE id = ANY($1::text[])
    `, [contractIds]);

    await show("TEST DEPLOYMENTS", `
      SELECT d.id, d.employee_id,
             d.site_id, d.contract_id, d.status
      FROM deployments d
      WHERE d.employee_id = ANY($1::text[])
         OR d.site_id = ANY($2::text[])
         OR d.contract_id = ANY($3::text[])
    `, [employeeIds, siteIds, contractIds]);

    await show("TEST DEPLOYMENT PLANS", `
      SELECT id, site_id, contract_id, status
      FROM deployment_plans
      WHERE site_id = ANY($1::text[])
         OR contract_id = ANY($2::text[])
    `, [siteIds, contractIds]);

    await show("TEST SHIFTS", `
      SELECT s.id, s.employee_id, s.site_id,
             s.deployment_id, s.shift_date,
             s.start_time, s.end_time, s.status
      FROM shifts s
      WHERE s.employee_id = ANY($1::text[])
         OR s.site_id = ANY($2::text[])
         OR s.deployment_id IN (
           SELECT id FROM deployments
           WHERE employee_id = ANY($1::text[])
              OR site_id = ANY($2::text[])
              OR contract_id = ANY($3::text[])
         )
    `, [employeeIds, siteIds, contractIds]);

    await show("TEST SHIFT TEMPLATES", `
      SELECT id, code, name, start_time, end_time
      FROM shift_templates
      WHERE code IN (
        'E2E-DAY-08',
        'E2E-EVE-08',
        'E2E-NIGHT-08'
      )
    `);

    await show("TEST ATTENDANCE", `
      SELECT id, employee_id, site_id,
             shift_id, type, recorded_at
      FROM attendance
      WHERE employee_id = ANY($1::text[])
    `, [employeeIds]);

    await show("ATTENDANCE PERIODS", `
      SELECT period_month, status
      FROM attendance_periods
      ORDER BY period_month
    `);

    await show("FOREIGN KEY DEPENDENCIES", `
      SELECT
        conrelid::regclass::text AS child_table,
        confrelid::regclass::text AS parent_table,
        pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE contype = 'f'
        AND confrelid IN (
          SELECT c.oid
          FROM pg_class c
          JOIN pg_namespace n
            ON n.oid = c.relnamespace
          WHERE n.nspname = 'public'
            AND c.relname IN (
              'deployments',
              'deployment_plans',
              'shifts',
              'shift_templates',
              'attendance',
              'employees',
              'supervisor_site_assignments'
            )
        )
      ORDER BY parent_table, child_table
    `);

    await show("SUPERVISOR ASSIGNMENT SCHEMA", `
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'supervisor_site_assignments'
      ORDER BY ordinal_position
    `);

    await conn.query("ROLLBACK");

    console.log("\nAUDIT COMPLETE");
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
