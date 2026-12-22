import type {
  CreateExam,
  CreateNotification,
  CreateOrganisation,
  CreateRecruitmentDate,
  CreateSourceDocument,
  DateStatus,
  ExamDateType,
  PaginationQuery,
  ReviseNotification,
} from "@cherry/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";

export interface OrganisationRecord {
  id: string;
  name: string;
  shortName: string | null;
  website: string | null;
  category: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExamRecord {
  id: string;
  organisationId: string;
  name: string;
  slug: string;
  description: string | null;
  organisation?: OrganisationRecord;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationRevisionRecord {
  id: string;
  notificationId: string;
  revisionNumber: number;
  title: string;
  advtNumber: string | null;
  vacancies: number | null;
  summary: string | null;
  rulesSummary: string | null;
  isVerified: boolean;
  verifiedById: string | null;
  verifiedAt: Date | null;
  createdById: string;
  evidenceDocumentId: string | null;
  evidencePage: number | null;
  evidenceQuote: string | null;
  createdAt: Date;
}

export interface SourceDocumentRecord {
  id: string;
  notificationId: string;
  title: string;
  sourceUrl: string;
  storagePath: string | null;
  documentType: string;
  fetchedAt: Date;
  checksumSha256: string | null;
  createdAt: Date;
}

export interface RecruitmentDateRecord {
  id: string;
  notificationId: string;
  revisionNumber: number;
  label: string;
  dateType: ExamDateType;
  dateValue: Date | null;
  status: DateStatus;
  source: string | null;
  sourceDocumentId: string | null;
  evidencePage: number | null;
  evidenceQuote: string | null;
  fetchedAt: Date;
  verifiedById: string | null;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationRecord {
  id: string;
  examId: string;
  title: string;
  advtNumber: string | null;
  currentRevisionNumber: number;
  createdAt: Date;
  updatedAt: Date;
  exam?: ExamRecord;
  revisions: NotificationRevisionRecord[];
  sourceDocuments: SourceDocumentRecord[];
  dates: RecruitmentDateRecord[];
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  entityType: string;
  entityId: string;
  action: string;
  beforeJson: Prisma.JsonValue | null;
  afterJson: Prisma.JsonValue | null;
  occurredAt: Date;
}

export interface RecruitmentRepository {
  listOrganisations(
    query: PaginationQuery,
  ): Promise<{ items: OrganisationRecord[]; nextCursor: string | null }>;
  createOrganisation(
    actorId: string,
    input: CreateOrganisation,
  ): Promise<OrganisationRecord>;

  listExams(
    query: PaginationQuery,
  ): Promise<{ items: ExamRecord[]; nextCursor: string | null }>;
  createExam(actorId: string, input: CreateExam): Promise<ExamRecord>;

  listNotifications(
    query: PaginationQuery,
  ): Promise<{ items: NotificationRecord[]; nextCursor: string | null }>;
  getNotificationById(id: string): Promise<NotificationRecord | null>;
  createNotification(
    actorId: string,
    input: CreateNotification,
  ): Promise<NotificationRecord>;
  reviseNotification(
    actorId: string,
    notificationId: string,
    input: ReviseNotification,
  ): Promise<NotificationRecord | null>;
  verifyNotification(
    actorId: string,
    notificationId: string,
  ): Promise<NotificationRecord | null>;

  addSourceDocument(
    actorId: string,
    notificationId: string,
    input: CreateSourceDocument,
  ): Promise<SourceDocumentRecord | null>;

  addRecruitmentDate(
    actorId: string,
    notificationId: string,
    input: CreateRecruitmentDate,
  ): Promise<RecruitmentDateRecord | null>;
  verifyRecruitmentDate(
    actorId: string,
    notificationId: string,
    dateId: string,
  ): Promise<RecruitmentDateRecord | null>;

  listAuditLogs(
    query: PaginationQuery,
  ): Promise<{ items: AuditLogRecord[]; nextCursor: string | null }>;
}

const notificationInclude: Prisma.NotificationInclude = {
  exam: { include: { organisation: true } },
  revisions: { orderBy: { revisionNumber: "desc" } },
  sourceDocuments: { orderBy: { creationAt: "desc" } },
  dates: { orderBy: [{ dateValue: "asc" }, { id: "asc" }] },
};

function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  return new Date(`${value}T00:00:00.000Z`);
}

function toSourceDocumentRecord(row: {
  id: string;
  notificationId: string;
  title: string;
  sourceUrl: string;
  storagePath: string | null;
  documentType: string;
  fetchedAt: Date;
  checksumSha256: string | null;
  creationAt: Date;
}): SourceDocumentRecord {
  return {
    id: row.id,
    notificationId: row.notificationId,
    title: row.title,
    sourceUrl: row.sourceUrl,
    storagePath: row.storagePath,
    documentType: row.documentType,
    fetchedAt: row.fetchedAt,
    checksumSha256: row.checksumSha256,
    createdAt: row.creationAt,
  };
}

function toJsonSnapshot(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export function createPrismaRecruitmentRepository(
  prisma: PrismaClient,
): RecruitmentRepository {
  async function ensureActorUser(
    tx: Prisma.TransactionClient,
    actorId: string,
  ): Promise<void> {
    await tx.user.upsert({
      where: { id: actorId },
      create: { id: actorId },
      update: {},
    });
  }

  async function listOrganisations(query: PaginationQuery) {
    const rows = await prisma.organisation.findMany({
      orderBy: { id: "desc" },
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
  }

  async function createOrganisation(
    actorId: string,
    input: CreateOrganisation,
  ): Promise<OrganisationRecord> {
    return prisma.$transaction(async (tx) => {
      await ensureActorUser(tx, actorId);
      const created = await tx.organisation.create({
        data: {
          name: input.name,
          shortName: input.shortName ?? null,
          website: input.website ?? null,
          category: input.category ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "organisation",
          entityId: created.id,
          action: "create",
          beforeJson: Prisma.JsonNull,
          afterJson: toJsonSnapshot(created),
        },
      });
      return created;
    });
  }

  async function listExams(query: PaginationQuery) {
    const rows = await prisma.exam.findMany({
      include: { organisation: true },
      orderBy: { id: "desc" },
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
  }

  async function createExam(
    actorId: string,
    input: CreateExam,
  ): Promise<ExamRecord> {
    return prisma.$transaction(async (tx) => {
      await ensureActorUser(tx, actorId);
      const created = await tx.exam.create({
        data: {
          organisationId: input.organisationId,
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
        },
        include: { organisation: true },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "exam",
          entityId: created.id,
          action: "create",
          beforeJson: Prisma.JsonNull,
          afterJson: toJsonSnapshot(created),
        },
      });
      return created;
    });
  }

  async function listNotifications(query: PaginationQuery) {
    const rows = await prisma.notification.findMany({
      include: notificationInclude,
      orderBy: { id: "desc" },
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      items: items as unknown as NotificationRecord[],
      nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
    };
  }

  async function getNotificationById(
    id: string,
  ): Promise<NotificationRecord | null> {
    const found = await prisma.notification.findUnique({
      where: { id },
      include: notificationInclude,
    });
    if (!found) {
      return null;
    }
    return {
      ...found,
      sourceDocuments: found.sourceDocuments.map(toSourceDocumentRecord),
    };
  }

  async function createNotification(
    actorId: string,
    input: CreateNotification,
  ): Promise<NotificationRecord> {
    return prisma.$transaction(async (tx) => {
      await ensureActorUser(tx, actorId);
      const notification = await tx.notification.create({
        data: {
          examId: input.examId,
          title: input.title,
          advtNumber: input.advtNumber ?? null,
          currentRevisionNumber: 1,
        },
      });

      await tx.notificationRevision.create({
        data: {
          notificationId: notification.id,
          revisionNumber: 1,
          title: input.title,
          advtNumber: input.advtNumber ?? null,
          vacancies: input.vacancies ?? null,
          summary: input.summary ?? null,
          rulesSummary: input.rulesSummary ?? null,
          isVerified: false,
          createdById: actorId,
        },
      });

      const full = await tx.notification.findUniqueOrThrow({
        where: { id: notification.id },
        include: notificationInclude,
      });

      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "notification",
          entityId: notification.id,
          action: "create",
          beforeJson: Prisma.JsonNull,
          afterJson: toJsonSnapshot({
            title: full.title,
            advtNumber: full.advtNumber,
            currentRevisionNumber: full.currentRevisionNumber,
          }),
        },
      });

      return full as unknown as NotificationRecord;
    });
  }

  async function reviseNotification(
    actorId: string,
    notificationId: string,
    input: ReviseNotification,
  ): Promise<NotificationRecord | null> {
    return prisma.$transaction(async (tx) => {
      await ensureActorUser(tx, actorId);
      const existing = await tx.notification.findUnique({
        where: { id: notificationId },
        include: { revisions: { orderBy: { revisionNumber: "desc" }, take: 1 } },
      });
      if (!existing) {
        return null;
      }

      const nextRev = existing.currentRevisionNumber + 1;

      await tx.notificationRevision.create({
        data: {
          notificationId,
          revisionNumber: nextRev,
          title: input.title,
          advtNumber: input.advtNumber ?? null,
          vacancies: input.vacancies ?? null,
          summary: input.summary ?? null,
          rulesSummary: input.rulesSummary ?? null,
          isVerified: false,
          createdById: actorId,
          evidenceDocumentId: input.evidenceDocumentId ?? null,
          evidencePage: input.evidencePage ?? null,
          evidenceQuote: input.evidenceQuote ?? null,
        },
      });

      const updated = await tx.notification.update({
        where: { id: notificationId },
        data: {
          title: input.title,
          advtNumber: input.advtNumber ?? null,
          currentRevisionNumber: nextRev,
        },
        include: notificationInclude,
      });

      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "notification",
          entityId: notificationId,
          action: "revise",
          beforeJson: toJsonSnapshot({
            title: existing.title,
            advtNumber: existing.advtNumber,
            currentRevisionNumber: existing.currentRevisionNumber,
          }),
          afterJson: toJsonSnapshot({
            title: updated.title,
            advtNumber: updated.advtNumber,
            currentRevisionNumber: updated.currentRevisionNumber,
          }),
        },
      });

      return updated as unknown as NotificationRecord;
    });
  }

  async function verifyNotification(
    actorId: string,
    notificationId: string,
  ): Promise<NotificationRecord | null> {
    return prisma.$transaction(async (tx) => {
      await ensureActorUser(tx, actorId);
      const existing = await tx.notification.findUnique({
        where: { id: notificationId },
        include: { revisions: true },
      });
      if (!existing) {
        return null;
      }

      const currentRev = existing.revisions.find(
        (r) => r.revisionNumber === existing.currentRevisionNumber,
      );
      const now = new Date();

      await tx.notificationRevision.updateMany({
        where: {
          notificationId,
          revisionNumber: existing.currentRevisionNumber,
        },
        data: {
          isVerified: true,
          verifiedById: actorId,
          verifiedAt: now,
        },
      });

      const updated = await tx.notification.findUniqueOrThrow({
        where: { id: notificationId },
        include: notificationInclude,
      });

      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "notification",
          entityId: notificationId,
          action: "verify",
          beforeJson: toJsonSnapshot({
            isVerified: currentRev?.isVerified ?? false,
            verifiedById: currentRev?.verifiedById ?? null,
            currentRevisionNumber: existing.currentRevisionNumber,
          }),
          afterJson: toJsonSnapshot({
            isVerified: true,
            verifiedById: actorId,
            currentRevisionNumber: existing.currentRevisionNumber,
          }),
        },
      });

      return updated as unknown as NotificationRecord;
    });
  }

  async function addSourceDocument(
    actorId: string,
    notificationId: string,
    input: CreateSourceDocument,
  ): Promise<SourceDocumentRecord | null> {
    return prisma.$transaction(async (tx) => {
      await ensureActorUser(tx, actorId);
      const existing = await tx.notification.findUnique({
        where: { id: notificationId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }

      const doc = await tx.sourceDocument.create({
        data: {
          notificationId,
          title: input.title,
          sourceUrl: input.sourceUrl,
          storagePath: input.storagePath ?? null,
          documentType: input.documentType,
          checksumSha256: input.checksumSha256 ?? null,
          extractionStatus: "pending",
          extractionModel: "gemini-3.5-flash-lite",
          extractionVersion: "extraction-v1",
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "source_document",
          entityId: doc.id,
          action: "create",
          beforeJson: Prisma.JsonNull,
          afterJson: toJsonSnapshot(doc),
        },
      });

      return toSourceDocumentRecord(doc);
    });
  }

  async function addRecruitmentDate(
    actorId: string,
    notificationId: string,
    input: CreateRecruitmentDate,
  ): Promise<RecruitmentDateRecord | null> {
    return prisma.$transaction(async (tx) => {
      await ensureActorUser(tx, actorId);
      const notification = await tx.notification.findUnique({
        where: { id: notificationId },
        select: { id: true, currentRevisionNumber: true },
      });
      if (!notification) {
        return null;
      }

      const dateRecord = await tx.recruitmentDate.create({
        data: {
          notificationId,
          revisionNumber: notification.currentRevisionNumber,
          label: input.label,
          dateType: input.dateType,
          dateValue: parseDateOnly(input.dateValue),
          status: input.status,
          source: input.source ?? null,
          sourceDocumentId: input.sourceDocumentId ?? null,
          evidencePage: input.evidencePage ?? null,
          evidenceQuote: input.evidenceQuote ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "recruitment_date",
          entityId: dateRecord.id,
          action: "create",
          beforeJson: Prisma.JsonNull,
          afterJson: toJsonSnapshot(dateRecord),
        },
      });

      return dateRecord;
    });
  }

  async function verifyRecruitmentDate(
    actorId: string,
    notificationId: string,
    dateId: string,
  ): Promise<RecruitmentDateRecord | null> {
    return prisma.$transaction(async (tx) => {
      await ensureActorUser(tx, actorId);
      const existing = await tx.recruitmentDate.findFirst({
        where: { id: dateId, notificationId },
      });
      if (!existing) {
        return null;
      }

      const updated = await tx.recruitmentDate.update({
        where: { id: dateId },
        data: {
          verifiedById: actorId,
          verifiedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "recruitment_date",
          entityId: dateId,
          action: "verify",
          beforeJson: toJsonSnapshot({
            verifiedById: existing.verifiedById,
            verifiedAt: existing.verifiedAt,
          }),
          afterJson: toJsonSnapshot({
            verifiedById: updated.verifiedById,
            verifiedAt: updated.verifiedAt,
          }),
        },
      });

      return updated;
    });
  }

  async function listAuditLogs(query: PaginationQuery) {
    const rows = await prisma.auditLog.findMany({
      orderBy: { id: "desc" },
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
  }

  return {
    listOrganisations,
    createOrganisation,
    listExams,
    createExam,
    listNotifications,
    getNotificationById,
    createNotification,
    reviseNotification,
    verifyNotification,
    addSourceDocument,
    addRecruitmentDate,
    verifyRecruitmentDate,
    listAuditLogs,
  };
}
