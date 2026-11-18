-- CreateEnum
CREATE TYPE "RoadmapStatus" AS ENUM ('COMPLETED', 'IN_PROGRESS', 'PLANNED');

-- CreateEnum
CREATE TYPE "ProjectStage" AS ENUM ('CONCEPT', 'DEVELOPMENT', 'TESTNET', 'MAINNET', 'SCALING', 'ESTABLISHED');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN "short_description" TEXT,
ADD COLUMN "founded_year" INTEGER,
ADD COLUMN "stage" "ProjectStage",
ADD COLUMN "networks" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "sub_categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "logo_emoji" TEXT,
ADD COLUMN "logo_theme" TEXT,
ADD COLUMN "tvl" DECIMAL(30,8),
ADD COLUMN "protocol_version" TEXT,
ADD COLUMN "license" TEXT,
ADD COLUMN "hq_region" TEXT,
ADD COLUMN "team_size" TEXT,
ADD COLUMN "token_price" DECIMAL(30,12),
ADD COLUMN "total_supply" DECIMAL(30,8),
ADD COLUMN "circulating_supply" DECIMAL(30,8),
ADD COLUMN "market_cap" DECIMAL(30,8),
ADD COLUMN "token_distribution" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "pitch_deck_key" TEXT,
ADD COLUMN "pitch_deck_url" TEXT,
ADD COLUMN "visibility" "ArticleVisibility" NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN "seo_title" TEXT,
ADD COLUMN "seo_description" TEXT,
ADD COLUMN "og_image_key" TEXT;

-- AlterTable: team and investors may now be people without an account
ALTER TABLE "project_team_members" ALTER COLUMN "user_id" DROP NOT NULL,
ADD COLUMN "name" TEXT,
ADD COLUMN "title" TEXT,
ADD COLUMN "avatar_key" TEXT,
ADD COLUMN "links" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "project_investors" ALTER COLUMN "user_id" DROP NOT NULL,
ADD COLUMN "name" TEXT,
ADD COLUMN "title" TEXT,
ADD COLUMN "avatar_key" TEXT,
ADD COLUMN "links" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "project_roadmap_items" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "RoadmapStatus" NOT NULL DEFAULT 'PLANNED',
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "project_roadmap_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_audits" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "firm" TEXT NOT NULL,
    "completed_at" TIMESTAMPTZ(6),
    "status" TEXT,
    "report_url" TEXT,
    "critical" INTEGER NOT NULL DEFAULT 0,
    "high" INTEGER NOT NULL DEFAULT 0,
    "medium" INTEGER NOT NULL DEFAULT 0,
    "low" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "project_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_metric_snapshots" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "tvl" DECIMAL(30,8),
    "token_price" DECIMAL(30,12),
    "market_cap" DECIMAL(30,8),
    "circulating_supply" DECIMAL(30,8),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_metric_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_views" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID,
    "ip_address" TEXT NOT NULL,
    "viewed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_watchlist" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_watchlist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_roadmap_items_project_id_sort_order_idx" ON "project_roadmap_items"("project_id", "sort_order");
CREATE INDEX "project_audits_project_id_idx" ON "project_audits"("project_id");
CREATE INDEX "project_metric_snapshots_project_id_created_at_idx" ON "project_metric_snapshots"("project_id", "created_at" DESC);
CREATE INDEX "project_views_project_id_viewed_at_idx" ON "project_views"("project_id", "viewed_at" DESC);
CREATE UNIQUE INDEX "project_watchlist_project_id_user_id_key" ON "project_watchlist"("project_id", "user_id");
CREATE INDEX "project_watchlist_user_id_idx" ON "project_watchlist"("user_id");

-- AddForeignKey
ALTER TABLE "project_roadmap_items" ADD CONSTRAINT "project_roadmap_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_audits" ADD CONSTRAINT "project_audits_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_metric_snapshots" ADD CONSTRAINT "project_metric_snapshots_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_views" ADD CONSTRAINT "project_views_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_watchlist" ADD CONSTRAINT "project_watchlist_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_watchlist" ADD CONSTRAINT "project_watchlist_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
