import { describe, expect, it } from "vitest";
import { parseEnv } from "../config/env.js";

const databaseUrl =
  "postgresql://user:password@localhost:5432/cherry_test";

const validEnv = {
  NODE_ENV: "test",
  PORT: "5001",
  DATABASE_URL: databaseUrl,
  CLIENT_URL: "http://localhost:3000",
  TRUST_PROXY: "false",
};

describe("parseEnv", () => {
  it("applies defaults when optional values are missing", () => {
    const env = parseEnv({ DATABASE_URL: databaseUrl });

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(5000);
    expect(env.CLIENT_URL).toBe("http://localhost:3000");
    expect(env.TRUST_PROXY).toBe("false");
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
});
