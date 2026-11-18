-- AlterTable
ALTER TABLE "ambassador_applications" ADD COLUMN "score_source" TEXT,
ADD COLUMN "region" TEXT,
ADD COLUMN "sub_region" TEXT,
ADD COLUMN "city" TEXT,
ADD COLUMN "country" TEXT,
ADD COLUMN "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "platforms" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "twitter_followers" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "discord_members" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "telegram_members" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "youtube_subscribers" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "engagement_rate" DECIMAL(5,2),
ADD COLUMN "about" TEXT;

-- CreateTable
CREATE TABLE "ambassador_application_notes" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ambassador_application_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ambassador_application_activities" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ambassador_application_activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ambassador_application_notes_application_id_idx" ON "ambassador_application_notes"("application_id");
CREATE INDEX "ambassador_application_activities_application_id_created_at_idx" ON "ambassador_application_activities"("application_id", "created_at");

-- AddForeignKey
ALTER TABLE "ambassador_application_notes" ADD CONSTRAINT "ambassador_application_notes_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "ambassador_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ambassador_application_notes" ADD CONSTRAINT "ambassador_application_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ambassador_application_activities" ADD CONSTRAINT "ambassador_application_activities_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "ambassador_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ambassador_application_activities" ADD CONSTRAINT "ambassador_application_activities_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: one "Applied" event per existing application
INSERT INTO "ambassador_application_activities" ("id", "application_id", "action", "to_status", "created_at")
SELECT gen_random_uuid(), "id", 'APPLIED', 'pending', "created_at" FROM "ambassador_applications";
