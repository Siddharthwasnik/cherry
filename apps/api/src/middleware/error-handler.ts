import { ApiErrorSchema } from "@cherry/shared";
import type { ErrorRequestHandler, RequestHandler } from "express";

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(
    ApiErrorSchema.parse({
      error: { code: "NOT_FOUND", message: "Route not found" },
    }),
  );
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) {
    return;
  }

  const name = error instanceof Error ? error.name : "UnknownError";
  process.stderr.write(`Unhandled error: ${name}\n`);

  res.status(500).json(
    ApiErrorSchema.parse({
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    }),
  );
};
