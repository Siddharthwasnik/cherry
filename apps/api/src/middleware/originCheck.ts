import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { ApiErrors } from "../utils/errors";
import { isAllowedOrigin } from "../utils/origin";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Rejects state-changing requests whose `Origin`/`Referer` does not match the
 * configured web app. Requests without either header (curl, server-to-server)
 * are left to the auth cookie and CORS layers.
 */
export function originCheck(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method)) {
    next();
    return;
  }

  const source = req.get("origin") ?? req.get("referer");
  if (!isAllowedOrigin(source, env.CLIENT_URL)) {
    next(ApiErrors.forbidden("Request origin is not allowed", "ORIGIN_NOT_ALLOWED"));
    return;
  }

  next();
}
