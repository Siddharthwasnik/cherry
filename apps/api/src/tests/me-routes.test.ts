import {
  ApiErrorSchema,
  DPDP_CONSENT_VERSION,
  MeResponseSchema,
  WithdrawConsentResponseSchema,
} from "@cherry/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import type { TokenVerifier, VerifiedToken } from "../auth/token-verifier.js";
import {
  createFakeAccounts,
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";

const userId = randomUUID();
const confirmedToken = "confirmed-token";
const unconfirmedToken = "unconfirmed-token";
const anonymousToken = "anonymous-token";

const defaultTokens: Record<string, VerifiedToken> = {
  [confirmedToken]: { userId, emailVerified: true, isAnonymous: false },
  [unconfirmedToken]: { userId, emailVerified: false, isAnonymous: false },
  [anonymousToken]: { userId, emailVerified: false, isAnonymous: true },
};

function createTestApp(auth?: TokenVerifier) {
  const accounts = createFakeAccounts();
  const app = createApp({
    health: createStubHealth(),
    auth: auth ?? createFakeVerifier(defaultTokens),
    accounts: accounts.repository,
    config: {
      corsOrigins: ["http://localhost:3000"],
      trustProxy: false,
    },
  });
  return { app, accounts };
}

function authenticated(
  testRequest: request.Test,
  token = confirmedToken,
): request.Test {
  return testRequest.set("Authorization", `Bearer ${token}`);
}

describe("authentication on /me", () => {
  it.each([
    ["missing header", undefined],
    ["empty header", ""],
    ["wrong scheme", "Basic abc"],
    ["malformed bearer", "Bearer"],
    ["bearer with spaces", "Bearer a b"],
  ])("returns 401 for %s", async (_label, header) => {
    const { app } = createTestApp();

    const requestBuilder = request(app).get("/api/v1/me");
    if (header !== undefined) {
      requestBuilder.set("Authorization", header);
    }
    const response = await requestBuilder;
    const body: unknown = response.body;

    expect(response.status).toBe(401);
    expect(response.headers["www-authenticate"]).toBe("Bearer");
    expect(ApiErrorSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({
      error: { code: "UNAUTHORIZED", message: "Authentication required" },
    });
  });

  it("returns a generic 401 for a token the verifier rejects", async () => {
    const { app } = createTestApp();
    const rejected = "invalid-secret-token-value";

    const response = await authenticated(
      request(app).get("/api/v1/me"),
      rejected,
    );
    const body: unknown = response.body;

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: { code: "UNAUTHORIZED", message: "Authentication required" },
    });
    expect(JSON.stringify(body)).not.toContain(rejected);
  });

  it("returns 403 for an anonymous session", async () => {
    const { app, accounts } = createTestApp();

    const response = await authenticated(
      request(app).get("/api/v1/me"),
      anonymousToken,
    );
    const body: unknown = response.body;

    expect(response.status).toBe(403);
    expect(ApiErrorSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({
      error: {
        code: "FORBIDDEN",
        message: "A permanent account is required",
      },
    });
    expect(accounts.state.users.size).toBe(0);
  });

  it("returns 403 for anonymous sessions on consent mutations", async () => {
    const { app } = createTestApp();

    const response = await authenticated(
      request(app)
        .post("/api/v1/me/consents")
        .send({ version: DPDP_CONSENT_VERSION, accepted: true }),
      anonymousToken,
    );

    expect(response.status).toBe(403);
  });

  it("rejects malformed request bodies without echoing them", async () => {
    const { app } = createTestApp();
    const email = "secret@example.com";

    const response = await authenticated(
      request(app)
        .post("/api/v1/me/consents")
        .set("Content-Type", "application/json")
        .send(`{"version":"${DPDP_CONSENT_VERSION}","accepted":true,"email":"${email}"`),
    );
    const body: unknown = response.body;

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: { code: "BAD_REQUEST", message: "Invalid JSON body" },
    });
    expect(JSON.stringify(body)).not.toContain(email);
  });
});

