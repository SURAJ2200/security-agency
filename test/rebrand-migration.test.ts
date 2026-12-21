import { describe, expect, it } from "vitest";
import { applyBrandingStringMap } from "../../db/rebrand-rajcommando.js";
import { resolvePublicLogoUrl } from "../public.js";

describe("RajCommando DB/CMS rebranding transformation safety & idempotency", () => {
  it("replaces legacy RajForce, SentriCore, color codes, and asset paths cleanly", () => {
    const sampleJson = JSON.stringify({
      companyName: "RajForce",
      legalName: "RajForce Security Services",
      heroImage: "/images/rajforce/01-hero-security-team.webp",
      logo: "/branding/rajforce-logo-horizontal.svg",
      accent: "#8B252B",
      gold: "#B69A58",
      tagline: "Protection. Discipline. Trust.",
    });

    const migrated = applyBrandingStringMap(sampleJson);
    expect(migrated).toBeTypeOf("string");
    const parsed = JSON.parse(migrated!);
    expect(parsed.companyName).toBe("RajCommando");
    expect(parsed.legalName).toBe("RajCommando Security Services");
    expect(parsed.heroImage).toBe("/images/rajcommando/01-hero-security-team.webp");
    expect(parsed.logo).toBe("/branding/rajcommando-logo-horizontal.svg");
    expect(parsed.accent).toBe("#86242A");
    expect(parsed.gold).toBe("#C5A45D");
    expect(parsed.tagline).toBe("Protecting people. Securing businesses.");
  });

  it("is strictly idempotent when re-run on already migrated records", () => {
    const first = applyBrandingStringMap(
      "About RajForce — /images/rajforce/02-professional-security-guard.webp | SentriCore Security",
    );
    const second = applyBrandingStringMap(first);
    expect(second).toBe(first);
    expect(second).toBe(
      "About RajCommando — /images/rajcommando/02-professional-security-guard.webp | RajCommando Security",
    );
  });

  it("handles null and unrelated custom content without corruption", () => {
    expect(applyBrandingStringMap(null)).toBeNull();
    expect(applyBrandingStringMap(undefined)).toBeUndefined();
    const customClientCopy = "Acme Industrial Manufacturing — Sector 14 Facility Gate Protocol";
    expect(applyBrandingStringMap(customClientCopy)).toBe(customClientCopy);
  });

  it("blocks legacy data URI and rajforce URLs in public branding resolution", () => {
    expect(resolvePublicLogoUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBeNull();
    expect(resolvePublicLogoUrl("/branding/rajforce-symbol.svg")).toBeNull();
    expect(resolvePublicLogoUrl("https://cdn.example.com/RajForce/logo.png")).toBeNull();
    expect(resolvePublicLogoUrl("/branding/rajcommando-symbol.svg")).toBe("/branding/rajcommando-symbol.svg");
    expect(resolvePublicLogoUrl("https://security-agency-teal.vercel.app/branding/rajcommando-symbol-512.png")).toBe(
      "https://security-agency-teal.vercel.app/branding/rajcommando-symbol-512.png",
    );
  });
});
