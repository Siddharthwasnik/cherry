import {
  CandidateProfileCreateSchema,
  CandidateProfilePatchSchema,
  ConsentCreateSchema,
  CreateSyllabusItemSchema,
  CreateTrackedExamDateSchema,
  CreateTrackedExamSchema,
  DataExportSchema,
  DeleteAccountSchema,
  ListExamsQuerySchema,
  MeResponseSchema,
  ProfileResponseSchema,
  SyllabusMutationResponseSchema,
  TrackedExamDateResponseSchema,
  TrackedExamListResponseSchema,
  TrackedExamResponseSchema,
  UpdateSyllabusItemSchema,
  UpdateTrackedExamDateSchema,
  UpdateTrackedExamSchema,
  WithdrawConsentResponseSchema,
} from "@cherry/shared";
import { Router, type RequestHandler } from "express";
import {
  createAuthMiddleware,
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
import type { AccountRepository } from "../repositories/account.repository.js";
import type { ProfileRepository } from "../repositories/profile.repository.js";
import type { TrackerRepository } from "../repositories/tracker.repository.js";
import {
  deleteMyAccount,
  exportMyData,
  getMe,
  grantConsent,
  withdrawConsent,
} from "../services/account.service.js";
import { getProfile, upsertProfile } from "../services/profile.service.js";
import {
  addSyllabusItem,
  addTrackedExamDate,
  createTrackedExam,
  deleteSyllabusItem,
  deleteTrackedExam,
  deleteTrackedExamDate,
  getTrackedExam,
  listTrackedExams,
  updateSyllabusItem,
  updateTrackedExam,
  updateTrackedExamDate,
} from "../services/tracker.service.js";

export interface MeRouterDependencies {
  auth: TokenVerifier;
  accounts: AccountRepository;
  profiles?: ProfileRepository | undefined;
  tracker?: TrackerRepository | undefined;
  consentLimiter: RequestHandler;
  exportLimiter?: RequestHandler | undefined;
  deleteLimiter?: RequestHandler | undefined;
}

export function meRouter({
  auth,
  accounts,
  profiles,
  tracker,
  consentLimiter,
  exportLimiter,
  deleteLimiter,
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

  if (profiles) {
    router.get("/profile", requireConfirmedEmail, async (_req, res) => {
      const token = requireAuthenticatedToken(res);
      const result = await getProfile(profiles, accounts, token.userId);
      res.status(200).json(ProfileResponseSchema.parse(result));
    });

    router.put("/profile", requireConfirmedEmail, async (req, res) => {
      const body = parseRequestBody(
        CandidateProfileCreateSchema,
        req.body as unknown,
      );
      const token = requireAuthenticatedToken(res);
      const result = await upsertProfile(profiles, accounts, token.userId, body);
      res.status(200).json(ProfileResponseSchema.parse(result));
    });

    router.patch("/profile", requireConfirmedEmail, async (req, res) => {
      const body = parseRequestBody(
        CandidateProfilePatchSchema,
        req.body as unknown,
      );
      const token = requireAuthenticatedToken(res);
      const result = await upsertProfile(profiles, accounts, token.userId, body);
      res.status(200).json(ProfileResponseSchema.parse(result));
    });
  }

  if (tracker) {
    router.get("/exams", requireConfirmedEmail, async (req, res) => {
      const query = parseRequestQuery(ListExamsQuerySchema, req.query);
      const token = requireAuthenticatedToken(res);
      const result = await listTrackedExams(
        tracker,
        accounts,
        token.userId,
        query,
      );
      res.status(200).json(TrackedExamListResponseSchema.parse(result));
    });

    router.post("/exams", requireConfirmedEmail, async (req, res) => {
      const body = parseRequestBody(
        CreateTrackedExamSchema,
        req.body as unknown,
      );
      const token = requireAuthenticatedToken(res);
      const result = await createTrackedExam(
        tracker,
        accounts,
        token.userId,
        body,
      );
      res.status(201).json(TrackedExamResponseSchema.parse(result));
    });

    router.get("/exams/:examId", requireConfirmedEmail, async (req, res) => {
      const examId = parseUuidParam(req.params.examId, "examId");
      const token = requireAuthenticatedToken(res);
      const result = await getTrackedExam(tracker, token.userId, examId);
      res.status(200).json(TrackedExamResponseSchema.parse(result));
    });

    router.patch("/exams/:examId", requireConfirmedEmail, async (req, res) => {
      const examId = parseUuidParam(req.params.examId, "examId");
      const body = parseRequestBody(
        UpdateTrackedExamSchema,
        req.body as unknown,
      );
      const token = requireAuthenticatedToken(res);
      const result = await updateTrackedExam(
        tracker,
        token.userId,
        examId,
        body,
      );
      res.status(200).json(TrackedExamResponseSchema.parse(result));
    });

    router.delete("/exams/:examId", requireConfirmedEmail, async (req, res) => {
      const examId = parseUuidParam(req.params.examId, "examId");
      const token = requireAuthenticatedToken(res);
      await deleteTrackedExam(tracker, token.userId, examId);
      res.status(204).send();
    });

    router.post(
      "/exams/:examId/dates",
      requireConfirmedEmail,
      async (req, res) => {
        const examId = parseUuidParam(req.params.examId, "examId");
        const body = parseRequestBody(
          CreateTrackedExamDateSchema,
          req.body as unknown,
        );
        const token = requireAuthenticatedToken(res);
        const result = await addTrackedExamDate(
          tracker,
          token.userId,
          examId,
          body,
        );
        res.status(201).json(TrackedExamDateResponseSchema.parse(result));
      },
    );

    router.patch(
      "/exams/:examId/dates/:dateId",
      requireConfirmedEmail,
      async (req, res) => {
        const examId = parseUuidParam(req.params.examId, "examId");
        const dateId = parseUuidParam(req.params.dateId, "dateId");
        const body = parseRequestBody(
          UpdateTrackedExamDateSchema,
          req.body as unknown,
        );
        const token = requireAuthenticatedToken(res);
        const result = await updateTrackedExamDate(
          tracker,
          token.userId,
          examId,
          dateId,
          body,
        );
        res.status(200).json(TrackedExamDateResponseSchema.parse(result));
      },
    );

    router.delete(
      "/exams/:examId/dates/:dateId",
      requireConfirmedEmail,
      async (req, res) => {
        const examId = parseUuidParam(req.params.examId, "examId");
        const dateId = parseUuidParam(req.params.dateId, "dateId");
        const token = requireAuthenticatedToken(res);
        await deleteTrackedExamDate(tracker, token.userId, examId, dateId);
        res.status(204).send();
      },
    );

    router.post(
      "/exams/:examId/syllabus",
      requireConfirmedEmail,
      async (req, res) => {
        const examId = parseUuidParam(req.params.examId, "examId");
        const body = parseRequestBody(
          CreateSyllabusItemSchema,
          req.body as unknown,
        );
        const token = requireAuthenticatedToken(res);
        const result = await addSyllabusItem(
          tracker,
          token.userId,
          examId,
          body,
        );
        res.status(201).json(SyllabusMutationResponseSchema.parse(result));
      },
    );

    router.patch(
      "/exams/:examId/syllabus/:itemId",
      requireConfirmedEmail,
      async (req, res) => {
        const examId = parseUuidParam(req.params.examId, "examId");
        const itemId = parseUuidParam(req.params.itemId, "itemId");
        const body = parseRequestBody(
          UpdateSyllabusItemSchema,
          req.body as unknown,
        );
        const token = requireAuthenticatedToken(res);
        const result = await updateSyllabusItem(
          tracker,
          token.userId,
          examId,
          itemId,
          body,
        );
        res.status(200).json(SyllabusMutationResponseSchema.parse(result));
      },
    );

    router.delete(
      "/exams/:examId/syllabus/:itemId",
      requireConfirmedEmail,
      async (req, res) => {
        const examId = parseUuidParam(req.params.examId, "examId");
        const itemId = parseUuidParam(req.params.itemId, "itemId");
        const token = requireAuthenticatedToken(res);
        const result = await deleteSyllabusItem(
          tracker,
          token.userId,
          examId,
          itemId,
        );
        res.status(200).json(result);
      },
    );
  }

  if (profiles && tracker) {
    const exportMiddleware = exportLimiter ? [exportLimiter] : [];
    router.get(
      "/export",
      requireConfirmedEmail,
      ...exportMiddleware,
      async (_req, res) => {
        const token = requireAuthenticatedToken(res);
        const result = await exportMyData(
          accounts,
          profiles,
          tracker,
          token.userId,
        );
        res.status(200).json(DataExportSchema.parse(result));
      },
    );
  }

  const deleteMiddleware = deleteLimiter ? [deleteLimiter] : [];
  router.delete(
    "/",
    requireConfirmedEmail,
    ...deleteMiddleware,
    async (req, res) => {
      parseRequestBody(DeleteAccountSchema, req.body as unknown);
      const token = requireAuthenticatedToken(res);
      await deleteMyAccount(accounts, token.userId);
      res.status(204).send();
    },
  );

  return router;
}
