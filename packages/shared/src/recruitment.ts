import { z } from "zod";
import { DateOnlySchema, UuidSchema } from "./common.js";
import { DateStatusSchema, ExamDateTypeSchema } from "./tracker.js";

export const PaginationQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: UuidSchema.optional(),
  })
  .strict();

export const OrganisationSchema = z
  .object({
    id: UuidSchema,
    name: z.string().min(1).max(120),
    shortName: z.string().min(1).max(40).nullable(),
    website: z.string().max(500).nullable(),
    category: z.string().max(60).nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const CreateOrganisationSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    shortName: z.string().trim().min(1).max(40).nullable().optional(),
    website: z.string().trim().url().max(500).nullable().optional(),
    category: z.string().trim().min(1).max(60).nullable().optional(),
  })
  .strict();

export const OrganisationListResponseSchema = z
  .object({
    items: z.array(OrganisationSchema),
    nextCursor: UuidSchema.nullable(),
  })
  .strict();

export const ExamSchema = z
  .object({
    id: UuidSchema,
    organisationId: UuidSchema,
    name: z.string().min(1).max(160),
    slug: z.string().min(1).max(160),
    description: z.string().max(2000).nullable(),
    organisation: OrganisationSchema.optional(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const CreateExamSchema = z
  .object({
    organisationId: UuidSchema,
    name: z.string().trim().min(1).max(160),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(160)
      .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens"),
    description: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const ExamListResponseSchema = z
  .object({
    items: z.array(ExamSchema),
    nextCursor: UuidSchema.nullable(),
  })
  .strict();

export const SourceDocumentTypeSchema = z.enum([
  "pdf",
  "webpage",
  "corrigendum",
]);

export const SourceDocumentSchema = z
  .object({
    id: UuidSchema,
    notificationId: UuidSchema,
    title: z.string().min(1).max(200),
    sourceUrl: z.string().min(1).max(1000),
    storagePath: z.string().max(500).nullable().optional(),
    documentType: SourceDocumentTypeSchema,
    fetchedAt: z.iso.datetime(),
    checksumSha256: z.string().max(64).nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();

export const CreateSourceDocumentSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    sourceUrl: z.string().trim().url().max(1000),
    storagePath: z.string().trim().min(1).max(500).nullable().optional(),
    documentType: SourceDocumentTypeSchema,
    checksumSha256: z
      .string()
      .trim()
      .regex(/^[a-fA-F0-9]{64}$/)
      .nullable()
      .optional(),
  })
  .strict();

export const RecruitmentDateSchema = z
  .object({
    id: UuidSchema,
    notificationId: UuidSchema,
    revisionNumber: z.number().int().min(1),
    label: z.string().min(1).max(100),
    dateType: ExamDateTypeSchema,
    dateValue: DateOnlySchema.nullable(),
    status: DateStatusSchema,
    isEstimate: z.boolean(),
    displayLabel: z.string(),
    source: z.string().max(500).nullable(),
    sourceDocumentId: UuidSchema.nullable(),
    evidencePage: z.number().int().min(1).nullable().optional(),
    evidenceQuote: z.string().max(1000).nullable().optional(),
    fetchedAt: z.iso.datetime(),
    verifiedBy: z.string().max(120).nullable(),
    verifiedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const CreateRecruitmentDateSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    dateType: ExamDateTypeSchema,
    dateValue: DateOnlySchema.nullable().optional(),
    status: DateStatusSchema.default("expected"),
    source: z.string().trim().min(1).max(500).nullable().optional(),
    sourceDocumentId: UuidSchema.nullable().optional(),
    evidencePage: z.number().int().min(1).nullable().optional(),
    evidenceQuote: z.string().trim().max(1000).nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.status !== "expected" &&
      !value.source &&
      !value.sourceDocumentId
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["source"],
        message:
          "A source URL/note or linked source document is required unless status is expected",
      });
    }
    if (
      (value.status === "confirmed" || value.status === "revised") &&
      !value.dateValue
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["dateValue"],
        message: "A date value is required for confirmed or revised dates",
      });
    }
  });

