import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { rateLimit } from "../../middleware/rate-limit.js";

describe("Rate limiter integrity", () => {
  it("blocks excessive requests and returns Retry-After", async () => {
    const app = new Hono();

    app.use("*", rateLimit({ limit: 2 }));
    app.get("/test", c => c.json({ ok: true }));

    expect((await app.request("/test")).status).toBe(200);
    expect((await app.request("/test")).status).toBe(200);

    const response = await app.request("/test");

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("Retry-After")))
      .toBeGreaterThan(0);
  });

  it("does not share counters between limiter instances", async () => {
    const first = new Hono();
    const second = new Hono();

    first.use("*", rateLimit({ limit: 1 }));
    second.use("*", rateLimit({ limit: 1 }));

    first.get("/test", c => c.text("ok"));
    second.get("/test", c => c.text("ok"));

    expect((await first.request("/test")).status).toBe(200);
    expect((await first.request("/test")).status).toBe(429);
    expect((await second.request("/test")).status).toBe(200);
  });

  it("does not trust arbitrary forwarded IP headers locally", async () => {
    const app = new Hono();

    app.use("*", rateLimit({ limit: 1 }));
    app.get("/test", c => c.text("ok"));

    expect((await app.request("/test", {
      headers: { "x-forwarded-for": "192.0.2.1" }
    })).status).toBe(200);

    expect((await app.request("/test", {
      headers: { "x-forwarded-for": "192.0.2.2" }
    })).status).toBe(429);
  });

  it("does not count CORS preflight requests", async () => {
    const app = new Hono();

    app.use("*", rateLimit({ limit: 1 }));
    app.options("/test", c => c.text("ok"));
    app.get("/test", c => c.text("ok"));

    for (let i = 0; i < 5; i++) {
      expect((await app.request("/test", {
        method: "OPTIONS"
      })).status).toBe(200);
    }

    expect((await app.request("/test")).status).toBe(200);
    expect((await app.request("/test")).status).toBe(429);
  });

  it("resets counters after the configured window", async () => {
    const app = new Hono();

    app.use("*", rateLimit({
      limit: 1,
      windowMs: 50
    }));

    app.get("/test", c => c.text("ok"));

    expect((await app.request("/test")).status).toBe(200);
    expect((await app.request("/test")).status).toBe(429);

    await new Promise(resolve => setTimeout(resolve, 70));

    expect((await app.request("/test")).status).toBe(200);
  });
});
