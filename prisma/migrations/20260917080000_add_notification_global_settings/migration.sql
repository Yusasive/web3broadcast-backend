-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN "notifications_enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "user_settings" ADD COLUMN "quiet_hours_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "user_settings" ADD COLUMN "digest_emails_enabled" BOOLEAN NOT NULL DEFAULT false;
