-- CreateEnum
CREATE TYPE "eligibility_result_status" AS ENUM ('eligible', 'not_eligible', 'cannot_determine');

-- CreateTable
CREATE TABLE "eligibility_rule_versions" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "cutoff_date" DATE,
    "min_age_years" SMALLINT,
    "max_age_years" SMALLINT,
    "age_relaxations" JSONB,
    "education" JSONB,
    "published_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eligibility_rule_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "eligibility_rule_versions_version_number_check"
      CHECK ("version_number" >= 1),
    CONSTRAINT "eligibility_rule_versions_age_range_check"
      CHECK (
        ("min_age_years" IS NULL OR ("min_age_years" >= 0 AND "min_age_years" <= 120))
        AND ("max_age_years" IS NULL OR ("max_age_years" >= 0 AND "max_age_years" <= 120))
        AND ("min_age_years" IS NULL OR "max_age_years" IS NULL OR "min_age_years" <= "max_age_years")
      )
);

-- CreateTable
CREATE TABLE "eligibility_evaluations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "rule_version_id" UUID,
    "result_status" "eligibility_result_status" NOT NULL,
    "deciding_rule" VARCHAR(80) NOT NULL,
    "reasons" JSONB NOT NULL,
    "evaluated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eligibility_evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "eligibility_rule_versions_notification_id_version_number_key"
  ON "eligibility_rule_versions"("notification_id", "version_number");

-- CreateIndex
CREATE INDEX "eligibility_rule_versions_notification_id_version_number_idx"
  ON "eligibility_rule_versions"("notification_id", "version_number");

-- CreateIndex
CREATE INDEX "eligibility_evaluations_user_id_notification_id_evaluated_at_idx"
  ON "eligibility_evaluations"("user_id", "notification_id", "evaluated_at");

-- CreateIndex
CREATE INDEX "eligibility_evaluations_rule_version_id_idx"
  ON "eligibility_evaluations"("rule_version_id");

-- AddForeignKey
ALTER TABLE "eligibility_rule_versions"
  ADD CONSTRAINT "eligibility_rule_versions_notification_id_fkey"
  FOREIGN KEY ("notification_id") REFERENCES "notifications"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_rule_versions"
  ADD CONSTRAINT "eligibility_rule_versions_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_evaluations"
  ADD CONSTRAINT "eligibility_evaluations_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_evaluations"
  ADD CONSTRAINT "eligibility_evaluations_notification_id_fkey"
  FOREIGN KEY ("notification_id") REFERENCES "notifications"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_evaluations"
  ADD CONSTRAINT "eligibility_evaluations_rule_version_id_fkey"
  FOREIGN KEY ("rule_version_id") REFERENCES "eligibility_rule_versions"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Published rule versions are immutable: only new versions may be inserted.
CREATE OR REPLACE FUNCTION "prevent_eligibility_rule_version_update"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Eligibility rule versions are immutable once published';
END;
$$;

CREATE TRIGGER "eligibility_rule_versions_immutable"
  BEFORE UPDATE ON "eligibility_rule_versions"
  FOR EACH ROW
  EXECUTE FUNCTION "prevent_eligibility_rule_version_update"();

-- RLS, revokes, and default privileges for every Phase 3 table
ALTER TABLE "eligibility_rule_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "eligibility_evaluations" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  REVOKE ALL ON TABLE
    "eligibility_rule_versions",
    "eligibility_evaluations"
  FROM PUBLIC;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE
      "eligibility_rule_versions",
      "eligibility_evaluations"
    FROM anon;

    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE
      "eligibility_rule_versions",
      "eligibility_evaluations"
    FROM authenticated;

    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM authenticated';
  END IF;

  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC';
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC';
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC';
END $$;
