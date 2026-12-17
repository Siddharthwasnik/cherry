import {
  applicationListQuerySchema,
  createApplicationDocumentSchema,
  createApplicationSchema,
  updateApplicationDocumentSchema,
  updateApplicationSchema,
  uploadUrlRequestSchema,
} from "@cherry/shared";
import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import {
  serializeApplication,
  serializeApplicationDocument,
} from "../services/preparation.dto";
import {
  contentTypeForStoragePath,
  extensionForContentType,
  removeDocumentFile,
  signStorageToken,
  storageRoot,
} from "../services/storage.service";
import { parseDateOnly } from "../utils/dates";
import { ApiError, ApiErrors, asyncHandler } from "../utils/errors";
import { requestBaseUrl, routeParam } from "../utils/http";

export const applicationRouter = Router();

/** Signed upload/download links stay valid for two minutes. */
const SIGNED_URL_TTL_SECONDS = 120;

const applicationInclude = {
  opportunity: {
    select: {
      id: true,
      title: true,
      organization: true,
      category: true,
      recruitmentStatus: true,
      dates: true,
    },
  },
  documents: true,
} satisfies Prisma.ApplicationInclude;

async function getOwnedApplication(userId: string, applicationId: string) {
  const application = await prisma.application.findFirst({
    where: { id: applicationId, userId },
    include: applicationInclude,
  });
  if (!application) {
    throw ApiErrors.notFound("Application not found");
  }
  return application;
}

async function assertOwnedApplication(userId: string, applicationId: string): Promise<void> {
  const application = await prisma.application.findFirst({
    where: { id: applicationId, userId },
    select: { id: true },
  });
  if (!application) {
    throw ApiErrors.notFound("Application not found");
  }
}

async function getApplicationDocument(applicationId: string, documentId: string) {
  const document = await prisma.applicationDocument.findFirst({
    where: { id: documentId, applicationId },
  });
  if (!document) {
    throw ApiErrors.notFound("Document not found");
  }
  return document;
}

applicationRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const query = applicationListQuerySchema.parse(req.query);

    const applications = await prisma.application.findMany({
      where: { userId, ...(query.status ? { status: query.status } : {}) },
      include: applicationInclude,
      orderBy: { updatedAt: "desc" },
      take: 500,
    });

    res.json({ items: applications.map(serializeApplication), total: applications.length });
  })
);

// Upsert per opportunity: creating an application for an opportunity that
// already has one updates the existing record instead of duplicating it.
applicationRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = createApplicationSchema.parse(req.body);

    const opportunity = await prisma.opportunity.findFirst({
      where: { id: body.opportunityId, userId },
      select: { id: true },
    });
    if (!opportunity) {
      throw ApiErrors.notFound("Opportunity not found");
    }

    const existing = await prisma.application.findUnique({
      where: { opportunityId: opportunity.id },
      select: { id: true, userId: true },
    });

    const updateData: Prisma.ApplicationUncheckedUpdateInput = {};
    if (body.status !== undefined) updateData.status = body.status;
    if (body.feePaid !== undefined) updateData.feePaid = body.feePaid;
    if (body.feeAmount !== undefined) updateData.feeAmount = body.feeAmount;
    if (body.referenceNumber !== undefined) updateData.referenceNumber = body.referenceNumber;
    if (body.appliedAt !== undefined) {
      updateData.appliedAt = body.appliedAt === null ? null : parseDateOnly(body.appliedAt);
    }
    if (body.notes !== undefined) updateData.notes = body.notes;

    if (existing) {
      if (existing.userId !== userId) {
        throw ApiErrors.conflict("Application already exists for this opportunity");
      }
      const application = await prisma.application.update({
        where: { id: existing.id },
        data: updateData,
        include: applicationInclude,
      });
      res.json({ application: serializeApplication(application) });
      return;
    }

    const application = await prisma.application.create({
      data: {
        userId,
        opportunityId: opportunity.id,
        status: body.status ?? "saved",
        feePaid: body.feePaid ?? false,
        feeAmount: body.feeAmount ?? null,
        referenceNumber: body.referenceNumber ?? null,
        appliedAt: body.appliedAt ? parseDateOnly(body.appliedAt) : null,
        notes: body.notes ?? null,
      },
      include: applicationInclude,
    });

    res.status(201).json({ application: serializeApplication(application) });
  })
);

