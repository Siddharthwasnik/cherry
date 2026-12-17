import { describe, expect, it } from "vitest";
import {
  buildEligibilityBreakdown,
  buildStatusBreakdown,
  countActiveOpportunities,
  dateChipParts,
  daysAwayTone,
  describeDaysAway,
  summarizeEligibilityBreakdown,
} from "./dashboard-display";

describe("countActiveOpportunities", () => {
  it("sums only upcoming, open and exam-scheduled counts", () => {
    expect(
      countActiveOpportunities({
        upcoming: 2,
        open: 3,
        exam_scheduled: 1,
        result_awaited: 4,
        closed: 5,
        archived: 6,
      })
    ).toBe(6);
  });

  it("treats missing statuses as zero", () => {
    expect(countActiveOpportunities({})).toBe(0);
    expect(countActiveOpportunities({ open: 1 })).toBe(1);
  });
});

describe("buildStatusBreakdown", () => {
  it("returns nothing for an empty dashboard", () => {
    expect(buildStatusBreakdown({}, 0)).toEqual([]);
    expect(buildStatusBreakdown({ open: 2 }, 0)).toEqual([]);
  });

  it("lists non-zero statuses in pipeline order with rounded percentages", () => {
    const rows = buildStatusBreakdown(
      { archived: 1, exam_scheduled: 1, open: 2, upcoming: 1, closed: 0 },
      6
    );
    expect(rows.map((row) => [row.status, row.label, row.count, row.percent])).toEqual([
      ["upcoming", "Upcoming", 1, 17],
      ["open", "Open", 2, 33],
      ["exam_scheduled", "Exam scheduled", 1, 17],
      ["archived", "Archived", 1, 17],
    ]);
  });

  it("ignores statuses with no opportunities", () => {
    const rows = buildStatusBreakdown({ closed: 2, result_awaited: 1 }, 3);
    expect(rows.map((row) => row.status)).toEqual(["result_awaited", "closed"]);
    expect(rows[1].percent).toBe(67);
  });
});

describe("buildEligibilityBreakdown / summarizeEligibilityBreakdown", () => {
  const counts = { eligible: 2, notEligible: 1, needsReview: 1, unchecked: 4 };

  it("returns all four buckets in order with shares of the total", () => {
    const rows = buildEligibilityBreakdown(counts, 8);
    expect(rows.map((row) => [row.key, row.label, row.count, row.percent])).toEqual([
      ["eligible", "Eligible", 2, 25],
      ["not_eligible", "Not eligible", 1, 13],
      ["needs_review", "Needs review", 1, 13],
      ["unchecked", "Without a rule", 4, 50],
    ]);
  });

  it("never divides by zero when there are no opportunities", () => {
    const rows = buildEligibilityBreakdown(
      { eligible: 0, notEligible: 0, needsReview: 0, unchecked: 0 },
      0
    );
    expect(rows.every((row) => row.percent === 0)).toBe(true);
  });

  it("summarizes the breakdown for screen readers", () => {
    const rows = buildEligibilityBreakdown(counts, 8);
    expect(summarizeEligibilityBreakdown(rows)).toBe(
      "Eligibility across 8 opportunities: 2 eligible, 1 not eligible, 1 needs review, 4 without a rule"
    );
    expect(
      summarizeEligibilityBreakdown(buildEligibilityBreakdown(
        { eligible: 1, notEligible: 0, needsReview: 0, unchecked: 0 },
        1
      ))
    ).toBe(
      "Eligibility across 1 opportunity: 1 eligible, 0 not eligible, 0 needs review, 0 without a rule"
    );
  });
});

describe("describeDaysAway / daysAwayTone", () => {
  it("labels today, tomorrow, later and past dates", () => {
    expect(describeDaysAway(0)).toBe("Today");
    expect(describeDaysAway(1)).toBe("Tomorrow");
    expect(describeDaysAway(2)).toBe("In 2 days");
    expect(describeDaysAway(30)).toBe("In 30 days");
    expect(describeDaysAway(-1)).toBe("1 day ago");
    expect(describeDaysAway(-3)).toBe("3 days ago");
  });

  it("tones today/tomorrow as urgent, the next week as soon, and later as upcoming", () => {
    expect(daysAwayTone(-2)).toBe("urgent");
    expect(daysAwayTone(0)).toBe("urgent");
    expect(daysAwayTone(1)).toBe("urgent");
    expect(daysAwayTone(2)).toBe("soon");
    expect(daysAwayTone(7)).toBe("soon");
    expect(daysAwayTone(8)).toBe("upcoming");
  });
});

describe("dateChipParts", () => {
  it("splits a valid date-only value without timezone parsing", () => {
    expect(dateChipParts("2027-01-05")).toEqual({ day: "5", month: "Jan", year: "2027" });
    expect(dateChipParts("2026-12-31")).toEqual({ day: "31", month: "Dec", year: "2026" });
  });

  it("returns null for malformed or impossible dates", () => {
    expect(dateChipParts("2027-02-30")).toBeNull();
    expect(dateChipParts("not-a-date")).toBeNull();
    expect(dateChipParts("")).toBeNull();
  });
});
