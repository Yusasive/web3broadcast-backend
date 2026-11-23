-- AlterTable
ALTER TABLE "contributor_profiles" ADD COLUMN "compensation_preference" TEXT[] NOT NULL DEFAULT '{}';
