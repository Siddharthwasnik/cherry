-- CreateTable
CREATE TABLE "organisations" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "short_name" VARCHAR(40),
    "website" VARCHAR(500),
    "category" VARCHAR(60),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organisations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exams" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "exams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "advt_number" VARCHAR(80),
    "current_revision_number" INTEGER NOT NULL DEFAULT 1,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "verified_by" VARCHAR(120),
    "verified_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_revisions" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "advt_number" VARCHAR(80),
    "vacancies" INTEGER,
    "summary" VARCHAR(4000),
    "rules_summary" VARCHAR(4000),
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "verified_by" VARCHAR(120),
    "verified_at" TIMESTAMPTZ(3),
    "created_by" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_documents" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "source_url" VARCHAR(1000) NOT NULL,
    "document_type" VARCHAR(40) NOT NULL,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checksum_sha256" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recruitment_dates" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL DEFAULT 1,
    "label" VARCHAR(100) NOT NULL,
    "date_type" "exam_date_type" NOT NULL,
    "date_value" DATE,
    "status" "date_status" NOT NULL DEFAULT 'expected',
    "is_estimate" BOOLEAN NOT NULL DEFAULT true,
    "source" VARCHAR(500),
    "source_document_id" UUID,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified_by" VARCHAR(120),
    "verified_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recruitment_dates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" VARCHAR(120) NOT NULL,
    "entity_type" VARCHAR(60) NOT NULL,
    "entity_id" VARCHAR(120) NOT NULL,
    "action" VARCHAR(40) NOT NULL,
    "before_json" JSONB,
    "after_json" JSONB,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organisations_name_key" ON "organisations"("name");

-- CreateIndex
CREATE UNIQUE INDEX "exams_slug_key" ON "exams"("slug");

-- CreateIndex
CREATE INDEX "exams_organisation_id_idx" ON "exams"("organisation_id");

-- CreateIndex
CREATE INDEX "notifications_exam_id_idx" ON "notifications"("exam_id");

-- CreateIndex
CREATE INDEX "notification_revisions_notification_id_revision_number_idx" ON "notification_revisions"("notification_id", "revision_number");

-- CreateIndex
CREATE UNIQUE INDEX "notification_revisions_notification_id_revision_number_key" ON "notification_revisions"("notification_id", "revision_number");

-- CreateIndex
CREATE INDEX "source_documents_notification_id_idx" ON "source_documents"("notification_id");

-- CreateIndex
CREATE INDEX "recruitment_dates_notification_id_revision_number_idx" ON "recruitment_dates"("notification_id", "revision_number");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_occurred_at_idx" ON "audit_logs"("occurred_at");

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_revisions" ADD CONSTRAINT "notification_revisions_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_documents" ADD CONSTRAINT "source_documents_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruitment_dates" ADD CONSTRAINT "recruitment_dates_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruitment_dates" ADD CONSTRAINT "recruitment_dates_source_document_id_fkey" FOREIGN KEY ("source_document_id") REFERENCES "source_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "recruitment_dates"
  ADD CONSTRAINT "recruitment_dates_source_required_check"
  CHECK ("status" = 'expected' OR "source" IS NOT NULL OR "source_document_id" IS NOT NULL);

ALTER TABLE "recruitment_dates"
  ADD CONSTRAINT "recruitment_dates_value_required_check"
  CHECK ("status" NOT IN ('confirmed', 'revised') OR "date_value" IS NOT NULL);

-- RLS & Least-Privilege Grants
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
  END IF;
END $$;
