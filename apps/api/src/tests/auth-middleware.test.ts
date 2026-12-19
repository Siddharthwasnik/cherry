import { ApiErrorSchema } from "@cherry/shared";
import express from "express";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  createAuthMiddleware,
  extractBearerToken,
  requireAuthenticatedToken,
  requireConfirmedEmail,
} from "../auth/middleware.js";
import type { TokenVerifier, VerifiedToken } from "../auth/token-verifier.js";
import { ApiError } from "../errors/api-error.js";
import { errorHandler } from "../middleware/error-handler.js";

const userId = randomUUID();

function verifierFor(
  tokens: Record<string, VerifiedToken>,
): TokenVerifier {
  return {
    verify: (token) => {
      const claims = tokens[token];
      if (!claims) {
        return Promise.reject(new Error(`unknown token ${token}`));
      }
      return Promise.resolve(claims);
    },
  };
}

function createProtectedApp(verifier: TokenVerifier) {
  const app = express();
  app.use(createAuthMiddleware(verifier));
  app.get("/whoami", (_req, res) => {
    res.json(requireAuthenticatedToken(res));
  });
  app.get("/profile", requireConfirmedEmail, (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

describe("extractBearerToken", () => {
  it.each([
    ["Bearer abc", "abc"],
    ["bearer abc", "abc"],
    ["  Bearer abc  ", "abc"],
  ])("parses %s", (header, expected) => {
    expect(extractBearerToken(header)).toBe(expected);
  });

  it.each([
    undefined,
    "",
    "Bearer",
    "Bearer ",
    "Basic abc",
    "Bearer a b",
  ])("rejects a malformed header: %s", (header) => {
    expect(() => extractBearerToken(header)).toThrow(ApiError);
  });
});

describe("createAuthMiddleware", () => {
  it("returns a 401 envelope when the header is missing", async () => {
    const app = createProtectedApp(
      verifierFor({ valid: { userId, emailVerified: true, isAnonymous: false } }),
    );

    const response = await request(app).get("/whoami");
    const body: unknown = response.body;

    expect(response.status).toBe(401);
    expect(response.headers["www-authenticate"]).toBe("Bearer");
    expect(ApiErrorSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  });

  it.each(["Bearer", "Basic abc", "Bearer a b", "Token abc"])(
    "returns a 401 envelope for the malformed header %s",
    async (header) => {
      const app = createProtectedApp(
        verifierFor({
          valid: { userId, emailVerified: true, isAnonymous: false },
        }),
      );

      const response = await request(app)
        .get("/whoami")
        .set("Authorization", header);
      const body: unknown = response.body;

      expect(response.status).toBe(401);
      expect(response.headers["www-authenticate"]).toBe("Bearer");
      expect(errorCode(body)).toBe("UNAUTHORIZED");
    },
  );

  it("returns a generic 401 without echoing an invalid token", async () => {
    const app = createProtectedApp(verifierFor({}));
    const token = "invalid-secret-token-value";

    const response = await request(app)
      .get("/whoami")
      .set("Authorization", `Bearer ${token}`);
    const body: unknown = response.body;

    expect(response.status).toBe(401);
    expect(errorCode(body)).toBe("UNAUTHORIZED");
    expect(JSON.stringify(body)).not.toContain(token);
    expect(JSON.stringify(body)).not.toContain("unknown token");
  });

  it("exposes verified claims on res.locals", async () => {
    const app = createProtectedApp(
      verifierFor({
        valid: { userId, emailVerified: false, isAnonymous: false },
      }),
    );

    const response = await request(app)
      .get("/whoami")
      .set("Authorization", "Bearer valid");
    const body: unknown = response.body;

    expect(response.status).toBe(200);
    expect(body).toEqual({
      userId,
      emailVerified: false,
      isAnonymous: false,
    });
  });
});

describe("requireConfirmedEmail", () => {
  it("returns 200 for a confirmed permanent user", async () => {
    const app = createProtectedApp(
      verifierFor({
        confirmed: { userId, emailVerified: true, isAnonymous: false },
      }),
    );

    const response = await request(app)
      .get("/profile")
      .set("Authorization", "Bearer confirmed");
    const body: unknown = response.body;

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true });
  });

  it("returns 403 for an unconfirmed user without leaking user data", async () => {
    const app = createProtectedApp(
      verifierFor({
        unconfirmed: { userId, emailVerified: false, isAnonymous: false },
      }),
    );

    const response = await request(app)
      .get("/profile")
      .set("Authorization", "Bearer unconfirmed");
    const body: unknown = response.body;

    expect(response.status).toBe(403);
    expect(ApiErrorSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      error: { code: "FORBIDDEN", message: "Email confirmation required" },
    });
    expect(JSON.stringify(body)).not.toContain(userId);
  });

  it("returns 403 for an anonymous session even with a verified flag", async () => {
    const app = createProtectedApp(
      verifierFor({
        anonymous: { userId, emailVerified: true, isAnonymous: true },
      }),
    );

    const response = await request(app)
      .get("/profile")
      .set("Authorization", "Bearer anonymous");
    const body: unknown = response.body;

    expect(response.status).toBe(403);
    expect(errorCode(body)).toBe("FORBIDDEN");
    expect(body).toMatchObject({
      error: { message: "A permanent account is required" },
    });
  });

  it("returns 401 when no auth context was attached", async () => {
    const app = express();
    app.get("/profile", requireConfirmedEmail, (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);

    const response = await request(app).get("/profile");
    const body: unknown = response.body;

    expect(response.status).toBe(401);
    expect(errorCode(body)).toBe("UNAUTHORIZED");
  });
});

function errorCode(body: unknown): string | undefined {
  const parsed = ApiErrorSchema.safeParse(body);
  return parsed.success ? parsed.data.error.code : undefined;
}
