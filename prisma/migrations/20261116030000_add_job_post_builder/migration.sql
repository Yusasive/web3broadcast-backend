-- CreateEnum
CREATE TYPE "SalaryPeriod" AS ENUM ('YEAR', 'MONTH', 'HOUR', 'PROJECT');

-- AlterTable
ALTER TABLE "job_posts" ADD COLUMN "icon" TEXT,
ADD COLUMN "about_company" TEXT,
ADD COLUMN "salary_period" "SalaryPeriod",
ADD COLUMN "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "preferred_skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "application_requirements" JSONB,
ADD COLUMN "benefits_list" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "timezone" TEXT,
ADD COLUMN "show_applicant_count" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "show_salary" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "notify_on_every_application" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "auto_close_when_full" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "application_limit" INTEGER,
ADD COLUMN "featured_requested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_featured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "paused_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "job_applications" ADD COLUMN "custom_responses" JSONB;
