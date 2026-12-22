import type {
  DateStatus,
  ReminderIntervalDays,
  ReminderStatus,
} from "@cherry/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";

export interface ReminderSubscriptionRecord {
  id: string;
  userId: string;
  examId: string;
  recipientEmail: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReminderRecord {
  id: string;
  subscriptionId: string;
  userId: string;
  examId: string;
  notificationId: string;
  deadlineDate: Date;
  dateStatus: DateStatus;
  intervalDays: ReminderIntervalDays;
  scheduledFor: Date;
  status: ReminderStatus;
  sentAt: Date | null;
  cancelledAt: Date | null;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReminderWithNotificationTitle extends ReminderRecord {
  notificationTitle: string;
}

export interface ReminderSubscriptionWithReminders
  extends ReminderSubscriptionRecord {
  reminders: ReminderWithNotificationTitle[];
}

export interface ExamDeadlineRecord {
  notificationId: string;
  notificationTitle: string;
  examId: string;
  dateValue: Date;
  dateStatus: DateStatus;
}

export interface DueReminderRecord extends ReminderRecord {
  recipientEmail: string;
  notificationTitle: string;
  examName: string;
  organisationName: string;
}

export interface ReminderReconciliationPlan {
  cancelReminderIds: string[];
  reviveReminderIds: string[];
  refreshDateStatus: Array<{ reminderId: string; dateStatus: DateStatus }>;
  create: Array<{
    notificationId: string;
    deadlineDate: string;
    dateStatus: DateStatus;
    intervalDays: ReminderIntervalDays;
    scheduledFor: string;
  }>;
}

export interface ReminderRepository {
  examExists(examId: string): Promise<boolean>;
  getNotificationExamId(
    notificationId: string,
  ): Promise<{ id: string; examId: string; title: string } | null>;
  getSubscription(
    userId: string,
    examId: string,
  ): Promise<ReminderSubscriptionWithReminders | null>;
  listSubscriptions(userId: string): Promise<ReminderSubscriptionWithReminders[]>;
  listSubscriptionsForExam(
    examId: string,
  ): Promise<ReminderSubscriptionWithReminders[]>;
  listEnabledSubscriptions(): Promise<ReminderSubscriptionWithReminders[]>;
  upsertSubscription(
    userId: string,
    examId: string,
    recipientEmail: string,
    enabled: boolean,
  ): Promise<ReminderSubscriptionRecord | null>;
  getDeadlinesForExam(examId: string): Promise<ExamDeadlineRecord[]>;
  applyReconciliation(
    subscription: Pick<ReminderSubscriptionRecord, "id" | "userId" | "examId">,
    plan: ReminderReconciliationPlan,
    now: Date,
  ): Promise<void>;
  claimDueReminders(today: string, limit?: number): Promise<DueReminderRecord[]>;
  markReminderSent(
    reminderId: string,
    providerMessageId: string | null,
    now: Date,
  ): Promise<void>;
  markReminderFailed(
    reminderId: string,
    errorMessage: string,
    now: Date,
  ): Promise<void>;
}

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function mapReminder(row: {
  id: string;
  subscriptionId: string;
  userId: string;
  examId: string;
  notificationId: string;
  deadlineDate: Date;
  dateStatus: string;
  intervalDays: number;
  scheduledFor: Date;
  status: string;
  sentAt: Date | null;
  cancelledAt: Date | null;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ReminderRecord {
  return {
    id: row.id,
    subscriptionId: row.subscriptionId,
    userId: row.userId,
    examId: row.examId,
    notificationId: row.notificationId,
    deadlineDate: row.deadlineDate,
    dateStatus: row.dateStatus as DateStatus,
    intervalDays: row.intervalDays as ReminderIntervalDays,
    scheduledFor: row.scheduledFor,
    status: row.status as ReminderStatus,
    sentAt: row.sentAt,
    cancelledAt: row.cancelledAt,
    failureReason: row.failureReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const subscriptionInclude = {
  reminders: {
    include: { notification: { select: { title: true } } },
    orderBy: [{ deadlineDate: "asc" }, { intervalDays: "desc" }],
  },
} satisfies Prisma.ReminderSubscriptionInclude;

function mapSubscription(row: {
  id: string;
  userId: string;
  examId: string;
  recipientEmail: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  reminders: Array<Parameters<typeof mapReminder>[0] & { notification: { title: string } }>;
}): ReminderSubscriptionWithReminders {
  return {
    id: row.id,
    userId: row.userId,
    examId: row.examId,
    recipientEmail: row.recipientEmail,
    enabled: row.enabled,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    reminders: row.reminders.map((reminder) => ({
      ...mapReminder(reminder),
      notificationTitle: reminder.notification.title,
    })),
  };
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : value.slice(0, maxLength);
}

export function createPrismaReminderRepository(
  prisma: PrismaClient,
): ReminderRepository {
  async function examExists(examId: string): Promise<boolean> {
    const found = await prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true },
    });
    return found !== null;
  }

  async function getNotificationExamId(notificationId: string) {
    return prisma.notification.findUnique({
      where: { id: notificationId },
      select: { id: true, examId: true, title: true },
    });
  }

  async function getSubscription(userId: string, examId: string) {
    const row = await prisma.reminderSubscription.findUnique({
      where: { userId_examId: { userId, examId } },
      include: subscriptionInclude,
    });
    return row ? mapSubscription(row) : null;
  }

  async function listSubscriptions(userId: string) {
    const rows = await prisma.reminderSubscription.findMany({
      where: { userId },
      include: subscriptionInclude,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapSubscription);
  }

  async function listSubscriptionsForExam(examId: string) {
    const rows = await prisma.reminderSubscription.findMany({
      where: { examId },
      include: subscriptionInclude,
      orderBy: { createdAt: "asc" },
    });
    return rows.map(mapSubscription);
  }

  async function listEnabledSubscriptions() {
    const rows = await prisma.reminderSubscription.findMany({
      where: { enabled: true },
      include: subscriptionInclude,
      orderBy: { createdAt: "asc" },
    });
    return rows.map(mapSubscription);
  }

  async function upsertSubscription(
    userId: string,
    examId: string,
    recipientEmail: string,
    enabled: boolean,
  ): Promise<ReminderSubscriptionRecord | null> {
    const exists = await examExists(examId);
    if (!exists) {
      return null;
    }
    return prisma.reminderSubscription.upsert({
      where: { userId_examId: { userId, examId } },
      create: { userId, examId, recipientEmail, enabled },
      update: { recipientEmail, enabled },
    });
  }

  async function getDeadlinesForExam(
    examId: string,
  ): Promise<ExamDeadlineRecord[]> {
    const notifications = await prisma.notification.findMany({
      where: { examId },
      select: {
        id: true,
        title: true,
        examId: true,
        currentRevisionNumber: true,
        dates: {
          where: { dateType: "application_end" },
          select: { revisionNumber: true, dateValue: true, status: true },
          orderBy: { revisionNumber: "desc" },
        },
      },
    });

    const deadlines: ExamDeadlineRecord[] = [];
    for (const notification of notifications) {
      const current = notification.dates.find(
        (date) => date.revisionNumber === notification.currentRevisionNumber,
      );
      if (!current?.dateValue) {
        continue;
      }
      deadlines.push({
        notificationId: notification.id,
        notificationTitle: notification.title,
        examId: notification.examId,
        dateValue: current.dateValue,
        dateStatus: current.status,
      });
    }
    return deadlines;
  }

  async function applyReconciliation(
    subscription: Pick<ReminderSubscriptionRecord, "id" | "userId" | "examId">,
    plan: ReminderReconciliationPlan,
    now: Date,
  ): Promise<void> {
    if (
      plan.cancelReminderIds.length === 0 &&
      plan.reviveReminderIds.length === 0 &&
      plan.refreshDateStatus.length === 0 &&
      plan.create.length === 0
    ) {
      return;
    }

    await prisma.$transaction(async (tx) => {
      if (plan.cancelReminderIds.length > 0) {
        await tx.reminder.updateMany({
          where: {
            id: { in: plan.cancelReminderIds },
            subscriptionId: subscription.id,
            status: "pending",
          },
          data: { status: "cancelled", cancelledAt: now },
        });
      }

      if (plan.reviveReminderIds.length > 0) {
        await tx.reminder.updateMany({
          where: {
            id: { in: plan.reviveReminderIds },
            subscriptionId: subscription.id,
            status: "cancelled",
          },
          data: { status: "pending", cancelledAt: null, failureReason: null },
        });
      }

      for (const refresh of plan.refreshDateStatus) {
        await tx.reminder.updateMany({
          where: {
            id: refresh.reminderId,
            subscriptionId: subscription.id,
          },
          data: { dateStatus: refresh.dateStatus },
        });
      }

      if (plan.create.length > 0) {
        await tx.reminder.createMany({
          data: plan.create.map((reminder) => ({
            subscriptionId: subscription.id,
            userId: subscription.userId,
            examId: subscription.examId,
            notificationId: reminder.notificationId,
            deadlineDate: parseDateOnly(reminder.deadlineDate),
            dateStatus: reminder.dateStatus,
            intervalDays: reminder.intervalDays,
            scheduledFor: parseDateOnly(reminder.scheduledFor),
            status: "pending" as const,
          })),
          skipDuplicates: true,
        });
      }
    });
  }

  async function claimDueReminders(
    today: string,
    limit = 100,
  ): Promise<DueReminderRecord[]> {
    const todayDate = parseDateOnly(today);

    return prisma.$transaction(async (tx) => {
      const due = await tx.reminder.findMany({
        where: {
          status: "pending",
          scheduledFor: { lte: todayDate },
          deadlineDate: { gte: todayDate },
          subscription: { enabled: true },
        },
        include: {
          subscription: { select: { recipientEmail: true } },
          notification: {
            select: {
              title: true,
              exam: {
                select: {
                  name: true,
                  organisation: { select: { name: true } },
                },
              },
            },
          },
        },
        orderBy: [
          { deadlineDate: "asc" },
          { intervalDays: "desc" },
          { createdAt: "asc" },
        ],
        take: limit,
      });

      const claimed: DueReminderRecord[] = [];
      for (const row of due) {
        const update = await tx.reminder.updateMany({
          where: { id: row.id, status: "pending" },
          data: { status: "sending" },
        });
        if (update.count !== 1) {
          continue;
        }

        claimed.push({
          ...mapReminder(row),
          recipientEmail: row.subscription.recipientEmail,
          notificationTitle: row.notification.title,
          examName: row.notification.exam.name,
          organisationName: row.notification.exam.organisation.name,
        });
      }
      return claimed;
    });
  }

  async function markReminderSent(
    reminderId: string,
    providerMessageId: string | null,
    now: Date,
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.reminder.updateMany({
        where: { id: reminderId, status: "sending" },
        data: { status: "sent", sentAt: now, failureReason: null },
      });
      if (updated.count !== 1) {
        return;
      }

      await tx.reminderDelivery.upsert({
        where: {
          reminderId_channel: { reminderId, channel: "email" },
        },
        create: {
          reminderId,
          channel: "email",
          status: "sent",
          providerMessageId: providerMessageId
            ? truncate(providerMessageId, 200)
            : null,
          attemptedAt: now,
        },
        update: {
          status: "sent",
          providerMessageId: providerMessageId
            ? truncate(providerMessageId, 200)
            : null,
          errorMessage: null,
          attemptedAt: now,
        },
      });
    });
  }

  async function markReminderFailed(
    reminderId: string,
    errorMessage: string,
    now: Date,
  ): Promise<void> {
    const safeMessage = truncate(
      errorMessage.trim() === "" ? "Email delivery failed" : errorMessage,
      500,
    );

    await prisma.$transaction(async (tx) => {
      const updated = await tx.reminder.updateMany({
        where: { id: reminderId, status: "sending" },
        data: { status: "failed", failureReason: safeMessage },
      });
      if (updated.count !== 1) {
        return;
      }

      await tx.reminderDelivery.upsert({
        where: {
          reminderId_channel: { reminderId, channel: "email" },
        },
        create: {
          reminderId,
          channel: "email",
          status: "failed",
          errorMessage: safeMessage,
          attemptedAt: now,
        },
        update: {
          status: "failed",
          providerMessageId: null,
          errorMessage: safeMessage,
          attemptedAt: now,
        },
      });
    });
  }

  return {
    examExists,
    getNotificationExamId,
    getSubscription,
    listSubscriptions,
    listSubscriptionsForExam,
    listEnabledSubscriptions,
    upsertSubscription,
    getDeadlinesForExam,
    applyReconciliation,
    claimDueReminders,
    markReminderSent,
    markReminderFailed,
  };
}
