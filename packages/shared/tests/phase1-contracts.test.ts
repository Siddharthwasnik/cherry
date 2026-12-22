import { describe, expect, it } from "vitest";
import {
  CandidateProfileCreateSchema,
  CandidateProfilePatchSchema,
  CandidateProfileSchema,
  ConsentCreateSchema,
  ConsentEventSchema,
  ConsentStateSchema,
  CreateSyllabusItemSchema,
  CreateTrackedExamDateSchema,
  CreateTrackedExamSchema,
  DataExportSchema,
  DeleteAccountSchema,
  ListExamsQuerySchema,
  MeResponseSchema,
  ProfileResponseSchema,
  TrackedExamDateSchema,
  UpdateSyllabusItemSchema,
  UpdateTrackedExamDateSchema,
  UpdateTrackedExamSchema,
  WithdrawConsentResponseSchema,
} from "../src/index.js";

const profileId = "018f0f3c-7b1a-7c3e-9b1e-2f4a6c8d0e1f";
const userId = "018f0f3c-7b1a-7c3e-9b1e-2f4a6c8d0e2a";

const validProfile = {
  id: profileId,
  userId,
  dateOfBirth: "2000-01-15",
  gender: "female",
  category: "OBC_NCL",
  degree: "B.Tech",
  branch: "Computer Science",
  graduationPercentage: 78.5,
  completionStatus: "completed",
  courseDurationYears: 4,
  standardDurationYears: 4,
  completionYear: 2022,
  activeBacklogs: 0,
  workExperienceMonths: 18,
  skills: ["TypeScript", "PostgreSQL"],
  pwbdApplicable: false,
  pwbdPercentage: null,
  annualFamilyIncomeInr: 800_000,
  stateDomicile: "Karnataka",
  jobPreferences: {
    preferredSectors: ["private_it"],
    preferredRoles: ["Backend Developer"],
    preferredLocations: ["Bengaluru"],
    workMode: "hybrid",
  },
  preparedExams: ["GATE"],
  createdAt: "2026-12-19T10:00:00.000Z",
  updatedAt: "2026-12-19T10:00:00.000Z",
};

const {
  id: _id,
  userId: _userId,
  createdAt: _createdAt,
  updatedAt: _updatedAt,
  ...validProfileInput
} = validProfile;

describe("CandidateProfileSchema", () => {
  it("accepts a complete profile", () => {
    expect(CandidateProfileSchema.safeParse(validProfile).success).toBe(true);
  });

  it("accepts a profile with every optional field empty", () => {
    const result = CandidateProfileSchema.safeParse({
      ...validProfile,
      dateOfBirth: null,
      gender: null,
      category: null,
      degree: null,
      branch: null,
      graduationPercentage: null,
      completionStatus: null,
      courseDurationYears: null,
      standardDurationYears: null,
      completionYear: null,
      activeBacklogs: null,
      workExperienceMonths: null,
      skills: [],
      pwbdApplicable: false,
      pwbdPercentage: null,
      annualFamilyIncomeInr: null,
      stateDomicile: null,
      jobPreferences: null,
      preparedExams: [],
    });

    expect(result.success).toBe(true);
  });

  it("rejects a graduation percentage above 100", () => {
    const result = CandidateProfileSchema.safeParse({
      ...validProfile,
      graduationPercentage: 100.5,
    });

    expect(result.success).toBe(false);
  });

  it("rejects null for array fields", () => {
    const result = CandidateProfileSchema.safeParse({
      ...validProfile,
      skills: null,
    });

    expect(result.success).toBe(false);
  });

  it("rejects a PwBD percentage when PwBD does not apply", () => {
    const result = CandidateProfileSchema.safeParse({
      ...validProfile,
      pwbdApplicable: false,
      pwbdPercentage: 40,
    });

    expect(result.success).toBe(false);
  });

  it("accepts a PwBD percentage when PwBD applies", () => {
    const result = CandidateProfileSchema.safeParse({
      ...validProfile,
      pwbdApplicable: true,
      pwbdPercentage: 40,
    });

    expect(result.success).toBe(true);
  });

  it("rejects unknown profile fields", () => {
    const result = CandidateProfileSchema.safeParse({
      ...validProfile,
      caste: "OBC",
    });

    expect(result.success).toBe(false);
  });
});

