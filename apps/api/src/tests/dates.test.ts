import { describe, expect, it } from "vitest";
import {
  calculateAgeOn,
  formatDateOnly,
  isValidDateOnly,
  parseDateOnly,
  todayInIST,
} from "../utils/dates";

describe("date-only parsing", () => {
  it("round-trips a calendar date", () => {
    const parsed = parseDateOnly("2026-12-16");
    expect(formatDateOnly(parsed)).toBe("2026-12-16");
  });

  it("rejects impossible calendar dates", () => {
    expect(isValidDateOnly("2026-02-30")).toBe(false);
    expect(isValidDateOnly("2026-13-01")).toBe(false);
    expect(isValidDateOnly("16-12-2026")).toBe(false);
    expect(() => parseDateOnly("2026-02-30")).toThrow();
  });

  it("accepts a leap day", () => {
    expect(isValidDateOnly("2024-02-29")).toBe(true);
    expect(isValidDateOnly("2026-02-29")).toBe(false);
  });
});

describe("IST calendar dates", () => {
  it("rolls over to the next day after 18:30 UTC", () => {
    expect(todayInIST(new Date("2026-01-01T18:00:00Z"))).toBe("2026-01-01");
    expect(todayInIST(new Date("2026-01-01T18:30:00Z"))).toBe("2026-01-02");
  });

  it("stays on the same date just before midnight IST", () => {
    expect(todayInIST(new Date("2026-01-01T18:29:00Z"))).toBe("2026-01-01");
  });
});

describe("age calculation", () => {
  it("counts completed years only", () => {
    expect(calculateAgeOn(parseDateOnly("2000-06-15"), parseDateOnly("2026-06-14"))).toBe(25);
    expect(calculateAgeOn(parseDateOnly("2000-06-15"), parseDateOnly("2026-06-15"))).toBe(26);
    expect(calculateAgeOn(parseDateOnly("2000-06-15"), parseDateOnly("2026-06-16"))).toBe(26);
  });

  it("handles a leap-day birthday", () => {
    expect(calculateAgeOn(parseDateOnly("2000-02-29"), parseDateOnly("2026-02-28"))).toBe(25);
    expect(calculateAgeOn(parseDateOnly("2000-02-29"), parseDateOnly("2026-03-01"))).toBe(26);
  });
});
