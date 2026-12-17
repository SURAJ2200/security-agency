import { pool } from "./index.js";

async function main() {
  const apply = process.argv.includes("--apply");
  const conn = await pool.connect();

  const employeeId = "emp_e2e_guard_1";
  const deploymentId = "dep_8d67bcc8ad444d3f";
  const shiftId = "sh_ed80bcab7411a8d7";

  try {
    await conn.query("BEGIN");
    await conn.query("SET LOCAL lock_timeout = '5s'");
    await conn.query("SET LOCAL statement_timeout = '30s'");
    await conn.query(
      "SELECT pg_advisory_xact_lock(72612026)"
    );

    const identity = await conn.query(
      "SELECT current_database() AS name"
    );

    if (
      process.env.NODE_ENV !== "production" ||
      identity.rows[0].name !== "postgres"
    ) {
      throw new Error("Unexpected database environment");
    }

    console.log("MODE:", apply ? "APPLY" : "DRY RUN");

    const employee = await conn.query(`
      SELECT id, full_name, employee_code
      FROM employees
      WHERE id = $1
        AND employee_code = 'E2E-G-1'
        AND full_name = 'E2E TEST Guard 1'
      FOR UPDATE
    `, [employeeId]);

    if (employee.rowCount !== 1) {
      throw new Error("Test employee identity mismatch");
    }

    const shifts = await conn.query(`
      SELECT id, employee_id, deployment_id,
             shift_date, status
      FROM shifts
      WHERE id = $1
      FOR UPDATE
    `, [shiftId]);

    const deployments = await conn.query(`
      SELECT id, employee_id, site_id, status
      FROM deployments
      WHERE id = $1
      FOR UPDATE
    `, [deploymentId]);

    if (shifts.rows.some(s =>
      s.employee_id !== employeeId ||
      s.deployment_id !== deploymentId
    )) {
      throw new Error("Shift identity mismatch");
    }

    if (deployments.rows.some(d =>
      d.employee_id !== employeeId
    )) {
      throw new Error("Deployment identity mismatch");
    }

    const attendance = await conn.query(`
      SELECT id FROM attendance
      WHERE employee_id = $1 OR shift_id = $2
    `, [employeeId, shiftId]);

    if (attendance.rowCount) {
      throw new Error(
        "Attendance exists. Cleanup aborted."
      );
    }

    console.log("===== SHIFT TO REMOVE =====");
    console.table(shifts.rows);

    console.log("===== DEPLOYMENT TO REMOVE =====");
    console.table(deployments.rows);

    // Block deletion if any dependent records exist,
    // including records with cascading foreign keys.
    for (const [table, id] of [
      ["shifts", shiftId],
      ["deployments", deploymentId]
    ]) {
      const refs = await conn.query(`
        SELECT ns.nspname AS schema_name,
               cl.relname AS table_name,
               a.attname AS column_name,
               cardinality(c.conkey) AS key_count
        FROM pg_constraint c
        JOIN pg_class cl ON cl.oid = c.conrelid
        JOIN pg_namespace ns ON ns.oid = cl.relnamespace
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid
         AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f'
          AND c.confrelid = $1::regclass
      `, [`public.${table}`]);

      for (const ref of refs.rows) {
        if (Number(ref.key_count) !== 1) {
          throw new Error("Composite dependency requires review");
        }

        const quote = (s: string) =>
          '"' + s.replace(/"/g, '""') + '"';

        const child =
          quote(ref.schema_name) + "." +
          quote(ref.table_name);

        const column = quote(ref.column_name);

        const dependent = await conn.query(
          `SELECT COUNT(*)::int AS total
           FROM ${child}
           WHERE ${column} = $1`,
          [id]
        );

        const count = dependent.rows[0].total;

        if (count > 0) {
          // The known shift will be removed first.
          if (
            table === "deployments" &&
            ref.schema_name === "public" &&
            ref.table_name === "shifts" &&
            ref.column_name === "deployment_id" &&
            count === 1 &&
            shifts.rowCount === 1
          ) continue;

          throw new Error(
            `Dependent records found: ${child}. ` +
            "Cleanup aborted."
          );
        }
      }
    }

    if (apply) {
      const removedShifts = await conn.query(`
        DELETE FROM shifts
        WHERE id = $1
          AND employee_id = $2
          AND deployment_id = $3
      `, [shiftId, employeeId, deploymentId]);

      const removedDeployments = await conn.query(`
        DELETE FROM deployments
        WHERE id = $1 AND employee_id = $2
      `, [deploymentId, employeeId]);

      await conn.query("COMMIT");

      console.log("Deleted shifts:",
        removedShifts.rowCount);
      console.log("Deleted deployments:",
        removedDeployments.rowCount);
      console.log("CLEANUP SUCCESSFUL");
    } else {
      await conn.query("ROLLBACK");
      console.log("DRY RUN COMPLETE");
      console.log("NO DATA MODIFIED");
    }

  } catch (error) {
    await conn.query("ROLLBACK");
    console.error("CLEANUP ABORTED");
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
