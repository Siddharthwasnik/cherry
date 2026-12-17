import { describe, expect, it } from "vitest";
import {
  buildAnalyticsOverview,
  computeAccuracyPercent,
  roundTo1,
  type AnalyticsOverviewInput,
} from "../services/analytics.service";

const baseInput: AnalyticsOverviewInput = {
  logs: [
    { studiedOn: "2026-12-15", minutes: 60, subjectName: "Polity", opportunityTitle: "UPSC CSE" },
    { studiedOn: "2026-12-16", minutes: 30, subjectName: "History", opportunityTitle: "UPSC CSE" },
    { studiedOn: "2026-12-16", minutes: 45, subjectName: "Polity", opportunityTitle: null },
    { studiedOn: "2026-12-17", minutes: 15, subjectName: null, opportunityTitle: null },
  ],
  mockTests: [
    {
      id: "mock-2",
      name: "Full length 2",
      takenOn: "2026-12-17",
      score: 120,
      maxScore: 200,
      accuracyPercent: 72.45,
      timeSpentMinutes: 120,
      opportunityId: "opp-1",
      opportunityTitle: "UPSC CSE",
      sectionBreakdown: [
        { section: "Reasoning", totalQuestions: 30, correct: 21, timeSpentMinutes: 40 },
        { section: "Polity", totalQuestions: 50, correct: 35, timeSpentMinutes: 50 },
      ],
    },
    {
      id: "mock-1",
      name: "Sectional 1",
      takenOn: "2026-12-10",
      score: 150,
      maxScore: 200,
      accuracyPercent: null,
      timeSpentMinutes: 90,
      opportunityId: null,
      opportunityTitle: null,
      sectionBreakdown: [{ section: "Reasoning", totalQuestions: 20, correct: 10, timeSpentMinutes: 20 }],
    },
  ],
  topics: [
    {
      id: "topic-1",
      name: "Fundamental Rights",
      subjectName: "Polity",
      opportunityId: "opp-1",
      opportunityTitle: "UPSC CSE",
      status: "revised",
      strength: "weak",
      questionsSolved: 40,
      nextRevisionAt: "2026-12-20",
    },
    {
      id: "topic-2",
      name: "Modern History",
      subjectName: "History",
      opportunityId: "opp-1",
      opportunityTitle: "UPSC CSE",
      status: "learning",
      strength: "strong",
      questionsSolved: 100,
      nextRevisionAt: null,
    },
    {
      id: "topic-3",
      name: "Indian Economy",
      subjectName: "Economy",
      opportunityId: "opp-1",
      opportunityTitle: "UPSC CSE",
      status: "learning",
      strength: "weak",
      questionsSolved: 10,
      nextRevisionAt: null,
    },
  ],
  tasks: [{ status: "done" }, { status: "done" }, { status: "todo" }, { status: "skipped" }],
};

describe("computeAccuracyPercent", () => {
  it("prefers the stored accuracy value and rounds to one decimal place", () => {
    expect(computeAccuracyPercent(120, 200, 72.45)).toBe(72.5);
    expect(roundTo1(66.666)).toBe(66.7);
  });

  it("derives accuracy from score / maxScore when no stored value exists", () => {
    expect(computeAccuracyPercent(150, 200, null)).toBe(75);
    expect(computeAccuracyPercent(1, 3, undefined)).toBe(33.3);
  });

  it("returns 0 for a non-positive max score", () => {
    expect(computeAccuracyPercent(10, 0, null)).toBe(0);
  });
});

describe("buildAnalyticsOverview", () => {
  it("aggregates totals across logs, tasks, mock tests and topics", () => {
    const overview = buildAnalyticsOverview(baseInput);
    expect(overview.totals).toEqual({
      studyMinutes: 150,
      studyHours: 2.5,
      tasksTotal: 4,
      tasksCompleted: 2,
      mockTestCount: 2,
      averageAccuracyPercent: 73.8,
      topicsTotal: 3,
      topicsRevised: 1,
      questionsSolved: 150,
    });
  });

  it("orders the accuracy trend by date ascending with derived accuracy", () => {
    const trend = buildAnalyticsOverview(baseInput).accuracyTrend;
    expect(trend.map((point) => point.mockTestId)).toEqual(["mock-1", "mock-2"]);
    expect(trend[0]).toMatchObject({
      takenOn: "2026-12-10",
      accuracyPercent: 75,
      opportunityTitle: null,
    });
    expect(trend[1]).toMatchObject({
      takenOn: "2026-12-17",
      accuracyPercent: 72.5,
      opportunityId: "opp-1",
    });
  });

  it("groups study minutes by subject and opportunity, using unlinked buckets and sorting desc", () => {
    const overview = buildAnalyticsOverview(baseInput);
    expect(overview.timeBySubject).toEqual([
      { subject: "Polity", minutes: 105, hours: 1.8 },
      { subject: "History", minutes: 30, hours: 0.5 },
      { subject: "General", minutes: 15, hours: 0.3 },
    ]);
    expect(overview.timeByOpportunity).toEqual([
      { opportunityTitle: "UPSC CSE", minutes: 90, hours: 1.5 },
      { opportunityTitle: "Unlinked", minutes: 60, hours: 1 },
    ]);
  });

  it("merges section breakdowns across mock tests with accuracies and time", () => {
    const sections = buildAnalyticsOverview(baseInput).sectionBreakdown;
    expect(sections).toEqual([
      {
        section: "Reasoning",
        totalQuestions: 50,
        correct: 31,
        accuracyPercent: 62,
        timeSpentMinutes: 60,
      },
      {
        section: "Polity",
        totalQuestions: 50,
        correct: 35,
        accuracyPercent: 70,
        timeSpentMinutes: 50,
      },
    ]);
  });

  it("lists only weak topics ordered by fewest questions solved first", () => {
    const weak = buildAnalyticsOverview(baseInput).weakTopics;
    expect(weak.map((topic) => topic.id)).toEqual(["topic-3", "topic-1"]);
    expect(weak[1]).toMatchObject({
      name: "Fundamental Rights",
      subjectName: "Polity",
      nextRevisionAt: "2026-12-20",
      strength: "weak",
    });
  });

  it("returns zeros/nulls for an empty workspace", () => {
    const overview = buildAnalyticsOverview({ logs: [], mockTests: [], topics: [], tasks: [] });
    expect(overview.totals).toEqual({
      studyMinutes: 0,
      studyHours: 0,
      tasksTotal: 0,
      tasksCompleted: 0,
      mockTestCount: 0,
      averageAccuracyPercent: null,
      topicsTotal: 0,
      topicsRevised: 0,
      questionsSolved: 0,
    });
    expect(overview.accuracyTrend).toEqual([]);
    expect(overview.timeBySubject).toEqual([]);
    expect(overview.timeByOpportunity).toEqual([]);
    expect(overview.sectionBreakdown).toEqual([]);
    expect(overview.weakTopics).toEqual([]);
  });
});
