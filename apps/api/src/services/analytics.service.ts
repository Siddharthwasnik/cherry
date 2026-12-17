import type { TaskStatus, TopicStatus, TopicStrength } from "@cherry/shared";

// ---------------------------------------------------------------------------
// Pure aggregation for the Performance Analytics overview. Routes map Prisma
// rows into these structural inputs (date-only strings, JSON parsed
// defensively) so every number shown on the dashboard is computed here and
// covered by unit tests.
// ---------------------------------------------------------------------------

export interface AnalyticsStudyLogInput {
  studiedOn: string;
  minutes: number;
  subjectName: string | null;
  opportunityTitle: string | null;
}

export interface AnalyticsMockTestInput {
  id: string;
  name: string;
  takenOn: string;
  score: number;
  maxScore: number;
  accuracyPercent: number | null;
  timeSpentMinutes: number | null;
  opportunityId: string | null;
  opportunityTitle: string | null;
  sectionBreakdown: Array<{
    section: string;
    totalQuestions: number;
    correct: number;
    timeSpentMinutes?: number;
  }>;
}

export interface AnalyticsTopicInput {
  id: string;
  name: string;
  subjectName: string;
  opportunityId: string;
  opportunityTitle: string;
  status: TopicStatus;
  strength: TopicStrength | null;
  questionsSolved: number;
  nextRevisionAt: string | null;
}

export interface AnalyticsTaskInput {
  status: TaskStatus;
}

export interface AnalyticsOverviewInput {
  logs: AnalyticsStudyLogInput[];
  mockTests: AnalyticsMockTestInput[];
  topics: AnalyticsTopicInput[];
  tasks: AnalyticsTaskInput[];
}

export interface AccuracyPoint {
  mockTestId: string;
  name: string;
  takenOn: string;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  timeSpentMinutes: number | null;
  opportunityId: string | null;
  opportunityTitle: string | null;
}

export interface TimeBySubject {
  subject: string;
  minutes: number;
  hours: number;
}

export interface TimeByOpportunity {
  opportunityTitle: string;
  minutes: number;
  hours: number;
}

export interface SectionBreakdownPoint {
  section: string;
  totalQuestions: number;
  correct: number;
  accuracyPercent: number;
  timeSpentMinutes: number;
}

export interface WeakTopic {
  id: string;
  name: string;
  subjectName: string;
  opportunityId: string;
  opportunityTitle: string;
  status: TopicStatus;
  strength: TopicStrength | null;
  questionsSolved: number;
  nextRevisionAt: string | null;
}

export interface AnalyticsOverview {
  totals: {
    studyMinutes: number;
    studyHours: number;
    tasksTotal: number;
    tasksCompleted: number;
    mockTestCount: number;
    averageAccuracyPercent: number | null;
    topicsTotal: number;
    topicsRevised: number;
    questionsSolved: number;
  };
  accuracyTrend: AccuracyPoint[];
  timeBySubject: TimeBySubject[];
  timeByOpportunity: TimeByOpportunity[];
  sectionBreakdown: SectionBreakdownPoint[];
  weakTopics: WeakTopic[];
}

const UNLINKED_SUBJECT = "General";
const UNLINKED_OPPORTUNITY = "Unlinked";

export function roundTo1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Accuracy for a mock test: the stored override when present, otherwise
 * `score / maxScore` as a percentage. Rounded to one decimal place.
 */
export function computeAccuracyPercent(
  score: number,
  maxScore: number,
  storedAccuracyPercent: number | null | undefined
): number {
  if (typeof storedAccuracyPercent === "number" && Number.isFinite(storedAccuracyPercent)) {
    return roundTo1(storedAccuracyPercent);
  }
  if (maxScore <= 0) return 0;
  return roundTo1((score / maxScore) * 100);
}

