import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { ApiError } from "../errors/api-error.js";

export interface RateLimitRule {
  windowMs: number;
  limit: number;
}

export type RateLimitName = "global" | "consent" | "export" | "delete";

/**
 * Approved Slice 1 defaults. Limits are per client IP and fixed-window.
 */
export const RATE_LIMIT_RULES: Readonly<Record<RateLimitName, RateLimitRule>> =
  {
    global: { windowMs: 15 * 60 * 1_000, limit: 120 },
    consent: { windowMs: 15 * 60 * 1_000, limit: 10 },
    export: { windowMs: 60 * 60 * 1_000, limit: 5 },
    delete: { windowMs: 60 * 60 * 1_000, limit: 3 },
  };

export type RateLimitOverrides = Partial<
  Record<RateLimitName, Partial<RateLimitRule>>
>;

export function createRateLimiter(
  name: RateLimitName,
  overrides: Partial<RateLimitRule> = {},
): RequestHandler {
  const rule = { ...RATE_LIMIT_RULES[name], ...overrides };

  return rateLimit({
    windowMs: rule.windowMs,
    limit: rule.limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res
        .status(429)
        .json(
          new ApiError(429, "RATE_LIMITED", "Too many requests").toEnvelope(),
        );
    },
  });
}

export function createRateLimiters(
  overrides: RateLimitOverrides = {},
): Record<RateLimitName, RequestHandler> {
  return {
    global: createRateLimiter("global", overrides.global),
    consent: createRateLimiter("consent", overrides.consent),
    export: createRateLimiter("export", overrides.export),
    delete: createRateLimiter("delete", overrides.delete),
  };
}
