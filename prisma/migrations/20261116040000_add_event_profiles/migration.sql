-- CreateEnum
CREATE TYPE "EventKind" AS ENUM ('AMA', 'WORKSHOP', 'CONFERENCE', 'HACKATHON', 'NETWORKING', 'VIRTUAL');

-- CreateEnum
CREATE TYPE "EventFormat" AS ENUM ('VIRTUAL', 'HYBRID', 'IN_PERSON', 'TWITTER_SPACES');

-- CreateEnum
CREATE TYPE "EventTicketType" AS ENUM ('FREE', 'PAID', 'NFT_GATED', 'TOKEN_GATED');

-- CreateEnum
CREATE TYPE "EventRegistrationStatus" AS ENUM ('CONFIRMED', 'PENDING', 'WAITLISTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "event_profiles" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "event_kind" "EventKind",
    "format" "EventFormat",
    "icon" TEXT,
    "end_at" TIMESTAMPTZ(6),
    "timezone" TEXT,
    "multi_day" BOOLEAN NOT NULL DEFAULT false,
    "platform" TEXT,
    "stream_url" TEXT,
    "registration_url" TEXT,
    "venue_address" TEXT,
    "agenda" JSONB NOT NULL DEFAULT '[]',
    "speakers" JSONB NOT NULL DEFAULT '[]',
    "waitlist_limit" INTEGER,
    "min_age" INTEGER,
    "enable_waitlist" BOOLEAN NOT NULL DEFAULT false,
    "require_approval" BOOLEAN NOT NULL DEFAULT false,
    "perks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_public" BOOLEAN NOT NULL DEFAULT true,
    "show_attendee_count" BOOLEAN NOT NULL DEFAULT true,
    "enable_direct_messaging" BOOLEAN NOT NULL DEFAULT true,
    "send_registration_confirmation" BOOLEAN NOT NULL DEFAULT true,
    "send_reminder_24h" BOOLEAN NOT NULL DEFAULT true,
    "record_and_share_replay" BOOLEAN NOT NULL DEFAULT false,
    "require_wallet" BOOLEAN NOT NULL DEFAULT false,
    "internal_notes" TEXT,
    "reminder_sent_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "event_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_ticket_tiers" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "type" "EventTicketType" NOT NULL DEFAULT 'FREE',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "quantity" INTEGER,
    "price" DECIMAL(20,8),
    "currency" TEXT,
    "gate_contract" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "event_ticket_tiers_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "event_registrations" ADD COLUMN "status" "EventRegistrationStatus" NOT NULL DEFAULT 'CONFIRMED',
ADD COLUMN "tier_id" UUID,
ADD COLUMN "wallet_address" TEXT,
ADD COLUMN "checked_in_at" TIMESTAMPTZ(6),
ADD COLUMN "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "event_profiles_article_id_key" ON "event_profiles"("article_id");

-- CreateIndex
CREATE INDEX "event_ticket_tiers_article_id_idx" ON "event_ticket_tiers"("article_id");

-- CreateIndex
CREATE INDEX "event_registrations_article_id_status_idx" ON "event_registrations"("article_id", "status");

-- AddForeignKey
ALTER TABLE "event_profiles" ADD CONSTRAINT "event_profiles_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_ticket_tiers" ADD CONSTRAINT "event_ticket_tiers_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_tier_id_fkey" FOREIGN KEY ("tier_id") REFERENCES "event_ticket_tiers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
