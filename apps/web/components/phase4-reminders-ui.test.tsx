import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Reminder, ReminderSubscription } from "@cherry/shared";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReminderCard } from "@/components/reminder-card";
import * as api from "@/lib/api";

const sessionMock = vi.hoisted(() => {
  const state: {
    current: {
      loading: boolean;
      accessToken: string | null;
      email: string | null;
      configured: boolean;
    };
  } = {
    current: {
      loading: false,
      accessToken: "test-token",
      email: "user@example.com",
      configured: true,
    },
  };
  return state;
});

vi.mock("@/lib/use-session", () => ({
  useSession: () => sessionMock.current,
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
const examId = "01950f4b-8f8b-7123-8abc-1234567890ac";

function makeReminder(overrides: Partial<Reminder> = {}): Reminder {
  return {
    id: "01950f4b-8f8b-7123-8abc-1234567890ad",
    examId,
    notificationId,
    notificationTitle: "ISRO ICRB 2027",
    deadlineDate: "2027-03-15",
    dateStatus: "expected",
    intervalDays: 7,
    scheduledFor: "2027-03-08",
    status: "pending",
    sentAt: null,
    cancelledAt: null,
    createdAt: "2026-12-21T10:00:00.000Z",
    ...overrides,
  };
}

function makeSubscription(
  overrides: Partial<ReminderSubscription> = {},
): ReminderSubscription {
  return {
    id: "01950f4b-8f8b-7123-8abc-1234567890ae",
    examId,
    recipientEmail: "user@example.com",
    enabled: true,
    createdAt: "2026-12-21T10:00:00.000Z",
    updatedAt: "2026-12-21T10:00:00.000Z",
    reminders: [makeReminder()],
    ...overrides,
  };
}

describe("Phase 4 Reminder UI", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    sessionMock.current = {
      loading: false,
      accessToken: "test-token",
      email: "user@example.com",
      configured: true,
    };
  });

  it("shows session loading and signed-out prompts with the public .ics download", () => {
    sessionMock.current = {
      loading: true,
      accessToken: null,
      email: null,
      configured: true,
    };
    const loadingRender = renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );
    expect(screen.getByText(/Loading session/i)).toBeInTheDocument();
    loadingRender.unmount();

    sessionMock.current = {
      loading: false,
      accessToken: null,
      email: null,
      configured: true,
    };
    renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );
    expect(
      screen.getByText(/Sign in to turn on deadline reminders/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      screen.getByRole("link", { name: /Download \.ics/i }),
    ).toHaveAttribute(
      "href",
      api.notificationCalendarUrl(notificationId),
    );
    expect(api.notificationCalendarUrl(notificationId)).toMatch(
      new RegExp(`/recruitment/notifications/${notificationId}/calendar\\.ics$`),
    );
  });

  it("shows loading, error, and retry states for reminder settings", async () => {
    const pending = vi
      .spyOn(api, "fetchReminderSubscription")
      .mockReturnValueOnce(new Promise(() => {}));
    const pendingRender = renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );
    expect(
      screen.getByText(/Loading reminder settings/i),
    ).toBeInTheDocument();
    pendingRender.unmount();
    pending.mockRestore();

    vi.spyOn(api, "fetchReminderSubscription")
      .mockRejectedValueOnce(new Error("Reminder service unavailable"))
      .mockResolvedValueOnce({ subscription: null });

    renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Reminder service unavailable",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(
        screen.getByText(/No reminders scheduled yet/i),
      ).toBeInTheDocument();
    });
  });

  it("enables reminders with a trimmed email and shows saved state", async () => {
    vi.spyOn(api, "fetchReminderSubscription")
      .mockResolvedValueOnce({ subscription: null })
      .mockResolvedValueOnce({
        subscription: makeSubscription({
          recipientEmail: "candidate@example.com",
        }),
      });
    const updateSpy = vi
      .spyOn(api, "updateReminderSubscription")
      .mockResolvedValue({
        subscription: makeSubscription({
          recipientEmail: "candidate@example.com",
        }),
      });

    renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );
    await waitFor(() => {
      expect(screen.getByText(/No reminders scheduled yet/i)).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Reminder email address")).toHaveValue(
      "user@example.com",
    );
    expect(screen.getByRole("checkbox")).toBeChecked();

    fireEvent.change(screen.getByLabelText("Reminder email address"), {
      target: { value: "  candidate@example.com  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enable reminders" }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("test-token", examId, {
        enabled: true,
        recipientEmail: "candidate@example.com",
      });
    });
    await waitFor(() => {
      expect(
        screen.getByText("Reminder settings saved."),
      ).toBeInTheDocument();
    });
  });

  it("validates an empty email before calling the API", async () => {
    vi.spyOn(api, "fetchReminderSubscription").mockResolvedValue({
      subscription: null,
    });
    const updateSpy = vi.spyOn(api, "updateReminderSubscription");

    renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Reminder email address")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Reminder email address"), {
      target: { value: "   " },
    });
    fireEvent.submit(
      screen.getByLabelText("Reminder email address").closest("form")!,
    );

    expect(
      await screen.findByText(/Enter an email address for reminders/i),
    ).toBeInTheDocument();
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("shows API save errors without losing the form", async () => {
    vi.spyOn(api, "fetchReminderSubscription").mockResolvedValue({
      subscription: null,
    });
    vi.spyOn(api, "updateReminderSubscription").mockRejectedValue(
      new Error("Email address is not allowed"),
    );

    renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enable reminders" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Enable reminders" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Email address is not allowed",
      );
    });
    expect(screen.getByLabelText("Reminder email address")).toBeInTheDocument();
  });

  it("renders reminder statuses, estimate labels, and allows opting out per exam", async () => {
    const sentReminder = makeReminder({
      id: "01950f4b-8f8b-7123-8abc-1234567890af",
      intervalDays: 1,
      status: "sent",
      sentAt: "2027-03-14T02:00:00.000Z",
    });
    vi.spyOn(api, "fetchReminderSubscription")
      .mockResolvedValueOnce({
        subscription: makeSubscription({ reminders: [makeReminder(), sentReminder] }),
      })
      .mockResolvedValueOnce({
        subscription: makeSubscription({
          enabled: false,
          reminders: [
            makeReminder({ status: "cancelled" }),
            sentReminder,
          ],
        }),
      });
    const updateSpy = vi
      .spyOn(api, "updateReminderSubscription")
      .mockResolvedValue({
        subscription: makeSubscription({
          enabled: false,
          reminders: [makeReminder({ status: "cancelled" }), sentReminder],
        }),
      });

    const { container } = renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );

    await waitFor(() => {
      expect(screen.getAllByText("ISRO ICRB 2027")).toHaveLength(2);
    });
    expect(screen.getAllByText("Scheduled")).toHaveLength(1);
    expect(screen.getByText("Sent")).toBeInTheDocument();
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent(/7 days before the apply-by/);
    expect(items[1]).toHaveTextContent(/1 day before the apply-by/);
    expect(screen.getAllByText("Expected (Estimate)")).toHaveLength(2);
    expect(screen.getAllByText("2027-03-15")).toHaveLength(2);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(
      screen.getByText(/Reminders are turned off for this exam/i),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Save reminder settings" }),
    );

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("test-token", examId, {
        enabled: false,
        recipientEmail: "user@example.com",
      });
    });
    await waitFor(() => {
      expect(
        screen.getByText(
          /Reminders are off for this exam\. Pending reminders have been cancelled/i,
        ),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Cancelled")).toBeInTheDocument();

    // Layout wrappers are fluid and wrap at narrow widths (360px).
    const section = container.querySelector("section");
    expect(section).toHaveClass("rounded-xl");
    expect(section?.className).not.toMatch(/\bw-\[\d+px\]/);
    expect(container.querySelector(".flex-wrap")).not.toBeNull();
    expect(container.querySelector(".min-w-0")).not.toBeNull();
  });

  it("shows an empty state when a subscription has no reminders yet", async () => {
    vi.spyOn(api, "fetchReminderSubscription").mockResolvedValue({
      subscription: makeSubscription({ reminders: [] }),
    });

    renderWithQuery(
      <ReminderCard notificationId={notificationId} examId={examId} />,
    );

    await waitFor(() => {
      expect(screen.getByText(/No reminders scheduled yet/i)).toBeInTheDocument();
    });
  });
});
