import { describe, expect, it } from "vitest";
import { createOpportunitySchema, updateOpportunitySchema } from "@cherry/shared";
import {
  emptyOpportunityFormValues,
  opportunityFormValuesToPayload,
  opportunityToFormValues,
} from "./opportunity-form";
import type { Opportunity } from "@/types";

const savedOpportunity: Opportunity = {
  id: "opp-1",
  title: "SSC CGL 2027",
  organization: "Staff Selection Commission",
  category: "government_exam",
  recruitmentStatus: "open",
  totalVacancies: 1727,
  vacancyNote: "Tentative; check corrigendum",
  officialNotificationPdf: "https://ssc.gov.in/notice.pdf",
  officialApplicationUrl: "https://ssc.gov.in/apply",
  officialWebsite: "https://ssc.gov.in",
  isSeeded: false,
  notes: "Line one\nLine two",
  dates: [],
  nextDeadline: null,
  createdAt: "2026-12-17T05:30:00.000Z",
  updatedAt: "2026-12-17T05:30:00.000Z",
};

describe("opportunity form mapping", () => {
  it("round-trips a saved opportunity and parses with the update schema", () => {
    const values = opportunityToFormValues(savedOpportunity);
    expect(values.totalVacancies).toBe("1727");
    expect(values.notes).toBe("Line one\nLine two");

    const payload = opportunityFormValuesToPayload(values);
    expect(payload).toMatchObject({
      title: savedOpportunity.title,
      organization: savedOpportunity.organization,
      category: "government_exam",
      recruitmentStatus: "open",
      totalVacancies: 1727,
      vacancyNote: "Tentative; check corrigendum",
      officialNotificationPdf: "https://ssc.gov.in/notice.pdf",
      officialApplicationUrl: "https://ssc.gov.in/apply",
      officialWebsite: "https://ssc.gov.in",
      notes: "Line one\nLine two",
    });
    expect(updateOpportunitySchema.parse(payload)).toEqual(payload);
    expect(createOpportunitySchema.parse(payload)).toEqual(payload);
  });

  it("maps cleared optional fields to null and trims required text", () => {
    const values = {
      ...emptyOpportunityFormValues(),
      title: "  IBPS PO 2027 ",
      organization: " IBPS ",
      vacancyNote: "   ",
      notes: "   ",
    };
    const payload = opportunityFormValuesToPayload(values);
    expect(payload.title).toBe("IBPS PO 2027");
    expect(payload.organization).toBe("IBPS");
    expect(payload.totalVacancies).toBeNull();
    expect(payload.vacancyNote).toBeNull();
    expect(payload.officialNotificationPdf).toBeNull();
    expect(payload.officialApplicationUrl).toBeNull();
    expect(payload.officialWebsite).toBeNull();
    expect(payload.notes).toBeNull();
  });

  it("reports required and URL errors on the right fields via the shared schema", () => {
    const payload = opportunityFormValuesToPayload({
      ...emptyOpportunityFormValues(),
      officialWebsite: "not-a-url",
      totalVacancies: "1.5",
    });
    const result = createOpportunitySchema.safeParse(payload);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join("."));
      expect(paths).toEqual(
        expect.arrayContaining(["title", "organization", "officialWebsite", "totalVacancies"])
      );
    }
  });
});
