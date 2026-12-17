import { pool } from "./index.js";

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("Production environment required");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN READ ONLY");

    async function show(title: string, sql: string) {
      console.log("\n=== " + title + " ===");
      const result = await client.query(sql);
      console.table(result.rows);
    }

    await show("CLIENT ISOLATION", `
      SELECT id, name, data_scope, status
      FROM clients
      ORDER BY id
    `);

    await show("SITE ISOLATION", `
      SELECT id, name, data_scope
      FROM client_sites
      ORDER BY id
    `);

    await show("CONTRACT ISOLATION", `
      SELECT id, data_scope, status
      FROM contracts
      ORDER BY id
    `);

    await show("EMPLOYEE ISOLATION", `
      SELECT data_scope, designation, status,
             COUNT(*) AS total
      FROM employees
      GROUP BY data_scope, designation, status
      ORDER BY data_scope, designation, status
    `);

    await show("INCORRECT SYNTHETIC SCOPES", `
      SELECT 'clients' AS table_name, COUNT(*) AS incorrect
      FROM clients
      WHERE id ~ '^cli_e2e_'
      AND data_scope IS DISTINCT FROM 'test'

      UNION ALL

      SELECT 'client_sites', COUNT(*)
      FROM client_sites
      WHERE id ~ '^site_e2e_'
      AND data_scope IS DISTINCT FROM 'test'

      UNION ALL

      SELECT 'contracts', COUNT(*)
      FROM contracts
      WHERE id ~ '^ctr_e2e_'
      AND data_scope IS DISTINCT FROM 'test'

      UNION ALL

      SELECT 'employees', COUNT(*)
      FROM employees
      WHERE id ~ '^emp_e2e_'
      AND data_scope IS DISTINCT FROM 'test'
    `);

    await show("ATTENDANCE PERIOD SCOPES", `
      SELECT id, organization_id, branch_id,
             data_scope, period_month, status
      FROM attendance_periods
    `);

    await show("PAYROLL SCOPES", `
      SELECT id, organization_id, branch_id,
             data_scope, period_month, status
      FROM payroll_runs
    `);

    await show("FINANCIAL RECORD COUNTS", `
      SELECT 'payslips' AS record_type,
             data_scope, COUNT(*) AS total
      FROM payslips
      GROUP BY data_scope

      UNION ALL

      SELECT 'salary_payments',
             data_scope, COUNT(*)
      FROM salary_payments
      GROUP BY data_scope
    `);

    await show("AUTOMATION SETTINGS", `
      SELECT
        to_jsonb(a)->>'organization_id' AS organization_id,
        to_jsonb(a)->>'automation_enabled' AS automation_enabled,
        to_jsonb(a)->>'morning_enabled' AS morning_enabled,
        to_jsonb(a)->>'morning_time' AS morning_time,
        to_jsonb(a)->>'night_enabled' AS night_enabled,
        to_jsonb(a)->>'night_time' AS night_time,
        to_jsonb(a)->>'timezone' AS timezone,
        to_jsonb(a)->>'process_production_scope' AS production_scope,
        to_jsonb(a)->>'process_test_scope' AS test_scope,
        to_jsonb(a)->>'auto_finalization' AS auto_finalization,
        to_jsonb(a)->>'auto_payroll' AS auto_payroll
      FROM automation_settings a
    `);

    await show("PAYROLL POLICY STATUS", `
      SELECT
        to_jsonb(p)->>'id' AS id,
        to_jsonb(p)->>'data_scope' AS data_scope,
        to_jsonb(p)->>'is_validated' AS is_validated,
        to_jsonb(p)->>'standard_monthly_hours' AS standard_hours,
        to_jsonb(p)->>'overtime_multiplier' AS overtime_multiplier
      FROM payroll_policies p
    `);

    await show("MANUAL ATTENDANCE CONSTRAINTS", `
      SELECT conname, pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conrelid = 'public.attendance_manual_requests'::regclass
      AND contype = 'c'
    `);

    console.log("\nREAD-ONLY ISOLATION CHECK COMPLETED");

  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
