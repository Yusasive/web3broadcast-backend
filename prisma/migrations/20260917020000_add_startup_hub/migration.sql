-- CreateEnum
CREATE TYPE "StartupStage" AS ENUM ('IDEA', 'WHITEPAPER', 'MVP', 'BETA', 'LIVE');

-- CreateEnum
CREATE TYPE "StartupTeamStatus" AS ENUM ('SOLO_FOUNDER', 'EXISTING_TEAM');

-- CreateTable
CREATE TABLE "startup_listings" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "category" TEXT,
    "short_description" TEXT,
    "problem_statement" TEXT,
    "proposed_solution" TEXT,
    "stage" "StartupStage",
    "website_url" TEXT,
    "github_url" TEXT,
    "gitbook_url" TEXT,
    "figma_url" TEXT,
    "testnet_url" TEXT,
    "pitch_video_key" TEXT,
    "pitch_video_url" TEXT,
    "team_status" "StartupTeamStatus",
    "team_size" INTEGER,
    "team_complete" BOOLEAN NOT NULL DEFAULT false,
    "funding_status" TEXT,
    "token_status" TEXT,
    "compensation_model" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "time_commitment" TEXT,
    "social_links" JSONB NOT NULL DEFAULT '{}',
    "status" "PostStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "startup_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "startup_roles" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "experience_level" TEXT,
    "openings" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "startup_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "startup_team_members" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" TEXT,
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "startup_team_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "startup_listings_slug_key" ON "startup_listings"("slug");

-- CreateIndex
CREATE INDEX "startup_listings_owner_id_idx" ON "startup_listings"("owner_id");

-- CreateIndex
CREATE INDEX "startup_listings_status_idx" ON "startup_listings"("status");

-- CreateIndex
CREATE INDEX "startup_listings_category_idx" ON "startup_listings"("category");

-- CreateIndex
CREATE INDEX "startup_listings_stage_idx" ON "startup_listings"("stage");

-- CreateIndex
CREATE INDEX "startup_listings_deleted_at_idx" ON "startup_listings"("deleted_at");

-- CreateIndex
CREATE INDEX "startup_roles_listing_id_idx" ON "startup_roles"("listing_id");

-- CreateIndex
CREATE INDEX "startup_team_members_user_id_idx" ON "startup_team_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "startup_team_members_listing_id_user_id_key" ON "startup_team_members"("listing_id", "user_id");

-- AddForeignKey
ALTER TABLE "startup_listings" ADD CONSTRAINT "startup_listings_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "startup_roles" ADD CONSTRAINT "startup_roles_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "startup_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "startup_team_members" ADD CONSTRAINT "startup_team_members_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "startup_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "startup_team_members" ADD CONSTRAINT "startup_team_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
