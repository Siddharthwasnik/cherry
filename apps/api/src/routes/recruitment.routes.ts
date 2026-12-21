import { PaginationQuerySchema } from "@cherry/shared";
import { Router } from "express";
import { parseRequestQuery, parseUuidParam } from "../http/validation.js";
import type { RecruitmentRepository } from "../repositories/recruitment.repository.js";
import {
  getNotification,
  listExams,
  listNotifications,
  listOrganisations,
} from "../services/recruitment.service.js";

export function recruitmentRouter(repo: RecruitmentRepository): Router {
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
