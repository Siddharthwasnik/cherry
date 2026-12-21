import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../lib/prisma.js";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const databaseUrl = connectionString ?? "";

interface ConstraintRow {
  conname: string;
  table_name: string;
  definition: string;
}

interface ArrayColumnRow {
  column_name: string;
  is_nullable: string;
  column_default: string | null;
}

interface ProfileArraysRow {
  skills: string[];
  prepared_exams: string[];
}

interface ProfileOverrides {
  graduationPercentage?: number | null;
  pwbdApplicable?: boolean;
  pwbdPercentage?: number | null;
  activeBacklogs?: number | null;
  workExperienceMonths?: number | null;
  annualFamilyIncomeInr?: bigint | null;
  courseDurationYears?: number | null;
  standardDurationYears?: number | null;
  completionYear?: number | null;
}

type DateStatus = "expected" | "announced" | "confirmed" | "revised";

interface ExamDateOverrides {
  status?: DateStatus;
  source?: string | null;
  dateValue?: Date | null;
}

const expectedConstraints: Record<string, string> = {
  chk_backlogs: "candidate_profiles",
  chk_completion_year: "candidate_profiles",
  chk_date_when_confirmed: "tracked_exam_dates",
  chk_durations: "candidate_profiles",
  chk_experience: "candidate_profiles",
  chk_graduation_pct: "candidate_profiles",
  chk_income: "candidate_profiles",
  chk_pwbd_consistent: "candidate_profiles",
  chk_pwbd_pct: "candidate_profiles",
  chk_source_when_not_expected: "tracked_exam_dates",
};

const invalidProfileCases: Array<{ name: string; overrides: ProfileOverrides }> =
  [
    {
      name: "graduation percentage below 0",
      overrides: { graduationPercentage: -0.01 },
    },
    {
      name: "graduation percentage above 100",
      overrides: { graduationPercentage: 100.01 },
    },
    {
      name: "PwBD percentage below 0",
      overrides: { pwbdApplicable: true, pwbdPercentage: -1 },
    },
    {
      name: "PwBD percentage above 100",
      overrides: { pwbdApplicable: true, pwbdPercentage: 101 },
    },
    {
      name: "PwBD percentage when PwBD does not apply",
      overrides: { pwbdApplicable: false, pwbdPercentage: 40 },
    },
    { name: "active backlogs below 0", overrides: { activeBacklogs: -1 } },
    { name: "active backlogs above 100", overrides: { activeBacklogs: 101 } },
    {
      name: "work experience below 0",
      overrides: { workExperienceMonths: -1 },
    },
    {
      name: "work experience above 720",
      overrides: { workExperienceMonths: 721 },
    },
    {
      name: "negative family income",
      overrides: { annualFamilyIncomeInr: -1n },
    },
    {
      name: "course duration below 1",
      overrides: { courseDurationYears: 0 },
    },
    {
      name: "course duration above 10",
      overrides: { courseDurationYears: 11 },
    },
    {
      name: "standard duration below 1",
      overrides: { standardDurationYears: 0 },
    },
    {
      name: "standard duration above 10",
      overrides: { standardDurationYears: 11 },
    },
    { name: "completion year before 1980", overrides: { completionYear: 1979 } },
    { name: "completion year after 2100", overrides: { completionYear: 2101 } },
  ];

const validProfileCases: Array<{ name: string; overrides: ProfileOverrides }> =
  [
    {
      name: "minimum numeric boundaries",
      overrides: {
        graduationPercentage: 0,
        pwbdApplicable: true,
        pwbdPercentage: 0,
        activeBacklogs: 0,
        workExperienceMonths: 0,
        annualFamilyIncomeInr: 0n,
        courseDurationYears: 1,
        standardDurationYears: 1,
        completionYear: 1980,
      },
    },
    {
      name: "maximum numeric boundaries",
      overrides: {
        graduationPercentage: 100,
        pwbdApplicable: true,
        pwbdPercentage: 100,
        activeBacklogs: 100,
        workExperienceMonths: 720,
        annualFamilyIncomeInr: 100_000_000_000n,
        courseDurationYears: 10,
        standardDurationYears: 10,
        completionYear: 2100,
      },
    },
    {
      name: "all nullable fields unset",
      overrides: {
        graduationPercentage: null,
        pwbdApplicable: false,
        pwbdPercentage: null,
        activeBacklogs: null,
        workExperienceMonths: null,
        annualFamilyIncomeInr: null,
        courseDurationYears: null,
        standardDurationYears: null,
        completionYear: null,
      },
    },
  ];

const invalidDateCases: Array<{ name: string; overrides: ExamDateOverrides }> = [
  {
    name: "announced date without a source",
    overrides: { status: "announced", source: null, dateValue: null },
  },
  {
    name: "confirmed date without a source",
    overrides: {
      status: "confirmed",
      source: null,
      dateValue: new Date("2027-01-10"),
    },
  },
  {
    name: "revised date without a source",
    overrides: {
      status: "revised",
      source: null,
      dateValue: new Date("2027-01-10"),
    },
  },
  {
    name: "confirmed date without a date value",
    overrides: {
      status: "confirmed",
      source: "https://example.com/notice",
      dateValue: null,
    },
  },
  {
    name: "revised date without a date value",
    overrides: {
      status: "revised",
      source: "https://example.com/notice",
      dateValue: null,
    },
  },
];

