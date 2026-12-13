import { pool } from "./index.js";
import { syncCmsContent } from "./sync-cms-content.js";

if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
  console.error("Refusing to run local CMS population in production/Vercel environment.");
  process.exit(1);
}

async function populate() {
  const report = await syncCmsContent({ dryRun: false, enrichUneditedCompanyPages: true });
  console.log(
    `CMS population complete: ${report.wouldInsert} new records added, ${report.wouldEnrichUnedited} unedited sections enriched, ${report.preservedCustomized} customized records preserved.`,
  );
  await pool.end();
}

populate().catch((err) => {
  console.error("CMS population failed:", err);
  process.exit(1);
});
