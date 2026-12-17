import {
  addDaysToDateOnly,
  createSubjectSchema,
  createTopicSchema,
  markTopicRevisedSchema,
  syllabusQuerySchema,
  updateSubjectSchema,
  updateTopicSchema,
  type CreateTopicInput,
} from "@cherry/shared";
import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { serializeSyllabusSubject, serializeSyllabusTopic } from "../services/preparation.dto";
import { computeRevisionSchedule } from "../services/revision.service";
import { formatDateOnly, parseDateOnly, todayInIST } from "../utils/dates";
import { ApiErrors, asyncHandler } from "../utils/errors";
import { routeParam } from "../utils/http";

export const syllabusRouter = Router();

async function assertOwnedOpportunity(userId: string, opportunityId: string): Promise<void> {
  const opportunity = await prisma.opportunity.findFirst({
    where: { id: opportunityId, userId },
    select: { id: true },
  });
  if (!opportunity) {
    throw ApiErrors.notFound("Opportunity not found");
  }
}

async function getOwnedSubject(userId: string, subjectId: string) {
  const subject = await prisma.syllabusSubject.findFirst({
    where: { id: subjectId, opportunity: { userId } },
    include: { topics: true },
  });
  if (!subject) {
    throw ApiErrors.notFound("Subject not found");
  }
  return subject;
}

async function getOwnedTopic(userId: string, topicId: string) {
  const topic = await prisma.syllabusTopic.findFirst({
    where: { id: topicId, subject: { opportunity: { userId } } },
  });
  if (!topic) {
    throw ApiErrors.notFound("Topic not found");
  }
  return topic;
}

async function nextSubjectOrder(opportunityId: string): Promise<number> {
  const result = await prisma.syllabusSubject.aggregate({
    where: { opportunityId },
    _max: { order: true },
  });
  return (result._max.order ?? -1) + 1;
}

async function nextTopicOrder(subjectId: string): Promise<number> {
  const result = await prisma.syllabusTopic.aggregate({
    where: { subjectId },
    _max: { order: true },
  });
  return (result._max.order ?? -1) + 1;
}

function buildTopicCreateData(subjectId: string, body: CreateTopicInput, order: number) {
  const today = todayInIST();
  const data: Prisma.SyllabusTopicUncheckedCreateInput = {
    subjectId,
    name: body.name,
    order,
    status: body.status ?? "not_started",
    strength: body.strength ?? null,
    questionsSolved: body.questionsSolved ?? 0,
    revisionIntervalDays: body.revisionIntervalDays ?? null,
    ...(body.resources !== undefined
      ? { resources: body.resources as unknown as Prisma.InputJsonValue }
      : {}),
  };

  if (body.status === "revised") {
    const interval = body.revisionIntervalDays ?? 1;
    data.revisionIntervalDays = interval;
    data.lastRevisedAt = parseDateOnly(today);
    data.nextRevisionAt = parseDateOnly(addDaysToDateOnly(today, interval));
  }

  return data;
}

syllabusRouter.get(
  "/subjects",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const query = syllabusQuerySchema.parse(req.query);
    await assertOwnedOpportunity(userId, query.opportunityId);

    const subjects = await prisma.syllabusSubject.findMany({
      where: { opportunityId: query.opportunityId },
      include: { topics: true },
      orderBy: [{ order: "asc" }, { name: "asc" }],
    });

    res.json({ subjects: subjects.map(serializeSyllabusSubject) });
  })
);

syllabusRouter.post(
  "/subjects",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = createSubjectSchema.parse(req.body);
    await assertOwnedOpportunity(userId, body.opportunityId);

    const duplicate = await prisma.syllabusSubject.findUnique({
      where: { opportunityId_name: { opportunityId: body.opportunityId, name: body.name } },
      select: { id: true },
    });
    if (duplicate) {
      throw ApiErrors.conflict("A subject with this name already exists", "SUBJECT_EXISTS");
    }

    const order = body.order ?? (await nextSubjectOrder(body.opportunityId));
    const subject = await prisma.syllabusSubject.create({
      data: { opportunityId: body.opportunityId, name: body.name, order },
      include: { topics: true },
    });

    res.status(201).json({ subject: serializeSyllabusSubject(subject) });
  })
);

syllabusRouter.patch(
  "/subjects/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = updateSubjectSchema.parse(req.body);
    const existing = await getOwnedSubject(userId, routeParam(req, "id"));

    if (body.name !== undefined && body.name !== existing.name) {
      const duplicate = await prisma.syllabusSubject.findFirst({
        where: {
          opportunityId: existing.opportunityId,
          name: body.name,
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw ApiErrors.conflict("A subject with this name already exists", "SUBJECT_EXISTS");
      }
    }

    const subject = await prisma.syllabusSubject.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.order !== undefined ? { order: body.order } : {}),
      },
      include: { topics: true },
    });

    res.json({ subject: serializeSyllabusSubject(subject) });
  })
);

