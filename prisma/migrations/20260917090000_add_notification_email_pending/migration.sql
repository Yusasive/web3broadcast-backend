-- AlterTable
ALTER TABLE "notifications" ADD COLUMN "email_pending" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "notifications_email_pending_idx" ON "notifications"("email_pending");
