-- Add PENDING_REVIEW value to PostStatus enum
ALTER TYPE "PostStatus" ADD VALUE IF NOT EXISTS 'PENDING_REVIEW';

-- CreateEnum
CREATE TYPE "ArticleVisibility" AS ENUM ('PUBLIC', 'UNLISTED', 'PRIVATE');

-- AlterTable
ALTER TABLE "articles" ADD COLUMN "source" TEXT;
ALTER TABLE "articles" ADD COLUMN "visibility" "ArticleVisibility" NOT NULL DEFAULT 'PUBLIC';
ALTER TABLE "articles" ADD COLUMN "allow_comment_links" BOOLEAN NOT NULL DEFAULT false;
