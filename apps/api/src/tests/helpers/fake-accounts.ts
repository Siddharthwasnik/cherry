import { randomUUID } from "node:crypto";
import type {
  CandidateProfileCreate,
  CandidateProfilePatch,
  CreateSyllabusItem,
  CreateTrackedExam,
  CreateTrackedExamDate,
  ListExamsQuery,
  UpdateSyllabusItem,
  UpdateTrackedExam,
  UpdateTrackedExamDate,
} from "@cherry/shared";
import type { TokenVerifier, VerifiedToken } from "../../auth/token-verifier.js";
import type {
  AccountRepository,
  ConsentActionValue,
  ConsentEventRecord,
  ConsentSnapshot,
  UserRecord,
} from "../../repositories/account.repository.js";
import type { HealthDatabase } from "../../repositories/health.repository.js";
import type {
  ProfileRecord,
  ProfileRepository,
} from "../../repositories/profile.repository.js";
import type {
  SyllabusItemRecord,
  TrackedExamDateRecord,
  TrackedExamRecord,
  TrackerRepository,
} from "../../repositories/tracker.repository.js";

type StoredConsent = ConsentEventRecord & { userId: string };

export interface FakeAccountState {
  users: Map<string, UserRecord>;
  consents: StoredConsent[];
  withdrawCalls: Array<{ userId: string; version: string }>;
}

export interface FakeAccounts {
  repository: AccountRepository;
  state: FakeAccountState;
}

export function createFakeAccounts(): FakeAccounts {
  const state: FakeAccountState = {
    users: new Map(),
    consents: [],
    withdrawCalls: [],
  };

  function ensureUser(userId: string): Promise<UserRecord> {
    const existing = state.users.get(userId);
    if (existing) {
      return Promise.resolve(existing);
    }

    const now = new Date();
    const created: UserRecord = {
      id: userId,
      createdAt: now,
      updatedAt: now,
    };
    state.users.set(userId, created);
    return Promise.resolve(created);
  }

  function getConsentSnapshot(
    userId: string,
    version: string,
  ): Promise<ConsentSnapshot> {
    const events = state.consents.filter((event) => event.userId === userId);
    const latest = events.at(-1) ?? null;
    const latestForVersion =
      events
        .slice()
        .reverse()
        .find((event) => event.version === version) ?? null;

    return Promise.resolve({ latest, latestForVersion });
  }

  function appendConsent(
    userId: string,
    version: string,
    action: ConsentActionValue,
  ): Promise<void> {
    state.consents.push({
      id: randomUUID(),
      userId,
      version,
      action,
      occurredAt: new Date(),
    });
    return Promise.resolve();
  }

  function listConsents(userId: string): Promise<ConsentEventRecord[]> {
    return Promise.resolve(
      state.consents
        .filter((event) => event.userId === userId)
        .map(({ id, version, action, occurredAt }) => ({
          id,
          version,
          action,
          occurredAt,
        })),
    );
  }

  async function withdrawConsentAndEraseProfile(
    userId: string,
    version: string,
  ): Promise<void> {
    state.withdrawCalls.push({ userId, version });
    await appendConsent(userId, version, "withdrawn");
  }

  function deleteUserAccount(userId: string): Promise<void> {
    state.users.delete(userId);
    state.consents = state.consents.filter((c) => c.userId !== userId);
    return Promise.resolve();
  }

  return {
    state,
    repository: {
      ensureUser,
      getConsentSnapshot,
      appendConsent,
      listConsents,
      withdrawConsentAndEraseProfile,
      deleteUserAccount,
    },
  };
}

export function createFakeVerifier(
  tokens: Record<string, VerifiedToken>,
): TokenVerifier {
  return {
    verify(token) {
      const claims = tokens[token];
      if (!claims) {
        return Promise.reject(new Error("Token rejected"));
      }
      return Promise.resolve({ ...claims });
    },
  };
}

export function createStubHealth(connected = true): HealthDatabase {
  return {
    $queryRaw: () =>
      connected
        ? Promise.resolve([{ "?column?": 1 }])
        : Promise.reject(new Error("connection refused")),
  };
}

