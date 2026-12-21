import { HealthResponseSchema } from "@cherry/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import type { TokenVerifier } from "../auth/token-verifier.js";
import type { AccountRepository } from "../repositories/account.repository.js";
import type { HealthDatabase } from "../repositories/health.repository.js";

const config = { corsOrigins: ["http://localhost:3000"], trustProxy: false };
const auth: TokenVerifier = {
  verify: () => Promise.reject(new Error("unused in health tests")),
};
const accounts: AccountRepository = {
  ensureUser: () => Promise.reject(new Error("unused in health tests")),
  getConsentSnapshot: () => Promise.reject(new Error("unused")),
  appendConsent: () => Promise.reject(new Error("unused")),
  listConsents: () => Promise.reject(new Error("unused")),
  withdrawConsentAndEraseProfile: () => Promise.reject(new Error("unused")),
  deleteUserAccount: () => Promise.reject(new Error("unused")),
};

function database(connected: boolean): HealthDatabase {
  return {
    $queryRaw: () =>
      connected
        ? Promise.resolve([{ "?column?": 1 }])
        : Promise.reject(new Error("connection refused")),
  };
}

function createTestApp(connected: boolean) {
  return createApp({
    health: database(connected),
    auth,
    accounts,
    config,
  });
}

describe("GET /api/v1/health", () => {
  it("returns 200 and confirms the database connection", async () => {
    const response = await request(createTestApp(true)).get("/api/v1/health");
    const body: unknown = response.body;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ status: "ok", database: "connected" });
    expect(HealthResponseSchema.safeParse(body).success).toBe(true);
  });

  it("returns 503 when the database is unreachable", async () => {
    const response = await request(createTestApp(false)).get("/api/v1/health");
    const body: unknown = response.body;

    expect(response.status).toBe(503);
    expect(body).toMatchObject({ status: "degraded", database: "disconnected" });
    expect(HealthResponseSchema.safeParse(body).success).toBe(true);
  });

  it("does not leak database error details", async () => {
    const response = await request(createTestApp(false)).get("/api/v1/health");

    expect(JSON.stringify(response.body)).not.toContain("connection refused");
  });
});

describe("unknown routes", () => {
  it("returns a typed 404 error envelope", async () => {
    const response = await request(createTestApp(true)).get("/api/v1/missing");
    const body: unknown = response.body;

    expect(response.status).toBe(404);
    expect(body).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
});
