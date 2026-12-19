import { ApiErrorSchema } from "@cherry/shared";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  RATE_LIMIT_RULES,
  createRateLimiter,
  createRateLimiters,
} from "../config/rate-limit.js";
import { errorHandler, notFoundHandler } from "../middleware/error-handler.js";

function limiterApp(middleware: express.RequestHandler) {
  const app = express();
  app.get("/resource", middleware, (_req, res) => {
    res.json({ ok: true });
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe("rate limit configuration", () => {
  it("uses the approved Slice 1 values", () => {
    expect(RATE_LIMIT_RULES).toEqual({
      global: { windowMs: 15 * 60 * 1_000, limit: 120 },
      consent: { windowMs: 15 * 60 * 1_000, limit: 10 },
      export: { windowMs: 60 * 60 * 1_000, limit: 5 },
      delete: { windowMs: 60 * 60 * 1_000, limit: 3 },
    });
  });

  it("builds all four limiters", () => {
    const limiters = createRateLimiters();

    expect(Object.keys(limiters).sort()).toEqual([
      "consent",
      "delete",
      "export",
      "global",
    ]);
    for (const limiter of Object.values(limiters)) {
      expect(typeof limiter).toBe("function");
    }
  });

  it("allows overriding limits for tests and future configuration", async () => {
    const app = limiterApp(
      createRateLimiter("export", { limit: 1, windowMs: 60_000 }),
    );

    expect((await request(app).get("/resource")).status).toBe(200);
    const limited = await request(app).get("/resource");

    expect(limited.status).toBe(429);
    expect(ApiErrorSchema.safeParse(limited.body).success).toBe(true);
  });

  it("enforces the default export limit of 5 per hour", async () => {
    const app = limiterApp(createRateLimiter("export"));

    for (let index = 0; index < 5; index += 1) {
      expect((await request(app).get("/resource")).status).toBe(200);
    }

    const limited = await request(app).get("/resource");
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      error: { code: "RATE_LIMITED", message: "Too many requests" },
    });
    expect(limited.headers["retry-after"]).toBeDefined();
  });

  it("enforces the default delete limit of 3 per hour", async () => {
    const app = limiterApp(createRateLimiter("delete"));

    for (let index = 0; index < 3; index += 1) {
      expect((await request(app).get("/resource")).status).toBe(200);
    }

    const limited = await request(app).get("/resource");
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      error: { code: "RATE_LIMITED", message: "Too many requests" },
    });
  });
});
