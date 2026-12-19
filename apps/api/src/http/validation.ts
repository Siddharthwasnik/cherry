import type { ZodType } from "zod";
import { ApiError, type ApiErrorDetails } from "../errors/api-error.js";

export function parseRequestBody<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  const details: ApiErrorDetails = {};
  for (const issue of result.error.issues) {
    const key =
      issue.path.length > 0
        ? issue.path.map((part) => String(part)).join(".")
        : "body";
    const messages = details[key] ?? [];
    messages.push(
      issue.code === "unrecognized_keys"
        ? "Unrecognized field"
        : issue.message,
    );
    details[key] = messages;
  }

  throw new ApiError(400, "BAD_REQUEST", "Invalid request", details);
}
