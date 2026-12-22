-- CreateEnum
CREATE TYPE "reminder_status" AS ENUM ('pending', 'sending', 'sent', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "reminder_delivery_channel" AS ENUM ('email');

-- CreateEnum
CREATE TYPE "reminder_delivery_status" AS ENUM ('sent', 'failed');

-- CreateTable
CREATE TABLE "reminder_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "recipient_email" VARCHAR(320) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_subscriptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reminder_subscriptions_email_check"
      CHECK (char_length(btrim("recipient_email")) > 0)
);

-- CreateTable
CREATE TABLE "reminders" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "deadline_date" DATE NOT NULL,
    "date_status" "date_status" NOT NULL,
    "interval_days" SMALLINT NOT NULL,
    "scheduled_for" DATE NOT NULL,
    "status" "reminder_status" NOT NULL DEFAULT 'pending',
    "sent_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "failure_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reminders_interval_days_check"
      CHECK ("interval_days" IN (1, 3, 7)),
    CONSTRAINT "reminders_schedule_order_check"
      CHECK ("scheduled_for" < "deadline_date"),
    CONSTRAINT "reminders_sent_consistency_check"
      CHECK ("status" <> 'sent' OR "sent_at" IS NOT NULL),
    CONSTRAINT "reminders_cancelled_consistency_check"
      CHECK ("status" <> 'cancelled' OR "cancelled_at" IS NOT NULL),
    CONSTRAINT "reminders_failed_consistency_check"
      CHECK ("status" <> 'failed' OR "failure_reason" IS NOT NULL)
);

-- CreateTable
CREATE TABLE "reminder_deliveries" (
    "id" UUID NOT NULL,
    "reminder_id" UUID NOT NULL,
    "channel" "reminder_delivery_channel" NOT NULL DEFAULT 'email',
    "status" "reminder_delivery_status" NOT NULL,
    "provider_message_id" VARCHAR(200),
    "error_message" VARCHAR(500),
    "attempted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reminder_deliveries_error_check"
      CHECK ("status" <> 'failed' OR "error_message" IS NOT NULL)
);

-- CreateIndex
CREATE UNIQUE INDEX "reminder_subscriptions_user_exam_key"
  ON "reminder_subscriptions"("user_id", "exam_id");

-- CreateIndex
CREATE INDEX "reminder_subscriptions_exam_id_enabled_idx"
  ON "reminder_subscriptions"("exam_id", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "reminders_user_notification_deadline_interval_key"
  ON "reminders"("user_id", "notification_id", "deadline_date", "interval_days");

-- CreateIndex
CREATE INDEX "reminders_subscription_id_idx"
  ON "reminders"("subscription_id");

-- CreateIndex
CREATE INDEX "reminders_notification_id_idx"
  ON "reminders"("notification_id");

-- CreateIndex
CREATE INDEX "reminders_status_scheduled_for_idx"
  ON "reminders"("status", "scheduled_for");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_deliveries_reminder_channel_key"
  ON "reminder_deliveries"("reminder_id", "channel");

-- CreateIndex
CREATE INDEX "reminder_deliveries_attempted_at_idx"
  ON "reminder_deliveries"("attempted_at");

-- AddForeignKey
ALTER TABLE "reminder_subscriptions"
  ADD CONSTRAINT "reminder_subscriptions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_subscriptions"
  ADD CONSTRAINT "reminder_subscriptions_exam_id_fkey"
  FOREIGN KEY ("exam_id") REFERENCES "exams"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders"
  ADD CONSTRAINT "reminders_subscription_id_fkey"
  FOREIGN KEY ("subscription_id") REFERENCES "reminder_subscriptions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders"
  ADD CONSTRAINT "reminders_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders"
  ADD CONSTRAINT "reminders_exam_id_fkey"
  FOREIGN KEY ("exam_id") REFERENCES "exams"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders"
  ADD CONSTRAINT "reminders_notification_id_fkey"
  FOREIGN KEY ("notification_id") REFERENCES "notifications"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_deliveries"
  ADD CONSTRAINT "reminder_deliveries_reminder_id_fkey"
  FOREIGN KEY ("reminder_id") REFERENCES "reminders"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS, revokes, and default privileges for every Phase 4 table
ALTER TABLE "reminder_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminder_deliveries" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  REVOKE ALL ON TABLE
    "reminder_subscriptions",
    "reminders",
    "reminder_deliveries"
  FROM PUBLIC;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE
      "reminder_subscriptions",
      "reminders",
      "reminder_deliveries"
    FROM anon;

    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE
      "reminder_subscriptions",
      "reminders",
      "reminder_deliveries"
    FROM authenticated;

    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM authenticated';
  END IF;

  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC';
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC';
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC';
END $$;
