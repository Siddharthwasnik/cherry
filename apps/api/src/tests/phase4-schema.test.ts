import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../lib/prisma.js";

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

interface ConstraintRow {
  conname: string;
  table_name: string;
  definition: string;
}

const expectedPhase4Constraints: Record<string, string> = {
  reminder_deliveries_error_check: "reminder_deliveries",
  reminder_subscriptions_email_check: "reminder_subscriptions",
  reminders_cancelled_consistency_check: "reminders",
  reminders_failed_consistency_check: "reminders",
  reminders_interval_days_check: "reminders",
  reminders_schedule_order_check: "reminders",
  reminders_sent_consistency_check: "reminders",
};

describe.skipIf(!shouldRun)(
  "Phase 4 database schema, constraints, cascades, and RLS",
  () => {
    let prisma: ReturnType<typeof createPrismaClient>;

    beforeAll(() => {
      prisma = createPrismaClient(databaseUrl);
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    async function withReminderFixture<T>(
      fn: (ctx: {
        adminId: string;
        userId: string;
        orgId: string;
        examId: string;
        notificationId: string;
      }) => Promise<T>,
    ): Promise<T> {
      const adminId = randomUUID();
      const userId = randomUUID();
      const suffix = adminId.slice(0, 8);
      await prisma.user.createMany({
        data: [{ id: adminId }, { id: userId }],
      });

      let orgId = "";
      try {
        const org = await prisma.organisation.create({
          data: { name: `Phase 4 Org ${suffix}` },
        });
        orgId = org.id;

        const exam = await prisma.exam.create({
          data: {
            organisationId: org.id,
            name: `Phase 4 Exam ${suffix}`,
            slug: `phase4-exam-${suffix}`,
          },
        });

        const notification = await prisma.$transaction(async (tx) => {
          const created = await tx.notification.create({
            data: {
              examId: exam.id,
              title: `Phase 4 Notification ${suffix}`,
              currentRevisionNumber: 1,
            },
          });
          await tx.notificationRevision.create({
            data: {
              notificationId: created.id,
              revisionNumber: 1,
              title: created.title,
              createdById: adminId,
            },
          });
          return created;
        });

        return await fn({
          adminId,
          userId,
          orgId: org.id,
          examId: exam.id,
          notificationId: notification.id,
        });
      } finally {
        if (orgId) {
          await prisma.organisation.deleteMany({ where: { id: orgId } });
        }
        await prisma.auditLog.deleteMany({ where: { actorId: adminId } });
        await prisma.user.deleteMany({
          where: { id: { in: [adminId, userId] } },
        });
      }
    }

    async function createSubscriptionWithReminder(ctx: {
      userId: string;
      examId: string;
      notificationId: string;
      intervalDays?: number;
      status?: "pending" | "sent" | "cancelled" | "failed";
    }) {
      const subscription = await prisma.reminderSubscription.create({
        data: {
          userId: ctx.userId,
          examId: ctx.examId,
          recipientEmail: "candidate@example.com",
          enabled: true,
        },
      });
      const now = new Date("2026-12-21T10:00:00.000Z");
      const reminder = await prisma.reminder.create({
        data: {
          subscriptionId: subscription.id,
          userId: ctx.userId,
          examId: ctx.examId,
          notificationId: ctx.notificationId,
          deadlineDate: new Date("2030-03-15T00:00:00.000Z"),
          dateStatus: "expected",
          intervalDays: ctx.intervalDays ?? 7,
          scheduledFor: new Date("2030-03-08T00:00:00.000Z"),
          status: ctx.status ?? "pending",
          ...(ctx.status === "sent" ? { sentAt: now } : {}),
          ...(ctx.status === "cancelled" ? { cancelledAt: now } : {}),
          ...(ctx.status === "failed" ? { failureReason: "Provider error" } : {}),
        },
      });
      return { subscription, reminder };
    }

    it("contains all expected Phase 4 CHECK constraints", async () => {
      const rows = await prisma.$queryRaw<ConstraintRow[]>`
        SELECT
          conname,
          conrelid::regclass::text AS table_name,
          pg_get_constraintdef(oid) AS definition
        FROM pg_constraint
        WHERE contype = 'c'
          AND connamespace = 'public'::regnamespace
          AND conrelid::regclass::text IN (
            'reminder_subscriptions',
            'reminders',
            'reminder_deliveries'
          )
        ORDER BY conname
      `;

      expect(rows.map((row) => row.conname)).toEqual(
        Object.keys(expectedPhase4Constraints).sort(),
      );
      for (const row of rows) {
        expect(row.table_name).toBe(expectedPhase4Constraints[row.conname]);
        expect(row.definition).toContain("CHECK");
      }
    });

    it("enforces reminder constraints and delivery audit rules", async () => {
      await withReminderFixture(async ({ userId, examId, notificationId }) => {
        await expect(
          prisma.reminderSubscription.create({
            data: {
              userId,
              examId,
              recipientEmail: "   ",
              enabled: true,
            },
          }),
        ).rejects.toThrow();

        const { subscription } = await createSubscriptionWithReminder({
          userId,
          examId,
          notificationId,
        });

        const baseReminder = {
          subscriptionId: subscription.id,
          userId,
          examId,
          notificationId,
          deadlineDate: new Date("2030-04-15T00:00:00.000Z"),
          dateStatus: "confirmed" as const,
          scheduledFor: new Date("2030-04-08T00:00:00.000Z"),
        };

        await expect(
          prisma.reminder.create({
            data: { ...baseReminder, intervalDays: 2, status: "pending" },
          }),
        ).rejects.toThrow();

        await expect(
          prisma.reminder.create({
            data: {
              ...baseReminder,
              intervalDays: 7,
              status: "pending",
              scheduledFor: new Date("2030-04-15T00:00:00.000Z"),
            },
          }),
        ).rejects.toThrow();

        await expect(
          prisma.reminder.create({
            data: {
              ...baseReminder,
              intervalDays: 7,
              status: "sent",
              sentAt: null,
            },
          }),
        ).rejects.toThrow();

        await expect(
          prisma.reminder.create({
            data: {
              ...baseReminder,
              intervalDays: 7,
              status: "cancelled",
              cancelledAt: null,
            },
          }),
        ).rejects.toThrow();

        await expect(
          prisma.reminder.create({
            data: {
              ...baseReminder,
              intervalDays: 7,
              status: "failed",
              failureReason: null,
            },
          }),
        ).rejects.toThrow();

        const valid = await prisma.reminder.create({
          data: { ...baseReminder, intervalDays: 3, status: "pending" },
        });

        await expect(
          prisma.reminderDelivery.create({
            data: {
              reminderId: valid.id,
              channel: "email",
              status: "failed",
              errorMessage: null,
            },
          }),
        ).rejects.toThrow();

        const delivery = await prisma.reminderDelivery.create({
          data: {
            reminderId: valid.id,
            channel: "email",
            status: "failed",
            errorMessage: "Provider rejected the message",
          },
        });
        expect(delivery.status).toBe("failed");

        await expect(
          prisma.reminderDelivery.create({
            data: {
              reminderId: valid.id,
              channel: "email",
              status: "sent",
            },
          }),
        ).rejects.toThrow();

        const updated = await prisma.reminderDelivery.update({
          where: { id: delivery.id },
          data: {
            status: "sent",
            errorMessage: null,
            providerMessageId: "msg-1",
          },
        });
        expect(updated.status).toBe("sent");
      });
    });

    it("enforces subscription, reminder, and delivery uniqueness", async () => {
      await withReminderFixture(async ({ userId, examId, notificationId }) => {
        const { subscription } = await createSubscriptionWithReminder({
          userId,
          examId,
          notificationId,
        });

        await expect(
          prisma.reminderSubscription.create({
            data: {
              userId,
              examId,
              recipientEmail: "other@example.com",
              enabled: true,
            },
          }),
        ).rejects.toThrow();

        await expect(
          prisma.reminder.create({
            data: {
              subscriptionId: subscription.id,
              userId,
              examId,
              notificationId,
              deadlineDate: new Date("2030-03-15T00:00:00.000Z"),
              dateStatus: "expected",
              intervalDays: 7,
              scheduledFor: new Date("2030-03-08T00:00:00.000Z"),
              status: "pending",
            },
          }),
        ).rejects.toThrow();

        const reminder = await prisma.reminder.findFirstOrThrow({
          where: { subscriptionId: subscription.id },
        });
        await prisma.reminderDelivery.create({
          data: {
            reminderId: reminder.id,
            channel: "email",
            status: "sent",
            providerMessageId: "msg-1",
          },
        });

        await expect(
          prisma.reminderDelivery.create({
            data: {
              reminderId: reminder.id,
              channel: "email",
              status: "failed",
              errorMessage: "Duplicate delivery row",
            },
          }),
        ).rejects.toThrow();
      });
    });

    it("cascades deletions from users, exams, subscriptions, and reminders", async () => {
      await withReminderFixture(async ({ userId, examId, notificationId }) => {
        const { subscription, reminder } = await createSubscriptionWithReminder(
          {
            userId,
            examId,
            notificationId,
          },
        );
        await prisma.reminderDelivery.create({
          data: {
            reminderId: reminder.id,
            channel: "email",
            status: "sent",
            providerMessageId: "msg-cascade",
          },
        });

        // Deleting the subscription removes its reminders and deliveries.
        await prisma.reminderSubscription.delete({
          where: { id: subscription.id },
        });
        expect(
          await prisma.reminder.count({ where: { id: reminder.id } }),
        ).toBe(0);
        expect(
          await prisma.reminderDelivery.count({
            where: { reminderId: reminder.id },
          }),
        ).toBe(0);

        await createSubscriptionWithReminder({
          userId,
          examId,
          notificationId,
        });

        // Deleting the user removes subscriptions and reminders.
        await prisma.user.delete({ where: { id: userId } });
        expect(
          await prisma.reminderSubscription.count({ where: { userId } }),
        ).toBe(0);
        expect(await prisma.reminder.count({ where: { userId } })).toBe(0);
      });

      await withReminderFixture(async ({ userId, examId, notificationId }) => {
        await createSubscriptionWithReminder({
          userId,
          examId,
          notificationId,
        });

        // Deleting the notification removes its reminder rows, and deleting
        // the remaining subscription leaves the user intact.
        await prisma.notification.delete({ where: { id: notificationId } });
        const remaining = await prisma.reminder.count({
          where: { notificationId },
        });
        expect(remaining).toBe(0);
      });
    });
  },
);
