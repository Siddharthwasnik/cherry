import { PaginationQuerySchema } from "@cherry/shared";
import { Router } from "express";
import { notFoundError } from "../errors/api-error.js";
import { parseRequestQuery, parseUuidParam } from "../http/validation.js";
import type { RecruitmentRepository } from "../repositories/recruitment.repository.js";
import { buildNotificationCalendarIcs } from "../services/calendar.service.js";
import {
  getNotification,
  listExams,
  listNotifications,
  listOrganisations,
} from "../services/recruitment.service.js";

export interface RecruitmentRouterOptions {
  clientUrl?: string | undefined;
}

export function recruitmentRouter(
  repo: RecruitmentRepository,
  options: RecruitmentRouterOptions = {},
): Router {
  const router = Router();

  router.get("/organisations", async (req, res) => {
    const query = parseRequestQuery(PaginationQuerySchema, req.query);
    const result = await listOrganisations(repo, query);
    res.status(200).json(result);
  });

  router.get("/exams", async (req, res) => {
    const query = parseRequestQuery(PaginationQuerySchema, req.query);
    const result = await listExams(repo, query);
    res.status(200).json(result);
  });

  router.get("/notifications", async (req, res) => {
    const query = parseRequestQuery(PaginationQuerySchema, req.query);
    const result = await listNotifications(repo, query);
    res.status(200).json(result);
  });

  router.get("/notifications/:notificationId/calendar.ics", async (req, res) => {
    const notificationId = parseUuidParam(
      req.params.notificationId,
      "notificationId",
    );
    const notification = await repo.getNotificationById(notificationId);
    if (!notification) {
      throw notFoundError("Notification not found");
    }
    const ics = buildNotificationCalendarIcs(notification, {
      ...(options.clientUrl ? { clientUrl: options.clientUrl } : {}),
    });
    res
      .status(200)
      .setHeader("Content-Type", "text/calendar; charset=utf-8")
      .setHeader(
        "Content-Disposition",
        `attachment; filename="notification-${notificationId}.ics"`,
      )
      .setHeader("Cache-Control", "public, max-age=300")
      .send(ics);
  });

  router.get("/notifications/:notificationId", async (req, res) => {
    const notificationId = parseUuidParam(
      req.params.notificationId,
      "notificationId",
    );
    const result = await getNotification(repo, notificationId);
    res.status(200).json(result);
  });

  return router;
}
