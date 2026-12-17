import type { ZodError, ZodTypeAny } from "zod";
import { ApiClientError } from "@/lib/api";

export type FieldErrorMap = Record<string, string>;

/** First error message per field path (`relaxations.age.0`, `email`, …). */
export function zodFieldErrors(error: ZodError): FieldErrorMap {
  const errors: FieldErrorMap = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/** Maps server-side Zod issues (400 VALIDATION_ERROR) back onto form fields. */
export function apiFieldErrors(error: unknown): FieldErrorMap {
  if (!(error instanceof ApiClientError) || !error.issues) return {};

  const errors: FieldErrorMap = {};
  for (const issue of error.issues) {
    const key = issue.path || "_form";
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.status === 429) {
      return "Too many attempts. Please wait a few minutes and try again.";
    }
    if (error.status === 401) {
      return error.message || "Invalid email or password.";
    }
    return error.message || "Request failed. Please try again.";
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

export function parseWithSchema<Schema extends ZodTypeAny>(
  schema: Schema,
  input: unknown
): { ok: true; data: Schema["_output"] } | { ok: false; errors: FieldErrorMap } {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, errors: zodFieldErrors(result.error) };
}

/**
 * Drops field errors for `key` (and nested keys like `key.0`) when the user
 * edits that field, returning the same object when nothing changed.
 */
export function clearFieldErrorsFor(errors: FieldErrorMap, key: string): FieldErrorMap {
  let changed = false;
  const next: FieldErrorMap = {};
  for (const [path, message] of Object.entries(errors)) {
    if (path === key || path.startsWith(`${key}.`)) {
      changed = true;
      continue;
    }
    next[path] = message;
  }
  return changed ? next : errors;
}

/** True when a field error map has an entry whose key starts with `prefix`. */
export function hasErrorsUnder(errors: FieldErrorMap, prefix: string): boolean {
  return Object.keys(errors).some((key) => key === prefix || key.startsWith(`${prefix}.`));
}

export function firstErrorUnder(errors: FieldErrorMap, prefix: string): string | null {
  const key = Object.keys(errors).find(
    (candidate) => candidate === prefix || candidate.startsWith(`${prefix}.`)
  );
  return key ? errors[key] : null;
}

/** Converts an empty string to `null`, otherwise trims it. */
export function nullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Converts an empty string to `null`, otherwise parses a number. */
export function nullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  return Number(trimmed);
}

/** Splits a comma-separated list into trimmed, non-empty, de-duplicated entries. */
export function parseListInput(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of value.split(",")) {
    const item = part.trim();
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}
