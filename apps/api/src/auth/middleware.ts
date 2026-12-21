import type { RequestHandler, Response } from "express";
import {
  forbiddenError,
  unauthorizedError,
} from "../errors/api-error.js";
import type { TokenVerifier, VerifiedToken } from "./token-verifier.js";

interface AuthLocals {
  auth?: VerifiedToken;
}

export function extractBearerToken(header: string | undefined): string {
  if (!header) {
    throw unauthorizedError();
  }

  const match = /^Bearer ([^\s]+)$/i.exec(header.trim());
  const token = match?.[1];
  if (!token) {
    throw unauthorizedError();
  }

  return token;
}

export function createAuthMiddleware(verifier: TokenVerifier): RequestHandler {
  return (req, res, next) => {
    void (async () => {
      let token: string;
      try {
        token = extractBearerToken(req.headers.authorization);
      } catch (error) {
        res.setHeader("WWW-Authenticate", "Bearer");
        next(error);
        return;
      }

      let auth: VerifiedToken;
      try {
        auth = await verifier.verify(token);
      } catch {
        res.setHeader("WWW-Authenticate", "Bearer");
        next(unauthorizedError());
        return;
      }

      (res.locals as AuthLocals).auth = auth;
      next();
    })();
  };
}

export function getAuthenticatedToken(
  res: Response,
): VerifiedToken | undefined {
  return (res.locals as AuthLocals).auth;
}

export function requireAuthenticatedToken(res: Response): VerifiedToken {
  const auth = getAuthenticatedToken(res);
  if (!auth) {
    throw unauthorizedError();
  }
  return auth;
}

export const requirePermanentAccount: RequestHandler = (_req, res, next) => {
  const auth = getAuthenticatedToken(res);
  if (!auth) {
    next(unauthorizedError());
    return;
  }

  if (auth.isAnonymous) {
    next(forbiddenError("A permanent account is required"));
    return;
  }

  next();
};

export const requireConfirmedEmail: RequestHandler = (_req, res, next) => {
  const auth = getAuthenticatedToken(res);
  if (!auth) {
    next(unauthorizedError());
    return;
  }

  if (auth.isAnonymous) {
    next(forbiddenError("A permanent account is required"));
    return;
  }

  if (!auth.emailVerified) {
    next(forbiddenError("Email confirmation required"));
    return;
  }

  next();
};

export const requireAdmin: RequestHandler = (_req, res, next) => {
  const auth = getAuthenticatedToken(res);
  if (!auth) {
    next(unauthorizedError());
    return;
  }

  if (auth.isAnonymous || !auth.emailVerified || auth.isAdmin !== true) {
    next(forbiddenError("Admin access required"));
    return;
  }

  next();
};
