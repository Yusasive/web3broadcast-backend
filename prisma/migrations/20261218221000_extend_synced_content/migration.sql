-- AlterEnum
ALTER TYPE "ExternalFeedArticleStatus" ADD VALUE IF NOT EXISTS 'PREVIEWED';
ALTER TYPE "ExternalFeedArticleStatus" ADD VALUE IF NOT EXISTS 'ERROR';

-- AlterTable
ALTER TABLE "external_feed_articles"
  ADD COLUMN "content_type" TEXT NOT NULL DEFAULT 'ARTICLES_NEWS',
  ADD COLUMN "mapped_fields" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "is_duplicate" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "validation_errors" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "ignore_reason" TEXT,
  ADD COLUMN "previewed_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "external_feed_articles_content_type_status_idx" ON "external_feed_articles"("content_type", "status");
