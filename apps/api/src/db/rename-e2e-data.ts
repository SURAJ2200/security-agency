import { db, pool } from "./index.js";

const clients = [
  ["Aarohan Technologies Pvt. Ltd.", "Aarohan Corporate Park"],
  ["Sanjeevani Healthcare Pvt. Ltd.", "Sanjeevani Hospital"],
  ["Triveni Logistics Pvt. Ltd.", "Triveni Warehouse"],
  ["Greenview Residency", "Greenview Residential Society"],
  ["Vishwakarma Industries Pvt. Ltd.", "Vishwakarma Manufacturing Plant"],
];

const supervisors = [
  "Rajesh Sharma",
  "Sunil Tyagi",
  "Pradeep Singh",
  "Sanjay Mishra",
  "Vijay Rathore",
];

const guards = [
  "Amit Kumar",
  "Sandeep Yadav",
  "Manoj Singh",
  "Deepak Verma",
  "Ravi Chauhan",
  "Rohit Kumar",
  "Ajay Sharma",
  "Vikas Singh",
  "Pankaj Gupta",
  "Anil Yadav",
  "Mukesh Kumar",
  "Rakesh Pal",
  "Sachin Tomar",
  "Vinod Kumar",
  "Neeraj Singh",
  "Rahul Verma",
  "Ashok Kumar",
  "Dinesh Yadav",
  "Gaurav Sharma",
  "Mahesh Singh",
  "Arjun Singh",
  "Suresh Kumar",
  "Naveen Chauhan",
  "Kapil Yadav",
  "Harish Kumar",
];

const apply = process.argv.includes("--apply");

async function main() {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("Expected NODE_ENV=production");
  }

  const changes = [
    ...clients.flatMap(([client, site], i) => [
      {
        table: "clients",
        column: "name",
        id: `cli_e2e_${i + 1}`,
        name: client,
      },
      {
        table: "client_sites",
        column: "name",
        id: `site_e2e_${i + 1}`,
        name: site,
      },
    ]),
    ...supervisors.map((name, i) => ({
      table: "employees",
      column: "full_name",
      id: `emp_e2e_sup_${i + 1}`,
      name,
    })),
    ...guards.map((name, i) => ({
      table: "employees",
      column: "full_name",
      id: `emp_e2e_guard_${i + 1}`,
      name,
    })),
  ];

  await db.transaction(async () => {
    await db.prepare(
      "SELECT pg_advisory_xact_lock(2026121701)"
    ).get();

    const userColumns = await db.prepare(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'users'
        AND column_name IN ('full_name', 'name')
    `).all() as { column_name: string }[];

    const userNameColumn =
      userColumns.find(c => c.column_name === "full_name")
        ?.column_name ??
      userColumns.find(c => c.column_name === "name")
        ?.column_name;

    if (!userNameColumn) {
      throw new Error("User name column not found");
    }

    for (const change of changes) {
      const row = await db.prepare(`
        SELECT id, ${change.column} AS old_name
        FROM ${change.table}
        WHERE id = ?
        FOR UPDATE
      `).get(change.id) as any;

      if (!row) {
        throw new Error(`Missing record: ${change.id}`);
      }

      console.log(
        `${change.id}: ${row.old_name} -> ${change.name}`
      );

      if (apply) {
        await db.prepare(`
          UPDATE ${change.table}
          SET ${change.column} = ?
          WHERE id = ?
        `).run(change.name, change.id);
      }

      if (change.table !== "client_sites") {
        const account = await db.prepare(`
          SELECT id, is_demo, ${userNameColumn} AS old_name
          FROM users
          WHERE id = ?
          FOR UPDATE
        `).get(`usr_${change.id}`) as any;

        if (!account || Number(account.is_demo) !== 1) {
          throw new Error(
            `Missing or non-demo account: ${change.id}`
          );
        }

        console.log(
          `  Account: ${account.old_name} -> ${change.name}`
        );

        if (apply) {
          await db.prepare(`
            UPDATE users
            SET ${userNameColumn} = ?
            WHERE id = ? AND is_demo = 1
          `).run(change.name, account.id);
        }
      }
    }
  })();

  console.log("\nMaster records:", changes.length);
  console.log(
    apply ? "RENAME SUCCESSFUL" : "DRY RUN SUCCESSFUL"
  );
}

main()
  .catch(err => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
