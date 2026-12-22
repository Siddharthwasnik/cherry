import {
  normalizeTopicTitle as normalizeTopicKey,
  type DateStatus,
  type StudyPlanDay,
  type StudyPlanState,
  type StudyPlanSummary,
  type StudyPlanTask,
  type StudyTopicOverlap,
} from "@cherry/shared";
import type { AccountRepository } from "../repositories/account.repository.js";
import type {
  SyllabusItemRecord,
  TrackedExamRecord,
  TrackerRepository,
} from "../repositories/tracker.repository.js";
import {
  MS_PER_DAY,
  formatDateOnly,
  istDateOnly,
  subtractDays,
} from "./reminder.service.js";

/**
 * Find the earliest upcoming exam_date for a tracked exam (excluding archived).
 * Returns null if no exam_date exists or the exam is archived.
 */
function findEarliestExamDate(
  exam: TrackedExamRecord,
): { date: string; status: DateStatus } | null {
  if (exam.status === "archived") {
    return null;
  }
  const dates = exam.dates
    .filter(
      (d): d is typeof d & { dateValue: Date } =>
        d.dateType === "exam_date" && d.dateValue !== null,
    )
    .map((d) => ({
      date: formatDateOnly(d.dateValue),
      status: d.status,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (dates.length === 0) {
    return null;
  }

  const today = istDateOnly();
  const upcoming = dates.find((d) => d.date >= today);
  if (upcoming) {
    return upcoming;
  }
  // Fall back to the earliest date if all are in the past
  return dates[0] ?? null;
}

/**
 * Build the study plan from a user's tracked exams and syllabus items.
 *
 * Returns the plan response conforming to StudyPlanResponseSchema.
 */
export async function buildStudyPlan(
  tracker: TrackerRepository,
  accounts: AccountRepository,
  userId: string,
): Promise<{
  state: StudyPlanState;
  message: string;
  today: string;
  summary: StudyPlanSummary;
  days: StudyPlanDay[];
  overlaps: StudyTopicOverlap[];
  passedExams: Array<{
    examId: string;
    examName: string;
    daysSincePassed: number;
  }>;
}> {
  // 1. List all active (non-archived) exams for the user
  const allExams = await tracker.listAllExamsForExport(userId);
  const activeExams = allExams.filter(
    (exam) => exam.status !== "archived",
  );

  // 2. Determine the overall state
  if (activeExams.length === 0) {
    return {
      state: "no_exams",
      message: "No tracked exams found. Add an exam to start planning.",
      today: istDateOnly(),
      summary: {
        remainingUniqueTopics: 0,
        sharedTopicCount: 0,
        streakCurrent: 0,
        streakLongest: 0,
        lastActivityDate: null,
        state: "no_exams" as const,
        message: "No tracked exams found. Add an exam to start planning.",
      },
      days: [],
      overlaps: [],
      passedExams: [],
    };
  }

  // 3. For each active exam, find its exam_date and remaining syllabus items
  const today = istDateOnly();
  const examPlanInfos = activeExams.map((exam) => {
    const examDateInfo = findEarliestExamDate(exam);
    const syllabusItems = exam.syllabusItems.filter(
      (item) => !item.isCompleted,
    );

    return {
      exam,
      examDateInfo,
      syllabusItems,
    };
  });

  // 4. Identify exams whose exam date has already passed. Only upcoming exams
  // (or exams without a known date) contribute topics to the plan.
  const daysBetween = (from: string, to: string): number =>
    Math.ceil(
      (new Date(`${to}T00:00:00.000Z`).getTime() -
        new Date(`${from}T00:00:00.000Z`).getTime()) /
        MS_PER_DAY,
    );

  const passedExams = examPlanInfos
    .filter(
      (info) =>
        info.examDateInfo !== null && info.examDateInfo.date < today,
    )
    .map((info) => ({
      examId: info.exam.id,
      examName: info.exam.name,
      daysSincePassed: daysBetween(info.examDateInfo!.date, today),
    }));

  // 5. If all non-archived exams have passed their dates, return a clear
  // terminal state instead of generating a broken plan.
  if (passedExams.length === activeExams.length) {
    const message = `All tracked exams have passed. ${passedExams
      .map(
        (exam) =>
          `${exam.examName} passed ${exam.daysSincePassed} day${exam.daysSincePassed !== 1 ? "s" : ""} ago`,
      )
      .join("; ")}.`;
    return {
      state: "exam_passed" as const,
      message,
      today,
      summary: {
        remainingUniqueTopics: 0,
        sharedTopicCount: 0,
        streakCurrent: 0,
        streakLongest: 0,
        lastActivityDate: null,
        state: "exam_passed" as const,
        message,
      },
      days: [],
      overlaps: [],
      passedExams,
    };
  }

  const planningExamInfos = examPlanInfos.filter(
    (info) =>
      info.examDateInfo === null || info.examDateInfo.date >= today,
  );

  // 6. Collect completedAt timestamps for streak calculation
  const completedDates = new Set<string>();
  for (const exam of allExams) {
    for (const item of exam.syllabusItems) {
      if (item.completedAt) {
        completedDates.add(istDateOnly(item.completedAt));
      }
    }
  }

  // 9. Group remaining syllabus items across active exams by normalized topic key
  interface TopicPlanEntry {
    topicKey: string;
    title: string;
    linkedExamIds: string[];
    linkedSyllabusItemIds: string[];
    earliestExamDate: string | null;
    earliestExamDateStatus: DateStatus | null;
  }

  const topicEntries = new Map<string, TopicPlanEntry>();

  for (const info of planningExamInfos) {
    for (const item of info.syllabusItems) {
      const topicKey = normalizeTopicKey(item.title);
      let entry = topicEntries.get(topicKey);
      if (!entry) {
        entry = {
          topicKey,
          title: item.title,
          linkedExamIds: [],
          linkedSyllabusItemIds: [],
          earliestExamDate: null,
          earliestExamDateStatus: null,
        };
        topicEntries.set(topicKey, entry);
      }
      if (!entry.linkedExamIds.includes(info.exam.id)) {
        entry.linkedExamIds.push(info.exam.id);
      }
      entry.linkedSyllabusItemIds.push(item.id);
      if (
        info.examDateInfo &&
        (entry.earliestExamDate === null ||
          info.examDateInfo.date < entry.earliestExamDate)
      ) {
        entry.earliestExamDate = info.examDateInfo.date;
        entry.earliestExamDateStatus = info.examDateInfo.status;
      }
    }
  }

  const allTopicEntries = Array.from(topicEntries.values());
  const { streakCurrent, streakLongest } = computeStreak(completedDates, today);

  if (allTopicEntries.length === 0) {
    const hasCompletedItems = activeExams.some((exam) =>
      exam.syllabusItems.some((item) => item.isCompleted),
    );
    const state: StudyPlanState = hasCompletedItems
      ? "all_topics_completed"
      : "no_topics";
    const message = hasCompletedItems
      ? "All tracked syllabus topics are completed."
      : "Add syllabus topics to your exams to generate a study plan.";
    return {
      state,
      message,
      today,
      summary: {
        remainingUniqueTopics: 0,
        sharedTopicCount: 0,
        streakCurrent,
        streakLongest,
        lastActivityDate: computeLastActivityDate(completedDates, today),
        state,
        message,
      },
      days: [],
      overlaps: [],
      passedExams,
    };
  }

  // 10. Determine the study window and distribute unique topics across days
  const futureExamDates = planningExamInfos
    .map((info) => info.examDateInfo?.date)
    .filter((date): date is string => date !== undefined && date >= today)
    .sort((a, b) => a.localeCompare(b));
  const studyEndDate = futureExamDates[0] ?? null;

  let totalDays = 30;
  if (studyEndDate) {
    const diffDays = Math.ceil(
      (new Date(`${studyEndDate}T00:00:00.000Z`).getTime() -
        new Date(`${today}T00:00:00.000Z`).getTime()) /
        MS_PER_DAY,
    );
    totalDays = Math.min(Math.max(diffDays + 1, 1), 366);
  }

  const sortedTopics = allTopicEntries.slice().sort((a, b) =>
    (a.earliestExamDate ?? "9999-12-31").localeCompare(
      b.earliestExamDate ?? "9999-12-31",
    ),
  );
  const topicsPerDay = Math.max(1, Math.ceil(sortedTopics.length / totalDays));

  const studyDays: StudyPlanDay[] = [];
  let dayDate = today;
  let topicIndex = 0;

  for (let d = 0; d < totalDays && topicIndex < sortedTopics.length; d++) {
    const tasksForDay: StudyPlanTask[] = [];
    for (let i = 0; i < topicsPerDay && topicIndex < sortedTopics.length; i++) {
      const topic = sortedTopics[topicIndex]!;
      topicIndex++;
      const status =
        topic.earliestExamDateStatus ??
        (topic.earliestExamDate
          ? findExamDateStatus(topic.earliestExamDate, allExams)
          : null);
      tasksForDay.push({
        taskId: topic.linkedSyllabusItemIds[0] ?? crypto.randomUUID(),
        topicKey: topic.topicKey,
        title: topic.title,
        planDate: dayDate,
        shared:
          topic.linkedExamIds.length > 1 ||
          topic.linkedSyllabusItemIds.length > 1,
        linkedExamIds: topic.linkedExamIds,
        linkedSyllabusItemIds: topic.linkedSyllabusItemIds,
        examDate: topic.earliestExamDate,
        examDateStatus: status,
        isEstimate: status === "expected",
        isCompleted: false,
      });
    }

    studyDays.push({
      date: dayDate,
      tasks: tasksForDay,
      totalTopics: allTopicEntries.length,
      completedTopics: countCompletedTasks(tasksForDay),
    });
    dayDate = addISTDay(dayDate);
  }

  // 11. Compute summary
  const sharedTopicCount = allTopicEntries.filter(
    (t) => t.linkedExamIds.length > 1,
  ).length;

  const allTopicKeysScheduled = new Set<string>();
  for (const day of studyDays) {
    for (const task of day.tasks) {
      allTopicKeysScheduled.add(task.topicKey);
    }
  }
  const remainingUniqueTopics =
    allTopicEntries.length - allTopicKeysScheduled.size;

  // 12. Build overlap groups: topics that appear in multiple exams
  const overlapGroups: StudyTopicOverlap[] = allTopicEntries
    .filter((entry) => entry.linkedExamIds.length > 1)
    .map((entry) => ({
      topicKey: entry.topicKey,
      title: entry.title,
      linkedExamIds: entry.linkedExamIds,
      linkedSyllabusItemCount: entry.linkedSyllabusItemIds.length,
      scheduledEarliestDate: entry.earliestExamDate,
    }));

  // 13. Build the final response
  const state: StudyPlanState =
    activeExams.length === 0 ? "no_exams" : "active";

  let message = "";
  if (remainingUniqueTopics === 0 && studyDays.length > 0) {
    message = "All remaining topics are scheduled. Great work!";
  } else if (studyDays.length === 0) {
    message = "No study plan can be generated. Add syllabus topics to get started.";
  } else {
    message = `Plan generated for ${
      studyDays.length
    } day${studyDays.length !== 1 ? "s" : ""} starting ${today}.`;
  }

  return {
    state,
    message,
    today,
    summary: {
      remainingUniqueTopics,
      sharedTopicCount,
      streakCurrent,
      streakLongest,
      lastActivityDate: computeLastActivityDate(completedDates, today),
      state,
      message,
    },
    days: studyDays,
    overlaps: overlapGroups,
    passedExams,
  };
}

/**
 * Find the date status for a given exam date.
 */
function findExamDateStatus(
  dateValue: string,
  allExams: TrackedExamRecord[],
): DateStatus | null {
  for (const exam of allExams) {
    const match = exam.dates.find(
      (d) => d.dateValue !== null && formatDateOnly(d.dateValue) === dateValue,
    );
    if (match) {
      return match.status;
    }
  }
  return null;
}

/**
 * Count how many tasks are marked completed.
 */
function countCompletedTasks(tasks: StudyPlanTask[]): number {
  return tasks.filter((t) => t.isCompleted).length;
}

/**
 * Compute current and longest streaks of consecutive IST days with completions.
 * Today-grace: if today has no completions yet, the streak continues from yesterday.
 */
function computeStreak(
  completedDates: Set<string>,
  today: string,
): { streakCurrent: number; streakLongest: number } {
  // Today-grace: if today has no completion yet, the streak continues from yesterday.
  const start = completedDates.has(today) ? today : subtractDays(today, 1);
  let streakCurrent = 0;
  let cursor = start;
  while (completedDates.has(cursor)) {
    streakCurrent++;
    cursor = subtractDays(cursor, 1);
  }

  let streakLongest = 0;
  let runLength = 0;
  let previous: string | null = null;
  for (const date of Array.from(completedDates).sort()) {
    if (previous !== null && subtractDays(date, 1) === previous) {
      runLength++;
    } else {
      runLength = 1;
    }
    if (runLength > streakLongest) {
      streakLongest = runLength;
    }
    previous = date;
  }

  return { streakCurrent, streakLongest };
}

/**
 * Compute the last activity date from completed timestamps.
 */
function computeLastActivityDate(
  completedDates: Set<string>,
  today: string,
): string | null {
  const pastDates = Array.from(completedDates)
    .filter((date) => date <= today)
    .sort();
  return pastDates[pastDates.length - 1] ?? null;
}

function addISTDay(dateStr: string): string {
  const [year = 1970, month = 1, day = 1] = dateStr.split("-").map(Number);
  const base = Date.UTC(year, month - 1, day);
  return new Date(base + MS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * Apply multiple syllabus item completions atomically.
 * Marks specified items as completed with completedAt = now (IST date-only).
 */
export async function applySyllabusCompletionBatch(
  tracker: TrackerRepository,
  userId: string,
  examId: string,
  syllabusItemIds: string[],
): Promise<{
  updated: SyllabusItemRecord[];
  allItems: SyllabusItemRecord[];
}> {
  const result = await tracker.applySyllabusCompletionBatch(
    userId,
    examId,
    syllabusItemIds,
  );
  return {
    updated: result.updated,
    allItems: result.allItems,
  };
}