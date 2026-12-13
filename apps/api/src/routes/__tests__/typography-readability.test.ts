import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Global typography, self-hosted Inter WOFF2, and AA contrast", () => {
  const webRoot = resolve(import.meta.dirname, "../../../../web");

  it("removes external Google Fonts requests and self-hosts Inter WOFF2 with SIL OFL license", () => {
    const indexHtml = readFileSync(resolve(webRoot, "index.html"), "utf-8");
    expect(indexHtml).not.toContain("fonts.googleapis.com");
    expect(indexHtml).not.toContain("fonts.gstatic.com");
    expect(indexHtml).not.toContain("Public Sans");
    expect(indexHtml).not.toContain("Plus Jakarta Sans");

    const licensePath = resolve(webRoot, "public/fonts/Inter-OFL-LICENSE.txt");
    expect(existsSync(licensePath)).toBe(true);

    const fontPkgFiles = resolve(webRoot, "node_modules/@fontsource-variable/inter/files");
    expect(existsSync(resolve(fontPkgFiles, "inter-latin-wght-normal.woff2"))).toBe(true);
    expect(existsSync(resolve(fontPkgFiles, "inter-latin-ext-wght-normal.woff2"))).toBe(true);
  });

  it("configures Inter, Inter Fallback, responsive scale tokens, and AA contrast colors in index.css", () => {
    const css = readFileSync(resolve(webRoot, "src/index.css"), "utf-8");
    expect(css).toContain('font-family: "Inter"');
    expect(css).toContain('font-family: "Inter Fallback"');
    expect(css).toContain("font-display: swap");
    expect(css).not.toContain("Public Sans");
    expect(css).not.toContain("Plus Jakarta Sans");

    expect(css).toContain(".pub-hero-title");
    expect(css).toContain(".pub-h1");
    expect(css).toContain(".pub-h2");
    expect(css).toContain(".pub-h3");
    expect(css).toContain(".pub-prose");
    expect(css).toContain("#171717");
    expect(css).toContain("#404040");
    expect(css).toContain("#595959");
    expect(css).toContain("#86242A");
  });

  it("uses Inter consistently in brand SVG logos and includes woff2 in Workbox PWA precaching", () => {
    const brandingDir = resolve(webRoot, "public/branding");
    for (const file of readdirSync(brandingDir)) {
      if (file.endsWith(".svg")) {
        const svg = readFileSync(resolve(brandingDir, file), "utf-8");
        expect(svg).not.toContain("Public Sans");
      }
    }

    const viteConfig = readFileSync(resolve(webRoot, "vite.config.ts"), "utf-8");
    expect(viteConfig).toContain("woff2");
    expect(viteConfig).toContain("fonts/Inter-OFL-LICENSE.txt");
  });

  it("eliminates low-contrast #888888 light-background text across public UI and header shells", () => {
    const checkedFiles = [
      "src/components/layout/PublicShell.tsx",
      "src/components/public/PublicUI.tsx",
      "src/components/public/ArticleMarkdown.tsx",
      "src/components/public/NotificationBell.tsx",
      "src/pages/public/HomePage.tsx",
      "src/pages/public/StaticPages.tsx",
      "src/pages/public/RequestDeploymentPage.tsx",
    ];
    for (const rel of checkedFiles) {
      const content = readFileSync(resolve(webRoot, rel), "utf-8");
      expect(content).not.toContain("#888888");
    }
  });
});
