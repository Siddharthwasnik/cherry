import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchHealth,
  fetchReminderSubscription,
  listReminderSubscriptions,
  notificationCalendarUrl,
  updateReminderSubscription,
} from "./api";

const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

afterEach(() => {
  vi.unstubAllGlobals();

  if (originalApiUrl === undefined) {
    delete process.env.NEXT_PUBLIC_API_URL;
  } else {
    process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  }
});

function mockFetch(response: {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("fetchHealth", () => {
  it("returns a parsed connected response", async () => {
    process.env.NEXT_PUBLIC_API_URL = "http://api.test/api/v1";
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          status: "ok",
          database: "connected",
          checkedAt: "2026-12-19T10:00:00.000Z",
        }),
    });

    await expect(fetchHealth()).resolves.toEqual({
      status: "ok",
      database: "connected",
      checkedAt: "2026-12-19T10:00:00.000Z",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://api.test/api/v1/health",
      expect.anything(),
    );
  });

  it("throws a helpful error when the database is disconnected", async () => {
    mockFetch({
      ok: false,
      status: 503,
      json: () =>
        Promise.resolve({
          status: "degraded",
          database: "disconnected",
          checkedAt: "2026-12-19T10:00:00.000Z",
        }),
    });

    await expect(fetchHealth()).rejects.toThrow(/cannot reach the database/i);
  });

  it("rejects an unexpected response shape", async () => {
    mockFetch({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ status: "ok" }),
    });

    await expect(fetchHealth()).rejects.toThrow(/unexpected health response/i);
  });

  it("rejects a non-JSON response", async () => {
    mockFetch({
      ok: false,
      status: 502,
      json: () => Promise.reject(new SyntaxError("bad json")),
    });

    await expect(fetchHealth()).rejects.toThrow(/non-JSON response/i);
  });
});

const examId = "01950f4b-8f8b-7123-8abc-1234567890ac";
const notificationId = "01950f4b-8f8b-7123-8abc-1234567890ab";

const reminderFixture = {
  id: "01950f4b-8f8b-7123-8abc-1234567890ad",
  examId,
  notificationId,
  notificationTitle: "ISRO ICRB 2027",
  deadlineDate: "2027-03-15",
  dateStatus: "expected" as const,
  intervalDays: 7 as const,
  scheduledFor: "2027-03-08",
  status: "pending" as const,
  sentAt: null,
  cancelledAt: null,
  createdAt: "2026-12-21T10:00:00.000Z",
};

const subscriptionFixture = {
  id: "01950f4b-8f8b-7123-8abc-1234567890ae",
  examId,
  recipientEmail: "candidate@example.com",
  enabled: true,
  createdAt: "2026-12-21T10:00:00.000Z",
  updatedAt: "2026-12-21T10:00:00.000Z",
  reminders: [reminderFixture],
};

describe("phase 4 reminder API client", () => {
  it("fetches a subscription state for an exam", async () => {
    process.env.NEXT_PUBLIC_API_URL = "http://api.test/api/v1";
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ subscription: subscriptionFixture }),
    });

    await expect(
      fetchReminderSubscription("test-token", examId),
    ).resolves.toEqual({ subscription: subscriptionFixture });
    expect(fetchMock).toHaveBeenCalledWith(
      `http://api.test/api/v1/reminders/subscriptions/${examId}`,
      expect.objectContaining({
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: "Bearer test-token",
        },
      }),
    );
  });

  it("lists all reminder subscriptions for the user", async () => {
    process.env.NEXT_PUBLIC_API_URL = "http://api.test/api/v1";
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ items: [subscriptionFixture] }),
    });

    await expect(listReminderSubscriptions("test-token")).resolves.toEqual({
      items: [subscriptionFixture],
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://api.test/api/v1/reminders/subscriptions",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("normalizes email input and sends a PUT update", async () => {
    process.env.NEXT_PUBLIC_API_URL = "http://api.test/api/v1";
    const fetchMock = mockFetch({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ subscription: subscriptionFixture }),
    });

    await expect(
      updateReminderSubscription("test-token", examId, {
        enabled: true,
        recipientEmail: "  Candidate@Example.com  ",
      }),
    ).resolves.toEqual({ subscription: subscriptionFixture });
    expect(fetchMock).toHaveBeenCalledWith(
      `http://api.test/api/v1/reminders/subscriptions/${examId}`,
      expect.objectContaining({
        method: "PUT",
        headers: {
          Accept: "application/json",
          Authorization: "Bearer test-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enabled: true,
          recipientEmail: "candidate@example.com",
        }),
      }),
    );
  });

  it("rejects an invalid email before calling fetch", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(() =>
      updateReminderSubscription("test-token", examId, {
        enabled: true,
        recipientEmail: "not-an-email",
      }),
    ).toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("exposes the public notification calendar URL", () => {
    process.env.NEXT_PUBLIC_API_URL = "http://api.test/api/v1";
    expect(notificationCalendarUrl(notificationId)).toBe(
      `http://api.test/api/v1/recruitment/notifications/${notificationId}/calendar.ics`,
    );

    delete process.env.NEXT_PUBLIC_API_URL;
    expect(notificationCalendarUrl(notificationId)).toBe(
      `http://localhost:5000/api/v1/recruitment/notifications/${notificationId}/calendar.ics`,
    );
  });
});
