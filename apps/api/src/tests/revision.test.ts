import { describe, expect, it } from "vitest";
import {
  computeRevisionSchedule,
  isRevisionDue,
  nextRevisionIntervalDays,
  REVISION_LADDER_DAYS,
} from "../services/revision.service";

describe("revision ladder", () => {
  it("uses the fixed 1, 3, 7, 14, 30 day ladder", () => {
    expect(REVISION_LADDER_DAYS).toEqual([1, 3, 7, 14, 30]);
  });

  it("starts at 1 day and climbs the ladder after each revision", () => {
    expect(nextRevisionIntervalDays(null)).toBe(1);
    expect(nextRevisionIntervalDays(undefined)).toBe(1);
    expect(nextRevisionIntervalDays(1)).toBe(3);
    expect(nextRevisionIntervalDays(3)).toBe(7);
    expect(nextRevisionIntervalDays(7)).toBe(14);
    expect(nextRevisionIntervalDays(14)).toBe(30);
  });

  it("caps the interval at 30 days once the ladder is exhausted", () => {
    expect(nextRevisionIntervalDays(30)).toBe(30);
    expect(nextRevisionIntervalDays(60)).toBe(30);
  });

  it("snaps off-ladder values to the next higher rung", () => {
    expect(nextRevisionIntervalDays(2)).toBe(3);
    expect(nextRevisionIntervalDays(5)).toBe(7);
    expect(nextRevisionIntervalDays(20)).toBe(30);
  });
});

describe("computeRevisionSchedule", () => {
  it("schedules the first revision one day after marking revised", () => {
    expect(computeRevisionSchedule(null, "2026-12-17")).toEqual({
      revisionIntervalDays: 1,
      lastRevisedAt: "2026-12-17",
      nextRevisionAt: "2026-12-18",
    });
  });

  it("moves to the next rung on subsequent revisions", () => {
    expect(computeRevisionSchedule(1, "2026-12-18")).toEqual({
      revisionIntervalDays: 3,
      lastRevisedAt: "2026-12-18",
      nextRevisionAt: "2026-12-21",
    });
    expect(computeRevisionSchedule(14, "2026-12-31")).toEqual({
      revisionIntervalDays: 30,
      lastRevisedAt: "2026-12-31",
      nextRevisionAt: "2027-01-30",
    });
  });

  it("rolls across month and year boundaries and leap days", () => {
    expect(computeRevisionSchedule(3, "2026-12-29").nextRevisionAt).toBe("2027-01-05");
    expect(computeRevisionSchedule(null, "2024-02-28").nextRevisionAt).toBe("2024-02-29");
  });

  it("keeps repeating at 30 days late in the ladder", () => {
    const schedule = computeRevisionSchedule(30, "2026-12-17");
    expect(schedule.revisionIntervalDays).toBe(30);
    expect(schedule.nextRevisionAt).toBe("2027-01-16");
  });
});

describe("isRevisionDue", () => {
  it("is due on or before today and not before that", () => {
    expect(isRevisionDue("2026-12-16", "2026-12-17")).toBe(true);
    expect(isRevisionDue("2026-12-17", "2026-12-17")).toBe(true);
    expect(isRevisionDue("2026-12-18", "2026-12-17")).toBe(false);
    expect(isRevisionDue(null, "2026-12-17")).toBe(false);
  });
});
