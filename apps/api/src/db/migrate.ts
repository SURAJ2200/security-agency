import { initSchema, pool, markDatabasePrepared } from "./index.js";
import { seedFoundationData } from "./seed-foundation.js";
import { ensureDefaultRbacRoles } from "../services/rbac.js";
import { performance } from "node:perf_hooks";

async function main() {
  if (process.env.SENTRICORE_CONFIRM_MIGRATION !== "1") {
    throw new Error("Explicit migration confirmation required");
  }

  const started = performance.now();

  try {
    await initSchema();
    console.log("Schema preparation completed");

    await seedFoundationData();
    console.log("Foundation preparation completed");

    await ensureDefaultRbacRoles();
    console.log("RBAC preparation completed");
    await markDatabasePrepared();
    console.log("Database readiness fingerprint saved");


    console.log(
      `Database preparation completed in ${Math.round(performance.now() - started)} ms`
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
