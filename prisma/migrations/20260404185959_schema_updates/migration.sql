/*
  Warnings:

  - The `status` column on the `job_posts` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `can_post_articles` on the `users` table. All the data in the column will be lost.
  - You are about to drop the column `can_post_news` on the `users` table. All the data in the column will be lost.
  - You are about to drop the `event_attendees` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `event_media` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `events` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `news` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "PostStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "CreationType" AS ENUM ('ARTICLE', 'AIRDROP', 'AMBASSADOR', 'JOB', 'PROJECT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ArticleType" ADD VALUE 'TOKENOMICS';
ALTER TYPE "ArticleType" ADD VALUE 'TECHNOLOGY';
ALTER TYPE "ArticleType" ADD VALUE 'COMMUNITY';
ALTER TYPE "ArticleType" ADD VALUE 'ANNOUNCEMENT';
ALTER TYPE "ArticleType" ADD VALUE 'TUTORIAL';
ALTER TYPE "ArticleType" ADD VALUE 'EVENT';

-- DropForeignKey
ALTER TABLE "event_attendees" DROP CONSTRAINT "event_attendees_event_id_fkey";

-- DropForeignKey
ALTER TABLE "event_media" DROP CONSTRAINT "event_media_event_id_fkey";

-- DropForeignKey
ALTER TABLE "events" DROP CONSTRAINT "events_owner_id_fkey";

-- DropForeignKey
ALTER TABLE "news" DROP CONSTRAINT "news_author_id_fkey";

-- DropForeignKey
ALTER TABLE "news" DROP CONSTRAINT "news_category_id_fkey";

-- AlterTable
ALTER TABLE "airdrops" ADD COLUMN     "max_participants" INTEGER,
ADD COLUMN     "per_participant_cap" DECIMAL(20,8),
ADD COLUMN     "published_at" TIMESTAMPTZ(6),
ADD COLUMN     "require_social_follow" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "require_wallet_address" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "scheduled_at" TIMESTAMPTZ(6),
ADD COLUMN     "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "total_supply" DECIMAL(20,8);

-- AlterTable
ALTER TABLE "ambassador_programs" ADD COLUMN     "application_deadline" TIMESTAMPTZ(6),
ADD COLUMN     "open_spots" INTEGER,
ADD COLUMN     "perks_and_benefits" TEXT,
ADD COLUMN     "published_at" TIMESTAMPTZ(6),
ADD COLUMN     "region_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "require_application_letter" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "required_skills" TEXT,
ADD COLUMN     "scheduled_at" TIMESTAMPTZ(6),
ADD COLUMN     "status" "PostStatus" NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "articles" ADD COLUMN     "moderate_before_publish" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "scheduled_at" TIMESTAMPTZ(6),
ADD COLUMN     "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "summary" TEXT;

-- AlterTable
ALTER TABLE "job_posts" ADD COLUMN     "accept_internal_messages" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "candidate_location" TEXT,
ADD COLUMN     "department" TEXT,
ADD COLUMN     "job_levels" TEXT,
ADD COLUMN     "required_skills" TEXT,
ADD COLUMN     "salary_range" TEXT,
ADD COLUMN     "scheduled_at" TIMESTAMPTZ(6),
DROP COLUMN "status",
ADD COLUMN     "status" "PostStatus" NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "announcement_link" TEXT,
ADD COLUMN     "contact_address" TEXT,
ADD COLUMN     "funding_date" TIMESTAMPTZ(6),
ADD COLUMN     "funding_round" TEXT,
ADD COLUMN     "funds_allocated" TEXT,
ADD COLUMN     "investors" TEXT,
ADD COLUMN     "launch_date" TIMESTAMPTZ(6),
ADD COLUMN     "published_at" TIMESTAMPTZ(6),
ADD COLUMN     "scheduled_at" TIMESTAMPTZ(6),
ADD COLUMN     "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "tagline" TEXT,
ADD COLUMN     "total_raised" DECIMAL(20,8);

-- AlterTable
ALTER TABLE "users" DROP COLUMN "can_post_articles",
DROP COLUMN "can_post_news",
ADD COLUMN     "creations" "CreationType"[] DEFAULT ARRAY[]::"CreationType"[];

-- DropTable
DROP TABLE "event_attendees";

-- DropTable
DROP TABLE "event_media";

-- DropTable
DROP TABLE "events";

-- DropTable
DROP TABLE "news";

-- DropEnum
DROP TYPE "JobStatus";

-- CreateIndex
CREATE INDEX "job_posts_status_idx" ON "job_posts"("status");
