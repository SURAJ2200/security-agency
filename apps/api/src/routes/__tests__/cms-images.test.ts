import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDefaultCmsItems, normalizeCmsImages, photoNames, photoProps, photoRoot } from "@sentricore/shared";

describe("public CMS photos", () => {
  it("ships every default photo and responsive candidate", () => {
    const paths = new Set(photoNames.map(name => photoRoot + name + ".webp"));
    for (const { bodyJson } of buildDefaultCmsItems()) {
      const url = bodyJson?.imageUrl;
      if (typeof url === "string" && url.startsWith("/images/")) paths.add(url);
    }
    for (const path of paths) {
      const { srcSet } = photoProps(path);
      expect(srcSet, path).toBeTruthy();
      for (const candidate of srcSet!.split(", ")) {
        const url = candidate.split(" ")[0];
        expect(existsSync(new URL("../../../../web/public" + url, import.meta.url)), url).toBe(true);
      }
    }
  });

  it("repairs stale paths once without rewriting editorial or uploaded content", () => {
    const stale = "/images/rajforce/03-company-operations.webp";
    const data = {
      imageUrl: stale, body: stale, imageAlt: "Operations",
      coverImage: "/api/public/media/custom.webp",
      featuredImage: "https://example.org" + stale + "?signature=x",
      heroImage: "/images/rajforce/01-hero-security-team.webp",
      url: "/images/rajforce/custom.webp",
    };
    const next = normalizeCmsImages(data);
    expect(next).toEqual({
      ...data, imageUrl: photoRoot + "05-supervisor-team-briefing.webp",
      heroImage: photoRoot + "01-hero-security-team.webp",
    });
    expect(normalizeCmsImages(next)).toBe(next);
    expect(photoProps(stale)).toEqual(photoProps(String(next.imageUrl)));
  });
});
