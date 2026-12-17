import { describe, expect, it } from "vitest";
import {
  daysBetweenDateOnly,
  daysUntil,
  formatDisplayDate,
  formatTimestampInIST,
  relativeDeadline,
  todayInIST,
} from "./dates";

describe("todayInIST", () => {
  it("rolls over at 00:00 IST (18:30 UTC)", () => {
    expect(todayInIST(new Date("2026-12-16T18:29:59.000Z"))).toBe("2026-12-16");
    expect(todayInIST(new Date("2026-12-16T18:30:00.000Z"))).toBe("2026-12-17");
  });
});

describe("formatDisplayDate", () => {
  it("formats date-only strings without timezone drift", () => {
    expect(formatDisplayDate("2027-01-10")).toBe("10 Jan 2027");
    expect(formatDisplayDate("2024-02-29")).toBe("29 Feb 2024");
  });

  it("returns a clear fallback for missing or invalid values", () => {
    expect(formatDisplayDate(null)).toBe("Not announced");
    expect(formatDisplayDate("")).toBe("Not announced");
    expect(formatDisplayDate("2026-02-30")).toBe("Not announced");
  });
});

describe("daysBetweenDateOnly / daysUntil", () => {
  it("counts calendar days across month, year and leap boundaries", () => {
    expect(daysBetweenDateOnly("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetweenDateOnly("2024-02-28", "2024-03-01")).toBe(2);
    expect(daysBetweenDateOnly("2026-12-16", "2027-01-10")).toBe(25);
    expect(daysBetweenDateOnly("2027-01-10", "2026-12-16")).toBe(-25);
  });

  it("defaults today to the IST date", () => {
    expect(daysUntil("2027-01-10", "2026-12-16")).toBe(25);
  });
});

describe("relativeDeadline", () => {
  const today = "2026-12-16";

  it("labels overdue deadlines", () => {
    expect(relativeDeadline("2026-12-14", today)).toEqual({
      days: -2,
      text: "2 days overdue",
      tone: "overdue",
    });
    expect(relativeDeadline("2026-12-15", today).text).toBe("1 day overdue");
  });

  it("labels today and tomorrow", () => {
    expect(relativeDeadline("2026-12-16", today)).toEqual({
      days: 0,
      text: "Today",
      tone: "today",
    });
    expect(relativeDeadline("2026-12-17", today)).toEqual({
      days: 1,
      text: "Tomorrow",
      tone: "soon",
    });
  });

  it("distinguishes soon (<= 7 days) from upcoming", () => {
    expect(relativeDeadline("2026-12-23", today)).toEqual({
      days: 7,
      text: "In 7 days",
      tone: "soon",
    });
    expect(relativeDeadline("2026-12-24", today)).toEqual({
      days: 8,
      text: "In 8 days",
      tone: "upcoming",
    });
  });
});

describe("formatTimestampInIST", () => {
  it("converts instants to IST wall-clock time", () => {
    expect(formatTimestampInIST("2026-12-16T18:30:00.000Z")).toBe("17 Dec 2026, 00:00 IST");
    expect(formatTimestampInIST("2026-12-16T05:00:00.000Z")).toBe("16 Dec 2026, 10:30 IST");
  });

  it("handles missing or malformed timestamps", () => {
    expect(formatTimestampInIST(null)).toBe("—");
    expect(formatTimestampInIST("not-a-date")).toBe("—");
  });
});