function groupMinutes(
  logs: AnalyticsStudyLogInput[],
  keyOf: (log: AnalyticsStudyLogInput) => string
): Array<{ key: string; minutes: number }> {
  const totals = new Map<string, number>();
  for (const log of logs) {
    const key = keyOf(log);
    totals.set(key, (totals.get(key) ?? 0) + log.minutes);
  }
  return [...totals.entries()]
    .map(([key, minutes]) => ({ key, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.key.localeCompare(b.key));
}

function aggregateSections(mockTests: AnalyticsMockTestInput[]): SectionBreakdownPoint[] {
  const totals = new Map<
    string,
    { totalQuestions: number; correct: number; timeSpentMinutes: number }
  >();

  for (const test of mockTests) {
    for (const section of test.sectionBreakdown) {
      const existing = totals.get(section.section) ?? {
        totalQuestions: 0,
        correct: 0,
        timeSpentMinutes: 0,
      };
      existing.totalQuestions += section.totalQuestions;
      existing.correct += section.correct;
      existing.timeSpentMinutes += section.timeSpentMinutes ?? 0;
      totals.set(section.section, existing);
    }
  }

  return [...totals.entries()]
    .map(([section, value]) => ({
      section,
      totalQuestions: value.totalQuestions,
      correct: value.correct,
      accuracyPercent:
        value.totalQuestions > 0 ? roundTo1((value.correct / value.totalQuestions) * 100) : 0,
      timeSpentMinutes: value.timeSpentMinutes,
    }))
    .sort(
      (a, b) =>
        b.totalQuestions - a.totalQuestions ||
        a.accuracyPercent - b.accuracyPercent ||
        a.section.localeCompare(b.section)
    );
}

export function buildAnalyticsOverview(input: AnalyticsOverviewInput): AnalyticsOverview {
  const { logs, mockTests, topics, tasks } = input;

  const studyMinutes = logs.reduce((sum, log) => sum + log.minutes, 0);
  const questionsSolved = topics.reduce((sum, topic) => sum + topic.questionsSolved, 0);

  const accuracyTrend: AccuracyPoint[] = [...mockTests]
    .sort((a, b) => a.takenOn.localeCompare(b.takenOn) || a.name.localeCompare(b.name))
    .map((test) => ({
      mockTestId: test.id,
      name: test.name,
      takenOn: test.takenOn,
      score: test.score,
      maxScore: test.maxScore,
      accuracyPercent: computeAccuracyPercent(test.score, test.maxScore, test.accuracyPercent),
      timeSpentMinutes: test.timeSpentMinutes,
      opportunityId: test.opportunityId,
      opportunityTitle: test.opportunityTitle,
    }));

  const averageAccuracyPercent =
    accuracyTrend.length > 0
      ? roundTo1(
          accuracyTrend.reduce((sum, point) => sum + point.accuracyPercent, 0) /
            accuracyTrend.length
        )
      : null;

  const timeBySubject: TimeBySubject[] = groupMinutes(
    logs,
    (log) => log.subjectName ?? UNLINKED_SUBJECT
  ).map((entry) => ({
    subject: entry.key,
    minutes: entry.minutes,
    hours: roundTo1(entry.minutes / 60),
  }));

  const timeByOpportunity: TimeByOpportunity[] = groupMinutes(
    logs,
    (log) => log.opportunityTitle ?? UNLINKED_OPPORTUNITY
  ).map((entry) => ({
    opportunityTitle: entry.key,
    minutes: entry.minutes,
    hours: roundTo1(entry.minutes / 60),
  }));

  const weakTopics: WeakTopic[] = topics
    .filter((topic) => topic.strength === "weak")
    .sort(
      (a, b) =>
        a.questionsSolved - b.questionsSolved ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id)
    )
    .map((topic) => ({
      id: topic.id,
      name: topic.name,
      subjectName: topic.subjectName,
      opportunityId: topic.opportunityId,
      opportunityTitle: topic.opportunityTitle,
      status: topic.status,
      strength: topic.strength,
      questionsSolved: topic.questionsSolved,
      nextRevisionAt: topic.nextRevisionAt,
    }));

  return {
    totals: {
      studyMinutes,
      studyHours: roundTo1(studyMinutes / 60),
      tasksTotal: tasks.length,
      tasksCompleted: tasks.filter((task) => task.status === "done").length,
      mockTestCount: mockTests.length,
      averageAccuracyPercent,
      topicsTotal: topics.length,
      topicsRevised: topics.filter((topic) => topic.status === "revised").length,
      questionsSolved,
    },
    accuracyTrend,
    timeBySubject,
    timeByOpportunity,
    sectionBreakdown: aggregateSections(mockTests),
    weakTopics,
  };
}
