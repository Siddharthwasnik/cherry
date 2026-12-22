import type {
  DueReminderRecord,
  ReminderRepository,
} from "../repositories/reminder.repository.js";
import { istDateOnly } from "./reminder.service.js";

export interface ReminderEmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface ReminderEmailSendResult {
  providerMessageId: string | null;
}

export interface ReminderEmailSender {
  send(message: ReminderEmailMessage): Promise<ReminderEmailSendResult>;
}

function dateStatusLabel(status: string): string {
  return status === "expected" ? "Expected (Estimate)" : status;
}

export function buildReminderEmail(
  reminder: DueReminderRecord,
  options: { clientUrl?: string } = {},
): ReminderEmailMessage {
  const deadlineDate = reminder.deadlineDate.toISOString().slice(0, 10);
  const statusLabel = dateStatusLabel(reminder.dateStatus);
  const lines = [
    `Reminder: the application deadline for ${reminder.notificationTitle} is ${deadlineDate}.`,
    "",
    `Status: ${statusLabel}`,
    `Exam: ${reminder.examName}`,
    `Organisation: ${reminder.organisationName}`,
    `Reminder interval: ${reminder.intervalDays} day(s) before the deadline`,
  ];

  if (reminder.dateStatus === "expected") {
    lines.push(
      "This date is an estimate. Verify it on the official source before relying on it.",
    );
  }

  if (options.clientUrl) {
    lines.push(
      "",
      `View notification: ${options.clientUrl}/notifications/${reminder.notificationId}`,
    );
  }

  lines.push(
    "",
    "You are receiving this email because you enabled deadline reminders for this exam in Cherry.",
    "You can turn reminders off for this exam at any time in Cherry.",
  );

  return {
    to: reminder.recipientEmail,
    subject: `Cherry reminder: ${reminder.notificationTitle} application deadline on ${deadlineDate}`,
    text: lines.join("\n"),
  };
}

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu;

export function sanitizeFailureMessage(error: unknown): string {
  const raw =
    error instanceof Error ? error.message : typeof error === "string" ? error : "Email delivery failed";
  const withoutEmails = raw.replace(EMAIL_PATTERN, "[redacted]");
  const message = withoutEmails.trim() === "" ? "Email delivery failed" : withoutEmails.trim();
  return message.length > 500 ? message.slice(0, 500) : message;
}

export interface ResendEmailSenderConfig {
  apiKey: string;
  from: string;
  apiUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Minimal Resend HTTP API client using fetch, avoiding an extra SDK dependency.
 */
export function createResendEmailSender(
  config: ResendEmailSenderConfig,
): ReminderEmailSender {
  const fetchImpl = config.fetchImpl ?? fetch;
  const apiUrl = config.apiUrl ?? "https://api.resend.com/emails";

  return {
    async send(message) {
      let response: Response;
      try {
        response = await fetchImpl(apiUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            from: config.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new Error("Email provider request failed");
      }

      if (!response.ok) {
        throw new Error(`Email provider responded with HTTP ${response.status}`);
      }

      let providerMessageId: string | null = null;
      try {
        const payload = (await response.json()) as { id?: unknown };
        if (typeof payload.id === "string" && payload.id.length > 0) {
          providerMessageId = payload.id.slice(0, 200);
        }
      } catch {
        providerMessageId = null;
      }

      return { providerMessageId };
    },
  };
}

export interface ProcessRemindersOptions {
  now?: Date;
  limit?: number;
  clientUrl?: string;
}

export interface ProcessRemindersSummary {
  claimed: number;
  sent: number;
  failed: number;
}

export async function processDueReminders(
  repository: ReminderRepository,
  sender: ReminderEmailSender,
  options: ProcessRemindersOptions = {},
): Promise<ProcessRemindersSummary> {
  const now = options.now ?? new Date();
  const today = istDateOnly(now);
  const due = await repository.claimDueReminders(today, options.limit);

  let sent = 0;
  let failed = 0;

  for (const reminder of due) {
    const email = buildReminderEmail(reminder, {
      ...(options.clientUrl ? { clientUrl: options.clientUrl } : {}),
    });

    let result: ReminderEmailSendResult;
    try {
      result = await sender.send(email);
    } catch (error) {
      await repository.markReminderFailed(
        reminder.id,
        sanitizeFailureMessage(error),
        now,
      );
      failed += 1;
      continue;
    }

    await repository.markReminderSent(reminder.id, result.providerMessageId, now);
    sent += 1;
  }

  return { claimed: due.length, sent, failed };
}

export interface ReminderSchedulerOptions {
  repository: ReminderRepository;
  sender: ReminderEmailSender;
  intervalMs?: number;
  clientUrl?: string;
  now?: () => Date;
  onError?: (error: unknown) => void;
}

export interface ReminderScheduler {
  runOnce(): Promise<ProcessRemindersSummary>;
  start(): void;
  stop(): void;
}

export function createReminderScheduler(
  options: ReminderSchedulerOptions,
): ReminderScheduler {
  const intervalMs = options.intervalMs ?? 60_000;
  const now = options.now ?? (() => new Date());
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  async function runOnce(): Promise<ProcessRemindersSummary> {
    return processDueReminders(options.repository, options.sender, {
      now: now(),
      ...(options.clientUrl ? { clientUrl: options.clientUrl } : {}),
    });
  }

  function tick(): void {
    if (running) {
      return;
    }
    running = true;
    void runOnce()
      .catch((error: unknown) => {
        options.onError?.(error);
      })
      .finally(() => {
        running = false;
      });
  }

  return {
    runOnce,
    start() {
      if (timer) {
        return;
      }
      tick();
      timer = setInterval(tick, intervalMs);
      if (typeof timer.unref === "function") {
        timer.unref();
      }
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}
