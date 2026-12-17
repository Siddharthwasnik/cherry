import {
  PrismaClient,
  type DateType,
  type OpportunityCategory,
  type RecruitmentStatus,
} from "@prisma/client";
import bcrypt from "bcryptjs";

/**
 * Idempotent development seed.
 *
 * Guardrails (see AGENTS.md):
 * - No confirmed dates are invented: every seeded date is `expected` with a
 *   null `dateValue`, so the UI can only show "date not announced".
 * - No eligibility cutoffs are invented: age limits and cutoff dates are null,
 *   which forces the evaluator to return `needs_review`.
 * - Nothing is marked verified (`verifiedBy` stays null).
 * Re-running the script only creates what is missing.
 */

const prisma = new PrismaClient();

const SEED_EMAIL = process.env.SEED_EMAIL ?? "demo@cherry.local";
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? "CherryDemo123";
const DPDP_CONSENT_VERSION = "2023-08-11";
const SEED_SOURCE = "Seed template - verify against the official notification";

type SeedDefinition = {
  title: string;
  organization: string;
  category: OpportunityCategory;
  recruitmentStatus: RecruitmentStatus;
  officialWebsite: string;
  notes: string;
  dates: Array<{ dateType: DateType; label: string }>;
  allowedDegrees: string[];
  allowedBranches: string[];
  allowFinalYear: boolean;
  minExperienceMonths: number | null;
};

const SEED_OPPORTUNITIES: SeedDefinition[] = [
  {
    title: "IBPS SO - IT Officer (Scale I)",
    organization: "Institute of Banking Personnel Selection",
    category: "banking",
    recruitmentStatus: "upcoming",
    officialWebsite: "https://www.ibps.in",
    notes: "Seeded template. Verify dates and criteria on the official notification.",
    dates: [
      { dateType: "notification_release", label: "Notification release" },
      { dateType: "application_end", label: "Application deadline" },
      { dateType: "exam_date", label: "Preliminary exam" },
    ],
    allowedDegrees: ["B.Tech"],
    allowedBranches: ["CSE", "IT", "Computer Science", "Information Technology"],
    allowFinalYear: false,
    minExperienceMonths: null,
  },
  {
    title: "SSC CGL",
    organization: "Staff Selection Commission",
    category: "government_exam",
    recruitmentStatus: "upcoming",
    officialWebsite: "https://ssc.gov.in",
    notes: "Seeded template. Verify dates and criteria on the official notification.",
    dates: [
      { dateType: "notification_release", label: "Notification release" },
      { dateType: "application_end", label: "Application deadline" },
      { dateType: "exam_date", label: "Tier I exam" },
    ],
    allowedDegrees: ["B.Tech"],
    allowedBranches: [],
    allowFinalYear: false,
    minExperienceMonths: null,
  },
  {
    title: "MPESB Technical Recruitment",
    organization: "Madhya Pradesh Employees Selection Board",
    category: "technical_govt",
    recruitmentStatus: "upcoming",
    officialWebsite: "https://esb.mp.gov.in",
    notes: "Seeded template. Verify dates and criteria on the official notification.",
    dates: [
      { dateType: "notification_release", label: "Notification release" },
      { dateType: "application_end", label: "Application deadline" },
    ],
    allowedDegrees: ["B.Tech"],
    allowedBranches: ["CSE", "IT"],
    allowFinalYear: false,
    minExperienceMonths: null,
  },
  {
    title: "Full Stack Developer",
    organization: "Private IT",
    category: "private_it",
    recruitmentStatus: "open",
    officialWebsite: "https://example.com",
    notes: "Seeded template for a private-sector role. Replace with a real listing.",
    dates: [{ dateType: "application_end", label: "Application deadline" }],
    allowedDegrees: ["B.Tech"],
    allowedBranches: [],
    allowFinalYear: true,
    minExperienceMonths: 0,
  },
];

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 12);

  // `update: {}` keeps an existing password/consent intact on re-runs.
  const user = await prisma.user.upsert({
    where: { email: SEED_EMAIL },
    create: {
      name: "Cherry Demo",
      email: SEED_EMAIL,
      passwordHash,
      dpdpConsentAt: new Date(),
      dpdpConsentVersion: DPDP_CONSENT_VERSION,
    },
    update: {},
    select: { id: true },
  });

  await prisma.candidateProfile.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
      degree: "B.Tech",
      branch: "CSE",
      graduationPercentage: 72,
      completionStatus: "completed",
      courseDurationYears: 4,
      standardDurationYears: 4,
      completionYear: 2022,
      category: "UR",
      pwbdApplicable: false,
      stateDomicile: "Madhya Pradesh",
      workExperienceMonths: 0,
      activeBacklogs: 0,
      skills: ["TypeScript", "React", "Node.js"],
    },
    update: {},
  });

  let createdOpportunities = 0;
  let createdRules = 0;
  let createdDates = 0;

  for (const definition of SEED_OPPORTUNITIES) {
    let opportunity = await prisma.opportunity.findFirst({
      where: { userId: user.id, title: definition.title },
      select: { id: true },
    });

    if (!opportunity) {
      opportunity = await prisma.opportunity.create({
        data: {
          userId: user.id,
          title: definition.title,
          organization: definition.organization,
          category: definition.category,
          recruitmentStatus: definition.recruitmentStatus,
          officialWebsite: definition.officialWebsite,
          notes: definition.notes,
          isSeeded: true,
        },
        select: { id: true },
      });
      createdOpportunities += 1;
    }

    const existingRule = await prisma.eligibilityRuleVersion.findFirst({
      where: { opportunityId: opportunity.id, version: 1 },
      select: { id: true },
    });

    if (!existingRule) {
      await prisma.eligibilityRuleVersion.create({
        data: {
          opportunityId: opportunity.id,
          version: 1,
          isActive: true,
          // Deliberately null: no age cutoff or limit is invented.
          ageCutoffDate: null,
          minAge: null,
          maxAge: null,
          relaxationsJson: {},
          allowedDegrees: definition.allowedDegrees,
          allowedBranches: definition.allowedBranches,
          minPercentage: null,
          allowFinalYear: definition.allowFinalYear,
          maxActiveBacklogs: null,
          minExperienceMonths: definition.minExperienceMonths,
          domicileRequired: null,
          requiresStrictDuration: true,
          source: SEED_SOURCE,
          verifiedBy: null,
        },
      });
      createdRules += 1;
    }

    for (const dateDefinition of definition.dates) {
      const existingDate = await prisma.recruitmentDate.findFirst({
        where: { opportunityId: opportunity.id, label: dateDefinition.label },
        select: { id: true },
      });

      if (!existingDate) {
        await prisma.recruitmentDate.create({
          data: {
            opportunityId: opportunity.id,
            dateType: dateDefinition.dateType,
            label: dateDefinition.label,
            dateValue: null,
            status: "expected",
            source: SEED_SOURCE,
            fetchedAt: null,
            verifiedBy: null,
          },
        });
        createdDates += 1;
      }
    }
  }

  console.info(
    `[seed] demo account ready: ${SEED_EMAIL} / ${SEED_PASSWORD} (development only)`
  );
  console.info(
    `[seed] created ${createdOpportunities} opportunities, ${createdRules} rule versions, ${createdDates} dates (existing rows left untouched)`
  );
}

main()
  .catch((error: unknown) => {
    console.error(`[seed] failed: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
