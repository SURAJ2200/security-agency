import { readFileSync, writeFileSync } from "node:fs";
import { homeHero, photoNames, photoPreload, photoRoot, photoSizes } from "@sentricore/shared";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function resolveBuildSiteOrigin(): string {
  const candidates = [
    process.env.VITE_SITE_URL,
    process.env.SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
  ];
  for (const raw of candidates) {
    if (!raw?.trim()) continue;
    try {
      const parsed = new URL(
        /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`,
      );
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid origin
    }
  }
  return "";
}

function escapeAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function seoHtmlPlugin(): Plugin {
  const hint = photoPreload(homeHero, photoSizes.hero);
  const isPreview = process.env.VERCEL_ENV === "preview";
  const gscToken = process.env.VITE_GOOGLE_SITE_VERIFICATION?.trim() || "";
  const siteOrigin = resolveBuildSiteOrigin();

  return {
    name: "rajcommando-seo-html",
    transformIndexHtml(html) {
      let out = html;
      if (isPreview) {
        out = out.replace(
          '<meta name="robots" content="index, follow" />',
          '<meta name="robots" content="noindex, nofollow" />',
        );
      }

      const tags: string[] = [];
      if (gscToken && !isPreview) {
        tags.push(
          `<meta name="google-site-verification" content="${escapeAttr(gscToken)}" />`,
        );
      }
      if (siteOrigin) {
        const canonical = `${siteOrigin}/`;
        const ogImage = `${siteOrigin}/images/rajcommando/01-hero-security-team.webp`;
        tags.push(`<link rel="canonical" href="${escapeAttr(canonical)}" />`);
        tags.push(`<meta property="og:url" content="${escapeAttr(canonical)}" />`);
        out = out
          .replace(
            '<meta property="og:image" content="/images/rajcommando/01-hero-security-team.webp" />',
            `<meta property="og:image" content="${escapeAttr(ogImage)}" />`,
          )
          .replace(
            '<meta name="twitter:image" content="/images/rajcommando/01-hero-security-team.webp" />',
            `<meta name="twitter:image" content="${escapeAttr(ogImage)}" />`,
          );
      }

      if (tags.length > 0) {
        out = out.replace("</head>", `    ${tags.join("\n    ")}\n  </head>`);
      }
      return out.replace(/<meta name="viewport"[^>]*>/, tag => tag + "\n    " + hint);
    },
    writeBundle({ dir }) {
      // Offline navigation can open any route, so keep the fallback neutral.
      if (!dir) return;
      const index = readFileSync(path.join(dir, "index.html"), "utf8");
      writeFileSync(path.join(dir, "offline.html"), index.replace(hint, ""));
    },
  };
}

export default defineConfig({
  envDir: path.resolve(rootDir, "../.."),
  define: {
    "import.meta.env.VITE_VERCEL_ENV": JSON.stringify(process.env.VERCEL_ENV || ""),
    "import.meta.env.VITE_VERCEL_PROD_URL": JSON.stringify(
      process.env.VERCEL_PROJECT_PRODUCTION_URL || "",
    ),
  },
  plugins: [
    react(),
    tailwindcss(),
    seoHtmlPlugin(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: [
        "favicon.ico",
        "favicon.svg",
        "favicon-32x32.png",
        "apple-touch-icon.png",
        "icon-192.png",
        "icon-512.png",
        "icon-maskable-512.png",
        "branding/rajcommando-symbol.svg",
        "branding/rajcommando-logo-horizontal.svg",
        "fonts/Inter-OFL-LICENSE.txt",
      ],
      manifest: {
        id: "/",
        name: "RajCommando Security Services",
        short_name: "RajCommando",
        description: "Protecting people. Securing businesses. Smarter Security. Stronger Protection.",
        theme_color: "#FFFFFF",
        background_color: "#FFFFFF",
        display: "standalone",
        scope: "/",
        start_url: "/",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "/branding/rajcommando-symbol.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
        shortcuts: [
          {
            name: "Request a Quote",
            short_name: "Quote",
            url: "/request-deployment",
            icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "Portal Login",
            short_name: "Login",
            url: "/login",
            icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "Security Services",
            short_name: "Services",
            url: "/services",
            icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,webmanifest}", "images/rajcommando/responsive/*-480.webp"],
        globIgnores: [
          "index.html",
          "**/node_modules/**/*",
          "branding/rajcommando-og-1200x630.png",
          "branding/rajcommando-symbol-512.png",
          "branding/rajcommando-logo-horizontal.png",
        ],
        navigateFallback: "/offline.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/sitemap.*\.xml$/, /^\/robots\.txt$/],
        cleanupOutdatedCaches: true,
        // One small offline copy per photograph, with requested sizes refreshed online.
        runtimeCaching: photoNames.map(name => ({
          urlPattern: new RegExp("/images/(?:rajcommando|rajforce)/(?:responsive/" + name + "-[0-9]+|" + name + ")\\.webp$"),
          handler: "StaleWhileRevalidate" as const,
          options: {
            cacheName: "rajcommando-photos",
            expiration: { maxEntries: 36, maxAgeSeconds: 604800 },
            precacheFallback: { fallbackURL: photoRoot + "responsive/" + name + "-480.webp" },
          },
        })),
      },
    }),
  ],
  build: {
    manifest: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: "vendor-query",
              test: /node_modules[\\/]@tanstack[\\/](react-query|query-core)[\\/]/,
              priority: 25,
            },
            {
              name: "vendor-table",
              test: /node_modules[\\/]@tanstack[\\/](react-table|table-core)[\\/]/,
              priority: 24,
            },
            {
              name: "vendor-charts",
              test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/,
              priority: 20,
            },
            {
              name: "vendor-motion",
              test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        changeOrigin: true,
      },
      "/sitemap.xml": {
        target: "http://localhost:8787",
        changeOrigin: true,
        rewrite: () => "/api/public/sitemap.xml",
      },
      "/robots.txt": {
        target: "http://localhost:8787",
        changeOrigin: true,
        rewrite: () => "/api/public/robots.txt",
      },
    },
  },
});
