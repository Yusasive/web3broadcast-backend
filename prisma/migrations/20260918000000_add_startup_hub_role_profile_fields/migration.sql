-- AlterTable
ALTER TABLE "startup_roles" ADD COLUMN "employment_type" TEXT;
ALTER TABLE "startup_roles" ADD COLUMN "compensation" TEXT;

-- AlterTable
ALTER TABLE "contributor_profiles" ADD COLUMN "job_title" TEXT;
ALTER TABLE "contributor_profiles" ADD COLUMN "languages" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "contributor_profiles" ADD COLUMN "school" TEXT;
