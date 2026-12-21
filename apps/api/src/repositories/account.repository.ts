import type { PrismaClient } from "../generated/prisma/client.js";

export type ConsentActionValue = "granted" | "withdrawn";

export interface UserRecord {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConsentEventRecord {
  id: string;
  version: string;
  action: ConsentActionValue;
  occurredAt: Date;
}

export interface ConsentSnapshot {
  latest: ConsentEventRecord | null;
  latestForVersion: ConsentEventRecord | null;
}

export interface AccountRepository {
  ensureUser(userId: string): Promise<UserRecord>;
  getConsentSnapshot(
    userId: string,
    version: string,
  ): Promise<ConsentSnapshot>;
  appendConsent(
    userId: string,
    version: string,
    action: ConsentActionValue,
  ): Promise<void>;
  listConsents(userId: string): Promise<ConsentEventRecord[]>;
  withdrawConsentAndEraseProfile(
    userId: string,
    version: string,
  ): Promise<void>;
  deleteUserAccount(userId: string): Promise<void>;
}

const userSelect = {
  id: true,
  createdAt: true,
  updatedAt: true,
} as const;

const consentSelect = {
  id: true,
  version: true,
  action: true,
  occurredAt: true,
} as const;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export function createPrismaAccountRepository(
  prisma: PrismaClient,
): AccountRepository {
  async function ensureUser(userId: string): Promise<UserRecord> {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: userSelect,
    });
    if (existing) {
      return existing;
    }

    try {
      return await prisma.user.create({
        data: { id: userId },
        select: userSelect,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const raced = await prisma.user.findUnique({
          where: { id: userId },
          select: userSelect,
        });
        if (raced) {
          return raced;
        }
      }
      throw error;
    }
  }

  async function getConsentSnapshot(
    userId: string,
    version: string,
  ): Promise<ConsentSnapshot> {
    const [latest, latestForVersion] = await Promise.all([
      prisma.dpdpConsent.findFirst({
        where: { userId },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        select: consentSelect,
      }),
      prisma.dpdpConsent.findFirst({
        where: { userId, version },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        select: consentSelect,
      }),
    ]);

    return { latest, latestForVersion };
  }

  async function appendConsent(
    userId: string,
    version: string,
    action: ConsentActionValue,
  ): Promise<void> {
    await prisma.dpdpConsent.create({
      data: { userId, version, action },
    });
  }

  async function listConsents(userId: string): Promise<ConsentEventRecord[]> {
    return prisma.dpdpConsent.findMany({
      where: { userId },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      select: consentSelect,
    });
  }

  async function withdrawConsentAndEraseProfile(
    userId: string,
    version: string,
  ): Promise<void> {
    await prisma.$transaction([
      prisma.dpdpConsent.create({
        data: { userId, version, action: "withdrawn" },
      }),
      prisma.candidateProfile.updateMany({
        where: { userId },
        data: {
          dateOfBirth: null,
          gender: null,
          category: null,
          pwbdApplicable: false,
          pwbdPercentage: null,
          annualFamilyIncomeInr: null,
        },
      }),
    ]);
  }

  async function deleteUserAccount(userId: string): Promise<void> {
    await prisma.user.deleteMany({
      where: { id: userId },
    });
  }

  return {
    ensureUser,
    getConsentSnapshot,
    appendConsent,
    listConsents,
    withdrawConsentAndEraseProfile,
    deleteUserAccount,
  };
}
