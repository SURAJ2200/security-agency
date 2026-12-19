import { pool } from './index';

async function main() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN READ ONLY');

    const tables = [
      'employees',
      'deployments',
      'shifts',
      'attendance',
      'daily_timesheets',
      'monthly_attendance_summaries',
      'timesheet_recalc_queue',
      'payslips',
      'salary_payments'
    ];

    for (const table of tables) {
      console.log('\n=== ' + table.toUpperCase() + ' ===');

      const columns = await client.query(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = $1`,
        [table]
      );

      const names = columns.rows.map(r => r.column_name);
      const key = table === 'employees' ? 'id' : 'employee_id';

      if (!names.includes(key) || !names.includes('data_scope')) {
        console.log('Required columns unavailable');
        continue;
      }

      const result = await client.query(
        `SELECT data_scope, COUNT(*)::int AS total
         FROM public.${table}
         WHERE ${key} IN (
           SELECT id FROM employees
           WHERE id ~ '^emp_e2e_(guard|sup)_[0-9]+$'
         )
         GROUP BY data_scope
         ORDER BY data_scope`
      );

      console.table(result.rows);

      const mismatch = await client.query(
        `SELECT id, ${key} AS employee_id, data_scope
         FROM public.${table}
         WHERE ${key} IN (
           SELECT id FROM employees
           WHERE id ~ '^emp_e2e_(guard|sup)_[0-9]+$'
         )
         AND data_scope IS DISTINCT FROM 'test'
         LIMIT 100`
      );

      console.log('Scope mismatches:', mismatch.rowCount);
      console.table(mismatch.rows);
    }

    await client.query('ROLLBACK');

    console.log('\nRUNTIME SCOPE AUDIT COMPLETED');
    console.log('NO DATABASE RECORDS MODIFIED');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
