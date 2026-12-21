-- 1. Remove users.email (Supabase auth.users is the source of truth for email)
DROP INDEX IF EXISTS "users_email_key";
ALTER TABLE "users" DROP COLUMN IF EXISTS "email";

-- 2. Exams uniqueness
CREATE UNIQUE INDEX "exams_organisation_id_name_key" ON "exams"("organisation_id", "name");

-- 3. Notifications: move verification to NotificationRevision, add uniqueness & current-revision integrity
ALTER TABLE "notifications"
  DROP COLUMN IF EXISTS "is_verified",
  DROP COLUMN IF EXISTS "verified_by",
  DROP COLUMN IF EXISTS "verified_at";

CREATE UNIQUE INDEX "notifications_exam_id_title_key" ON "notifications"("exam_id", "title");
CREATE UNIQUE INDEX "notifications_exam_id_advt_number_key" ON "notifications"("exam_id", "advt_number")
  WHERE "advt_number" IS NOT NULL;

-- 4. NotificationRevisions: UUID admin refs, evidence fields, and integrity checks
ALTER TABLE "notification_revisions"
  DROP COLUMN IF EXISTS "created_by",
  DROP COLUMN IF EXISTS "verified_by",
  ADD COLUMN "created_by_id" UUID NOT NULL,
  ADD COLUMN "verified_by_id" UUID,
  ADD COLUMN "evidence_document_id" UUID,
  ADD COLUMN "evidence_page" INTEGER,
  ADD COLUMN "evidence_quote" VARCHAR(1000);

ALTER TABLE "notification_revisions"
  ADD CONSTRAINT "notification_revisions_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "notification_revisions_verified_by_id_fkey"
    FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "notification_revisions_evidence_document_id_fkey"
    FOREIGN KEY ("evidence_document_id") REFERENCES "source_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "notification_revisions_revision_number_check"
    CHECK ("revision_number" >= 1),
  ADD CONSTRAINT "notification_revisions_vacancies_check"
    CHECK ("vacancies" IS NULL OR "vacancies" >= 0),
  ADD CONSTRAINT "notification_revisions_evidence_page_check"
    CHECK ("evidence_page" IS NULL OR "evidence_page" >= 1),
  ADD CONSTRAINT "notification_revisions_verification_consistent_check"
    CHECK (
      ("is_verified" = false AND "verified_by_id" IS NULL AND "verified_at" IS NULL)
      OR ("is_verified" = true AND "verified_by_id" IS NOT NULL AND "verified_at" IS NOT NULL)
    );

-- Current revision on Notification must exist in notification_revisions (deferrable for atomic creation)
ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_current_revision_fkey"
    FOREIGN KEY ("id", "current_revision_number")
    REFERENCES "notification_revisions"("notification_id", "revision_number")
    ON DELETE RESTRICT ON UPDATE CASCADE
    DEFERRABLE INITIALLY DEFERRED;

-- 5. SourceDocuments: add storage_path and document_type check
ALTER TABLE "source_documents"
  ADD COLUMN "storage_path" VARCHAR(500);

ALTER TABLE "source_documents"
  ADD CONSTRAINT "source_documents_document_type_check"
    CHECK ("document_type" IN ('pdf', 'webpage', 'corrigendum'));

-- 6. RecruitmentDates: drop is_estimate, UUID verified_by_id, evidence fields, one date per type per revision
ALTER TABLE "recruitment_dates"
  DROP COLUMN IF EXISTS "is_estimate",
  DROP COLUMN IF EXISTS "verified_by",
  ADD COLUMN "verified_by_id" UUID,
  ADD COLUMN "evidence_page" INTEGER,
  ADD COLUMN "evidence_quote" VARCHAR(1000);

CREATE UNIQUE INDEX "recruitment_dates_notification_id_revision_number_date_type_key"
  ON "recruitment_dates"("notification_id", "revision_number", "date_type");

ALTER TABLE "recruitment_dates"
  ADD CONSTRAINT "recruitment_dates_revision_fkey"
    FOREIGN KEY ("notification_id", "revision_number")
    REFERENCES "notification_revisions"("notification_id", "revision_number")
    ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "recruitment_dates_verified_by_id_fkey"
    FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "recruitment_dates_evidence_page_check"
    CHECK ("evidence_page" IS NULL OR "evidence_page" >= 1),
  ADD CONSTRAINT "recruitment_dates_verification_consistent_check"
    CHECK (
      ("verified_by_id" IS NULL AND "verified_at" IS NULL)
      OR ("verified_by_id" IS NOT NULL AND "verified_at" IS NOT NULL)
    );

-- 7. AuditLogs: actor_id as UUID FK to users(id)
ALTER TABLE "audit_logs"
  DROP COLUMN IF EXISTS "actor_id",
  ADD COLUMN "actor_id" UUID NOT NULL;

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 8. RLS, revokes, and default privileges for every Phase 2 table
ALTER TABLE "organisations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exams" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_revisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "source_documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recruitment_dates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  REVOKE ALL ON TABLE
    "organisations",
    "exams",
    "notifications",
    "notification_revisions",
    "source_documents",
    "recruitment_dates",
    "audit_logs"
  FROM PUBLIC;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE
      "organisations",
      "exams",
      "notifications",
      "notification_revisions",
      "source_documents",
      "recruitment_dates",
      "audit_logs"
    FROM anon;

    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE
      "organisations",
      "exams",
      "notifications",
      "notification_revisions",
      "source_documents",
      "recruitment_dates",
      "audit_logs"
    FROM authenticated;

    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM authenticated';
  END IF;

  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC';
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC';
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC';
END $$;
