import { z } from "zod";

export const DPDP_CONSENT_VERSION = "2026-12-19";

export const ConsentActionSchema = z.enum(["granted", "withdrawn"]);

export const ConsentEventSchema = z
  .object({
    id: z.uuid(),
    version: z.string().min(1).max(32),
    action: ConsentActionSchema,
    occurredAt: z.iso.datetime(),
  })
  .strict();

export const ConsentCreateSchema = z
  .object({
    version: z.string().min(1).max(32),
    accepted: z.literal(true),
  })
  .strict();

export const ConsentStateSchema = z
  .object({
    requiredVersion: z.string().min(1).max(32),
    accepted: z.boolean(),
    latest: ConsentEventSchema.nullable(),
  })
  .strict();

export const UserSummarySchema = z
  .object({
    id: z.uuid(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const MeResponseSchema = z
  .object({
    user: UserSummarySchema,
    consent: ConsentStateSchema,
  })
  .strict();

export const WithdrawConsentResponseSchema = z
  .object({
    consent: ConsentStateSchema,
  })
  .strict();

export const DeleteAccountSchema = z
  .object({
    confirmation: z.literal("DELETE"),
  })
  .strict();

export type ConsentAction = z.infer<typeof ConsentActionSchema>;
export type ConsentEvent = z.infer<typeof ConsentEventSchema>;
export type ConsentCreate = z.infer<typeof ConsentCreateSchema>;
export type ConsentState = z.infer<typeof ConsentStateSchema>;
export type UserSummary = z.infer<typeof UserSummarySchema>;
export type MeResponse = z.infer<typeof MeResponseSchema>;
export type WithdrawConsentResponse = z.infer<
  typeof WithdrawConsentResponseSchema
>;
export type DeleteAccount = z.infer<typeof DeleteAccountSchema>;