describe("GET /me", () => {
  it("creates the user row idempotently from the token subject", async () => {
    const { app, accounts } = createTestApp();

    const first = await authenticated(request(app).get("/api/v1/me"));
    const second = await authenticated(request(app).get("/api/v1/me"));
    const firstBody: unknown = first.body;
    const secondBody: unknown = second.body;

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(MeResponseSchema.safeParse(firstBody).success).toBe(true);
    expect(MeResponseSchema.safeParse(secondBody).success).toBe(true);
    expect(firstBody).toEqual(secondBody);
    expect(firstBody).toMatchObject({
      user: { id: userId },
      consent: {
        requiredVersion: DPDP_CONSENT_VERSION,
        accepted: false,
        latest: null,
      },
    });
    expect(accounts.state.users.size).toBe(1);
    expect(accounts.state.users.get(userId)?.id).toBe(userId);
  });

  it("allows a permanent user without a confirmed email to read /me", async () => {
    const { app } = createTestApp();

    const response = await authenticated(
      request(app).get("/api/v1/me"),
      unconfirmedToken,
    );
    const body: unknown = response.body;

    expect(response.status).toBe(200);
    expect(MeResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ user: { id: userId } });
  });
});

describe("POST /me/consents", () => {
  it("records a grant for the current consent version", async () => {
    const { app, accounts } = createTestApp();

    const response = await authenticated(
      request(app)
        .post("/api/v1/me/consents")
        .send({ version: DPDP_CONSENT_VERSION, accepted: true }),
    );
    const body: unknown = response.body;

    expect(response.status).toBe(200);
    expect(MeResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      user: { id: userId },
      consent: {
        requiredVersion: DPDP_CONSENT_VERSION,
        accepted: true,
        latest: {
          version: DPDP_CONSENT_VERSION,
          action: "granted",
        },
      },
    });
    expect(accounts.state.consents).toHaveLength(1);
    expect(accounts.state.consents[0]).toMatchObject({
      userId,
      version: DPDP_CONSENT_VERSION,
      action: "granted",
    });
  });

  it("allows a permanent user without a confirmed email to grant consent", async () => {
    const { app, accounts } = createTestApp();

    const response = await authenticated(
      request(app)
        .post("/api/v1/me/consents")
        .send({ version: DPDP_CONSENT_VERSION, accepted: true }),
      unconfirmedToken,
    );

    expect(response.status).toBe(200);
    expect(accounts.state.consents).toHaveLength(1);
  });

  it("returns a fresh grant state after re-consenting", async () => {
    const { app, accounts } = createTestApp();

    await authenticated(
      request(app)
        .post("/api/v1/me/consents")
        .send({ version: DPDP_CONSENT_VERSION, accepted: true }),
    );
    const response = await authenticated(
      request(app)
        .post("/api/v1/me/consents")
        .send({ version: DPDP_CONSENT_VERSION, accepted: true }),
    );
    const body: unknown = response.body;

    expect(response.status).toBe(200);
    expect(MeResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      consent: { accepted: true, latest: { action: "granted" } },
    });
    expect(accounts.state.consents).toHaveLength(2);
  });

  it.each([
    ["a non-current version", { version: "1999-01-01", accepted: true }],
    ["accepted false", { version: DPDP_CONSENT_VERSION, accepted: false }],
    ["a missing accepted field", { version: DPDP_CONSENT_VERSION }],
    ["a missing version", { accepted: true }],
    [
      "an unrecognized field",
      { version: DPDP_CONSENT_VERSION, accepted: true, email: "x@y.in" },
    ],
  ])("rejects %s without recording a grant", async (_label, payload) => {
    const { app, accounts } = createTestApp();

    const response = await authenticated(
      request(app).post("/api/v1/me/consents").send(payload),
    );
    const body: unknown = response.body;

    expect(response.status).toBe(400);
    expect(ApiErrorSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ error: { code: "BAD_REQUEST" } });
    expect(accounts.state.consents).toHaveLength(0);
    expect(accounts.state.users.size).toBe(0);
  });
});

describe("POST /me/consents/withdraw", () => {
  it("withdraws consent and returns the updated state", async () => {
    const { app, accounts } = createTestApp();

    await authenticated(
      request(app)
        .post("/api/v1/me/consents")
        .send({ version: DPDP_CONSENT_VERSION, accepted: true }),
    );
    const response = await authenticated(
      request(app).post("/api/v1/me/consents/withdraw"),
    );
    const body: unknown = response.body;

    expect(response.status).toBe(200);
    expect(WithdrawConsentResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      consent: {
        requiredVersion: DPDP_CONSENT_VERSION,
        accepted: false,
        latest: {
          version: DPDP_CONSENT_VERSION,
          action: "withdrawn",
        },
      },
    });
    expect(accounts.state.withdrawCalls).toEqual([
      { userId, version: DPDP_CONSENT_VERSION },
    ]);
    expect(accounts.state.consents.map((event) => event.action)).toEqual([
      "granted",
      "withdrawn",
    ]);
  });
});
