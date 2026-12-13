import { brandedJob } from "@sentricore/shared";
import { pool } from "./index.js";

// Explicit maintenance command only. Never run as part of server startup.
async function run() {
  const apply = process.argv.includes("--apply");
  const client = await pool.connect();
  try {
    await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");
    const fields = ["title", "designation", "description", "qualifications"];
    const { rows } = await client.query(
      "SELECT id, title, designation, description, qualifications FROM job_listings " +
      "WHERE concat_ws(' ', title, designation, description, qualifications) ILIKE '%rajforce%'" +
      (apply ? " FOR UPDATE" : ""),
    );
    let changed = 0;
    for (const row of rows) {
      const next = brandedJob(row);
      const keys = fields.filter(key => next[key] !== row[key]);
      if (!keys.length) continue;
      console.log(row.id, keys.join(", "));
      if (apply) {
        const assignments = keys.map((key, index) => key + " = $" + (index + 2));
        await client.query("UPDATE job_listings SET " + assignments.join(", ") + " WHERE id = $1",
          [row.id, ...keys.map(key => next[key])]);
      }
      changed++;
    }
    await client.query("COMMIT");
    console.log(apply ? "Updated listings" : "Dry run, matching listings", changed);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => pool.end());
