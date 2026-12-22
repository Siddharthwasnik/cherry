import { Router } from "express";
import {
  createAuthMiddleware,
  requireConfirmedEmail,
  requirePermanentAccount,
} from "../auth/middleware.js";
import type { TokenVerifier } from "../auth/token-verifier.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import {
  RecommendationsResponseSchema,
  generateRecommendationsFromData,
} from "../lib/recommendations.service.js";

export interface RecommendationsRouterDependencies {
  auth: TokenVerifier;
  prisma: PrismaClient;
}

interface StoredDateLike {
  dateValue?: unknown;
  dateType?: unknown;
  status?: unknown;
  quote?: unknown;
  quoteLine?: unknown;
}

function readStoredDates(extractionResult: unknown): StoredDateLike[] {
  if (
    !extractionResult ||
    typeof extractionResult !== "object" ||
    Array.isArray(extractionResult)
  ) {
    return [];
  }
  const record = extractionResult as { dates?: unknown };
  return Array.isArray(record.dates)
    ? record.dates.filter(
        (entry): entry is StoredDateLike =>
          typeof entry === "object" && entry !== null,
      )
    : [];
}

export function createRecommendationsRouter({
  auth,
  prisma,
}: RecommendationsRouterDependencies): Router {
  const router = Router();

  router.use(createAuthMiddleware(auth));
  router.use(requirePermanentAccount);

  /**
   * GET /api/v1/recommendations
   * Authenticated user-facing recommendations derived from extracted source
   * documents awaiting review or already approved by a human.
   */
  router.get("/", requireConfirmedEmail, async (_req, res, next) => {
    try {
      const documents = await prisma.sourceDocument.findMany({
        where: { extractionStatus: { in: ["extracted", "approved"] } },
        select: {
          id: true,
          title: true,
          extractionStatus: true,
          extractionEvidenceSnippet: true,
          extractionEvidencePage: true,
          extractionResult: true,
        },
        orderBy: { creationAt: "desc" },
        take: 100,
      });

      const sourceDocuments = documents.map((document) => {
        const storedDates = readStoredDates(document.extractionResult);
        const firstQuote =
          typeof storedDates[0]?.quote === "string"
            ? storedDates[0].quote
            : null;
        const firstLine =
          typeof storedDates[0]?.quoteLine === "number"
            ? storedDates[0].quoteLine
            : null;

        return {
          id: document.id,
          title: document.title,
          extractionQuote: firstQuote,
          evidenceQuote: document.extractionEvidenceSnippet,
          evidencePage: document.extractionEvidencePage,
          evidenceLine: firstLine,
          extractionStatus: document.extractionStatus,
          dates: storedDates
            .filter(
              (date): date is StoredDateLike & { dateValue: string } =>
                typeof date.dateValue === "string",
            )
            .map((date) => ({
              dateValue: date.dateValue,
              dateType:
                typeof date.dateType === "string" ? date.dateType : "custom",
              status: typeof date.status === "string" ? date.status : "expected",
            })),
        };
      });

      const result = generateRecommendationsFromData(sourceDocuments);
      res.status(200).json(RecommendationsResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
