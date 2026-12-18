-- CreateTable
CREATE TABLE "platform_social_links" (
    "id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "profile_url" TEXT NOT NULL,
    "follower_count" TEXT NOT NULL DEFAULT '',
    "placements" TEXT[] DEFAULT ARRAY['FOOTER']::TEXT[],
    "display_order" INTEGER NOT NULL DEFAULT 1,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_social_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ecosystem_partners" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "logo_url" TEXT,
    "website_url" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Protocol Partner',
    "tier" TEXT NOT NULL DEFAULT 'GOLD',
    "description" TEXT NOT NULL DEFAULT '',
    "since_label" TEXT NOT NULL DEFAULT '',
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "show_in_logo_strip" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 1,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ecosystem_partners_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_social_links_display_order_idx" ON "platform_social_links"("display_order");

-- CreateIndex
CREATE INDEX "ecosystem_partners_is_featured_display_order_idx" ON "ecosystem_partners"("is_featured", "display_order");
