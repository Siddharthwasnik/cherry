import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "@/app/account/page";
import AuthConfirmPage from "@/app/auth/confirm/page";
import NotificationDetailPage from "@/app/notifications/[notificationId]/page";
import ProfilePage from "@/app/profile/page";
import RegisterPage from "@/app/register/page";
import TrackedExamDetailPage from "@/app/tracker/[examId]/page";
import * as api from "@/lib/api";
import * as sessionHook from "@/lib/use-session";

const searchParamsMock = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/profile",
  useParams: () => ({
    examId: "01950f4b-8f8b-7123-8abc-1234567890aa",
    notificationId: "01950f4b-8f8b-7123-8abc-1234567890ab",
  }),
  useSearchParams: () => searchParamsMock,
}));

function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.tsx$/u.test(entry) && !entry.endsWith(".test.tsx")) {
      results.push(full);
    }
  }
  return results;
}

describe("UI loading, empty, and error states across screens", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("ProfilePage shows loading, DPDP consent gate, empty profile, and error states", async () => {
    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: true,
      accessToken: null,
      email: null,
      configured: true,
    });
    const { unmount } = renderWithQuery(<ProfilePage />);
    expect(screen.getByText(/Loading profile/i)).toBeInTheDocument();
    unmount();

    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: "token-123",
      email: "user@example.com",
      configured: true,
    });
    vi.spyOn(api, "fetchMe").mockResolvedValueOnce({
      user: {
        id: "01950f4b-8f8b-7123-8abc-1234567890aa",
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:00:00.000Z",
      },
      consent: {
        requiredVersion: "2026-12-19",
        accepted: false,
        latest: null,
      },
    });
    const gateRender = renderWithQuery(<ProfilePage />);
    await waitFor(() => {
      expect(
        screen.getByText(/Consent required \(DPDP Act 2023\)/i),
      ).toBeInTheDocument();
    });
    gateRender.unmount();

    vi.spyOn(api, "fetchMe").mockResolvedValueOnce({
      user: {
        id: "01950f4b-8f8b-7123-8abc-1234567890aa",
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:00:00.000Z",
      },
      consent: {
        requiredVersion: "2026-12-19",
        accepted: true,
        latest: null,
      },
    });
    vi.spyOn(api, "fetchProfile").mockResolvedValueOnce({ profile: null });
    const emptyRender = renderWithQuery(<ProfilePage />);
    await waitFor(() => {
      expect(
        screen.getByText(/No profile details saved yet/i),
      ).toBeInTheDocument();
    });
    emptyRender.unmount();

    vi.spyOn(api, "fetchMe").mockRejectedValueOnce(new Error("Profile API down"));
    renderWithQuery(<ProfilePage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Profile API down");
    });
  });

  it("AccountPage shows loading, signed-out, and error states", async () => {
    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: true,
      accessToken: null,
      email: null,
      configured: true,
    });
    const loadingRender = renderWithQuery(<AccountPage />);
    expect(screen.getByText(/Loading account/i)).toBeInTheDocument();
    loadingRender.unmount();

    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: null,
      email: null,
      configured: true,
    });
    const signedOutRender = renderWithQuery(<AccountPage />);
    expect(
      screen.getByText(/Sign in to manage DPDP consent/i),
    ).toBeInTheDocument();
    signedOutRender.unmount();

    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: "token-123",
      email: "user@example.com",
      configured: true,
    });
    vi.spyOn(api, "fetchMe").mockRejectedValueOnce(new Error("Consent fetch failed"));
    renderWithQuery(<AccountPage />);
    await waitFor(() => {
      expect(screen.getByText("Consent fetch failed")).toBeInTheDocument();
    });
  });

  it("TrackedExamDetailPage shows loading, empty dates/syllabus, and error states", async () => {
    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: "token-123",
      email: "user@example.com",
      configured: true,
    });
    vi.spyOn(api, "getExam").mockResolvedValueOnce({
      exam: {
        id: "01950f4b-8f8b-7123-8abc-1234567890aa",
        name: "GATE CS",
        organization: null,
        status: "saved",
        syllabusProgress: { completed: 0, total: 0 },
        nextDate: null,
        notes: null,
        dates: [],
        syllabusItems: [],
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:00:00.000Z",
      },
    });

    const emptyRender = renderWithQuery(<TrackedExamDetailPage />);
    expect(screen.getByText(/Loading exam details/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("GATE CS")).toBeInTheDocument();
    });
    expect(screen.getByText(/No dates added yet/i)).toBeInTheDocument();
    expect(screen.getByText(/No syllabus topics yet/i)).toBeInTheDocument();
    emptyRender.unmount();

    vi.spyOn(api, "getExam").mockRejectedValueOnce(new Error("Exam not found"));
    renderWithQuery(<TrackedExamDetailPage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Exam not found");
    });
  });

  it("NotificationDetailPage shows loading, empty, and error states", async () => {
    vi.spyOn(api, "getNotification").mockResolvedValueOnce({
      notification: {
        id: "01950f4b-8f8b-7123-8abc-1234567890ab",
        examId: "01950f4b-8f8b-7123-8abc-1234567890ac",
        title: "ISRO ICRB 2027",
        advtNumber: null,
        currentRevisionNumber: 1,
        isVerified: false,
        verifiedBy: null,
        verifiedAt: null,
        nextDate: null,
        revisions: [],
        sourceDocuments: [],
        dates: [],
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:00:00.000Z",
      },
    });

    const emptyRender = renderWithQuery(<NotificationDetailPage />);
    expect(screen.getByText(/Loading notification/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("ISRO ICRB 2027")).toBeInTheDocument();
    });
    expect(screen.getByText(/No dates recorded/i)).toBeInTheDocument();
    expect(screen.getByText(/No source documents linked yet/i)).toBeInTheDocument();
    emptyRender.unmount();

    vi.spyOn(api, "getNotification").mockRejectedValueOnce(
      new Error("Notification unavailable"),
    );
    renderWithQuery(<NotificationDetailPage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Notification unavailable",
      );
    });
  });

  it("RegisterPage requires DPDP consent checkbox and AuthConfirmPage handles missing tokens", () => {
    const reg = render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText(/Email/i), {
      target: { value: "test@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create account/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/DPDP Act 2023/i);
    reg.unmount();

    render(<AuthConfirmPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Missing confirmation token/i,
    );
  });

  it("ensures all pages and components avoid fixed-width horizontal overflow at 360px", () => {
    const webRoot = resolve(import.meta.dirname, "..");
    const files = [
      ...collectSourceFiles(join(webRoot, "app")),
      ...collectSourceFiles(join(webRoot, "components")),
    ];

    const violations: string[] = [];
    const fixedPixelWidthPattern = /\b(?:min-)?w-\[(\d+)px\]/gu;

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      for (const match of content.matchAll(fixedPixelWidthPattern)) {
        const px = Number(match[1]);
        if (px > 320) {
          violations.push(`${file}: ${match[0]}`);
        }
      }
      if (/\bmin-w-\d{3,}\b/u.test(content)) {
        violations.push(`${file}: large min-w class`);
      }
    }

    expect(violations).toEqual([]);

    // Render key pages at 360px viewport width and verify responsive wrapper classes
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 360,
    });
    window.dispatchEvent(new Event("resize"));

    vi.spyOn(sessionHook, "useSession").mockReturnValue({
      loading: false,
      accessToken: null,
      email: null,
      configured: true,
    });

    const { container } = renderWithQuery(<ProfilePage />);
    const main = container.querySelector("main");
    expect(main).toHaveClass("w-full");
    expect(main?.className).not.toMatch(/w-\[4\d\dpx\]|w-\[5\d\dpx\]/);
  });
});
