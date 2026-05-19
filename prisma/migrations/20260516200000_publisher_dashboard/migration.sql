-- CreateEnum
CREATE TYPE "CommentStatus" AS ENUM ('PENDING', 'APPROVED', 'FLAGGED', 'SPAM');

-- CreateEnum
CREATE TYPE "PublisherBadgeType" AS ENUM ('VERIFIED_PUBLISHER', 'TOP_CONTRIBUTOR', 'TRENDING_AUTHOR', 'RESEARCH_PIONEER', 'COMMUNITY_CHAMPION', 'EARLY_ADOPTER', 'PROLIFIC_WRITER', 'ENGAGEMENT_EXPERT');

-- CreateEnum
CREATE TYPE "PublisherActivityType" AS ENUM ('ARTICLE_PUBLISHED', 'ARTICLE_FEATURED', 'RESEARCH_PUBLISHED', 'PROJECT_CONTRIBUTED', 'BADGE_EARNED', 'MILESTONE_REACHED', 'COLLABORATION_JOINED', 'FOLLOWER_MILESTONE');

-- AlterTable: article_comments — add moderation fields
ALTER TABLE "article_comments"
  ADD COLUMN "status"           "CommentStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "flag_reason"      TEXT,
  ADD COLUMN "moderated_at"     TIMESTAMPTZ(6),
  ADD COLUMN "moderated_by_id"  UUID;

CREATE INDEX "article_comments_article_id_status_idx" ON "article_comments"("article_id", "status");

-- AlterTable: user_settings — add publisher-specific fields
ALTER TABLE "user_settings"
  ADD COLUMN "display_wallet"             BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "show_metrics"               BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "content_engagement_alerts"  BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "platform_announcements"     BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "collaboration_invitations"  BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "approved_articles_alerts"   BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "display_as_verified"        BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "allow_collaborators"        BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "auto_publish_articles"      BOOLEAN NOT NULL DEFAULT false;

-- CreateTable: publisher_followers
CREATE TABLE "publisher_followers" (
  "id"           UUID        NOT NULL DEFAULT gen_random_uuid(),
  "publisher_id" UUID        NOT NULL,
  "follower_id"  UUID        NOT NULL,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "publisher_followers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "publisher_followers_publisher_id_follower_id_key"
  ON "publisher_followers"("publisher_id", "follower_id");
CREATE INDEX "publisher_followers_publisher_id_idx" ON "publisher_followers"("publisher_id");
CREATE INDEX "publisher_followers_follower_id_idx"  ON "publisher_followers"("follower_id");

ALTER TABLE "publisher_followers"
  ADD CONSTRAINT "publisher_followers_publisher_id_fkey"
    FOREIGN KEY ("publisher_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "publisher_followers_follower_id_fkey"
    FOREIGN KEY ("follower_id")  REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: publisher_badges
CREATE TABLE "publisher_badges" (
  "id"         UUID                 NOT NULL DEFAULT gen_random_uuid(),
  "user_id"    UUID                 NOT NULL,
  "badge_type" "PublisherBadgeType" NOT NULL,
  "awarded_at" TIMESTAMPTZ(6)       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "publisher_badges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "publisher_badges_user_id_badge_type_key"
  ON "publisher_badges"("user_id", "badge_type");
CREATE INDEX "publisher_badges_user_id_idx" ON "publisher_badges"("user_id");

ALTER TABLE "publisher_badges"
  ADD CONSTRAINT "publisher_badges_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: publisher_activities
CREATE TABLE "publisher_activities" (
  "id"          UUID                   NOT NULL DEFAULT gen_random_uuid(),
  "user_id"     UUID                   NOT NULL,
  "type"        "PublisherActivityType" NOT NULL,
  "title"       TEXT                   NOT NULL,
  "description" TEXT,
  "metadata"    JSONB                  NOT NULL DEFAULT '{}',
  "created_at"  TIMESTAMPTZ(6)         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "publisher_activities_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "publisher_activities_user_id_created_at_idx"
  ON "publisher_activities"("user_id", "created_at" DESC);

ALTER TABLE "publisher_activities"
  ADD CONSTRAINT "publisher_activities_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: article_read_sessions
CREATE TABLE "article_read_sessions" (
  "id"                UUID           NOT NULL DEFAULT gen_random_uuid(),
  "article_id"        UUID           NOT NULL,
  "user_id"           UUID,
  "session_id"        TEXT           NOT NULL,
  "read_time_seconds" INTEGER        NOT NULL DEFAULT 0,
  "completion_pct"    INTEGER        NOT NULL DEFAULT 0,
  "created_at"        TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "article_read_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "article_read_sessions_article_id_session_id_key"
  ON "article_read_sessions"("article_id", "session_id");
CREATE INDEX "article_read_sessions_article_id_idx"
  ON "article_read_sessions"("article_id");
CREATE INDEX "article_read_sessions_article_id_created_at_idx"
  ON "article_read_sessions"("article_id", "created_at");

ALTER TABLE "article_read_sessions"
  ADD CONSTRAINT "article_read_sessions_article_id_fkey"
    FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
