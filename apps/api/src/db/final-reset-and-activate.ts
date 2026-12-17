import { pool } from "./index.js";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ORG = "org_491d428266cd1bae";
const BRANCH = "br_223c4ebc424990f4";

const PAYROLL = "pay_7c7a990762a95628";
const PAYSLIP = "ps_b0476f958e2ed6cb";
const PAYMENT = "sp_e21c365173ffe99a";
const PERIOD = "ap_8d15700f4fe0aa42";
const OLD_EMPLOYEE = "emp_b826d8473c10e67a";

const APPLY = process.argv.includes("--apply");

const clients = Array.from(
  { length: 5 }, (_, i) => `cli_e2e_${i + 1}`
);

const sites = Array.from(
  { length: 5 }, (_, i) => `site_e2e_${i + 1}`
);

const contracts = Array.from(
  { length: 5 }, (_, i) => `ctr_e2e_${i + 1}`
);

const guards = Array.from(
  { length: 25 }, (_, i) => `emp_e2e_guard_${i + 1}`
);

const supervisors = Array.from(
  { length: 5 }, (_, i) => `emp_e2e_sup_${i + 1}`
);

const employees = [...guards, ...supervisors];

const users = [...employees, ...clients]
  .map(id => `usr_${id}`);

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("Production environment required");
  }

  const c = await pool.connect();
  const backup: Record<string, unknown> = {};

  try {
    await c.query("BEGIN");
    await c.query("SET LOCAL lock_timeout = '10s'");
    await c.query("SET LOCAL statement_timeout = '60s'");

    await c.query(`
      SELECT pg_advisory_xact_lock(
        hashtext('sentricore-final-reset-activation')
      )
    `);

    const database = await c.query(
      "SELECT current_database() AS name"
    );

    if (database.rows[0].name !== "postgres") {
      throw new Error("Unexpected database");
    }

    console.log(
      APPLY ? "\n=== APPLY MODE ===" : "\n=== DRY RUN ==="
    );

    // Prevent concurrent changes to affected records.
    await c.query(`
      LOCK TABLE
        automation_settings,
        clients,
        client_sites,
        contracts,
        employees,
        users,
        attendance_periods,
        payroll_runs,
        payslips,
        salary_payments,
        salary_adjustments,
        attendance,
        deployments,
        shifts
      IN SHARE ROW EXCLUSIVE MODE
    `);

    async function check(
      label: string,
      sql: string,
      params: unknown[],
      expected: number,
      save = false
    ) {
      const r = await c.query(sql, params);

      console.log(
        `${label}: ${r.rows.length}/${expected}`
      );

      if (r.rows.length !== expected) {
        throw new Error(
          `${label}: unexpected record count`
        );
      }

      if (save) backup[label] = r.rows;
      return r.rows;
    }

    async function change(
      label: string,
      sql: string,
      params: unknown[],
      expected: number
    ) {
      const r = await c.query(sql, params);

      console.log(`${label}: ${r.rowCount}`);

      if (r.rowCount !== expected) {
        throw new Error(
          `${label}: unexpected affected rows`
        );
      }
    }

    console.log("\n=== PRECONDITION CHECKS ===");

    await check("Clients", `
      SELECT * FROM clients
      WHERE id = ANY($1::text[])
        AND organization_id = $2
    `, [clients, ORG], 5, true);

    await check("Sites", `
      SELECT * FROM client_sites
      WHERE id = ANY($1::text[])
        AND client_id = ANY($2::text[])
    `, [sites, clients], 5, true);

    await check("Contracts", `
      SELECT * FROM contracts
      WHERE id = ANY($1::text[])
        AND client_id = ANY($2::text[])
        AND status IN ('draft','approved','active')
    `, [contracts, clients], 5, true);

    await check("Employees", `
      SELECT * FROM employees
      WHERE id = ANY($1::text[])
        AND organization_id = $2
        AND user_id = 'usr_' || id
        AND status IN ('draft','active')
    `, [employees, ORG], 30, true);

    await check("Demo accounts", `
      SELECT id, organization_id, role,
             is_demo, is_active, email_verified,
             updated_at
      FROM users
      WHERE id = ANY($1::text[])
        AND organization_id = $2
        AND is_demo = 1
        AND (
          (id ~ '^usr_emp_e2e_guard_'
            AND role = 'security_guard')
          OR
          (id ~ '^usr_emp_e2e_sup_'
            AND role = 'field_supervisor')
          OR
          (id ~ '^usr_cli_e2e_'
            AND role = 'client_org_admin')
        )
    `, [users, ORG], 35, true);

    await check("Confirmed test payroll", `
      SELECT * FROM payroll_runs
      WHERE id = $1
        AND organization_id = $2
        AND period_month = '2026-12'
        AND status = 'finalized'
        AND data_scope = 'production'
        AND branch_id IS NULL
    `, [PAYROLL, ORG], 1, true);

    await check("Confirmed test payslip", `
      SELECT * FROM payslips
      WHERE id = $1
        AND payroll_run_id = $2
        AND employee_id = $3
        AND data_scope = 'production'
    `, [PAYSLIP, PAYROLL, OLD_EMPLOYEE], 1, true);

    await check("Confirmed test payment", `
      SELECT * FROM salary_payments
      WHERE id = $1
        AND payroll_run_id = $2
        AND payslip_id = $3
        AND employee_id = $4
        AND status = 'paid'
        AND data_scope = 'production'
    `, [
      PAYMENT, PAYROLL, PAYSLIP, OLD_EMPLOYEE
    ], 1, true);

    await check("All linked payslips", `
      SELECT id FROM payslips
      WHERE payroll_run_id = $1
    `, [PAYROLL], 1);

    await check("All linked payments", `
      SELECT id FROM salary_payments
      WHERE payroll_run_id = $1
         OR payslip_id = $2
    `, [PAYROLL, PAYSLIP], 1);

    await check("Unexpected salary adjustments", `
      SELECT id FROM salary_adjustments
      WHERE payroll_run_id = $1
    `, [PAYROLL], 0);

    await check("Finalized attendance period", `
      SELECT ap.*
      FROM attendance_periods ap
      JOIN branches b ON b.id = ap.branch_id
      WHERE ap.id = $1
        AND ap.branch_id = $2
        AND b.organization_id = $3
        AND ap.period_month = '2026-12'
        AND ap.status = 'finalized'
        AND ap.data_scope = 'production'
        AND (
          ap.organization_id IS NULL
          OR ap.organization_id = $3
        )
    `, [PERIOD, BRANCH, ORG], 1, true);

    await check("Synthetic deployments", `
      SELECT id FROM deployments
      WHERE employee_id = ANY($1::text[])
         OR site_id = ANY($2::text[])
         OR contract_id = ANY($3::text[])
    `, [employees, sites, contracts], 0);

    await check("Synthetic shifts", `
      SELECT id FROM shifts
      WHERE employee_id = ANY($1::text[])
         OR site_id = ANY($2::text[])
    `, [employees, sites], 0);

    await check("Synthetic attendance", `
      SELECT id FROM attendance
      WHERE employee_id = ANY($1::text[])
         OR site_id = ANY($2::text[])
    `, [employees, sites], 0);

    await check("Synthetic payslips", `
      SELECT id FROM payslips
      WHERE employee_id = ANY($1::text[])
    `, [employees], 0);

    await check("Synthetic invoices", `
      SELECT id FROM invoices
      WHERE client_id = ANY($1::text[])
    `, [clients], 0);

    const attendanceBefore = await c.query(`
      SELECT COUNT(*)::int AS total
      FROM attendance
    `);

    const settings = await c.query(`
      SELECT * FROM automation_settings
      WHERE organization_id = $1
    `, [ORG]);

    backup.automation_settings = settings.rows;

    console.log("\n=== AUTOMATION SAFETY ===");

    await c.query(`
      INSERT INTO automation_settings (
        id, organization_id,
        automation_enabled,
        morning_enabled, morning_time,
        night_enabled, night_time,
        timezone, payroll_cycle,
        month_end_preview_days_before,
        verification_cutoff_hours,
        offline_grace_minutes,
        auto_finalization_enabled,
        auto_payroll_enabled,
        max_retries, retry_delay_seconds,
        failure_recipients_json,
        execution_timeout_seconds,
        catch_up_limit_days,
        process_production_scope,
        process_test_scope,
        created_at, updated_at
      )
      VALUES (
        $1, $2,
        0, 1, '09:30',
        1, '23:30',
        'Asia/Kolkata', 'monthly',
        1, 24, 120,
        0, 0, 3, 60,
        '["super_admin","finance_manager","hr_manager"]',
        25, 7, 0, 0, $3, $3
      )
      ON CONFLICT (organization_id)
      DO UPDATE SET
        automation_enabled = 0,
        auto_finalization_enabled = 0,
        auto_payroll_enabled = 0,
        process_production_scope = 0,
        process_test_scope = 0,
        updated_at = EXCLUDED.updated_at
    `, [
      `aut_reset_${Date.now()}`,
      ORG,
      new Date().toISOString()
    ]);

    console.log("Automation disabled");

    console.log("\n=== PAYROLL RESET ===");

    await change("Salary payment removed", `
      DELETE FROM salary_payments
      WHERE id = $1
        AND payroll_run_id = $2
        AND payslip_id = $3
    `, [PAYMENT, PAYROLL, PAYSLIP], 1);

    await change("Payslip removed", `
      DELETE FROM payslips
      WHERE id = $1
        AND payroll_run_id = $2
    `, [PAYSLIP, PAYROLL], 1);

    await change("Payroll run removed", `
      DELETE FROM payroll_runs
      WHERE id = $1
        AND organization_id = $2
    `, [PAYROLL, ORG], 1);

    await change("Attendance period reopened", `
      UPDATE attendance_periods
      SET organization_id = $2,
          status = 'open',
          finalized_by = NULL,
          finalized_at = NULL,
          readiness_snapshot_json = NULL,
          finalized_snapshot_json = NULL,
          locked_by_cron_run_id = NULL,
          reopen_reason = 'Confirmed test payroll reset'
      WHERE id = $1
        AND status = 'finalized'
    `, [PERIOD, ORG], 1);

    console.log("\n=== DATA ISOLATION ===");

    await change("Clients classified and active", `
      UPDATE clients
      SET data_scope = 'test',
          is_demo = 1,
          status = 'active'
      WHERE id = ANY($1::text[])
        AND organization_id = $2
    `, [clients, ORG], 5);

    await change("Sites classified", `
      UPDATE client_sites
      SET data_scope = 'test'
      WHERE id = ANY($1::text[])
        AND client_id = ANY($2::text[])
    `, [sites, clients], 5);

    await change("Contracts classified and active", `
      UPDATE contracts
      SET data_scope = 'test',
          status = 'active',
          approval_status = 'approved'
      WHERE id = ANY($1::text[])
        AND client_id = ANY($2::text[])
    `, [contracts, clients], 5);

    await change("Employees classified and active", `
      UPDATE employees
      SET data_scope = 'test',
          status = 'active',
          availability_status = 'available',
          training_status = CASE
            WHEN training_status = 'pending'
            THEN 'synthetic_bypass'
            ELSE training_status
          END,
          verification_status = CASE
            WHEN verification_status = 'pending'
            THEN 'synthetic_bypass'
            ELSE verification_status
          END
      WHERE id = ANY($1::text[])
        AND organization_id = $2
    `, [employees, ORG], 30);

    await change("Synthetic login accounts enabled", `
      UPDATE users
      SET is_active = 1,
          email_verified = 1,
          updated_at = $3
      WHERE id = ANY($1::text[])
        AND organization_id = $2
        AND is_demo = 1
    `, [
      users, ORG, new Date().toISOString()
    ], 35);

    console.log("\n=== POST-UPDATE VERIFICATION ===");

    await check("Active test guards", `
      SELECT id FROM employees
      WHERE id = ANY($1::text[])
        AND data_scope = 'test'
        AND status = 'active'
    `, [guards], 25);

    await check("Active test supervisors", `
      SELECT id FROM employees
      WHERE id = ANY($1::text[])
        AND data_scope = 'test'
        AND status = 'active'
    `, [supervisors], 5);

    await check("Active test clients", `
      SELECT id FROM clients
      WHERE id = ANY($1::text[])
        AND data_scope = 'test'
        AND is_demo = 1
        AND status = 'active'
    `, [clients], 5);

    await check("Test sites", `
      SELECT id FROM client_sites
      WHERE id = ANY($1::text[])
        AND data_scope = 'test'
    `, [sites], 5);

    await check("Active test contracts", `
      SELECT id FROM contracts
      WHERE id = ANY($1::text[])
        AND data_scope = 'test'
        AND status = 'active'
        AND approval_status = 'approved'
    `, [contracts], 5);

    await check("Enabled demo accounts", `
      SELECT id FROM users
      WHERE id = ANY($1::text[])
        AND is_demo = 1
        AND is_active = 1
        AND email_verified = 1
    `, [users], 35);

    await check("Old payroll remaining", `
      SELECT id FROM payroll_runs WHERE id = $1
    `, [PAYROLL], 0);

    await check("Old payslip remaining", `
      SELECT id FROM payslips WHERE id = $1
    `, [PAYSLIP], 0);

    await check("Old payment remaining", `
      SELECT id FROM salary_payments WHERE id = $1
    `, [PAYMENT], 0);

    await check("Reopened December period", `
      SELECT id FROM attendance_periods
      WHERE id = $1
        AND organization_id = $2
        AND status = 'open'
        AND data_scope = 'production'
    `, [PERIOD, ORG], 1);

    await check("Automation safely disabled", `
      SELECT id FROM automation_settings
      WHERE organization_id = $1
        AND automation_enabled = 0
        AND auto_finalization_enabled = 0
        AND auto_payroll_enabled = 0
        AND process_production_scope = 0
        AND process_test_scope = 0
    `, [ORG], 1);

    const attendanceAfter = await c.query(`
      SELECT COUNT(*)::int AS total
      FROM attendance
    `);

    if (
      attendanceBefore.rows[0].total !==
      attendanceAfter.rows[0].total
    ) {
      throw new Error("Attendance count changed");
    }

    console.log(
      "Attendance records preserved:",
      attendanceAfter.rows[0].total
    );

    if (!APPLY) {
      await c.query("ROLLBACK");

      console.log("\nDRY RUN SUCCESSFUL");
      console.log("ALL CHANGES ROLLED BACK");
      console.log("NO PERMANENT DATABASE CHANGES");

      return;
    }

    const backupPath = join(
      homedir(),
      `sentricore-reset-snapshot-${Date.now()}.json`
    );

    writeFileSync(
      backupPath,
      JSON.stringify(backup, null, 2),
      { mode: 0o600, flag: "wx" }
    );

    console.log("Targeted recovery snapshot:", backupPath);

    await c.query("COMMIT");

    console.log("\n==================================");
    console.log("RESET AND ACTIVATION SUCCESSFUL");
    console.log("25 guards active");
    console.log("5 supervisors active");
    console.log("5 clients active");
    console.log("5 contracts active");
    console.log("35 demo login accounts enabled");
    console.log("45 master records isolated");
    console.log("Old test payroll removed");
    console.log("December attendance reopened");
    console.log("Attendance punches preserved");
    console.log("Automation disabled");
    console.log("==================================");

  } catch (error) {
    await c.query("ROLLBACK");
    console.error("\nTRANSACTION ROLLED BACK");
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
