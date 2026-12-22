import {
  DPDP_CONSENT_VERSION,
  DataExportSchema,
  MeResponseSchema,
  WithdrawConsentResponseSchema,
  type ConsentCreate,
  type ConsentState,
  type DataExport,
  type MeResponse,
  type WithdrawConsentResponse,
} from "@cherry/shared";
import { ApiError } from "../errors/api-error.js";
import type {
  AccountRepository,
  ConsentEventRecord,
  ConsentSnapshot,
  UserRecord,
} from "../repositories/account.repository.js";
import type { ProfileRepository } from "../repositories/profile.repository.js";
import type { ReminderRepository } from "../repositories/reminder.repository.js";
import type { TrackerRepository } from "../repositories/tracker.repository.js";
import { toCandidateProfile } from "./profile.service.js";
import { toReminderSubscription } from "./reminder.service.js";
import { toTrackedExamDetail } from "./tracker.service.js";

function toConsentEvent(event: ConsentEventRecord) {
  return {
    id: event.id,
    version: event.version,
    action: event.action,
    occurredAt: event.occurredAt.toISOString(),
  };
}

export function toConsentState(snapshot: ConsentSnapshot): ConsentState {
  return {
    requiredVersion: DPDP_CONSENT_VERSION,
    accepted: snapshot.latestForVersion?.action === "granted",
    latest: snapshot.latest ? toConsentEvent(snapshot.latest) : null,
  };
}

export function toMeResponse(
  user: UserRecord,
  snapshot: ConsentSnapshot,
): MeResponse {
  return MeResponseSchema.parse({
    user: {
      id: user.id,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    },
    consent: toConsentState(snapshot),
  });
}

function assertCurrentConsentVersion(version: string): void {
  if (version !== DPDP_CONSENT_VERSION) {
    throw new ApiError(400, "BAD_REQUEST", "Unsupported consent version", {
      version: ["Use the current consent version"],
    });
  }
}

export async function getMe(
  repository: AccountRepository,
  userId: string,
): Promise<MeResponse> {
  const user = await repository.ensureUser(userId);
  const snapshot = await repository.getConsentSnapshot(
    userId,
    DPDP_CONSENT_VERSION,
  );
  return toMeResponse(user, snapshot);
}

export async function grantConsent(
  repository: AccountRepository,
  userId: string,
  input: ConsentCreate,
): Promise<MeResponse> {
  assertCurrentConsentVersion(input.version);
  const user = await repository.ensureUser(userId);
  await repository.appendConsent(userId, DPDP_CONSENT_VERSION, "granted");
  const snapshot = await repository.getConsentSnapshot(
    userId,
    DPDP_CONSENT_VERSION,
  );
  return toMeResponse(user, snapshot);
}

export async function withdrawConsent(
  repository: AccountRepository,
  userId: string,
): Promise<WithdrawConsentResponse> {
  await repository.ensureUser(userId);
  await repository.withdrawConsentAndEraseProfile(
    userId,
    DPDP_CONSENT_VERSION,
  );
  const snapshot = await repository.getConsentSnapshot(
    userId,
    DPDP_CONSENT_VERSION,
  );
  return WithdrawConsentResponseSchema.parse({
    consent: toConsentState(snapshot),
  });
}

export async function exportMyData(
  accounts: AccountRepository,
  profiles: ProfileRepository,
  tracker: TrackerRepository,
  reminders: ReminderRepository | undefined,
  userId: string,
): Promise<DataExport> {
  const user = await accounts.ensureUser(userId);
  const [consents, profile, exams, reminderSubscriptions] = await Promise.all([
    accounts.listConsents(userId),
    profiles.findByUserId(userId),
    tracker.listAllExamsForExport(userId),
    reminders ? reminders.listSubscriptions(userId) : Promise.resolve([]),
  ]);

  return DataExportSchema.parse({
    formatVersion: "1",
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      email: null,
    },
    consents: consents.map(toConsentEvent),
    profile: profile ? toCandidateProfile(profile) : null,
    trackedExams: exams.map(toTrackedExamDetail),
    reminderSubscriptions: reminderSubscriptions.map(toReminderSubscription),
  });
}

export async function deleteMyAccount(
  accounts: AccountRepository,
  userId: string,
): Promise<void> {
  await accounts.deleteUserAccount(userId);
}
