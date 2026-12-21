import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EligibilityCard } from "@/components/eligibility-card";
import * as api from "@/lib/api";

vi.mock("@/lib/use-session", () => ({
  useSession: () => ({
    loading: false,
    accessToken: "test-token",
    email: "user@example.com",
    configured: true,
  }),
}));

function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

const notificationId = "01950f4b-8f8b-7123-8abc-1234567890aa";

describe("Phase 3 Eligibility UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders an eligible result with rule-version info and breakdown", async () => {
    vi.spyOn(api, "checkEligibility").mockResolvedValue({
      result: {
        notificationId,
        ruleVersionId: "01950f4b-8f8b-7123-8abc-1234567890ab",
        ruleVersionNumber: 2,
        cutoffDate: "2027-01-01",
        status: "eligible",
        decidingRule: "all_criteria_met",
        reasons: [
          {
            criterion: "age.maximum",
            status: "pass",
            message: "Age 27 as on 2027-01-01 is within the maximum age of 30.",
          },
        ],
        evaluatedAt: "2026-12-21T10:00:00.000Z",
      },
    });

    renderWithQuery(<EligibilityCard notificationId={notificationId} />);

    await waitFor(() => {
      expect(screen.getByText("Eligible")).toBeInTheDocument();
    });
    expect(screen.getByText(/Rule v2/)).toBeInTheDocument();
    expect(screen.getByText(/Cutoff 2027-01-01/)).toBeInTheDocument();
    expect(screen.getByText("age.maximum")).toBeInTheDocument();
  });

  it("renders cannot determine state with missing-info guidance", async () => {
    vi.spyOn(api, "checkEligibility").mockResolvedValue({
      result: {
        notificationId,
        ruleVersionId: null,
        ruleVersionNumber: null,
        cutoffDate: null,
        status: "cannot_determine",
        decidingRule: "rule_version",
        reasons: [
          {
            criterion: "rule_version",
            status: "cannot_determine",
            message: "No eligibility rules have been published for this notification.",
          },
        ],
        evaluatedAt: "2026-12-21T10:00:00.000Z",
      },
    });

    renderWithQuery(<EligibilityCard notificationId={notificationId} />);

    await waitFor(() => {
      expect(screen.getByText("Cannot Determine")).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Some information is missing or unconfirmed/i),
    ).toBeInTheDocument();
    expect(screen.getByText("No rule version")).toBeInTheDocument();
  });

  it("renders a consent prompt when the API requires DPDP consent", async () => {
    vi.spyOn(api, "checkEligibility").mockRejectedValue(
      new api.ApiClientError(
        403,
        "CONSENT_REQUIRED",
        "DPDP consent is required before storing or processing profile data",
      ),
    );

    renderWithQuery(<EligibilityCard notificationId={notificationId} />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /DPDP consent is required/i,
      );
    });
    expect(
      screen.getByRole("link", { name: /Manage consent and profile/i }),
    ).toHaveAttribute("href", "/profile");
  });
});
