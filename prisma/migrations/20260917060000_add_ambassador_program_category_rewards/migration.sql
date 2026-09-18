-- AlterTable
ALTER TABLE "ambassador_programs" ADD COLUMN "category" TEXT;
ALTER TABLE "ambassador_programs" ADD COLUMN "reward_amount" DECIMAL(20,8);
ALTER TABLE "ambassador_programs" ADD COLUMN "reward_token" TEXT;
