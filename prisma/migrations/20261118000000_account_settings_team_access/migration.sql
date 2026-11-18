-- AlterEnum (the new value is only used by later requests, so it is safe in the same migration)
ALTER TYPE "Theme" ADD VALUE IF NOT EXISTS 'SYSTEM';

-- AlterTable
ALTER TABLE "user_settings"
ADD COLUMN "show_location" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "allow_direct_messages" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "font_size" INTEGER NOT NULL DEFAULT 16,
ADD COLUMN "density" TEXT NOT NULL DEFAULT 'COMFORTABLE';

ALTER TABLE "notification_preferences" ADD COLUMN "push" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "project_team_members" ADD COLUMN "access_role" TEXT;
ALTER TABLE "project_team_invites" ADD COLUMN "access_role" TEXT;

ALTER TABLE "users"
ADD COLUMN "deactivated_at" TIMESTAMPTZ(6),
ADD COLUMN "deactivation_snapshot" JSONB,
ADD COLUMN "purged_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "data_exports" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "file_key" TEXT,
    "size_bytes" INTEGER,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    CONSTRAINT "data_exports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "data_exports_user_id_created_at_idx" ON "data_exports"("user_id", "created_at" DESC);

ALTER TABLE "data_exports" ADD CONSTRAINT "data_exports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "event_profiles" ADD COLUMN "going_live_notified_at" TIMESTAMPTZ(6);
