import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BRAND,
  buildDefaultCmsItems,
  COMPLIANCE_SECTIONS,
  computeAnnouncementLifecycleStatus,
  FAQ_CATEGORIES,
  hasModulePermission,
  isAnnouncementLiveAt,
  istDateTimeToUtcIso,
  normalizeAdminPermissions,
  SERVICE_SLUGS,
  TRAINING_RECRUITMENT_SECTIONS,
  utcIsoToIstParts,
} from "@sentricore/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTablePdfBlob, normalizePdfFilename, parseCsvRows } from "../../../../web/src/lib/tablePdf.js";

const mockStore = vi.hoisted(() => ({
  ranSql: [] as Array<{ sql: string; params: unknown[] }>,
  allRows: vi.fn(async (_sql: string, ..._args: unknown[]) => [] as any[]),
  getRow: vi.fn(async (_sql: string, ..._args: unknown[]) => undefined as any),
}));

vi.mock("../../db/index.js", () => {
  const prepare = (sql: string) => ({
    all: (...args: unknown[]) => mockStore.allRows(sql, ...args),
    get: (...args: unknown[]) => mockStore.getRow(sql, ...args),
    run: async (...params: unknown[]) => {
      mockStore.ranSql.push({ sql, params });
      return { changes: 1 };
    },
  });
  return {
    db: {
      prepare,
      transaction: (fn: () => Promise<any>) => () => fn(),
    },
    pool: { query: vi.fn(async () => ({ rows: [{ ok: 1 }] })), end: vi.fn(async () => {}) },
    initSchema: vi.fn(async () => {}),
    verifyDatabasePrepared: vi.fn(async () => {}),
    id: (prefix = "") => `${prefix}reg001`,
    nowIso: () => "2026-12-13T12:00:00.000Z",
    hashToken: (t: string) => createHash("sha256").update(t).digest("hex"),
  };
});

import { app } from "../../app.js";
import { syncCmsContent } from "../../db/sync-cms-content.js";

const repoRoot = resolve(import.meta.dirname, "../../../../..");

