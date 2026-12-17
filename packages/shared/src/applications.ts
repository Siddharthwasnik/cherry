import { z } from "zod";
import { nullableDateOnlySchema } from "./dates";
import { applicationStatusSchema, documentStatusSchema } from "./enums";

const feeAmountSchema = z.number().int().min(0).max(10_000_000).nullable().optional();
const referenceNumberSchema = z.string().trim().max(100).nullable().optional();
const notesSchema = z.string().max(4000).nullable().optional();

export const createApplicationSchema = z
  .object({
    opportunityId: z.string().trim().min(1).max(64),
    status: applicationStatusSchema.optional(),
    feePaid: z.boolean().optional(),
    feeAmount: feeAmountSchema,
    referenceNumber: referenceNumberSchema,
    appliedAt: nullableDateOnlySchema.optional(),
    notes: notesSchema,
  })
  .strict();

export const updateApplicationSchema = z
  .object({
    status: applicationStatusSchema.optional(),
    feePaid: z.boolean().optional(),
    feeAmount: feeAmountSchema,
    referenceNumber: referenceNumberSchema,
    appliedAt: nullableDateOnlySchema.optional(),
    notes: notesSchema,
  })
  .strict();

export const createApplicationDocumentSchema = z
  .object({
    label: z.string().trim().min(1).max(120),
  })
  .strict();

export const updateApplicationDocumentSchema = z
  .object({
    label: z.string().trim().min(1).max(120).optional(),
    status: documentStatusSchema.optional(),
  })
  .strict();

export const uploadUrlRequestSchema = z
  .object({
    contentType: z
      .enum(["application/pdf", "image/jpeg", "image/png", "image/webp"])
      .default("application/pdf"),
    sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024).optional(),
  })
  .strict();

export const applicationListQuerySchema = z
  .object({
    status: applicationStatusSchema.optional(),
  })
  .strict();

export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;
export type ApplicationListQuery = z.infer<typeof applicationListQuerySchema>;
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;
export type CreateApplicationDocumentInput = z.infer<
  typeof createApplicationDocumentSchema
>;
export type UpdateApplicationDocumentInput = z.infer<
  typeof updateApplicationDocumentSchema
>;
export type UploadUrlRequestInput = z.infer<typeof uploadUrlRequestSchema>;
