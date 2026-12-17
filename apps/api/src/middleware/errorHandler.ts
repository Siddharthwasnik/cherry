import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env";
import { ApiError } from "../utils/errors";

type ErrorBody = {
  error: {
    code: string;
    message: string;
    issues?: Array<{ path: string; message: string }>;
    details?: unknown;
  };
};

function send(res: Response, status: number, body: ErrorBody): void {
  res.status(status).json(body);
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ZodError) {
    send(res, 400, {
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request payload",
        // Zod issues contain paths and messages, never the submitted values.
        issues: error.issues.map((issue) => ({
          path: issue.path.join(".") || "(root)",
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof ApiError) {
    if (error.status >= 500) {
      console.error(`[api] ${req.method} ${req.path} -> ${error.status} ${error.code}`);
    }
    send(res, error.status, {
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
    return;
  }

  // body-parser rejections (oversized uploads, malformed JSON). Report only
  // the error type, never the payload.
  if (error !== null && typeof error === "object" && "type" in error) {
    const type = (error as { type?: unknown }).type;
    if (type === "entity.too.large") {
      send(res, 413, {
        error: { code: "PAYLOAD_TOO_LARGE", message: "Request payload is too large" },
      });
      return;
    }
    if (type === "entity.parse.failed") {
      send(res, 400, {
        error: { code: "BAD_REQUEST", message: "Malformed request body" },
      });
      return;
    }
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      send(res, 409, {
        error: { code: "CONFLICT", message: "A record with these values already exists" },
      });
      return;
    }
    if (error.code === "P2025") {
      send(res, 404, { error: { code: "NOT_FOUND", message: "Resource not found" } });
      return;
    }
    if (error.code === "P2003") {
      send(res, 400, {
        error: { code: "BAD_REQUEST", message: "Related record does not exist" },
      });
      return;
    }
  }

  // Unknown failure: log the class name only. Never log the message or stack,
  // which can embed query parameters containing sensitive profile fields.
  console.error(
    `[api] ${req.method} ${req.path} -> 500 (${error instanceof Error ? error.name : "UnknownError"})`
  );

  send(res, 500, {
    error: {
      code: "INTERNAL_ERROR",
      message: "Something went wrong",
      ...(env.isProd ? {} : { details: error instanceof Error ? error.message : undefined }),
    },
  });
}
