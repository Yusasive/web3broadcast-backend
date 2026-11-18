-- CreateEnum
CREATE TYPE "AirdropDistribution" AS ENUM ('EQUAL_SPLIT', 'MANUAL_BATCH', 'FIRST_COME_FIRST_SERVED', 'LOTTERY');

-- CreateEnum
CREATE TYPE "AirdropTaskType" AS ENUM ('CONNECT_WALLET', 'FOLLOW_TWITTER', 'JOIN_DISCORD', 'RETWEET', 'HOLD_TOKEN', 'SUBSCRIBE_NEWSLETTER', 'COMPLETE_KYC', 'JOIN_TELEGRAM', 'CUSTOM');

-- CreateEnum
CREATE TYPE "AirdropParticipantStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- AlterTable
ALTER TABLE "airdrops" ADD COLUMN "campaign_number" SERIAL NOT NULL,
ADD COLUMN "category" TEXT,
ADD COLUMN "icon" TEXT,
ADD COLUMN "distribution_method" "AirdropDistribution" NOT NULL DEFAULT 'EQUAL_SPLIT',
ADD COLUMN "min_entries" INTEGER,
ADD COLUMN "one_entry_per_wallet" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "require_kyc" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "geo_restricted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "restricted_regions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "show_participant_count" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "allow_participant_messaging" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "send_launch_notification" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "auto_close_when_full" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "featured_requested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "paused_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "airdrop_tasks" ADD COLUMN "type" "AirdropTaskType" NOT NULL DEFAULT 'CUSTOM',
ADD COLUMN "is_required" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "airdrop_participants" ADD COLUMN "status" "AirdropParticipantStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "verified_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE UNIQUE INDEX "airdrops_campaign_number_key" ON "airdrops"("campaign_number");

-- CreateIndex
CREATE INDEX "airdrop_participants_airdrop_id_status_idx" ON "airdrop_participants"("airdrop_id", "status");

-- Existing participants were accepted under the old flow
UPDATE "airdrop_participants" SET "status" = 'VERIFIED', "verified_at" = "created_at";