applicationRouter.patch(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = updateApplicationSchema.parse(req.body);
    const existing = await prisma.application.findFirst({
      where: { id: routeParam(req, "id"), userId },
      select: { id: true },
    });
    if (!existing) {
      throw ApiErrors.notFound("Application not found");
    }

    const data: Prisma.ApplicationUncheckedUpdateInput = {};
    if (body.status !== undefined) data.status = body.status;
    if (body.feePaid !== undefined) data.feePaid = body.feePaid;
    if (body.feeAmount !== undefined) data.feeAmount = body.feeAmount;
    if (body.referenceNumber !== undefined) data.referenceNumber = body.referenceNumber;
    if (body.appliedAt !== undefined) {
      data.appliedAt = body.appliedAt === null ? null : parseDateOnly(body.appliedAt);
    }
    if (body.notes !== undefined) data.notes = body.notes;

    const application = await prisma.application.update({
      where: { id: existing.id },
      data,
      include: applicationInclude,
    });

    res.json({ application: serializeApplication(application) });
  })
);

applicationRouter.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const existing = await prisma.application.findFirst({
      where: { id: routeParam(req, "id"), userId },
      select: { id: true, documents: { select: { storagePath: true } } },
    });
    if (!existing) {
      throw ApiErrors.notFound("Application not found");
    }

    await prisma.application.delete({ where: { id: existing.id } });

    const root = storageRoot(env.STORAGE_ROOT);
    await Promise.all(
      existing.documents
        .map((document) => document.storagePath)
        .filter((path): path is string => path !== null)
        .map((path) => removeDocumentFile(root, path))
    );

    res.status(204).send();
  })
);

applicationRouter.post(
  "/:id/documents",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = createApplicationDocumentSchema.parse(req.body);
    const applicationId = routeParam(req, "id");
    await assertOwnedApplication(userId, applicationId);

    const document = await prisma.applicationDocument.create({
      data: { applicationId, label: body.label },
    });

    res.status(201).json({ document: serializeApplicationDocument(document) });
  })
);

applicationRouter.patch(
  "/:id/documents/:docId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = updateApplicationDocumentSchema.parse(req.body);
    const applicationId = routeParam(req, "id");
    await assertOwnedApplication(userId, applicationId);
    const existing = await getApplicationDocument(applicationId, routeParam(req, "docId"));

    const data: Prisma.ApplicationDocumentUncheckedUpdateInput = {};
    if (body.label !== undefined) data.label = body.label;
    if (body.status !== undefined) data.status = body.status;

    const document = await prisma.applicationDocument.update({
      where: { id: existing.id },
      data,
    });

    res.json({ document: serializeApplicationDocument(document) });
  })
);

applicationRouter.delete(
  "/:id/documents/:docId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const applicationId = routeParam(req, "id");
    await assertOwnedApplication(userId, applicationId);

    const existing = await prisma.applicationDocument.findFirst({
      where: { id: routeParam(req, "docId"), applicationId },
    });
    if (!existing) {
      throw ApiErrors.notFound("Document not found");
    }

    await prisma.applicationDocument.delete({ where: { id: existing.id } });

    if (existing.storagePath) {
      await removeDocumentFile(storageRoot(env.STORAGE_ROOT), existing.storagePath);
    }

    res.status(204).send();
  })
);

applicationRouter.post(
  "/:id/documents/:docId/upload-url",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = uploadUrlRequestSchema.parse(req.body ?? {});
    const applicationId = routeParam(req, "id");
    await assertOwnedApplication(userId, applicationId);
    const document = await getApplicationDocument(applicationId, routeParam(req, "docId"));

    if (!extensionForContentType(body.contentType)) {
      throw ApiErrors.badRequest("Unsupported document content type");
    }

    const signed = signStorageToken(
      {
        purpose: "upload",
        userId,
        applicationId,
        documentId: document.id,
        contentType: body.contentType,
      },
      env.JWT_SECRET,
      SIGNED_URL_TTL_SECONDS
    );

    res.json({
      uploadUrl: `${requestBaseUrl(req)}/api/v1/storage/uploads/${signed.token}`,
      method: "PUT" as const,
      headers: { "Content-Type": body.contentType },
      expiresAt: signed.expiresAt,
    });
  })
);

applicationRouter.get(
  "/:id/documents/:docId/download-url",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const applicationId = routeParam(req, "id");
    await assertOwnedApplication(userId, applicationId);
    const document = await getApplicationDocument(applicationId, routeParam(req, "docId"));

    if (!document.storagePath) {
      throw new ApiError(404, "DOCUMENT_NOT_UPLOADED", "Document has not been uploaded yet");
    }

    const signed = signStorageToken(
      {
        purpose: "download",
        userId,
        applicationId,
        documentId: document.id,
        contentType: contentTypeForStoragePath(document.storagePath),
        filename: document.label,
      },
      env.JWT_SECRET,
      SIGNED_URL_TTL_SECONDS
    );

    res.json({
      downloadUrl: `${requestBaseUrl(req)}/api/v1/storage/downloads/${signed.token}`,
      expiresAt: signed.expiresAt,
    });
  })
);
