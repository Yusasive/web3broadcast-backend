-- CreateEnum
CREATE TYPE "AmbassadorCompensation" AS ENUM ('TOKEN', 'NFT', 'POINTS', 'REVENUE_SHARE');

-- AlterTable
ALTER TABLE "ambassador_programs" ADD COLUMN "icon" TEXT,
ADD COLUMN "ambassador_role" TEXT,
ADD COLUMN "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "compensation_type" "AmbassadorCompensation",
ADD COLUMN "perks" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "tasks" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "application_requirements" JSONB,
ADD COLUMN "custom_questions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "scoring_criteria" JSONB,
ADD COLUMN "enable_direct_messaging" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "auto_reject_below_score" INTEGER,
ADD COLUMN "require_interview_round" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "allow_reapplication" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "notify_on_every_application" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "show_applicant_count" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "is_featured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "closed_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "ambassador_applications" ADD COLUMN "accepted_at" TIMESTAMPTZ(6),
ADD COLUMN "removed_at" TIMESTAMPTZ(6),
ADD COLUMN "points" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "score" INTEGER,
ADD COLUMN "score_breakdown" JSONB;

-- CreateTable
CREATE TABLE "ambassador_point_events" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "awarded_by_id" UUID NOT NULL,
    "points" INTEGER NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ambassador_point_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ambassador_point_events_program_id_created_at_idx" ON "ambassador_point_events"("program_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ambassador_point_events_user_id_created_at_idx" ON "ambassador_point_events"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ambassador_point_events_application_id_idx" ON "ambassador_point_events"("application_id");

-- AddForeignKey
ALTER TABLE "ambassador_point_events" ADD CONSTRAINT "ambassador_point_events_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "ambassador_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ambassador_point_events" ADD CONSTRAINT "ambassador_point_events_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "ambassador_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing accepted/selected applications count as active ambassadors
UPDATE "ambassador_applications" SET "accepted_at" = "updated_at" WHERE "status" IN ('accepted', 'selected');
