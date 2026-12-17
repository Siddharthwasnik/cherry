import {
  createStudyLogSchema,
  createTaskSchema,
  daysBetweenDateOnly,
  studyLogQuerySchema,
  taskListQuerySchema,
  updateTaskSchema,
} from "@cherry/shared";
import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { computeNextDeadline, type UpcomingDate } from "../services/dto";
import {
  serializeReminder,
  serializeStudyLog,
  serializeStudyTask,
  type NearestDeadline,
} from "../services/preparation.dto";
import { buildDeadlineLookup, sortTasksByPriority } from "../services/priority.service";
import { formatDateOnly, parseDateOnly, todayInIST } from "../utils/dates";
import { ApiErrors, asyncHandler } from "../utils/errors";
import { routeParam } from "../utils/http";

export const plannerRouter = Router();

const TASK_LIST_LIMIT = 500;
const LOG_LIST_LIMIT = 1000;

interface LinkInput {
  opportunityId?: string | null;
  topicId?: string | null;
}

/**
 * Resolves optional opportunity/topic links for tasks and study logs.
 * - Links must belong to the signed-in user.
 * - A chosen topic implies its opportunity.
 * - Changing the opportunity without choosing a new topic drops the old
 *   topic link; an explicitly mismatched pair is rejected.
 */
async function resolveLinks(
  userId: string,
  input: LinkInput,
  existing: { opportunityId: string | null; topicId: string | null } | null
): Promise<{ opportunityId: string | null; topicId: string | null }> {
  const opportunityProvided = input.opportunityId !== undefined;
  const topicProvided = input.topicId !== undefined;

  let opportunityId = opportunityProvided
    ? (input.opportunityId ?? null)
    : (existing?.opportunityId ?? null);
  let topicId = topicProvided ? (input.topicId ?? null) : (existing?.topicId ?? null);

  let topicOpportunityId: string | null = null;
  if (topicId) {
    const topic = await prisma.syllabusTopic.findFirst({
      where: { id: topicId, subject: { opportunity: { userId } } },
      select: { id: true, subject: { select: { opportunityId: true } } },
    });
    if (!topic) {
      throw ApiErrors.notFound("Topic not found");
    }
    topicOpportunityId = topic.subject.opportunityId;
  }

  if (opportunityProvided && opportunityId) {
    const opportunity = await prisma.opportunity.findFirst({
      where: { id: opportunityId, userId },
      select: { id: true },
    });
    if (!opportunity) {
      throw ApiErrors.notFound("Opportunity not found");
    }
  }

  if (topicOpportunityId) {
    if (opportunityProvided && input.opportunityId === null && topicProvided && topicId) {
      throw ApiErrors.badRequest("A linked topic requires its opportunity");
    }
    if (opportunityId === null) {
      if (topicProvided) {
        opportunityId = topicOpportunityId;
      } else {
        topicId = null;
      }
    } else if (opportunityId !== topicOpportunityId) {
      if (topicProvided) {
        throw ApiErrors.badRequest("Topic does not belong to the selected opportunity");
      }
      topicId = null;
    }
  }

  return { opportunityId, topicId };
}

async function loadDeadlines(
  userId: string,
  opportunityIds: Iterable<string>
): Promise<Map<string, NearestDeadline>> {
  const ids = [...new Set(opportunityIds)].filter((id) => id.length > 0);
  const deadlines = new Map<string, NearestDeadline>();
  if (ids.length === 0) return deadlines;

  const today = todayInIST();
  const opportunities = await prisma.opportunity.findMany({
    where: { userId, id: { in: ids } },
    select: { id: true, dates: true },
  });

  for (const opportunity of opportunities) {
    const next: UpcomingDate | null = computeNextDeadline(opportunity.dates, today);
    if (next) {
      deadlines.set(opportunity.id, {
        ...next,
        daysAway: daysBetweenDateOnly(today, next.dateValue),
      });
    }
  }
  return deadlines;
}

const taskInclude = {
  opportunity: { select: { id: true, title: true } },
  topic: { select: { id: true, name: true } },
} satisfies Prisma.StudyTaskInclude;

const logInclude = {
  opportunity: { select: { id: true, title: true } },
  topic: {
    select: {
      id: true,
      name: true,
      subject: {
        select: {
          name: true,
          opportunity: { select: { id: true, title: true } },
        },
      },
    },
  },
} satisfies Prisma.StudyLogInclude;

plannerRouter.get(
  "/tasks",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const query = taskListQuerySchema.parse(req.query);

    const where: Prisma.StudyTaskWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.opportunityId ? { opportunityId: query.opportunityId } : {}),
    };

    if (query.from !== undefined || query.to !== undefined) {
      where.plannedFor = {
        ...(query.from !== undefined ? { gte: parseDateOnly(query.from) } : {}),
        ...(query.to !== undefined ? { lte: parseDateOnly(query.to) } : {}),
      };
    }

    const tasks = await prisma.studyTask.findMany({
      where,
      include: taskInclude,
      orderBy: [{ plannedFor: "asc" }, { createdAt: "asc" }],
      take: TASK_LIST_LIMIT,
    });

    const deadlines = await loadDeadlines(
      userId,
      tasks.map((task) => task.opportunityId).filter((id): id is string => id !== null)
    );

    let items = tasks.map((task) =>
      serializeStudyTask(
        task,
        task.opportunityId ? (deadlines.get(task.opportunityId) ?? null) : null
      )
    );

    if (query.sort === "priority") {
      const lookup = buildDeadlineLookup(
        [...deadlines.entries()].map(([id, deadline]) => ({ id, deadline: deadline.dateValue }))
      );
      items = sortTasksByPriority(items, lookup);
    }

    res.json({ tasks: items, total: items.length });
  })
);

