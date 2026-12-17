import { createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildContentDisposition,
  buildDocumentStoragePath,
  contentTypeForStoragePath,
  extensionForContentType,
  readDocumentFile,
  removeDocumentFile,
  removeUserDocumentDirectory,
  resolveStoragePath,
  saveDocumentFile,
  signStorageToken,
  storageRoot,
  verifyStorageToken,
} from "../services/storage.service";

const tempDirs: string[] = [];

async function makeTempRoot(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cherry-storage-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("storage path helpers", () => {
  it("maps allowed content types to extensions and back", () => {
    expect(extensionForContentType("application/pdf")).toBe("pdf");
    expect(extensionForContentType("image/jpeg")).toBe("jpg");
    expect(extensionForContentType("text/html")).toBeNull();
    expect(contentTypeForStoragePath("documents/u/doc.pdf")).toBe("application/pdf");
    expect(contentTypeForStoragePath("documents/u/doc.webp")).toBe("image/webp");
    expect(contentTypeForStoragePath("documents/u/doc.bin")).toBe("application/octet-stream");
  });

  it("builds relative document paths and rejects unsafe segments or types", () => {
    expect(buildDocumentStoragePath("user-1", "doc-2", "image/png")).toBe(
      "documents/user-1/doc-2.png"
    );
    expect(() => buildDocumentStoragePath("../evil", "doc-2", "image/png")).toThrow();
    expect(() => buildDocumentStoragePath("user-1", "doc/2", "image/png")).toThrow();
    expect(() => buildDocumentStoragePath("user-1", "doc-2", "text/html")).toThrow();
  });

  it("resolves relative paths inside the root and rejects traversal", () => {
    const root = path.resolve("D:/fake/storage-root");
    expect(resolveStoragePath(root, "documents/u/doc.pdf")).toBe(
      path.join(root, "documents", "u", "doc.pdf")
    );
    expect(resolveStoragePath(root, "../outside.txt")).toBeNull();
    expect(resolveStoragePath(root, "documents/../../outside.txt")).toBeNull();
    expect(resolveStoragePath(root, "/etc/passwd")).toBeNull();
    expect(resolveStoragePath(root, "\\windows\\system32")).toBeNull();
    expect(resolveStoragePath(root, "")).toBeNull();
    expect(resolveStoragePath(root, "a//b")).toBeNull();
    expect(resolveStoragePath(root, "a/\0b")).toBeNull();
  });

  it("derives the root from configuration or the working directory", () => {
    expect(storageRoot(undefined)).toBe(path.resolve(process.cwd(), ".storage"));
    expect(storageRoot("custom/dir")).toBe(path.resolve("custom/dir"));
  });
});

describe("signed storage tokens", () => {
  const payload = {
    purpose: "upload" as const,
    userId: "user-1",
    applicationId: "app-1",
    documentId: "doc-1",
    contentType: "application/pdf",
  };
  const secret = "test-secret-with-enough-length-1234567890";
  const now = Date.UTC(2026, 11, 17, 10, 0, 0);

  it("round-trips a valid token within its lifetime", () => {
    const { token, expiresAt } = signStorageToken(payload, secret, 120, now);
    expect(expiresAt).toBe(new Date(now + 120_000).toISOString());
    expect(verifyStorageToken(token, secret, now)).toEqual({
      ...payload,
      exp: Math.floor(now / 1000) + 120,
    });
  });

  it("rejects expired tokens", () => {
    const { token } = signStorageToken(payload, secret, 120, now);
    expect(verifyStorageToken(token, secret, now + 120_000)).toBeNull();
    expect(verifyStorageToken(token, secret, now + 119_000)).not.toBeNull();
  });

  it("rejects tokens signed with another secret or tampered payloads", () => {
    const { token } = signStorageToken(payload, secret, 120, now);
    expect(verifyStorageToken(token, `${secret}-other`, now)).toBeNull();

    const [payloadPart, signaturePart] = token.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({ ...payload, exp: Math.floor(now / 1000) + 999_999 }),
      "utf8"
    ).toString("base64url");
    expect(verifyStorageToken(`${forgedPayload}.${signaturePart}`, secret, now)).toBeNull();
    expect(verifyStorageToken(`${payloadPart}.`, secret, now)).toBeNull();
    expect(verifyStorageToken("not-a-token", secret, now)).toBeNull();
    expect(verifyStorageToken("", secret, now)).toBeNull();
  });

  it("rejects correctly signed tokens with missing fields or an unknown purpose", () => {
    const [payloadPart, signaturePart] = signStorageToken(payload, secret, 120, now).token.split(".");
    const sign = (value: unknown) => {
      const part = Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
      const sig = createHmac("sha256", secret).update(part).digest("base64url");
      return `${part}.${sig}`;
    };
    expect(verifyStorageToken(`${payloadPart}.${signaturePart}`, secret, now)).not.toBeNull();
    expect(
      verifyStorageToken(
        sign({ ...payload, purpose: "delete", exp: Math.floor(now / 1000) + 60 }),
        secret,
        now
      )
    ).toBeNull();
    expect(
      verifyStorageToken(
        sign({ ...payload, userId: "", exp: Math.floor(now / 1000) + 60 }),
        secret,
        now
      )
    ).toBeNull();
    expect(
      verifyStorageToken(sign({ ...payload, exp: "soon" }), secret, now)
    ).toBeNull();
  });
});

describe("buildContentDisposition", () => {
  it("sanitizes labels and adds a UTF-8 filename", () => {
    const header = buildContentDisposition('Marksheet "final"\r\n', "pdf");
    expect(header).toContain('filename="Marksheet final.pdf"');
    expect(header).toContain("filename*=UTF-8''");
    expect(header).not.toContain("\r");
    expect(header).not.toContain("\n");

    expect(buildContentDisposition("आधार कार्ड", "jpg")).toMatch(
      /^attachment; filename="[ -~]+"; filename\*=UTF-8''/
    );
    expect(buildContentDisposition("   ", "png")).toContain('filename="document.png"');
  });
});

describe("private file storage operations", () => {
  it("saves, reads and removes files inside the root", async () => {
    const root = await makeTempRoot();
    const relative = buildDocumentStoragePath("user-a", "doc-a", "application/pdf");
    await saveDocumentFile(root, relative, Buffer.from("hello cherry"));

    const read = await readDocumentFile(root, relative);
    expect(read?.toString("utf8")).toBe("hello cherry");

    await removeDocumentFile(root, relative);
    expect(await readDocumentFile(root, relative)).toBeNull();
  });

  it("removes a user's document directory without touching siblings", async () => {
    const root = await makeTempRoot();
    const target = buildDocumentStoragePath("user-a", "doc-a", "image/png");
    const sibling = buildDocumentStoragePath("user-b", "doc-b", "image/png");
    await saveDocumentFile(root, target, Buffer.from("a"));
    await saveDocumentFile(root, sibling, Buffer.from("b"));

    await removeUserDocumentDirectory(root, "user-a");
    expect(await readDocumentFile(root, target)).toBeNull();
    expect((await readDocumentFile(root, sibling))?.toString("utf8")).toBe("b");

    await removeUserDocumentDirectory(root, "../user-b");
    expect((await readDocumentFile(root, sibling))?.toString("utf8")).toBe("b");
  });
});
