import type { IncomingMessage, ServerResponse } from "node:http";

type NodeHandler = (req: IncomingMessage, res: ServerResponse) => unknown | Promise<unknown>;

let cached: Promise<NodeHandler> | null = null;

function loadHandler(): Promise<NodeHandler> {
  if (!cached) {
    cached = import("../apps/api/dist/vercel.js").then(
      (m) => (m.default?.default ?? m.default ?? m) as NodeHandler,
    );
  }
  return cached;
}

export async function handleVercelRequest(req: IncomingMessage, res: ServerResponse) {
  const rawUrl = req.url || "/";
  if (rawUrl === "/sitemap.xml" || rawUrl.startsWith("/sitemap.xml?")) {
    req.url = "/api/public/sitemap.xml";
  } else if (rawUrl === "/robots.txt" || rawUrl.startsWith("/robots.txt?")) {
    req.url = "/api/public/robots.txt";
  } else if (!rawUrl.startsWith("/api")) {
    const targetPath = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
    req.url = `/api/public/page-html?path=${encodeURIComponent(targetPath)}`;
  }
  const fn = await loadHandler();
  return fn(req, res);
}
