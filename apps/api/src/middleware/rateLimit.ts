import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/errors";
import { SlidingWindowRateLimiter } from "../utils/rateLimiter";

export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const AUTH_RATE_LIMIT_MAX_REQUESTS = 10;

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
  keyPrefix?: string;
}

/**
 * Per-IP sliding-window limiter. State is in-process, so it assumes a single
 * API instance; a shared store (e.g. Redis) would be needed to enforce limits
 * across multiple instances.
 */
export function createRateLimitMiddleware(options: RateLimitOptions) {
  const limiter = new SlidingWindowRateLimiter({
    windowMs: options.windowMs,
    maxRequests: options.maxRequests,
  });
  const message = options.message ?? "Too many requests. Please try again later.";

  return function rateLimit(req: Request, res: Response, next: NextFunction): void {
    const key = `${options.keyPrefix ? `${options.keyPrefix}:` : ""}${req.ip ?? "unknown"}`;
    const result = limiter.consume(key);

    if (!result.allowed) {
      res.setHeader(
        "Retry-After",
        String(Math.max(1, Math.ceil(result.retryAfterMs / 1000)))
      );
      next(new ApiError(429, "RATE_LIMITED", message));
      return;
    }

    next();
  };
}

/** One limiter per auth endpoint: 10 requests / 15 minutes / IP. */
export function createAuthRateLimit(keyPrefix: string) {
  return createRateLimitMiddleware({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    maxRequests: AUTH_RATE_LIMIT_MAX_REQUESTS,
    keyPrefix,
  });
}
