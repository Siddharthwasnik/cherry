import {
  createOpportunitySchema,
  listQuerySchema,
  recruitmentDateInput,
  updateDateSchema,
  updateOpportunitySchema,
  type DateStatus,
  type RecruitmentDateInput,
  type UpdateDateInput,
} from "@cherry/shared";
import type { Prisma, RecruitmentDate } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { computeNextDeadline, serializeOpportunity, serializeRecruitmentDate } from "../services/dto";
import { parseDateOnly } from "../utils/dates";
import { ApiErrors, asyncHandler } from "../utils/errors";
import { routeParam } from "../utils/http";

export const opportunityRouter = Router();

// In-memory deadline sorting is bounded so a single request cannot pull an
// unbounded result set into memory.
const DEADLINE_SORT_CAP = 1000;

async function getOwnedOpportunity(userId: string, opportunityId: string) {
  const opportunity = await prisma.opportunity.findFirst({
    where: { id: opportunityId, userId },
    include: { dates: true },
  });

  if (!opportunity) {
    throw ApiErrors.notFound("Opportunity not found");
  }

  return opportunity;
}

async function getUserEmail(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });

  if (!user) {
    throw ApiErrors.unauthorized("Session no longer valid");
  }

  return user.email;
}

type DateInput = RecruitmentDateInput;

function resolveStatus(input: DateInput): DateStatus {
  return input.status ?? "expected";
}

function toDateCreateData(input: DateInput, userEmail: string) {
  const status = resolveStatus(input);

  return {
    dateType: input.dateType,
    label: input.label,
    dateValue:
      input.dateValue === undefined || input.dateValue === null
        ? null
        : parseDateOnly(input.dateValue),
    status,
    source: input.source ?? null,
    fetchedAt:
      input.fetchedAt !== undefined
        ? input.fetchedAt === null
          ? null
          : new Date(input.fetchedAt)
        : input.source
          ? new Date()
          : null,
    // A date may only be marked confirmed with a named verifier. When the
    // owner confirms it themselves, record that explicitly.
    verifiedBy: status === "confirmed" ? (input.verifiedBy ?? userEmail) : (input.verifiedBy ?? null),
  };
}

function toDateUpdateData(
  input: UpdateDateInput,
  existing: RecruitmentDate,
  userEmail: string
) {
  const data: Prisma.RecruitmentDateUncheckedUpdateInput = {};

  if (input.dateType !== undefined) data.dateType = input.dateType;
  if (input.label !== undefined) data.label = input.label;
  if (input.dateValue !== undefined) {
    data.dateValue = input.dateValue === null ? null : parseDateOnly(input.dateValue);
  }
  if (input.status !== undefined) data.status = input.status;
  if (input.source !== undefined) data.source = input.source;
  if (input.fetchedAt !== undefined) {
    data.fetchedAt = input.fetchedAt === null ? null : new Date(input.fetchedAt);
  }

  const nextStatus = input.status ?? existing.status;
  if (nextStatus === "confirmed") {
    data.verifiedBy = input.verifiedBy ?? existing.verifiedBy ?? userEmail;
  } else if (input.verifiedBy !== undefined) {
    data.verifiedBy = input.verifiedBy;
  }

  return data;
}

opportunityRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const query = listQuerySchema.parse(req.query);

    const where: Prisma.OpportunityWhereInput = {
      userId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.status ? { recruitmentStatus: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: "insensitive" } },
              { organization: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    if (query.sort === "deadline") {
      const matches = await prisma.opportunity.findMany({
        where,
        include: { dates: true },
        take: DEADLINE_SORT_CAP,
      });

      const sorted = matches
        .map((opportunity) => ({
          opportunity,
          deadline: computeNextDeadline(opportunity.dates),
        }))
        .sort((a, b) => {
          // Opportunities without any upcoming date always sort last.
          if (a.deadline === null && b.deadline === null) return 0;
          if (a.deadline === null) return 1;
          if (b.deadline === null) return -1;
          const diff = a.deadline.dateValue.localeCompare(b.deadline.dateValue);
          return query.order === "asc" ? diff : -diff;
        });

      const start = (query.page - 1) * query.limit;
      const pageItems = sorted.slice(start, start + query.limit);

      res.json({
        items: pageItems.map(({ opportunity, deadline }) => ({
          ...serializeOpportunity(opportunity),
          nextDeadline: deadline,
        })),
        page: query.page,
        limit: query.limit,
        total: sorted.length,
        totalIsCapped: matches.length === DEADLINE_SORT_CAP,
      });
      return;
    }

    const orderBy: Prisma.OpportunityOrderByWithRelationInput =
      query.sort === "title"
        ? { title: query.order }
        : query.sort === "createdAt"
          ? { createdAt: query.order }
          : { updatedAt: query.order };

    const [total, items] = await Promise.all([
      prisma.opportunity.count({ where }),
      prisma.opportunity.findMany({
        where,
        include: { dates: true },
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    res.json({
      items: items.map((opportunity) => ({
        ...serializeOpportunity(opportunity),
        nextDeadline: computeNextDeadline(opportunity.dates),
      })),
      page: query.page,
      limit: query.limit,
      total,
    });
  })
);

opportunityRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = createOpportunitySchema.parse(req.body);
    const userEmail = await getUserEmail(userId);

    const { dates, ...fields } = body;

    const opportunity = await prisma.opportunity.create({
      data: {
        userId,
        ...fields,
        ...(dates && dates.length > 0
          ? { dates: { create: dates.map((date) => toDateCreateData(date, userEmail)) } }
          : {}),
      },
      include: { dates: true },
    });

    res.status(201).json({ opportunity: serializeOpportunity(opportunity) });
  })
);

opportunityRouter.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const opportunity = await getOwnedOpportunity(userId, routeParam(req, "id"));

    res.json({ opportunity: serializeOpportunity(opportunity) });
  })
);

opportunityRouter.patch(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = updateOpportunitySchema.parse(req.body);
    await getOwnedOpportunity(userId, routeParam(req, "id"));

    const opportunity = await prisma.opportunity.update({
      where: { id: routeParam(req, "id") },
      data: body as Prisma.OpportunityUncheckedUpdateInput,
      include: { dates: true },
    });

    res.json({ opportunity: serializeOpportunity(opportunity) });
  })
);

opportunityRouter.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    await getOwnedOpportunity(userId, routeParam(req, "id"));

    await prisma.opportunity.delete({ where: { id: routeParam(req, "id") } });
    res.status(204).send();
  })
);

opportunityRouter.post(
  "/:id/dates",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = recruitmentDateInput.parse(req.body);
    await getOwnedOpportunity(userId, routeParam(req, "id"));
    const userEmail = await getUserEmail(userId);

    const date = await prisma.recruitmentDate.create({
      data: {
        opportunityId: routeParam(req, "id"),
        ...toDateCreateData(body, userEmail),
      },
    });

    res.status(201).json({ date: serializeRecruitmentDate(date) });
  })
);

opportunityRouter.patch(
  "/:id/dates/:dateId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = updateDateSchema.parse(req.body);
    await getOwnedOpportunity(userId, routeParam(req, "id"));

    const existing = await prisma.recruitmentDate.findFirst({
      where: { id: routeParam(req, "dateId"), opportunityId: routeParam(req, "id") },
    });

    if (!existing) {
      throw ApiErrors.notFound("Date not found");
    }

    const userEmail = await getUserEmail(userId);
    const date = await prisma.recruitmentDate.update({
      where: { id: existing.id },
      data: toDateUpdateData(body, existing, userEmail),
    });

    res.json({ date: serializeRecruitmentDate(date) });
  })
);

opportunityRouter.delete(
  "/:id/dates/:dateId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    await getOwnedOpportunity(userId, routeParam(req, "id"));

    const deleted = await prisma.recruitmentDate.deleteMany({
      where: { id: routeParam(req, "dateId"), opportunityId: routeParam(req, "id") },
    });

    if (deleted.count === 0) {
      throw ApiErrors.notFound("Date not found");
    }

    res.status(204).send();
  })
);
