import { buildDefaultCmsItems } from "@sentricore/shared";
import { db, id, nowIso, pool } from "./index.js";

export type CmsSyncReport = {
  dryRun: boolean;
  totalCatalogItems: number;
  wouldInsert: number;
  wouldEnrichUnedited: number;
  preservedCustomized: number;
  alreadySynchronized: number;
  insertedSlugs: string[];
  enrichedSlugs: string[];
};

/**
 * Safely synchronizes missing default public-website content into `cms_items`
 * without deleting or overwriting admin-edited (`version_number > 1` or
 * `updated_by IS NOT NULL`) records or unpublished draft choices.
 */
export async function syncCmsContent(options: {
  dryRun?: boolean;
  enrichUneditedCompanyPages?: boolean;
} = {}): Promise<CmsSyncReport> {
  const dryRun = options.dryRun !== false;
  const enrichUnedited = options.enrichUneditedCompanyPages !== false;
  const defaults = buildDefaultCmsItems();

  const existingRows = (await db
    .prepare(
      `SELECT id, section_type, slug, status, version_number, updated_by, body_json
       FROM cms_items`,
    )
    .all()) as Array<{
    id: string;
    section_type: string;
    slug: string;
    status: string;
    version_number: number;
    updated_by: string | null;
    body_json: string;
  }>;

  const byKey = new Map<string, (typeof existingRows)[number]>();
  for (const row of existingRows) {
    byKey.set(`${row.section_type}::${row.slug}`, row);
  }

  const insertedSlugs: string[] = [];
  const enrichedSlugs: string[] = [];
  let preservedCustomized = 0;
  let alreadySynchronized = 0;

  const applyChanges = async () => {
    const now = nowIso();
    for (const item of defaults) {
      const key = `${item.sectionType}::${item.slug}`;
      const existing = byKey.get(key);

      if (!existing) {
        insertedSlugs.push(key);
        if (!dryRun) {
          await db
            .prepare(
              `INSERT INTO cms_items (
                 id, section_type, slug, title, summary, body_json, is_demo,
                 display_order, status, version_number, published_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
               ON CONFLICT(section_type, slug) DO NOTHING`,
            )
            .run(
              id("cms_"),
              item.sectionType,
              item.slug,
              item.title,
              item.summary,
              JSON.stringify(item.bodyJson),
              item.isDemo ? 1 : 0,
              item.displayOrder,
              item.status,
              item.status === "published" ? now : null,
              now,
            );
        }
        continue;
      }

      const isAdminCustomized =
        Boolean(existing.updated_by) || Number(existing.version_number || 1) > 1;
      if (isAdminCustomized) {
        preservedCustomized += 1;
        continue;
      }

      // Enrich unedited seeded company_page records if they lack structured `sections`
      if (
        enrichUnedited &&
        item.sectionType === "company_page" &&
        Array.isArray(item.bodyJson.sections)
      ) {
        let parsedBody: Record<string, unknown> = {};
        try {
          parsedBody = JSON.parse(existing.body_json || "{}");
        } catch {
          parsedBody = {};
        }
        if (!Array.isArray(parsedBody.sections) || parsedBody.sections.length === 0) {
          enrichedSlugs.push(key);
          if (!dryRun) {
            const merged = {
              ...parsedBody,
              sections: item.bodyJson.sections,
              ...(Array.isArray(item.bodyJson.points) ? { points: item.bodyJson.points } : {}),
            };
            await db
              .prepare(`UPDATE cms_items SET body_json = ?, summary = ?, updated_at = ? WHERE id = ?`)
              .run(JSON.stringify(merged), item.summary, now, existing.id);
          }
          continue;
        }
      }

      alreadySynchronized += 1;
    }
  };

  if (dryRun) {
    await applyChanges();
  } else {
    await db.transaction(applyChanges)();
  }

  return {
    dryRun,
    totalCatalogItems: defaults.length,
    wouldInsert: insertedSlugs.length,
    wouldEnrichUnedited: enrichedSlugs.length,
    preservedCustomized,
    alreadySynchronized,
    insertedSlugs,
    enrichedSlugs,
  };
}

export async function ensureCmsContentSyncedOnce(): Promise<void> {
  const marker = (await db
    .prepare(`SELECT value FROM system_settings WHERE key = ?`)
    .get("cms.sync.v2")) as { value?: string } | undefined;
  if (marker?.value === "done") return;

  await syncCmsContent({ dryRun: false, enrichUneditedCompanyPages: true });
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES (?, 'done', ?)
       ON CONFLICT(key) DO NOTHING`,
    )
    .run("cms.sync.v2", nowIso());
}

// CLI execution: `tsx apps/api/src/db/sync-cms-content.ts [--apply]`
if (process.argv[1]?.includes("sync-cms-content")) {
  const apply = process.argv.includes("--apply");
  if (apply && (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") && process.env.SENTRICORE_CONFIRM_CMS_SYNC !== "1") {
    console.error("Set SENTRICORE_CONFIRM_CMS_SYNC=1 to apply CMS sync in production.");
    process.exit(1);
  }
  syncCmsContent({ dryRun: !apply })
    .then(async (report) => {
      console.log(JSON.stringify(report, null, 2));
      await pool.end();
    })
    .catch(async (err) => {
      console.error("CMS sync failed:", err);
      await pool.end().catch(() => {});
      process.exit(1);
    });
}