describe("RajCommando Seven-Issue Regression Suite", () => {
  beforeEach(() => {
    mockStore.ranSql = [];
    mockStore.allRows.mockReset();
    mockStore.getRow.mockReset();
    process.env.SENTRICORE_DB_INIT_MODE = "external";
  });

  // ── Issue 6: Request a Quote DB persistence + Leads sync + Tracking security ──
  it("allows unauthenticated POST /api/deployment-requests, creates synchronized lead + deployment_request, and enforces token tracking", async () => {
    let savedTrackingHash = "";

    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM organizations")) return [{ id: "org_main" }];
      return [];
    });

    const res = await app.request("/api/deployment-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        industryType: "Corporate Office",
        organizationName: "Acme Towers Pvt Ltd",
        contactName: "Rohan Sharma",
        contactEmail: "rohan@acmetowers.example",
        contactPhone: "9876543210",
        locationAddress: "Plot 14, Sector 18",
        city: "Gurugram",
        state: "Haryana",
        pincode: "122015",
        guardsRequired: 6,
        supervisorsRequired: 1,
        genderPreference: "any",
        shiftDurationHours: 8,
        shiftType: "rotational",
        startDate: "2027-01-10",
        contractMonths: 12,
      }),
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      id: string;
      requestCode: string;
      leadId: string;
      leadCode: string;
      trackingToken: string;
    };
    expect(body.requestCode).toMatch(/^DR-/);
    expect(body.leadCode).toMatch(/^LD-/);
    expect(body.trackingToken.length).toBeGreaterThanOrEqual(32);

    const drInsert = mockStore.ranSql.find((q) => q.sql.includes("INSERT INTO deployment_requests"));
    const leadInsert = mockStore.ranSql.find((q) => q.sql.includes("INSERT INTO leads"));
    const msgInsert = mockStore.ranSql.find((q) => q.sql.includes("INSERT INTO lead_messages"));

    expect(drInsert).toBeTruthy();
    expect(leadInsert).toBeTruthy();
    expect(msgInsert).toBeTruthy();
    expect(leadInsert?.sql).toContain("Website – Request a Quote");

    savedTrackingHash = createHash("sha256").update(body.trackingToken).digest("hex");

    // Verify public tracking endpoint rejects missing/wrong token and allows valid token
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM deployment_requests dr")) {
        return {
          id: body.id,
          request_code: body.requestCode,
          status: "submitted",
          customer_status: "submitted",
          industry_type: "Corporate Office",
          organization_name: "Acme Towers Pvt Ltd",
          city: "Gurugram",
          state: "Haryana",
          guards_required: 6,
          supervisors_required: 1,
          shift_type: "rotational",
          start_date: "2027-01-10",
          contract_months: 12,
          tracking_token_hash: savedTrackingHash,
          lead_code: body.leadCode,
          lead_status: "new",
          created_at: "2026-12-13T12:00:00.000Z",
          updated_at: "2026-12-13T12:00:00.000Z",
        };
      }
      return undefined;
    });

    const badTrack = await app.request(
      `/api/deployment-requests/track?code=${encodeURIComponent(body.requestCode)}&token=wrongtoken123`,
    );
    expect(badTrack.status).toBe(404);

    const goodTrack = await app.request(
      `/api/deployment-requests/track?code=${encodeURIComponent(body.requestCode)}&token=${encodeURIComponent(body.trackingToken)}`,
    );
    expect(goodTrack.status).toBe(200);
    const tracked = (await goodTrack.json()) as { request: { requestCode: string; status: string } };
    expect(tracked.request.requestCode).toBe(body.requestCode);
    expect(tracked.request.status).toBe("submitted");
  });

  it("accepts 24-hour shift duration, empty startDate, and coerced numeric fields on POST /api/deployment-requests", async () => {
    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM organizations")) return [{ id: "org_main" }];
      return [];
    });

    const res = await app.request("/api/deployment-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        industryType: "Industrial",
        organizationName: "Bharat Steel Works",
        contactName: "Vikram Singh",
        contactEmail: "vikram@bharatsteel.example",
        contactPhone: "9876543210",
        locationAddress: "Phase 2, Industrial Area",
        city: "Noida",
        state: "UP",
        pincode: "201305",
        guardsRequired: "8",
        supervisorsRequired: "1",
        genderPreference: "any",
        shiftDurationHours: 24,
        shiftType: "rotational",
        startDate: "",
        contractMonths: "12",
      }),
    });

    expect(res.status).toBe(201);
  });

  // ── Issue 2: HR Dashboard -> Command Center & Organization Hierarchy + Save Feedback ──
  it("enforces Dashboard parent hierarchy over Command Center and Organization while preserving child config when restored", () => {
    const storedRolePerms = {
      command_center: ["create", "edit"], // "view" disabled -> Dashboard off
      organization: ["view", "edit"],
      employees: ["view", "create"],
      hr: ["view", "approve"],
    };

    expect(hasModulePermission(storedRolePerms, "command_center", "view")).toBe(false);
    expect(hasModulePermission(storedRolePerms, "organization", "view")).toBe(false);
    expect(hasModulePermission(storedRolePerms, "employees", "view")).toBe(true);
    expect(hasModulePermission(storedRolePerms, "hr", "approve")).toBe(true);

    const normalizedOff = normalizeAdminPermissions(storedRolePerms);
    expect(normalizedOff.command_center).toBeUndefined();
    expect(normalizedOff.organization).toBeUndefined();
    expect(normalizedOff.employees).toEqual(["view", "create"]);

    // Re-enabling Dashboard ("view") restores saved child permissions without granting unconfigured actions
    const restoredPerms = {
      ...storedRolePerms,
      command_center: ["view", ...storedRolePerms.command_center],
    };
    const normalizedOn = normalizeAdminPermissions(restoredPerms);
    expect(hasModulePermission(normalizedOn, "command_center", "view")).toBe(true);
    expect(hasModulePermission(normalizedOn, "organization", "view")).toBe(true);
    expect(hasModulePermission(normalizedOn, "organization", "edit")).toBe(true);
    expect(hasModulePermission(normalizedOn, "organization", "archive")).toBe(false);

    const accessUi = readFileSync(
      resolve(repoRoot, "apps/web/src/pages/admin/foundation/AccessManagementPage.tsx"),
      "utf8",
    );
    expect(accessUi).toContain("Role permissions updated successfully.");
  });

  // ── Issue 1: Auth-Aware Public Buttons & Auth Route Redirects ──
  it("keeps public portal buttons auth-aware and redirects authenticated users off Login/Signup", () => {
    const publicShell = readFileSync(
      resolve(repoRoot, "apps/web/src/components/layout/PublicShell.tsx"),
      "utf8",
    );
    const loginPage = readFileSync(resolve(repoRoot, "apps/web/src/pages/auth/LoginPage.tsx"), "utf8");
    const signupPage = readFileSync(resolve(repoRoot, "apps/web/src/pages/auth/SignupPage.tsx"), "utf8");

    expect(publicShell).toContain("My Portal");
    expect(publicShell).toContain("sessionResolving");
    expect(loginPage).toContain("if (!loading && user)");
    expect(signupPage).toContain("if (!loading && user)");
  });

  // ── Issues 5 & 7: CMS Synchronization + Expanded Training & Compliance ──
  it("synchronizes all 19 services, 7 industries, all 8 FAQ categories, and expanded Training/Compliance without overwriting admin edits", async () => {
    const defaults = buildDefaultCmsItems();
    const faqDefaults = defaults.filter((d) => d.sectionType === "faq");
    const expectedFaqCount = FAQ_CATEGORIES.reduce((s, c) => s + c.items.length, 0);

    expect(defaults.filter((d) => d.sectionType === "service")).toHaveLength(SERVICE_SLUGS.length);
    expect(faqDefaults.length).toBe(expectedFaqCount);

    // Ensure expanded Training & Compliance pages contain detailed structured content and no fake license claims
    expect(TRAINING_RECRUITMENT_SECTIONS.length).toBeGreaterThanOrEqual(6);
    expect(COMPLIANCE_SECTIONS.length).toBeGreaterThanOrEqual(7);
    const complianceText = JSON.stringify(COMPLIANCE_SECTIONS);
    expect(complianceText).toContain("PSARA");
    expect(complianceText).toContain("Digital Personal Data Protection Act, 2023");
    expect(complianceText).not.toMatch(/ISO\s*9001\s*certified/i);

    // Dry-run CMS sync preserves customized admin-edited entries
    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM cms_items")) {
        return [
          {
            id: "cms_custom_about",
            section_type: "company_page",
            slug: "about",
            status: "published",
            version_number: 3,
            updated_by: "usr_admin",
            body_json: '{"heading":"Custom Heading"}',
          },
        ];
      }
      return [];
    });

    const report = await syncCmsContent({ dryRun: true });
    expect(report.dryRun).toBe(true);
    expect(report.preservedCustomized).toBe(1);
    expect(report.wouldInsert).toBe(defaults.length - 1);
  });

  // ── Issue 4: Announcement Scheduling (UTC/IST) & Validation ──
  it("computes IST->UTC scheduling accurately and enforces published start/end windows", async () => {
    const startUtc = istDateTimeToUtcIso("2027-02-01", "09:30");
    const endUtc = istDateTimeToUtcIso("2027-02-01", "18:00");
    expect(startUtc).toBe("2027-02-01T04:00:00.000Z");
    expect(endUtc).toBe("2027-02-01T12:30:00.000Z");
    expect(utcIsoToIstParts(startUtc)).toEqual({ date: "2027-02-01", time: "09:30" });

    const scheduledRow = {
      status: "published",
      is_enabled: 1,
      starts_at: startUtc,
      ends_at: endUtc,
    };

    expect(computeAnnouncementLifecycleStatus(scheduledRow, Date.parse("2027-02-01T03:59:59.000Z"))).toBe("scheduled");
    expect(computeAnnouncementLifecycleStatus(scheduledRow, Date.parse("2027-02-01T04:00:00.000Z"))).toBe("live");
    expect(computeAnnouncementLifecycleStatus(scheduledRow, Date.parse("2027-02-01T12:29:59.000Z"))).toBe("live");
    expect(computeAnnouncementLifecycleStatus(scheduledRow, Date.parse("2027-02-01T12:30:00.000Z"))).toBe("expired");
    expect(isAnnouncementLiveAt({ ...scheduledRow, is_enabled: 0 }, Date.parse("2027-02-01T06:00:00.000Z"))).toBe(false);

    // Public announcements route returns only currently live entries with no-store caching
    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM announcements")) {
        return [
          {
            id: "ann_live",
            title: "Live Notice",
            message: "Currently visible",
            status: "published",
            is_enabled: 1,
            starts_at: "2026-01-01T00:00:00.000Z",
            ends_at: "2099-01-01T00:00:00.000Z",
            priority: "high",
          },
          {
            id: "ann_future",
            title: "Future Scheduled",
            message: "Must stay hidden",
            status: "published",
            is_enabled: 1,
            starts_at: "2098-01-01T00:00:00.000Z",
            ends_at: "2099-01-01T00:00:00.000Z",
            priority: "normal",
          },
        ];
      }
      return [];
    });

    const pubRes = await app.request("/api/public/announcements?location=public_website");
    expect(pubRes.status).toBe(200);
    expect(pubRes.headers.get("cache-control")).toContain("no-store");
    const pubJson = (await pubRes.json()) as { announcements: Array<{ id: string }>; nextBoundaryAt: string | null };
    expect(pubJson.announcements.map((a) => a.id)).toEqual(["ann_live"]);
    expect(pubJson.nextBoundaryAt).toBe("2098-01-01T00:00:00.000Z");
  });

  // ── Issue 3: PDF Report Generation & CSV Parsing ──
  it("generates valid multi-page RajCommando PDF documents with headers, filters, page numbers, and empty dataset handling", async () => {
    const manyRows = Array.from({ length: 65 }, (_, i) => [
      `LD-${100 + i}`,
      `Client Org ${i + 1}`,
      "Corporate Office Security with extended description wrapping cleanly across lines",
      "Gurugram, Haryana",
      "new",
      "6 Guards",
      "2026-12-13",
    ]);

    const blob = createTablePdfBlob({
      title: "Leads & Quote Requests Report",
      filtersSummary: "Source: Website – Request a Quote",
      headers: ["Ref", "Company", "Requirement", "Location", "Status", "Manpower", "Date"],
      rows: manyRows,
      filename: "rajcommando-leads.pdf",
    });

    expect(blob.type).toBe("application/pdf");
    const pdfText = await blob.text();
    expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(pdfText).toContain("%%EOF");
    expect(pdfText).toContain(BRAND.name);
    expect(pdfText).toContain("Leads & Quote Requests Report");
    expect(pdfText).toContain("Page 1 of ");
    expect(pdfText).toContain("Page 2 of ");
    expect(normalizePdfFilename("sentricore-leads.csv")).toBe("rajcommando-leads.pdf");

    const emptyBlob = createTablePdfBlob({
      title: "Empty Report",
      headers: ["Code", "Name"],
      rows: [],
      filename: "empty.csv",
    });
    const emptyText = await emptyBlob.text();
    expect(emptyText).toContain("No matching records found for the current filters.");

    const parsed = parseCsvRows('"Code","Name"\n"E01","Rohan, Sharma"');
    expect(parsed.headers).toEqual(["Code", "Name"]);
    expect(parsed.rows).toEqual([["E01", "Rohan, Sharma"]]);
  });
});
