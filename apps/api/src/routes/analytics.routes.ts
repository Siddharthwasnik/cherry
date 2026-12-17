import { createMockTestSchema, updateMockTestSchema } from "@cherry/shared";
import { Prisma } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { buildAnalyticsOverview } from "../services/analytics.service";
import { parseSectionBreakdown, serializeMockTest } from "../services/preparation.dto";
import { formatDateOnly, parseDateOnly } from "../utils/dates";
import { ApiErrors, asyncHandler } from "../utils/errors";
import { routeParam } from "../utils/http";

export const analyticsRouter = Router();

const mockTestInclude = {
  opportunity: { select: { id: true, title: true } },
} satisfies Prisma.MockTestInclude;

async function assertOwnedOpportunity(userId: string, opportunityId: string): Promise<void> {
  const opportunity = await prisma.opportunity.findFirst({
    where: { id: opportunityId, userId },
    select: { id: true },
  });
  if (!opportunity) {
    throw ApiErrors.notFound("Opportunity not found");
  }
}

analyticsRouter.get(
  "/overview",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);

    const [logs, mockTests, topics, tasks] = await Promise.all([
      prisma.studyLog.findMany({
        where: { userId },
        include: {
          opportunity: { select: { title: true } },
          topic: {
            select: {
              subject: {
                select: {
                  name: true,
                  opportunity: { select: { title: true } },
                },
              },
            },
          },
        },
        orderBy: { studiedOn: "desc" },
        take: 5000,
      }),
      prisma.mockTest.findMany({
        where: { userId },
        include: { opportunity: { select: { id: true, title: true } } },
        orderBy: [{ takenOn: "asc" }, { name: "asc" }],
        take: 1000,
      }),
      prisma.syllabusTopic.findMany({
        where: { subject: { opportunity: { userId } } },
        include: {
          subject: {
            select: {
              name: true,
              opportunity: { select: { id: true, title: true } },
            },
          },
        },
        take: 5000,
      }),
      prisma.studyTask.findMany({
        where: { userId },
        select: { status: true },
        take: 5000,
      }),
    ]);

    const overview = buildAnalyticsOverview({
      logs: logs.map((log) => ({
        studiedOn: formatDateOnly(log.studiedOn),
        minutes: log.minutes,
        subjectName: log.topic?.subject.name ?? null,
        opportunityTitle:
          log.opportunity?.title ?? log.topic?.subject.opportunity.title ?? null,
      })),
      mockTests: mockTests.map((test) => ({
        id: test.id,
        name: test.name,
        takenOn: formatDateOnly(test.takenOn),
        score: test.score,
        maxScore: test.maxScore,
        accuracyPercent: test.accuracyPercent,
        timeSpentMinutes: test.timeSpentMinutes,
        opportunityId: test.opportunityId,
        opportunityTitle: test.opportunity?.title ?? null,
        sectionBreakdown: parseSectionBreakdown(test.sectionBreakdown),
      })),
      topics: topics.map((topic) => ({
        id: topic.id,
        name: topic.name,
        subjectName: topic.subject.name,
        opportunityId: topic.subject.opportunity.id,
        opportunityTitle: topic.subject.opportunity.title,
        status: topic.status,
        strength: topic.strength,
        questionsSolved: topic.questionsSolved,
        nextRevisionAt: topic.nextRevisionAt ? formatDateOnly(topic.nextRevisionAt) : null,
      })),
      tasks: tasks.map((task) => ({ status: task.status })),
    });

    res.json(overview);
  })
);

analyticsRouter.get(
  "/mock-tests",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const mockTests = await prisma.mockTest.findMany({
      where: { userId },
      include: mockTestInclude,
      orderBy: [{ takenOn: "desc" }, { createdAt: "desc" }],
      take: 500,
    });

    res.json({ items: mockTests.map(serializeMockTest), total: mockTests.length });
  })
);

analyticsRouter.post(
  "/mock-tests",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = createMockTestSchema.parse(req.body);

    if (body.opportunityId) {
      await assertOwnedOpportunity(userId, body.opportunityId);
    }

    const mockTest = await prisma.mockTest.create({
      data: {
        userId,
        name: body.name,
        takenOn: parseDateOnly(body.takenOn),
        score: body.score,
        maxScore: body.maxScore,
        accuracyPercent: body.accuracyPercent ?? null,
        timeSpentMinutes: body.timeSpentMinutes ?? null,
        opportunityId: body.opportunityId ?? null,
        ...(body.sectionBreakdown
          ? { sectionBreakdown: body.sectionBreakdown as unknown as Prisma.InputJsonValue }
          : {}),
      },
      include: mockTestInclude,
    });

    res.status(201).json({ mockTest: serializeMockTest(mockTest) });
  })
);

analyticsRouter.patch(
  "/mock-tests/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = updateMockTestSchema.parse(req.body);
    const mockTestId = routeParam(req, "id");

    const existing = await prisma.mockTest.findFirst({ where: { id: mockTestId, userId } });
    if (!existing) {
      throw ApiErrors.notFound("Mock test not found");
    }

    const nextScore = body.score ?? existing.score;
    const nextMaxScore = body.maxScore ?? existing.maxScore;
    if (nextScore > nextMaxScore) {
      throw ApiErrors.badRequest("score cannot exceed maxScore");
    }

    if (body.opportunityId) {
      await assertOwnedOpportunity(userId, body.opportunityId);
    }

    const data: Prisma.MockTestUncheckedUpdateInput = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.takenOn !== undefined) data.takenOn = parseDateOnly(body.takenOn);
    if (body.score !== undefined) data.score = body.score;
    if (body.maxScore !== undefined) data.maxScore = body.maxScore;
    if (body.accuracyPercent !== undefined) data.accuracyPercent = body.accuracyPercent;
    if (body.timeSpentMinutes !== undefined) data.timeSpentMinutes = body.timeSpentMinutes;
    if (body.opportunityId !== undefined) data.opportunityId = body.opportunityId;
    if (body.sectionBreakdown !== undefined) {
      data.sectionBreakdown =
        body.sectionBreakdown === null
          ? Prisma.DbNull
          : (body.sectionBreakdown as unknown as Prisma.InputJsonValue);
    }

    const mockTest = await prisma.mockTest.update({
      where: { id: existing.id },
      data,
      include: mockTestInclude,
    });

    res.json({ mockTest: serializeMockTest(mockTest) });
  })
);

analyticsRouter.delete(
  "/mock-tests/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const deleted = await prisma.mockTest.deleteMany({
      where: { id: routeParam(req, "id"), userId },
    });
    if (deleted.count === 0) {
      throw ApiErrors.notFound("Mock test not found");
    }
    res.status(204).send();
  })
);
