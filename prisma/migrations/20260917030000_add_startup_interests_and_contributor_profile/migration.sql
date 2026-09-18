-- CreateEnum
CREATE TYPE "StartupInterestInitiator" AS ENUM ('CONTRIBUTOR', 'OWNER');

-- CreateEnum
CREATE TYPE "StartupInterestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "startup_interests" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "role_id" UUID,
    "contributor_id" UUID NOT NULL,
    "initiated_by" "StartupInterestInitiator" NOT NULL,
    "status" "StartupInterestStatus" NOT NULL DEFAULT 'PENDING',
    "message" TEXT,
    "conversation_id" UUID,
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "startup_interests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contributor_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "display_name" TEXT,
    "core_category" TEXT,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "experience_level" TEXT,
    "portfolio_url" TEXT,
    "github_url" TEXT,
    "availability" TEXT,
    "available_hours" INTEGER,
    "social_links" JSONB NOT NULL DEFAULT '{}',
    "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "contributor_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contributor_projects" (
    "id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "project_name" TEXT NOT NULL,
    "role" TEXT,
    "link" TEXT,

    CONSTRAINT "contributor_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contributor_achievements" (
    "id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "contributor_achievements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contributor_certifications" (
    "id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "institute" TEXT,

    CONSTRAINT "contributor_certifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "startup_interests_conversation_id_key" ON "startup_interests"("conversation_id");

-- CreateIndex
CREATE INDEX "startup_interests_listing_id_idx" ON "startup_interests"("listing_id");

-- CreateIndex
CREATE INDEX "startup_interests_contributor_id_idx" ON "startup_interests"("contributor_id");

-- CreateIndex
CREATE INDEX "startup_interests_status_idx" ON "startup_interests"("status");

-- CreateIndex
CREATE UNIQUE INDEX "contributor_profiles_user_id_key" ON "contributor_profiles"("user_id");

-- CreateIndex
CREATE INDEX "contributor_projects_profile_id_idx" ON "contributor_projects"("profile_id");

-- CreateIndex
CREATE INDEX "contributor_achievements_profile_id_idx" ON "contributor_achievements"("profile_id");

-- CreateIndex
CREATE INDEX "contributor_certifications_profile_id_idx" ON "contributor_certifications"("profile_id");

-- AddForeignKey
ALTER TABLE "startup_interests" ADD CONSTRAINT "startup_interests_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "startup_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "startup_interests" ADD CONSTRAINT "startup_interests_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "startup_roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "startup_interests" ADD CONSTRAINT "startup_interests_contributor_id_fkey" FOREIGN KEY ("contributor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "startup_interests" ADD CONSTRAINT "startup_interests_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributor_profiles" ADD CONSTRAINT "contributor_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributor_projects" ADD CONSTRAINT "contributor_projects_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "contributor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributor_achievements" ADD CONSTRAINT "contributor_achievements_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "contributor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributor_certifications" ADD CONSTRAINT "contributor_certifications_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "contributor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
