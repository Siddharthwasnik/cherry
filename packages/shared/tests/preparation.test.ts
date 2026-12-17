import { describe, expect, it } from "vitest";
import {
  addDaysToDateOnly,
  createApplicationDocumentSchema,
  createApplicationSchema,
  createMockTestSchema,
  createStudyLogSchema,
  createSubjectSchema,
  createTaskSchema,
  createTopicSchema,
  daysBetweenDateOnly,
  markTopicRevisedSchema,
  MAX_DOCUMENT_SIZE_BYTES,
  mockTestSectionSchema,
  studyLogQuerySchema,
  taskListQuerySchema,
  updateApplicationDocumentSchema,
  updateApplicationSchema,
  updateMockTestSchema,
  updateSubjectSchema,
  updateTaskSchema,
  updateTopicSchema,
  uploadUrlRequestSchema,
} from "../src";

describe("shared date-only arithmetic", () => {
  it("adds and subtracts calendar days across month/year boundaries", () => {
    expect(addDaysToDateOnly("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDaysToDateOnly("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDaysToDateOnly("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("rejects invalid dates", () => {
    expect(() => addDaysToDateOnly("2026-02-30", 1)).toThrow();
    expect(() => daysBetweenDateOnly("2026-01-01", "bad")).toThrow();
  });

  it("counts whole days between dates", () => {
    expect(daysBetweenDateOnly("2026-12-17", "2026-12-17")).toBe(0);
    expect(daysBetweenDateOnly("2026-12-17", "2027-01-01")).toBe(15);
    expect(daysBetweenDateOnly("2027-01-01", "2026-12-17")).toBe(-15);
  });
});

describe("shared syllabus schemas", () => {
  it("validates subjects with trimmed names and rejects extra fields", () => {
    const parsed = createSubjectSchema.parse({ opportunityId: "opp-1", name: "  Polity  " });
    expect(parsed.name).toBe("Polity");
    expect(createSubjectSchema.safeParse({ opportunityId: "opp-1", name: " " }).success).toBe(false);
    expect(
      createSubjectSchema.safeParse({ opportunityId: "opp-1", name: "Polity", userId: "x" }).success
    ).toBe(false);
    expect(updateSubjectSchema.safeParse({ order: 2 }).success).toBe(true);
  });

  it("validates topic fields, status, strength and resources", () => {
    const parsed = createTopicSchema.parse({
      name: "  Fundamental Rights ",
      order: 1,
      strength: "weak",
      questionsSolved: 40,
      resources: [{ label: "PYQs", url: "https://example.com/pyq.pdf" }],
    });
    expect(parsed.name).toBe("Fundamental Rights");
    expect(createTopicSchema.safeParse({ name: "X", status: "finished" }).success).toBe(false);
    expect(createTopicSchema.safeParse({ name: "X", questionsSolved: -1 }).success).toBe(false);
    expect(
      createTopicSchema.safeParse({
        name: "X",
        resources: [{ label: "Bad", url: "not-a-url" }],
      }).success
    ).toBe(false);
    expect(createTopicSchema.safeParse({ name: "X", resources: [] }).success).toBe(true);
  });

  it("allows clearing nullable topic fields and update objects", () => {
    expect(updateTopicSchema.safeParse({ strength: null, revisionIntervalDays: null }).success).toBe(
      true
    );
    expect(updateTopicSchema.safeParse({ resources: [{ label: "Notes", url: "https://a.test" }] }).success).toBe(true);
    expect(updateTopicSchema.safeParse({ lastRevisedAt: "2026-01-01" }).success).toBe(false);
  });

  it("validates the mark-revised payload", () => {
    expect(markTopicRevisedSchema.safeParse({}).success).toBe(true);
    expect(markTopicRevisedSchema.safeParse({ strength: "strong" }).success).toBe(true);
    expect(markTopicRevisedSchema.safeParse({ strength: "excellent" }).success).toBe(false);
  });
});

describe("shared planner schemas", () => {
  it("requires a valid plannedFor date and bounded options", () => {
    expect(createTaskSchema.safeParse({ title: "Revise polity", plannedFor: "2026-12-18" }).success).toBe(
      true
    );
    expect(createTaskSchema.safeParse({ title: "X", plannedFor: "2026-02-30" }).success).toBe(false);
    expect(
      createTaskSchema.safeParse({ title: "X", plannedFor: "2026-12-18", durationMinutes: 2 }).success
    ).toBe(false);
    expect(
      createTaskSchema.safeParse({ title: "X", plannedFor: "2026-12-18", priority: "urgent" }).success
    ).toBe(false);
    expect(
      createTaskSchema.safeParse({ title: "X", plannedFor: "2026-12-18", completedAt: "2026-12-18" })
        .success
    ).toBe(false);
  });

  it("supports partial task updates and rejects unknown keys", () => {
    expect(updateTaskSchema.safeParse({ status: "done" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ priority: null, opportunityId: null }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ userId: "other" }).success).toBe(false);
  });

  it("validates the date range on task and log queries", () => {
    expect(taskListQuerySchema.parse({}).sort).toBe("planned");
    expect(taskListQuerySchema.safeParse({ from: "2026-12-14", to: "2026-12-20" }).success).toBe(true);
    expect(taskListQuerySchema.safeParse({ from: "2026-12-21", to: "2026-12-20" }).success).toBe(false);
    expect(taskListQuerySchema.safeParse({ sort: "deadline" }).success).toBe(false);
    expect(studyLogQuerySchema.safeParse({ from: "2026-12-20", to: "2026-12-19" }).success).toBe(false);
    expect(studyLogQuerySchema.safeParse({ from: "2026-12-19", to: "2026-12-20" }).success).toBe(true);
  });

  it("validates study logs", () => {
    expect(createStudyLogSchema.safeParse({ studiedOn: "2026-12-17", minutes: 45 }).success).toBe(true);
    expect(createStudyLogSchema.safeParse({ studiedOn: "2026-12-17", minutes: 0 }).success).toBe(false);
    expect(createStudyLogSchema.safeParse({ studiedOn: "17-12-2026", minutes: 30 }).success).toBe(false);
    expect(
      createStudyLogSchema.safeParse({ studiedOn: "2026-12-17", minutes: 30, minutesNote: "x" }).success
    ).toBe(false);
  });
});

describe("shared application schemas", () => {
  it("validates application upserts and updates", () => {
    expect(createApplicationSchema.safeParse({ opportunityId: "opp-1" }).success).toBe(true);
    expect(
      createApplicationSchema.safeParse({
        opportunityId: "opp-1",
        status: "applied",
        feePaid: true,
        feeAmount: 1000,
        referenceNumber: "REF-123",
        appliedAt: "2026-12-17",
      }).success
    ).toBe(true);
    expect(createApplicationSchema.safeParse({ opportunityId: "opp-1", status: "submitted" }).success).toBe(
      false
    );
    expect(createApplicationSchema.safeParse({ opportunityId: "opp-1", feeAmount: -5 }).success).toBe(false);
    expect(
      createApplicationSchema.safeParse({ opportunityId: "opp-1", appliedAt: "2026-13-01" }).success
    ).toBe(false);
    expect(updateApplicationSchema.safeParse({ referenceNumber: null }).success).toBe(true);
    expect(updateApplicationSchema.safeParse({ opportunityId: "other" }).success).toBe(false);
  });

  it("validates document labels and statuses", () => {
    expect(createApplicationDocumentSchema.safeParse({ label: "Photo ID" }).success).toBe(true);
    expect(createApplicationDocumentSchema.safeParse({ label: "" }).success).toBe(false);
    expect(updateApplicationDocumentSchema.safeParse({ status: "verified" }).success).toBe(true);
    expect(updateApplicationDocumentSchema.safeParse({ status: "missing" }).success).toBe(false);
    expect(updateApplicationDocumentSchema.safeParse({ storagePath: "/etc/passwd" }).success).toBe(false);
  });

  it("validates upload-url requests against the content-type allowlist and size cap", () => {
    const defaults = uploadUrlRequestSchema.parse({});
    expect(defaults.contentType).toBe("application/pdf");
    expect(uploadUrlRequestSchema.safeParse({ contentType: "image/png", sizeBytes: 1024 }).success).toBe(true);
    expect(uploadUrlRequestSchema.safeParse({ contentType: "text/html" }).success).toBe(false);
    expect(
      uploadUrlRequestSchema.safeParse({ sizeBytes: MAX_DOCUMENT_SIZE_BYTES + 1 }).success
    ).toBe(false);
  });
});

describe("shared analytics schemas", () => {
  it("requires section correct counts not to exceed total questions", () => {
    expect(
      mockTestSectionSchema.safeParse({ section: "Reasoning", totalQuestions: 30, correct: 24 }).success
    ).toBe(true);
    expect(
      mockTestSectionSchema.safeParse({ section: "Reasoning", totalQuestions: 30, correct: 31 }).success
    ).toBe(false);
  });

  it("validates mock tests and enforces score <= maxScore", () => {
    const valid = {
      name: "Full length mock 1",
      takenOn: "2026-12-17",
      score: 120,
      maxScore: 200,
      accuracyPercent: 72.5,
      timeSpentMinutes: 120,
      sectionBreakdown: [
        { section: "Reasoning", totalQuestions: 30, correct: 24, timeSpentMinutes: 40 },
      ],
    };
    expect(createMockTestSchema.safeParse(valid).success).toBe(true);
    expect(createMockTestSchema.safeParse({ ...valid, score: 250 }).success).toBe(false);
    expect(createMockTestSchema.safeParse({ ...valid, maxScore: 0 }).success).toBe(false);
    expect(createMockTestSchema.safeParse({ ...valid, takenOn: "2026-02-30" }).success).toBe(false);
    expect(createMockTestSchema.safeParse({ ...valid, accuracyPercent: 101 }).success).toBe(false);
    expect(updateMockTestSchema.safeParse({ score: 150 }).success).toBe(true);
    expect(updateMockTestSchema.safeParse({ score: 150, maxScore: 100 }).success).toBe(false);
    expect(updateMockTestSchema.safeParse({ userId: "x" }).success).toBe(false);
  });
});
