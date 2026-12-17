import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CategoryBadge,
  CheckStatusBadge,
  DateStatusBadge,
  EstimateBadge,
  OpportunityStatusBadge,
  VerdictBadge,
} from "./badges";

function render(node: Parameters<typeof renderToStaticMarkup>[0]) {
  return renderToStaticMarkup(node);
}

describe("EstimateBadge", () => {
  it("is always labelled 'Estimate' in amber", () => {
    const html = render(createElement(EstimateBadge));
    expect(html).toContain("Estimate");
    expect(html).toContain("bg-amber-50");
  });
});

describe("DateStatusBadge estimate priority", () => {
  it("renders the Estimate badge for every `expected` date even without isEstimate", () => {
    const html = render(createElement(DateStatusBadge, { status: "expected" }));
    expect(html).toContain("Expected");
    expect(html).toContain("Estimate");
  });

  it("renders the Estimate badge when isEstimate is true even for a non-expected status", () => {
    const html = render(createElement(DateStatusBadge, { status: "confirmed", isEstimate: true }));
    expect(html).toContain("Confirmed");
    expect(html).toContain("Estimate");
  });

  it("keeps non-estimated announced/confirmed/revised dates free of the Estimate badge", () => {
    for (const status of ["announced", "confirmed", "revised"] as const) {
      const html = render(createElement(DateStatusBadge, { status }));
      expect(html, status).not.toContain("Estimate");
    }
  });

  it("never drops the underlying status label", () => {
    expect(render(createElement(DateStatusBadge, { status: "revised", isEstimate: true }))).toContain(
      "Revised"
    );
    expect(render(createElement(DateStatusBadge, { status: "announced" }))).toContain("Announced");
  });
});

describe("entity badges render human-readable labels", () => {
  it("opportunity status badges", () => {
    expect(render(createElement(OpportunityStatusBadge, { status: "result_awaited" }))).toContain(
      "Result awaited"
    );
    expect(render(createElement(OpportunityStatusBadge, { status: "exam_scheduled" }))).toContain(
      "Exam scheduled"
    );
  });

  it("category badge", () => {
    expect(render(createElement(CategoryBadge, { category: "private_it" }))).toContain("Private IT");
  });

  it("verdict badges use distinct tones", () => {
    const eligible = render(createElement(VerdictBadge, { verdict: "eligible" }));
    const notEligible = render(createElement(VerdictBadge, { verdict: "not_eligible" }));
    const review = render(createElement(VerdictBadge, { verdict: "needs_review" }));
    expect(eligible).toContain("Eligible");
    expect(eligible).toContain("bg-emerald-50");
    expect(notEligible).toContain("Not eligible");
    expect(notEligible).toContain("bg-red-50");
    expect(review).toContain("Needs review");
    expect(review).toContain("bg-amber-50");
  });

  it("check status badges", () => {
    expect(render(createElement(CheckStatusBadge, { status: "pass" }))).toContain("Passed");
    expect(render(createElement(CheckStatusBadge, { status: "fail" }))).toContain("Failed");
    expect(render(createElement(CheckStatusBadge, { status: "unverified" }))).toContain(
      "Unverified"
    );
  });
});
