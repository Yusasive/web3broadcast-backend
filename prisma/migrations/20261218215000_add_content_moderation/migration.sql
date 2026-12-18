-- AlterTable
ALTER TABLE "articles"
  ADD COLUMN "hidden_at" TIMESTAMPTZ(6),
  ADD COLUMN "hidden_reason" TEXT,
  ADD COLUMN "hidden_internal_note" TEXT,
  ADD COLUMN "hidden_by_id" UUID;

-- CreateTable
CREATE TABLE "content_reports" (
  "id" UUID NOT NULL,
  "article_id" UUID NOT NULL,
  "reporter_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "details" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "resolved_by_id" UUID,
  "resolved_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "content_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "author_warnings" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "article_id" UUID,
  "issued_by_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "author_warnings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_moderation_config" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "auto_moderation_rules" JSONB NOT NULL DEFAULT '{}',
  "content_policy" JSONB NOT NULL DEFAULT '[]',
  "updated_by_id" UUID,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "content_moderation_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "content_reports_article_id_status_idx" ON "content_reports"("article_id", "status");
CREATE INDEX "content_reports_reporter_id_idx" ON "content_reports"("reporter_id");
CREATE INDEX "content_reports_created_at_idx" ON "content_reports"("created_at" DESC);
CREATE INDEX "author_warnings_user_id_created_at_idx" ON "author_warnings"("user_id", "created_at" DESC);
CREATE INDEX "author_warnings_article_id_idx" ON "author_warnings"("article_id");

-- AddForeignKey
ALTER TABLE "content_reports"
  ADD CONSTRAINT "content_reports_article_id_fkey"
  FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "content_reports"
  ADD CONSTRAINT "content_reports_reporter_id_fkey"
  FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "author_warnings"
  ADD CONSTRAINT "author_warnings_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "author_warnings"
  ADD CONSTRAINT "author_warnings_issued_by_id_fkey"
  FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "author_warnings"
  ADD CONSTRAINT "author_warnings_article_id_fkey"
  FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
