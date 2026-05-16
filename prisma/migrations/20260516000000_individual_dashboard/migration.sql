-- CreateEnum
CREATE TYPE "ApplicationStage" AS ENUM ('APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'DECISION');

-- CreateEnum
CREATE TYPE "SavedItemType" AS ENUM ('JOB', 'AIRDROP', 'RESEARCH');

-- CreateEnum
CREATE TYPE "Theme" AS ENUM ('DARK', 'LIGHT');

-- AlterTable: user_profiles — add username (unique) and location
ALTER TABLE "user_profiles"
  ADD COLUMN "username" TEXT,
  ADD COLUMN "location" TEXT;

CREATE UNIQUE INDEX "user_profiles_username_key" ON "user_profiles"("username");

-- AlterTable: oauth_accounts — add username, scope, and unique(user_id, provider)
ALTER TABLE "oauth_accounts"
  ADD COLUMN "username" TEXT,
  ADD COLUMN "scope" TEXT;

CREATE UNIQUE INDEX "oauth_accounts_user_id_provider_key" ON "oauth_accounts"("user_id", "provider");

-- AlterTable: job_applications — add stage tracking and withdrawal columns
ALTER TABLE "job_applications"
  ADD COLUMN "current_stage" "ApplicationStage" NOT NULL DEFAULT 'APPLIED',
  ADD COLUMN "interview_date" TIMESTAMPTZ,
  ADD COLUMN "interview_location" TEXT,
  ADD COLUMN "withdrawn_at" TIMESTAMPTZ,
  ADD COLUMN "withdrawal_reason" TEXT;

-- AlterTable: ambassador_applications — add withdrawal columns
ALTER TABLE "ambassador_applications"
  ADD COLUMN "withdrawn_at" TIMESTAMPTZ,
  ADD COLUMN "withdrawal_reason" TEXT;

-- CreateTable: saved_items
CREATE TABLE "saved_items" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "item_type" "SavedItemType" NOT NULL,
  "item_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "saved_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "saved_items_user_id_item_type_item_id_key" ON "saved_items"("user_id", "item_type", "item_id");
CREATE INDEX "saved_items_user_id_item_type_idx" ON "saved_items"("user_id", "item_type");

ALTER TABLE "saved_items"
  ADD CONSTRAINT "saved_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: user_settings
CREATE TABLE "user_settings" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "language" TEXT NOT NULL DEFAULT 'en',
  "theme" "Theme" NOT NULL DEFAULT 'DARK',
  "login_alerts" BOOLEAN NOT NULL DEFAULT false,
  "public_profile" BOOLEAN NOT NULL DEFAULT true,
  "show_activity_history" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_settings_user_id_key" ON "user_settings"("user_id");

ALTER TABLE "user_settings"
  ADD CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: wallet_connections
CREATE TABLE "wallet_connections" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "wallet_address" TEXT NOT NULL,
  "wallet_type" TEXT NOT NULL DEFAULT 'METAMASK',
  "chain_id" INTEGER,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "connected_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "wallet_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "wallet_connections_user_id_wallet_address_key" ON "wallet_connections"("user_id", "wallet_address");
CREATE INDEX "wallet_connections_user_id_idx" ON "wallet_connections"("user_id");

ALTER TABLE "wallet_connections"
  ADD CONSTRAINT "wallet_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: interview_reschedules
CREATE TABLE "interview_reschedules" (
  "id" UUID NOT NULL,
  "application_id" UUID NOT NULL,
  "requested_date" TIMESTAMPTZ NOT NULL,
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "interview_reschedules_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "interview_reschedules_application_id_idx" ON "interview_reschedules"("application_id");

ALTER TABLE "interview_reschedules"
  ADD CONSTRAINT "interview_reschedules_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: message_drafts
CREATE TABLE "message_drafts" (
  "id" UUID NOT NULL,
  "sender_id" UUID NOT NULL,
  "context_type" TEXT,
  "context_id" UUID,
  "recipient_id" UUID,
  "subject" TEXT,
  "category" TEXT,
  "body" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ,

  CONSTRAINT "message_drafts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "message_drafts_sender_id_deleted_at_idx" ON "message_drafts"("sender_id", "deleted_at");

ALTER TABLE "message_drafts"
  ADD CONSTRAINT "message_drafts_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
