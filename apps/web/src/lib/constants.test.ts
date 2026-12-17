import { describe, expect, it } from "vitest";
import {
  CANDIDATE_CATEGORIES,
  COMPLETION_STATUSES,
  DATE_STATUSES,
  DATE_TYPES,
  DPDP_CONSENT_VERSION,
  OPPORTUNITY_CATEGORIES,
  RECRUITMENT_STATUSES,
} from "@cherry/shared";
import {
  CANDIDATE_CATEGORY_LABELS,
  CANDIDATE_CATEGORY_OPTIONS,
  CHECK_STATUS_LABELS,
  COMPLETION_STATUS_LABELS,
  COMPLETION_STATUS_OPTIONS,
  DATE_STATUS_LABELS,
  DATE_STATUS_OPTIONS,
  DATE_TYPE_LABELS,
  DATE_TYPE_OPTIONS,
  ELIGIBILITY_VERDICT_LABELS,
  NAV_ITEMS,
  OPPORTUNITY_CATEGORY_LABELS,
  OPPORTUNITY_CATEGORY_OPTIONS,
  RECRUITMENT_STATUS_LABELS,
  RECRUITMENT_STATUS_OPTIONS,
  SORT_OPTIONS,
  SORT_ORDER_OPTIONS,
} from "./constants";

function expectCompleteLabels<T extends string>(
  values: readonly T[],
  labels: Record<T, string>
) {
  expect(Object.keys(labels).sort()).toEqual([...values].sort());
  for (const value of values) {
    expect(labels[value].trim().length, `label for ${value}`).toBeGreaterThan(0);
  }
  expect(new Set(Object.values(labels)).size, "labels are unique").toBe(values.length);
}

describe("label maps cover every shared enum value", () => {
  it("recruitment statuses", () => {
    expectCompleteLabels(RECRUITMENT_STATUSES, RECRUITMENT_STATUS_LABELS);
  });

  it("opportunity categories", () => {
    expectCompleteLabels(OPPORTUNITY_CATEGORIES, OPPORTUNITY_CATEGORY_LABELS);
  });

  it("date statuses", () => {
    expectCompleteLabels(DATE_STATUSES, DATE_STATUS_LABELS);
  });

  it("date types", () => {
    expectCompleteLabels(DATE_TYPES, DATE_TYPE_LABELS);
  });

  it("candidate categories", () => {
    expectCompleteLabels(CANDIDATE_CATEGORIES, CANDIDATE_CATEGORY_LABELS);
  });

  it("completion statuses", () => {
    expectCompleteLabels(COMPLETION_STATUSES, COMPLETION_STATUS_LABELS);
  });

  it("eligibility verdicts and check statuses", () => {
    expectCompleteLabels(["eligible", "not_eligible", "needs_review"] as const, ELIGIBILITY_VERDICT_LABELS);
    expectCompleteLabels(["pass", "fail", "unverified"] as const, CHECK_STATUS_LABELS);
  });
});

describe("select options mirror the shared enum order and labels", () => {
  it("maps every enum list to value/label pairs", () => {
    expect(OPPORTUNITY_CATEGORY_OPTIONS).toEqual(
      OPPORTUNITY_CATEGORIES.map((value) => ({ value, label: OPPORTUNITY_CATEGORY_LABELS[value] }))
    );
    expect(RECRUITMENT_STATUS_OPTIONS).toEqual(
      RECRUITMENT_STATUSES.map((value) => ({ value, label: RECRUITMENT_STATUS_LABELS[value] }))
    );
    expect(DATE_STATUS_OPTIONS).toEqual(
      DATE_STATUSES.map((value) => ({ value, label: DATE_STATUS_LABELS[value] }))
    );
    expect(DATE_TYPE_OPTIONS).toEqual(
      DATE_TYPES.map((value) => ({ value, label: DATE_TYPE_LABELS[value] }))
    );
    expect(CANDIDATE_CATEGORY_OPTIONS).toEqual(
      CANDIDATE_CATEGORIES.map((value) => ({ value, label: CANDIDATE_CATEGORY_LABELS[value] }))
    );
    expect(COMPLETION_STATUS_OPTIONS).toEqual(
      COMPLETION_STATUSES.map((value) => ({ value, label: COMPLETION_STATUS_LABELS[value] }))
    );
  });

  it("keeps the expected date options phraseable for users", () => {
    expect(DATE_STATUS_OPTIONS.find((option) => option.value === "expected")?.label).toBe("Expected");
    expect(RECRUITMENT_STATUS_OPTIONS.find((option) => option.value === "exam_scheduled")?.label).toBe(
      "Exam scheduled"
    );
  });
});

describe("navigation and sort options", () => {
  it("lists unique app paths for the primary navigation", () => {
    const hrefs = NAV_ITEMS.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(NAV_ITEMS.length);
    for (const href of hrefs) expect(href.startsWith("/")).toBe(true);
    expect(hrefs).toEqual([
    "/dashboard",
    "/opportunities",
    "/eligibility",
    "/profile",
    "/syllabus",
    "/planner",
    "/applications",
    "/analytics",
  ]);
  });

  it("has unique sort keys and orders", () => {
    expect(new Set(SORT_OPTIONS.map((option) => option.value)).size).toBe(SORT_OPTIONS.length);
    expect(SORT_ORDER_OPTIONS.map((option) => option.value)).toEqual(["asc", "desc"]);
  });

  it("re-exports the shared DPDP consent version", () => {
    expect(DPDP_CONSENT_VERSION).toBe("2023-08-11");
  });
});
