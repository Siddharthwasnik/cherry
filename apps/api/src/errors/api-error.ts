import { ApiErrorSchema, type ApiErrorCode } from "@cherry/shared";

export type ApiErrorDetails = Record<string, string[]>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: ApiErrorDetails | undefined;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: ApiErrorDetails,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  toEnvelope() {
    return ApiErrorSchema.parse({
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    });
  }
}

export function unauthorizedError(): ApiError {
  return new ApiError(401, "UNAUTHORIZED", "Authentication required");
}

export function forbiddenError(message: string): ApiError {
  return new ApiError(403, "FORBIDDEN", message);
}
