-- AlterTable
ALTER TABLE "forms" ADD COLUMN     "winners_published_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "form_responses" ADD COLUMN     "country" TEXT,
ADD COLUMN     "reward_amount" TEXT,
ADD COLUMN     "reward_rank" INTEGER,
ADD COLUMN     "social_tasks_done" BOOLEAN;

