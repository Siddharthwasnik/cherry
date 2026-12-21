"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EligibilityCard } from "@/components/eligibility-card";
import { listNotifications } from "@/lib/api";

export function TrackerEligibilityPanel() {
  const [notificationId, setNotificationId] = useState("");
  const notificationsQuery = useQuery({
    queryKey: ["recruitment-notifications"],
    queryFn: listNotifications,
  });

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5">
      <h2 className="text-base font-semibold text-neutral-900">
        Check eligibility for a notification
      </h2>
      <p className="mt-1 text-xs text-neutral-600">
        Pick a verified recruitment notification to check against your saved
        profile.
      </p>

      {notificationsQuery.isPending ? (
        <p className="mt-3 text-sm text-neutral-600">
          Loading notifications...
        </p>
      ) : notificationsQuery.isError ? (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {notificationsQuery.error.message}
        </div>
      ) : notificationsQuery.data.items.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-600">
          No recruitment notifications are available yet.
        </p>
      ) : (
        <div className="mt-3">
          <label
            htmlFor="tracker-eligibility-notification"
            className="block text-sm font-medium text-neutral-800"
          >
            Notification
          </label>
          <select
            id="tracker-eligibility-notification"
            value={notificationId}
            onChange={(e) => setNotificationId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Select a notification...</option>
            {notificationsQuery.data.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
                {item.organisationName ? ` — ${item.organisationName}` : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      {notificationId ? (
        <div className="mt-4">
          <EligibilityCard notificationId={notificationId} />
        </div>
      ) : null}
    </section>
  );
}
