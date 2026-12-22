import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { z } from "zod";
import {
  createAuthMiddleware,
  requireAdmin,
  requireAuthenticatedToken,
} from "../auth/middleware.js";
import type { TokenVerifier } from "../auth/token-verifier.js";
import { ApiError, forbiddenError, notFoundError } from "../errors/api-error.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import {
  parseRequestBody,
  parseRequestQuery,
  parseUuidParam,
} from "../http/validation.js";
import {
  DEFAULT_EXTRACTION_MODEL,
  DEFAULT_PROMPT_VERSION,
  extractDocument,
  isSchedulerEnabled,
  processDueExtractions,
  readStoredExtractionDates,
} from "../lib/fetch-and-extract.js";
import { ExtractedDateSchema } from "../lib/gemini.js";

/**
 * Phase 6: AI-assisted Extraction API Routes
 *
 * Mounted at /api/v1:
 * - POST /admin/extractions/start - Manual trigger for a single document (flag-gated)
 * - POST /admin/extraction/scheduler - Manual scheduler run (flag-gated)
 * - GET /admin/extractions/:id - Status of extraction job (usable while flag is off)
 * - GET /admin/extractions - List all extractions with pagination (usable while flag is off)
 * - POST /admin/extractions/:id/approve - Human approval + promotion to official records
 * - POST /admin/extractions/:id/reject - Human rejection
 * - GET /notifications/:notificationId/sourceDocuments - Source documents with extraction status
 * - PATCH /sourceDocuments/:id - Update extraction metadata
 */

const extractionStatusSchema = z.enum([
  "pending",
  "extracted",
  "approved",
  "rejected",
]);

const startExtractionSchema = z
  .object({
    documentId: z.uuid("Invalid document ID"),
    model: z.string().min(1).max(100).optional(),
    promptVersion: z.string().min(1).max(20).optional(),
    maxRetries: z.number().int().min(0).max(3).optional(),
  })
  .strict();

const schedulerRunSchema = z
  .object({
    limit: z.number().int().min(1).max(100).optional(),
  })
  .strict();

const decisionSchema = z
  .object({
    comments: z.string().max(1000).optional(),
  })
  .strict();

