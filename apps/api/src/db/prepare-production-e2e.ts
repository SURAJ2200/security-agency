import { pool } from "./index.js";

const ORG = "org_491d428266cd1bae";

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("Production environment required");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN READ ONLY");

    async function show(
      title: string,
      sql: string,
      params: string[] = []
    ) {
      console.log("\n=== " + title + " ===");
      const result = await client.query(sql, params);
      console.table(result.rows);
    }

    await show("CLIENT CLASSIFICATION CANDIDATES", `
      SELECT id, name, data_scope, is_demo
      FROM clients
      WHERE organization_id = $1
      AND (
        id ~ '^cli_e2e_[0-9]+$'
        OR client_code ~ '^E2E-CLI-[0-9]+$'
      )
      ORDER BY id
    `, [ORG]);

    await show("SITE CLASSIFICATION CANDIDATES", `
      SELECT id, name, client_id, data_scope
      FROM client_sites
      WHERE id ~ '^site_e2e_[0-9]+$'
         OR site_code ~ '^E2E-SITE-[0-9]+$'
         OR client_id IN (
           SELECT id FROM clients
           WHERE organization_id = $1
           AND (
             data_scope = 'test'
             OR id ~ '^cli_e2e_[0-9]+$'
             OR client_code ~ '^E2E-CLI-[0-9]+$'
           )
         )
      ORDER BY id
    `, [ORG]);

    await show("CONTRACT CLASSIFICATION CANDIDATES", `
      SELECT id, client_id, status, data_scope
      FROM contracts
      WHERE id ~ '^ctr_e2e_[0-9]+$'
         OR contract_code ~ '^E2E-CTR-[0-9]+$'
         OR client_id IN (
           SELECT id FROM clients
           WHERE organization_id = $1
           AND (
             data_scope = 'test'
             OR id ~ '^cli_e2e_[0-9]+$'
             OR client_code ~ '^E2E-CLI-[0-9]+$'
           )
         )
      ORDER BY id
    `, [ORG]);

    await show("EMPLOYEE CLASSIFICATION CANDIDATES", `
      SELECT id, full_name, status, data_scope
      FROM employees
      WHERE organization_id = $1
      AND (
        id ~ '^emp_e2e_(guard|sup)_[0-9]+$'
        OR employee_code ~ '^E2E-(G|SUP)-[0-9]+$'
        OR user_id IN (
          SELECT id FROM users
          WHERE organization_id = $1
          AND is_demo = 1
        )
      )
      ORDER BY id
    `, [ORG]);

    await show("LINKED EMPLOYEE ACCOUNTS", `
      SELECT e.id AS employee_id,
             e.full_name,
             u.id AS user_id,
             u.is_demo,
             u.is_active,
             u.email_verified,
             u.role
      FROM employees e
      LEFT JOIN users u ON u.id = e.user_id
      WHERE e.organization_id = $1
      AND e.id ~ '^emp_e2e_'
      ORDER BY e.id
    `, [ORG]);

    await show("FINALIZED PERIOD ORGANIZATION MAPPING", `
      SELECT
        ap.id,
        ap.period_month,
        ap.status,
        ap.data_scope,
        ap.organization_id AS current_org,
        ap.branch_id,
        b.organization_id AS expected_org
      FROM attendance_periods ap
      LEFT JOIN branches b ON b.id = ap.branch_id
      WHERE ap.organization_id IS NULL
    `);

    await show("EXISTING PERIODS", `
      SELECT id, organization_id, branch_id,
             period_month, status, data_scope
      FROM attendance_periods
      ORDER BY period_month
    `);

    await show("SYNTHETIC FINANCIAL DEPENDENCIES", `
      SELECT 'payslips' AS record_type, COUNT(*) AS total
      FROM payslips
      WHERE employee_id ~ '^emp_e2e_'

      UNION ALL

      SELECT 'invoices', COUNT(*)
      FROM invoices
      WHERE client_id ~ '^cli_e2e_'
    `);

    await show("ACTIVATION CONSTRAINTS", `
      SELECT conrelid::regclass AS table_name,
             conname,
             pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conrelid IN (
        'public.employees'::regclass,
        'public.contracts'::regclass
      )
      AND contype = 'c'
    `);

    console.log("\nDRY RUN COMPLETED - NO DATABASE CHANGES");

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
