import { z } from "zod";
import { DateOnlySchema, UuidSchema } from "./common.js";
import { DateStatusSchema } from "./tracker.js";

export const REMINDER_INTERVAL_DAYS = [7, 3, 1] as const;

export const ReminderIntervalDaysSchema = z.union([
  z.literal(7),
  z.literal(3),
  z.literal(1),
]);

export const ReminderStatusSchema = z.enum([
  "pending",
  "sending",
  "sent",
  "failed",
  "cancelled",
]);

export const ReminderSchema = z
  .object({
    id: UuidSchema,
    examId: UuidSchema,
    notificationId: UuidSchema,
    notificationTitle: z.string().min(1).max(200),
    deadlineDate: DateOnlySchema,
    dateStatus: DateStatusSchema,
    intervalDays: ReminderIntervalDaysSchema,
    scheduledFor: DateOnlySchema,
    status: ReminderStatusSchema,
    sentAt: z.iso.datetime().nullable(),
    cancelledAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();

export const ReminderSubscriptionSchema = z
  .object({
    id: UuidSchema,
    examId: UuidSchema,
    recipientEmail: z.string().min(3).max(320),
    enabled: z.boolean(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    reminders: z.array(ReminderSchema),
  })
  .strict();

export const ReminderSubscriptionResponseSchema = z
  .object({
    subscription: ReminderSubscriptionSchema,
  })
  .strict();

export const ReminderSubscriptionStateResponseSchema = z
  .object({
    subscription: ReminderSubscriptionSchema.nullable(),
  })
  .strict();

export const ReminderSubscriptionListResponseSchema = z
  .object({
    items: z.array(ReminderSubscriptionSchema),
  })
  .strict();

const recipientEmailSchema = z
  .string()
  .trim()
  .max(320)
  .toLowerCase()
  .pipe(z.email());

export const UpdateReminderSubscriptionSchema = z
  .object({
    enabled: z.boolean(),
    recipientEmail: recipientEmailSchema,
  })
  .strict();

export type ReminderIntervalDays = z.infer<typeof ReminderIntervalDaysSchema>;
export type ReminderStatus = z.infer<typeof ReminderStatusSchema>;
export type Reminder = z.infer<typeof ReminderSchema>;
export type ReminderSubscription = z.infer<typeof ReminderSubscriptionSchema>;
export type ReminderSubscriptionResponse = z.infer<
  typeof ReminderSubscriptionResponseSchema
>;
export type ReminderSubscriptionStateResponse = z.infer<
  typeof ReminderSubscriptionStateResponseSchema
>;
export type ReminderSubscriptionListResponse = z.infer<
  typeof ReminderSubscriptionListResponseSchema
>;
export type UpdateReminderSubscription = z.infer<
  typeof UpdateReminderSubscriptionSchema
>;
