-- AlterTable
ALTER TABLE "contributor_profiles" ADD COLUMN "views" INTEGER NOT NULL DEFAULT 0;

-- AlterEnum
ALTER TYPE "SavedItemType" ADD VALUE 'STARTUP';
ALTER TYPE "SavedItemType" ADD VALUE 'CONTRIBUTOR';
