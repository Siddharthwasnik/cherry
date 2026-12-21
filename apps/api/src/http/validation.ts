import { UuidSchema } from "@cherry/shared";
import type { ZodType } from "zod";
import { ApiError, type ApiErrorDetails } from "../errors/api-error.js";

function toDetails(
  issues: ReadonlyArray<{ path: readonly PropertyKey[]; code: string; message: string }>,
  fallbackKey: string,
): ApiErrorDetails {
  const details: ApiErrorDetails = {};
  for (const issue of issues) {
    const key =
      issue.path.length > 0
        ? issue.path.map((part) => String(part)).join(".")
        : fallbackKey;
    const messages = details[key] ?? [];
    messages.push(
      issue.code === "unrecognized_keys"
        ? "Unrecognized field"
        : issue.message,
    );
    details[key] = messages;
  }
  return details;
}

export function parseRequestBody<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  throw new ApiError(
    400,
    "BAD_REQUEST",
    "Invalid request",
    toDetails(result.error.issues, "body"),
  );
}

export function parseRequestQuery<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  throw new ApiError(
    400,
    "BAD_REQUEST",
    "Invalid query parameters",
    toDetails(result.error.issues, "query"),
  );
}

export function parseUuidParam(value: unknown, paramName: string): string {
  const result = UuidSchema.safeParse(value);
  if (result.success) {
    return result.data;
  }

  throw new ApiError(400, "BAD_REQUEST", "Invalid route parameter", {
    [paramName]: ["Must be a valid UUID"],
  });
}
