-- CreateEnum
CREATE TYPE "AccountRecoveryStatus" AS ENUM (
  'REQUEST_RECEIVED',
  'AWAITING_ANSWERS',
  'ANSWERS_SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED'
);

-- CreateTable
CREATE TABLE "account_recovery_config" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "answer_deadline_days" INTEGER NOT NULL DEFAULT 7,
  "min_score_to_approve" INTEGER NOT NULL DEFAULT 60,
  "questions" JSONB NOT NULL DEFAULT '[]',
  "updated_by_id" UUID,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "account_recovery_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_recovery_requests" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "status" "AccountRecoveryStatus" NOT NULL DEFAULT 'REQUEST_RECEIVED',
  "token" TEXT NOT NULL,
  "questions_snapshot" JSONB NOT NULL DEFAULT '[]',
  "answers" JSONB NOT NULL DEFAULT '[]',
  "overall_score" INTEGER,
  "risk_level" TEXT,
  "admin_notes" TEXT,
  "conditions_of_reinstatement" TEXT,
  "reject_reason" TEXT,
  "timeline" JSONB NOT NULL DEFAULT '[]',
  "questionnaire_sent_at" TIMESTAMPTZ(6),
  "answer_deadline_at" TIMESTAMPTZ(6),
  "answers_submitted_at" TIMESTAMPTZ(6),
  "last_reminder_sent_at" TIMESTAMPTZ(6),
  "reviewed_by_id" UUID,
  "decided_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "account_recovery_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_recovery_requests_token_key" ON "account_recovery_requests"("token");
CREATE INDEX "account_recovery_requests_user_id_idx" ON "account_recovery_requests"("user_id");
CREATE INDEX "account_recovery_requests_status_idx" ON "account_recovery_requests"("status");
CREATE INDEX "account_recovery_requests_created_at_idx" ON "account_recovery_requests"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "account_recovery_requests"
  ADD CONSTRAINT "account_recovery_requests_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
