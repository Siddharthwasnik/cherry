import {
  StudyPlanResponseSchema,
  UpdateStudyPlanTaskResponseSchema,
  normalizeTopicTitle,
  type TrackedExamStatus,
} from "@cherry/shared";
import type { TrackedExamRecord } from "../repositories/tracker.repository.js";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import type { VerifiedToken } from "../auth/token-verifier.js";
import {
  createFakeAccounts,
  createFakeTracker,
  createFakeVerifier,
  createStubHealth,
} from "./helpers/fake-accounts.js";

const userId = randomUUID();
const confirmedToken = "confirmed-token";
const unconfirmedToken = "unconfirmed-token";
const anonymousToken = "anonymous-token";

const tokens: Record<string, VerifiedToken> = {
  [confirmedToken]: { userId, emailVerified: true, isAnonymous: false },
  [unconfirmedToken]: { userId, emailVerified: false, isAnonymous: false },
  [anonymousToken]: { userId, emailVerified: false, isAnonymous: true },
};

function setupApp() {
  const accounts = createFakeAccounts();
  const tracker = createFakeTracker();
  const app = createApp({
    health: createStubHealth(),
    auth: createFakeVerifier(tokens),
    accounts: accounts.repository,
    tracker: tracker.repository,
    config: {
      corsOrigins: ["http://localhost:3000"],
      trustProxy: false,
    },
  });
  return { app, tracker };
}

function authenticated(
  testRequest: request.Test,
  token = confirmedToken,
): request.Test {
  return testRequest.set("Authorization", `Bearer ${token}`);
}

function errorMessage(response: request.Response): string {
  return (response.body as { error: { message: string } }).error.message;
}

async function seedExam(
  tracker: ReturnType<typeof createFakeTracker>,
  options: {
    name: string;
    examDate: string;
    dateStatus?: "expected" | "announced" | "confirmed";
    syllabusItems: string[];
    status?: TrackedExamStatus;
  },
): Promise<{
  exam: TrackedExamRecord;
  syllabusItemIds: string[];
}> {
  const exam = await tracker.repository.createExam(userId, {
    name: options.name,
    status: options.status ?? "saved",
  });
  await tracker.repository.addExamDate(userId, exam.id, {
    label: "Exam date",
    dateType: "exam_date",
    dateValue: options.examDate,
    status: options.dateStatus ?? "announced",
    source: "https://example.gov.in/notice",
  });
  const syllabusItemIds: string[] = [];
  for (const title of options.syllabusItems) {
    const created = await tracker.repository.addSyllabusItem(
      userId,
      exam.id,
      { title },
    );
    if (!created) {
      throw new Error("Failed to add syllabus item");
    }
    syllabusItemIds.push(created.item.id);
  }
  return { exam, syllabusItemIds };
}

