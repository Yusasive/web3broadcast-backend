-- AlterEnum
ALTER TYPE "ApplicationStage" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "job_applications" ADD COLUMN     "match_score" INTEGER;
