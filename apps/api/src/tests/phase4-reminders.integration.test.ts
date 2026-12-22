import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../lib/prisma.js";
import { createPrismaAccountRepository } from "../repositories/account.repository.js";
import { createPrismaRecruitmentRepository } from "../repositories/recruitment.repository.js";
import { createPrismaReminderRepository } from "../repositories/reminder.repository.js";
import {
  processDueReminders,
  type ReminderEmailMessage,
  type ReminderEmailSender,
} from "../services/reminder-delivery.js";
import { reconcileExamSubscriptions } from "../services/reminder.service.js";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const databaseUrl = connectionString ?? "";

const ALLOWLISTED_TEST_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "aws-1-ap-south-1.pooler.supabase.com",
]);

function isAllowlistedTestDatabase(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ALLOWLISTED_TEST_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

const shouldRun = isAllowlistedTestDatabase(databaseUrl);

describe.skipIf(!shouldRun)(
  "live-DB Phase 4 reminder repository and delivery flow",
  () => {
    let prisma: ReturnType<typeof createPrismaClient>;

    beforeAll(() => {
      prisma = createPrismaClient(databaseUrl);
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    it("reconciles reminders on revision, sends each interval once, and respects opt-out", async () => {
      const accounts = createPrismaAccountRepository(prisma);
      const recruitment = createPrismaRecruitmentRepository(prisma);
      const reminders = createPrismaReminderRepository(prisma);
      const adminId = randomUUID();
      const userId = randomUUID();
      const suffix = adminId.slice(0, 8);
      let orgId = "";

      try {
        await accounts.ensureUser(userId);

        const org = await recruitment.createOrganisation(adminId, {
          name: `Reminder Org ${suffix}`,
        });
        orgId = org.id;
        const exam = await recruitment.createExam(adminId, {
          organisationId: org.id,
          name: `Reminder Exam ${suffix}`,
          slug: `reminder-exam-${suffix}`,
        });
        const notification = await recruitment.createNotification(adminId, {
          examId: exam.id,
          title: `Reminder Notification ${suffix}`,
        });
        const firstDate = await recruitment.addRecruitmentDate(
          adminId,
          notification.id,
          {
            label: "Apply By",
            dateType: "application_end",
            dateValue: "2027-03-15",
            status: "expected",
            source: "https://example.gov.in/notification",
          },
        );
        expect(firstDate?.revisionNumber).toBe(1);

        await reminders.upsertSubscription(
          userId,
          exam.id,
          "candidate@example.com",
          true,
        );
        await reconcileExamSubscriptions(
          reminders,
          exam.id,
          new Date("2026-12-21T10:00:00.000Z"),
        );

        const initial = await reminders.getSubscription(userId, exam.id);
        expect(initial?.reminders).toHaveLength(3);
        expect(
          initial?.reminders.map((reminder) => reminder.intervalDays).sort(),
        ).toEqual([1, 3, 7]);
        expect(
          initial?.reminders.every(
            (reminder) =>
              reminder.status === "pending" &&
              reminder.dateStatus === "expected" &&
              reminder.notificationTitle ===
                `Reminder Notification ${suffix}`,
          ),
        ).toBe(true);

        const sentMessages: ReminderEmailMessage[] = [];
        const sender: ReminderEmailSender = {
          send(message) {
            sentMessages.push(message);
            return Promise.resolve({
              providerMessageId: `msg-${sentMessages.length}`,
            });
          },
        };

        const day7 = await processDueReminders(reminders, sender, {
          now: new Date("2027-03-08T02:00:00.000Z"),
        });
        expect(day7).toEqual({ claimed: 1, sent: 1, failed: 0 });
        expect(sentMessages).toHaveLength(1);
        expect(sentMessages[0]?.to).toBe("candidate@example.com");
        expect(sentMessages[0]?.text).toContain("Expected (Estimate)");
        expect(sentMessages[0]?.text).not.toContain("candidate@example.com");

        // Re-running the job on the same IST date does not resend.
        const duplicateRun = await processDueReminders(reminders, sender, {
          now: new Date("2027-03-08T20:00:00.000Z"),
        });
        expect(duplicateRun.claimed).toBe(0);
        expect(sentMessages).toHaveLength(1);

        const day3 = await processDueReminders(reminders, sender, {
          now: new Date("2027-03-12T02:00:00.000Z"),
        });
        expect(day3).toEqual({ claimed: 1, sent: 1, failed: 0 });
        expect(
          await prisma.reminderDelivery.count({
            where: {
              reminder: { subscription: { userId, examId: exam.id } },
              status: "sent",
            },
          }),
        ).toBe(2);

        // Revising the notification removes the old deadline and cancels the
        // remaining pending day-1 reminder; sent reminders stay sent.
        const revised = await recruitment.reviseNotification(
          adminId,
          notification.id,
          { title: `Reminder Notification ${suffix} (Revised)` },
        );
        expect(revised?.currentRevisionNumber).toBe(2);
        await reconcileExamSubscriptions(
          reminders,
          exam.id,
          new Date("2026-12-21T10:00:00.000Z"),
        );

        const afterRevision = await reminders.getSubscription(userId, exam.id);
        expect(
          afterRevision?.reminders.filter((r) => r.status === "sent"),
        ).toHaveLength(2);
        expect(
          afterRevision?.reminders.filter((r) => r.status === "cancelled"),
        ).toHaveLength(1);
        expect(
          afterRevision?.reminders.filter((r) => r.status === "pending"),
        ).toHaveLength(0);

        // Adding a revised date creates new pending reminders for revision 2.
        const revisedDate = await recruitment.addRecruitmentDate(
          adminId,
          notification.id,
          {
            label: "Apply By (Revised)",
            dateType: "application_end",
            dateValue: "2027-04-20",
            status: "confirmed",
            source: "https://example.gov.in/corrigendum",
          },
        );
        expect(revisedDate?.revisionNumber).toBe(2);
        await reconcileExamSubscriptions(
          reminders,
          exam.id,
          new Date("2026-12-21T10:00:00.000Z"),
        );

        const afterNewDate = await reminders.getSubscription(userId, exam.id);
        expect(afterNewDate?.reminders).toHaveLength(6);
        const newPending = afterNewDate?.reminders
          .filter((r) => r.status === "pending")
          .sort((a, b) => b.intervalDays - a.intervalDays);
        expect(
          newPending?.map((r) => [
            r.intervalDays,
            r.deadlineDate.toISOString().slice(0, 10),
            r.scheduledFor.toISOString().slice(0, 10),
            r.dateStatus,
          ]),
        ).toEqual([
          [7, "2027-04-20", "2027-04-13", "confirmed"],
          [3, "2027-04-20", "2027-04-17", "confirmed"],
          [1, "2027-04-20", "2027-04-19", "confirmed"],
        ]);

        // Turning reminders off cancels pending reminders for this exam only.
        await reminders.upsertSubscription(
          userId,
          exam.id,
          "candidate@example.com",
          false,
        );
        await reconcileExamSubscriptions(
          reminders,
          exam.id,
          new Date("2026-12-21T10:00:00.000Z"),
        );
        const afterDisable = await reminders.getSubscription(userId, exam.id);
        expect(
          afterDisable?.reminders.every((r) => r.status !== "pending"),
        ).toBe(true);
        expect(
          afterDisable?.reminders.filter((r) => r.status === "sent"),
        ).toHaveLength(2);

        // Re-enabling revives the future cancelled reminders.
        await reminders.upsertSubscription(
          userId,
          exam.id,
          "candidate@example.com",
          true,
        );
        await reconcileExamSubscriptions(
          reminders,
          exam.id,
          new Date("2026-12-21T10:00:00.000Z"),
        );
        const afterReenable = await reminders.getSubscription(userId, exam.id);
        expect(
          afterReenable?.reminders.filter((r) => r.status === "pending"),
        ).toHaveLength(3);
        expect(
          afterReenable?.reminders.filter((r) => r.status === "sent"),
        ).toHaveLength(2);
      } finally {
        if (orgId) {
          await prisma.organisation.deleteMany({ where: { id: orgId } });
        }
        await prisma.auditLog.deleteMany({ where: { actorId: adminId } });
        await prisma.user.deleteMany({
          where: { id: { in: [adminId, userId] } },
        });
      }
    }, 30_000);
  },
);
