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

    await show("PAYROLL RUNS", `
      SELECT id, organization_id, branch_id,
             period_month, status, data_scope
      FROM payroll_runs
    `);

    await show("PAYSLIPS", `
      SELECT id, payroll_run_id, employee_id, data_scope
      FROM payslips
    `);

    await show("SALARY PAYMENT COLUMNS", `
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name = 'salary_payments'
      ORDER BY ordinal_position
    `);

    await show("SALARY PAYMENT REFERENCES", `
      SELECT
        id,
        to_jsonb(s)->>'payroll_run_id' AS payroll_run_id,
        to_jsonb(s)->>'payslip_id' AS payslip_id,
        to_jsonb(s)->>'employee_id' AS employee_id,
        to_jsonb(s)->>'status' AS status,
        data_scope
      FROM salary_payments s
    `);

    await show("ATTENDANCE PERIOD", `
      SELECT id, organization_id, branch_id,
             period_month, status, data_scope
      FROM attendance_periods
    `);

    await show("ATTENDANCE PERIOD COLUMNS", `
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name = 'attendance_periods'
      ORDER BY ordinal_position
    `);

    await show("PAYROLL FOREIGN KEY DEPENDENCIES", `
      SELECT
        conrelid::regclass AS dependent_table,
        confrelid::regclass AS referenced_table,
        conname,
        pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE contype = 'f'
      AND confrelid IN (
        'public.payroll_runs'::regclass,
        'public.payslips'::regclass,
        'public.salary_payments'::regclass,
        'public.attendance_periods'::regclass
      )
      ORDER BY referenced_table, dependent_table
    `);

    await show("SYNTHETIC ACCOUNT STATUS", `
      SELECT role, is_demo, is_active,
             email_verified, COUNT(*) AS total
      FROM users
      WHERE id ~ '^usr_(emp|cli)_e2e_'
      GROUP BY role, is_demo, is_active, email_verified
      ORDER BY role
    `);

    await show("AUTOMATION STATUS", `
      SELECT organization_id,
             automation_enabled,
             auto_finalization_enabled,
             auto_payroll_enabled,
             process_production_scope,
             process_test_scope
      FROM automation_settings
    `);

    await show("EXISTING ATTENDANCE COUNTS", `
      SELECT data_scope, COUNT(*) AS total
      FROM attendance
      GROUP BY data_scope
    `);

    console.log("\nPAYROLL RESET PREFLIGHT SUCCESSFUL");
    console.log("NO DATABASE RECORDS MODIFIED");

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
