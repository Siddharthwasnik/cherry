import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";

export interface VerifiedToken {
  userId: string;
  emailVerified: boolean;
  isAnonymous: boolean;
  isAdmin?: boolean;
}

export interface TokenVerifier {
  verify(token: string): Promise<VerifiedToken>;
}

export interface SupabaseTokenVerifierConfig {
  jwksUrl: string;
  issuer: string;
  audience: string;
}

const userIdSchema = z.uuid();

export function createSupabaseTokenVerifier(
  config: SupabaseTokenVerifierConfig,
  keyResolver?: JWTVerifyGetKey,
): TokenVerifier {
  const jwks =
    keyResolver ??
    createRemoteJWKSet(new URL(config.jwksUrl), {
      timeoutDuration: 5_000,
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60 * 1_000,
    });

  return {
    async verify(token) {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: config.issuer,
        audience: config.audience,
        algorithms: ["ES256", "RS256"],
        clockTolerance: 5,
      });

      const subject = userIdSchema.safeParse(payload.sub);
      if (!subject.success) {
        throw new Error("Invalid token subject");
      }

      const appMetadata =
        typeof payload.app_metadata === "object" &&
        payload.app_metadata !== null
          ? (payload.app_metadata as Record<string, unknown>)
          : undefined;

      return {
        userId: subject.data,
        emailVerified: payload.email_verified === true,
        isAnonymous: payload.is_anonymous === true,
        ...(appMetadata?.role === "admin" ? { isAdmin: true } : {}),
      };
    },
  };
}
