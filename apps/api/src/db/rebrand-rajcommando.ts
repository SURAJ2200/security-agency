import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND } from "@sentricore/shared";
import { pool } from "./index.js";

const BRANDING_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  ["/images/rajforce/", "/images/rajcommando/"],
  ["/branding/rajforce-logo-horizontal.svg", BRAND.assets.logoHorizontal],
  ["/branding/rajforce-logo-full.svg", BRAND.assets.logoFull],
  ["/branding/rajforce-logo-dark.svg", BRAND.assets.logoDark],
  ["/branding/rajforce-logo-light.svg", BRAND.assets.logoLight],
  ["/branding/rajforce-logo-monochrome.svg", BRAND.assets.logoMonochrome],
  ["/branding/rajforce-logo.svg", BRAND.assets.logoCompact],
  ["/branding/rajforce-symbol.svg", BRAND.assets.logoShield],
  ["#8B252B", BRAND.colors.primary],
  ["#8b252b", BRAND.colors.primary],
  ["#B69A58", BRAND.colors.secondary],
  ["#b69a58", BRAND.colors.secondary],
  ["RajForce Security Services Private Limited", BRAND.name],
  ["RajForce Security Services", BRAND.name],
  ["RajForce Security Insights", `${BRAND.displayName} Security Insights`],
  ["RajForce Security", `${BRAND.displayName} Security`],
  ["RajForce", BRAND.displayName],
  ["Rajforce", BRAND.displayName],
  ["RAJFORCE", "RAJCOMMANDO"],
  ["Protection. Discipline. Trust.", BRAND.tagline],
  ["SentriCore Security & Integrated Services", BRAND.name],
  ["Why Choose SentriCore", `Why Choose ${BRAND.displayName}`],
  ["About SentriCore", `About ${BRAND.displayName}`],
  ["SentriCore Security", `${BRAND.displayName} Security`],
  ["Default SentriCore field inspection checklist", `Default ${BRAND.displayName} field inspection checklist`],
  ["SentriCore", BRAND.displayName],
];

/**
 * Applies explicit, idempotent string replacements for known user-facing branding fields.
 * Never alters unrelated admin text or already-migrated RajCommando content.
 */
export function applyBrandingStringMap(input: string | null | undefined): string | null | undefined {
  if (typeof input !== "string") return input;
  let out = input;
  for (const [from, to] of BRANDING_REPLACEMENTS) {
    if (out.includes(from)) {
      out = out.split(from).join(to);
    }
  }
  return out;
}

export type RebrandTableReport = {
  table: string;
  scanned: number;
  wouldUpdate: number;
  fields: string[];
};

export type RebrandBackupRow = {
  table: string;
  id: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
};

export type RebrandMigrationResult = {
  mode: "dry-run" | "apply";
  reports: RebrandTableReport[];
  totalAffected: number;
  backups: RebrandBackupRow[];
};

