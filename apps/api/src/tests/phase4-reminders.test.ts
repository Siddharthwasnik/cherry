import {
  ApiErrorSchema,
  NotificationResponseSchema,
  ReminderSubscriptionResponseSchema,
  ReminderSubscriptionListResponseSchema,
  ReminderSubscriptionStateResponseSchema,
  type Reminder,
} from "@cherry/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import type { VerifiedToken } from "../auth/token-verifier.js";
import type {
  AuditLogRecord,
  ExamRecord,
  NotificationRecord,
  NotificationRevisionRecord,
  OrganisationRecord,
  RecruitmentDateRecord,
  RecruitmentRepository,
  SourceDocumentRecord,
} from "../repositories/recruitment.repository.js";
import type {
  ExamDeadlineRecord,
  ReminderRecord,
  ReminderRepository,
} from "../repositories/reminder.repository.js";
import { buildNotificationCalendarIcs, buildReminderCalendarIcs } from "../services/calendar.service.js";
import {
  buildReminderEmail,
  createReminderScheduler,
  processDueReminders,
  sanitizeFailureMessage,
  type ReminderEmailMessage,
  type ReminderEmailSender,
} from "../services/reminder-delivery.js";
import {
  buildReconciliationPlan,
  istDateOnly,
  reconcileExamSubscriptions,
  subtractDays,
} from "../services/reminder.service.js";
import {
  createFakeAccounts,
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";
import {
  addReminderExam,
  createFakeReminders,
  setReminderDeadline,
  type FakeReminderState,
} from "./helpers/fake-reminders.js";

function deadline(
  notificationId: string,
  dateValue: string,
  dateStatus: ExamDeadlineRecord["dateStatus"] = "confirmed",
  examId = "exam-1",
): ExamDeadlineRecord {
  return {
    notificationId,
    notificationTitle: "Notification",
    examId,
    dateValue: new Date(`${dateValue}T00:00:00.000Z`),
    dateStatus,
  };
}

function existingReminder(
  id: string,
  overrides: Partial<ReminderRecord> = {},
): ReminderRecord {
  const now = new Date("2026-12-21T10:00:00.000Z");
  return {
    id,
    subscriptionId: "sub-1",
    userId: "user-1",
    examId: "exam-1",
    notificationId: "notif-1",
    deadlineDate: new Date("2027-03-15T00:00:00.000Z"),
    dateStatus: "confirmed",
    intervalDays: 7,
    scheduledFor: new Date("2027-03-08T00:00:00.000Z"),
    status: "pending",
    sentAt: null,
    cancelledAt: null,
    failureReason: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Phase 4 reminder date planning", () => {
  it("uses IST (Asia/Kolkata) for the current date, including the UTC/IST boundary", () => {
    expect(istDateOnly(new Date("2026-12-21T18:29:59.999Z"))).toBe(
      "2026-12-21",
    );
    expect(istDateOnly(new Date("2026-12-21T18:30:00.000Z"))).toBe(
      "2026-12-22",
    );
    expect(istDateOnly(new Date("2026-12-21T23:59:59.000Z"))).toBe(
      "2026-12-22",
    );
    expect(istDateOnly(new Date("2026-12-22T00:00:00.000Z"))).toBe(
      "2026-12-22",
    );
  });

  it("subtracts date-only days across month and leap-year boundaries", () => {
    expect(subtractDays("2027-03-15", 7)).toBe("2027-03-08");
    expect(subtractDays("2027-03-15", 3)).toBe("2027-03-12");
    expect(subtractDays("2027-03-15", 1)).toBe("2027-03-14");
    expect(subtractDays("2028-03-01", 1)).toBe("2028-02-29");
    expect(subtractDays("2027-01-01", 1)).toBe("2026-12-31");
  });

  it("creates reminders 7, 3, and 1 day before an apply-by date and labels expected estimates", () => {
    const plan = buildReconciliationPlan({
      existing: [],
      deadlines: [deadline("notif-1", "2027-03-15", "expected")],
      enabled: true,
      today: "2027-03-01",
    });

    expect(plan.cancelReminderIds).toEqual([]);
    expect(plan.reviveReminderIds).toEqual([]);
    expect(plan.refreshDateStatus).toEqual([]);
    expect(plan.create).toEqual([
      {
        notificationId: "notif-1",
        deadlineDate: "2027-03-15",
        dateStatus: "expected",
        intervalDays: 7,
        scheduledFor: "2027-03-08",
      },
      {
        notificationId: "notif-1",
        deadlineDate: "2027-03-15",
        dateStatus: "expected",
        intervalDays: 3,
        scheduledFor: "2027-03-12",
      },
      {
        notificationId: "notif-1",
        deadlineDate: "2027-03-15",
        dateStatus: "expected",
        intervalDays: 1,
        scheduledFor: "2027-03-14",
      },
    ]);
  });

  it("does not create reminders for intervals already in the past", () => {
    const plan = buildReconciliationPlan({
      existing: [],
      deadlines: [deadline("notif-1", "2027-03-15")],
      enabled: true,
      today: "2027-03-13",
    });
    expect(plan.create.map((reminder) => reminder.intervalDays)).toEqual([1]);
    expect(plan.create[0]?.scheduledFor).toBe("2027-03-14");
  });

  it("cancels pending reminders when the deadline date is revised and creates new reminders", () => {
    const fromPlan = buildReconciliationPlan({
      existing: [],
      deadlines: [deadline("notif-1", "2027-03-15")],
      enabled: true,
      today: "2027-03-01",
    });
    const existing = fromPlan.create.map((reminder, index) =>
      existingReminder(`rem-${index}`, {
        intervalDays: reminder.intervalDays,
        deadlineDate: new Date(`${reminder.deadlineDate}T00:00:00.000Z`),
        scheduledFor: new Date(`${reminder.scheduledFor}T00:00:00.000Z`),
      }),
    );

    const moved = buildReconciliationPlan({
      existing,
      deadlines: [deadline("notif-1", "2027-04-20")],
      enabled: true,
      today: "2027-03-01",
    });

    expect(moved.cancelReminderIds.sort()).toEqual([
      "rem-0",
      "rem-1",
      "rem-2",
    ]);
    expect(moved.create.map((reminder) => reminder.scheduledFor)).toEqual([
      "2027-04-13",
      "2027-04-17",
      "2027-04-19",
    ]);
  });

  it("does not recreate or resend already sent reminders on revision", () => {
    const existing = [
      existingReminder("rem-sent-7", {
        intervalDays: 7,
        status: "sent",
        sentAt: new Date("2027-03-08T02:00:00.000Z"),
      }),
      existingReminder("rem-sent-3", {
        intervalDays: 3,
        status: "sent",
        sentAt: new Date("2027-03-12T02:00:00.000Z"),
        scheduledFor: new Date("2027-03-12T00:00:00.000Z"),
      }),
    ];

    const plan = buildReconciliationPlan({
      existing,
      deadlines: [deadline("notif-1", "2027-03-15")],
      enabled: true,
      today: "2027-03-13",
    });

    expect(plan.cancelReminderIds).toEqual([]);
    expect(plan.create).toEqual([
      {
        notificationId: "notif-1",
        deadlineDate: "2027-03-15",
        dateStatus: "confirmed",
        intervalDays: 1,
        scheduledFor: "2027-03-14",
      },
    ]);
  });

  it("refreshes date status on matching reminders and cancels when the date is removed", () => {
    const existing = existingReminder("rem-7", { dateStatus: "expected" });
    const confirmed = buildReconciliationPlan({
      existing: [existing],
      deadlines: [deadline("notif-1", "2027-03-15", "confirmed")],
      enabled: true,
      today: "2027-03-01",
    });
    expect(confirmed.refreshDateStatus).toEqual([
      { reminderId: "rem-7", dateStatus: "confirmed" },
    ]);
    expect(confirmed.cancelReminderIds).toEqual([]);
    expect(confirmed.create).toHaveLength(2);

    const removed = buildReconciliationPlan({
      existing: [existing],
      deadlines: [],
      enabled: true,
      today: "2027-03-01",
    });
    expect(removed.cancelReminderIds).toEqual(["rem-7"]);
    expect(removed.create).toEqual([]);
  });

  it("cancels all pending reminders when a user turns reminders off and revives on re-enable", () => {
    const existing = [
      existingReminder("rem-7", { intervalDays: 7 }),
      existingReminder("rem-3", {
        intervalDays: 3,
        scheduledFor: new Date("2027-03-12T00:00:00.000Z"),
      }),
      existingReminder("rem-1", {
        intervalDays: 1,
        scheduledFor: new Date("2027-03-14T00:00:00.000Z"),
      }),
    ];

    const disabled = buildReconciliationPlan({
      existing,
      deadlines: [deadline("notif-1", "2027-03-15")],
      enabled: false,
      today: "2027-03-01",
    });
    expect(disabled.cancelReminderIds.sort()).toEqual([
      "rem-1",
      "rem-3",
      "rem-7",
    ]);
    expect(disabled.create).toEqual([]);
    expect(disabled.reviveReminderIds).toEqual([]);

    const cancelled = existing.map((reminder) => ({
      ...reminder,
      status: "cancelled" as const,
      cancelledAt: new Date("2027-03-01T00:00:00.000Z"),
    }));
    const reenabled = buildReconciliationPlan({
      existing: cancelled,
      deadlines: [deadline("notif-1", "2027-03-15")],
      enabled: true,
      today: "2027-03-02",
    });
    expect(reenabled.reviveReminderIds.sort()).toEqual([
      "rem-1",
      "rem-3",
      "rem-7",
    ]);
    expect(reenabled.create).toEqual([]);
  });

  it("reconciles subscriptions per exam without affecting other exams", async () => {
    const reminders = createFakeReminders();
    const deadlineDate = "2027-03-15";
    addReminderExam(reminders.state, "exam-1", {
      notificationId: "notif-1",
      deadlineDate,
      deadlineStatus: "confirmed",
    });
    addReminderExam(reminders.state, "exam-2", {
      notificationId: "notif-2",
      deadlineDate: "2027-04-10",
      deadlineStatus: "confirmed",
    });
    const sub1 = await reminders.repository.upsertSubscription(
      "user-1",
      "exam-1",
      "user@example.com",
      true,
    );
    const sub2 = await reminders.repository.upsertSubscription(
      "user-1",
      "exam-2",
      "user@example.com",
      true,
    );
    await reconcileExamSubscriptions(
      reminders.repository,
      "exam-1",
      new Date("2026-12-21T10:00:00.000Z"),
    );
    await reconcileExamSubscriptions(
      reminders.repository,
      "exam-2",
      new Date("2026-12-21T10:00:00.000Z"),
    );
    expect(sub1 && sub2).toBeTruthy();
    expect(
      (await reminders.repository.getSubscription("user-1", "exam-1"))
        ?.reminders,
    ).toHaveLength(3);

    // A revision removes exam-1's deadline only; exam-2 remains pending.
    setReminderDeadline(reminders.state, "exam-1", null);
    await reminders.repository.upsertSubscription(
      "user-1",
      "exam-1",
      "user@example.com",
      false,
    );
    await reconcileExamSubscriptions(
      reminders.repository,
      "exam-1",
      new Date("2026-12-22T10:00:00.000Z"),
    );
    const exam1After = await reminders.repository.getSubscription(
      "user-1",
      "exam-1",
    );
    const exam2After = await reminders.repository.getSubscription(
      "user-1",
      "exam-2",
    );
    expect(exam1After?.reminders.every((r) => r.status === "cancelled")).toBe(
      true,
    );
    expect(exam2After?.reminders.every((r) => r.status === "pending")).toBe(
      true,
    );
  });
});

describe("Phase 4 reminder delivery", () => {
  function createDueReminderFixture() {
    const reminders = createFakeReminders();
    addReminderExam(reminders.state, "exam-1", {
      notificationId: "notif-1",
      notificationTitle: "ISRO ICRB 2027",
      deadlineDate: "2027-03-15",
      deadlineStatus: "expected",
    });
    return reminders;
  }

  async function subscribeAndPlan(
    reminders: ReturnType<typeof createFakeReminders>,
  ) {
    await reminders.repository.upsertSubscription(
      "user-1",
      "exam-1",
      "candidate@example.com",
      true,
    );
    await reconcileExamSubscriptions(
      reminders.repository,
      "exam-1",
      new Date("2026-12-21T10:00:00.000Z"),
    );
  }

  it("sends exactly one email per user, deadline date, and interval", async () => {
    const reminders = createDueReminderFixture();
    await subscribeAndPlan(reminders);
    const sentEmails: ReminderEmailMessage[] = [];
    const sender: ReminderEmailSender = {
      send(message) {
        sentEmails.push(message);
        return Promise.resolve({
          providerMessageId: `msg-${sentEmails.length}`,
        });
      },
    };

    const day7 = await processDueReminders(reminders.repository, sender, {
      now: new Date("2027-03-08T02:00:00.000Z"),
    });
    expect(day7).toEqual({ claimed: 1, sent: 1, failed: 0 });

    // Running the scheduled job again on the same IST date sends nothing.
    const duplicateDay7 = await processDueReminders(
      reminders.repository,
      sender,
      { now: new Date("2027-03-08T18:00:00.000Z") },
    );
    expect(duplicateDay7).toEqual({ claimed: 0, sent: 0, failed: 0 });

    const day3 = await processDueReminders(reminders.repository, sender, {
      now: new Date("2027-03-12T02:00:00.000Z"),
    });
    expect(day3).toEqual({ claimed: 1, sent: 1, failed: 0 });

    const day1 = await processDueReminders(reminders.repository, sender, {
      now: new Date("2027-03-14T02:00:00.000Z"),
    });
    expect(day1).toEqual({ claimed: 1, sent: 1, failed: 0 });

    expect(sentEmails).toHaveLength(3);
    expect(sentEmails.every((email) => email.to === "candidate@example.com")).toBe(
      true,
    );
    expect(sentEmails.every((email) => email.text.includes("candidate@example.com"))).toBe(
      false,
    );
    expect(sentEmails.every((email) => email.subject.includes("2027-03-15"))).toBe(
      true,
    );
    expect(
      sentEmails.every((email) => email.text.includes("Expected (Estimate)")),
    ).toBe(true);
    expect(new Set(sentEmails.map((email) => email.subject)).size).toBe(1);

    const stored = await reminders.repository.getSubscription("user-1", "exam-1");
    expect(stored?.reminders).toHaveLength(3);
    expect(stored?.reminders.every((r) => r.status === "sent")).toBe(true);
    expect(stored?.reminders.every((r) => r.sentAt !== null)).toBe(true);
    expect(reminders.state.deliveries.size).toBe(3);
  });

  it("marks failed sends without exposing recipient emails and never retries duplicates", async () => {
    const reminders = createDueReminderFixture();
    await subscribeAndPlan(reminders);
    const sender: ReminderEmailSender = {
      send() {
        return Promise.reject(
          new Error("Provider rejected candidate@example.com: bad request"),
        );
      },
    };

    const first = await processDueReminders(reminders.repository, sender, {
      now: new Date("2027-03-08T02:00:00.000Z"),
    });
    expect(first).toEqual({ claimed: 1, sent: 0, failed: 1 });

    const stored = await reminders.repository.getSubscription("user-1", "exam-1");
    const failed = stored?.reminders.find((r) => r.intervalDays === 7);
    expect(failed?.status).toBe("failed");
    expect(failed?.failureReason).toContain("[redacted]");
    expect(failed?.failureReason).not.toContain("candidate@example.com");
    expect(reminders.state.deliveries.get(`${failed?.id}|email`)?.status).toBe(
      "failed",
    );

    const second = await processDueReminders(reminders.repository, sender, {
      now: new Date("2027-03-08T03:00:00.000Z"),
    });
    expect(second.claimed).toBe(0);
    expect(sanitizeFailureMessage(new Error("a@b.com failed"))).toBe(
      "[redacted] failed",
    );
  });

  it("builds an email that makes expected estimates clear and never includes PII", () => {
    const email = buildReminderEmail(
      {
        ...existingReminder("rem-1", {
          deadlineDate: new Date("2027-03-15T00:00:00.000Z"),
          dateStatus: "expected",
          intervalDays: 3,
        }),
        recipientEmail: "candidate@example.com",
        notificationTitle: "ISRO ICRB 2027",
        examName: "ICRB",
        organisationName: "ISRO",
      },
      { clientUrl: "https://cherry.example" },
    );
    expect(email.subject).toContain("2027-03-15");
    expect(email.text).toContain("Expected (Estimate)");
    expect(email.text).toContain("estimate");
    expect(email.text).toContain(
      "https://cherry.example/notifications/notif-1",
    );
    expect(email.text).not.toContain("candidate@example.com");
  });

  it("runs the scheduler on an interval and stops cleanly", async () => {
    vi.useFakeTimers();
    try {
      const reminders = createDueReminderFixture();
      await subscribeAndPlan(reminders);
      let sendCount = 0;
      const sender: ReminderEmailSender = {
        send() {
          sendCount += 1;
          return Promise.resolve({ providerMessageId: `msg-${sendCount}` });
        },
      };
      const claimSpy = vi.spyOn(reminders.repository, "claimDueReminders");
      const scheduler = createReminderScheduler({
        repository: reminders.repository,
        sender,
        intervalMs: 1_000,
        now: () => new Date("2027-03-08T02:00:00.000Z"),
      });

      scheduler.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(sendCount).toBe(1);
      expect(claimSpy).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1_000);
      expect(claimSpy).toHaveBeenCalledTimes(2);
      expect(sendCount).toBe(1);

      scheduler.stop();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(claimSpy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Phase 4 .ics calendar export", () => {
  function createNotificationFixture(): NotificationRecord {
    const now = new Date("2026-12-21T10:00:00.000Z");
    const organisation: OrganisationRecord = {
      id: "org-1",
      name: "ISRO",
      shortName: "ISRO",
      website: "https://isro.gov.in",
      category: "Government",
      createdAt: now,
      updatedAt: now,
    };
    const exam: ExamRecord = {
      id: "exam-1",
      organisationId: "org-1",
      name: "ICRB",
      slug: "icrb",
      description: null,
      organisation,
      createdAt: now,
      updatedAt: now,
    };
    const revision: NotificationRevisionRecord = {
      id: "rev-1",
      notificationId: "notif-1",
      revisionNumber: 1,
      title: "ISRO ICRB 2027",
      advtNumber: null,
      vacancies: 100,
      summary: null,
      rulesSummary: null,
      isVerified: false,
      verifiedById: null,
      verifiedAt: null,
      createdById: "admin-1",
      evidenceDocumentId: null,
      evidencePage: null,
      evidenceQuote: null,
      createdAt: now,
    };
    const dates: RecruitmentDateRecord[] = [
      {
        id: "date-1",
        notificationId: "notif-1",
        revisionNumber: 1,
        label: "Apply By",
        dateType: "application_end",
        dateValue: new Date("2027-03-15T00:00:00.000Z"),
        status: "expected",
        source: "https://isro.gov.in/notice?a=1,b=2",
        sourceDocumentId: null,
        evidencePage: null,
        evidenceQuote: null,
        fetchedAt: now,
        verifiedById: null,
        verifiedAt: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "date-2",
        notificationId: "notif-1",
        revisionNumber: 1,
        label: "Exam Date",
        dateType: "exam_date",
        dateValue: new Date("2027-04-20T00:00:00.000Z"),
        status: "confirmed",
        source: null,
        sourceDocumentId: null,
        evidencePage: null,
        evidenceQuote: null,
        fetchedAt: now,
        verifiedById: null,
        verifiedAt: null,
        createdAt: now,
        updatedAt: now,
      },
      // Old revision date should not be exported.
      {
        id: "date-old",
        notificationId: "notif-1",
        revisionNumber: 0,
        label: "Old Apply By",
        dateType: "application_end",
        dateValue: new Date("2027-01-01T00:00:00.000Z"),
        status: "expected",
        source: null,
        sourceDocumentId: null,
        evidencePage: null,
        evidenceQuote: null,
        fetchedAt: now,
        verifiedById: null,
        verifiedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ];
    return {
      id: "notif-1",
      examId: "exam-1",
      title: "ISRO, ICRB; 2027",
      advtNumber: null,
      currentRevisionNumber: 1,
      createdAt: now,
      updatedAt: now,
      exam,
      revisions: [revision],
      sourceDocuments: [],
      dates,
    };
  }

  it("exports RFC 5545 all-day events with CRLF, escaping, folding, estimate labels, and Google Calendar dates", () => {
    const ics = buildNotificationCalendarIcs(createNotificationFixture(), {
      generatedAt: new Date("2026-12-21T10:00:00.000Z"),
      clientUrl: "https://cherry.example",
    });

    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics).toContain("PRODID:-//Cherry//Recruitment Calendar//EN");
    expect(ics).toContain("CALSCALE:GREGORIAN");
    expect(ics).toContain("METHOD:PUBLISH");
    expect(ics).toContain("DTSTAMP:20261221T100000Z");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270315");
    expect(ics).toContain("DTEND;VALUE=DATE:20270316");
    expect(ics).toContain("UID:notification-notif-1-date-date-1@cherry.local");
    expect(ics).toContain("SUMMARY:ISRO\\, ICRB\\; 2027 — Apply By (Expected — estimate)");
    expect(ics).toContain("DESCRIPTION:");
    expect(ics).toContain("Expected (Estimate)");
    const unfolded = ics.replace(/\r\n[ \t]/gu, "");
    expect(unfolded).toContain("Verify on the official source");
    expect(unfolded).toContain("https://isro.gov.in/notice?a=1\\,b=2");
    expect(unfolded).toContain(
      "URL:https://cherry.example/notifications/notif-1",
    );
    expect(ics).toContain("DTSTART;VALUE=DATE:20270420");
    expect(ics).toContain("DTEND;VALUE=DATE:20270421");
    expect(ics).not.toContain("Old Apply By");
    expect(ics).not.toContain("20270101");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/gu, "")).not.toMatch(/[\r\n]/u);

    const physicalLines = ics.split("\r\n");
    for (const line of physicalLines) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }
    expect(physicalLines.some((line) => line.startsWith(" "))).toBe(true);
  });

  it("exports reminder deadline calendars and escapes newlines", () => {
    const ics = buildReminderCalendarIcs(
      [
        {
          uidKey: "notif-1-2027-03-15",
          notificationId: "notif-1",
          title: "ISRO ICRB 2027",
          deadlineDate: "2027-03-15",
          dateStatus: "expected",
        },
      ],
      {
        generatedAt: new Date("2026-12-21T10:00:00.000Z"),
        clientUrl: "https://cherry.example",
      },
    );
    expect(ics).toContain("X-WR-CALNAME:Cherry Reminders");
    expect(ics).toContain("UID:deadline-notif-1-2027-03-15@cherry.local");
    expect(ics).toContain(
      "SUMMARY:ISRO ICRB 2027 — Application deadline (Expected — estimate)",
    );
    expect(ics).toContain("DTSTART;VALUE=DATE:20270315");
    expect(ics).toContain("DTEND;VALUE=DATE:20270316");
    expect(ics).toContain("Expected (Estimate)");
    expect(ics).toContain("URL:https://cherry.example/notifications/notif-1");
  });

    it("exports an empty valid calendar when no dates exist", () => {
    const ics = buildNotificationCalendarIcs(
      { ...createNotificationFixture(), dates: [] },
      { generatedAt: new Date("2026-12-21T10:00:00.000Z") },
    );
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("END:VCALENDAR\r\n");
    expect(ics).not.toContain("BEGIN:VEVENT");
  });
});

const adminId = randomUUID();
const userId = randomUUID();
const userBId = randomUUID();

const tokens: Record<string, VerifiedToken> = {
  admin: {
    userId: adminId,
    emailVerified: true,
    isAnonymous: false,
    isAdmin: true,
  },
  user: { userId, emailVerified: true, isAnonymous: false },
  userB: { userId: userBId, emailVerified: true, isAnonymous: false },
  unconfirmed: {
    userId: randomUUID(),
    emailVerified: false,
    isAnonymous: false,
  },
};

function auth(req: request.Test, token = "user"): request.Test {
  return req.set("Authorization", `Bearer ${token}`);
}

function parseTextBody(
  res: request.Response,
  callback: (error: Error | null, body: unknown) => void,
): void {
  let data = "";
  res.setEncoding("utf8");
  res.on("data", (chunk: string) => {
    data += chunk;
  });
  res.on("end", () => callback(null, data));
}

interface ReminderAppOptions {
  state?: FakeReminderState;
  reminders?: ReminderRepository;
}

function createRecruitmentFixture(reminderState: FakeReminderState) {
  const now = new Date("2026-12-21T10:00:00.000Z");
  const notificationId = "01950f4b-8f8b-7123-8abc-1234567890aa";
  const examId = "01950f4b-8f8b-7123-8abc-1234567890ac";
  const title = "ISRO ICRB 2027";

  function makeNotification(
    currentRevisionNumber: number,
    dates: RecruitmentDateRecord[],
  ): NotificationRecord {
    const revision: NotificationRevisionRecord = {
      id: randomUUID(),
      notificationId,
      revisionNumber: currentRevisionNumber,
      title,
      advtNumber: null,
      vacancies: null,
      summary: null,
      rulesSummary: null,
      isVerified: false,
      verifiedById: null,
      verifiedAt: null,
      createdById: adminId,
      evidenceDocumentId: null,
      evidencePage: null,
      evidenceQuote: null,
      createdAt: now,
    };
    return {
      id: notificationId,
      examId,
      title,
      advtNumber: null,
      currentRevisionNumber,
      createdAt: now,
      updatedAt: now,
      revisions: [revision],
      sourceDocuments: [],
      dates,
    };
  }

  let currentRevision = 1;
  let dates: RecruitmentDateRecord[] = [];

  const repo = {
    getNotificationById(id: string) {
      if (id !== notificationId) return Promise.resolve(null);
      return Promise.resolve(makeNotification(currentRevision, dates));
    },
    reviseNotification(_actorId: string, id: string, input: { title: string }) {
      if (id !== notificationId) return Promise.resolve(null);
      currentRevision += 1;
      dates = [];
      setReminderDeadline(reminderState, examId, null);
      return Promise.resolve({
        ...makeNotification(currentRevision, dates),
        title: input.title,
      });
    },
    addRecruitmentDate(
      _actorId: string,
      id: string,
      input: {
        label: string;
        dateType: RecruitmentDateRecord["dateType"];
        dateValue?: string | null;
        status: RecruitmentDateRecord["status"];
        source?: string | null;
      },
    ) {
      if (id !== notificationId) return Promise.resolve(null);
      const record: RecruitmentDateRecord = {
        id: randomUUID(),
        notificationId,
        revisionNumber: currentRevision,
        label: input.label,
        dateType: input.dateType,
        dateValue: input.dateValue
          ? new Date(`${input.dateValue}T00:00:00.000Z`)
          : null,
        status: input.status,
        source: input.source ?? null,
        sourceDocumentId: null,
        evidencePage: null,
        evidenceQuote: null,
        fetchedAt: now,
        verifiedById: null,
        verifiedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      dates = [...dates, record];
      if (
        record.dateType === "application_end" &&
        record.dateValue &&
        input.dateValue
      ) {
        setReminderDeadline(reminderState, examId, {
          notificationId,
          dateValue: input.dateValue,
          dateStatus: input.status,
        });
      }
      return Promise.resolve(record);
    },
    listOrganisations: () => Promise.resolve({ items: [], nextCursor: null }),
    createOrganisation: () => Promise.resolve({} as OrganisationRecord),
    listExams: () => Promise.resolve({ items: [], nextCursor: null }),
    createExam: () => Promise.resolve({} as ExamRecord),
    listNotifications: () =>
      Promise.resolve({ items: [], nextCursor: null }),
    createNotification: () => Promise.resolve({} as NotificationRecord),
    verifyNotification: () => Promise.resolve(null),
    addSourceDocument: () => Promise.resolve({} as SourceDocumentRecord),
    verifyRecruitmentDate: () => Promise.resolve(null),
    listAuditLogs: () =>
      Promise.resolve({ items: [] as AuditLogRecord[], nextCursor: null }),
  } as unknown as RecruitmentRepository;

  return { repo, notificationId, examId, title };
}

function setupReminderApp(options: ReminderAppOptions = {}) {
  const fake = createFakeReminders();
  const state = options.state ?? fake.state;
  const reminders = options.reminders ?? fake.repository;
  const accounts = createFakeAccounts();
  const recruitment = createRecruitmentFixture(state);
  const app = createApp({
    health: createStubHealth(),
    auth: createFakeVerifier(tokens),
    accounts: accounts.repository,
    reminders,
    recruitment: recruitment.repo,
    config: {
      corsOrigins: ["http://localhost:3000"],
      trustProxy: false,
      clientUrl: "http://localhost:3000",
    },
  });
  return { app, state, reminders, recruitment };
}

describe("Phase 4 reminder routes", () => {
  const exam1 = randomUUID();
  const exam2 = randomUUID();
  const examDeadline = "2027-03-15";

  function prepareExams(state: FakeReminderState) {
    addReminderExam(state, exam1, {
      notificationId: randomUUID(),
      notificationTitle: "Exam One Notification",
      deadlineDate: examDeadline,
      deadlineStatus: "expected",
    });
    addReminderExam(state, exam2, {
      notificationId: randomUUID(),
      notificationTitle: "Exam Two Notification",
      deadlineDate: "2027-04-10",
      deadlineStatus: "confirmed",
    });
  }

  it("requires authentication, confirmed email, and valid bodies", async () => {
    const { app, state } = setupReminderApp();
    prepareExams(state);

    const unauth = await request(app).get("/api/v1/reminders/subscriptions");
    expect(unauth.status).toBe(401);
    expect(ApiErrorSchema.parse(unauth.body)).toBeTruthy();

    const unconfirmed = await auth(
      request(app).get("/api/v1/reminders/subscriptions"),
      "unconfirmed",
    );
    expect(unconfirmed.status).toBe(403);

    const invalid = await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${exam1}`),
    ).send({ enabled: "yes", recipientEmail: "not-an-email" });
    expect(invalid.status).toBe(400);

    const missing = await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${randomUUID()}`),
    ).send({ enabled: true, recipientEmail: "user@example.com" });
    expect(missing.status).toBe(404);
  });

  it("creates a per-exam subscription with IST reminders and isolates users", async () => {
    const { app, state } = setupReminderApp();
    prepareExams(state);

    const created = await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${exam1}`),
    ).send({ enabled: true, recipientEmail: "Candidate@Example.com" });
    expect(created.status).toBe(200);
    const parsed = ReminderSubscriptionResponseSchema.parse(created.body);
    expect(parsed.subscription.examId).toBe(exam1);
    expect(parsed.subscription.recipientEmail).toBe("candidate@example.com");
    expect(parsed.subscription.enabled).toBe(true);
    expect(parsed.subscription.reminders).toHaveLength(3);
    const byInterval = new Map(
      parsed.subscription.reminders.map((reminder) => [
        reminder.intervalDays,
        reminder,
      ]),
    );
    expect(byInterval.get(7)?.scheduledFor).toBe("2027-03-08");
    expect(byInterval.get(3)?.scheduledFor).toBe("2027-03-12");
    expect(byInterval.get(1)?.scheduledFor).toBe("2027-03-14");
    expect(byInterval.get(7)?.deadlineDate).toBe(examDeadline);
    expect(byInterval.get(7)?.dateStatus).toBe("expected");
    expect(parsed.subscription.reminders.every((r) => r.status === "pending")).toBe(
      true,
    );

    const stateRes = await auth(
      request(app).get(`/api/v1/reminders/subscriptions/${exam1}`),
    );
    expect(stateRes.status).toBe(200);
    const stateParsed = ReminderSubscriptionStateResponseSchema.parse(
      stateRes.body,
    );
    expect(stateParsed.subscription?.id).toBe(parsed.subscription.id);

    const list = await auth(request(app).get("/api/v1/reminders/subscriptions"));
    expect(list.status).toBe(200);
    expect(
      ReminderSubscriptionListResponseSchema.parse(list.body).items,
    ).toHaveLength(1);

    const userBState = await auth(
      request(app).get(`/api/v1/reminders/subscriptions/${exam1}`),
      "userB",
    );
    expect(userBState.status).toBe(200);
    expect(
      ReminderSubscriptionStateResponseSchema.parse(userBState.body)
        .subscription,
    ).toBeNull();
    const userBList = await auth(
      request(app).get("/api/v1/reminders/subscriptions"),
      "userB",
    );
    expect(
      ReminderSubscriptionListResponseSchema.parse(userBList.body).items,
    ).toEqual([]);
  });

  it("turns reminders off per exam without affecting other exams and revives on re-enable", async () => {
    const { app, state } = setupReminderApp();
    prepareExams(state);

    const first = await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${exam1}`),
    ).send({ enabled: true, recipientEmail: "user@example.com" });
    expect(first.status).toBe(200);
    const firstParsed = ReminderSubscriptionResponseSchema.parse(first.body);
    const firstIds = firstParsed.subscription.reminders
      .map((r) => r.id)
      .sort();

    const second = await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${exam2}`),
    ).send({ enabled: true, recipientEmail: "user@example.com" });
    expect(second.status).toBe(200);
    expect(
      ReminderSubscriptionResponseSchema.parse(second.body).subscription
        .reminders,
    ).toHaveLength(3);

    const disabled = await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${exam1}`),
    ).send({ enabled: false, recipientEmail: "user@example.com" });
    expect(disabled.status).toBe(200);
    const disabledParsed = ReminderSubscriptionResponseSchema.parse(
      disabled.body,
    );
    expect(disabledParsed.subscription.enabled).toBe(false);
    expect(
      disabledParsed.subscription.reminders.every(
        (r) => r.status === "cancelled" && r.cancelledAt !== null,
      ),
    ).toBe(true);

    const exam2AfterOff = await auth(
      request(app).get(`/api/v1/reminders/subscriptions/${exam2}`),
    );
    expect(
      ReminderSubscriptionStateResponseSchema.parse(exam2AfterOff.body)
        .subscription?.reminders.every((r) => r.status === "pending"),
    ).toBe(true);

    const reenabled = await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${exam1}`),
    ).send({ enabled: true, recipientEmail: "user@example.com" });
    expect(reenabled.status).toBe(200);
    const reenabledParsed = ReminderSubscriptionResponseSchema.parse(
      reenabled.body,
    );
    expect(reenabledParsed.subscription.reminders).toHaveLength(3);
    expect(
      reenabledParsed.subscription.reminders.map((r) => r.id).sort(),
    ).toEqual(firstIds);
    expect(
      reenabledParsed.subscription.reminders.every(
        (r) => r.status === "pending" && r.cancelledAt === null,
      ),
    ).toBe(true);
  });

  it("serves public notification .ics and authenticated reminder .ics exports", async () => {
    const { app, state, recruitment } = setupReminderApp();
    prepareExams(state);
    await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${exam1}`),
    ).send({ enabled: true, recipientEmail: "user@example.com" });
    await auth(
      request(app).put(`/api/v1/reminders/subscriptions/${exam2}`),
    ).send({ enabled: true, recipientEmail: "user@example.com" });

    // Seed the public notification with dates for calendar export.
    await recruitment.repo.addRecruitmentDate?.(
      adminId,
      recruitment.notificationId,
      {
        label: "Apply By",
        dateType: "application_end",
        dateValue: "2027-03-15",
        status: "expected",
        source: "https://example.gov.in/notice",
      },
    );

    const publicIcs = await request(app)
      .get(
        `/api/v1/recruitment/notifications/${recruitment.notificationId}/calendar.ics`,
      )
      .parse(parseTextBody);
    expect(publicIcs.status).toBe(200);
    expect(publicIcs.headers["content-type"]).toContain("text/calendar");
    expect(publicIcs.headers["content-disposition"]).toContain(".ics");
    const publicBody = (
      publicIcs.body as unknown as string
    ).replace(/\r\n[ \t]/gu, "");
    expect(publicBody).toContain("BEGIN:VCALENDAR\r\n");
    expect(publicBody).toContain("DTSTART;VALUE=DATE:20270315");
    expect(publicBody).toContain("Expected — estimate");
    expect(publicBody).toContain("X-WR-CALNAME:ISRO ICRB 2027");
    expect(publicBody).toContain(
      `URL:http://localhost:3000/notifications/${recruitment.notificationId}`,
    );

    const missingIcs = await request(app).get(
      `/api/v1/recruitment/notifications/${randomUUID()}/calendar.ics`,
    );
    expect(missingIcs.status).toBe(404);

    const reminderIcs = await auth(
      request(app).get("/api/v1/reminders/calendar.ics"),
    ).parse(parseTextBody);
    expect(reminderIcs.status).toBe(200);
    expect(reminderIcs.headers["content-type"]).toContain("text/calendar");
    expect(reminderIcs.headers["cache-control"]).toBe("private, no-store");
    const reminderBody = reminderIcs.body as unknown as string;
    expect(reminderBody).toContain("BEGIN:VCALENDAR\r\n");
    expect(reminderBody).toContain("DTSTART;VALUE=DATE:20270315");
    expect(reminderBody).toContain("DTSTART;VALUE=DATE:20270410");

    const unauthIcs = await request(app).get("/api/v1/reminders/calendar.ics");
    expect(unauthIcs.status).toBe(401);
  });

  it("cancels pending reminders on admin notification revision and schedules new ones when the date is added", async () => {
    const { app, state, recruitment } = setupReminderApp();
    prepareExams(state);
    addReminderExam(state, recruitment.examId, {
      notificationId: recruitment.notificationId,
      notificationTitle: recruitment.title,
    });

    // Subscribe to the exam linked to the recruitment notification fixture.
    const subscribed = await auth(
      request(
        app,
      ).put(`/api/v1/reminders/subscriptions/${recruitment.examId}`),
    ).send({ enabled: true, recipientEmail: "user@example.com" });
    expect(subscribed.status).toBe(200);

    // Give it an initial apply-by date.
    const firstDate = await auth(
      request(
        app,
      ).post(
        `/api/v1/admin/notifications/${recruitment.notificationId}/dates`,
      ),
      "admin",
    ).send({
      label: "Apply By",
      dateType: "application_end",
      dateValue: "2027-03-15",
      status: "expected",
    });
    expect(firstDate.status).toBe(201);
    const beforeRevision = await auth(
      request(app).get(
        `/api/v1/reminders/subscriptions/${recruitment.examId}`,
      ),
    );
    expect(beforeRevision.status).toBe(200);
    const beforeSub = ReminderSubscriptionStateResponseSchema.parse(
      beforeRevision.body,
    ).subscription;
    expect(beforeSub?.reminders).toHaveLength(3);
    expect(beforeSub?.reminders.every((r) => r.status === "pending")).toBe(true);

    const revised = await auth(
      request(
        app,
      ).post(
        `/api/v1/admin/notifications/${recruitment.notificationId}/revisions`,
      ),
      "admin",
    ).send({ title: "ISRO ICRB 2027 (Corrigendum)" });
    expect(revised.status).toBe(201);
    expect(
      NotificationResponseSchema.parse(revised.body).notification
        .currentRevisionNumber,
    ).toBe(2);

    const afterRevision = await auth(
      request(app).get(
        `/api/v1/reminders/subscriptions/${recruitment.examId}`,
      ),
    );
    expect(afterRevision.status).toBe(200);
    const afterRevisionSub = ReminderSubscriptionStateResponseSchema.parse(
      afterRevision.body,
    ).subscription;
    expect(afterRevisionSub?.reminders).toHaveLength(3);
    expect(
      afterRevisionSub?.reminders.every((r) => r.status === "cancelled"),
    ).toBe(true);

    const newDate = await auth(
      request(
        app,
      ).post(
        `/api/v1/admin/notifications/${recruitment.notificationId}/dates`,
      ),
      "admin",
    ).send({
      label: "Apply By (Revised)",
      dateType: "application_end",
      dateValue: "2027-04-20",
      status: "confirmed",
      source: "https://example.gov.in/corrigendum",
    });
    expect(newDate.status).toBe(201);

    const afterNewDate = await auth(
      request(app).get(
        `/api/v1/reminders/subscriptions/${recruitment.examId}`,
      ),
    );
    expect(afterNewDate.status).toBe(200);
    const afterNewDateSub = ReminderSubscriptionStateResponseSchema.parse(
      afterNewDate.body,
    ).subscription;
    expect(afterNewDateSub?.reminders).toHaveLength(6);
    const pending = afterNewDateSub?.reminders.filter(
      (r) => r.status === "pending",
    );
    expect(pending).toHaveLength(3);
    const intervals = new Map(
      (pending ?? []).map((r: Reminder) => [r.intervalDays, r]),
    );
    expect(intervals.get(7)?.scheduledFor).toBe("2027-04-13");
    expect(intervals.get(3)?.scheduledFor).toBe("2027-04-17");
    expect(intervals.get(1)?.scheduledFor).toBe("2027-04-19");
    expect(intervals.get(7)?.deadlineDate).toBe("2027-04-20");
    expect(intervals.get(7)?.dateStatus).toBe("confirmed");
    expect(
      afterNewDateSub?.reminders.filter((r) => r.status === "cancelled"),
    ).toHaveLength(3);
  });
});

