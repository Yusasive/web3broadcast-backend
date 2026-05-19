-- AlterTable: user_profiles — add publisher-specific profile fields
ALTER TABLE "user_profiles"
  ADD COLUMN "publisher_title" TEXT,
  ADD COLUMN "tagline"         TEXT,
  ADD COLUMN "expertise_focus" TEXT[] NOT NULL DEFAULT '{}';

-- CreateTable: article_saves (bookmark/save an article)
CREATE TABLE "article_saves" (
  "id"         UUID           NOT NULL DEFAULT gen_random_uuid(),
  "article_id" UUID           NOT NULL,
  "user_id"    UUID           NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "article_saves_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "article_saves_article_id_user_id_key"
  ON "article_saves"("article_id", "user_id");
CREATE INDEX "article_saves_article_id_idx" ON "article_saves"("article_id");
CREATE INDEX "article_saves_user_id_idx"    ON "article_saves"("user_id");

ALTER TABLE "article_saves"
  ADD CONSTRAINT "article_saves_article_id_fkey"
    FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "article_saves_user_id_fkey"
    FOREIGN KEY ("user_id")    REFERENCES "users"("id")    ON DELETE CASCADE ON UPDATE CASCADE;
