-- CreateEnum
CREATE TYPE "DistributionMethod" AS ENUM ('EQUAL', 'CUSTOM', 'WEIGHTED');

-- AlterEnum
ALTER TYPE "DistributionStatus" ADD VALUE 'SCHEDULED';

-- AlterTable
ALTER TABLE "distributions" ADD COLUMN     "amount_per_recipient" DECIMAL(36,18),
ADD COLUMN     "description" TEXT,
ADD COLUMN     "method" "DistributionMethod" NOT NULL DEFAULT 'EQUAL',
ADD COLUMN     "scheduled_at" TIMESTAMPTZ(6),
ADD COLUMN     "token_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "token_standard" TEXT,
ADD COLUMN     "total_budget" DECIMAL(36,18);

-- AlterTable
ALTER TABLE "distribution_recipients" ADD COLUMN     "weight" DECIMAL(20,8),
ALTER COLUMN "amount" SET DEFAULT 0;

