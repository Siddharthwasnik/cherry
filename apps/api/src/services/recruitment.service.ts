import {
  AuditLogListResponseSchema,
  ExamListResponseSchema,
  ExamSchema,
  NotificationListResponseSchema,
  NotificationResponseSchema,
  OrganisationListResponseSchema,
  OrganisationSchema,
  RecruitmentDateSchema,
  SourceDocumentSchema,
  type CreateExam,
  type CreateNotification,
  type CreateOrganisation,
  type CreateRecruitmentDate,
  type CreateSourceDocument,
  type PaginationQuery,
  type ReviseNotification,
} from "@cherry/shared";
import { notFoundError } from "../errors/api-error.js";
import type {
  ExamRecord,
  NotificationRecord,
  OrganisationRecord,
  RecruitmentDateRecord,
  RecruitmentRepository,
  SourceDocumentRecord,
} from "../repositories/recruitment.repository.js";

function formatDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function toOrganisation(record: OrganisationRecord) {
  return OrganisationSchema.parse({
    id: record.id,
    name: record.name,
    shortName: record.shortName,
    website: record.website,
    category: record.category,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
}

function toExam(record: ExamRecord) {
  return ExamSchema.parse({
    id: record.id,
    organisationId: record.organisationId,
    name: record.name,
    slug: record.slug,
    description: record.description,
    ...(record.organisation
      ? { organisation: toOrganisation(record.organisation) }
      : {}),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
}

function toSourceDocument(record: SourceDocumentRecord) {
  return SourceDocumentSchema.parse({
    id: record.id,
    notificationId: record.notificationId,
    title: record.title,
    sourceUrl: record.sourceUrl,
    storagePath: record.storagePath,
    documentType: record.documentType,
    fetchedAt: record.fetchedAt.toISOString(),
    checksumSha256: record.checksumSha256,
    createdAt: record.createdAt.toISOString(),
  });
}

function toRecruitmentDate(record: RecruitmentDateRecord) {
  const isEstimate = record.status === "expected";
  return RecruitmentDateSchema.parse({
    id: record.id,
    notificationId: record.notificationId,
    revisionNumber: record.revisionNumber,
    label: record.label,
    dateType: record.dateType,
    dateValue: formatDateOnly(record.dateValue),
    status: record.status,
    isEstimate,
    displayLabel: isEstimate ? "Expected (Estimate)" : record.status,
    source: record.source,
    sourceDocumentId: record.sourceDocumentId,
    evidencePage: record.evidencePage,
    evidenceQuote: record.evidenceQuote,
    fetchedAt: record.fetchedAt.toISOString(),
    verifiedBy: record.verifiedById,
    verifiedAt: record.verifiedAt ? record.verifiedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
}

function pickNextDate(dates: readonly RecruitmentDateRecord[]) {
  if (dates.length === 0) return null;
  const sorted = dates
    .slice()
    .sort((a, b) =>
      (formatDateOnly(a.dateValue) ?? "9999-12-31").localeCompare(
        formatDateOnly(b.dateValue) ?? "9999-12-31",
      ),
    );
  return toRecruitmentDate(sorted[0]!);
}

function toNotificationSummary(record: NotificationRecord) {
  const currentRev = record.revisions.find(
    (r) => r.revisionNumber === record.currentRevisionNumber,
  );
  return {
    id: record.id,
    examId: record.examId,
    ...(record.exam ? { examName: record.exam.name } : {}),
    ...(record.exam?.organisation
      ? { organisationName: record.exam.organisation.name }
      : {}),
    title: record.title,
    advtNumber: record.advtNumber,
    currentRevisionNumber: record.currentRevisionNumber,
    isVerified: currentRev?.isVerified ?? false,
    verifiedBy: currentRev?.verifiedById ?? null,
    verifiedAt: currentRev?.verifiedAt
      ? currentRev.verifiedAt.toISOString()
      : null,
    nextDate: pickNextDate(record.dates),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toNotificationDetail(record: NotificationRecord) {
  return {
    ...toNotificationSummary(record),
    revisions: record.revisions.map((r) => ({
      id: r.id,
      notificationId: r.notificationId,
      revisionNumber: r.revisionNumber,
      title: r.title,
      advtNumber: r.advtNumber,
      vacancies: r.vacancies,
      summary: r.summary,
      rulesSummary: r.rulesSummary,
      isVerified: r.isVerified,
      verifiedBy: r.verifiedById,
      verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
      createdBy: r.createdById,
      evidenceDocumentId: r.evidenceDocumentId,
      evidencePage: r.evidencePage,
      evidenceQuote: r.evidenceQuote,
      createdAt: r.createdAt.toISOString(),
    })),
    sourceDocuments: record.sourceDocuments.map(toSourceDocument),
    dates: record.dates.map(toRecruitmentDate),
  };
}

export async function listOrganisations(
  repo: RecruitmentRepository,
  query: PaginationQuery,
) {
  const { items, nextCursor } = await repo.listOrganisations(query);
  return OrganisationListResponseSchema.parse({
    items: items.map(toOrganisation),
    nextCursor,
  });
}

export async function createOrganisation(
  repo: RecruitmentRepository,
  actorId: string,
  input: CreateOrganisation,
) {
  const created = await repo.createOrganisation(actorId, input);
  return { organisation: toOrganisation(created) };
}

export async function listExams(
  repo: RecruitmentRepository,
  query: PaginationQuery,
) {
  const { items, nextCursor } = await repo.listExams(query);
  return ExamListResponseSchema.parse({
    items: items.map(toExam),
    nextCursor,
  });
}

export async function createExam(
  repo: RecruitmentRepository,
  actorId: string,
  input: CreateExam,
) {
  const created = await repo.createExam(actorId, input);
  return { exam: toExam(created) };
}

export async function listNotifications(
  repo: RecruitmentRepository,
  query: PaginationQuery,
) {
  const { items, nextCursor } = await repo.listNotifications(query);
  return NotificationListResponseSchema.parse({
    items: items.map(toNotificationSummary),
    nextCursor,
  });
}

export async function getNotification(
  repo: RecruitmentRepository,
  notificationId: string,
) {
  const found = await repo.getNotificationById(notificationId);
  if (!found) {
    throw notFoundError("Notification not found");
  }
  return NotificationResponseSchema.parse({
    notification: toNotificationDetail(found),
  });
}

export async function createNotification(
  repo: RecruitmentRepository,
  actorId: string,
  input: CreateNotification,
) {
  const created = await repo.createNotification(actorId, input);
  return NotificationResponseSchema.parse({
    notification: toNotificationDetail(created),
  });
}

export async function reviseNotification(
  repo: RecruitmentRepository,
  actorId: string,
  notificationId: string,
  input: ReviseNotification,
) {
  const updated = await repo.reviseNotification(actorId, notificationId, input);
  if (!updated) {
    throw notFoundError("Notification not found");
  }
  return NotificationResponseSchema.parse({
    notification: toNotificationDetail(updated),
  });
}

export async function verifyNotification(
  repo: RecruitmentRepository,
  actorId: string,
  notificationId: string,
) {
  const updated = await repo.verifyNotification(actorId, notificationId);
  if (!updated) {
    throw notFoundError("Notification not found");
  }
  return NotificationResponseSchema.parse({
    notification: toNotificationDetail(updated),
  });
}

export async function addSourceDocument(
  repo: RecruitmentRepository,
  actorId: string,
  notificationId: string,
  input: CreateSourceDocument,
) {
  const doc = await repo.addSourceDocument(actorId, notificationId, input);
  if (!doc) {
    throw notFoundError("Notification not found");
  }
  return { document: toSourceDocument(doc) };
}

export async function addRecruitmentDate(
  repo: RecruitmentRepository,
  actorId: string,
  notificationId: string,
  input: CreateRecruitmentDate,
) {
  const date = await repo.addRecruitmentDate(actorId, notificationId, input);
  if (!date) {
    throw notFoundError("Notification not found");
  }
  return { date: toRecruitmentDate(date) };
}

export async function verifyRecruitmentDate(
  repo: RecruitmentRepository,
  actorId: string,
  notificationId: string,
  dateId: string,
) {
  const date = await repo.verifyRecruitmentDate(
    actorId,
    notificationId,
    dateId,
  );
  if (!date) {
    throw notFoundError("Recruitment date not found");
  }
  return { date: toRecruitmentDate(date) };
}

export async function listAuditLogs(
  repo: RecruitmentRepository,
  query: PaginationQuery,
) {
  const { items, nextCursor } = await repo.listAuditLogs(query);
  return AuditLogListResponseSchema.parse({
    items: items.map((item) => ({
      id: item.id,
      actorId: item.actorId,
      entityType: item.entityType,
      entityId: item.entityId,
      action: item.action,
      beforeJson: item.beforeJson,
      afterJson: item.afterJson,
      occurredAt: item.occurredAt.toISOString(),
    })),
    nextCursor,
  });
}
