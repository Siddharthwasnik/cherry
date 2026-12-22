import type { NotificationRecord } from "../repositories/recruitment.repository.js";
import { subtractDays } from "./reminder.service.js";

export interface CalendarEventInput {
  uid: string;
  startDate: string;
  endDate?: string;
  summary: string;
  description?: string;
  url?: string;
}

export interface CalendarOptions {
  calendarName?: string;
  generatedAt?: Date;
  clientUrl?: string;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/gu, "\\\\")
    .replace(/\r\n|\r|\n/gu, "\\n")
    .replace(/;/gu, "\\;")
    .replace(/,/gu, "\\,");
}

function foldIcsLine(line: string): string {
  const maxOctets = 75;
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  let isFirst = true;

  for (const char of line) {
    const charBytes = Buffer.byteLength(char, "utf8");
    const limit = isFirst ? maxOctets : maxOctets - 1;
    if (currentBytes + charBytes > limit && current.length > 0) {
      chunks.push(isFirst ? current : ` ${current}`);
      current = char;
      currentBytes = charBytes;
      isFirst = false;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  chunks.push(isFirst ? current : ` ${current}`);
  return chunks.join("\r\n");
}

export function formatIcsDate(dateOnly: string): string {
  return dateOnly.replace(/-/gu, "");
}

function formatUtcTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/gu, "").replace(/\.\d{3}Z$/u, "Z");
}

export function buildCalendarIcs(
  events: readonly CalendarEventInput[],
  options: CalendarOptions = {},
): string {
  const generatedAt = options.generatedAt ?? new Date();
  const dtstamp = formatUtcTimestamp(generatedAt);
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cherry//Recruitment Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];

  if (options.calendarName) {
    lines.push(`X-WR-CALNAME:${escapeIcsText(options.calendarName)}`);
  }

  for (const event of events) {
    const endDate =
      event.endDate ?? subtractDays(event.startDate, -1);
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeIcsText(event.uid)}`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(event.startDate)}`);
    lines.push(`DTEND;VALUE=DATE:${formatIcsDate(endDate)}`);
    lines.push(`SUMMARY:${escapeIcsText(event.summary)}`);
    if (event.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
    }
    if (event.url) {
      lines.push(`URL:${event.url}`);
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}

function dateStatusLabel(status: string): string {
  return status === "expected" ? "Expected (Estimate)" : status;
}

function describeDate(
  status: string,
  parts: {
    notificationTitle: string;
    examName?: string;
    organisationName?: string;
    source?: string | null;
  },
): string {
  const descriptionLines = [
    `Status: ${dateStatusLabel(status)}.`,
  ];
  if (status === "expected") {
    descriptionLines.push(
      "This is an estimated date. Verify on the official source before relying on it.",
    );
  }
  descriptionLines.push(`Notification: ${parts.notificationTitle}`);
  if (parts.examName) {
    descriptionLines.push(`Exam: ${parts.examName}`);
  }
  if (parts.organisationName) {
    descriptionLines.push(`Organisation: ${parts.organisationName}`);
  }
  if (parts.source) {
    descriptionLines.push(`Source: ${parts.source}`);
  }
  descriptionLines.push("Exported from Cherry.");
  return descriptionLines.join("\n");
}

export function buildNotificationCalendarIcs(
  notification: NotificationRecord,
  options: CalendarOptions = {},
): string {
  const events: CalendarEventInput[] = notification.dates
    .filter(
      (date) =>
        date.revisionNumber === notification.currentRevisionNumber &&
        date.dateValue !== null,
    )
    .map((date) => {
      const dateValue = date.dateValue!.toISOString().slice(0, 10);
      const estimateSuffix =
        date.status === "expected" ? " (Expected — estimate)" : "";
      return {
        uid: `notification-${notification.id}-date-${date.id}@cherry.local`,
        startDate: dateValue,
        summary: `${notification.title} — ${date.label}${estimateSuffix}`,
        description: describeDate(date.status, {
          notificationTitle: notification.title,
          ...(notification.exam ? { examName: notification.exam.name } : {}),
          ...(notification.exam?.organisation
            ? { organisationName: notification.exam.organisation.name }
            : {}),
          source: date.source,
        }),
        ...(options.clientUrl
          ? { url: `${options.clientUrl}/notifications/${notification.id}` }
          : {}),
      };
    });

  return buildCalendarIcs(events, {
    ...options,
    calendarName: options.calendarName ?? notification.title,
  });
}

export interface ReminderCalendarEventInput {
  uidKey: string;
  notificationId: string;
  title: string;
  deadlineDate: string;
  dateStatus: string;
}

export function buildReminderCalendarIcs(
  events: readonly ReminderCalendarEventInput[],
  options: CalendarOptions = {},
): string {
  const calendarEvents: CalendarEventInput[] = events.map((event) => ({
    uid: `deadline-${event.uidKey}@cherry.local`,
    startDate: event.deadlineDate,
    summary: `${event.title} — Application deadline${
      event.dateStatus === "expected" ? " (Expected — estimate)" : ""
    }`,
    description: describeDate(event.dateStatus, {
      notificationTitle: event.title,
    }),
    ...(options.clientUrl
      ? { url: `${options.clientUrl}/notifications/${event.notificationId}` }
      : {}),
  }));

  return buildCalendarIcs(calendarEvents, {
    ...options,
    calendarName: options.calendarName ?? "Cherry Reminders",
  });
}
