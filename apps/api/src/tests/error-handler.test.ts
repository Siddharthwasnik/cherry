import { ApiErrorSchema } from "@cherry/shared";
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../errors/api-error.js";
import { errorHandler, notFoundHandler } from "../middleware/error-handler.js";

function captureStderr() {
  const chunks: string[] = [];
  const spy = vi
    .spyOn(process.stderr, "write")
    .mockImplementation((chunk: string | Uint8Array) => {
      chunks.push(
        typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"),
      );
      return true;
    });
  return { chunks, spy };
}

function createErrorApp() {
  const app = express();
  app.use(express.json({ limit: "100b" }));
  app.get("/expected", () => {
    throw new ApiError(403, "FORBIDDEN", "Nope", { field: ["bad"] });
  });
  app.get("/unexpected", () => {
    throw new Error("secret@example.com");
  });
  app.post("/echo", (_req, res) => {
    res.json({ ok: true });
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe("errorHandler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the standard envelope for an ApiError", async () => {
    const response = await request(createErrorApp()).get("/expected");
    const body: unknown = response.body;

    expect(response.status).toBe(403);
    expect(ApiErrorSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({
      error: {
        code: "FORBIDDEN",
        message: "Nope",
        details: { field: ["bad"] },
      },
    });
  });

  it("returns a generic 500 and logs only the error name for an unexpected error", async () => {
    const { chunks, spy } = captureStderr();

    const response = await request(createErrorApp()).get("/unexpected");
    const body: unknown = response.body;
    spy.mockRestore();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
    expect(chunks.join("")).toContain("Unhandled error: Error");
    expect(chunks.join("")).not.toContain("secret@example.com");
  });

  it("returns a generic 400 for malformed JSON without echoing the body", async () => {
    const response = await request(createErrorApp())
      .post("/echo")
      .set("Content-Type", "application/json")
      .send('{"email":"secret@example.com"');
    const body: unknown = response.body;

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: { code: "BAD_REQUEST", message: "Invalid JSON body" },
    });
    expect(JSON.stringify(body)).not.toContain("secret@example.com");
  });

  it("returns a generic 413 for an oversized body", async () => {
    const response = await request(createErrorApp())
      .post("/echo")
      .send({ value: "x".repeat(200) });
    const body: unknown = response.body;

    expect(response.status).toBe(413);
    expect(body).toEqual({
      error: { code: "BAD_REQUEST", message: "Request body is too large" },
    });
  });

  it("returns the standard envelope for unknown routes", async () => {
    const response = await request(createErrorApp()).get("/missing");
    const body: unknown = response.body;

    expect(response.status).toBe(404);
    expect(body).toEqual({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  });
});
