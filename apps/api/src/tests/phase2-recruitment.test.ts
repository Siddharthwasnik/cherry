import {
  AuditLogListResponseSchema,
  NotificationListResponseSchema,
  NotificationResponseSchema,
} from "@cherry/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import type { VerifiedToken } from "../auth/token-verifier.js";
import type {
  AuditLogRecord,
  ExamRecord,
  NotificationRecord,
  OrganisationRecord,
  RecruitmentDateRecord,
  RecruitmentRepository,
  SourceDocumentRecord,
} from "../repositories/recruitment.repository.js";
import {
  createFakeAccounts,
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";

function createFakeRecruitment(): RecruitmentRepository {
  const organisations = new Map<string, OrganisationRecord>();
  const exams = new Map<string, ExamRecord>();
  const notifications = new Map<string, NotificationRecord>();
  const documents = new Map<string, SourceDocumentRecord>();
  const dates = new Map<string, RecruitmentDateRecord>();
  const auditLogs: AuditLogRecord[] = [];

  function recordAudit(
    actorId: string,
    entityType: string,
    entityId: string,
    action: string,
    beforeJson: unknown,
    afterJson: unknown,
  ) {
    auditLogs.unshift({
      id: randomUUID(),
      actorId,
      entityType,
      entityId,
      action,
      beforeJson: beforeJson as AuditLogRecord["beforeJson"],
      afterJson: afterJson as AuditLogRecord["afterJson"],
      occurredAt: new Date(),
    });
  }

  return {
    listOrganisations() {
      return Promise.resolve({
        items: Array.from(organisations.values()),
        nextCursor: null,
      });
    },
    createOrganisation(actorId, input) {
      const now = new Date();
      const org: OrganisationRecord = {
        id: randomUUID(),
        name: input.name,
        shortName: input.shortName ?? null,
        website: input.website ?? null,
        category: input.category ?? null,
        createdAt: now,
        updatedAt: now,
      };
      organisations.set(org.id, org);
      recordAudit(actorId, "organisation", org.id, "create", null, org);
      return Promise.resolve(org);
    },
    listExams() {
      return Promise.resolve({
        items: Array.from(exams.values()),
        nextCursor: null,
      });
    },
    createExam(actorId, input) {
      const now = new Date();
      const org = organisations.get(input.organisationId);
      const exam: ExamRecord = {
        id: randomUUID(),
        organisationId: input.organisationId,
        name: input.name,
        slug: input.slug,
        description: input.description ?? null,
        ...(org ? { organisation: org } : {}),
        createdAt: now,
        updatedAt: now,
      };
      exams.set(exam.id, exam);
      recordAudit(actorId, "exam", exam.id, "create", null, exam);
      return Promise.resolve(exam);
    },
    listNotifications() {
      return Promise.resolve({
        items: Array.from(notifications.values()),
        nextCursor: null,
      });
    },
    getNotificationById(id) {
      return Promise.resolve(notifications.get(id) ?? null);
    },
    createNotification(actorId, input) {
      const now = new Date();
      const id = randomUUID();
      const exam = exams.get(input.examId);
      const notif: NotificationRecord = {
        id,
        examId: input.examId,
        title: input.title,
        advtNumber: input.advtNumber ?? null,
        currentRevisionNumber: 1,
        createdAt: now,
        updatedAt: now,
        ...(exam ? { exam } : {}),
        revisions: [
          {
            id: randomUUID(),
            notificationId: id,
            revisionNumber: 1,
            title: input.title,
            advtNumber: input.advtNumber ?? null,
            vacancies: input.vacancies ?? null,
            summary: input.summary ?? null,
            rulesSummary: input.rulesSummary ?? null,
            isVerified: false,
            verifiedById: null,
            verifiedAt: null,
            createdById: actorId,
            evidenceDocumentId: null,
            evidencePage: null,
            evidenceQuote: null,
            createdAt: now,
          },
        ],
        sourceDocuments: [],
        dates: [],
      };
      notifications.set(id, notif);
      recordAudit(actorId, "notification", id, "create", null, {
        title: notif.title,
        currentRevisionNumber: 1,
      });
      return Promise.resolve(notif);
    },
    reviseNotification(actorId, notificationId, input) {
      const existing = notifications.get(notificationId);
      if (!existing) return Promise.resolve(null);
      const before = {
        title: existing.title,
        currentRevisionNumber: existing.currentRevisionNumber,
      };
      const nextRev = existing.currentRevisionNumber + 1;
      const now = new Date();
      existing.revisions.unshift({
        id: randomUUID(),
        notificationId,
        revisionNumber: nextRev,
        title: input.title,
        advtNumber: input.advtNumber ?? null,
        vacancies: input.vacancies ?? null,
        summary: input.summary ?? null,
        rulesSummary: input.rulesSummary ?? null,
        isVerified: false,
        verifiedById: null,
        verifiedAt: null,
        createdById: actorId,
        evidenceDocumentId: input.evidenceDocumentId ?? null,
        evidencePage: input.evidencePage ?? null,
        evidenceQuote: input.evidenceQuote ?? null,
        createdAt: now,
      });
      existing.title = input.title;
      existing.advtNumber = input.advtNumber ?? null;
      existing.currentRevisionNumber = nextRev;
      existing.updatedAt = now;
      recordAudit(actorId, "notification", notificationId, "revise", before, {
        title: existing.title,
        currentRevisionNumber: nextRev,
      });
      return Promise.resolve(existing);
    },
    verifyNotification(actorId, notificationId) {
      const existing = notifications.get(notificationId);
      if (!existing) return Promise.resolve(null);
      const rev = existing.revisions.find(
        (r) => r.revisionNumber === existing.currentRevisionNumber,
      );
      const before = {
        isVerified: rev?.isVerified ?? false,
        verifiedById: rev?.verifiedById ?? null,
      };
      const now = new Date();
      if (rev) {
        rev.isVerified = true;
        rev.verifiedById = actorId;
        rev.verifiedAt = now;
      }
      recordAudit(actorId, "notification", notificationId, "verify", before, {
        isVerified: true,
        verifiedById: actorId,
      });
      return Promise.resolve(existing);
    },
    addSourceDocument(actorId, notificationId, input) {
      const existing = notifications.get(notificationId);
      if (!existing) return Promise.resolve(null);
      const now = new Date();
      const doc: SourceDocumentRecord = {
        id: randomUUID(),
        notificationId,
        title: input.title,
        sourceUrl: input.sourceUrl,
        storagePath: input.storagePath ?? null,
        documentType: input.documentType,
        fetchedAt: now,
        checksumSha256: input.checksumSha256 ?? null,
        createdAt: now,
      };
      documents.set(doc.id, doc);
      existing.sourceDocuments.unshift(doc);
      recordAudit(actorId, "source_document", doc.id, "create", null, doc);
      return Promise.resolve(doc);
    },
    addRecruitmentDate(actorId, notificationId, input) {
      const existing = notifications.get(notificationId);
      if (!existing) return Promise.resolve(null);
      const now = new Date();
      const rec: RecruitmentDateRecord = {
        id: randomUUID(),
        notificationId,
        revisionNumber: existing.currentRevisionNumber,
        label: input.label,
        dateType: input.dateType,
        dateValue: input.dateValue
          ? new Date(`${input.dateValue}T00:00:00.000Z`)
          : null,
        status: input.status,
        source: input.source ?? null,
        sourceDocumentId: input.sourceDocumentId ?? null,
        evidencePage: input.evidencePage ?? null,
        evidenceQuote: input.evidenceQuote ?? null,
        fetchedAt: now,
        verifiedById: null,
        verifiedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      dates.set(rec.id, rec);
      existing.dates.push(rec);
      recordAudit(actorId, "recruitment_date", rec.id, "create", null, rec);
      return Promise.resolve(rec);
    },
    verifyRecruitmentDate(actorId, notificationId, dateId) {
      const existing = notifications.get(notificationId);
      const rec = dates.get(dateId);
      if (!existing || !rec || rec.notificationId !== notificationId) {
        return Promise.resolve(null);
      }
      const before = {
        verifiedById: rec.verifiedById,
        verifiedAt: rec.verifiedAt,
      };
      rec.verifiedById = actorId;
      rec.verifiedAt = new Date();
      recordAudit(actorId, "recruitment_date", dateId, "verify", before, {
        verifiedById: rec.verifiedById,
        verifiedAt: rec.verifiedAt,
      });
      return Promise.resolve(rec);
    },
    listAuditLogs() {
      return Promise.resolve({ items: auditLogs, nextCursor: null });
    },
  };
}

const adminId = randomUUID();
const userId = randomUUID();
const adminToken = "admin-token";
const userToken = "user-token";
const unconfirmedAdminToken = "unconfirmed-admin-token";

const tokens: Record<string, VerifiedToken> = {
  [adminToken]: {
    userId: adminId,
    emailVerified: true,
    isAnonymous: false,
    isAdmin: true,
  },
  [userToken]: {
    userId,
    emailVerified: true,
    isAnonymous: false,
    isAdmin: false,
  },
  [unconfirmedAdminToken]: {
    userId: adminId,
    emailVerified: false,
    isAnonymous: false,
    isAdmin: true,
  },
};

function setupApp() {
  const accounts = createFakeAccounts();
  const recruitment = createFakeRecruitment();
  const app = createApp({
    health: createStubHealth(),
    auth: createFakeVerifier(tokens),
    accounts: accounts.repository,
    recruitment,
    config: { corsOrigins: ["http://localhost:3000"], trustProxy: false },
  });
  return { app };
}

describe("Phase 2 recruitment data, revisions, documents, and audit log", () => {
  it("returns 401 for unauthenticated and 403 for non-admin/unconfirmed on every admin endpoint", async () => {
    const { app } = setupApp();
    const id = randomUUID();
    const dateId = randomUUID();

    const adminRequests = [
      () => request(app).post("/api/v1/admin/organisations").send({ name: "ISRO" }),
      () =>
        request(app)
          .post("/api/v1/admin/exams")
          .send({ organisationId: id, name: "SC", slug: "sc" }),
      () =>
        request(app)
          .post("/api/v1/admin/notifications")
          .send({ examId: id, title: "Notif" }),
      () =>
        request(app)
          .post(`/api/v1/admin/notifications/${id}/revisions`)
          .send({ title: "Rev 2" }),
      () => request(app).post(`/api/v1/admin/notifications/${id}/verify`),
      () =>
        request(app)
          .post(`/api/v1/admin/notifications/${id}/documents`)
          .send({
            title: "Doc",
            sourceUrl: "https://example.com/doc.pdf",
            documentType: "pdf",
          }),
      () =>
        request(app)
          .post(`/api/v1/admin/notifications/${id}/dates`)
          .send({ label: "Exam", dateType: "exam_date", status: "expected" }),
      () =>
        request(app).post(
          `/api/v1/admin/notifications/${id}/dates/${dateId}/verify`,
        ),
      () => request(app).get("/api/v1/admin/audit-logs"),
    ];

    const unauthResults = await Promise.all(adminRequests.map((fn) => fn()));
    for (const res of unauthResults) {
      expect(res.status).toBe(401);
    }

    const nonAdminResults = await Promise.all(
      adminRequests.map((fn) => fn().set("Authorization", `Bearer ${userToken}`)),
    );
    for (const res of nonAdminResults) {
      expect(res.status).toBe(403);
    }

    const unconfirmedResults = await Promise.all(
      adminRequests.map((fn) =>
        fn().set("Authorization", `Bearer ${unconfirmedAdminToken}`),
      ),
    );
    for (const res of unconfirmedResults) {
      expect(res.status).toBe(403);
    }
  });

  it("supports verified recruitment data, estimates, revisions, source docs, and audit logs", async () => {
    const { app } = setupApp();

    const orgRes = await request(app)
      .post("/api/v1/admin/organisations")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "ISRO", shortName: "ISRO", category: "central_govt" });
    expect(orgRes.status).toBe(201);
    const orgId = (orgRes.body as { organisation: { id: string } }).organisation
      .id;

    const examRes = await request(app)
      .post("/api/v1/admin/exams")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        organisationId: orgId,
        name: "ISRO Scientist/Engineer SC",
        slug: "isro-scientist-sc",
      });
    expect(examRes.status).toBe(201);
    const examId = (examRes.body as { exam: { id: string } }).exam.id;

    const notifRes = await request(app)
      .post("/api/v1/admin/notifications")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        examId,
        title: "ICRB Recruitment 2027",
        advtNumber: "ISRO:ICRB:01:2027",
        vacancies: 65,
      });
    expect(notifRes.status).toBe(201);
    const notif = NotificationResponseSchema.parse(notifRes.body).notification;

    // Verify revision 1
    const verifyRes = await request(app)
      .post(`/api/v1/admin/notifications/${notif.id}/verify`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(verifyRes.status).toBe(200);
    expect(
      NotificationResponseSchema.parse(verifyRes.body).notification.isVerified,
    ).toBe(true);

    // Editing a verified record creates revision 2 while keeping revision 1
    const reviseRes = await request(app)
      .post(`/api/v1/admin/notifications/${notif.id}/revisions`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        title: "ICRB Recruitment 2027 (Corrigendum)",
        advtNumber: "ISRO:ICRB:01:2027",
        vacancies: 72,
      });
    expect(reviseRes.status).toBe(201);
    const revised = NotificationResponseSchema.parse(reviseRes.body).notification;
    expect(revised.currentRevisionNumber).toBe(2);
    expect(revised.revisions).toHaveLength(2);
    expect(revised.revisions.find((r) => r.revisionNumber === 1)?.isVerified).toBe(
      true,
    );

    // Attach source document and link to confirmed date + add expected estimate date
    const docRes = await request(app)
      .post(`/api/v1/admin/notifications/${notif.id}/documents`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        title: "Official Advertisement PDF",
        sourceUrl: "https://www.isro.gov.in/icrb2027.pdf",
        documentType: "pdf",
      });
    expect(docRes.status).toBe(201);
    const docId = (docRes.body as { document: { id: string } }).document.id;

    const estDateRes = await request(app)
      .post(`/api/v1/admin/notifications/${notif.id}/dates`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        label: "Expected Exam Date",
        dateType: "exam_date",
        dateValue: "2027-04-10",
        status: "expected",
      });
    expect(estDateRes.status).toBe(201);

    const confDateRes = await request(app)
      .post(`/api/v1/admin/notifications/${notif.id}/dates`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        label: "Apply By",
        dateType: "application_end",
        dateValue: "2027-02-15",
        status: "confirmed",
        sourceDocumentId: docId,
      });
    expect(confDateRes.status).toBe(201);
    const confDateId = (confDateRes.body as { date: { id: string } }).date.id;

    const verifyDateRes = await request(app)
      .post(
        `/api/v1/admin/notifications/${notif.id}/dates/${confDateId}/verify`,
      )
      .set("Authorization", `Bearer ${adminToken}`);
    expect(verifyDateRes.status).toBe(200);

    // Public read returns expected labeled as estimate & confirmed with sourceDocumentId + verifiedBy
    const publicList = await request(app).get(
      "/api/v1/recruitment/notifications",
    );
    expect(publicList.status).toBe(200);
    expect(
      NotificationListResponseSchema.parse(publicList.body).items,
    ).toHaveLength(1);

    const publicDetail = await request(app).get(
      `/api/v1/recruitment/notifications/${notif.id}`,
    );
    expect(publicDetail.status).toBe(200);
    const detail = NotificationResponseSchema.parse(
      publicDetail.body,
    ).notification;

    const estDate = detail.dates.find((d) => d.status === "expected");
    expect(estDate?.isEstimate).toBe(true);
    expect(estDate?.displayLabel).toBe("Expected (Estimate)");

    const confDate = detail.dates.find((d) => d.status === "confirmed");
    expect(confDate?.sourceDocumentId).toBe(docId);
    expect(confDate?.verifiedBy).toBe(adminId);

    // Audit log records before/after values
    const auditRes = await request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    const logs = AuditLogListResponseSchema.parse(auditRes.body).items;
    const reviseLog = logs.find((l) => l.action === "revise");
    expect(reviseLog?.beforeJson).toBeTruthy();
    expect(reviseLog?.afterJson).toBeTruthy();
  });
});
