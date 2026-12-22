import type {
  CreateSyllabusItem,
  CreateTrackedExam,
  CreateTrackedExamDate,
  DateStatus,
  ExamDateType,
  ListExamsQuery,
  TrackedExamStatus,
  UpdateSyllabusItem,
  UpdateTrackedExam,
  UpdateTrackedExamDate,
} from "@cherry/shared";
import { type Prisma, type PrismaClient } from "../generated/prisma/client.js";

export interface TrackedExamDateRecord {
  id: string;
  trackedExamId: string;
  label: string;
  dateType: ExamDateType;
  dateValue: Date | null;
  status: DateStatus;
  source: string | null;
  fetchedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface SyllabusItemRecord {
  id: string;
  trackedExamId: string;
  title: string;
  isCompleted: boolean;
  completedAt: Date | null;
  position: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TrackedExamRecord {
  id: string;
  userId: string;
  name: string;
  organization: string | null;
  status: TrackedExamStatus;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  dates: TrackedExamDateRecord[];
  syllabusItems: SyllabusItemRecord[];
}

export interface TrackerRepository {
  listExams(
    userId: string,
    query: ListExamsQuery,
  ): Promise<{ items: TrackedExamRecord[]; nextCursor: string | null }>;
  listAllExamsForExport(userId: string): Promise<TrackedExamRecord[]>;
  findExamById(
    userId: string,
    examId: string,
  ): Promise<TrackedExamRecord | null>;
  createExam(
    userId: string,
    input: CreateTrackedExam,
  ): Promise<TrackedExamRecord>;
  updateExam(
    userId: string,
    examId: string,
    input: UpdateTrackedExam,
  ): Promise<TrackedExamRecord | null>;
  deleteExam(userId: string, examId: string): Promise<boolean>;

  addExamDate(
    userId: string,
    examId: string,
    input: CreateTrackedExamDate,
  ): Promise<TrackedExamDateRecord | null>;
  findExamDateById(
    userId: string,
    examId: string,
    dateId: string,
  ): Promise<TrackedExamDateRecord | null>;
  updateExamDate(
    userId: string,
    examId: string,
    dateId: string,
    input: UpdateTrackedExamDate,
  ): Promise<TrackedExamDateRecord | null>;
  deleteExamDate(
    userId: string,
    examId: string,
    dateId: string,
  ): Promise<boolean>;

  addSyllabusItem(
    userId: string,
    examId: string,
    input: CreateSyllabusItem,
  ): Promise<{ item: SyllabusItemRecord; allItems: SyllabusItemRecord[] } | null>;
  updateSyllabusItem(
    userId: string,
    examId: string,
    itemId: string,
    input: UpdateSyllabusItem,
  ): Promise<{ item: SyllabusItemRecord; allItems: SyllabusItemRecord[] } | null>;
  deleteSyllabusItem(
    userId: string,
    examId: string,
    itemId: string,
  ): Promise<SyllabusItemRecord[] | null>;
  applySyllabusCompletionBatch(
    userId: string,
    examId: string,
    syllabusItemIds: string[],
  ): Promise<{
    updated: SyllabusItemRecord[];
    allItems: SyllabusItemRecord[];
  }>;
}

const examInclude: Prisma.TrackedExamInclude = {
  dates: {
    orderBy: [{ dateValue: "asc" }, { id: "asc" }],
  },
  syllabusItems: {
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
};

function parseDateOnly(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  return new Date(`${value}T00:00:00.000Z`);
}

export function createPrismaTrackerRepository(
  prisma: PrismaClient,
): TrackerRepository {
  async function listExams(
    userId: string,
    query: ListExamsQuery,
  ): Promise<{ items: TrackedExamRecord[]; nextCursor: string | null }> {
    const where: Prisma.TrackedExamWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
    };

    const rows = await prisma.trackedExam.findMany({
      where,
      include: examInclude,
      orderBy: { id: "desc" },
      take: query.limit + 1,
      ...(query.cursor
        ? {
            cursor: { id: query.cursor },
            skip: 1,
          }
        : {}),
    });

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? (items.at(-1)?.id ?? null) : null;

    return { items, nextCursor };
  }

  async function listAllExamsForExport(
    userId: string,
  ): Promise<TrackedExamRecord[]> {
    return prisma.trackedExam.findMany({
      where: { userId },
      include: examInclude,
      orderBy: { id: "asc" },
    });
  }

  async function findExamById(
    userId: string,
    examId: string,
  ): Promise<TrackedExamRecord | null> {
    return prisma.trackedExam.findFirst({
      where: { id: examId, userId },
      include: examInclude,
    });
  }

  async function createExam(
    userId: string,
    input: CreateTrackedExam,
  ): Promise<TrackedExamRecord> {
    return prisma.trackedExam.create({
      data: {
        userId,
        name: input.name,
        organization: input.organization ?? null,
        status: input.status ?? "saved",
        notes: input.notes ?? null,
      },
      include: examInclude,
    });
  }

  async function updateExam(
    userId: string,
    examId: string,
    input: UpdateTrackedExam,
  ): Promise<TrackedExamRecord | null> {
    const existing = await prisma.trackedExam.findFirst({
      where: { id: examId, userId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    return prisma.trackedExam.update({
      where: { id: examId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.organization !== undefined
          ? { organization: input.organization }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      include: examInclude,
    });
  }

  async function deleteExam(userId: string, examId: string): Promise<boolean> {
    const result = await prisma.trackedExam.deleteMany({
      where: { id: examId, userId },
    });
    return result.count > 0;
  }

  async function addExamDate(
    userId: string,
    examId: string,
    input: CreateTrackedExamDate,
  ): Promise<TrackedExamDateRecord | null> {
    const existing = await prisma.trackedExam.findFirst({
      where: { id: examId, userId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    return prisma.trackedExamDate.create({
      data: {
        trackedExamId: examId,
        label: input.label,
        dateType: input.dateType,
        dateValue: parseDateOnly(input.dateValue) ?? null,
        status: input.status,
        source: input.source ?? null,
      },
    });
  }

  async function findExamDateById(
    userId: string,
    examId: string,
    dateId: string,
  ): Promise<TrackedExamDateRecord | null> {
    return prisma.trackedExamDate.findFirst({
      where: {
        id: dateId,
        trackedExamId: examId,
        trackedExam: { userId },
      },
    });
  }

  async function updateExamDate(
    userId: string,
    examId: string,
    dateId: string,
    input: UpdateTrackedExamDate,
  ): Promise<TrackedExamDateRecord | null> {
    const existing = await prisma.trackedExamDate.findFirst({
      where: {
        id: dateId,
        trackedExamId: examId,
        trackedExam: { userId },
      },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const parsedDate = parseDateOnly(input.dateValue);
    return prisma.trackedExamDate.update({
      where: { id: dateId },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.dateType !== undefined ? { dateType: input.dateType } : {}),
        ...(parsedDate !== undefined ? { dateValue: parsedDate } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.source !== undefined ? { source: input.source } : {}),
      },
    });
  }

  async function deleteExamDate(
    userId: string,
    examId: string,
    dateId: string,
  ): Promise<boolean> {
    const result = await prisma.trackedExamDate.deleteMany({
      where: {
        id: dateId,
        trackedExamId: examId,
        trackedExam: { userId },
      },
    });
    return result.count > 0;
  }

  async function addSyllabusItem(
    userId: string,
    examId: string,
    input: CreateSyllabusItem,
  ): Promise<{ item: SyllabusItemRecord; allItems: SyllabusItemRecord[] } | null> {
    const exam = await prisma.trackedExam.findFirst({
      where: { id: examId, userId },
      select: {
        id: true,
        _count: { select: { syllabusItems: true } },
      },
    });
    if (!exam) {
      return null;
    }

    const position = input.position ?? exam._count.syllabusItems;
    const item = await prisma.syllabusItem.create({
      data: {
        trackedExamId: examId,
        title: input.title,
        position,
      },
    });

    const allItems = await prisma.syllabusItem.findMany({
      where: { trackedExamId: examId },
      orderBy: [{ position: "asc" }, { id: "asc" }],
    });

    return { item, allItems };
  }

  async function updateSyllabusItem(
    userId: string,
    examId: string,
    itemId: string,
    input: UpdateSyllabusItem,
  ): Promise<{ item: SyllabusItemRecord; allItems: SyllabusItemRecord[] } | null> {
    const existing = await prisma.syllabusItem.findFirst({
      where: {
        id: itemId,
        trackedExamId: examId,
        trackedExam: { userId },
      },
      select: { id: true, isCompleted: true },
    });
    if (!existing) {
      return null;
    }

    const completedAt =
      input.isCompleted === undefined
        ? undefined
        : input.isCompleted
          ? new Date()
          : null;

    const item = await prisma.syllabusItem.update({
      where: { id: itemId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.isCompleted !== undefined
          ? { isCompleted: input.isCompleted, completedAt }
          : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
      },
    });

    const allItems = await prisma.syllabusItem.findMany({
      where: { trackedExamId: examId },
      orderBy: [{ position: "asc" }, { id: "asc" }],
    });

    return { item, allItems };
  }

  async function deleteSyllabusItem(
    userId: string,
    examId: string,
    itemId: string,
  ): Promise<SyllabusItemRecord[] | null> {
    const exam = await prisma.trackedExam.findFirst({
      where: { id: examId, userId },
      select: { id: true },
    });
    if (!exam) {
      return null;
    }

    const deleted = await prisma.syllabusItem.deleteMany({
      where: {
        id: itemId,
        trackedExamId: examId,
        trackedExam: { userId },
      },
    });
    if (deleted.count === 0) {
      return null;
    }

    return prisma.syllabusItem.findMany({
      where: { trackedExamId: examId },
      orderBy: [{ position: "asc" }, { id: "asc" }],
    });
  }

  async function applySyllabusCompletionBatch(
    userId: string,
    examId: string,
    syllabusItemIds: string[],
  ): Promise<{
    updated: SyllabusItemRecord[];
    allItems: SyllabusItemRecord[];
  }> {
    const now = new Date();

    const result = await prisma.syllabusItem.updateMany({
      where: {
        id: {
          in: syllabusItemIds,
        },
        trackedExamId: examId,
        trackedExam: { userId },
      },
      data: {
        isCompleted: true,
        completedAt: now,
      },
    });

    const [updated, allItems] = await Promise.all([
      result.count > 0
        ? prisma.syllabusItem.findMany({
            where: {
              id: { in: syllabusItemIds },
              trackedExamId: examId,
              trackedExam: { userId },
            },
            orderBy: [{ position: "asc" }, { id: "asc" }],
          })
        : Promise.resolve([] as SyllabusItemRecord[]),
      prisma.syllabusItem.findMany({
        where: { trackedExamId: examId },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      }),
    ]);

    return {
      updated,
      allItems,
    };
  }

  return {
    listExams,
    listAllExamsForExport,
    findExamById,
    createExam,
    updateExam,
    deleteExam,
    addExamDate,
    findExamDateById,
    updateExamDate,
    deleteExamDate,
    addSyllabusItem,
    updateSyllabusItem,
    deleteSyllabusItem,
    applySyllabusCompletionBatch,
  };
}
