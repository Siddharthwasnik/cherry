import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NotificationsPage from "@/app/notifications/page";
import * as api from "@/lib/api";

function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe("Phase 2 Notifications UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders empty state when no notifications exist", async () => {
    vi.spyOn(api, "listNotifications").mockResolvedValue({
      items: [],
      nextCursor: null,
    });

    renderWithQuery(<NotificationsPage />);
    await waitFor(() => {
      expect(
        screen.getByText(/No recruitment notifications published yet/i),
      ).toBeInTheDocument();
    });
  });

  it("labels expected dates as estimates on notification cards", async () => {
    vi.spyOn(api, "listNotifications").mockResolvedValue({
      items: [
        {
          id: "01950f4b-8f8b-7123-8abc-1234567890aa",
          examId: "01950f4b-8f8b-7123-8abc-1234567890ab",
          examName: "ISRO SC",
          organisationName: "ISRO",
          title: "ICRB 2027",
          advtNumber: "01/2027",
          currentRevisionNumber: 1,
          isVerified: true,
          verifiedBy: "01950f4b-8f8b-7123-8abc-1234567890ac",
          verifiedAt: "2026-12-20T10:00:00.000Z",
          nextDate: {
            id: "01950f4b-8f8b-7123-8abc-1234567890ad",
            notificationId: "01950f4b-8f8b-7123-8abc-1234567890aa",
            revisionNumber: 1,
            label: "Exam Date",
            dateType: "exam_date",
            dateValue: "2027-04-10",
            status: "expected",
            isEstimate: true,
            displayLabel: "Expected (Estimate)",
            source: null,
            sourceDocumentId: null,
            fetchedAt: "2026-12-20T10:00:00.000Z",
            verifiedBy: null,
            verifiedAt: null,
            createdAt: "2026-12-20T10:00:00.000Z",
            updatedAt: "2026-12-20T10:00:00.000Z",
          },
          createdAt: "2026-12-20T10:00:00.000Z",
          updatedAt: "2026-12-20T10:00:00.000Z",
        },
      ],
      nextCursor: null,
    });

    renderWithQuery(<NotificationsPage />);
    await waitFor(() => {
      expect(screen.getByText("ICRB 2027")).toBeInTheDocument();
    });
    expect(screen.getByText("Expected (Estimate)")).toBeInTheDocument();
  });

  it("renders error state on failure", async () => {
    vi.spyOn(api, "listNotifications").mockRejectedValue(
      new Error("Failed to load notifications"),
    );

    renderWithQuery(<NotificationsPage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Failed to load notifications",
      );
    });
  });
});
