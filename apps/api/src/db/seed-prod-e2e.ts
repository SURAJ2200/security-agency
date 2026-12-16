import { pool } from "./index.js";

async function main() {
  const conn = await pool.connect();
  const counts: Record<string, number> = {};

  async function insert(
    table: string,
    data: Record<string, unknown>
  ) {
    const keys = Object.keys(data);

    const result = await conn.query(
      `INSERT INTO public."${table}"
       (${keys.map(k => `"${k}"`).join(",")})
       VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")})
       ON CONFLICT (id) DO NOTHING`,
      Object.values(data)
    );

    counts[table] =
      (counts[table] || 0) + (result.rowCount || 0);
  }

  try {
    await conn.query("BEGIN");
    await conn.query("SET LOCAL lock_timeout = '5s'");
    await conn.query("SET LOCAL statement_timeout = '30s'");
    await conn.query("SELECT pg_advisory_xact_lock(72612026)");

    const identity = await conn.query(
      "SELECT current_database() AS name"
    );

    if (
      process.env.NODE_ENV !== "production" ||
      identity.rows[0].name !== "postgres"
    ) {
      throw new Error("Unexpected database environment");
    }

    const branches = await conn.query(`
      SELECT b.id, b.organization_id
      FROM branches b
      JOIN organizations o ON o.id = b.organization_id
      WHERE b.status = 'active'
    `);

    if (branches.rows.length !== 1) {
      throw new Error("Expected exactly one active branch");
    }

    const branch = branches.rows[0].id;
    const org = branches.rows[0].organization_id;

    console.log("Reusing organization:", org);
    console.log("Reusing branch:", branch);

    const industries = [
      "Corporate Office",
      "Hospital",
      "Warehouse",
      "Residential Society",
      "Industrial Factory"
    ];

    for (let i = 1; i <= 5; i++) {
      const client = `cli_e2e_${i}`;
      const site = `site_e2e_${i}`;
      const contract = `ctr_e2e_${i}`;

      await insert("clients", {
        id: client,
        organization_id: org,
        branch_id: branch,
        client_code: `E2E-CLI-${i}`,
        name: `E2E TEST - ${industries[i - 1]}`,
        industry: industries[i - 1],
        email: `client${i}@example.invalid`,
        status: "active"
      });

      await insert("client_contacts", {
        id: `cc_e2e_${i}`,
        client_id: client,
        name: `E2E Contact ${i}`,
        email: `contact${i}@example.invalid`,
        title: "Facility Manager",
        is_primary: 1
      });

      await insert("client_sites", {
        id: site,
        client_id: client,
        branch_id: branch,
        site_code: `E2E-SITE-${i}`,
        name: `E2E TEST Site ${i}`,
        address: `Synthetic Test Location ${i}`,
        city: "Noida",
        state: "Uttar Pradesh",
        pincode: "201301",
        qr_token: `E2E-QR-${i}`,
        required_guards: 5,
        required_supervisors: 1,
        status: "active"
      });

      await insert("contracts", {
        id: contract,
        client_id: client,
        contract_code: `E2E-CTR-${i}`,
        contract_title: `E2E TEST Contract ${i}`,
        start_date: "2026-11-01",
        end_date: "2027-10-31",
        amount: 125000,
        monthly_amount: 125000,
        contract_value: 1500000,
        total_manpower: 6,
        guards_count: 5,
        supervisors_count: 1,
        status: "draft"
      });

      await insert("employees", {
        id: `emp_e2e_sup_${i}`,
        organization_id: org,
        branch_id: branch,
        employee_code: `E2E-SUP-${i}`,
        full_name: `E2E TEST Supervisor ${i}`,
        designation: "Field Supervisor",
        email: `supervisor${i}@example.invalid`,
        employment_type: "full_time",
        status: "draft",
        training_status: "pending",
        verification_status: "pending",
        hire_date: "2026-11-01"
      });

      for (let j = 1; j <= 5; j++) {
        const n = (i - 1) * 5 + j;

        await insert("employees", {
          id: `emp_e2e_guard_${n}`,
          organization_id: org,
          branch_id: branch,
          employee_code: `E2E-G-${n}`,
          full_name: `E2E TEST Guard ${n}`,
          designation: "Security Guard",
          email: `guard${n}@example.invalid`,
          employment_type: "full_time",
          status: "draft",
          training_status: "pending",
          verification_status: "pending",
          hire_date: "2026-11-01"
        });
      }
    }

    await conn.query("COMMIT");

    console.log("===== INSERTED RECORDS =====");
    console.table(counts);
    console.log("SUCCESS: PRODUCTION MASTER DATA INSERTED");

  } catch (error) {
    await conn.query("ROLLBACK");
    console.error("FAILED: TRANSACTION ROLLED BACK");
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
