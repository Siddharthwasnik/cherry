import { randomUUID } from "node:crypto";
import type { DateStatus } from "@cherry/shared";
import type {
  DueReminderRecord,
  ExamDeadlineRecord,
  ReminderRecord,
  ReminderRepository,
  ReminderSubscriptionRecord,
  ReminderSubscriptionWithReminders,
  ReminderWithNotificationTitle,
} from "../../repositories/reminder.repository.js";

export interface FakeDeliveryRecord {
  reminderId: string;
  channel: "email";
  status: "sent" | "failed";
  providerMessageId: string | null;
  errorMessage: string | null;
  attemptedAt: Date;
}

export interface FakeReminderExamMeta {
  id: string;
  name: string;
  organisationName: string;
}

export interface FakeNotificationMeta {
  id: string;
  examId: string;
  title: string;
}

export interface FakeReminderState {
  exams: Map<string, FakeReminderExamMeta>;
  notifications: Map<string, FakeNotificationMeta>;
  deadlines: Map<string, ExamDeadlineRecord[]>;
  subscriptions: Map<string, ReminderSubscriptionRecord>;
  reminders: Map<string, ReminderRecord>;
  deliveries: Map<string, FakeDeliveryRecord>;
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function createFakeReminders(): {
  repository: ReminderRepository;
  state: FakeReminderState;
} {
  const state: FakeReminderState = {
    exams: new Map(),
    notifications: new Map(),
    deadlines: new Map(),
    subscriptions: new Map(),
    reminders: new Map(),
    deliveries: new Map(),
  };

  function subscriptionKey(userId: string, examId: string): string {
    return `${userId}|${examId}`;
  }

  function reminderTitle(reminder: ReminderRecord): string {
    return state.notifications.get(reminder.notificationId)?.title ?? "Notification";
  }

  function toReminderWithTitle(reminder: ReminderRecord): ReminderWithNotificationTitle {
    return { ...reminder, notificationTitle: reminderTitle(reminder) };
  }

  function toSubscriptionWithReminders(
    subscription: ReminderSubscriptionRecord,
  ): ReminderSubscriptionWithReminders {
    const reminders = Array.from(state.reminders.values())
      .filter((reminder) => reminder.subscriptionId === subscription.id)
      .sort((a, b) => {
        const deadline = dateOnly(a.deadlineDate).localeCompare(
          dateOnly(b.deadlineDate),
        );
        if (deadline !== 0) return deadline;
        return b.intervalDays - a.intervalDays;
      })
      .map(toReminderWithTitle);
    return { ...subscription, reminders };
  }

  function getSubscription(
    userId: string,
    examId: string,
  ): Promise<ReminderSubscriptionWithReminders | null> {
    const record = state.subscriptions.get(subscriptionKey(userId, examId));
    return Promise.resolve(
      record ? toSubscriptionWithReminders(record) : null,
    );
  }

  const repository: ReminderRepository = {
    examExists(examId) {
      return Promise.resolve(state.exams.has(examId));
    },

    getNotificationExamId(notificationId) {
      const found = state.notifications.get(notificationId);
      return Promise.resolve(
        found
          ? { id: found.id, examId: found.examId, title: found.title }
          : null,
      );
    },

    getSubscription,

    listSubscriptions(userId) {
      return Promise.resolve(
        Array.from(state.subscriptions.values())
          .filter((subscription) => subscription.userId === userId)
          .map(toSubscriptionWithReminders),
      );
    },

    listSubscriptionsForExam(examId) {
      return Promise.resolve(
        Array.from(state.subscriptions.values())
          .filter((subscription) => subscription.examId === examId)
          .map(toSubscriptionWithReminders),
      );
    },

    listEnabledSubscriptions() {
      return Promise.resolve(
        Array.from(state.subscriptions.values())
          .filter((subscription) => subscription.enabled)
          .map(toSubscriptionWithReminders),
      );
    },

    upsertSubscription(userId, examId, recipientEmail, enabled) {
      if (!state.exams.has(examId)) {
        return Promise.resolve(null);
      }
      const key = subscriptionKey(userId, examId);
      const existing = state.subscriptions.get(key);
      const now = new Date();
      const record: ReminderSubscriptionRecord = existing
        ? { ...existing, recipientEmail, enabled, updatedAt: now }
        : {
            id: randomUUID(),
            userId,
            examId,
            recipientEmail,
            enabled,
            createdAt: now,
            updatedAt: now,
          };
      state.subscriptions.set(key, record);
      return Promise.resolve(record);
    },

    getDeadlinesForExam(examId) {
      return Promise.resolve([...(state.deadlines.get(examId) ?? [])]);
    },

    applyReconciliation(subscription, plan, now) {
      for (const reminderId of plan.cancelReminderIds) {
        const reminder = state.reminders.get(reminderId);
        if (reminder && reminder.status === "pending") {
          state.reminders.set(reminderId, {
            ...reminder,
            status: "cancelled",
            cancelledAt: now,
            updatedAt: now,
          });
        }
      }
      for (const reminderId of plan.reviveReminderIds) {
        const reminder = state.reminders.get(reminderId);
        if (reminder && reminder.status === "cancelled") {
          state.reminders.set(reminderId, {
            ...reminder,
            status: "pending",
            cancelledAt: null,
            failureReason: null,
            updatedAt: now,
          });
        }
      }
      for (const refresh of plan.refreshDateStatus) {
        const reminder = state.reminders.get(refresh.reminderId);
        if (reminder) {
          state.reminders.set(refresh.reminderId, {
            ...reminder,
            dateStatus: refresh.dateStatus,
            updatedAt: now,
          });
        }
      }
      for (const reminder of plan.create) {
        const duplicate = Array.from(state.reminders.values()).some(
          (existing) =>
            existing.userId === subscription.userId &&
            existing.notificationId === reminder.notificationId &&
            dateOnly(existing.deadlineDate) === reminder.deadlineDate &&
            existing.intervalDays === reminder.intervalDays,
        );
        if (duplicate) {
          continue;
        }
        const id = randomUUID();
        const record: ReminderRecord = {
          id,
          subscriptionId: subscription.id,
          userId: subscription.userId,
          examId: subscription.examId,
          notificationId: reminder.notificationId,
          deadlineDate: parseDateOnly(reminder.deadlineDate),
          dateStatus: reminder.dateStatus,
          intervalDays: reminder.intervalDays,
          scheduledFor: parseDateOnly(reminder.scheduledFor),
          status: "pending",
          sentAt: null,
          cancelledAt: null,
          failureReason: null,
          createdAt: now,
          updatedAt: now,
        };
        state.reminders.set(id, record);
      }
      return Promise.resolve();
    },

    claimDueReminders(today, limit = 100) {
      const todayDate = parseDateOnly(today);
      const due = Array.from(state.reminders.values())
        .filter((reminder) => {
          const subscription = Array.from(state.subscriptions.values()).find(
            (candidate) => candidate.id === reminder.subscriptionId,
          );
          return (
            reminder.status === "pending" &&
            subscription?.enabled === true &&
            reminder.scheduledFor.getTime() <= todayDate.getTime() &&
            reminder.deadlineDate.getTime() >= todayDate.getTime()
          );
        })
        .sort((a, b) => {
          const deadline = a.deadlineDate.getTime() - b.deadlineDate.getTime();
          if (deadline !== 0) return deadline;
          return b.intervalDays - a.intervalDays;
        })
        .slice(0, limit);

      const claimed: DueReminderRecord[] = [];
      for (const reminder of due) {
        const updated: ReminderRecord = { ...reminder, status: "sending" };
        state.reminders.set(reminder.id, updated);
        const subscription = Array.from(state.subscriptions.values()).find(
          (candidate) => candidate.id === reminder.subscriptionId,
        );
        const notification = state.notifications.get(reminder.notificationId);
        const exam = state.exams.get(reminder.examId);
        if (!subscription) {
          continue;
        }
        claimed.push({
          ...updated,
          recipientEmail: subscription.recipientEmail,
          notificationTitle: notification?.title ?? "Notification",
          examName: exam?.name ?? "Exam",
          organisationName: exam?.organisationName ?? "Organisation",
        });
      }
      return Promise.resolve(claimed);
    },

    markReminderSent(reminderId, providerMessageId, now) {
      const reminder = state.reminders.get(reminderId);
      if (reminder && reminder.status === "sending") {
        state.reminders.set(reminderId, {
          ...reminder,
          status: "sent",
          sentAt: now,
          failureReason: null,
          updatedAt: now,
        });
      }
      const deliveryKey = `${reminderId}|email`;
      state.deliveries.set(deliveryKey, {
        reminderId,
        channel: "email",
        status: "sent",
        providerMessageId,
        errorMessage: null,
        attemptedAt: now,
      });
      return Promise.resolve();
    },

    markReminderFailed(reminderId, errorMessage, now) {
      const reminder = state.reminders.get(reminderId);
      if (reminder && reminder.status === "sending") {
        state.reminders.set(reminderId, {
          ...reminder,
          status: "failed",
          failureReason: errorMessage,
          updatedAt: now,
        });
      }
      state.deliveries.set(`${reminderId}|email`, {
        reminderId,
        channel: "email",
        status: "failed",
        providerMessageId: null,
        errorMessage,
        attemptedAt: now,
      });
      return Promise.resolve();
    },
  };

  return { repository, state };
}

export function addReminderExam(
  state: FakeReminderState,
  examId: string,
  options: {
    name?: string;
    organisationName?: string;
    notificationId?: string;
    notificationTitle?: string;
    deadlineDate?: string;
    deadlineStatus?: DateStatus;
  } = {},
): void {
  state.exams.set(examId, {
    id: examId,
    name: options.name ?? "Test Exam",
    organisationName: options.organisationName ?? "Test Organisation",
  });
  const notificationId = options.notificationId ?? randomUUID();
  state.notifications.set(notificationId, {
    id: notificationId,
    examId,
    title: options.notificationTitle ?? "Test Notification",
  });
  if (options.deadlineDate) {
    state.deadlines.set(examId, [
      {
        notificationId,
        notificationTitle: options.notificationTitle ?? "Test Notification",
        examId,
        dateValue: parseDateOnly(options.deadlineDate),
        dateStatus: options.deadlineStatus ?? "confirmed",
      },
    ]);
  }
}

export function setReminderDeadline(
  state: FakeReminderState,
  examId: string,
  deadline: {
    notificationId: string;
    dateValue: string;
    dateStatus: DateStatus;
  } | null,
): void {
  if (!deadline) {
    state.deadlines.set(examId, []);
    return;
  }
  const notification = state.notifications.get(deadline.notificationId);
  state.deadlines.set(examId, [
    {
      notificationId: deadline.notificationId,
      notificationTitle: notification?.title ?? "Test Notification",
      examId,
      dateValue: parseDateOnly(deadline.dateValue),
      dateStatus: deadline.dateStatus,
    },
  ]);
}
