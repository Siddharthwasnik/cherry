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
    expect(env.REMINDER_SCHEDULER_ENABLED).toBe("true");
    expect(env.REMINDER_SCHEDULER_INTERVAL_MS).toBe(60_000);
    expect(env.REMINDER_EMAIL_API_KEY).toBeUndefined();
    expect(env.REMINDER_EMAIL_FROM).toBeUndefined();
    expect(env.EXTRACTION_SCHEDULER_ENABLED).toBe("false");
    expect(env.EXTRACTION_SCHEDULER_INTERVAL_MS).toBe(60_000);
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.EXTRACTION_MODEL).toBe("gemini-3.5-flash-lite");
    expect(env.EXTRACTION_PROMPT_VERSION).toBe("extraction-v1");
    expect(env.EXTRACTION_DAILY_COST_CAP_CENTS).toBe(500);
    expect(env.EXTRACTION_MAX_RETRIES).toBe(3);
    expect(env.EXTRACTION_RETRY_MIN_DELAY_MS).toBe(30_000);
    expect(env.EXTRACTION_RETRY_MAX_DELAY_MS).toBe(86_400_000);
    expect(env.EXTRACTION_FETCH_TIMEOUT_MS).toBe(30_000);
    expect(env.EXTRACTION_CACHE_TTL_DAYS).toBe(7);
    expect(env.EXTRACTION_RATE_LIMIT_PER_MINUTE).toBe(10);
    expect(env.EXTRACTION_MAX_PROMPT_CHARS).toBe(32_000);
  });

  it("parses Gemini extraction configuration and treats a blank API key as unset", () => {
    const env = parseEnv({
      ...validEnv,
      EXTRACTION_SCHEDULER_ENABLED: "true",
      EXTRACTION_SCHEDULER_INTERVAL_MS: "5000",
      GEMINI_API_KEY: "  test-gemini-key  ",
      EXTRACTION_MODEL: "gemini-3.8-flash",
      EXTRACTION_PROMPT_VERSION: "extraction-v2",
      EXTRACTION_DAILY_COST_CAP_CENTS: "250",
      EXTRACTION_MAX_RETRIES: "1",
      EXTRACTION_RETRY_MIN_DELAY_MS: "1000",
      EXTRACTION_RETRY_MAX_DELAY_MS: "60000",
      EXTRACTION_FETCH_TIMEOUT_MS: "10000",
      EXTRACTION_CACHE_TTL_DAYS: "3",
      EXTRACTION_RATE_LIMIT_PER_MINUTE: "5",
      EXTRACTION_MAX_PROMPT_CHARS: "20000",
    });

    expect(env.EXTRACTION_SCHEDULER_ENABLED).toBe("true");
    expect(env.EXTRACTION_SCHEDULER_INTERVAL_MS).toBe(5000);
    expect(env.GEMINI_API_KEY).toBe("  test-gemini-key  ");
    expect(env.EXTRACTION_MODEL).toBe("gemini-3.8-flash");
    expect(env.EXTRACTION_PROMPT_VERSION).toBe("extraction-v2");
    expect(env.EXTRACTION_DAILY_COST_CAP_CENTS).toBe(250);
    expect(env.EXTRACTION_MAX_RETRIES).toBe(1);
    expect(env.EXTRACTION_RETRY_MIN_DELAY_MS).toBe(1000);
    expect(env.EXTRACTION_RETRY_MAX_DELAY_MS).toBe(60_000);
    expect(env.EXTRACTION_FETCH_TIMEOUT_MS).toBe(10_000);
    expect(env.EXTRACTION_CACHE_TTL_DAYS).toBe(3);
    expect(env.EXTRACTION_RATE_LIMIT_PER_MINUTE).toBe(5);
    expect(env.EXTRACTION_MAX_PROMPT_CHARS).toBe(20_000);

    expect(
      parseEnv({ ...validEnv, GEMINI_API_KEY: "" }).GEMINI_API_KEY,
    ).toBeUndefined();
  });

  it("rejects invalid extraction scheduler settings", () => {
    expect(() =>
      parseEnv({ ...validEnv, EXTRACTION_SCHEDULER_INTERVAL_MS: "999" }),
    ).toThrow(/EXTRACTION_SCHEDULER_INTERVAL_MS/);
    expect(() =>
      parseEnv({ ...validEnv, EXTRACTION_SCHEDULER_ENABLED: "yes" }),
    ).toThrow(/EXTRACTION_SCHEDULER_ENABLED/);
    expect(() =>
      parseEnv({ ...validEnv, EXTRACTION_MAX_RETRIES: "4" }),
    ).toThrow(/EXTRACTION_MAX_RETRIES/);
    expect(() =>
      parseEnv({ ...validEnv, EXTRACTION_DAILY_COST_CAP_CENTS: "-1" }),
    ).toThrow(/EXTRACTION_DAILY_COST_CAP_CENTS/);
  });

  it("parses reminder email and scheduler configuration", () => {
    const env = parseEnv({
      ...validEnv,
      REMINDER_EMAIL_API_KEY: "re_test_key",
      REMINDER_EMAIL_FROM: "Cherry <reminders@cherry.example>",
      REMINDER_SCHEDULER_ENABLED: "false",
      REMINDER_SCHEDULER_INTERVAL_MS: "30000",
    });
    expect(env.REMINDER_EMAIL_API_KEY).toBe("re_test_key");
    expect(env.REMINDER_EMAIL_FROM).toBe("Cherry <reminders@cherry.example>");
    expect(env.REMINDER_SCHEDULER_ENABLED).toBe("false");
    expect(env.REMINDER_SCHEDULER_INTERVAL_MS).toBe(30_000);
  });

  it("requires reminder email API key and from address together", () => {
    expect(() =>
      parseEnv({ ...validEnv, REMINDER_EMAIL_API_KEY: "re_test_key" }),
    ).toThrow(/REMINDER_EMAIL_API_KEY and REMINDER_EMAIL_FROM/);
    expect(() =>
      parseEnv({
        ...validEnv,
        REMINDER_EMAIL_FROM: "reminders@cherry.example",
      }),
    ).toThrow(/REMINDER_EMAIL_API_KEY and REMINDER_EMAIL_FROM/);
  });

  it("rejects an invalid reminder scheduler interval or flag", () => {
    expect(() =>
      parseEnv({ ...validEnv, REMINDER_SCHEDULER_INTERVAL_MS: "999" }),
    ).toThrow(/REMINDER_SCHEDULER_INTERVAL_MS/);
    expect(() =>
      parseEnv({ ...validEnv, REMINDER_SCHEDULER_ENABLED: "yes" }),
    ).toThrow(/REMINDER_SCHEDULER_ENABLED/);
  });

  it("does not echo the reminder email API key in validation errors", () => {
    const secret = "re_super_secret_key";

    try {
      parseEnv({ ...validEnv, REMINDER_EMAIL_API_KEY: secret });
      expect.unreachable("parseEnv should have thrown");
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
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
