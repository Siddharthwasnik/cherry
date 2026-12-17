-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "OpportunityCategory" AS ENUM ('government_exam', 'banking', 'state_govt', 'technical_govt', 'private_it');

-- CreateEnum
CREATE TYPE "RecruitmentStatus" AS ENUM ('upcoming', 'open', 'closed', 'exam_scheduled', 'result_awaited', 'archived');

-- CreateEnum
CREATE TYPE "DateStatus" AS ENUM ('expected', 'announced', 'confirmed', 'revised');

-- CreateEnum
CREATE TYPE "DateType" AS ENUM ('notification_release', 'application_start', 'application_end', 'exam_date', 'result_date', 'custom');

-- CreateEnum
CREATE TYPE "CandidateCategory" AS ENUM ('UR', 'OBC_NCL', 'SC', 'ST', 'EWS');

-- CreateEnum
CREATE TYPE "CompletionStatus" AS ENUM ('completed', 'pursuing');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "dpdpConsentAt" TIMESTAMP(3),
    "dpdpConsentVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dateOfBirth" DATE,
    "degree" TEXT NOT NULL DEFAULT 'B.Tech',
    "branch" TEXT NOT NULL DEFAULT 'CSE',
    "graduationPercentage" DOUBLE PRECISION,
    "completionStatus" "CompletionStatus" NOT NULL DEFAULT 'completed',
    "courseDurationYears" INTEGER NOT NULL DEFAULT 4,
    "standardDurationYears" INTEGER NOT NULL DEFAULT 4,
    "completionYear" INTEGER,
    "category" "CandidateCategory" NOT NULL DEFAULT 'UR',
    "pwbdApplicable" BOOLEAN NOT NULL DEFAULT false,
    "pwbdPercentage" INTEGER,
    "annualFamilyIncomeInr" INTEGER,
    "stateDomicile" TEXT,
    "workExperienceMonths" INTEGER NOT NULL DEFAULT 0,
    "activeBacklogs" INTEGER NOT NULL DEFAULT 0,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Opportunity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "organization" TEXT NOT NULL,
    "category" "OpportunityCategory" NOT NULL,
    "recruitmentStatus" "RecruitmentStatus" NOT NULL DEFAULT 'upcoming',
    "totalVacancies" INTEGER,
    "vacancyNote" TEXT,
    "officialNotificationPdf" TEXT,
    "officialApplicationUrl" TEXT,
    "officialWebsite" TEXT,
    "isSeeded" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentDate" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "dateType" "DateType" NOT NULL,
    "label" TEXT NOT NULL,
    "dateValue" DATE,
    "status" "DateStatus" NOT NULL DEFAULT 'expected',
    "source" TEXT,
    "fetchedAt" TIMESTAMP(3),
    "verifiedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecruitmentDate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EligibilityRuleVersion" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "notificationRef" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "ageCutoffDate" DATE,
    "minAge" INTEGER,
    "maxAge" INTEGER,
    "relaxationsJson" JSONB,
    "allowedDegrees" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "allowedBranches" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minPercentage" DOUBLE PRECISION,
    "allowFinalYear" BOOLEAN NOT NULL DEFAULT false,
    "maxActiveBacklogs" INTEGER,
    "minExperienceMonths" INTEGER,
    "domicileRequired" TEXT,
    "requiresStrictDuration" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT,
    "verifiedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EligibilityRuleVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateProfile_userId_key" ON "CandidateProfile"("userId");

-- CreateIndex
CREATE INDEX "Opportunity_userId_category_idx" ON "Opportunity"("userId", "category");

-- CreateIndex
CREATE INDEX "Opportunity_userId_recruitmentStatus_idx" ON "Opportunity"("userId", "recruitmentStatus");

-- CreateIndex
CREATE INDEX "RecruitmentDate_opportunityId_dateType_idx" ON "RecruitmentDate"("opportunityId", "dateType");

-- CreateIndex
CREATE INDEX "EligibilityRuleVersion_opportunityId_isActive_idx" ON "EligibilityRuleVersion"("opportunityId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "EligibilityRuleVersion_opportunityId_version_key" ON "EligibilityRuleVersion"("opportunityId", "version");

-- AddForeignKey
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentDate" ADD CONSTRAINT "RecruitmentDate_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EligibilityRuleVersion" ADD CONSTRAINT "EligibilityRuleVersion_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

