import { z } from "zod";
import { ConsentEventSchema } from "./consents.js";
import { CandidateProfileSchema } from "./profile.js";
import { ReminderSubscriptionSchema } from "./reminders.js";
import { TrackedExamDetailSchema } from "./tracker.js";

export const DataExportSchema = z
  .object({
    formatVersion: z.literal("1"),
    exportedAt: z.iso.datetime(),
    user: z
      .object({
        id: z.uuid(),
        email: z.string().nullable(),
      })
      .strict(),
    consents: z.array(ConsentEventSchema),
    profile: CandidateProfileSchema.nullable(),
    trackedExams: z.array(TrackedExamDetailSchema),
    reminderSubscriptions: z.array(ReminderSubscriptionSchema),
  })
  .strict();

export type DataExport = z.infer<typeof DataExportSchema>;
