import {
  ApiErrorSchema,
  DPDP_CONSENT_VERSION,
  HealthResponseSchema,
} from "@cherry/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp, type AppConfig } from "../app.js";
import type { TokenVerifier } from "../auth/token-verifier.js";
import {
  createFakeAccounts,
  createFakeVerifier,
  createStubHealth,
  type FakeAccounts,
} from "./helpers/fake-accounts.js";

const userId = randomUUID();
const allowedOrigin = "https://app.cherry.test";
const token = "valid-token";

function createTestApp(options: {
  config?: Partial<AppConfig>;
  accounts?: FakeAccounts;
  auth?: TokenVerifier;
} = {}) {
  const accounts = options.accounts ?? createFakeAccounts();
  const app = createApp({
    health: createStubHealth(),
    auth:
      options.auth ??
      createFakeVerifier({
        [token]: { userId, emailVerified: true, isAnonymous: false },
      }),
    accounts: accounts.repository,
    config: {
      corsOrigins: [allowedOrigin],
      trustProxy: false,
      ...options.config,
    },
  });
  return { app, accounts };
}

function errorCode(body: unknown): string | undefined {
  const parsed = ApiErrorSchema.safeParse(body);
  return parsed.success ? parsed.data.error.code : undefined;
}

describe("CORS allowlist", () => {
  it("allows an exact configured origin with credentials", async () => {
    const { app } = createTestApp();

    const response = await request(app)
      .get("/api/v1/health")
      .set("Origin", allowedOrigin);

    expect(response.status).toBe(200);
    expect(HealthResponseSchema.safeParse(response.body).success).toBe(true);
    expect(response.headers["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("answers preflight for an allowed origin", async () => {
    const { app } = createTestApp();

    const response = await request(app)
      .options("/api/v1/me/consents")
      .set("Origin", allowedOrigin)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("rejects a disallowed origin with a typed 403 envelope", async () => {
    const { app } = createTestApp();
    const disallowed = "https://evil.example";

    const response = await request(app)
      .get("/api/v1/health")
      .set("Origin", disallowed);
    const body: unknown = response.body;

    expect(response.status).toBe(403);
    expect(errorCode(body)).toBe("FORBIDDEN");
    expect(body).toMatchObject({
      error: { code: "FORBIDDEN", message: "Origin not allowed" },
    });
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("rejects a disallowed preflight origin", async () => {
    const { app } = createTestApp();

    const response = await request(app)
      .options("/api/v1/me/consents")
      .set("Origin", "http://localhost:3000")
      .set("Access-Control-Request-Method", "POST");

    expect(response.status).toBe(403);
    expect(errorCode(response.body)).toBe("FORBIDDEN");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("allows requests without an Origin header", async () => {
    const { app } = createTestApp();

    const response = await request(app).get("/api/v1/health");

    expect(response.status).toBe(200);
  });
});

describe("rate limiting in the app", () => {
  it("returns the standard 429 envelope from the global limiter", async () => {
    const { app } = createTestApp({
      config: { rateLimits: { global: { limit: 2, windowMs: 60_000 } } },
    });

    const first = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);
    const second = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const limited = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);
    const body: unknown = limited.body;

    expect(limited.status).toBe(429);
    expect(ApiErrorSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({
      error: { code: "RATE_LIMITED", message: "Too many requests" },
    });
    expect(limited.headers["ratelimit"]).toBeDefined();
  });

  it("does not apply the global limiter to health checks", async () => {
    const { app } = createTestApp({
      config: { rateLimits: { global: { limit: 1, windowMs: 60_000 } } },
    });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request(app).get("/api/v1/health");
      expect(response.status).toBe(200);
    }
  });

  it("applies the stricter consent limiter to consent mutations", async () => {
    const accounts = createFakeAccounts();
    const { app } = createTestApp({
      accounts,
      config: { rateLimits: { consent: { limit: 2, windowMs: 60_000 } } },
    });
    const body = {
      version: DPDP_CONSENT_VERSION,
      accepted: true,
    };

    expect(
      (
        await request(app)
          .post("/api/v1/me/consents")
          .set("Authorization", `Bearer ${token}`)
          .send(body)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post("/api/v1/me/consents")
          .set("Authorization", `Bearer ${token}`)
          .send(body)
      ).status,
    ).toBe(200);

    const limited = await request(app)
      .post("/api/v1/me/consents")
      .set("Authorization", `Bearer ${token}`)
      .send(body);
    const responseBody: unknown = limited.body;

    expect(limited.status).toBe(429);
    expect(responseBody).toEqual({
      error: { code: "RATE_LIMITED", message: "Too many requests" },
    });
    expect(accounts.state.consents).toHaveLength(2);
  });

  it("counts withdraw under the consent limiter as well", async () => {
    const { app } = createTestApp({
      config: { rateLimits: { consent: { limit: 1, windowMs: 60_000 } } },
    });

    const first = await request(app)
      .post("/api/v1/me/consents/withdraw")
      .set("Authorization", `Bearer ${token}`);
    const second = await request(app)
      .post("/api/v1/me/consents/withdraw")
      .set("Authorization", `Bearer ${token}`);

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(errorCode(second.body)).toBe("RATE_LIMITED");
  });
});
