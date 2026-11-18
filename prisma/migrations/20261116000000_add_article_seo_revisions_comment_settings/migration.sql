-- CreateEnum
CREATE TYPE "CommentAudience" AS ENUM ('REGISTERED', 'VERIFIED', 'FOLLOWERS');

-- CreateEnum
CREATE TYPE "SpamSensitivity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- AlterTable
ALTER TABLE "articles" ADD COLUMN "seo_title" TEXT,
ADD COLUMN "meta_description" TEXT,
ADD COLUMN "focus_keyword" TEXT,
ADD COLUMN "og_image_key" TEXT;

-- AlterTable
ALTER TABLE "article_comments" ADD COLUMN "is_anonymous" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "likes_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "article_revisions" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "editor_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comment_likes" (
    "id" UUID NOT NULL,
    "comment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comment_likes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comment_settings" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "comments_enabled" BOOLEAN NOT NULL DEFAULT true,
    "close_after_days" INTEGER,
    "moderation_enabled" BOOLEAN NOT NULL DEFAULT false,
    "auto_approve_trusted" BOOLEAN NOT NULL DEFAULT false,
    "hold_links" BOOLEAN NOT NULL DEFAULT true,
    "max_links" INTEGER NOT NULL DEFAULT 3,
    "auto_delete_flagged_after_days" INTEGER,
    "who_can_comment" "CommentAudience" NOT NULL DEFAULT 'REGISTERED',
    "allow_anonymous" BOOLEAN NOT NULL DEFAULT false,
    "allow_replies" BOOLEAN NOT NULL DEFAULT true,
    "allow_reactions" BOOLEAN NOT NULL DEFAULT true,
    "max_comment_length" INTEGER NOT NULL DEFAULT 2000,
    "cooldown_seconds" INTEGER NOT NULL DEFAULT 0,
    "spam_detection" BOOLEAN NOT NULL DEFAULT true,
    "spam_sensitivity" "SpamSensitivity" NOT NULL DEFAULT 'MEDIUM',
    "blocked_words" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "allowed_domains" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notify_new_comment" BOOLEAN NOT NULL DEFAULT true,
    "notify_flagged" BOOLEAN NOT NULL DEFAULT true,
    "notify_email" BOOLEAN NOT NULL DEFAULT true,
    "notify_dashboard" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "comment_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "article_revisions_article_id_created_at_idx" ON "article_revisions"("article_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "comment_likes_comment_id_user_id_key" ON "comment_likes"("comment_id", "user_id");

-- CreateIndex
CREATE INDEX "comment_likes_user_id_idx" ON "comment_likes"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "comment_settings_user_id_key" ON "comment_settings"("user_id");

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_editor_id_fkey" FOREIGN KEY ("editor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "article_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_settings" ADD CONSTRAINT "comment_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed categories used by the article editor
INSERT INTO "article_categories" ("id", "name", "slug", "is_custom")
VALUES
  (gen_random_uuid(), 'Blockchain', 'blockchain', false),
  (gen_random_uuid(), 'AI', 'ai', false)
ON CONFLICT DO NOTHING;
