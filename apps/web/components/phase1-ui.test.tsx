import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TrackerPage from "@/app/tracker/page";
import * as api from "@/lib/api";
import * as sessionHook from "@/lib/use-session";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/tracker",
  useParams: () => ({}),
}));

function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe("Phase 1 UI states", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "listNotifications").mockResolvedValue({
      items: [],
      nextCursor: null,
    });
  });

  it("shows unauthenticated prompt when signed out", () => {
    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: null,
      email: null,
      configured: true,
    });

    renderWithQuery(<TrackerPage />);
    expect(
      screen.getByText(/Sign in to track your exams/i),
    ).toBeInTheDocument();
  });

  it("shows empty state when user has no tracked exams", async () => {
    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: "token-123",
      email: "user@example.com",
      configured: true,
    });
    vi.spyOn(api, "listExams").mockResolvedValue({
      items: [],
      nextCursor: null,
    });

    renderWithQuery(<TrackerPage />);
    await waitFor(() => {
      expect(screen.getByText(/No tracked exams yet/i)).toBeInTheDocument();
    });
  });

  it("labels expected dates as estimates in the tracker list", async () => {
    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: "token-123",
      email: "user@example.com",
      configured: true,
    });
    vi.spyOn(api, "listExams").mockResolvedValue({
      items: [
        {
          id: "01950f4b-8f8b-7123-8abc-1234567890ab",
          name: "ISRO SC",
          organization: "ISRO",
          status: "preparing",
          syllabusProgress: { completed: 1, total: 2 },
          nextDate: {
            id: "01950f4b-8f8b-7123-8abc-1234567890ac",
            trackedExamId: "01950f4b-8f8b-7123-8abc-1234567890ab",
            label: "Notification",
            dateType: "notification_release",
            dateValue: "2027-01-15",
            status: "expected",
            source: null,
            fetchedAt: "2026-12-20T10:00:00.000Z",
            createdAt: "2026-12-20T10:00:00.000Z",
            updatedAt: "2026-12-20T10:00:00.000Z",
          },
          createdAt: "2026-12-20T10:00:00.000Z",
          updatedAt: "2026-12-20T10:00:00.000Z",
        },
      ],
      nextCursor: null,
    });

    renderWithQuery(<TrackerPage />);
    await waitFor(() => {
      expect(screen.getByText("ISRO SC")).toBeInTheDocument();
    });
    expect(screen.getByText("Expected (Estimate)")).toBeInTheDocument();
  });

  it("shows error state when loading exams fails", async () => {
    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: "token-123",
      email: "user@example.com",
      configured: true,
    });
    vi.spyOn(api, "listExams").mockRejectedValue(
      new Error("Network error occurred"),
    );

    renderWithQuery(<TrackerPage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Network error occurred",
      );
    });
  });
});
