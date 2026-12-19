import { describe, expect, it } from "vitest";
import { parseEnv } from "../config/env.js";

const databaseUrl = "postgresql://user:password@localhost:5432/cherry_test";
const jwksUrl =
  "https://project.supabase.co/auth/v1/.well-known/jwks.json";
const issuer = "https://project.supabase.co/auth/v1";

const validEnv = {
  NODE_ENV: "test",
  PORT: "5001",
  DATABASE_URL: databaseUrl,
  CLIENT_URL: "http://localhost:3000",
  TRUST_PROXY: "false",
  SUPABASE_JWKS_URL: jwksUrl,
  SUPABASE_JWT_ISSUER: issuer,
  SUPABASE_JWT_AUDIENCE: "authenticated",
};

describe("parseEnv", () => {
  it("applies defaults when optional values are missing", () => {
    const env = parseEnv({
      DATABASE_URL: databaseUrl,
      SUPABASE_JWKS_URL: jwksUrl,
      SUPABASE_JWT_ISSUER: issuer,
    });

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(5000);
    expect(env.CLIENT_URL).toBe("http://localhost:3000");
    expect(env.TRUST_PROXY).toBe("false");
    expect(env.SUPABASE_JWT_AUDIENCE).toBe("authenticated");
    expect(env.supabaseJwtIssuer).toBe(issuer);
    expect(env.corsOrigins).toEqual(["http://localhost:3000"]);
  });

  it("coerces PORT to a number", () => {
    expect(parseEnv(validEnv).PORT).toBe(5001);
  });

  it("rejects a non-PostgreSQL DATABASE_URL", () => {
    expect(() =>
      parseEnv({ ...validEnv, DATABASE_URL: "mysql://localhost/cherry" }),
    ).toThrow(/DATABASE_URL/);
  });

  it("does not echo secret values in the error message", () => {
    const secret = "postgresql://user:supersecret@localhost/db";

    try {
      parseEnv({ ...validEnv, PORT: "not-a-port", DATABASE_URL: secret });
      expect.unreachable("parseEnv should have thrown");
    } catch (error) {
      expect(String(error)).not.toContain("supersecret");
    }
  });

  it("derives the Supabase issuer from SUPABASE_URL", () => {
    const env = parseEnv({
      DATABASE_URL: databaseUrl,
      SUPABASE_JWKS_URL: jwksUrl,
      SUPABASE_URL: "https://project.supabase.co/",
    });

    expect(env.supabaseJwtIssuer).toBe(issuer);
  });

  it("normalizes an explicit Supabase issuer", () => {
    const env = parseEnv({
      ...validEnv,
      SUPABASE_JWT_ISSUER: `${issuer}/`,
    });

    expect(env.supabaseJwtIssuer).toBe(issuer);
  });

  it("requires an explicit or derivable Supabase issuer", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: databaseUrl,
        SUPABASE_JWKS_URL: jwksUrl,
      }),
    ).toThrow(/SUPABASE_JWT_ISSUER/);
  });

  it("requires SUPABASE_JWKS_URL", () => {
    const { SUPABASE_JWKS_URL: _removed, ...withoutJwks } = validEnv;

    expect(() => parseEnv(withoutJwks)).toThrow(/SUPABASE_JWKS_URL/);
  });

  it.each([
    ["a path", "http://localhost:3000/app"],
    ["a trailing slash", "http://localhost:3000/"],
    ["credentials", "http://user:pass@localhost:3000"],
    ["a query string", "http://localhost:3000?next=/account"],
    ["a wildcard", "*"],
    ["a non-http scheme", "ws://localhost:3000"],
  ])("rejects CLIENT_URL with %s", (_label, clientUrl) => {
    expect(() => parseEnv({ ...validEnv, CLIENT_URL: clientUrl })).toThrow(
      /CLIENT_URL/,
    );
  });

  it("parses CORS_ORIGINS as a comma-separated allowlist", () => {
    const env = parseEnv({
      ...validEnv,
      CORS_ORIGINS: "https://cherry.example, https://admin.cherry.example",
    });

    expect(env.corsOrigins).toEqual([
      "https://cherry.example",
      "https://admin.cherry.example",
    ]);
  });

  it("deduplicates CORS_ORIGINS and falls back to CLIENT_URL when empty", () => {
    expect(
      parseEnv({
        ...validEnv,
        CORS_ORIGINS:
          "https://cherry.example, https://cherry.example, http://localhost:3000",
      }).corsOrigins,
    ).toEqual(["https://cherry.example", "http://localhost:3000"]);

    expect(
      parseEnv({ ...validEnv, CORS_ORIGINS: "  " }).corsOrigins,
    ).toEqual(["http://localhost:3000"]);
  });

  it.each([
    ["a wildcard", "*"],
    ["a wildcard entry", "https://cherry.example,*"],
    ["a path", "https://cherry.example/app"],
    ["credentials", "https://user:pass@cherry.example"],
    ["an empty entry", "https://cherry.example,,http://localhost:3000"],
  ])("rejects CORS_ORIGINS with %s", (_label, origins) => {
    expect(() => parseEnv({ ...validEnv, CORS_ORIGINS: origins })).toThrow(
      /CORS_ORIGINS/,
    );
  });
});
