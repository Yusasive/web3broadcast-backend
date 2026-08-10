-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "audit_completed_at" TIMESTAMPTZ(6),
ADD COLUMN     "audit_critical_count" INTEGER,
ADD COLUMN     "audit_firm" TEXT,
ADD COLUMN     "audit_high_count" INTEGER,
ADD COLUMN     "audit_low_count" INTEGER,
ADD COLUMN     "audit_medium_count" INTEGER,
ADD COLUMN     "audit_status" TEXT;
