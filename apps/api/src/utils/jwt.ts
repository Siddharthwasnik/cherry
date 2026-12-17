import type { CookieOptions } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { ApiErrors } from "./errors";

export const AUTH_COOKIE = "cherry_token";
const TOKEN_TTL = "7d";
const TOKEN_ISSUER = "cherry-api";
const TOKEN_AUDIENCE = "cherry-web";
export const AUTH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function signAuthToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, {
    expiresIn: TOKEN_TTL,
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  });
}

export function verifyAuthToken(token: string): string {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });

    if (typeof payload === "string" || typeof payload.sub !== "string" || !payload.sub) {
      throw ApiErrors.unauthorized("Invalid session");
    }

    return payload.sub;
  } catch {
    // Collapse expiry/signature/format failures into one opaque error.
    throw ApiErrors.unauthorized("Invalid or expired session");
  }
}

export function authCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: "lax",
    path: "/",
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

export function clearedAuthCookieOptions(): CookieOptions {
  const { maxAge: _maxAge, ...options } = authCookieOptions();
  return options;
}
