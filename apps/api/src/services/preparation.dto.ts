import type {
  Application,
  ApplicationDocument,
  MockTest,
  Opportunity,
  RecruitmentDate,
  StudyLog,
  StudyTask,
  SyllabusSubject,
  SyllabusTopic,
} from "@prisma/client";
import type { ResourceLink } from "@cherry/shared";
import { formatDateOnly } from "../utils/dates";
import { computeNextDeadline, type UpcomingDate } from "./dto";

// ---------------------------------------------------------------------------
// Syllabus
// ---------------------------------------------------------------------------

/** Reads stored JSON resources defensively; malformed entries are dropped. */
export function parseTopicResources(value: unknown): ResourceLink[] {
  if (!Array.isArray(value)) return [];

  const resources: ResourceLink[] = [];
  for (const item of value) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.label === "string" && typeof record.url === "string") {
      resources.push({ label: record.label, url: record.url });
    }
  }
  return resources;
}

export function serializeSyllabusTopic(topic: SyllabusTopic) {
  return {
    id: topic.id,
    subjectId: topic.subjectId,
    name: topic.name,
    order: topic.order,
    status: topic.status,
    strength: topic.strength,
    questionsSolved: topic.questionsSolved,
    revisionIntervalDays: topic.revisionIntervalDays,
    lastRevisedAt: topic.lastRevisedAt ? formatDateOnly(topic.lastRevisedAt) : null,
    nextRevisionAt: topic.nextRevisionAt ? formatDateOnly(topic.nextRevisionAt) : null,
    resources: parseTopicResources(topic.resources),
    createdAt: topic.createdAt.toISOString(),
    updatedAt: topic.updatedAt.toISOString(),
  };
}

export type SyllabusSubjectRecord = SyllabusSubject & { topics: SyllabusTopic[] };

