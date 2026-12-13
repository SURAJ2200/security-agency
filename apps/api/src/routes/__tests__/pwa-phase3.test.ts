import { describe, expect, it } from "vitest";
import {
  BRAND,
  checkStandaloneDisplay,
  computeDisplayMode,
  detectFormFactor,
  getRoleBottomNav,
  getRoleHomePath,
  resolveScreenTitle,
} from "@sentricore/shared";

describe("Phase 3 PWA display-mode & role navigation helpers", () => {
  it("detects form factors from viewport width", () => {
    expect(detectFormFactor(390)).toBe("mobile");
    expect(detectFormFactor(767)).toBe("mobile");
    expect(detectFormFactor(768)).toBe("tablet");
    expect(detectFormFactor(1023)).toBe("tablet");
    expect(detectFormFactor(1024)).toBe("desktop");
    expect(detectFormFactor(1440)).toBe("desktop");
  });

  it("computes browser vs installed PWA display modes accurately", () => {
    expect(computeDisplayMode(false, "mobile")).toBe("mobile-browser");
    expect(computeDisplayMode(false, "tablet")).toBe("tablet-browser");
    expect(computeDisplayMode(false, "desktop")).toBe("desktop-browser");
    expect(computeDisplayMode(true, "mobile")).toBe("mobile-pwa");
    expect(computeDisplayMode(true, "tablet")).toBe("tablet-pwa");
    expect(computeDisplayMode(true, "desktop")).toBe("desktop-pwa");
  });

  it("returns false safely for checkStandaloneDisplay in non-browser SSR/Node", () => {
    expect(checkStandaloneDisplay()).toBe(false);
  });

  it("resolves role home paths for all 5 roles", () => {
    expect(getRoleHomePath(null)).toBe("/");
    expect(getRoleHomePath("security_guard")).toBe("/app/employee");
    expect(getRoleHomePath("workforce_employee")).toBe("/app/employee");
    expect(getRoleHomePath("client_org_admin")).toBe("/app/client/dashboard");
    expect(getRoleHomePath("client_site_manager")).toBe("/app/client/dashboard");
    expect(getRoleHomePath("field_supervisor")).toBe("/app/supervisor/dashboard");
    expect(getRoleHomePath("super_admin")).toBe("/app/admin/dashboard");
  });

  it("resolves screen titles for public and auth routes", () => {
    expect(resolveScreenTitle("/")).toBe("RajCommando");
    expect(resolveScreenTitle("/services/corporate-office-security")).toBe("Services");
    expect(resolveScreenTitle("/careers/guard-opening")).toBe("Careers");
    expect(resolveScreenTitle("/request-deployment")).toBe("Request a Quote");
    expect(resolveScreenTitle("/login/employee")).toBe("Sign In");
    expect(resolveScreenTitle("/contact")).toBe("Support");
    expect(resolveScreenTitle("/blog/security-audit")).toBe("Blog & Insights");
    expect(resolveScreenTitle("/compliance")).toBe("Compliance");
    expect(resolveScreenTitle("/privacy")).toBe("Privacy Policy");
  });

  it("exposes RajCommando Security Services brand constants", () => {
    expect(BRAND.name).toBe("RajCommando Security Services");
    expect(BRAND.displayName).toBe("RajCommando");
    expect(BRAND.shortName).toBe("RCSS");
    expect(BRAND.initials).toBe("RC");
    expect(BRAND.tagline).toBe("Protecting people. Securing businesses.");
  });

  it("provides role-specific bottom navigation for public (5) and authenticated roles (4)", () => {
    const publicNav = getRoleBottomNav(null);
    expect(publicNav.map((t) => t.label)).toEqual([
      "Home",
      "Services",
      "Careers",
      "Contact",
      "More",
    ]);

    const empNav = getRoleBottomNav("security_guard");
    expect(empNav.map((t) => t.label)).toEqual(["Home", "Duty", "Attendance", "Profile"]);

    const clientNav = getRoleBottomNav("client_org_admin");
    expect(clientNav.map((t) => t.label)).toEqual(["Home", "Services", "Reports", "More"]);

    const supNav = getRoleBottomNav("field_supervisor");
    expect(supNav.map((t) => t.label)).toEqual(["Home", "Team", "Sites", "More"]);

    const adminNav = getRoleBottomNav("super_admin");
    expect(adminNav.map((t) => t.label)).toEqual(["Home", "Workforce", "Operations", "More"]);
  });
});
