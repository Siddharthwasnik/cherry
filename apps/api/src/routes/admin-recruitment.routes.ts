import {
  CreateEligibilityRuleVersionSchema,
  CreateExamSchema,
  CreateNotificationSchema,
  CreateOrganisationSchema,
  CreateRecruitmentDateSchema,
  CreateSourceDocumentSchema,
  PaginationQuerySchema,
  ReviseNotificationSchema,
} from "@cherry/shared";
import { Router } from "express";
import {
  createAuthMiddleware,
  requireAdmin,
  requireAuthenticatedToken,
  requireConfirmedEmail,
  requirePermanentAccount,
} from "../auth/middleware.js";
import type { TokenVerifier } from "../auth/token-verifier.js";
import {
  parseRequestBody,
  parseRequestQuery,
  parseUuidParam,
} from "../http/validation.js";
import type { EligibilityRepository } from "../repositories/eligibility.repository.js";
import type { RecruitmentRepository } from "../repositories/recruitment.repository.js";
import type { ReminderRepository } from "../repositories/reminder.repository.js";
import { createRuleVersion } from "../services/eligibility.service.js";
import { reconcileNotificationReminders } from "../services/reminder.service.js";
import {
  addRecruitmentDate,
  addSourceDocument,
  createExam,
  createNotification,
  createOrganisation,
  listAuditLogs,
  reviseNotification,
  verifyNotification,
  verifyRecruitmentDate,
} from "../services/recruitment.service.js";

export function adminRecruitmentRouter(
  auth: TokenVerifier,
  repo: RecruitmentRepository,
  eligibility?: EligibilityRepository,
  reminders?: ReminderRepository,
): Router {
  const router = Router();

  router.use(createAuthMiddleware(auth));
  router.use(requirePermanentAccount);
  router.use(requireConfirmedEmail);
  router.use(requireAdmin);

  router.post("/organisations", async (req, res) => {
    const body = parseRequestBody(
      CreateOrganisationSchema,
      req.body as unknown,
    );
    const token = requireAuthenticatedToken(res);
    const result = await createOrganisation(repo, token.userId, body);
    res.status(201).json(result);
  });

  router.post("/exams", async (req, res) => {
    const body = parseRequestBody(CreateExamSchema, req.body as unknown);
    const token = requireAuthenticatedToken(res);
    const result = await createExam(repo, token.userId, body);
    res.status(201).json(result);
  });

  router.post("/notifications", async (req, res) => {
    const body = parseRequestBody(
      CreateNotificationSchema,
      req.body as unknown,
    );
    const token = requireAuthenticatedToken(res);
    const result = await createNotification(repo, token.userId, body);
    res.status(201).json(result);
  });

  router.post("/notifications/:notificationId/revisions", async (req, res) => {
    const notificationId = parseUuidParam(
      req.params.notificationId,
      "notificationId",
    );
    const body = parseRequestBody(
      ReviseNotificationSchema,
      req.body as unknown,
    );
    const token = requireAuthenticatedToken(res);
    const result = await reviseNotification(
      repo,
      token.userId,
      notificationId,
      body,
    );
    if (reminders) {
      await reconcileNotificationReminders(reminders, notificationId);
    }
    res.status(201).json(result);
  });

  router.post("/notifications/:notificationId/verify", async (req, res) => {
    const notificationId = parseUuidParam(
      req.params.notificationId,
      "notificationId",
    );
    const token = requireAuthenticatedToken(res);
    const result = await verifyNotification(repo, token.userId, notificationId);
    res.status(200).json(result);
  });

  router.post("/notifications/:notificationId/documents", async (req, res) => {
    const notificationId = parseUuidParam(
      req.params.notificationId,
      "notificationId",
    );
    const body = parseRequestBody(
      CreateSourceDocumentSchema,
      req.body as unknown,
    );
    const token = requireAuthenticatedToken(res);
    const result = await addSourceDocument(
      repo,
      token.userId,
      notificationId,
      body,
    );
    res.status(201).json(result);
  });

  router.post("/notifications/:notificationId/dates", async (req, res) => {
    const notificationId = parseUuidParam(
      req.params.notificationId,
      "notificationId",
    );
    const body = parseRequestBody(
      CreateRecruitmentDateSchema,
      req.body as unknown,
    );
    const token = requireAuthenticatedToken(res);
    const result = await addRecruitmentDate(
      repo,
      token.userId,
      notificationId,
      body,
    );
    if (reminders) {
      await reconcileNotificationReminders(reminders, notificationId);
    }
    res.status(201).json(result);
  });

  router.post(
    "/notifications/:notificationId/dates/:dateId/verify",
    async (req, res) => {
      const notificationId = parseUuidParam(
        req.params.notificationId,
        "notificationId",
      );
      const dateId = parseUuidParam(req.params.dateId, "dateId");
      const token = requireAuthenticatedToken(res);
      const result = await verifyRecruitmentDate(
        repo,
        token.userId,
        notificationId,
        dateId,
      );
      if (reminders) {
        await reconcileNotificationReminders(reminders, notificationId);
      }
      res.status(200).json(result);
    },
  );

  if (eligibility) {
    router.post(
      "/notifications/:notificationId/eligibility-rules",
      async (req, res) => {
        const notificationId = parseUuidParam(
          req.params.notificationId,
          "notificationId",
        );
        const body = parseRequestBody(
          CreateEligibilityRuleVersionSchema,
          req.body as unknown,
        );
        const token = requireAuthenticatedToken(res);
        const result = await createRuleVersion(
          eligibility,
          token.userId,
          notificationId,
          body,
        );
        res.status(201).json(result);
      },
    );
  }

  router.get("/audit-logs", async (req, res) => {
    const query = parseRequestQuery(PaginationQuerySchema, req.query);
    const result = await listAuditLogs(repo, query);
    res.status(200).json(result);
  });

  return router;
}
