import type { Context, Next } from "hono";

type RateLimitEntry = {
  count: number;
  reset: number;
};

type RateLimitOptions = {
  limit?: number;
  windowMs?: number;
  scope?: "ip" | "user";
};

export function rateLimit({
  limit = 120,
  windowMs = 60_000,
  scope = "ip",
}: RateLimitOptions = {}) {
  const hits = new Map<string, RateLimitEntry>();
  let lastCleanup = 0;
  const maxEntries = 50_000;

  return async (c: Context, next: Next) => {
    if (c.req.method === "OPTIONS") {
      await next();
      return;
    }

    const now = Date.now();

    if (now - lastCleanup >= windowMs) {
      for (const [key, entry] of hits) {
        if (entry.reset <= now) hits.delete(key);
      }
      lastCleanup = now;
    }

    const user = c.get("user") as
      | { id?: string }
      | undefined;

    if (scope === "user" && !user?.id) {
      await next();
      return;
    }

    const ip = process.env.VERCEL === "1"
      ? (
          c.req.header("x-vercel-forwarded-for") ||
          "unknown"
        ).split(",")[0].trim()
      : "local";

    const identity = scope === "user"
      ? user!.id!
      : ip;

    const key = scope === "user"
      ? `user:${identity}`
      : `ip:${identity}:${c.req.path}`;

    let entry = hits.get(key);

    if (!entry || entry.reset <= now) {
      if (!entry && hits.size >= maxEntries) {
        c.header("Retry-After", "60");
        return c.json({
          error: "Server busy. Please retry shortly."
        }, 429);
      }

      entry = {
        count: 0,
        reset: now + windowMs,
      };

      hits.set(key, entry);
    }

    entry.count += 1;

    if (entry.count > limit) {
      const retryAfter = Math.max(
        1,
        Math.ceil((entry.reset - now) / 1000)
      );

      c.header("Retry-After", String(retryAfter));

      return c.json({
        error: "Rate limit exceeded",
        retryAfter,
      }, 429);
    }

    await next();
  };
}