export function createFakeProfiles(): {
  repository: ProfileRepository;
  profiles: Map<string, ProfileRecord>;
} {
  const profiles = new Map<string, ProfileRecord>();

  function parseDateOnly(value: string | null | undefined): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null) return null;
    return new Date(`${value}T00:00:00.000Z`);
  }

  return {
    profiles,
    repository: {
      findByUserId(userId) {
        return Promise.resolve(profiles.get(userId) ?? null);
      },
      upsertByUserId(
        userId: string,
        data: CandidateProfileCreate | CandidateProfilePatch,
      ) {
        const now = new Date();
        const existing = profiles.get(userId);
        const dateOfBirth = parseDateOnly(data.dateOfBirth);
        const income =
          data.annualFamilyIncomeInr === undefined
            ? undefined
            : data.annualFamilyIncomeInr === null
              ? null
              : BigInt(data.annualFamilyIncomeInr);

        const next: ProfileRecord = {
          id: existing?.id ?? randomUUID(),
          userId,
          dateOfBirth:
            dateOfBirth !== undefined
              ? dateOfBirth
              : (existing?.dateOfBirth ?? null),
          gender:
            data.gender !== undefined ? data.gender : (existing?.gender ?? null),
          category:
            data.category !== undefined
              ? data.category
              : (existing?.category ?? null),
          degree:
            data.degree !== undefined ? data.degree : (existing?.degree ?? null),
          branch:
            data.branch !== undefined ? data.branch : (existing?.branch ?? null),
          graduationPercentage:
            data.graduationPercentage !== undefined
              ? data.graduationPercentage
              : (existing?.graduationPercentage ?? null),
          completionStatus:
            data.completionStatus !== undefined
              ? data.completionStatus
              : (existing?.completionStatus ?? null),
          courseDurationYears:
            data.courseDurationYears !== undefined
              ? data.courseDurationYears
              : (existing?.courseDurationYears ?? null),
          standardDurationYears:
            data.standardDurationYears !== undefined
              ? data.standardDurationYears
              : (existing?.standardDurationYears ?? null),
          completionYear:
            data.completionYear !== undefined
              ? data.completionYear
              : (existing?.completionYear ?? null),
          activeBacklogs:
            data.activeBacklogs !== undefined
              ? data.activeBacklogs
              : (existing?.activeBacklogs ?? null),
          workExperienceMonths:
            data.workExperienceMonths !== undefined
              ? data.workExperienceMonths
              : (existing?.workExperienceMonths ?? null),
          skills: data.skills ?? existing?.skills ?? [],
          pwbdApplicable:
            data.pwbdApplicable ?? existing?.pwbdApplicable ?? false,
          pwbdPercentage:
            data.pwbdPercentage !== undefined
              ? data.pwbdPercentage
              : (existing?.pwbdPercentage ?? null),
          annualFamilyIncomeInr:
            income !== undefined
              ? income
              : (existing?.annualFamilyIncomeInr ?? null),
          stateDomicile:
            data.stateDomicile !== undefined
              ? data.stateDomicile
              : (existing?.stateDomicile ?? null),
          jobPreferences:
            data.jobPreferences !== undefined
              ? data.jobPreferences
              : (existing?.jobPreferences ?? null),
          preparedExams: data.preparedExams ?? existing?.preparedExams ?? [],
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        profiles.set(userId, next);
        return Promise.resolve(next);
      },
    },
  };
}

