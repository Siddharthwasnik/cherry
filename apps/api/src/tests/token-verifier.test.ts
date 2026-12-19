import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  type JWK,
} from "jose";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSupabaseTokenVerifier,
  type SupabaseTokenVerifierConfig,
} from "../auth/token-verifier.js";

const issuer = "https://project.supabase.co/auth/v1";
const audience = "authenticated";
const userId = randomUUID();

const config: SupabaseTokenVerifierConfig = {
  jwksUrl:
    "https://project.supabase.co/auth/v1/.well-known/jwks.json",
  issuer,
  audience,
};

type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
type Algorithm = "ES256" | "RS256";

async function createKeySet(alg: Algorithm) {
  const { publicKey, privateKey } = await generateKeyPair(alg, {
    extractable: true,
  });
  const publicJwk = await exportJWK(publicKey);
  const jwk: JWK = { ...publicJwk, kid: "test-key", alg, use: "sig" };
  return {
    privateKey,
    jwks: createLocalJWKSet({ keys: [jwk] }),
    jwksJson: { keys: [jwk] },
  };
}

interface TokenOptions {
  alg?: Algorithm;
  emailVerified?: unknown;
  includeEmailVerified?: boolean;
  isAnonymous?: unknown;
  includeIsAnonymous?: boolean;
  issuer?: string;
  audience?: string;
  subject?: string | null;
  expiresAt?: number | string;
}

async function signToken(privateKey: PrivateKey, options: TokenOptions = {}) {
  const payload: Record<string, unknown> = {};
  if (options.includeEmailVerified ?? "emailVerified" in options) {
    payload.email_verified = options.emailVerified;
  }
  if (options.includeIsAnonymous ?? "isAnonymous" in options) {
    payload.is_anonymous = options.isAnonymous;
  }

  let jwt = new SignJWT(payload)
    .setProtectedHeader({ alg: options.alg ?? "ES256", kid: "test-key" })
    .setIssuer(options.issuer ?? issuer)
    .setAudience(options.audience ?? audience)
    .setIssuedAt();

  if (options.subject !== null) {
    jwt = jwt.setSubject(options.subject ?? userId);
  }

  return jwt
    .setExpirationTime(
      options.expiresAt ?? Math.floor(Date.now() / 1000) + 300,
    )
    .sign(privateKey);
}

describe("createSupabaseTokenVerifier", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("verifies an ES256 token and maps claims", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const token = await signToken(keySet.privateKey, {
      emailVerified: true,
      isAnonymous: false,
    });

    await expect(verifier.verify(token)).resolves.toEqual({
      userId,
      emailVerified: true,
      isAnonymous: false,
    });
  });

  it("verifies an RS256 token", async () => {
    const keySet = await createKeySet("RS256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const token = await signToken(keySet.privateKey, {
      alg: "RS256",
      emailVerified: true,
    });

    await expect(verifier.verify(token)).resolves.toMatchObject({
      userId,
      emailVerified: true,
    });
  });

  it("treats a missing or non-boolean email_verified as false", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);

    const missing = await signToken(keySet.privateKey);
    await expect(verifier.verify(missing)).resolves.toMatchObject({
      emailVerified: false,
    });

    for (const value of ["true", 1, null]) {
      const token = await signToken(keySet.privateKey, {
        emailVerified: value,
      });
      await expect(verifier.verify(token)).resolves.toMatchObject({
        emailVerified: false,
      });
    }
  });

  it("maps is_anonymous", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const token = await signToken(keySet.privateKey, {
      isAnonymous: true,
    });

    await expect(verifier.verify(token)).resolves.toMatchObject({
      isAnonymous: true,
    });
  });

  it("rejects an expired token", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const token = await signToken(keySet.privateKey, {
      expiresAt: Math.floor(Date.now() / 1000) - 60,
    });

    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it("rejects the wrong audience", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const token = await signToken(keySet.privateKey, {
      audience: "service_role",
    });

    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it("rejects the wrong issuer", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const token = await signToken(keySet.privateKey, {
      issuer: "https://other.example/auth/v1",
    });

    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it("rejects a token signed by a different key", async () => {
    const keySet = await createKeySet("ES256");
    const otherKeySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const token = await signToken(otherKeySet.privateKey);

    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it("rejects a missing or non-UUID subject", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);

    const missingSubject = await signToken(keySet.privateKey, {
      subject: null,
    });
    await expect(verifier.verify(missingSubject)).rejects.toThrow(
      "Invalid token subject",
    );

    const badSubject = await signToken(keySet.privateKey, {
      subject: "not-a-uuid",
    });
    await expect(verifier.verify(badSubject)).rejects.toThrow(
      "Invalid token subject",
    );
  });

  it("rejects a token using a disallowed algorithm", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const token = await new SignJWT({ email_verified: true })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode("a-symmetric-secret"));

    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it("rejects a malformed token without echoing it", async () => {
    const keySet = await createKeySet("ES256");
    const verifier = createSupabaseTokenVerifier(config, keySet.jwks);
    const malformed = "not-a-jwt-secret-token-value";

    await expect(verifier.verify(malformed)).rejects.not.toThrow(malformed);
  });

  it("verifies through the remote JWKS URL without network access", async () => {
    const keySet = await createKeySet("ES256");
    const token = await signToken(keySet.privateKey, {
      emailVerified: true,
    });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify(keySet.jwksJson), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    const verifier = createSupabaseTokenVerifier(config);

    await expect(verifier.verify(token)).resolves.toMatchObject({
      userId,
      emailVerified: true,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(config.jwksUrl);
  });
});
