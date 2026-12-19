-- CreateEnum
CREATE TYPE "candidate_category" AS ENUM ('UR', 'OBC_NCL', 'SC', 'ST', 'EWS');

-- CreateEnum
CREATE TYPE "gender" AS ENUM ('female', 'male', 'other', 'prefer_not_to_say');

-- CreateEnum
CREATE TYPE "completion_status" AS ENUM ('completed', 'pursuing');

-- CreateEnum
CREATE TYPE "consent_action" AS ENUM ('granted', 'withdrawn');

-- CreateEnum
CREATE TYPE "tracked_exam_status" AS ENUM ('saved', 'preparing', 'applied', 'admit_card', 'exam_done', 'result_awaited', 'archived');

-- CreateEnum
CREATE TYPE "exam_date_type" AS ENUM ('notification_release', 'application_start', 'application_end', 'exam_date', 'result_date', 'custom');

-- CreateEnum
CREATE TYPE "date_status" AS ENUM ('expected', 'announced', 'confirmed', 'revised');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dpdp_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "action" "consent_action" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dpdp_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "date_of_birth" DATE,
    "gender" "gender",
    "category" "candidate_category",
    "degree" VARCHAR(80),
    "branch" VARCHAR(80),
    "graduation_percentage" DOUBLE PRECISION,
    "completion_status" "completion_status",
    "course_duration_years" SMALLINT,
    "standard_duration_years" SMALLINT,
    "completion_year" SMALLINT,
    "active_backlogs" SMALLINT,
    "work_experience_months" SMALLINT,
    "skills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "pwbd_applicable" BOOLEAN NOT NULL DEFAULT false,
    "pwbd_percentage" SMALLINT,
    "annual_family_income_inr" BIGINT,
    "state_domicile" VARCHAR(80),
    "job_preferences" JSONB,
    "prepared_exams" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "candidate_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tracked_exams" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "organization" VARCHAR(120),
    "status" "tracked_exam_status" NOT NULL DEFAULT 'saved',
    "notes" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tracked_exams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tracked_exam_dates" (
    "id" UUID NOT NULL,
    "tracked_exam_id" UUID NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "date_type" "exam_date_type" NOT NULL,
    "date_value" DATE,
    "status" "date_status" NOT NULL DEFAULT 'expected',
    "source" VARCHAR(500),
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tracked_exam_dates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "syllabus_items" (
    "id" UUID NOT NULL,
    "tracked_exam_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "is_completed" BOOLEAN NOT NULL DEFAULT false,
    "completed_at" TIMESTAMPTZ(3),
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "syllabus_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "dpdp_consents_user_id_occurred_at_idx" ON "dpdp_consents"("user_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_profiles_user_id_key" ON "candidate_profiles"("user_id");

-- CreateIndex
CREATE INDEX "tracked_exams_user_id_id_idx" ON "tracked_exams"("user_id", "id");

-- CreateIndex
CREATE INDEX "tracked_exams_user_id_status_id_idx" ON "tracked_exams"("user_id", "status", "id");

-- CreateIndex
CREATE INDEX "tracked_exam_dates_tracked_exam_id_idx" ON "tracked_exam_dates"("tracked_exam_id");

-- CreateIndex
CREATE INDEX "syllabus_items_tracked_exam_id_position_idx" ON "syllabus_items"("tracked_exam_id", "position");

-- AddForeignKey
ALTER TABLE "dpdp_consents" ADD CONSTRAINT "dpdp_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_profiles" ADD CONSTRAINT "candidate_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracked_exams" ADD CONSTRAINT "tracked_exams_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracked_exam_dates" ADD CONSTRAINT "tracked_exam_dates_tracked_exam_id_fkey" FOREIGN KEY ("tracked_exam_id") REFERENCES "tracked_exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "syllabus_items" ADD CONSTRAINT "syllabus_items_tracked_exam_id_fkey" FOREIGN KEY ("tracked_exam_id") REFERENCES "tracked_exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Phase 1 CHECK constraints
ALTER TABLE public.candidate_profiles
  ADD CONSTRAINT chk_graduation_pct CHECK (graduation_percentage IS NULL OR graduation_percentage BETWEEN 0 AND 100),
  ADD CONSTRAINT chk_pwbd_pct CHECK (pwbd_percentage IS NULL OR pwbd_percentage BETWEEN 0 AND 100),
  ADD CONSTRAINT chk_pwbd_consistent CHECK (pwbd_applicable OR pwbd_percentage IS NULL),
  ADD CONSTRAINT chk_backlogs CHECK (active_backlogs IS NULL OR active_backlogs BETWEEN 0 AND 100),
  ADD CONSTRAINT chk_experience CHECK (work_experience_months IS NULL OR work_experience_months BETWEEN 0 AND 720),
  ADD CONSTRAINT chk_income CHECK (annual_family_income_inr IS NULL OR annual_family_income_inr >= 0),
  ADD CONSTRAINT chk_durations CHECK (
    (course_duration_years IS NULL OR course_duration_years BETWEEN 1 AND 10) AND
    (standard_duration_years IS NULL OR standard_duration_years BETWEEN 1 AND 10)),
  ADD CONSTRAINT chk_completion_year CHECK (completion_year IS NULL OR completion_year BETWEEN 1980 AND 2100);

ALTER TABLE public.tracked_exam_dates
  ADD CONSTRAINT chk_source_when_not_expected CHECK (status = 'expected' OR source IS NOT NULL),
  ADD CONSTRAINT chk_date_when_confirmed CHECK (status NOT IN ('confirmed','revised') OR date_value IS NOT NULL);

-- Row level security: defense in depth only. The Express API connects
-- directly as the table owner; PostgREST roles must have no access.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dpdp_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidate_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracked_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracked_exam_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.syllabus_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.users FROM anon, authenticated, PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.dpdp_consents FROM anon, authenticated, PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.candidate_profiles FROM anon, authenticated, PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.tracked_exams FROM anon, authenticated, PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.tracked_exam_dates FROM anon, authenticated, PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.syllabus_items FROM anon, authenticated, PUBLIC;

-- Revoke default privileges so future objects are not exposed.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

-- Prisma's bookkeeping table lives in public and must satisfy the same checks.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public._prisma_migrations ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public._prisma_migrations FROM anon, authenticated';
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public._prisma_migrations FROM PUBLIC';
  END IF;
END
$$;