const listExtractionsQuerySchema = z.object({
  status: extractionStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const patchSourceDocumentSchema = z
  .object({
    extractionStatus: extractionStatusSchema.optional(),
    extractionHash: z.string().max(64).nullable().optional(),
    extractionEtag: z.string().max(128).nullable().optional(),
    extractionCostCents: z.number().int().min(0).optional(),
  })
  .strict();

const extractionMetadataSelect = {
  id: true,
  title: true,
  notificationId: true,
  sourceUrl: true,
  documentType: true,
  extractionStatus: true,
  extractionHash: true,
  extractionEtag: true,
  extractionModel: true,
  extractionVersion: true,
  extractionCostCents: true,
  extractionRetries: true,
  extractionLastAttempt: true,
  extractionApprovedBy: true,
  extractionApprovedAt: true,
  extractionEvidenceSnippet: true,
  extractionEvidencePage: true,
  extractionResult: true,
} as const;

export interface ExtractionsRouterDependencies {
  auth: TokenVerifier;
  prisma: PrismaClient;
}

function logNote(value: string | undefined, fallback: string): string {
  const text = value?.trim() ? value.trim() : fallback;
  return text.length > 2000 ? `${text.slice(0, 2000)}...` : text;
}

export function createExtractionsRouter({
  auth,
  prisma,
}: ExtractionsRouterDependencies): Router {
  const router = Router();

  router.use(createAuthMiddleware(auth));

  /**
   * Feature flag gates only AI-spending actions (manual start + scheduler).
   * Read/review/approve/reject/PATCH endpoints stay usable while it is off.
   */
  const requireExtractionEnabled: RequestHandler = (_req, _res, next) => {
    if (!isSchedulerEnabled()) {
      next(
        forbiddenError(
          "Scheduler disabled. Set EXTRACTION_SCHEDULER_ENABLED=true to enable extraction.",
        ),
      );
      return;
    }
    next();
  };

  /**
   * POST /admin/extractions/start
   * Manual trigger for a single extraction job
   */
  router.post(
    "/admin/extractions/start",
    requireAdmin,
    requireExtractionEnabled,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = parseRequestBody(startExtractionSchema, req.body);
        const token = requireAuthenticatedToken(res);
        const model =
          parsed.model ??
          process.env.EXTRACTION_MODEL ??
          DEFAULT_EXTRACTION_MODEL;
        const promptVersion =
          parsed.promptVersion ??
          process.env.EXTRACTION_PROMPT_VERSION ??
          DEFAULT_PROMPT_VERSION;

        const document = await prisma.sourceDocument.findUnique({
          where: { id: parsed.documentId },
          select: { id: true },
        });
        if (!document) {
          throw notFoundError("Source document not found");
        }

        // Admin tokens may not have a public.users row yet; the approval and
        // audit FKs require one before writing extraction records.
        await prisma.user.upsert({
          where: { id: token.userId },
          create: { id: token.userId },
          update: {},
        });

        const result = await extractDocument(prisma, parsed.documentId, {
          model,
          promptVersion,
          ...(parsed.maxRetries !== undefined
            ? { maxRetries: parsed.maxRetries }
            : {}),
          force: true,
          actorId: token.userId,
          now: new Date(),
        });

        await prisma.auditLog.create({
          data: {
            actorId: token.userId,
            entityType: "source_document",
            entityId: parsed.documentId,
            action: "extract",
            beforeJson: Prisma.JsonNull,
            afterJson: {
              success: result.success,
              status: result.status,
              code: result.code ?? null,
              extractionHash: result.extractionHash ?? null,
              extractionModel: result.extractionModel ?? model,
              extractionVersion: result.extractionVersion ?? promptVersion,
              extractionCostCents: result.extractionCostCents ?? 0,
            },
          },
        });

        if (result.code === "MISSING_API_KEY") {
          throw new ApiError(
            503,
            "SERVICE_UNAVAILABLE",
            "GEMINI_API_KEY is not configured",
          );
        }
        if (result.code === "DAILY_CAP_EXCEEDED") {
          throw new ApiError(
            429,
            "RATE_LIMITED",
            `daily_cap_exceeded: ${result.error ?? "Daily extraction cost cap reached"}`,
          );
        }
        if (result.code === "SCHEDULER_DISABLED") {
          throw forbiddenError(
            "Scheduler disabled. Set EXTRACTION_SCHEDULER_ENABLED=true to enable extraction.",
          );
        }

        res.status(200).json({
          success: result.success,
          data: {
            documentId: result.documentId,
            status: result.status,
            documentStatus: result.documentStatus ?? null,
            code: result.code ?? null,
            cached: result.cached ?? false,
            extractionHash: result.extractionHash ?? null,
            extractionModel: result.extractionModel ?? null,
            extractionVersion: result.extractionVersion ?? null,
            extractionCostCents: result.extractionCostCents ?? 0,
            extractionRetries: result.extractionRetries ?? 0,
            nextRetryAt: result.nextRetryAt ?? null,
            error: result.error ?? null,
            ...(result.result
              ? {
                  quote: result.result.quote,
                  quotePage: result.result.quotePage,
                  quoteLine: result.result.quoteLine,
                }
              : {}),
            ...(result.dates ? { dates: result.dates } : {}),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * POST /admin/extraction/scheduler
   * Manually run the due-extraction scheduler once (admin opt-in)
   */
  router.post(
    "/admin/extraction/scheduler",
    requireAdmin,
    requireExtractionEnabled,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = parseRequestBody(schedulerRunSchema, req.body ?? {});
        const token = requireAuthenticatedToken(res);

        await prisma.user.upsert({
          where: { id: token.userId },
          create: { id: token.userId },
          update: {},
        });

        const summary = await processDueExtractions(prisma, {
          ...(parsed.limit !== undefined ? { limit: parsed.limit } : {}),
        });

        res.status(200).json({
          success: true,
          data: summary,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * GET /admin/extractions/:id
   * Status of an extraction job
   */
  router.get(
    "/admin/extractions/:id",
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const id = parseUuidParam(req.params.id, "id");
        const document = await prisma.sourceDocument.findUnique({
          where: { id },
          select: extractionMetadataSelect,
        });

        if (!document) {
          throw notFoundError("Document not found");
        }

        res.status(200).json({
          success: true,
          data: document,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * GET /admin/extractions
   * List extractions with pagination and optional status filter
   */
  router.get(
    "/admin/extractions",
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { status, page, limit } = parseRequestQuery(
          listExtractionsQuerySchema,
          req.query,
        );

        const where = status ? { extractionStatus: status } : {};

        const [documents, total] = await Promise.all([
          prisma.sourceDocument.findMany({
            where,
            select: extractionMetadataSelect,
            orderBy: { extractionLastAttempt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
          }),
          prisma.sourceDocument.count({ where }),
        ]);

        res.status(200).json({
          success: true,
          data: {
            items: documents,
            total,
            page,
            limit,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * POST /admin/extractions/:id/approve
   * Human approval of an extracted document; promotes verified dates to
   * official RecruitmentDate records with document/page/quote evidence.
   */
  router.post(
    "/admin/extractions/:id/approve",
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const id = parseUuidParam(req.params.id, "id");
        const { comments } = parseRequestBody(decisionSchema, req.body ?? {});
        const token = requireAuthenticatedToken(res);

        const document = await prisma.sourceDocument.findUnique({
          where: { id },
          select: {
            id: true,
            notificationId: true,
            sourceUrl: true,
            extractionStatus: true,
            extractionResult: true,
            extractionModel: true,
            extractionVersion: true,
            extractionEvidenceSnippet: true,
            extractionEvidencePage: true,
          },
        });
        if (!document) {
          throw notFoundError("Document not found");
        }

        if (document.extractionStatus !== "extracted") {
          throw new ApiError(
            400,
            "BAD_REQUEST",
            "Only extracted extractions can be approved",
          );
        }

        const rawResult = document.extractionResult;
        const rawDates =
          rawResult &&
          typeof rawResult === "object" &&
          !Array.isArray(rawResult) &&
          Array.isArray((rawResult as { dates?: unknown }).dates)
            ? (rawResult as { dates: unknown[] }).dates
            : null;
        if (!rawDates) {
          throw new ApiError(
            400,
            "BAD_REQUEST",
            "Extraction result is missing or invalid and cannot be approved",
          );
        }

        const storedDates = readStoredExtractionDates(rawResult);
        if (storedDates.length !== rawDates.length) {
          throw new ApiError(
            400,
            "BAD_REQUEST",
            "Extraction result is invalid and cannot be approved",
          );
        }
        const validatedDates = storedDates.map((date) => {
          const parsed = ExtractedDateSchema.safeParse({
            label: date.label,
            dateType: date.dateType,
            dateValue: date.dateValue,
            status: date.status,
            quote: date.quote,
          });
          if (!parsed.success) {
            throw new ApiError(
              400,
              "BAD_REQUEST",
              "Extraction result is invalid and cannot be approved",
            );
          }
          return { ...parsed.data, quotePage: date.quotePage };
        });

        const now = new Date();
        const promotedCount = await prisma.$transaction(async (tx) => {
          await tx.user.upsert({
            where: { id: token.userId },
            create: { id: token.userId },
            update: {},
          });

          const notification = await tx.notification.findUnique({
            where: { id: document.notificationId },
            select: { currentRevisionNumber: true },
          });
          if (!notification) {
            throw notFoundError("Notification not found");
          }

          let promoted = 0;
          for (const date of validatedDates) {
            const dateFields = {
              label: date.label,
              dateValue: date.dateValue
                ? new Date(`${date.dateValue}T00:00:00.000Z`)
                : null,
              status: date.status,
              source: document.sourceUrl.slice(0, 500),
              sourceDocumentId: document.id,
              evidencePage: date.quotePage >= 1 ? date.quotePage : null,
              evidenceQuote: date.quote.slice(0, 1000),
              fetchedAt: now,
              verifiedById: token.userId,
              verifiedAt: now,
            };

            await tx.recruitmentDate.upsert({
              where: {
                notificationId_revisionNumber_dateType: {
                  notificationId: document.notificationId,
                  revisionNumber: notification.currentRevisionNumber,
                  dateType: date.dateType,
                },
              },
              create: {
                notificationId: document.notificationId,
                revisionNumber: notification.currentRevisionNumber,
                dateType: date.dateType,
                ...dateFields,
              },
              update: dateFields,
            });
            promoted += 1;
          }

          await tx.sourceDocument.update({
            where: { id },
            data: {
              extractionStatus: "approved",
              extractionApprovedBy: token.userId,
              extractionApprovedAt: now,
            },
          });

          const firstDate = validatedDates[0];
          await tx.extractionLog.create({
            data: {
              documentId: id,
              status: "approved",
              previousStatus: document.extractionStatus,
              changeById: token.userId,
              changeAt: now,
              model: document.extractionModel,
              promptVersion: document.extractionVersion,
              quoteSnippet: firstDate?.quote ?? null,
              evidencePage:
                firstDate?.quotePage ?? document.extractionEvidencePage,
              evidenceSnippet: document.extractionEvidenceSnippet,
              notes: logNote(comments, `Approved; promoted ${promoted} date(s)`),
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: token.userId,
              entityType: "source_document",
              entityId: id,
              action: "approve",
              beforeJson: { extractionStatus: document.extractionStatus },
              afterJson: {
                extractionStatus: "approved",
                promotedDates: promoted,
                dateTypes: validatedDates.map((date) => date.dateType),
                comments: comments ?? null,
              },
            },
          });

          return promoted;
        });

        res.status(200).json({
          success: true,
          data: {
            message: "Extraction approved successfully",
            promotedDates: promotedCount,
            ...(comments ? { comments } : {}),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * POST /admin/extractions/:id/reject
   * Human rejection of an extraction
   */
  router.post(
    "/admin/extractions/:id/reject",
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const id = parseUuidParam(req.params.id, "id");
        const { comments } = parseRequestBody(decisionSchema, req.body ?? {});
        const token = requireAuthenticatedToken(res);

        const document = await prisma.sourceDocument.findUnique({
          where: { id },
          select: {
            id: true,
            extractionStatus: true,
            extractionModel: true,
            extractionVersion: true,
            extractionEvidenceSnippet: true,
            extractionEvidencePage: true,
            extractionResult: true,
          },
        });
        if (!document) {
          throw notFoundError("Document not found");
        }

        if (document.extractionStatus === "approved") {
          throw new ApiError(
            400,
            "BAD_REQUEST",
            "Approved extractions cannot be rejected",
          );
        }

        const firstDate = readStoredExtractionDates(
          document.extractionResult,
        )[0];
        const now = new Date();

        await prisma.$transaction(async (tx) => {
          await tx.user.upsert({
            where: { id: token.userId },
            create: { id: token.userId },
            update: {},
          });

          await tx.sourceDocument.update({
            where: { id },
            data: {
              extractionStatus: "rejected",
              extractionApprovedBy: null,
              extractionApprovedAt: null,
              extractionHash: null,
              extractionEtag: null,
              extractionResult: Prisma.DbNull,
              extractionEvidenceSnippet: null,
              extractionEvidencePage: null,
            },
          });

          await tx.extractionLog.create({
            data: {
              documentId: id,
              status: "rejected",
              previousStatus: document.extractionStatus,
              changeById: token.userId,
              changeAt: now,
              model: document.extractionModel,
              promptVersion: document.extractionVersion,
              quoteSnippet: firstDate?.quote ?? null,
              evidencePage:
                firstDate?.quotePage ?? document.extractionEvidencePage,
              evidenceSnippet: document.extractionEvidenceSnippet,
              notes: logNote(comments, "Rejected by reviewer"),
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: token.userId,
              entityType: "source_document",
              entityId: id,
              action: "reject",
              beforeJson: { extractionStatus: document.extractionStatus },
              afterJson: {
                extractionStatus: "rejected",
                comments: comments ?? null,
              },
            },
          });
        });

        res.status(200).json({
          success: true,
          data: {
            message: "Extraction rejected successfully",
            ...(comments ? { comments } : {}),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * GET /notifications/:notificationId/sourceDocuments
   * Returns source documents with extraction status
   */
  router.get(
    "/notifications/:notificationId/sourceDocuments",
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const notificationId = parseUuidParam(
          req.params.notificationId,
          "notificationId",
        );

        const documents = await prisma.sourceDocument.findMany({
          where: { notificationId },
          select: extractionMetadataSelect,
          orderBy: { creationAt: "desc" },
        });

        res.status(200).json({
          success: true,
          data: documents,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * PATCH /sourceDocuments/:id
   * Update extraction metadata
   */
  router.patch(
    "/sourceDocuments/:id",
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const id = parseUuidParam(req.params.id, "id");
        const body = parseRequestBody(patchSourceDocumentSchema, req.body);

        if (Object.keys(body).length === 0) {
          throw new ApiError(
            400,
            "BAD_REQUEST",
            "At least one extraction field is required",
          );
        }

        const document = await prisma.sourceDocument.findUnique({
          where: { id },
          select: { id: true },
        });
        if (!document) {
          throw notFoundError("Document not found");
        }

        const updated = await prisma.sourceDocument.update({
          where: { id },
          data: body,
          select: extractionMetadataSelect,
        });

        res.status(200).json({
          success: true,
          data: updated,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