export function serializeSyllabusSubject(subject: SyllabusSubjectRecord) {
  return {
    id: subject.id,
    opportunityId: subject.opportunityId,
    name: subject.name,
    order: subject.order,
    topics: [...subject.topics]
      .sort(
        (a, b) =>
          a.order - b.order ||
          a.createdAt.getTime() - b.createdAt.getTime() ||
          a.name.localeCompare(b.name)
      )
      .map(serializeSyllabusTopic),
    createdAt: subject.createdAt.toISOString(),
    updatedAt: subject.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Planner
// ---------------------------------------------------------------------------

export interface NearestDeadline extends UpcomingDate {
  /** Whole days from today (IST) to the deadline; 0 means today. */
  daysAway: number;
}

export type StudyTaskRecord = StudyTask & {
  opportunity: Pick<Opportunity, "id" | "title"> | null;
  topic: Pick<SyllabusTopic, "id" | "name"> | null;
};

export function serializeStudyTask(task: StudyTaskRecord, nearestDeadline: NearestDeadline | null) {
  return {
    id: task.id,
    title: task.title,
    notes: task.notes,
    plannedFor: formatDateOnly(task.plannedFor),
    durationMinutes: task.durationMinutes,
    priority: task.priority,
    status: task.status,
    completedAt: task.completedAt?.toISOString() ?? null,
    opportunityId: task.opportunityId,
    opportunityTitle: task.opportunity?.title ?? null,
    topicId: task.topicId,
    topicName: task.topic?.name ?? null,
    nearestDeadline,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export type StudyLogRecord = StudyLog & {
  opportunity: Pick<Opportunity, "id" | "title"> | null;
  topic: (Pick<SyllabusTopic, "id" | "name"> & {
    subject: { name: string; opportunity: Pick<Opportunity, "id" | "title"> };
  }) | null;
};

export function serializeStudyLog(log: StudyLogRecord) {
  return {
    id: log.id,
    studiedOn: formatDateOnly(log.studiedOn),
    minutes: log.minutes,
    notes: log.notes,
    opportunityId: log.opportunityId ?? log.topic?.subject.opportunity.id ?? null,
    opportunityTitle: log.opportunity?.title ?? log.topic?.subject.opportunity.title ?? null,
    topicId: log.topicId,
    topicName: log.topic?.name ?? null,
    subjectName: log.topic?.subject.name ?? null,
    createdAt: log.createdAt.toISOString(),
  };
}

export type ReminderRecord = SyllabusTopic & {
  subject: SyllabusSubject & { opportunity: Pick<Opportunity, "id" | "title"> };
};

export function serializeReminder(topic: ReminderRecord, daysOverdue: number) {
  return {
    topicId: topic.id,
    topicName: topic.name,
    subjectId: topic.subjectId,
    subjectName: topic.subject.name,
    opportunityId: topic.subject.opportunityId,
    opportunityTitle: topic.subject.opportunity.title,
    nextRevisionAt: topic.nextRevisionAt ? formatDateOnly(topic.nextRevisionAt) : null,
    daysOverdue,
    strength: topic.strength,
    status: topic.status,
  };
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

export type ApplicationDocumentRecord = ApplicationDocument;

export function serializeApplicationDocument(document: ApplicationDocumentRecord) {
  return {
    id: document.id,
    applicationId: document.applicationId,
    label: document.label,
    status: document.status,
    hasFile: document.storagePath !== null,
    uploadedAt: document.uploadedAt?.toISOString() ?? null,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}

export type ApplicationRecord = Application & {
  opportunity: Pick<
    Opportunity,
    "id" | "title" | "organization" | "category" | "recruitmentStatus"
  > & { dates: RecruitmentDate[] };
  documents: ApplicationDocument[];
};

export function serializeApplication(application: ApplicationRecord) {
  return {
    id: application.id,
    opportunityId: application.opportunityId,
    status: application.status,
    feePaid: application.feePaid,
    feeAmount: application.feeAmount,
    referenceNumber: application.referenceNumber,
    appliedAt: application.appliedAt ? formatDateOnly(application.appliedAt) : null,
    notes: application.notes,
    opportunity: {
      id: application.opportunity.id,
      title: application.opportunity.title,
      organization: application.opportunity.organization,
      category: application.opportunity.category,
      recruitmentStatus: application.opportunity.recruitmentStatus,
    },
    deadline: computeNextDeadline(application.opportunity.dates),
    documents: [...application.documents]
      .sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.label.localeCompare(b.label)
      )
      .map(serializeApplicationDocument),
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

export type MockTestRecord = MockTest & {
  opportunity: Pick<Opportunity, "id" | "title"> | null;
};

export function serializeMockTest(mockTest: MockTestRecord) {
  return {
    id: mockTest.id,
    name: mockTest.name,
    takenOn: formatDateOnly(mockTest.takenOn),
    score: mockTest.score,
    maxScore: mockTest.maxScore,
    accuracyPercent: mockTest.accuracyPercent,
    timeSpentMinutes: mockTest.timeSpentMinutes,
    opportunityId: mockTest.opportunityId,
    opportunityTitle: mockTest.opportunity?.title ?? null,
    sectionBreakdown: parseSectionBreakdown(mockTest.sectionBreakdown),
    createdAt: mockTest.createdAt.toISOString(),
    updatedAt: mockTest.updatedAt.toISOString(),
  };
}

/** Reads stored section breakdown JSON defensively; malformed entries are dropped. */
export function parseSectionBreakdown(value: unknown): Array<{
  section: string;
  totalQuestions: number;
  correct: number;
  timeSpentMinutes?: number;
}> {
  if (!Array.isArray(value)) return [];
  const sections: Array<{
    section: string;
    totalQuestions: number;
    correct: number;
    timeSpentMinutes?: number;
  }> = [];

  for (const item of value) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    if (
      typeof record.section !== "string" ||
      typeof record.totalQuestions !== "number" ||
      typeof record.correct !== "number"
    ) {
      continue;
    }
    sections.push({
      section: record.section,
      totalQuestions: record.totalQuestions,
      correct: record.correct,
      ...(typeof record.timeSpentMinutes === "number"
        ? { timeSpentMinutes: record.timeSpentMinutes }
        : {}),
    });
  }
  return sections;
}
