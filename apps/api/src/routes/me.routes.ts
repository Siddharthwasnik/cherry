import {
  ConsentCreateSchema,
  MeResponseSchema,
  WithdrawConsentResponseSchema,
} from "@cherry/shared";
import { Router, type RequestHandler } from "express";
import {
  createAuthMiddleware,
  requireAuthenticatedToken,
  requirePermanentAccount,
} from "../auth/middleware.js";
import type { TokenVerifier } from "../auth/token-verifier.js";
import { parseRequestBody } from "../http/validation.js";
import type { AccountRepository } from "../repositories/account.repository.js";
import {
  getMe,
  grantConsent,
  withdrawConsent,
} from "../services/account.service.js";

export interface MeRouterDependencies {
  auth: TokenVerifier;
  accounts: AccountRepository;
  consentLimiter: RequestHandler;
}

export function meRouter({
  auth,
  accounts,
  consentLimiter,
}: MeRouterDependencies): Router {
  const router = Router();

  router.use(createAuthMiddleware(auth));
  router.use(requirePermanentAccount);

  router.get("/", async (_req, res) => {
    const token = requireAuthenticatedToken(res);
    const result = await getMe(accounts, token.userId);
    res.status(200).json(MeResponseSchema.parse(result));
  });

  router.post("/consents", consentLimiter, async (req, res) => {
    const body = parseRequestBody(ConsentCreateSchema, req.body as unknown);
    const token = requireAuthenticatedToken(res);
    const result = await grantConsent(accounts, token.userId, body);
    res.status(200).json(MeResponseSchema.parse(result));
  });

  router.post("/consents/withdraw", consentLimiter, async (_req, res) => {
    const token = requireAuthenticatedToken(res);
    const result = await withdrawConsent(accounts, token.userId);
    res.status(200).json(WithdrawConsentResponseSchema.parse(result));
  });

  return router;
}
