import { Pool } from "pg";

const apply = process.argv.includes("--apply");
const month = "2026-11";
const start = `${month}-01`;
const end = `${month}-30`;

async function main() {
  const url = process.env.E2E_DATABASE_URL;

  if (!url) {
    throw new Error("E2E_DATABASE_URL is required");
  }

  const target = new URL(url);

  if (
    !["localhost", "127.0.0.1"].includes(target.hostname) ||
    target.pathname !== "/sentricore_e2e"
  ) {
    throw new Error("Only local sentricore_e2e database allowed");
  }

  const pool = new Pool({ connectionString: url });
  const conn = await pool.connect();

  const summary: Record<string, number> = {};

  async function insert(
    table: string,
    data: Record<string, unknown>
  ) {
    const keys = Object.keys(data);
    const values = Object.values(data);

    const sql = `
      INSERT INTO "${table}"
      (${keys.map(k => `"${k}"`).join(",")})
      VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")})
      ON CONFLICT (id) DO NOTHING
    `;

    const result = await conn.query(sql, values);

    summary[table] =
      (summary[table] || 0) + (result.rowCount || 0);
  }

  try {
    await conn.query("BEGIN");

    const identity = await conn.query(
      "SELECT current_database() AS name"
    );

    if (identity.rows[0].name !== "sentricore_e2e") {
      throw new Error("Unexpected database");
    }

    await conn.query(
      "SELECT pg_advisory_xact_lock(72612026)"
    );

    const locked = await conn.query(
      `SELECT id FROM attendance_periods
       WHERE period_month = $1 AND status <> 'open'`,
      [month]
    );

    const payroll = await conn.query(
      `SELECT id FROM payroll_runs
       WHERE period_month = $1`,
      [month]
    );

    if (locked.rowCount || payroll.rowCount) {
      throw new Error("Selected month already processed");
    }

    const org = "org_e2e_001";
    const branch = "br_e2e_001";

    await insert("organizations", {
      id: org,
      name: "E2E Test Security Agency",
      type: "agency"
    });

    await insert("branches", {
      id: branch,
      organization_id: org,
      name: "E2E Noida Branch",
      city: "Noida",
      state: "Uttar Pradesh"
    });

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
      const supervisor = `emp_e2e_sup_${i}`;

      await insert("clients", {
        id: client,
        organization_id: org,
        branch_id: branch,
        name: `E2E ${industries[i - 1]} Client`,
        industry: industries[i - 1],
        status: "active"
      });

      await insert("client_sites", {
        id: site,
        client_id: client,
        branch_id: branch,
        name: `E2E Site ${i}`,
        address: `Synthetic Test Site ${i}`,
        city: "Noida",
        state: "Uttar Pradesh",
        qr_token: `E2E-QR-${i}`,
        required_guards: 5,
        required_supervisors: 1,
        status: "active"
      });

      await insert("contracts", {
        id: contract,
        client_id: client,
        contract_code: `E2E-CTR-${i}`,
        start_date: start,
        end_date: "2027-10-31",
        amount: 125000,
        status: "approved"
      });

      await insert("employees", {
        id: supervisor,
        organization_id: org,
        branch_id: branch,
        employee_code: `E2E-SUP-${i}`,
        full_name: `E2E Supervisor ${i}`,
        designation: "Field Supervisor",
        phone: `+91000000000${i}`,
        status: "active",
        training_status: "completed",
        verification_status: "verified",
        hire_date: start
      });

      await insert("supervisor_site_assignments", {
        id: `ssa_e2e_${i}`,
        supervisor_employee_id: supervisor,
        site_id: site,
        effective_from: start,
        status: "active"
      });

      for (let j = 1; j <= 5; j++) {
        const n = (i - 1) * 5 + j;
        const employee = `emp_e2e_guard_${n}`;
        const deployment = `dep_e2e_${n}`;

        const night = j === 5;
        const shiftStart = night ? "20:00" : "08:00";
        const shiftEnd = night ? "04:00" : "16:00";

        await insert("employees", {
          id: employee,
          organization_id: org,
          branch_id: branch,
          employee_code: `E2E-G-${n}`,
          full_name: `E2E Security Guard ${n}`,
          designation: "Security Guard",
          phone: `+910000000${String(n).padStart(3, "0")}`,
          status: "active",
          training_status: "completed",
          verification_status: "verified",
          hire_date: start
        });

        await insert("deployments", {
          id: deployment,
          contract_id: contract,
          client_id: client,
          site_id: site,
          employee_id: employee,
          supervisor_id: supervisor,
          designation: "Security Guard",
          shift_start: shiftStart,
          shift_end: shiftEnd,
          start_date: start,
          status: "active"
        });

        for (let day = 1; day <= 30; day++) {
          const date =
            `${month}-${String(day).padStart(2, "0")}`;

          // Staggered weekly rest days.
          if ((day + j) % 7 === 0) continue;

          await insert("shifts", {
            id: `sh_e2e_${n}_${day}`,
            deployment_id: deployment,
            site_id: site,
            employee_id: employee,
            shift_date: date,
            start_time: shiftStart,
            end_time: shiftEnd,
            status: "scheduled"
          });
        }
      }
    }

    for (const [code, designation, basic] of [
      ["guard", "Security Guard", 15000],
      ["supervisor", "Field Supervisor", 22000]
    ] as const) {
      await insert("salary_structures", {
        id: `sal_e2e_${code}`,
        name: `E2E ${designation} Salary`,
        designation,
        basic_salary: basic,
        hra: 3000,
        conveyance: 1000,
        special_allowance: 1000,
        epf_rate: 12,
        esi_rate: 0.75,
        overtime_hourly_rate: 120,
        effective_from: start
      });
    }

    console.log("===== E2E SEED SUMMARY =====");
    console.table(summary);
    console.log("Period:", start, "to", end);

    await conn.query(apply ? "COMMIT" : "ROLLBACK");

    console.log(
      apply
        ? "SUCCESS: E2E DATA CREATED"
        : "DRY RUN SUCCESS: NO DATA SAVED"
    );
  } catch (error) {
    await conn.query("ROLLBACK");
    throw error;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error("SEED FAILED:", error.message);
  process.exitCode = 1;
});
