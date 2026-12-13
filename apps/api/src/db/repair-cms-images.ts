import { normalizeCmsImages } from "@sentricore/shared";
import { pool } from "./index.js";

// Opt-in repair of current content only. Leave version history untouched.
async function run() {
  const apply = process.argv.includes("--apply");
  const client = await pool.connect();
  try {
    await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");
    const { rows } = await client.query(
      "SELECT id, body_json FROM cms_items WHERE body_json LIKE '%/images/rajforce/%' " +
      "OR body_json LIKE '%/images/rajcommando/03-company-operations.webp%'" +
      (apply ? " FOR UPDATE" : ""),
    );
    let count = 0;
    for (const row of rows) {
      let data;
      try {
        data = JSON.parse(row.body_json);
      } catch {
        console.warn("Skipping malformed CMS item", row.id);
        continue;
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) continue;
      const next = normalizeCmsImages(data);
      if (next === data) continue;
      console.log(row.id, Object.keys(next).filter(key => next[key] !== data[key]));
      if (apply) {
        await client.query("UPDATE cms_items SET body_json = $1 WHERE id = $2", [JSON.stringify(next), row.id]);
      }
      count++;
    }
    await client.query("COMMIT");
    console.log(apply ? "Updated items" : "Dry run, matching items", count);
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
