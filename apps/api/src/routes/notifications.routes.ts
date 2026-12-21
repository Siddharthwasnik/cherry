import {
  BatchEligibilityCheckRequestSchema,
} from "@cherry/shared";
import { Router } from "express";
import {
  createAuthMiddleware,
  requireAuthenticatedToken,
  requireConfirmedEmail,
  requirePermanentAccount,
} from "../auth/middleware.js";
import type { TokenVerifier } from "../auth/token-verifier.js";
import {
  parseRequestBody,
  parseUuidParam,
} from "../http/validation.js";
import type { AccountRepository } from "../repositories/account.repository.js";
import type { EligibilityRepository } from "../repositories/eligibility.repository.js";
import type { ProfileRepository } from "../repositories/profile.repository.js";
import {
  checkEligibility,
  checkEligibilityBatch,
  listRuleVersions,
} from "../services/eligibility.service.js";

export interface NotificationsRouterDependencies {
  auth: TokenVerifier;
  eligibility: EligibilityRepository;
  profiles: ProfileRepository;
  accounts: AccountRepository;
}

export function notificationsRouter({
  auth,
  eligibility,
  profiles,
  accounts,
}: NotificationsRouterDependencies): Router {
  const router = Router();
  const authMiddleware = createAuthMiddleware(auth);

  router.get("/:notificationId/eligibility-rules", async (req, res) => {
    const notificationId = parseUuidParam(
      req.params.notificationId,
      "notificationId",
    );
    const result = await listRuleVersions(eligibility, notificationId);
    res.status(200).json(result);
  });

  router.post(
    "/check-eligibility",
    authMiddleware,
    requirePermanentAccount,
    requireConfirmedEmail,
    async (req, res) => {
      const body = parseRequestBody(
        BatchEligibilityCheckRequestSchema,
        req.body as unknown,
      );
      const token = requireAuthenticatedToken(res);
      const result = await checkEligibilityBatch(
        eligibility,
        profiles,
        accounts,
        token.userId,
        body,
      );
      res.status(200).json(result);
    },
  );

  router.post(
    "/:notificationId/check-eligibility",
    authMiddleware,
    requirePermanentAccount,
    requireConfirmedEmail,
    async (req, res) => {
      const notificationId = parseUuidParam(
        req.params.notificationId,
        "notificationId",
      );
      const token = requireAuthenticatedToken(res);
      const result = await checkEligibility(
        eligibility,
        profiles,
        accounts,
        token.userId,
        notificationId,
      );
      res.status(200).json(result);
    },
  );

  return router;
}
