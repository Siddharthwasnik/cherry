import type { ErrorRequestHandler, RequestHandler } from "express";
import { ApiError } from "../errors/api-error.js";

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(
    new ApiError(404, "NOT_FOUND", "Route not found").toEnvelope(),
  );
};

function isJsonSyntaxError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    "status" in error &&
    (error as { status?: unknown }).status === 400 &&
    "body" in error
  );
}

function isPayloadTooLargeError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const type = (error as { type?: unknown }).type;
  return type === "entity.too.large";
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    res.status(error.status).json(error.toEnvelope());
    return;
  }

  if (isJsonSyntaxError(error)) {
    res
      .status(400)
      .json(new ApiError(400, "BAD_REQUEST", "Invalid JSON body").toEnvelope());
    return;
  }

  if (isPayloadTooLargeError(error)) {
    res
      .status(413)
      .json(
        new ApiError(413, "BAD_REQUEST", "Request body is too large").toEnvelope(),
      );
    return;
  }

  const name = error instanceof Error ? error.name : "UnknownError";
  process.stderr.write(`Unhandled error: ${name}\n`);

  res.status(500).json(
    new ApiError(500, "INTERNAL_ERROR", "Internal server error").toEnvelope(),
  );
};
