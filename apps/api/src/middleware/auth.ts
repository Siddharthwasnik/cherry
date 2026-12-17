import type { NextFunction, Request, Response } from "express";
import { ApiErrors } from "../utils/errors";
import { AUTH_COOKIE, verifyAuthToken } from "../utils/jwt";

/**
 * Reads the HTTP-only session cookie and attaches `req.userId`.
 * Rejects with 401 when the cookie is missing, malformed or expired.
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = req.cookies?.[AUTH_COOKIE];

  if (typeof token !== "string" || token.length === 0) {
    next(ApiErrors.unauthorized());
    return;
  }

  try {
    req.userId = verifyAuthToken(token);
    next();
  } catch (error) {
    next(error);
  }
}

/** Narrows `req.userId` for handlers mounted behind `requireAuth`. */
export function getUserId(req: Request): string {
  if (!req.userId) {
    throw ApiErrors.unauthorized();
  }
  return req.userId;
}
