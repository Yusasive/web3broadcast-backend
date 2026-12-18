-- CreateEnum
CREATE TYPE "ReportTargetType" AS ENUM (
  'ARTICLE',
  'JOB',
  'EVENT',
  'AIRDROP',
  'AMBASSADOR',
  'BOUNTY',
  'RESEARCH',
  'PROJECT'
);

CREATE TYPE "ReportSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateTable
CREATE TABLE "platform_reports" (
  "id" UUID NOT NULL,
  "target_type" "ReportTargetType" NOT NULL,
  "target_id" UUID NOT NULL,
  "target_author_id" UUID,
  "reporter_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "details" TEXT,
  "severity" "ReportSeverity" NOT NULL DEFAULT 'LOW',
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "resolution_action" TEXT,
  "internal_notes" TEXT,
  "assigned_to_id" UUID,
  "assigned_notes" TEXT,
  "resolved_by_id" UUID,
  "resolved_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_reports_target_type_target_id_status_idx" ON "platform_reports"("target_type", "target_id", "status");
CREATE INDEX "platform_reports_status_created_at_idx" ON "platform_reports"("status", "created_at" DESC);
CREATE INDEX "platform_reports_assigned_to_id_status_idx" ON "platform_reports"("assigned_to_id", "status");
CREATE INDEX "platform_reports_reporter_id_idx" ON "platform_reports"("reporter_id");

-- AddForeignKey
ALTER TABLE "platform_reports"
  ADD CONSTRAINT "platform_reports_reporter_id_fkey"
  FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "platform_reports"
  ADD CONSTRAINT "platform_reports_assigned_to_id_fkey"
  FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
