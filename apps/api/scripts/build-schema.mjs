import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const apiDir = resolve(scriptDir, "..");
const schemaPath = join(apiDir, "src/db/schema.sql");
const modulesDir = join(apiDir, "src/db/schema");

// Keep these start markers in dependency order. The generated schema.sql remains
// a standalone SQL script for pg, DBeaver, Supabase SQL Editor, and existing tests.
const modules = [
  ["organization-access.sql", "Organization, branch, and user foundations", "-- SentriCore PostgreSQL Schema"],
  ["clients-workforce.sql", "Clients, sites, employees, and employee training", "CREATE TABLE IF NOT EXISTS clients ("],
  ["sales-crm.sql", "Leads, deployment requests, surveys, quotes, and contracts", "CREATE TABLE IF NOT EXISTS leads ("],
  ["deployment-attendance.sql", "Deployments, rosters, attendance, leave, incidents, and notifications", "CREATE TABLE IF NOT EXISTS deployments ("],
  ["payroll-finance-inventory.sql", "Payroll, billing, payments, and inventory", "CREATE TABLE IF NOT EXISTS payroll_runs ("],
  ["recruitment-compliance.sql", "Recruitment, compliance, and public CMS content", "CREATE TABLE IF NOT EXISTS job_listings ("],
  ["platform-admin-comms.sql", "Settings, audit, authentication, RBAC foundations, and communications", "CREATE TABLE IF NOT EXISTS system_settings ("],
  ["hr-and-operations.sql", "HR records, deployment planning, and operational workflows", "CREATE TABLE IF NOT EXISTS employee_private_details ("],
  ["client-portal.sql", "Client memberships, site requests, payment submissions, and feedback", "-- Client Portal Supporting Tables"],
  ["rbac-employee-portal.sql", "Dynamic permissions, dashboards, and employee portal support", "-- Dynamic Centralized RBAC & Dashboard Management"],
  ["supervisor-portal.sql", "Supervisor assignments, site reporting, and field verification", "-- Supervisor Portal Tables"],
  ["schema-extensions.sql", "Backward-compatible columns and additive baseline schema updates", "-- Schema column extensions (idempotent)"],
  ["client-sales-integration.sql", "Client-originated service requests and lead qualification", "-- Client Portal Prospect & Service Request -> Sales/CRM Integration"],
  ["operational-indexes-messaging.sql", "Operational indexes, lead messaging, and idempotency support", "-- Non-unique lookup index preserves historical attendance records."],
  ["attendance-workflow.sql", "Operational deployment, shift, and attendance workflow additions", "-- SentriCore Phase 1: Simplified Client, Manpower, Shift & Attendance Workflow (additive)"],
  ["timesheets-payroll-automation.sql", "Timesheets, payroll policies, and attendance automation", "-- SentriCore Phase 2: Automated Attendance, Timesheets, Payroll, Finalization & Cron"],
  ["cron-reliability.sql", "Scheduled cron slots, retry handling, and recalculation queue", "-- SentriCore Phase 2 Cron Corrections: 09:30 AM IST, dirty queue, slots & fencing locks"],
  ["attendance-stabilization.sql", "Manual attendance context, overtime scope, and final indexes", "-- SentriCore Final Stabilization: Manual Attendance Context, Overtime Shift Scope & Indexes"],
  ["sequential-display-ids.sql", "Database-generated guard, supervisor, and client display codes", "-- Persistent Sequential Display IDs (G-#, S-#, C-#)"],
];

function writeModulesFromLegacySchema() {
  const schema = readFileSync(schemaPath, "utf8");
  const offsets = modules.map(([, , marker]) => {
    const offset = schema.indexOf(marker);
    if (offset < 0 || schema.indexOf(marker, offset + marker.length) >= 0) {
      throw new Error(`Expected exactly one schema section marker: ${marker}`);
    }
    return offset;
  });

  if (offsets[0] !== 0 || offsets.some((offset, index) => index > 0 && offset <= offsets[index - 1])) {
    throw new Error("Schema section markers are missing, duplicated, or out of order.");
  }

  mkdirSync(modulesDir, { recursive: true });
  modules.forEach(([fileName], index) => {
    const end = offsets[index + 1] ?? schema.length;
    writeFileSync(join(modulesDir, fileName), schema.slice(offsets[index], end));
  });
}

function buildStandaloneSchema() {
  const expectedFiles = modules.map(([fileName]) => fileName);
  const existingFiles = existsSync(modulesDir) ? readdirSync(modulesDir).filter((name) => name.endsWith(".sql")) : [];

  if (existingFiles.length === 0) {
    writeModulesFromLegacySchema();
  } else {
    const missing = expectedFiles.filter((fileName) => !existingFiles.includes(fileName));
    const unexpected = existingFiles.filter((fileName) => !expectedFiles.includes(fileName));
    if (missing.length || unexpected.length) {
      throw new Error(`Schema module set mismatch. Missing: ${missing.join(", ") || "none"}; unexpected: ${unexpected.join(", ") || "none"}`);
    }
  }

  const combined = modules.map(([fileName]) => readFileSync(join(modulesDir, fileName), "utf8")).join("");
  writeFileSync(schemaPath, combined);
}

buildStandaloneSchema();
console.log(`Built standalone schema.sql from ${modules.length} functional SQL modules.`);
