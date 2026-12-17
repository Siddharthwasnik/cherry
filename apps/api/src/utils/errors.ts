import type { NextFunction, Request, RequestHandler, Response } from "express";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const ApiErrors = {
  badRequest: (message = "Invalid request", details?: unknown) =>
    new ApiError(400, "BAD_REQUEST", message, details),
  validation: (details?: unknown) =>
    new ApiError(400, "VALIDATION_ERROR", "Invalid request payload", details),
  unauthorized: (message = "Authentication required") =>
    new ApiError(401, "UNAUTHORIZED", message),
  forbidden: (message = "Not allowed", code = "FORBIDDEN") => new ApiError(403, code, message),
  consentRequired: () =>
    new ApiError(
      403,
      "CONSENT_REQUIRED",
      "DPDP consent is required before sensitive profile data can be stored"
    ),
  notFound: (message = "Resource not found") => new ApiError(404, "NOT_FOUND", message),
  conflict: (message = "Resource already exists", code = "CONFLICT") =>
    new ApiError(409, code, message),
  internal: () => new ApiError(500, "INTERNAL_ERROR", "Something went wrong"),
};

type AsyncRequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<unknown> | unknown;

/**
 * Express 4 does not forward rejected promises to the error middleware, so
 * every async route handler must be wrapped.
 */
export function asyncHandler(handler: AsyncRequestHandler): RequestHandler {
  return (req, res, next) => {
    void Promise.resolve(handler(req, res, next)).catch(next);
  };
}