const validDateCases: Array<{ name: string; overrides: ExamDateOverrides }> = [
  {
    name: "expected date without source or value",
    overrides: { status: "expected", source: null, dateValue: null },
  },
  {
    name: "expected date with source",
    overrides: {
      status: "expected",
      source: "https://example.com/notice",
      dateValue: null,
    },
  },
  {
    name: "announced date with source and no value",
    overrides: {
      status: "announced",
      source: "https://example.com/notice",
      dateValue: null,
    },
  },
  {
    name: "confirmed date with source and value",
    overrides: {
      status: "confirmed",
      source: "https://example.com/notice",
      dateValue: new Date("2027-01-10"),
    },
  },
  {
    name: "revised date with source and value",
    overrides: {
      status: "revised",
      source: "https://example.com/notice",
      dateValue: new Date("2027-01-15"),
    },
  },
];

describe.skipIf(!connectionString)("Phase 1 database constraints", () => {
  let prisma: ReturnType<typeof createPrismaClient>;

  beforeAll(() => {
    prisma = createPrismaClient(databaseUrl);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function withTestUser<T>(
    fn: (userId: string) => Promise<T>,
  ): Promise<T> {
    const userId = randomUUID();
    await prisma.user.create({ data: { id: userId } });

    try {
      return await fn(userId);
    } finally {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  }

  async function withTrackedExam<T>(
    fn: (trackedExamId: string) => Promise<T>,
  ): Promise<T> {
    return withTestUser(async (userId) => {
      const exam = await prisma.trackedExam.create({
        data: { userId, name: "Test exam" },
      });
      return fn(exam.id);
    });
  }

  it("contains the expected CHECK constraints", async () => {
    const rows = await prisma.$queryRaw<ConstraintRow[]>`
      SELECT
        conname,
        conrelid::regclass::text AS table_name,
        pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE contype = 'c'
        AND connamespace = 'public'::regnamespace
        AND conrelid::regclass::text IN ('candidate_profiles', 'tracked_exam_dates')
      ORDER BY conname
    `;

    expect(rows.map((row) => row.conname)).toEqual(
      Object.keys(expectedConstraints).sort(),
    );
    for (const row of rows) {
      expect(row.table_name).toBe(expectedConstraints[row.conname]);
      expect(row.definition).toContain("CHECK");
    }
  });

  it("declares skills and prepared_exams NOT NULL with empty-array defaults", async () => {
    const rows = await prisma.$queryRaw<ArrayColumnRow[]>`
      SELECT column_name, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'candidate_profiles'
        AND column_name IN ('skills', 'prepared_exams')
      ORDER BY column_name
    `;

    expect(rows).toEqual([
      {
        column_name: "prepared_exams",
        is_nullable: "NO",
        column_default: "ARRAY[]::text[]",
      },
      {
        column_name: "skills",
        is_nullable: "NO",
        column_default: "ARRAY[]::text[]",
      },
    ]);
  });

  it("fills omitted array columns with empty arrays and rejects NULL", async () => {
    const inserted = await withTestUser(async (userId) => {
      const profileId = randomUUID();
      const rows = await prisma.$queryRaw<ProfileArraysRow[]>`
        INSERT INTO public.candidate_profiles (id, user_id, created_at, updated_at)
        VALUES (${profileId}::uuid, ${userId}::uuid, now(), now())
        RETURNING skills, prepared_exams
      `;
      return rows[0];
    });

    expect(inserted).toEqual({ skills: [], prepared_exams: [] });

    await expect(
      withTestUser(async (userId) => {
        const profileId = randomUUID();
        await prisma.$executeRaw`
          INSERT INTO public.candidate_profiles
            (id, user_id, skills, prepared_exams, created_at, updated_at)
          VALUES (${profileId}::uuid, ${userId}::uuid, NULL, NULL, now(), now())
        `;
      }),
    ).rejects.toThrow();
  });

  it.each(validProfileCases)(
    "accepts candidate profile with $name",
    async ({ overrides }) => {
      const profile = await withTestUser(async (userId) => {
        return prisma.candidateProfile.create({
          data: { userId, ...overrides },
        });
      });

      expect(profile.userId).toBeTruthy();
    },
  );

  it.each(invalidProfileCases)(
    "rejects candidate profile with $name",
    async ({ overrides }) => {
      await expect(
        withTestUser(async (userId) => {
          await prisma.candidateProfile.create({
            data: { userId, ...overrides },
          });
        }),
      ).rejects.toThrow();
    },
  );

  it.each(validDateCases)(
    "accepts tracked exam date with $name",
    async ({ overrides }) => {
      const date = await withTrackedExam(async (trackedExamId) => {
        return prisma.trackedExamDate.create({
          data: {
            trackedExamId,
            label: "Application deadline",
            dateType: "application_end",
            ...overrides,
          },
        });
      });

      expect(date.trackedExamId).toBeTruthy();
    },
  );

  it.each(invalidDateCases)(
    "rejects tracked exam date with $name",
    async ({ overrides }) => {
      await expect(
        withTrackedExam(async (trackedExamId) => {
          await prisma.trackedExamDate.create({
            data: {
              trackedExamId,
              label: "Application deadline",
              dateType: "application_end",
              ...overrides,
            },
          });
        }),
      ).rejects.toThrow();
    },
  );
});
