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

    await show("DATABASE CONNECTION", `
      SELECT current_database() AS database,
             current_schema() AS schema,
             version() AS version
    `);

    await show("PHASE 1 AND PHASE 2 TABLES", `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name IN (
        'operational_idempotency',
        'daily_timesheets',
        'monthly_attendance_summaries',
        'payroll_policies',
        'automation_settings',
        'cron_automation_settings',
        'cron_job_runs',
        'cron_locks',
        'cron_scheduled_slots',
        'timesheet_recalc_queue',
        'notification_outbox'
      )
      ORDER BY table_name
    `);

    await show("MIGRATION COLUMNS", `
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name IN (
        'clients',
        'client_sites',
        'contracts',
        'employees',
        'deployments',
        'shifts',
        'attendance',
        'attendance_periods',
        'attendance_manual_requests',
        'attendance_corrections',
        'overtime_requests',
        'payroll_runs',
        'payslips',
        'salary_payments',
        'cron_locks',
        'cron_job_runs',
        'daily_timesheets',
        'timesheet_recalc_queue'
      )
      AND column_name IN (
        'data_scope',
        'organization_id',
        'branch_id',
        'duty_date',
        'deployment_id',
        'shift_id',
        'actual_work_minutes',
        'check_in_at',
        'check_out_at',
        'check_out_id',
        'evidence_notes',
        'source_version',
        'lock_token',
        'continuation_cursor',
        'next_retry_at',
        'enqueued_at',
        'idempotency_key'
      )
      ORDER BY table_name, column_name
    `);

    await show("EXISTING ATTENDANCE PERIODS", `
      SELECT id, period_month, status
      FROM attendance_periods
      ORDER BY period_month DESC
    `);

    await show("EXISTING PAYROLL RUNS", `
      SELECT id, period_month, status
      FROM payroll_runs
      ORDER BY period_month DESC
    `);

    await show("SYNTHETIC CLIENTS", `
      SELECT id, name, status
      FROM clients
      WHERE id ~ '^cli_e2e_[1-5]$'
      ORDER BY id
    `);

    await show("SYNTHETIC EMPLOYEES", `
      SELECT designation, status, COUNT(*) AS total
      FROM employees
      WHERE id ~ '^emp_e2e_(guard|sup)_[0-9]+$'
      GROUP BY designation, status
      ORDER BY designation, status
    `);

    await show("SYNTHETIC ACCOUNTS", `
      SELECT is_demo, is_active, COUNT(*) AS total
      FROM users
      WHERE id ~ '^usr_(emp|cli)_e2e_'
      GROUP BY is_demo, is_active
    `);

    await show("SYNTHETIC OPERATIONAL RECORDS", `
      SELECT 'deployments' AS record_type, COUNT(*) AS total
      FROM deployments WHERE employee_id ~ '^emp_e2e_'
      UNION ALL
      SELECT 'shifts', COUNT(*)
      FROM shifts WHERE employee_id ~ '^emp_e2e_'
      UNION ALL
      SELECT 'attendance', COUNT(*)
      FROM attendance WHERE employee_id ~ '^emp_e2e_'
    `);

    await show("DATABASE INDEXES", `
      SELECT tablename, indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
      AND tablename IN (
        'attendance_periods',
        'payroll_runs',
        'payslips',
        'salary_payments',
        'timesheet_recalc_queue',
        'cron_scheduled_slots'
      )
      ORDER BY tablename, indexname
    `);

    console.log("\nREAD-ONLY PREFLIGHT SUCCESSFUL");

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
