import { ApiErrorSchema, MeResponseSchema } from "@cherry/shared";
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  type JWK,
} from "jose";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import {
  createSupabaseTokenVerifier,
  type TokenVerifier,
} from "../auth/token-verifier.js";
import {
  createFakeAccounts,
  createStubHealth,
} from "./helpers/fake-accounts.js";

const issuer = "https://project.supabase.co/auth/v1";
const audience = "authenticated";
const userId = randomUUID();
const kid = "test-key";

type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

interface SignOptions {
  audience?: string;
  claims?: Record<string, unknown>;
  expiresAt?: number | string;
  issuer?: string;
  subject?: string | null;
}

let verifier: TokenVerifier;
let primaryKey: PrivateKey;
let otherKey: PrivateKey;

async function createSigner() {
  const { publicKey, privateKey } = await generateKeyPair("ES256", {
    extractable: true,
  });
  const jwk: JWK = {
    ...(await exportJWK(publicKey)),
    kid,
    alg: "ES256",
    use: "sig",
  };
  return { jwk, privateKey };
}

beforeAll(async () => {
  const primary = await createSigner();
  const other = await createSigner();
  primaryKey = primary.privateKey;
  otherKey = other.privateKey;
  verifier = createSupabaseTokenVerifier(
    {
      jwksUrl: "https://project.supabase.co/auth/v1/.well-known/jwks.json",
      issuer,
      audience,
    },
    createLocalJWKSet({ keys: [primary.jwk] }),
  );
});

async function signToken(
  key: PrivateKey,
  options: SignOptions = {},
): Promise<string> {
  const payload = { email_verified: true, ...options.claims };
  let jwt = new SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid })
    .setIssuer(options.issuer ?? issuer)
    .setAudience(options.audience ?? audience)
    .setIssuedAt();

  if (options.subject !== null) {
    jwt = jwt.setSubject(options.subject ?? userId);
  }

  return jwt
    .setExpirationTime(options.expiresAt ?? "5m")
    .sign(key);
}

function createTestApp() {
  const accounts = createFakeAccounts();
  const app = createApp({
    health: createStubHealth(),
    auth: verifier,
    accounts: accounts.repository,
    config: { corsOrigins: ["http://localhost:3000"], trustProxy: false },
  });
  return { app, accounts };
}

function expectUnauthorized(response: request.Response): void {
  const body: unknown = response.body;

  expect(response.status).toBe(401);
  expect(response.headers["www-authenticate"]).toBe("Bearer");
  expect(ApiErrorSchema.safeParse(body).success).toBe(true);
  expect(body).toEqual({
    error: { code: "UNAUTHORIZED", message: "Authentication required" },
  });
}

describe("Supabase access token verification through /me", () => {
  it("accepts a valid token and returns the account envelope", async () => {
    const { app, accounts } = createTestApp();
    const token = await signToken(primaryKey);

    const response = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(MeResponseSchema.safeParse(response.body).success).toBe(true);
    expect(response.body).toMatchObject({ user: { id: userId } });
    expect(accounts.state.users.size).toBe(1);
  });

  it("returns 401 for a missing header", async () => {
    const { app } = createTestApp();

    expectUnauthorized(await request(app).get("/api/v1/me"));
  });

  it.each([
    "Bearer",
    "Bearer a b",
    "Token abc",
    "Bearer not-a-jwt",
    "Bearer a.b.c",
  ])("returns 401 for the malformed header %s", async (header) => {
    const { app } = createTestApp();

    const response = await request(app)
      .get("/api/v1/me")
      .set("Authorization", header);

    expectUnauthorized(response);
  });

  it("returns 401 for an expired token", async () => {
    const { app } = createTestApp();
    const token = await signToken(primaryKey, {
      expiresAt: Math.floor(Date.now() / 1000) - 60,
    });

    const response = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expectUnauthorized(response);
  });

  it("returns 401 for the wrong audience", async () => {
    const { app } = createTestApp();
    const token = await signToken(primaryKey, { audience: "service_role" });

    const response = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expectUnauthorized(response);
  });

  it("returns 401 for the wrong issuer", async () => {
    const { app } = createTestApp();
    const token = await signToken(primaryKey, {
      issuer: "https://other.example/auth/v1",
    });

    const response = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expectUnauthorized(response);
  });

  it("returns 401 for a token signed by an unknown key", async () => {
    const { app } = createTestApp();
    const token = await signToken(otherKey);

    const response = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expectUnauthorized(response);
  });
});
