import "@testing-library/jest-dom/vitest";
import type { StudyPlanResponse } from "@cherry/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlannerPage from "@/app/planner/page";
import RegisterPage from "@/app/register/page";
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

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
  usePathname: () => "/planner",
  useParams: () => ({}),
}));

const supabaseMock = vi.hoisted(() => ({
  client: null as null | {
    auth: {
      signUp: (input: unknown) => Promise<{
        data: { session: { access_token: string } | null };
        error: { message: string } | null;
      }>;
    };
  },
}));

vi.mock("@/lib/supabase", () => ({
  getSupabaseBrowserClient: () => supabaseMock.client,
}));

function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

const examAId = "01950f4b-8f8b-7123-8abc-1234567890ab";
const examBId = "01950f4b-8f8b-7123-8abc-1234567890ac";
const sharedTaskId = "01950f4b-8f8b-7123-8abc-1234567890ad";
const otherTaskId = "01950f4b-8f8b-7123-8abc-1234567890ae";

function makeActivePlan(): StudyPlanResponse {
  return {
    state: "active",
    message: "Plan generated for 2 days starting 2026-12-23.",
    today: "2026-12-23",
    summary: {
      remainingUniqueTopics: 2,
      sharedTopicCount: 1,
      streakCurrent: 2,
      streakLongest: 4,
      lastActivityDate: "2026-12-22",
      state: "active",
      message: "Plan generated for 2 days starting 2026-12-23.",
    },
    days: [
      {
        date: "2026-12-23",
        totalTopics: 2,
        completedTopics: 0,
        tasks: [
          {
            taskId: sharedTaskId,
            topicKey: "Data Structures",
            title: "Data Structures",
            planDate: "2026-12-23",
            shared: true,
            linkedExamIds: [examAId, examBId],
            linkedSyllabusItemIds: [sharedTaskId, otherTaskId],
            examDate: "2027-01-10",
            examDateStatus: "expected",
            isEstimate: true,
            isCompleted: false,
          },
        ],
      },
      {
        date: "2026-12-24",
        totalTopics: 2,
        completedTopics: 0,
        tasks: [
          {
            taskId: otherTaskId,
            topicKey: "Indian Polity",
            title: "Indian Polity",
            planDate: "2026-12-24",
            shared: false,
            linkedExamIds: [examBId],
            linkedSyllabusItemIds: [otherTaskId],
            examDate: "2027-03-01",
            examDateStatus: "confirmed",
            isEstimate: false,
            isCompleted: false,
          },
        ],
      },
    ],
    overlaps: [
      {
        topicKey: "Data Structures",
        title: "Data Structures",
        linkedExamIds: [examAId, examBId],
        linkedSyllabusItemCount: 2,
        scheduledEarliestDate: "2027-01-10",
      },
    ],
    passedExams: [],
  };
}

function makeCompletedPlan(): StudyPlanResponse {
  return {
    state: "all_topics_completed",
    message: "All tracked syllabus topics are completed.",
    today: "2026-12-23",
    summary: {
      remainingUniqueTopics: 0,
      sharedTopicCount: 1,
      streakCurrent: 3,
      streakLongest: 4,
      lastActivityDate: "2026-12-23",
      state: "all_topics_completed",
      message: "All tracked syllabus topics are completed.",
    },
    days: [],
    overlaps: [],
    passedExams: [],
  };
}

function makeNoExamsPlan(): StudyPlanResponse {
  return {
    state: "no_exams",
    message: "No tracked exams found. Add an exam to start planning.",
    today: "2026-12-23",
    summary: {
      remainingUniqueTopics: 0,
      sharedTopicCount: 0,
      streakCurrent: 0,
      streakLongest: 0,
      lastActivityDate: null,
      state: "no_exams",
      message: "No tracked exams found. Add an exam to start planning.",
    },
    days: [],
    overlaps: [],
    passedExams: [],
  };
}

const trackedExams = {
  items: [
    {
      id: examAId,
      name: "ISRO SC",
      organization: "ISRO",
      status: "preparing" as const,
      syllabusProgress: { completed: 0, total: 1 },
      nextDate: null,
      createdAt: "2026-12-20T10:00:00.000Z",
      updatedAt: "2026-12-20T10:00:00.000Z",
    },
    {
      id: examBId,
      name: "SSC CGL",
      organization: "SSC",
      status: "preparing" as const,
      syllabusProgress: { completed: 0, total: 1 },
      nextDate: null,
      createdAt: "2026-12-20T10:00:00.000Z",
      updatedAt: "2026-12-20T10:00:00.000Z",
    },
  ],
  nextCursor: null,
};

