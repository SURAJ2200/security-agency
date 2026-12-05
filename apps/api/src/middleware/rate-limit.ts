import type { Context, Next } from "hono";

const hits = new Map<string, { count: number; reset: number }>();

export function rateLimit({ limit = 120, windowMs = 60_000 } = {}) {
  return async (c: Context, next: Next) => {
    const key = `${c.req.header("x-forwarded-for") || "local"}:${c.req.path}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
      await next();
      return;
    }
    entry.count += 1;
    if (entry.count > limit) {
      return c.json({ error: "Rate limit exceeded" }, 429);
    }
    await next();
  };
}
