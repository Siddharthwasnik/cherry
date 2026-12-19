import { randomUUID } from "node:crypto";
import type { TokenVerifier, VerifiedToken } from "../../auth/token-verifier.js";
import type {
  AccountRepository,
  ConsentActionValue,
  ConsentEventRecord,
  ConsentSnapshot,
  UserRecord,
} from "../../repositories/account.repository.js";
import type { HealthDatabase } from "../../repositories/health.repository.js";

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

  async function withdrawConsentAndEraseProfile(
    userId: string,
    version: string,
  ): Promise<void> {
    state.withdrawCalls.push({ userId, version });
    await appendConsent(userId, version, "withdrawn");
  }

  return {
    state,
    repository: {
      ensureUser,
      getConsentSnapshot,
      appendConsent,
      withdrawConsentAndEraseProfile,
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