syllabusRouter.delete(
  "/subjects/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const deleted = await prisma.syllabusSubject.deleteMany({
      where: { id: routeParam(req, "id"), opportunity: { userId } },
    });
    if (deleted.count === 0) {
      throw ApiErrors.notFound("Subject not found");
    }
    res.status(204).send();
  })
);

syllabusRouter.post(
  "/subjects/:id/topics",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = createTopicSchema.parse(req.body);
    const subject = await getOwnedSubject(userId, routeParam(req, "id"));

    const duplicate = await prisma.syllabusTopic.findUnique({
      where: { subjectId_name: { subjectId: subject.id, name: body.name } },
      select: { id: true },
    });
    if (duplicate) {
      throw ApiErrors.conflict("A topic with this name already exists in this subject", "TOPIC_EXISTS");
    }

    const order = body.order ?? (await nextTopicOrder(subject.id));
    const topic = await prisma.syllabusTopic.create({
      data: buildTopicCreateData(subject.id, body, order),
    });

    res.status(201).json({ topic: serializeSyllabusTopic(topic) });
  })
);

syllabusRouter.patch(
  "/topics/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = updateTopicSchema.parse(req.body);
    const existing = await getOwnedTopic(userId, routeParam(req, "id"));

    if (body.name !== undefined && body.name !== existing.name) {
      const duplicate = await prisma.syllabusTopic.findFirst({
        where: { subjectId: existing.subjectId, name: body.name, id: { not: existing.id } },
        select: { id: true },
      });
      if (duplicate) {
        throw ApiErrors.conflict(
          "A topic with this name already exists in this subject",
          "TOPIC_EXISTS"
        );
      }
    }

    const data: Prisma.SyllabusTopicUncheckedUpdateInput = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.order !== undefined) data.order = body.order;
    if (body.questionsSolved !== undefined) data.questionsSolved = body.questionsSolved;
    if (body.strength !== undefined) data.strength = body.strength;
    if (body.resources !== undefined) {
      data.resources = body.resources as unknown as Prisma.InputJsonValue;
    }

    const today = todayInIST();
    let scheduledLastRevised: Date | null = null;

    if (body.status !== undefined) {
      data.status = body.status;
      if (body.status === "revised" && existing.status !== "revised") {
        const schedule = computeRevisionSchedule(existing.revisionIntervalDays, today);
        scheduledLastRevised = parseDateOnly(schedule.lastRevisedAt);
        data.revisionIntervalDays = schedule.revisionIntervalDays;
        data.lastRevisedAt = scheduledLastRevised;
        data.nextRevisionAt = parseDateOnly(schedule.nextRevisionAt);
      } else if (body.status !== "revised" && existing.status === "revised") {
        // Leaving the revised state cancels the scheduled reminder.
        data.nextRevisionAt = null;
      }
    }

    if (body.revisionIntervalDays !== undefined) {
      data.revisionIntervalDays = body.revisionIntervalDays;
      const nextStatus = body.status ?? existing.status;
      if (nextStatus === "revised") {
        if (body.revisionIntervalDays === null) {
          data.nextRevisionAt = null;
        } else {
          const baseDate = scheduledLastRevised ?? existing.lastRevisedAt;
          const base = baseDate ? formatDateOnly(baseDate) : today;
          data.nextRevisionAt = parseDateOnly(addDaysToDateOnly(base, body.revisionIntervalDays));
        }
      }
    }

    const topic = await prisma.syllabusTopic.update({
      where: { id: existing.id },
      data,
    });

    res.json({ topic: serializeSyllabusTopic(topic) });
  })
);

syllabusRouter.post(
  "/topics/:id/revise",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = markTopicRevisedSchema.parse(req.body ?? {});
    const existing = await getOwnedTopic(userId, routeParam(req, "id"));

    const schedule = computeRevisionSchedule(existing.revisionIntervalDays, todayInIST());
    const topic = await prisma.syllabusTopic.update({
      where: { id: existing.id },
      data: {
        status: "revised",
        revisionIntervalDays: schedule.revisionIntervalDays,
        lastRevisedAt: parseDateOnly(schedule.lastRevisedAt),
        nextRevisionAt: parseDateOnly(schedule.nextRevisionAt),
        ...(body.strength !== undefined ? { strength: body.strength } : {}),
      },
    });

    res.json({ topic: serializeSyllabusTopic(topic) });
  })
);

syllabusRouter.delete(
  "/topics/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const deleted = await prisma.syllabusTopic.deleteMany({
      where: { id: routeParam(req, "id"), subject: { opportunity: { userId } } },
    });
    if (deleted.count === 0) {
      throw ApiErrors.notFound("Topic not found");
    }
    res.status(204).send();
  })
);