export function createFakeTracker(): {
  repository: TrackerRepository;
  exams: Map<string, TrackedExamRecord>;
} {
  const exams = new Map<string, TrackedExamRecord>();

  function parseDateOnly(value: string | null | undefined): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null) return null;
    return new Date(`${value}T00:00:00.000Z`);
  }

  return {
    exams,
    repository: {
      listExams(userId: string, query: ListExamsQuery) {
        let items = Array.from(exams.values())
          .filter((e) => e.userId === userId)
          .filter((e) => !query.status || e.status === query.status)
          .sort((a, b) => b.id.localeCompare(a.id));

        if (query.cursor) {
          const idx = items.findIndex((e) => e.id === query.cursor);
          items = idx >= 0 ? items.slice(idx + 1) : [];
        }

        const hasMore = items.length > query.limit;
        const sliced = hasMore ? items.slice(0, query.limit) : items;
        const nextCursor = hasMore ? (sliced.at(-1)?.id ?? null) : null;
        return Promise.resolve({ items: sliced, nextCursor });
      },
      listAllExamsForExport(userId: string) {
        return Promise.resolve(
          Array.from(exams.values())
            .filter((e) => e.userId === userId)
            .sort((a, b) => a.id.localeCompare(b.id)),
        );
      },
      findExamById(userId: string, examId: string) {
        const found = exams.get(examId);
        return Promise.resolve(
          found && found.userId === userId ? found : null,
        );
      },
      createExam(userId: string, input: CreateTrackedExam) {
        const now = new Date();
        const record: TrackedExamRecord = {
          id: randomUUID(),
          userId,
          name: input.name,
          organization: input.organization ?? null,
          status: input.status ?? "saved",
          notes: input.notes ?? null,
          createdAt: now,
          updatedAt: now,
          dates: [],
          syllabusItems: [],
        };
        exams.set(record.id, record);
        return Promise.resolve(record);
      },
      updateExam(userId: string, examId: string, input: UpdateTrackedExam) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(null);
        }
        const updated: TrackedExamRecord = {
          ...existing,
          name: input.name ?? existing.name,
          organization:
            input.organization !== undefined
              ? input.organization
              : existing.organization,
          status: input.status ?? existing.status,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          updatedAt: new Date(),
        };
        exams.set(examId, updated);
        return Promise.resolve(updated);
      },
      deleteExam(userId: string, examId: string) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(false);
        }
        exams.delete(examId);
        return Promise.resolve(true);
      },
      addExamDate(userId: string, examId: string, input: CreateTrackedExamDate) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(null);
        }
        const now = new Date();
        const record: TrackedExamDateRecord = {
          id: randomUUID(),
          trackedExamId: examId,
          label: input.label,
          dateType: input.dateType,
          dateValue: parseDateOnly(input.dateValue) ?? null,
          status: input.status,
          source: input.source ?? null,
          fetchedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        existing.dates.push(record);
        return Promise.resolve(record);
      },
      findExamDateById(userId: string, examId: string, dateId: string) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(null);
        }
        return Promise.resolve(
          existing.dates.find((d) => d.id === dateId) ?? null,
        );
      },
      updateExamDate(
        userId: string,
        examId: string,
        dateId: string,
        input: UpdateTrackedExamDate,
      ) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(null);
        }
        const idx = existing.dates.findIndex((d) => d.id === dateId);
        if (idx < 0) return Promise.resolve(null);
        const current = existing.dates[idx]!;
        const parsedDate = parseDateOnly(input.dateValue);
        const updated: TrackedExamDateRecord = {
          ...current,
          label: input.label ?? current.label,
          dateType: input.dateType ?? current.dateType,
          dateValue: parsedDate !== undefined ? parsedDate : current.dateValue,
          status: input.status ?? current.status,
          source: input.source !== undefined ? input.source : current.source,
          updatedAt: new Date(),
        };
        existing.dates[idx] = updated;
        return Promise.resolve(updated);
      },
      deleteExamDate(userId: string, examId: string, dateId: string) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(false);
        }
        const before = existing.dates.length;
        existing.dates = existing.dates.filter((d) => d.id !== dateId);
        return Promise.resolve(existing.dates.length < before);
      },
      addSyllabusItem(
        userId: string,
        examId: string,
        input: CreateSyllabusItem,
      ) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(null);
        }
        const now = new Date();
        const item: SyllabusItemRecord = {
          id: randomUUID(),
          trackedExamId: examId,
          title: input.title,
          isCompleted: false,
          completedAt: null,
          position: input.position ?? existing.syllabusItems.length,
          createdAt: now,
          updatedAt: now,
        };
        existing.syllabusItems.push(item);
        return Promise.resolve({ item, allItems: existing.syllabusItems });
      },
      updateSyllabusItem(
        userId: string,
        examId: string,
        itemId: string,
        input: UpdateSyllabusItem,
      ) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(null);
        }
        const idx = existing.syllabusItems.findIndex((i) => i.id === itemId);
        if (idx < 0) return Promise.resolve(null);
        const current = existing.syllabusItems[idx]!;
        const updated: SyllabusItemRecord = {
          ...current,
          title: input.title ?? current.title,
          isCompleted:
            input.isCompleted !== undefined
              ? input.isCompleted
              : current.isCompleted,
          completedAt:
            input.isCompleted === undefined
              ? current.completedAt
              : input.isCompleted
                ? new Date()
                : null,
          position: input.position ?? current.position,
          updatedAt: new Date(),
        };
        existing.syllabusItems[idx] = updated;
        return Promise.resolve({
          item: updated,
          allItems: existing.syllabusItems,
        });
      },
      deleteSyllabusItem(userId: string, examId: string, itemId: string) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve(null);
        }
        const before = existing.syllabusItems.length;
        existing.syllabusItems = existing.syllabusItems.filter(
          (i) => i.id !== itemId,
        );
        if (existing.syllabusItems.length === before) {
          return Promise.resolve(null);
        }
        return Promise.resolve(existing.syllabusItems);
      },
      applySyllabusCompletionBatch(
        userId: string,
        examId: string,
        syllabusItemIds: string[],
      ) {
        const existing = exams.get(examId);
        if (!existing || existing.userId !== userId) {
          return Promise.resolve({ updated: [], allItems: [] });
        }
        const now = new Date();
        const updated: SyllabusItemRecord[] = [];
        existing.syllabusItems = existing.syllabusItems.map((item) => {
          if (!syllabusItemIds.includes(item.id)) {
            return item;
          }
          const next: SyllabusItemRecord = {
            ...item,
            isCompleted: true,
            completedAt: now,
            updatedAt: now,
          };
          updated.push(next);
          return next;
        });
        return Promise.resolve({
          updated,
          allItems: existing.syllabusItems,
        });
      },
    },
  };
}