describe("study plan routes", () => {
  it("requires a permanent account with confirmed email", async () => {
    const { app } = setupApp();

    expect(
      (await request(app).get("/api/v1/me/study-plan")).status,
    ).toBe(401);
    const unconfirmed = await authenticated(
      request(app).get("/api/v1/me/study-plan"),
      unconfirmedToken,
    );
    expect(unconfirmed.status).toBe(403);
    expect(errorMessage(unconfirmed)).toBe("Email confirmation required");
    const anonymous = await authenticated(
      request(app).get("/api/v1/me/study-plan"),
      anonymousToken,
    );
    expect(anonymous.status).toBe(403);
    expect(errorMessage(anonymous)).toBe("A permanent account is required");
  });

  it("builds a shared-topic plan from active exams and excludes archived ones", async () => {
    const { app, tracker } = setupApp();
    const examA = await seedExam(tracker, {
      name: "UPSC CSE 2027",
      examDate: "2099-01-01",
      dateStatus: "confirmed",
      syllabusItems: ["Data Structures", "Indian Polity"],
    });
    const examB = await seedExam(tracker, {
      name: "GATE CS 2027",
      examDate: "2099-03-01",
      dateStatus: "announced",
      syllabusItems: ["  data   STRUCTURES  "],
    });
    await seedExam(tracker, {
      name: "Archived Exam",
      examDate: "2099-05-01",
      syllabusItems: ["Archived Topic"],
      status: "archived",
    });

    const response = await authenticated(
      request(app).get("/api/v1/me/study-plan"),
    );

    expect(response.status).toBe(200);
    const plan = StudyPlanResponseSchema.parse(response.body);
    expect(plan.state).toBe("active");
    expect(plan.summary.sharedTopicCount).toBe(1);
    expect(plan.summary.remainingUniqueTopics).toBe(0);
    expect(plan.passedExams).toEqual([]);
    expect(plan.overlaps).toHaveLength(1);
    expect(plan.overlaps[0]).toMatchObject({
      topicKey: "Data Structures",
      linkedSyllabusItemCount: 2,
      scheduledEarliestDate: "2099-01-01",
    });
    expect(normalizeTopicTitle(plan.overlaps[0]?.title ?? "")).toBe(
      "Data Structures",
    );
    expect(new Set(plan.overlaps[0]?.linkedExamIds)).toEqual(
      new Set([examA.exam.id, examB.exam.id]),
    );

    const tasks = plan.days.flatMap((day) => day.tasks);
    expect(tasks).toHaveLength(2);
    const sharedTask = tasks.find((task) => task.shared);
    expect(sharedTask).toMatchObject({
      topicKey: "Data Structures",
      shared: true,
      examDate: "2099-01-01",
      examDateStatus: "confirmed",
      isEstimate: false,
      isCompleted: false,
    });
    expect(sharedTask?.linkedSyllabusItemIds).toHaveLength(2);
    expect(new Set(sharedTask?.linkedExamIds)).toEqual(
      new Set([examA.exam.id, examB.exam.id]),
    );
    const allTitles = tasks.map((task) => normalizeTopicTitle(task.title));
    expect(allTitles).toEqual(
      expect.arrayContaining(["Data Structures", "Indian Polity"]),
    );
    expect(allTitles).not.toContain("Archived Topic");
  });

  it("completes and un-completes linked syllabus items across exams with the documented response shape", async () => {
    const { app, tracker } = setupApp();
    const examA = await seedExam(tracker, {
      name: "Exam A",
      examDate: "2099-01-01",
      syllabusItems: ["Data Structures"],
    });
    const examB = await seedExam(tracker, {
      name: "Exam B",
      examDate: "2099-03-01",
      syllabusItems: ["  data   STRUCTURES  "],
    });

    const initial = await authenticated(
      request(app).get("/api/v1/me/study-plan"),
    );
    const initialPlan = StudyPlanResponseSchema.parse(initial.body);
    const task = initialPlan.days
      .flatMap((day) => day.tasks)
      .find((entry) => entry.topicKey === "Data Structures");
    expect(task).toBeDefined();
    const linkedItemIds = task?.linkedSyllabusItemIds ?? [];
    expect(new Set(linkedItemIds)).toEqual(
      new Set([examA.syllabusItemIds[0], examB.syllabusItemIds[0]]),
    );

    const completed = await authenticated(
      request(app)
        .patch(`/api/v1/me/study-plan/tasks/${task?.taskId}`)
        .send({ isCompleted: true }),
    );

    expect(completed.status).toBe(200);
    const completedBody = UpdateStudyPlanTaskResponseSchema.parse(
      completed.body,
    );
    expect(completedBody.updated).toBe(true);
    expect(completedBody.studyPlan.state).toBe("all_topics_completed");
    expect(completedBody.studyPlan.summary.remainingUniqueTopics).toBe(0);
    expect(completedBody.studyPlan.summary.streakCurrent).toBeGreaterThanOrEqual(
      1,
    );
    expect(completedBody.studyPlan.days).toEqual([]);

    for (const [examId, itemId] of [
      [examA.exam.id, examA.syllabusItemIds[0]],
      [examB.exam.id, examB.syllabusItemIds[0]],
    ] as const) {
      const exam = tracker.exams.get(examId);
      const item = exam?.syllabusItems.find((entry) => entry.id === itemId);
      expect(item?.isCompleted).toBe(true);
      expect(item?.completedAt).toBeInstanceOf(Date);
    }

    const uncompleted = await authenticated(
      request(app)
        .patch(`/api/v1/me/study-plan/tasks/${task?.taskId}`)
        .send({ isCompleted: false }),
    );

    expect(uncompleted.status).toBe(200);
    const uncompletedBody = UpdateStudyPlanTaskResponseSchema.parse(
      uncompleted.body,
    );
    expect(uncompletedBody.updated).toBe(true);
    expect(uncompletedBody.studyPlan.state).toBe("active");
    expect(uncompletedBody.studyPlan.summary.remainingUniqueTopics).toBe(0);
    expect(uncompletedBody.studyPlan.summary.sharedTopicCount).toBe(1);
    expect(
      uncompletedBody.studyPlan.days.flatMap((day) => day.tasks),
    ).toHaveLength(1);

    for (const [examId, itemId] of [
      [examA.exam.id, examA.syllabusItemIds[0]],
      [examB.exam.id, examB.syllabusItemIds[0]],
    ] as const) {
      const exam = tracker.exams.get(examId);
      const item = exam?.syllabusItems.find((entry) => entry.id === itemId);
      expect(item?.isCompleted).toBe(false);
      expect(item?.completedAt).toBeNull();
    }
  });

  it("reports passed exams separately and keeps future exams in the plan", async () => {
    const { app, tracker } = setupApp();
    const passed = await seedExam(tracker, {
      name: "Past Exam 2020",
      examDate: "2020-01-01",
      dateStatus: "confirmed",
      syllabusItems: ["Old Topic"],
    });
    await seedExam(tracker, {
      name: "Future Exam 2099",
      examDate: "2099-01-01",
      dateStatus: "announced",
      syllabusItems: ["Future Topic"],
    });

    const response = await authenticated(
      request(app).get("/api/v1/me/study-plan"),
    );

    expect(response.status).toBe(200);
    const plan = StudyPlanResponseSchema.parse(response.body);
    expect(plan.state).toBe("active");
    expect(plan.passedExams).toHaveLength(1);
    expect(plan.passedExams[0]).toMatchObject({
      examId: passed.exam.id,
      examName: "Past Exam 2020",
    });
    expect(plan.passedExams[0]?.daysSincePassed).toBeGreaterThan(0);
    const taskTitles = plan.days.flatMap((day) =>
      day.tasks.map((task) => task.title),
    );
    expect(taskTitles).toEqual(["Future Topic"]);
  });

  it("returns the exam_passed terminal state when all active exams have passed", async () => {
    const { app, tracker } = setupApp();
    const passed = await seedExam(tracker, {
      name: "Past Exam",
      examDate: "2020-06-15",
      dateStatus: "confirmed",
      syllabusItems: ["Old Topic"],
    });

    const response = await authenticated(
      request(app).get("/api/v1/me/study-plan"),
    );

    expect(response.status).toBe(200);
    const plan = StudyPlanResponseSchema.parse(response.body);
    expect(plan.state).toBe("exam_passed");
    expect(plan.days).toEqual([]);
    expect(plan.overlaps).toEqual([]);
    expect(plan.summary.state).toBe("exam_passed");
    expect(plan.summary.remainingUniqueTopics).toBe(0);
    expect(plan.passedExams[0]).toMatchObject({
      examId: passed.exam.id,
      examName: "Past Exam",
    });
    expect(plan.message).toContain("Past Exam");
  });

  it("returns no_exams when the user has no tracked exams", async () => {
    const { app } = setupApp();

    const response = await authenticated(
      request(app).get("/api/v1/me/study-plan"),
    );

    expect(response.status).toBe(200);
    const plan = StudyPlanResponseSchema.parse(response.body);
    expect(plan.state).toBe("no_exams");
    expect(plan.days).toEqual([]);
    expect(plan.passedExams).toEqual([]);
  });

  it("validates task updates and rejects unknown task ids", async () => {
    const { app, tracker } = setupApp();
    await seedExam(tracker, {
      name: "Future Exam",
      examDate: "2099-01-01",
      syllabusItems: ["Topic"],
    });

    const invalidUuid = await authenticated(
      request(app)
        .patch("/api/v1/me/study-plan/tasks/not-a-uuid")
        .send({ isCompleted: true }),
    );
    expect(invalidUuid.status).toBe(400);

    const missingBody = await authenticated(
      request(app)
        .patch(`/api/v1/me/study-plan/tasks/${randomUUID()}`)
        .send({}),
    );
    expect(missingBody.status).toBe(400);

    const invalidBody = await authenticated(
      request(app)
        .patch(`/api/v1/me/study-plan/tasks/${randomUUID()}`)
        .send({ isCompleted: "yes" }),
    );
    expect(invalidBody.status).toBe(400);

    const missingTask = await authenticated(
      request(app)
        .patch(`/api/v1/me/study-plan/tasks/${randomUUID()}`)
        .send({ isCompleted: true }),
    );
    expect(missingTask.status).toBe(404);
    expect(errorMessage(missingTask)).toBe("Syllabus task not found");
  });
});
