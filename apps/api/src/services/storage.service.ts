import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DOCUMENT_CONTENT_TYPES } from "@cherry/shared";

export type DocumentContentType = (typeof DOCUMENT_CONTENT_TYPES)[number];

const EXTENSION_BY_CONTENT_TYPE: Record<DocumentContentType, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const CONTENT_TYPE_BY_EXTENSION: Record<string, DocumentContentType> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;

export function storageRoot(configured?: string): string {
  return configured ? path.resolve(configured) : path.resolve(process.cwd(), ".storage");
}

export function extensionForContentType(contentType: string): string | null {
  return EXTENSION_BY_CONTENT_TYPE[contentType as DocumentContentType] ?? null;
}

export function contentTypeForStoragePath(storagePath: string): string {
  const extension = storagePath.split(".").pop()?.toLowerCase() ?? "";
  return CONTENT_TYPE_BY_EXTENSION[extension] ?? "application/octet-stream";
}

/**
 * Relative path (POSIX separators) inside the private storage root for a
 * document. Both IDs must be opaque safe segments (UUIDs from the database).
 */
export function buildDocumentStoragePath(
  userId: string,
  documentId: string,
  contentType: string
): string {
  const extension = extensionForContentType(contentType);
  if (!extension) {
    throw new Error("Unsupported document content type");
  }
  if (!SAFE_SEGMENT.test(userId) || !SAFE_SEGMENT.test(documentId)) {
    throw new Error("Invalid storage path segment");
  }
  return path.posix.join("documents", userId, `${documentId}.${extension}`);
}

/**
 * Resolves a relative storage path inside `root`, rejecting absolute paths,
 * traversal segments and anything that would resolve outside the root.
 */
export function resolveStoragePath(root: string, relativePath: string): string | null {
  if (!relativePath || relativePath.includes("\0")) return null;
  if (path.isAbsolute(relativePath) || /^[\\/]/.test(relativePath)) return null;
  const segments = relativePath.replace(/\\/g, "/").split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    return null;
  }

  const normalizedRoot = path.resolve(root);
  const resolved = path.resolve(normalizedRoot, ...segments);
  const relative = path.relative(normalizedRoot, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return resolved;
}

export async function saveDocumentFile(
  root: string,
  relativePath: string,
  data: Buffer
): Promise<void> {
  const target = resolveStoragePath(root, relativePath);
  if (!target) throw new Error("Invalid storage path");
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, data);
}

export async function readDocumentFile(
  root: string,
  relativePath: string
): Promise<Buffer | null> {
  const target = resolveStoragePath(root, relativePath);
  if (!target) return null;
  try {
    return await readFile(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function removeDocumentFile(root: string, relativePath: string): Promise<void> {
  const target = resolveStoragePath(root, relativePath);
  if (!target) return;
  await rm(target, { force: true });
}

/** Removes every stored document for a user (e.g. on DPDP account erasure). */
export async function removeUserDocumentDirectory(root: string, userId: string): Promise<void> {
  if (!SAFE_SEGMENT.test(userId)) return;
  const normalizedRoot = path.resolve(root);
  const target = path.resolve(normalizedRoot, "documents", userId);
  if (path.relative(normalizedRoot, target) !== path.join("documents", userId)) return;
  await rm(target, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Short-lived signed URLs (HMAC-SHA256). Tokens are bearer capabilities with
// an expiry (seconds since epoch); they are never stored server-side.
// ---------------------------------------------------------------------------

export type StorageTokenPurpose = "upload" | "download";

export interface StorageTokenInput {
  purpose: StorageTokenPurpose;
  userId: string;
  applicationId: string;
  documentId: string;
  contentType: string;
  filename?: string;
}

export interface StorageTokenPayload extends StorageTokenInput {
  exp: number;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function signPayload(payloadPart: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payloadPart).digest();
}

export function signStorageToken(
  input: StorageTokenInput,
  secret: string,
  ttlSeconds: number,
  nowMs: number = Date.now()
): { token: string; expiresAt: string } {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload: StorageTokenPayload = {
    purpose: input.purpose,
    userId: input.userId,
    applicationId: input.applicationId,
    documentId: input.documentId,
    contentType: input.contentType,
    ...(input.filename ? { filename: input.filename } : {}),
    exp,
  };
  const payloadPart = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signaturePart = signPayload(payloadPart, secret).toString("base64url");
  return {
    token: `${payloadPart}.${signaturePart}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

/** Returns the verified payload, or null when malformed, tampered or expired. */
export function verifyStorageToken(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): StorageTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payloadPart, signaturePart] = parts;

  const expected = signPayload(payloadPart, secret);
  const provided = Buffer.from(signaturePart, "base64url");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;

  if (record.purpose !== "upload" && record.purpose !== "download") return null;
  if (
    !isNonEmptyString(record.userId) ||
    !isNonEmptyString(record.applicationId) ||
    !isNonEmptyString(record.documentId) ||
    !isNonEmptyString(record.contentType)
  ) {
    return null;
  }
  if (typeof record.exp !== "number" || !Number.isFinite(record.exp)) return null;
  if (record.filename !== undefined && !isNonEmptyString(record.filename)) return null;
  if (record.exp * 1000 <= nowMs) return null;

  return {
    purpose: record.purpose,
    userId: record.userId,
    applicationId: record.applicationId,
    documentId: record.documentId,
    contentType: record.contentType,
    ...(record.filename !== undefined ? { filename: record.filename } : {}),
    exp: record.exp,
  };
}

/** Sanitizes a document label into an attachment Content-Disposition header. */
export function buildContentDisposition(label: string, extension: string): string {
  const cleaned = label
    .replace(/[\r\n"\\/\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const filename = `${cleaned || "document"}.${extension || "bin"}`;
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/[";]/g, "_");
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
