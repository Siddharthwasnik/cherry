import {
  REMINDER_INTERVAL_DAYS,
  ReminderSubscriptionListResponseSchema,
  ReminderSubscriptionResponseSchema,
  ReminderSubscriptionStateResponseSchema,
  type DateStatus,
  type Reminder,
  type ReminderIntervalDays,
  type ReminderSubscription,
  type ReminderSubscriptionListResponse,
  type ReminderSubscriptionStateResponse,
  type UpdateReminderSubscription,
} from "@cherry/shared";
import { notFoundError } from "../errors/api-error.js";
import type { AccountRepository } from "../repositories/account.repository.js";
import type {
  ExamDeadlineRecord,
  ReminderReconciliationPlan,
  ReminderRecord,
  ReminderRepository,
  ReminderSubscriptionWithReminders,
  ReminderWithNotificationTitle,
} from "../repositories/reminder.repository.js";

export const IST_TIME_ZONE = "Asia/Kolkata";
export const MS_PER_DAY = 24 * 60 * 60 * 1_000;

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Current calendar date in India Standard Time (Asia/Kolkata) as YYYY-MM-DD.
 */
export function istDateOnly(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) {
    throw new Error("Unable to derive IST date");
  }
  return `${year}-${month}-${day}`;
}

/**
 * Calendar date arithmetic on YYYY-MM-DD values. Using UTC avoids DST drift;
 * reminder dates are date-only values interpreted in IST.
 */
export function subtractDays(dateOnly: string, days: number): string {
  const [year, month, day] = dateOnly.split("-").map(Number);
  if (!year || !month || !day) {
    throw new Error(`Invalid date-only value: ${dateOnly}`);
  }
  const base = Date.UTC(year, month - 1, day);
  return new Date(base - days * MS_PER_DAY).toISOString().slice(0, 10);
}

export function toReminder(record: ReminderWithNotificationTitle): Reminder {
  return {
    id: record.id,
    examId: record.examId,
    notificationId: record.notificationId,
    notificationTitle: record.notificationTitle,
    deadlineDate: formatDateOnly(record.deadlineDate),
    dateStatus: record.dateStatus,
    intervalDays: record.intervalDays,
    scheduledFor: formatDateOnly(record.scheduledFor),
    status: record.status,
    sentAt: record.sentAt ? record.sentAt.toISOString() : null,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
  };
}

export function toReminderSubscription(
  record: ReminderSubscriptionWithReminders,
): ReminderSubscription {
  return {
    id: record.id,
    examId: record.examId,
    recipientEmail: record.recipientEmail,
    enabled: record.enabled,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    reminders: record.reminders.map(toReminder),
  };
}

interface ReminderKeyInput {
  notificationId: string;
  deadlineDate: Date;
  intervalDays: ReminderIntervalDays;
}

function reminderKey(input: ReminderKeyInput): string {
  return `${input.notificationId}|${formatDateOnly(input.deadlineDate)}|${input.intervalDays}`;
}

function deadlineKey(notificationId: string, deadlineDate: string): string {
  return `${notificationId}|${deadlineDate}`;
}

interface ExpectedReminder {
  notificationId: string;
  deadlineDate: string;
  dateStatus: DateStatus;
  intervalDays: ReminderIntervalDays;
  scheduledFor: string;
}

export interface BuildReconciliationInput {
  existing: readonly ReminderRecord[];
  deadlines: readonly ExamDeadlineRecord[];
  enabled: boolean;
  today: string;
}

/**
 * Computes the minimal set of reminder state changes so pending reminders match
 * the current application deadline dates for an exam.
 *
 * - 7, 3 and 1 day reminders are tracked independently by
 *   (notification, deadline date, interval).
 * - Sent/failed reminders are never resurrected or resent.
 * - Missing revision/dates cancel pending reminders; new dates create new ones.
 * - Disabling a subscription cancels all pending reminders.
 */
export function buildReconciliationPlan({
  existing,
  deadlines,
  enabled,
  today,
}: BuildReconciliationInput): ReminderReconciliationPlan {
  const expectedByKey = new Map<string, ExpectedReminder>();
  if (enabled) {
    for (const deadline of deadlines) {
      const deadlineDate = formatDateOnly(deadline.dateValue);
      if (deadlineDate < today) {
        continue;
      }
      for (const intervalDays of REMINDER_INTERVAL_DAYS) {
        const scheduledFor = subtractDays(deadlineDate, intervalDays);
        if (scheduledFor < today) {
          continue;
        }
        const key = `${deadline.notificationId}|${deadlineDate}|${intervalDays}`;
        expectedByKey.set(key, {
          notificationId: deadline.notificationId,
          deadlineDate,
          dateStatus: deadline.dateStatus,
          intervalDays,
          scheduledFor,
        });
      }
    }
  }

  const plan: ReminderReconciliationPlan = {
    cancelReminderIds: [],
    reviveReminderIds: [],
    refreshDateStatus: [],
    create: [],
  };

  const existingKeys = new Set<string>();
  for (const reminder of existing) {
    const key = reminderKey(reminder);
    existingKeys.add(key);
    const expected = expectedByKey.get(key);

    if (!enabled || !expected) {
      if (reminder.status === "pending") {
        plan.cancelReminderIds.push(reminder.id);
      }
      continue;
    }

    if (reminder.dateStatus !== expected.dateStatus) {
      plan.refreshDateStatus.push({
        reminderId: reminder.id,
        dateStatus: expected.dateStatus,
      });
    }

    if (
      reminder.status === "cancelled" &&
      expected.scheduledFor >= today &&
      expected.deadlineDate >= today
    ) {
      plan.reviveReminderIds.push(reminder.id);
    }
  }

  for (const [key, expected] of expectedByKey) {
    if (existingKeys.has(key)) {
      continue;
    }
    plan.create.push({
      notificationId: expected.notificationId,
      deadlineDate: expected.deadlineDate,
      dateStatus: expected.dateStatus,
      intervalDays: expected.intervalDays,
      scheduledFor: expected.scheduledFor,
    });
  }

  return plan;
}

