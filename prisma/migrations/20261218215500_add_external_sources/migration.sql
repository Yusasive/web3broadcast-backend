-- CreateEnum
CREATE TYPE "ExternalSourceStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ERROR');
CREATE TYPE "ExternalFeedArticleStatus" AS ENUM ('PENDING', 'IMPORTED', 'SKIPPED');
CREATE TYPE "ExternalSyncLogStatus" AS ENUM ('SUCCESS', 'WARNING', 'ERROR', 'PAUSED');

-- CreateTable
CREATE TABLE "external_sources" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "domain" TEXT NOT NULL,
  "feed_url" TEXT NOT NULL,
  "logo_url" TEXT,
  "status" "ExternalSourceStatus" NOT NULL DEFAULT 'ACTIVE',
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "sync_frequency_minutes" INTEGER NOT NULL DEFAULT 30,
  "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "auto_import" BOOLEAN NOT NULL DEFAULT true,
  "total_count" INTEGER NOT NULL DEFAULT 0,
  "imported_count" INTEGER NOT NULL DEFAULT 0,
  "skipped_count" INTEGER NOT NULL DEFAULT 0,
  "error_count" INTEGER NOT NULL DEFAULT 0,
  "last_sync_at" TIMESTAMPTZ(6),
  "last_error" TEXT,
  "paused_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "external_sources_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "external_feed_articles" (
  "id" UUID NOT NULL,
  "source_id" UUID NOT NULL,
  "external_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT,
  "external_url" TEXT NOT NULL,
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "status" "ExternalFeedArticleStatus" NOT NULL DEFAULT 'PENDING',
  "article_id" UUID,
  "article_slug" TEXT,
  "published_at" TIMESTAMPTZ(6),
  "imported_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "external_feed_articles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "external_feed_sync_logs" (
  "id" UUID NOT NULL,
  "source_id" UUID NOT NULL,
  "status" "ExternalSyncLogStatus" NOT NULL,
  "imported_count" INTEGER NOT NULL DEFAULT 0,
  "skipped_count" INTEGER NOT NULL DEFAULT 0,
  "error_count" INTEGER NOT NULL DEFAULT 0,
  "message" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "external_feed_sync_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "external_feed_settings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "default_sync_frequency_minutes" INTEGER NOT NULL DEFAULT 15,
  "auto_import_mode" BOOLEAN NOT NULL DEFAULT true,
  "content_review_required" BOOLEAN NOT NULL DEFAULT false,
  "duplicate_detection" BOOLEAN NOT NULL DEFAULT true,
  "language_filter_english_only" BOOLEAN NOT NULL DEFAULT true,
  "auto_tagging" BOOLEAN NOT NULL DEFAULT false,
  "sync_failure_alerts" BOOLEAN NOT NULL DEFAULT false,
  "article_retention_days" INTEGER NOT NULL DEFAULT 7,
  "updated_by_id" UUID,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "external_feed_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "external_sources_feed_url_key" ON "external_sources"("feed_url");
CREATE INDEX "external_sources_status_idx" ON "external_sources"("status");
CREATE UNIQUE INDEX "external_feed_articles_source_id_external_id_key" ON "external_feed_articles"("source_id", "external_id");
CREATE INDEX "external_feed_articles_status_created_at_idx" ON "external_feed_articles"("status", "created_at" DESC);
CREATE INDEX "external_feed_articles_source_id_status_idx" ON "external_feed_articles"("source_id", "status");
CREATE INDEX "external_feed_sync_logs_source_id_created_at_idx" ON "external_feed_sync_logs"("source_id", "created_at" DESC);
CREATE INDEX "external_feed_sync_logs_created_at_idx" ON "external_feed_sync_logs"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "external_feed_articles"
  ADD CONSTRAINT "external_feed_articles_source_id_fkey"
  FOREIGN KEY ("source_id") REFERENCES "external_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "external_feed_sync_logs"
  ADD CONSTRAINT "external_feed_sync_logs_source_id_fkey"
  FOREIGN KEY ("source_id") REFERENCES "external_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