describe("Study Planner UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    routerPush.mockReset();
    supabaseMock.client = null;
    sessionMock.current = {
      loading: false,
      accessToken: "test-token",
      email: "user@example.com",
      configured: true,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it("prompts signed-out users to sign in", () => {
    const planSpy = vi.spyOn(api, "fetchStudyPlan");
    sessionMock.current = {
      loading: false,
      accessToken: null,
      email: null,
      configured: true,
    };

    renderWithQuery(<PlannerPage />);

    expect(screen.getByRole("heading", { name: "Study Planner" })).toBeInTheDocument();
    expect(screen.getByText(/Sign in to generate a daily study plan/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(planSpy).not.toHaveBeenCalled();
  });

  it("renders daily tasks, estimate labels, streaks, and overlaps, then updates on completion", async () => {
    vi.spyOn(api, "fetchStudyPlan").mockResolvedValue(makeActivePlan());
    vi.spyOn(api, "listExams").mockResolvedValue(trackedExams);
    const updateSpy = vi
      .spyOn(api, "updateStudyPlanTask")
      .mockResolvedValue({ updated: true, studyPlan: makeCompletedPlan() });

    renderWithQuery(<PlannerPage />);

    expect(screen.getByText(/Loading study plan/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("Today's topics")).toBeInTheDocument();
    });

    expect(screen.getByText("Upcoming study days")).toBeInTheDocument();
    expect(screen.getByText(/Expected \(Estimate\)/)).toBeInTheDocument();
    expect(screen.getByText("Current streak").nextElementSibling).toHaveTextContent("2 days");
    expect(screen.getByText("Longest streak").nextElementSibling).toHaveTextContent("4 days");
    expect(screen.getByText("Shared: ISRO SC, SSC CGL")).toBeInTheDocument();
    expect(screen.getByText("Linked exams: ISRO SC, SSC CGL")).toBeInTheDocument();
    expect(screen.getByText("Indian Polity")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Mark Data Structures as completed" }),
    );

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("test-token", sharedTaskId, {
        isCompleted: true,
      });
    });
    await waitFor(() => {
      expect(screen.getByText("All tracked syllabus topics are completed.")).toBeInTheDocument();
    });
    expect(screen.queryByText("Today's topics")).not.toBeInTheDocument();
    expect(screen.getByText(/No shared topics yet\./)).toBeInTheDocument();
  });

  it("renders the no-exams state with a tracker link", async () => {
    vi.spyOn(api, "fetchStudyPlan").mockResolvedValue(makeNoExamsPlan());
    vi.spyOn(api, "listExams").mockResolvedValue({ items: [], nextCursor: null });

    renderWithQuery(<PlannerPage />);

    await waitFor(() => {
      expect(
        screen.getByText("No tracked exams found. Add an exam to start planning."),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Open tracker" })).toHaveAttribute(
      "href",
      "/tracker",
    );
    expect(screen.getByText("No shared topics yet. Add the same topic title to multiple exams to see overlaps here.")).toBeInTheDocument();
  });

  it("shows load errors and retries the study plan request", async () => {
    vi.spyOn(api, "fetchStudyPlan")
      .mockRejectedValueOnce(new Error("Study plan unavailable"))
      .mockResolvedValueOnce(makeActivePlan());
    vi.spyOn(api, "listExams").mockResolvedValue(trackedExams);

    renderWithQuery(<PlannerPage />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Study plan unavailable");
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByText("Today's topics")).toBeInTheDocument();
    });
  });
});

describe("RegisterPage auto-login", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    routerPush.mockReset();
    supabaseMock.client = null;
  });

  afterEach(() => {
    cleanup();
  });

  it("redirects to the tracker when signup returns a session", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { session: { access_token: "new-session-token" } },
      error: null,
    });
    supabaseMock.client = { auth: { signUp } };

    render(<RegisterPage />);

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: "  newuser@example.com  " },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(signUp).toHaveBeenCalledWith({
        email: "newuser@example.com",
        password: "password123",
        options: {
          emailRedirectTo: `${window.location.origin}/auth/confirm`,
        },
      });
    });
    await waitFor(() => {
      expect(routerPush).toHaveBeenCalledWith("/tracker");
    });
  });

  it("shows the check-email message when signup returns no session", async () => {
    supabaseMock.client = {
      auth: {
        signUp: vi.fn().mockResolvedValue({
          data: { session: null },
          error: null,
        }),
      },
    };

    render(<RegisterPage />);

    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: "newuser@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(screen.getByText("Check your email")).toBeInTheDocument();
    });
    expect(routerPush).not.toHaveBeenCalled();
  });
});
