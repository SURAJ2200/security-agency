import { pool } from './index';

async function main() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN READ ONLY');

    const employeeId = 'emp_e2e_guard_1';

    for (const table of [
      'employees',
      'attendance',
      'daily_timesheets',
      'monthly_attendance_summaries',
      'timesheet_recalc_queue'
    ]) {
      console.log('\n=== ' + table.toUpperCase() + ' ===');

      const columns = await client.query(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = $1
         ORDER BY ordinal_position`,
        [table]
      );

      const names = columns.rows.map(r => r.column_name);

      console.log('Columns:', names.join(', '));

      const key = table === 'employees' ? 'id' : 'employee_id';

      if (!names.includes(key)) {
        console.log('Employee lookup column unavailable');
        continue;
      }

      const result = await client.query(
        `SELECT * FROM public.${table} WHERE ${key} = $1`,
        [employeeId]
      );

      console.log('Total records:', result.rowCount);

      if (table === 'employees') {
        console.table(result.rows.map(r => ({
          id: r.id,
          full_name: r.full_name,
          status: r.status,
          data_scope: r.data_scope
        })));
      } else {
        console.table(result.rows);
      }
    }

    await client.query('ROLLBACK');
    console.log('\nREAD-ONLY VERIFICATION COMPLETED');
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
