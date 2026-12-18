-- CreateTable
CREATE TABLE "platform_banners" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'ANNOUNCEMENT',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "icon" TEXT NOT NULL DEFAULT '📢',
    "main_message" TEXT NOT NULL,
    "sub_text" TEXT,
    "cta_button_text" TEXT,
    "cta_link_url" TEXT,
    "background_color" TEXT NOT NULL DEFAULT '#0f293a',
    "target_audience" TEXT[] DEFAULT ARRAY['ALL']::TEXT[],
    "placements" TEXT[] DEFAULT ARRAY['SITE_WIDE_TOP']::TEXT[],
    "positions" TEXT[] DEFAULT ARRAY['TOP_OF_PAGE']::TEXT[],
    "start_at" TIMESTAMPTZ(6),
    "end_at" TIMESTAMPTZ(6),
    "dismissable" BOOLEAN NOT NULL DEFAULT true,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "dismissals" INTEGER NOT NULL DEFAULT 0,
    "daily_stats" JSONB NOT NULL DEFAULT '{}',
    "change_history" JSONB NOT NULL DEFAULT '[]',
    "paused_at" TIMESTAMPTZ(6),
    "paused_reason" TEXT,
    "published_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_banners_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_banners_status_priority_idx" ON "platform_banners"("status", "priority");

-- CreateIndex
CREATE INDEX "platform_banners_start_at_end_at_idx" ON "platform_banners"("start_at", "end_at");
