import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";

/** Extract the request URL from any fetch input without object stringification. */
export function requestUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

export interface FakeSourceDocumentRow {
  id: string;
  notificationId: string;
  title: string;
  sourceUrl: string;
  storagePath: string | null;
  documentType: string;
  fetchedAt: Date;
  checksumSha256: string | null;
  creationAt: Date;
  extractionStatus: string;
  extractionHash: string | null;
  extractionEtag: string | null;
  extractionModel: string;
  extractionVersion: string;
  extractionCostCents: number;
  extractionRetries: number;
  extractionLastAttempt: Date | null;
  extractionApprovedBy: string | null;
  extractionApprovedAt: Date | null;
  extractionEvidenceSnippet: string | null;
  extractionEvidencePage: number | null;
  extractionResult: unknown;
}

export interface FakeExtractionLogRow {
  id: string;
  documentId: string;
  status: string;
  previousStatus: string | null;
  changeById: string | null;
  changeAt: Date;
  costCents: number;
  model: string | null;
  promptVersion: string | null;
  quoteSnippet: string | null;
  evidencePage: number | null;
  evidenceSnippet: string | null;
  notes: string | null;
}

export interface FakeRecruitmentDateRow {
  id: string;
  notificationId: string;
  revisionNumber: number;
  label: string;
  dateType: string;
  dateValue: Date | null;
  status: string;
  source: string | null;
  sourceDocumentId: string | null;
  evidencePage: number | null;
  evidenceQuote: string | null;
  fetchedAt: Date;
  verifiedById: string | null;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface FakeAuditLogRow {
  id: string;
  actorId: string;
  entityType: string;
  entityId: string;
  action: string;
  beforeJson: unknown;
  afterJson: unknown;
  occurredAt: Date;
}

export interface FakeNotificationRow {
  id: string;
  currentRevisionNumber: number;
}

export interface FakeExtractionState {
  users: Map<string, { id: string }>;
  notifications: Map<string, FakeNotificationRow>;
  sourceDocuments: Map<string, FakeSourceDocumentRow>;
  extractionLogs: FakeExtractionLogRow[];
  recruitmentDates: FakeRecruitmentDateRow[];
  auditLogs: FakeAuditLogRow[];
}

export function createFakeExtractionPrisma(): {
  prisma: PrismaClient;
  state: FakeExtractionState;
} {
  const state: FakeExtractionState = {
    users: new Map(),
    notifications: new Map(),
    sourceDocuments: new Map(),
    extractionLogs: [],
    recruitmentDates: [],
    auditLogs: [],
  };

  function pick<T extends object>(
    row: T,
    select?: Record<string, boolean>,
  ): Record<string, unknown> {
    const record = row as Record<string, unknown>;
    if (!select) {
      return { ...record };
    }
    const result: Record<string, unknown> = {};
    for (const [key, include] of Object.entries(select)) {
      if (include) {
        result[key] = record[key];
      }
    }
    return result;
  }

  function matchesWhere(
    row: Record<string, unknown>,
    where: Record<string, unknown> | undefined,
  ): boolean {
    if (!where) {
      return true;
    }
    return Object.entries(where).every(([key, condition]) => {
      const value = row[key];
      if (
        condition &&
        typeof condition === "object" &&
        !(condition instanceof Date)
      ) {
        const record = condition as Record<string, unknown>;
        if (Array.isArray(record.in)) {
          return record.in.includes(value);
        }
        if ("gte" in record) {
          return (
            value instanceof Date &&
            record.gte instanceof Date &&
            value.getTime() >= record.gte.getTime()
          );
        }
      }
      return value === condition;
    });
  }

  function sortRows<T extends object>(
    rows: T[],
    orderBy: unknown,
  ): T[] {
    if (!orderBy) {
      return rows.slice();
    }
    const orders = (Array.isArray(orderBy) ? orderBy : [orderBy]) as Array<
      Record<string, "asc" | "desc">
    >;
    return rows.slice().sort((a, b) => {
      for (const order of orders) {
        const entry = Object.entries(order)[0];
        if (!entry) {
          continue;
        }
        const [key, direction] = entry;
        const av = (a as Record<string, unknown>)[key];
        const bv = (b as Record<string, unknown>)[key];
        let comparison = 0;
        if (av === bv) {
          comparison = 0;
        } else if (av === null || av === undefined) {
          comparison = -1;
        } else if (bv === null || bv === undefined) {
          comparison = 1;
        } else if (av instanceof Date && bv instanceof Date) {
          comparison = av.getTime() - bv.getTime();
        } else if (typeof av === "string" && typeof bv === "string") {
          comparison = av.localeCompare(bv);
        } else {
          comparison = Number(av) - Number(bv);
        }
        if (comparison !== 0) {
          return direction === "desc" ? -comparison : comparison;
        }
      }
      return 0;
    });
  }

  function applyUpdate(
    row: Record<string, unknown>,
    data: Record<string, unknown>,
  ): void {
    for (const [key, value] of Object.entries(data)) {
      if (
        value &&
        typeof value === "object" &&
        !(value instanceof Date) &&
        !Array.isArray(value) &&
        "increment" in value
      ) {
        const increment = Number(value.increment);
        row[key] = Number(row[key] ?? 0) + increment;
      } else if (value === Prisma.DbNull || value === Prisma.JsonNull) {
        row[key] = null;
      } else if (value !== undefined) {
        row[key] = value;
      }
    }
  }

  const fakeClient = {
    user: {
      upsert(args: {
        where: { id: string };
        create: { id: string };
        update: Record<string, unknown>;
      }) {
        const existing = state.users.get(args.where.id);
        if (existing) {
          return Promise.resolve(existing);
        }
        const created = { id: args.create.id };
        state.users.set(created.id, created);
        return Promise.resolve(created);
      },
    },
    notification: {
      findUnique(args: {
        where: { id: string };
        select?: Record<string, boolean>;
      }) {
        const found = state.notifications.get(args.where.id) ?? null;
        return Promise.resolve(found ? pick(found, args.select) : null);
      },
    },
    sourceDocument: {
      findUnique(args: {
        where: { id: string };
        select?: Record<string, boolean>;
      }) {
        const found = state.sourceDocuments.get(args.where.id) ?? null;
        return Promise.resolve(found ? pick(found, args.select) : null);
      },
      findMany(args: {
        where?: Record<string, unknown>;
        select?: Record<string, boolean>;
        orderBy?: unknown;
        skip?: number;
        take?: number;
      } = {}) {
        const filtered = Array.from(state.sourceDocuments.values()).filter(
          (row) =>
            matchesWhere(
              row as unknown as Record<string, unknown>,
              args.where,
            ),
        );
        const sorted = sortRows(filtered, args.orderBy);
        const start = args.skip ?? 0;
        const sliced = sorted.slice(
          start,
          args.take !== undefined ? start + args.take : undefined,
        );
        return Promise.resolve(sliced.map((row) => pick(row, args.select)));
      },
      count(args: { where?: Record<string, unknown> } = {}) {
        const count = Array.from(state.sourceDocuments.values()).filter((row) =>
          matchesWhere(
            row as unknown as Record<string, unknown>,
            args.where,
          ),
        ).length;
        return Promise.resolve(count);
      },
      update(args: {
        where: { id: string };
        data: Record<string, unknown>;
        select?: Record<string, boolean>;
      }) {
        const row = state.sourceDocuments.get(args.where.id);
        if (!row) {
          return Promise.reject(new Error("Source document not found"));
        }
        applyUpdate(row as unknown as Record<string, unknown>, args.data);
        return Promise.resolve(pick(row, args.select));
      },
    },
    extractionLog: {
      aggregate(args: {
        _sum: { costCents: true };
        where?: Record<string, unknown>;
      }) {
        const total = state.extractionLogs
          .filter((row) =>
            matchesWhere(
              row as unknown as Record<string, unknown>,
              args.where,
            ),
          )
          .reduce((sum, row) => sum + row.costCents, 0);
        return Promise.resolve({ _sum: { costCents: total } });
      },
      create(args: {
        data: Partial<FakeExtractionLogRow> & {
          documentId: string;
          status: string;
        };
      }) {
        const row: FakeExtractionLogRow = {
          id: randomUUID(),
          documentId: args.data.documentId,
          status: args.data.status,
          previousStatus: args.data.previousStatus ?? null,
          changeById: args.data.changeById ?? null,
          changeAt: args.data.changeAt ?? new Date(),
          costCents: args.data.costCents ?? 0,
          model: args.data.model ?? null,
          promptVersion: args.data.promptVersion ?? null,
          quoteSnippet: args.data.quoteSnippet ?? null,
          evidencePage: args.data.evidencePage ?? null,
          evidenceSnippet: args.data.evidenceSnippet ?? null,
          notes: args.data.notes ?? null,
        };
        state.extractionLogs.push(row);
        return Promise.resolve(row);
      },
    },
    recruitmentDate: {
      upsert(args: {
        where: {
          notificationId_revisionNumber_dateType: {
            notificationId: string;
            revisionNumber: number;
            dateType: string;
          };
        };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) {
        const key = args.where.notificationId_revisionNumber_dateType;
        let row = state.recruitmentDates.find(
          (candidate) =>
            candidate.notificationId === key.notificationId &&
            candidate.revisionNumber === key.revisionNumber &&
            candidate.dateType === key.dateType,
        );
        if (!row) {
          const now = new Date();
          row = {
            id: randomUUID(),
            notificationId: key.notificationId,
            revisionNumber: key.revisionNumber,
            dateType: key.dateType,
            label:
              typeof args.create.label === "string" ? args.create.label : "",
            dateValue: (args.create.dateValue as Date | null) ?? null,
            status:
              typeof args.create.status === "string"
                ? args.create.status
                : "expected",
            source: (args.create.source as string | null) ?? null,
            sourceDocumentId:
              (args.create.sourceDocumentId as string | null) ?? null,
            evidencePage: (args.create.evidencePage as number | null) ?? null,
            evidenceQuote:
              (args.create.evidenceQuote as string | null) ?? null,
            fetchedAt: (args.create.fetchedAt as Date) ?? now,
            verifiedById: (args.create.verifiedById as string | null) ?? null,
            verifiedAt: (args.create.verifiedAt as Date | null) ?? null,
            createdAt: now,
            updatedAt: now,
          };
          state.recruitmentDates.push(row);
        } else {
          applyUpdate(
            row as unknown as Record<string, unknown>,
            args.update,
          );
          row.updatedAt = new Date();
        }
        return Promise.resolve(row);
      },
    },
    auditLog: {
      create(args: { data: Record<string, unknown> }) {
        const row: FakeAuditLogRow = {
          id: randomUUID(),
          actorId: String(args.data.actorId),
          entityType: String(args.data.entityType),
          entityId: String(args.data.entityId),
          action: String(args.data.action),
          beforeJson:
            args.data.beforeJson === Prisma.JsonNull
              ? null
              : (args.data.beforeJson ?? null),
          afterJson: args.data.afterJson ?? null,
          occurredAt: new Date(),
        };
        state.auditLogs.push(row);
        return Promise.resolve(row);
      },
    },
  };

  const fake = {
    ...fakeClient,
    $transaction<T>(
      callback: (tx: typeof fakeClient) => Promise<T>,
    ): Promise<T> {
      return callback(fakeClient);
    },
  };

  return { prisma: fake as unknown as PrismaClient, state };
}

export function seedFakeSourceDocument(
  state: FakeExtractionState,
  overrides: Partial<FakeSourceDocumentRow> = {},
): FakeSourceDocumentRow {
  const now = new Date("2026-12-22T10:00:00.000Z");
  const row: FakeSourceDocumentRow = {
    id: overrides.id ?? randomUUID(),
    notificationId: overrides.notificationId ?? randomUUID(),
    title: overrides.title ?? "Notification PDF",
    sourceUrl: overrides.sourceUrl ?? "https://203.0.113.10/notification",
    storagePath: overrides.storagePath ?? null,
    documentType: overrides.documentType ?? "webpage",
    fetchedAt: overrides.fetchedAt ?? now,
    checksumSha256: overrides.checksumSha256 ?? null,
    creationAt: overrides.creationAt ?? now,
    extractionStatus: overrides.extractionStatus ?? "pending",
    extractionHash: overrides.extractionHash ?? null,
    extractionEtag: overrides.extractionEtag ?? null,
    extractionModel: overrides.extractionModel ?? "gemini-3.5-flash-lite",
    extractionVersion: overrides.extractionVersion ?? "extraction-v1",
    extractionCostCents: overrides.extractionCostCents ?? 0,
    extractionRetries: overrides.extractionRetries ?? 0,
    extractionLastAttempt: overrides.extractionLastAttempt ?? null,
    extractionApprovedBy: overrides.extractionApprovedBy ?? null,
    extractionApprovedAt: overrides.extractionApprovedAt ?? null,
    extractionEvidenceSnippet: overrides.extractionEvidenceSnippet ?? null,
    extractionEvidencePage: overrides.extractionEvidencePage ?? null,
    extractionResult: overrides.extractionResult ?? null,
  };
  state.sourceDocuments.set(row.id, row);
  return row;
}