export async function runBrandingMigration(options?: {
  apply?: boolean;
  snapshotPath?: string | null;
}): Promise<RebrandMigrationResult> {
  const apply = Boolean(options?.apply);
  if (apply && process.env.SENTRICORE_CONFIRM_MIGRATION !== "1") {
    throw new Error("Refusing to write without SENTRICORE_CONFIRM_MIGRATION=1");
  }

  const client = await pool.connect();
  const reports: RebrandTableReport[] = [];
  const backups: RebrandBackupRow[] = [];

  try {
    await client.query("BEGIN");

    // 1. Agency organizations only (strictly leaves client/customer orgs untouched)
    const orgRes = await client.query(
      `SELECT id, name, display_name, legal_name, tagline, logo_url
       FROM organizations
       WHERE type = 'agency'`,
    );
    let orgUpdates = 0;
    for (const row of orgRes.rows) {
      const nextName = applyBrandingStringMap(row.name) ?? row.name;
      const nextDisplay = applyBrandingStringMap(row.display_name) ?? row.display_name;
      const nextLegal =
        row.legal_name === "RajForce" ||
        row.legal_name === "RajForce Security Services" ||
        row.legal_name === "SentriCore Security & Integrated Services"
          ? BRAND.name
          : row.legal_name;
      const nextTagline = applyBrandingStringMap(row.tagline) ?? row.tagline;
      const nextLogo =
        typeof row.logo_url === "string" &&
        (row.logo_url.toLowerCase().includes("rajforce") ||
          row.logo_url.trim().toLowerCase().startsWith("data:image/"))
          ? row.logo_url.startsWith("/branding/rajforce-")
            ? applyBrandingStringMap(row.logo_url)
            : BRAND.assets.logoShield
          : row.logo_url;

      if (
        nextName !== row.name ||
        nextDisplay !== row.display_name ||
        nextLegal !== row.legal_name ||
        nextTagline !== row.tagline ||
        nextLogo !== row.logo_url
      ) {
        orgUpdates++;
        backups.push({
          table: "organizations",
          id: row.id,
          before: {
            name: row.name,
            display_name: row.display_name,
            legal_name: row.legal_name,
            tagline: row.tagline,
            logo_url: row.logo_url,
          },
          after: {
            name: nextName,
            display_name: nextDisplay,
            legal_name: nextLegal,
            tagline: nextTagline,
            logo_url: nextLogo,
          },
        });
        if (apply) {
          await client.query(
            `UPDATE organizations
             SET name = $1, display_name = $2, legal_name = $3, tagline = $4, logo_url = $5, updated_at = $6
             WHERE id = $7`,
            [nextName, nextDisplay, nextLegal, nextTagline, nextLogo, new Date().toISOString(), row.id],
          );
        }
      }
    }
    reports.push({
      table: "organizations (type='agency')",
      scanned: orgRes.rows.length,
      wouldUpdate: orgUpdates,
      fields: ["name", "display_name", "legal_name", "tagline", "logo_url"],
    });

    // 2. cms_items
    const cmsRes = await client.query(`SELECT id, title, summary, body_json FROM cms_items`);
    let cmsUpdates = 0;
    for (const row of cmsRes.rows) {
      const nextTitle = applyBrandingStringMap(row.title) ?? row.title;
      const nextSummary = applyBrandingStringMap(row.summary) ?? row.summary;
      const nextBody = applyBrandingStringMap(row.body_json) ?? row.body_json;
      if (nextTitle !== row.title || nextSummary !== row.summary || nextBody !== row.body_json) {
        cmsUpdates++;
        backups.push({
          table: "cms_items",
          id: row.id,
          before: { title: row.title, summary: row.summary, body_json: row.body_json },
          after: { title: nextTitle, summary: nextSummary, body_json: nextBody },
        });
        if (apply) {
          await client.query(
            `UPDATE cms_items
             SET title = $1, summary = $2, body_json = $3, updated_at = $4
             WHERE id = $5`,
            [nextTitle, nextSummary, nextBody, new Date().toISOString(), row.id],
          );
        }
      }
    }
    reports.push({
      table: "cms_items",
      scanned: cmsRes.rows.length,
      wouldUpdate: cmsUpdates,
      fields: ["title", "summary", "body_json"],
    });

    // 3. cms_blocks
    const blockRes = await client.query(`SELECT id, content FROM cms_blocks`);
    let blockUpdates = 0;
    for (const row of blockRes.rows) {
      const nextContent = applyBrandingStringMap(row.content) ?? row.content;
      if (nextContent !== row.content) {
        blockUpdates++;
        backups.push({
          table: "cms_blocks",
          id: row.id,
          before: { content: row.content },
          after: { content: nextContent },
        });
        if (apply) {
          await client.query(
            `UPDATE cms_blocks SET content = $1, updated_at = $2 WHERE id = $3`,
            [nextContent, new Date().toISOString(), row.id],
          );
        }
      }
    }
    reports.push({
      table: "cms_blocks",
      scanned: blockRes.rows.length,
      wouldUpdate: blockUpdates,
      fields: ["content"],
    });

    // 4. cms_pages
    const pageRes = await client.query(`SELECT id, title, summary, body FROM cms_pages`);
    let pageUpdates = 0;
    for (const row of pageRes.rows) {
      const nextTitle = applyBrandingStringMap(row.title) ?? row.title;
      const nextSummary = applyBrandingStringMap(row.summary) ?? row.summary;
      const nextBody = applyBrandingStringMap(row.body) ?? row.body;
      if (nextTitle !== row.title || nextSummary !== row.summary || nextBody !== row.body) {
        pageUpdates++;
        backups.push({
          table: "cms_pages",
          id: row.id,
          before: { title: row.title, summary: row.summary, body: row.body },
          after: { title: nextTitle, summary: nextSummary, body: nextBody },
        });
        if (apply) {
          await client.query(
            `UPDATE cms_pages SET title = $1, summary = $2, body = $3, updated_at = $4 WHERE id = $5`,
            [nextTitle, nextSummary, nextBody, new Date().toISOString(), row.id],
          );
        }
      }
    }
    reports.push({
      table: "cms_pages",
      scanned: pageRes.rows.length,
      wouldUpdate: pageUpdates,
      fields: ["title", "summary", "body"],
    });

    // 5. inspection_templates default template description
    const tplRes = await client.query(
      `SELECT id, description FROM inspection_templates WHERE id = 'itpl_default_12'`,
    );
    let tplUpdates = 0;
    for (const row of tplRes.rows) {
      const nextDesc = applyBrandingStringMap(row.description) ?? row.description;
      if (nextDesc !== row.description) {
        tplUpdates++;
        backups.push({
          table: "inspection_templates",
          id: row.id,
          before: { description: row.description },
          after: { description: nextDesc },
        });
        if (apply) {
          await client.query(`UPDATE inspection_templates SET description = $1 WHERE id = $2`, [
            nextDesc,
            row.id,
          ]);
        }
      }
    }
    reports.push({
      table: "inspection_templates",
      scanned: tplRes.rows.length,
      wouldUpdate: tplUpdates,
      fields: ["description"],
    });

    // 6. message_templates
    const msgRes = await client.query(`SELECT id, subject, body FROM message_templates`);
    let msgUpdates = 0;
    for (const row of msgRes.rows) {
      const nextSubject = applyBrandingStringMap(row.subject) ?? row.subject;
      const nextBody = applyBrandingStringMap(row.body) ?? row.body;
      if (nextSubject !== row.subject || nextBody !== row.body) {
        msgUpdates++;
        backups.push({
          table: "message_templates",
          id: row.id,
          before: { subject: row.subject, body: row.body },
          after: { subject: nextSubject, body: nextBody },
        });
        if (apply) {
          await client.query(
            `UPDATE message_templates SET subject = $1, body = $2, updated_at = $3 WHERE id = $4`,
            [nextSubject, nextBody, new Date().toISOString(), row.id],
          );
        }
      }
    }
    reports.push({
      table: "message_templates",
      scanned: msgRes.rows.length,
      wouldUpdate: msgUpdates,
      fields: ["subject", "body"],
    });

    if (options?.snapshotPath && backups.length > 0) {
      const absPath = resolve(options.snapshotPath);
      mkdirSync(dirname(absPath), { recursive: true });
      writeFileSync(absPath, JSON.stringify({ generatedAt: new Date().toISOString(), backups }, null, 2));
    }

    if (apply) {
      await client.query("COMMIT");
    } else {
      await client.query("ROLLBACK");
    }

    const totalAffected = reports.reduce((sum, r) => sum + r.wouldUpdate, 0);
    return { mode: apply ? "apply" : "dry-run", reports, totalAffected, backups };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

const isCliEntry = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCliEntry) {
  const apply = process.argv.includes("--apply");
  const snapIdx = process.argv.indexOf("--snapshot-file");
  const snapshotPath = snapIdx >= 0 ? process.argv[snapIdx + 1] || null : null;

  runBrandingMigration({ apply, snapshotPath })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}
