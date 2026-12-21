import {
  SyllabusItemSchema,
  SyllabusMutationResponseSchema,
  TrackedExamDateResponseSchema,
  TrackedExamDateSchema,
  TrackedExamDetailSchema,
  TrackedExamListResponseSchema,
  TrackedExamResponseSchema,
  type CreateSyllabusItem,
  type CreateTrackedExam,
  type CreateTrackedExamDate,
  type ListExamsQuery,
  type SyllabusMutationResponse,
  type SyllabusProgress,
  type TrackedExamDateResponse,
  type TrackedExamDetail,
  type TrackedExamListResponse,
  type TrackedExamResponse,
  type UpdateSyllabusItem,
  type UpdateTrackedExam,
  type UpdateTrackedExamDate,
} from "@cherry/shared";
import { ApiError, notFoundError } from "../errors/api-error.js";
import type { AccountRepository } from "../repositories/account.repository.js";
import type {
  SyllabusItemRecord,
  TrackedExamDateRecord,
  TrackedExamRecord,
  TrackerRepository,
} from "../repositories/tracker.repository.js";

function formatDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function todayIstDateOnly(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

function toTrackedExamDate(record: TrackedExamDateRecord) {
  return TrackedExamDateSchema.parse({
    id: record.id,
    trackedExamId: record.trackedExamId,
    label: record.label,
    dateType: record.dateType,
    dateValue: formatDateOnly(record.dateValue),
    status: record.status,
    source: record.source,
    fetchedAt: record.fetchedAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
}

function toSyllabusItem(record: SyllabusItemRecord) {
  return SyllabusItemSchema.parse({
    id: record.id,
    trackedExamId: record.trackedExamId,
    title: record.title,
    isCompleted: record.isCompleted,
    completedAt: record.completedAt ? record.completedAt.toISOString() : null,
    position: record.position,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
}

function computeProgress(items: readonly SyllabusItemRecord[]): SyllabusProgress {
  const completed = items.filter((item) => item.isCompleted).length;
  return { completed, total: items.length };
}

function pickNextDate(dates: readonly TrackedExamDateRecord[]) {
  const dated = dates
    .map((date) => ({
      record: date,
      dateOnly: formatDateOnly(date.dateValue),
    }))
    .filter(
      (entry): entry is { record: TrackedExamDateRecord; dateOnly: string } =>
        entry.dateOnly !== null,
    )
    .sort((a, b) => a.dateOnly.localeCompare(b.dateOnly));

  if (dated.length === 0) {
    return null;
  }

  const today = todayIstDateOnly();
  const upcoming = dated.find((entry) => entry.dateOnly >= today);
  return toTrackedExamDate((upcoming ?? dated[0]!).record);
}

export function toTrackedExamDetail(
  record: TrackedExamRecord,
): TrackedExamDetail {
  return TrackedExamDetailSchema.parse({
    id: record.id,
    name: record.name,
    organization: record.organization,
    status: record.status,
    syllabusProgress: computeProgress(record.syllabusItems),
    nextDate: pickNextDate(record.dates),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    notes: record.notes,
    dates: record.dates.map(toTrackedExamDate),
    syllabusItems: record.syllabusItems.map(toSyllabusItem),
  });
}

function toTrackedExamSummary(record: TrackedExamRecord) {
  return {
    id: record.id,
    name: record.name,
    organization: record.organization,
    status: record.status,
    syllabusProgress: computeProgress(record.syllabusItems),
    nextDate: pickNextDate(record.dates),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function listTrackedExams(
  tracker: TrackerRepository,
  accounts: AccountRepository,
  userId: string,
  query: ListExamsQuery,
): Promise<TrackedExamListResponse> {
  await accounts.ensureUser(userId);
  const { items, nextCursor } = await tracker.listExams(userId, query);
  return TrackedExamListResponseSchema.parse({
    items: items.map(toTrackedExamSummary),
    nextCursor,
  });
}

export async function getTrackedExam(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
): Promise<TrackedExamResponse> {
  const exam = await tracker.findExamById(userId, examId);
  if (!exam) {
    throw notFoundError("Tracked exam not found");
  }
  return TrackedExamResponseSchema.parse({
    exam: toTrackedExamDetail(exam),
  });
}

export async function createTrackedExam(
  tracker: TrackerRepository,
  accounts: AccountRepository,
  userId: string,
  input: CreateTrackedExam,
): Promise<TrackedExamResponse> {
  await accounts.ensureUser(userId);
  const created = await tracker.createExam(userId, input);
  return TrackedExamResponseSchema.parse({
    exam: toTrackedExamDetail(created),
  });
}

export async function updateTrackedExam(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
  input: UpdateTrackedExam,
): Promise<TrackedExamResponse> {
  const updated = await tracker.updateExam(userId, examId, input);
  if (!updated) {
    throw notFoundError("Tracked exam not found");
  }
  return TrackedExamResponseSchema.parse({
    exam: toTrackedExamDetail(updated),
  });
}

export async function deleteTrackedExam(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
): Promise<void> {
  const deleted = await tracker.deleteExam(userId, examId);
  if (!deleted) {
    throw notFoundError("Tracked exam not found");
  }
}

export async function addTrackedExamDate(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
  input: CreateTrackedExamDate,
): Promise<TrackedExamDateResponse> {
  const created = await tracker.addExamDate(userId, examId, input);
  if (!created) {
    throw notFoundError("Tracked exam not found");
  }
  return TrackedExamDateResponseSchema.parse({
    date: toTrackedExamDate(created),
  });
}

export async function updateTrackedExamDate(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
  dateId: string,
  input: UpdateTrackedExamDate,
): Promise<TrackedExamDateResponse> {
  const existing = await tracker.findExamDateById(userId, examId, dateId);
  if (!existing) {
    throw notFoundError("Tracked exam date not found");
  }

  const nextStatus = input.status ?? existing.status;
  const nextSource =
    input.source !== undefined ? input.source : existing.source;
  const nextDateValue =
    input.dateValue !== undefined
      ? input.dateValue
      : formatDateOnly(existing.dateValue);

  if (
    nextStatus !== "expected" &&
    (nextSource === null || nextSource.length === 0)
  ) {
    throw new ApiError(
      400,
      "BAD_REQUEST",
      "Source is required for announced, confirmed or revised dates",
      { source: ["Source is required for announced, confirmed or revised dates"] },
    );
  }

  if (
    (nextStatus === "confirmed" || nextStatus === "revised") &&
    nextDateValue === null
  ) {
    throw new ApiError(
      400,
      "BAD_REQUEST",
      "A date value is required for confirmed or revised dates",
      { dateValue: ["A date value is required for confirmed or revised dates"] },
    );
  }

  const updated = await tracker.updateExamDate(userId, examId, dateId, input);
  if (!updated) {
    throw notFoundError("Tracked exam date not found");
  }

  return TrackedExamDateResponseSchema.parse({
    date: toTrackedExamDate(updated),
  });
}

export async function deleteTrackedExamDate(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
  dateId: string,
): Promise<void> {
  const deleted = await tracker.deleteExamDate(userId, examId, dateId);
  if (!deleted) {
    throw notFoundError("Tracked exam date not found");
  }
}

export async function addSyllabusItem(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
  input: CreateSyllabusItem,
): Promise<SyllabusMutationResponse> {
  const result = await tracker.addSyllabusItem(userId, examId, input);
  if (!result) {
    throw notFoundError("Tracked exam not found");
  }
  return SyllabusMutationResponseSchema.parse({
    item: toSyllabusItem(result.item),
    progress: computeProgress(result.allItems),
  });
}

export async function updateSyllabusItem(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
  itemId: string,
  input: UpdateSyllabusItem,
): Promise<SyllabusMutationResponse> {
  const result = await tracker.updateSyllabusItem(
    userId,
    examId,
    itemId,
    input,
  );
  if (!result) {
    throw notFoundError("Syllabus item not found");
  }
  return SyllabusMutationResponseSchema.parse({
    item: toSyllabusItem(result.item),
    progress: computeProgress(result.allItems),
  });
}

export async function deleteSyllabusItem(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
  itemId: string,
): Promise<{ progress: SyllabusProgress }> {
  const allItems = await tracker.deleteSyllabusItem(userId, examId, itemId);
  if (!allItems) {
    throw notFoundError("Syllabus item not found");
  }
  return { progress: computeProgress(allItems) };
}
