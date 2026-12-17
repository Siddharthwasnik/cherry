import type { Request } from "express";
import { ApiErrors } from "./errors";

/**
 * Narrows a route parameter to a non-empty string. The installed
 * `@types/express` models params as `string | string[]`, so every handler
 * reads them through this helper.
 */
export function routeParam(req: Request, name: string): string {
  const value = req.params[name];

  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].length > 0) {
    return value[0];
  }

  throw ApiErrors.badRequest(`Missing route parameter: ${name}`);
}
