-- AlterTable
ALTER TABLE "article_read_sessions" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "article_saves" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "career_roadmap" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "interview_reschedules" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "linked_institutions" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "message_drafts" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "publisher_activities" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "publisher_badges" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "publisher_followers" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "research_grants" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "research_paper_versions" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "researcher_awards" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "researcher_education" ALTER COLUMN "id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "subscribers" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "token" DROP DEFAULT;

-- AlterTable
ALTER TABLE "user_settings" ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "user_profiles_username_idx" ON "user_profiles"("username");
