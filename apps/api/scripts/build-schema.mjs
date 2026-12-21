import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const apiDir = resolve(scriptDir, "..");
const modulesDir = join(apiDir, "src/db/schema");
const manifestPath = join(modulesDir, "modules.json");
const { modules } = JSON.parse(readFileSync(manifestPath, "utf8"));
const sqlFiles = readdirSync(modulesDir).filter((name) => name.endsWith(".sql"));
const missing = modules.filter((fileName) => !sqlFiles.includes(fileName));
const unexpected = sqlFiles.filter((fileName) => !modules.includes(fileName));

if (missing.length || unexpected.length) {
  throw new Error(`Schema module set mismatch. Missing: ${missing.join(", ") || "none"}; unexpected: ${unexpected.join(", ") || "none"}`);
}

for (const fileName of modules) {
  if (!readFileSync(join(modulesDir, fileName), "utf8").trim()) {
    throw new Error(`Schema module is empty: ${fileName}`);
  }
}

// Package the modules individually. Runtime reads the manifest and applies each
// SQL module in dependency order; no monolithic schema.sql is generated.
rmSync(join(apiDir, "dist/db/schema.sql"), { force: true });
const distModulesDir = join(apiDir, "dist/db/schema");
rmSync(distModulesDir, { recursive: true, force: true });
mkdirSync(distModulesDir, { recursive: true });
cpSync(modulesDir, distModulesDir, { recursive: true });
console.log(`Validated and packaged ${modules.length} ordered SQL schema modules.`);