plannerRouter.get(
  "/reminders",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const today = todayInIST();

    const topics = await prisma.syllabusTopic.findMany({
      where: {
        status: "revised",
        nextRevisionAt: { not: null, lte: parseDateOnly(today) },
        subject: { opportunity: { userId } },
      },
      include: {
        subject: {
          include: {
            opportunity: { select: { id: true, title: true } },
          },
        },
      },
      orderBy: [{ nextRevisionAt: "asc" }, { name: "asc" }],
      take: 200,
    });

    const reminders = topics.map((topic) => {
      const nextRevisionAt = topic.nextRevisionAt ? formatDateOnly(topic.nextRevisionAt) : null;
      const daysOverdue = nextRevisionAt ? Math.max(daysBetweenDateOnly(nextRevisionAt, today), 0) : 0;
      return serializeReminder(topic, daysOverdue);
    });

    res.json({ reminders, today });
  })
);

plannerRouter.post(
  "/tasks",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = createTaskSchema.parse(req.body);
    const links = await resolveLinks(
      userId,
      { opportunityId: body.opportunityId, topicId: body.topicId },
      null
    );

    const status = body.status ?? "todo";
    const task = await prisma.studyTask.create({
      data: {
        userId,
        title: body.title,
        notes: body.notes ?? null,
        plannedFor: parseDateOnly(body.plannedFor),
        durationMinutes: body.durationMinutes ?? null,
        priority: body.priority ?? null,
        status,
        completedAt: status === "done" ? new Date() : null,
        opportunityId: links.opportunityId,
        topicId: links.topicId,
      },
      include: taskInclude,
    });

    const deadlines = await loadDeadlines(
      userId,
      task.opportunityId ? [task.opportunityId] : []
    );

    res.status(201).json({
      task: serializeStudyTask(
        task,
        task.opportunityId ? (deadlines.get(task.opportunityId) ?? null) : null
      ),
    });
  })
);

plannerRouter.patch(
  "/tasks/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = updateTaskSchema.parse(req.body);
    const taskId = routeParam(req, "id");

    const existing = await prisma.studyTask.findFirst({ where: { id: taskId, userId } });
    if (!existing) {
      throw ApiErrors.notFound("Task not found");
    }

    const links = await resolveLinks(
      userId,
      { opportunityId: body.opportunityId, topicId: body.topicId },
      existing
    );

    const data: Prisma.StudyTaskUncheckedUpdateInput = {};
    if (body.title !== undefined) data.title = body.title;
    if (body.notes !== undefined) data.notes = body.notes;
    if (body.plannedFor !== undefined) data.plannedFor = parseDateOnly(body.plannedFor);
    if (body.durationMinutes !== undefined) data.durationMinutes = body.durationMinutes;
    if (body.priority !== undefined) data.priority = body.priority;

    if (body.status !== undefined) {
      data.status = body.status;
      if (body.status === "done") {
        if (existing.status !== "done" || existing.completedAt === null) {
          data.completedAt = new Date();
        }
      } else {
        data.completedAt = null;
      }
    }

    if (links.opportunityId !== existing.opportunityId) data.opportunityId = links.opportunityId;
    if (links.topicId !== existing.topicId) data.topicId = links.topicId;

    const task = await prisma.studyTask.update({
      where: { id: existing.id },
      data,
      include: taskInclude,
    });

    const deadlines = await loadDeadlines(
      userId,
      task.opportunityId ? [task.opportunityId] : []
    );

    res.json({
      task: serializeStudyTask(
        task,
        task.opportunityId ? (deadlines.get(task.opportunityId) ?? null) : null
      ),
    });
  })
);

plannerRouter.delete(
  "/tasks/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const deleted = await prisma.studyTask.deleteMany({
      where: { id: routeParam(req, "id"), userId },
    });
    if (deleted.count === 0) {
      throw ApiErrors.notFound("Task not found");
    }
    res.status(204).send();
  })
);

plannerRouter.get(
  "/logs",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const query = studyLogQuerySchema.parse(req.query);

    const where: Prisma.StudyLogWhereInput = {
      userId,
      ...(query.opportunityId ? { opportunityId: query.opportunityId } : {}),
    };

    if (query.from !== undefined || query.to !== undefined) {
      where.studiedOn = {
        ...(query.from !== undefined ? { gte: parseDateOnly(query.from) } : {}),
        ...(query.to !== undefined ? { lte: parseDateOnly(query.to) } : {}),
      };
    }

    const logs = await prisma.studyLog.findMany({
      where,
      include: logInclude,
      orderBy: [{ studiedOn: "desc" }, { createdAt: "desc" }],
      take: LOG_LIST_LIMIT,
    });

    const items = logs.map(serializeStudyLog);
    res.json({
      logs: items,
      totalMinutes: items.reduce((sum, log) => sum + log.minutes, 0),
    });
  })
);

plannerRouter.post(
  "/logs",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = createStudyLogSchema.parse(req.body);
    const links = await resolveLinks(
      userId,
      { opportunityId: body.opportunityId, topicId: body.topicId },
      null
    );

    const log = await prisma.studyLog.create({
      data: {
        userId,
        opportunityId: links.opportunityId,
        topicId: links.topicId,
        studiedOn: parseDateOnly(body.studiedOn),
        minutes: body.minutes,
        notes: body.notes ?? null,
      },
      include: logInclude,
    });

    res.status(201).json({ log: serializeStudyLog(log) });
  })
);

plannerRouter.delete(
  "/logs/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const deleted = await prisma.studyLog.deleteMany({
      where: { id: routeParam(req, "id"), userId },
    });
    if (deleted.count === 0) {
      throw ApiErrors.notFound("Study log not found");
    }
    res.status(204).send();
  })
);