export const NotificationRevisionSchema = z
  .object({
    id: UuidSchema,
    notificationId: UuidSchema,
    revisionNumber: z.number().int().min(1),
    title: z.string().min(1).max(200),
    advtNumber: z.string().max(80).nullable(),
    vacancies: z.number().int().min(0).nullable(),
    summary: z.string().max(4000).nullable(),
    rulesSummary: z.string().max(4000).nullable(),
    isVerified: z.boolean(),
    verifiedBy: z.string().max(120).nullable(),
    verifiedAt: z.iso.datetime().nullable(),
    createdBy: z.string().max(120),
    evidenceDocumentId: UuidSchema.nullable().optional(),
    evidencePage: z.number().int().min(1).nullable().optional(),
    evidenceQuote: z.string().max(1000).nullable().optional(),
    createdAt: z.iso.datetime(),
  })
  .strict();

export const NotificationSummarySchema = z
  .object({
    id: UuidSchema,
    examId: UuidSchema,
    examName: z.string().optional(),
    organisationName: z.string().optional(),
    title: z.string().min(1).max(200),
    advtNumber: z.string().max(80).nullable(),
    currentRevisionNumber: z.number().int().min(1),
    isVerified: z.boolean(),
    verifiedBy: z.string().max(120).nullable(),
    verifiedAt: z.iso.datetime().nullable(),
    nextDate: RecruitmentDateSchema.nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const NotificationDetailSchema = NotificationSummarySchema.extend({
  revisions: z.array(NotificationRevisionSchema),
  sourceDocuments: z.array(SourceDocumentSchema),
  dates: z.array(RecruitmentDateSchema),
}).strict();

export const CreateNotificationSchema = z
  .object({
    examId: UuidSchema,
    title: z.string().trim().min(1).max(200),
    advtNumber: z.string().trim().min(1).max(80).nullable().optional(),
    vacancies: z.number().int().min(0).nullable().optional(),
    summary: z.string().trim().max(4000).nullable().optional(),
    rulesSummary: z.string().trim().max(4000).nullable().optional(),
  })
  .strict();

export const ReviseNotificationSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    advtNumber: z.string().trim().min(1).max(80).nullable().optional(),
    vacancies: z.number().int().min(0).nullable().optional(),
    summary: z.string().trim().max(4000).nullable().optional(),
    rulesSummary: z.string().trim().max(4000).nullable().optional(),
    evidenceDocumentId: UuidSchema.nullable().optional(),
    evidencePage: z.number().int().min(1).nullable().optional(),
    evidenceQuote: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const NotificationListResponseSchema = z
  .object({
    items: z.array(NotificationSummarySchema),
    nextCursor: UuidSchema.nullable(),
  })
  .strict();

export const NotificationResponseSchema = z
  .object({
    notification: NotificationDetailSchema,
  })
  .strict();

export const AuditLogSchema = z
  .object({
    id: UuidSchema,
    actorId: z.string().max(120),
    entityType: z.string().max(60),
    entityId: z.string().max(120),
    action: z.string().max(40),
    beforeJson: z.unknown().nullable(),
    afterJson: z.unknown().nullable(),
    occurredAt: z.iso.datetime(),
  })
  .strict();

export const AuditLogListResponseSchema = z
  .object({
    items: z.array(AuditLogSchema),
    nextCursor: UuidSchema.nullable(),
  })
  .strict();

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;
export type Organisation = z.infer<typeof OrganisationSchema>;
export type CreateOrganisation = z.infer<typeof CreateOrganisationSchema>;
export type Exam = z.infer<typeof ExamSchema>;
export type CreateExam = z.infer<typeof CreateExamSchema>;
export type SourceDocumentType = z.infer<typeof SourceDocumentTypeSchema>;
export type SourceDocument = z.infer<typeof SourceDocumentSchema>;
export type CreateSourceDocument = z.infer<typeof CreateSourceDocumentSchema>;
export type RecruitmentDate = z.infer<typeof RecruitmentDateSchema>;
export type CreateRecruitmentDate = z.infer<typeof CreateRecruitmentDateSchema>;
export type NotificationRevision = z.infer<typeof NotificationRevisionSchema>;
export type NotificationSummary = z.infer<typeof NotificationSummarySchema>;
export type NotificationDetail = z.infer<typeof NotificationDetailSchema>;
export type CreateNotification = z.infer<typeof CreateNotificationSchema>;
export type ReviseNotification = z.infer<typeof ReviseNotificationSchema>;
export type AuditLogEntry = z.infer<typeof AuditLogSchema>;