describe("CandidateProfileCreateSchema", () => {
  it("defaults omitted arrays to empty lists", () => {
    const fields: Record<string, unknown> = { ...validProfileInput };
    delete fields.skills;
    delete fields.pwbdApplicable;
    delete fields.preparedExams;

    const result = CandidateProfileCreateSchema.safeParse(fields);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.skills).toEqual([]);
      expect(result.data.preparedExams).toEqual([]);
      expect(result.data.pwbdApplicable).toBe(false);
    }
  });

  it("rejects null for array fields", () => {
    const result = CandidateProfileCreateSchema.safeParse({
      ...validProfileInput,
      skills: null,
    });

    expect(result.success).toBe(false);
  });

  it("fills default job preference arrays when an empty object is given", () => {
    const result = CandidateProfileCreateSchema.safeParse({
      ...validProfileInput,
      jobPreferences: {},
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.jobPreferences).toEqual({
        preferredSectors: [],
        preferredRoles: [],
        preferredLocations: [],
      });
    }
  });

  it.each([
    ["graduation percentage above 100", { graduationPercentage: 100.01 }],
    ["graduation percentage below 0", { graduationPercentage: -0.01 }],
    ["work experience above 720", { workExperienceMonths: 721 }],
    ["active backlogs above 100", { activeBacklogs: 101 }],
    ["income above the maximum", { annualFamilyIncomeInr: 100_000_000_001 }],
    ["income below 0", { annualFamilyIncomeInr: -1 }],
    ["completion year before 1980", { completionYear: 1979 }],
    ["completion year after 2100", { completionYear: 2101 }],
    ["course duration below 1", { courseDurationYears: 0 }],
    ["course duration above 10", { courseDurationYears: 11 }],
    ["standard duration below 1", { standardDurationYears: 0 }],
    ["standard duration above 10", { standardDurationYears: 11 }],
    ["PwBD percentage above 100", { pwbdApplicable: true, pwbdPercentage: 101 }],
    ["PwBD percentage below 0", { pwbdApplicable: true, pwbdPercentage: -1 }],
    [
      "unknown job preference sector",
      { jobPreferences: { preferredSectors: ["space"] } },
    ],
    ["working mode outside the enum", { jobPreferences: { workMode: "office" } }],
  ])("rejects %s", (_name, overrides) => {
    const result = CandidateProfileCreateSchema.safeParse({
      ...validProfileInput,
      ...overrides,
    });

    expect(result.success).toBe(false);
  });
});

describe("CandidateProfilePatchSchema", () => {
  it("accepts a single field", () => {
    expect(
      CandidateProfilePatchSchema.safeParse({ degree: "M.Tech" }).success,
    ).toBe(true);
  });

  it("rejects an empty patch", () => {
    expect(CandidateProfilePatchSchema.safeParse({}).success).toBe(false);
  });

  it("rejects unknown fields", () => {
    expect(
      CandidateProfilePatchSchema.safeParse({ caste: "OBC" }).success,
    ).toBe(false);
  });

  it("does not fill omitted arrays with defaults", () => {
    const result = CandidateProfilePatchSchema.safeParse({
      degree: "M.Tech",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect("skills" in result.data).toBe(false);
      expect("preparedExams" in result.data).toBe(false);
    }
  });

  it("accepts replacing arrays with an empty list", () => {
    const result = CandidateProfilePatchSchema.safeParse({
      skills: [],
      preparedExams: [],
    });

    expect(result.success).toBe(true);
  });
});

describe("CreateTrackedExamDateSchema", () => {
  const baseDate = {
    label: "Application deadline",
    dateType: "application_end",
  };

  it("accepts an expected date without a source or value", () => {
    const result = CreateTrackedExamDateSchema.safeParse({
      ...baseDate,
      status: "expected",
    });

    expect(result.success).toBe(true);
  });

  it("defaults a missing status to expected", () => {
    const result = CreateTrackedExamDateSchema.safeParse(baseDate);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.status).toBe("expected");
    }
  });

  it("requires a source for an announced date", () => {
    const result = CreateTrackedExamDateSchema.safeParse({
      ...baseDate,
      status: "announced",
      dateValue: "2027-01-10",
    });

    expect(result.success).toBe(false);
  });

  it("requires a date value for a confirmed date", () => {
    const result = CreateTrackedExamDateSchema.safeParse({
      ...baseDate,
      status: "confirmed",
      source: "https://example.com/notification",
    });

    expect(result.success).toBe(false);
  });

  it("accepts a confirmed date with a source and value", () => {
    const result = CreateTrackedExamDateSchema.safeParse({
      ...baseDate,
      status: "confirmed",
      source: "https://example.com/notification",
      dateValue: "2027-01-10",
    });

    expect(result.success).toBe(true);
  });
});

describe("UpdateTrackedExamSchema", () => {
  it("rejects an empty update", () => {
    expect(UpdateTrackedExamSchema.safeParse({}).success).toBe(false);
  });

  it("accepts a status change", () => {
    expect(
      UpdateTrackedExamSchema.safeParse({ status: "preparing" }).success,
    ).toBe(true);
  });
});

describe("ListExamsQuerySchema", () => {
  it("applies defaults", () => {
    const result = ListExamsQuerySchema.safeParse({});

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.limit).toBe(20);
    }
  });

  it("coerces the limit from a query string", () => {
    const result = ListExamsQuerySchema.safeParse({ limit: "50" });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.limit).toBe(50);
    }
  });

  it("rejects a limit above 100", () => {
    expect(ListExamsQuerySchema.safeParse({ limit: "101" }).success).toBe(
      false,
    );
  });

  it("rejects a non-UUID cursor", () => {
    expect(ListExamsQuerySchema.safeParse({ cursor: "next" }).success).toBe(
      false,
    );
  });
});

