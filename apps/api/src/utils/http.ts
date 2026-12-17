import type { Request } from "express";
import { ApiErrors } from "./errors";

/** Narrows a route parameter to a non-empty string. */
export function routeParam(req: Request, name: string): string {
  const value = req.params[name];

  if (typeof value === "string" && value.length > 0) {
    return value;
  }

  throw ApiErrors.badRequest(`Missing route parameter: ${name}`);
}

/** Origin + host for the current request (honors `trust proxy`). */
export function requestBaseUrl(req: Request): string {
  return `${req.protocol}://${req.get("host")}`;
}