async function reconcileSubscription(
  repository: ReminderRepository,
  subscription: ReminderSubscriptionWithReminders,
  deadlines: readonly ExamDeadlineRecord[],
  now: Date,
): Promise<void> {
  const plan = buildReconciliationPlan({
    existing: subscription.reminders,
    deadlines,
    enabled: subscription.enabled,
    today: istDateOnly(now),
  });
  await repository.applyReconciliation(subscription, plan, now);
}

export async function reconcileExamSubscriptions(
  repository: ReminderRepository,
  examId: string,
  now: Date = new Date(),
): Promise<void> {
  const [subscriptions, deadlines] = await Promise.all([
    repository.listSubscriptionsForExam(examId),
    repository.getDeadlinesForExam(examId),
  ]);
  for (const subscription of subscriptions) {
    await reconcileSubscription(repository, subscription, deadlines, now);
  }
}

export async function reconcileNotificationReminders(
  repository: ReminderRepository,
  notificationId: string,
  now: Date = new Date(),
): Promise<void> {
  const notification = await repository.getNotificationExamId(notificationId);
  if (!notification) {
    return;
  }
  await reconcileExamSubscriptions(repository, notification.examId, now);
}

export async function listReminderSubscriptions(
  repository: ReminderRepository,
  userId: string,
): Promise<ReminderSubscriptionListResponse> {
  const items = await repository.listSubscriptions(userId);
  return ReminderSubscriptionListResponseSchema.parse({
    items: items.map(toReminderSubscription),
  });
}

export async function getReminderSubscription(
  repository: ReminderRepository,
  userId: string,
  examId: string,
): Promise<ReminderSubscriptionStateResponse> {
  const exists = await repository.examExists(examId);
  if (!exists) {
    throw notFoundError("Exam not found");
  }
  const subscription = await repository.getSubscription(userId, examId);
  return ReminderSubscriptionStateResponseSchema.parse({
    subscription: subscription
      ? toReminderSubscription(subscription)
      : null,
  });
}

export async function updateReminderSubscription(
  repository: ReminderRepository,
  accounts: AccountRepository,
  userId: string,
  examId: string,
  input: UpdateReminderSubscription,
  now: Date = new Date(),
): Promise<{ subscription: ReminderSubscription }> {
  await accounts.ensureUser(userId);
  const upserted = await repository.upsertSubscription(
    userId,
    examId,
    input.recipientEmail,
    input.enabled,
  );
  if (!upserted) {
    throw notFoundError("Exam not found");
  }

  const [subscription, deadlines] = await Promise.all([
    repository.getSubscription(userId, examId),
    repository.getDeadlinesForExam(examId),
  ]);
  if (!subscription) {
    throw new Error("Reminder subscription was not persisted");
  }

  await reconcileSubscription(repository, subscription, deadlines, now);

  const updated = await repository.getSubscription(userId, examId);
  return ReminderSubscriptionResponseSchema.parse({
    subscription: toReminderSubscription(updated ?? subscription),
  });
}

export function deadlineReminderTitle(notificationTitle: string): string {
  return `${notificationTitle} — Application deadline`;
}

export function deadlineReminderDescription(
  dateStatus: DateStatus,
  source?: string | null,
): string {
  const lines: string[] = [];
  if (dateStatus === "expected") {
    lines.push("Expected date (estimate) — verify on the official source.");
  } else {
    lines.push(`Date status: ${dateStatus}.`);
  }
  if (source) {
    lines.push(`Source: ${source}`);
  }
  lines.push("Exported from Cherry.");
  return lines.join("\n");
}

export function subscriptionDeadlineEvents(
  subscriptions: readonly ReminderSubscriptionWithReminders[],
  today: string,
): Array<{
  uidKey: string;
  notificationId: string;
  title: string;
  deadlineDate: string;
  dateStatus: DateStatus;
}> {
  const seen = new Map<
    string,
    {
      uidKey: string;
      notificationId: string;
      title: string;
      deadlineDate: string;
      dateStatus: DateStatus;
    }
  >();

  for (const subscription of subscriptions) {
    if (!subscription.enabled) {
      continue;
    }
    for (const reminder of subscription.reminders) {
      if (reminder.status === "cancelled") {
        continue;
      }
      const deadlineDate = formatDateOnly(reminder.deadlineDate);
      if (deadlineDate < today) {
        continue;
      }
      const key = deadlineKey(reminder.notificationId, deadlineDate);
      if (seen.has(key)) {
        continue;
      }
      seen.set(key, {
        uidKey: `${reminder.notificationId}-${deadlineDate}`,
        notificationId: reminder.notificationId,
        title: reminder.notificationTitle,
        deadlineDate,
        dateStatus: reminder.dateStatus,
      });
    }
  }

  return Array.from(seen.values()).sort((a, b) =>
    a.deadlineDate.localeCompare(b.deadlineDate),
  );
}
