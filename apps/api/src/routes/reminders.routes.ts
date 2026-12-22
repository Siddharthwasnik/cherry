import { UpdateReminderSubscriptionSchema } from "@cherry/shared";
import { Router } from "express";
import {
  createAuthMiddleware,
  requireAuthenticatedToken,
  requireConfirmedEmail,
  requirePermanentAccount,
} from "../auth/middleware.js";
import type { TokenVerifier } from "../auth/token-verifier.js";
import { parseRequestBody, parseUuidParam } from "../http/validation.js";
import type { AccountRepository } from "../repositories/account.repository.js";
import type { ReminderRepository } from "../repositories/reminder.repository.js";
import { buildReminderCalendarIcs } from "../services/calendar.service.js";
import {
  getReminderSubscription,
  istDateOnly,
  listReminderSubscriptions,
  subscriptionDeadlineEvents,
  updateReminderSubscription,
} from "../services/reminder.service.js";

export interface RemindersRouterDependencies {
  auth: TokenVerifier;
  accounts: AccountRepository;
  reminders: ReminderRepository;
  clientUrl?: string | undefined;
}

export function remindersRouter({
  auth,
  accounts,
  reminders,
  clientUrl,
}: RemindersRouterDependencies): Router {
  const router = Router();

  router.use(createAuthMiddleware(auth));
  router.use(requirePermanentAccount);
  router.use(requireConfirmedEmail);

  router.get("/subscriptions", async (_req, res) => {
    const token = requireAuthenticatedToken(res);
    const result = await listReminderSubscriptions(reminders, token.userId);
    res.status(200).json(result);
  });

  router.get("/calendar.ics", async (_req, res) => {
    const token = requireAuthenticatedToken(res);
    const subscriptions = await reminders.listSubscriptions(token.userId);
    const events = subscriptionDeadlineEvents(subscriptions, istDateOnly());
    const ics = buildReminderCalendarIcs(events, {
      ...(clientUrl ? { clientUrl } : {}),
    });
    res
      .status(200)
      .setHeader("Content-Type", "text/calendar; charset=utf-8")
      .setHeader(
        "Content-Disposition",
        'attachment; filename="cherry-reminders.ics"',
      )
      .setHeader("Cache-Control", "private, no-store")
      .send(ics);
  });

  router.get("/subscriptions/:examId", async (req, res) => {
    const examId = parseUuidParam(req.params.examId, "examId");
    const token = requireAuthenticatedToken(res);
    const result = await getReminderSubscription(
      reminders,
      token.userId,
      examId,
    );
    res.status(200).json(result);
  });

  router.put("/subscriptions/:examId", async (req, res) => {
    const examId = parseUuidParam(req.params.examId, "examId");
    const body = parseRequestBody(
      UpdateReminderSubscriptionSchema,
      req.body as unknown,
    );
    const token = requireAuthenticatedToken(res);
    const result = await updateReminderSubscription(
      reminders,
      accounts,
      token.userId,
      examId,
      body,
    );
    res.status(200).json(result);
  });

  return router;
}
