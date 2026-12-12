import { createClient } from "redis";
import type { Context, Next } from "hono";
import { createHash } from "node:crypto";

type SharedCounter = (
  key: string,
  windowMs: number
) => Promise<{ count: number; retryAfter: number }>;

let lastSharedCleanup = 0;

export const postgresRateCounter: SharedCounter = async (key, windowMs) => {
  const { pool } = await import("../db/index.js");

  const hashedKey = createHash("sha256")
    .update(key)
    .digest("hex");

  const result = await pool.query(`
    INSERT INTO api_rate_limit_buckets
      (bucket_key, hits, expires_at)
    VALUES (
      $1, 1,
      statement_timestamp() +
        $2::bigint * interval '1 millisecond'
    )
    ON CONFLICT (bucket_key) DO UPDATE SET
      hits = CASE
        WHEN api_rate_limit_buckets.expires_at <= statement_timestamp()
        THEN 1
        ELSE api_rate_limit_buckets.hits + 1
      END,
      expires_at = CASE
        WHEN api_rate_limit_buckets.expires_at <= statement_timestamp()
        THEN statement_timestamp() +
          $2::bigint * interval '1 millisecond'
        ELSE api_rate_limit_buckets.expires_at
      END
    RETURNING hits,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM
        (expires_at - statement_timestamp())))) AS retry_after
  `, [hashedKey, windowMs]);

  const now = Date.now();

  if (now - lastSharedCleanup >= 300000) {
    lastSharedCleanup = now;

    void pool.query(`
      DELETE FROM api_rate_limit_buckets
      WHERE expires_at < statement_timestamp()
        AND bucket_key IN (
        SELECT bucket_key
        FROM api_rate_limit_buckets
        WHERE expires_at < statement_timestamp()
        ORDER BY expires_at
        LIMIT 5000
      )
    `).catch(() => {});
  }

  return {
    count: Number(result.rows[0].hits),
    retryAfter: Number(result.rows[0].retry_after)
  };
};

// Optional shared Redis counter: atomic increment and expiry in one round trip.

let localRedisConnection: Promise<ReturnType<typeof createClient>> | undefined;

async function getLocalRedisClient() {
  if (!localRedisConnection) {
    const client = createClient({
      url: process.env.SENTRICORE_REDIS_URL,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 2000,
        reconnectStrategy: false,
      },
    });

    client.on("error", () => {
      console.error("[rate-limit] Redis connection error");
    });

    localRedisConnection = client.connect()
      .then(() => client)
      .catch((error) => {
        localRedisConnection = undefined;
        throw error;
      });
  }

  const client = await localRedisConnection;
  if (!client.isReady) {
    localRedisConnection = undefined;
    throw new Error("Redis connection unavailable");
  }

  return client;
}

export const redisRateCounter: SharedCounter = async (key, windowMs) => {
  if (process.env.SENTRICORE_REDIS_URL) {
    const client = await getLocalRedisClient();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const operation = client.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('PTTL',KEYS[1])}",
      {
        keys: ["sentricore:rate-limit:" + key],
        arguments: [String(windowMs)],
      }
    );

    const result = await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          // Do not retry an increment with an unknown outcome.
          localRedisConnection = undefined;
          void client.disconnect().catch(() => {});
          reject(new Error("Redis counter timeout"));
        }, 3000);
      }),
    ]).finally(() => { if (timer) clearTimeout(timer); });

    if (!Array.isArray(result) || result.length !== 2) {
      throw new Error("Invalid Redis counter response");
    }

    const count = result[0];
    const ttl = result[1];

    if (
      typeof count !== "number" ||
      typeof ttl !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 1 ||
      !Number.isFinite(ttl) ||
      ttl < 0
    ) {
      throw new Error("Invalid Redis counter response");
    }

    return {
      count,
      retryAfter: Math.max(1, Math.ceil(ttl / 1000)),
    };
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !url.startsWith("https://")) throw new Error("Redis configuration missing");
  const script = `local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('PTTL',KEYS[1])}`;
  const response = await fetch(url, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", script, "1", "sentricore:rate:" + createHash("sha256").update(key).digest("hex"), String(windowMs)]),
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error("Redis rate counter unavailable");
  const body = await response.json() as { result?: [number, number]; error?: string };
  if (body.error || !Array.isArray(body.result) || !Number.isFinite(body.result[0]) || body.result[1] < 0) throw new Error("Invalid Redis counter response");
  return { count: body.result[0], retryAfter: Math.max(1, Math.ceil(body.result[1] / 1000)) };
};

type RateLimitEntry = {
  count: number;
  reset: number;
};

type RateLimitOptions = {
  limit?: number;
  windowMs?: number;
  scope?: "ip" | "user";
  namespace?: string;
  sharedCounter?: SharedCounter;
};

export function rateLimit({
  limit = 120,
  windowMs = 60_000,
  scope = "ip",
  namespace = "default",
  sharedCounter,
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

    if (sharedCounter) {
      try {
        const result = await sharedCounter(
          `${namespace}:${key}`, windowMs
        );

        if (result.count > limit) {
          c.header("Retry-After", String(result.retryAfter));
          return c.json({
            error: "Rate limit exceeded",
            retryAfter: result.retryAfter
          }, 429);
        }
      } catch {
        c.header("Retry-After", "5");
        return c.json({
          error: "Service temporarily unavailable",
          retryAfter: 5
        }, 503);
      }

      await next();
      return;
    }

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
