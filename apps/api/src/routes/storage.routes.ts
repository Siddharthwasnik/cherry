import { DOCUMENT_CONTENT_TYPES, MAX_DOCUMENT_SIZE_BYTES } from "@cherry/shared";
import express, { Router } from "express";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { serializeApplicationDocument } from "../services/preparation.dto";
import {
  buildContentDisposition,
  buildDocumentStoragePath,
  readDocumentFile,
  removeDocumentFile,
  saveDocumentFile,
  storageRoot,
  verifyStorageToken,
} from "../services/storage.service";
import { ApiError, ApiErrors, asyncHandler } from "../utils/errors";
import { routeParam } from "../utils/http";

/**
 * Private document transport. Requests authenticate with short-lived signed
 * tokens minted by `/api/v1/applications/...` routes, never with public URLs.
 * Files live outside the web root under STORAGE_ROOT.
 */
export const storageRouter = Router();

const rawDocumentBody = express.raw({
  type: [...DOCUMENT_CONTENT_TYPES],
  limit: MAX_DOCUMENT_SIZE_BYTES,
});

function normalizedContentType(req: express.Request): string {
  return (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
}

storageRouter.put(
  "/uploads/:token",
  rawDocumentBody,
  asyncHandler(async (req, res) => {
    const payload = verifyStorageToken(routeParam(req, "token"), env.JWT_SECRET);
    if (!payload || payload.purpose !== "upload") {
      throw new ApiError(403, "INVALID_TOKEN", "Upload link is invalid or has expired");
    }

    if (normalizedContentType(req) !== payload.contentType) {
      throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type does not match the upload link");
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw ApiErrors.badRequest("Upload body is empty");
    }

    const document = await prisma.applicationDocument.findFirst({
      where: {
        id: payload.documentId,
        applicationId: payload.applicationId,
        application: { userId: payload.userId },
      },
    });
    if (!document) {
      throw ApiErrors.notFound("Document not found");
    }

    const storagePath = buildDocumentStoragePath(
      payload.userId,
      payload.documentId,
      payload.contentType
    );
    const root = storageRoot(env.STORAGE_ROOT);

    await saveDocumentFile(root, storagePath, req.body);
    if (document.storagePath && document.storagePath !== storagePath) {
      await removeDocumentFile(root, document.storagePath);
    }

    const updated = await prisma.applicationDocument.update({
      where: { id: document.id },
      data: {
        storagePath,
        status: "uploaded",
        uploadedAt: new Date(),
      },
    });

    res.json({ document: serializeApplicationDocument(updated) });
  })
);

storageRouter.get(
  "/downloads/:token",
  asyncHandler(async (req, res) => {
    const payload = verifyStorageToken(routeParam(req, "token"), env.JWT_SECRET);
    if (!payload || payload.purpose !== "download") {
      throw new ApiError(403, "INVALID_TOKEN", "Download link is invalid or has expired");
    }

    const document = await prisma.applicationDocument.findFirst({
      where: {
        id: payload.documentId,
        applicationId: payload.applicationId,
        application: { userId: payload.userId },
      },
    });
    if (!document || !document.storagePath) {
      throw ApiErrors.notFound("Document file not found");
    }

    const file = await readDocumentFile(storageRoot(env.STORAGE_ROOT), document.storagePath);
    if (!file) {
      throw ApiErrors.notFound("Document file not found");
    }

    const extension = document.storagePath.split(".").pop() ?? "bin";
    res.setHeader("Content-Type", payload.contentType);
    res.setHeader("Content-Length", String(file.length));
    res.setHeader(
      "Content-Disposition",
      buildContentDisposition(payload.filename ?? document.label, extension)
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file);
  })
);
