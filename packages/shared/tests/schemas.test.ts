import { describe, expect, it } from "vitest";
import { ApiErrorSchema, HealthResponseSchema } from "../src/index.js";

describe("HealthResponseSchema", () => {
  it("accepts a connected health response", () => {
    const result = HealthResponseSchema.safeParse({
      status: "ok",
      database: "connected",
      checkedAt: "2026-12-19T10:00:00.000Z",
    });

    expect(result.success).toBe(true);
  });

  it("accepts a degraded health response", () => {
    const result = HealthResponseSchema.safeParse({
      status: "degraded",
      database: "disconnected",
      checkedAt: "2026-12-19T10:00:00.000Z",
    });

    expect(result.success).toBe(true);
  });

  it("rejects an unknown status", () => {
    const result = HealthResponseSchema.safeParse({
      status: "healthy",
      database: "connected",
      checkedAt: "2026-12-19T10:00:00.000Z",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a non-ISO checkedAt value", () => {
    const result = HealthResponseSchema.safeParse({
      status: "ok",
      database: "connected",
      checkedAt: "19 December 2026",
    });

    expect(result.success).toBe(false);
  });
});

describe("ApiErrorSchema", () => {
  it("accepts a basic error envelope", () => {
    const result = ApiErrorSchema.safeParse({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });

    expect(result.success).toBe(true);
  });

  it("accepts field-level details", () => {
    const result = ApiErrorSchema.safeParse({
      error: {
        code: "BAD_REQUEST",
        message: "Invalid request",
        details: { email: ["Enter a valid email address"] },
      },
    });

    expect(result.success).toBe(true);
  });

  it("rejects an unknown error code", () => {
    const result = ApiErrorSchema.safeParse({
      error: { code: "SOMETHING_ELSE", message: "Nope" },
    });

    expect(result.success).toBe(false);
  });
});