describe("Consent schemas", () => {
  it("requires explicit acceptance", () => {
    expect(
      ConsentCreateSchema.safeParse({
        version: "2026-12-19",
        accepted: true,
      }).success,
    ).toBe(true);

    expect(
      ConsentCreateSchema.safeParse({
        version: "2026-12-19",
        accepted: false,
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown consent action", () => {
    expect(
      ConsentEventSchema.safeParse({
        id: userId,
        version: "2026-12-19",
        action: "revoked",
        occurredAt: "2026-12-19T10:00:00.000Z",
      }).success,
    ).toBe(false);
  });
});

describe("Tracker schemas", () => {
  const examId = "018f0f3c-7b1a-7c3e-9b1e-2f4a6c8d0e3b";
  const validDate = {
    id: examId,
    trackedExamId: examId,
    label: "Application deadline",
    dateType: "application_end",
    dateValue: "2027-01-10",
    status: "expected",
    source: null,
    fetchedAt: "2026-12-19T10:00:00.000Z",
    createdAt: "2026-12-19T10:00:00.000Z",
    updatedAt: "2026-12-19T10:00:00.000Z",
  };

  it("accepts an expected date without source or value", () => {
    expect(
      TrackedExamDateSchema.safeParse({
        ...validDate,
        dateValue: null,
      }).success,
    ).toBe(true);
  });

  it("rejects a datetime in the date-only field", () => {
    expect(
      TrackedExamDateSchema.safeParse({
        ...validDate,
        dateValue: "2027-01-10T00:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("accepts a minimal tracked exam and rejects an empty name", () => {
    expect(CreateTrackedExamSchema.safeParse({ name: "SSC CGL" }).success).toBe(
      true,
    );
    expect(CreateTrackedExamSchema.safeParse({ name: "  " }).success).toBe(
      false,
    );
  });

  it("updates tracked exam dates partially but rejects an empty patch", () => {
    expect(
      UpdateTrackedExamDateSchema.safeParse({ status: "announced" }).success,
    ).toBe(true);
    expect(UpdateTrackedExamDateSchema.safeParse({}).success).toBe(false);
  });

  it("validates syllabus item create and update payloads", () => {
    expect(
      CreateSyllabusItemSchema.safeParse({ title: "Algebra" }).success,
    ).toBe(true);
    expect(
      CreateSyllabusItemSchema.safeParse({ title: "Algebra", position: -1 })
        .success,
    ).toBe(false);
    expect(
      UpdateSyllabusItemSchema.safeParse({ isCompleted: true }).success,
    ).toBe(true);
    expect(UpdateSyllabusItemSchema.safeParse({}).success).toBe(false);
  });
});

describe("Consent and account response schemas", () => {
  it("accepts consent state and withdraw responses", () => {
    const state = {
      requiredVersion: "2026-12-19",
      accepted: true,
      latest: {
        id: userId,
        version: "2026-12-19",
        action: "granted" as const,
        occurredAt: "2026-12-19T10:00:00.000Z",
      },
    };

    expect(ConsentStateSchema.safeParse(state).success).toBe(true);
    expect(
      WithdrawConsentResponseSchema.safeParse({ consent: state }).success,
    ).toBe(true);
    expect(
      MeResponseSchema.safeParse({
        user: {
          id: userId,
          createdAt: "2026-12-19T10:00:00.000Z",
          updatedAt: "2026-12-19T10:00:00.000Z",
        },
        consent: state,
      }).success,
    ).toBe(true);
  });

  it("accepts a null profile and requires DELETE confirmation", () => {
    expect(ProfileResponseSchema.safeParse({ profile: null }).success).toBe(
      true,
    );
    expect(DeleteAccountSchema.safeParse({ confirmation: "DELETE" }).success).toBe(
      true,
    );
    expect(DeleteAccountSchema.safeParse({ confirmation: "delete" }).success).toBe(
      false,
    );
  });
});

describe("DataExportSchema", () => {
  it("accepts an export with no profile or exams", () => {
    const result = DataExportSchema.safeParse({
      formatVersion: "1",
      exportedAt: "2026-12-19T10:00:00.000Z",
      user: { id: userId, email: null },
      consents: [],
      profile: null,
      trackedExams: [],
      reminderSubscriptions: [],
    });

    expect(result.success).toBe(true);
  });

  it("requires reminderSubscriptions in exports", () => {
    const result = DataExportSchema.safeParse({
      formatVersion: "1",
      exportedAt: "2026-12-19T10:00:00.000Z",
      user: { id: userId, email: null },
      consents: [],
      profile: null,
      trackedExams: [],
    });

    expect(result.success).toBe(false);
  });
});
