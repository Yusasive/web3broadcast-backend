-- CreateEnum
CREATE TYPE "FailureCategory" AS ENUM ('GAS_LIMIT', 'INVALID_ADDRESS', 'CONTRACT_REJECTED', 'NETWORK_TIMEOUT', 'INSUFFICIENT_BALANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "RetryState" AS ENUM ('NONE', 'QUEUED', 'RETRYING', 'RESOLVED', 'DISMISSED');

-- AlterTable
ALTER TABLE "distributions" ADD COLUMN     "reminder_sent_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "distribution_recipients" ADD COLUMN     "failed_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "failure_category" "FailureCategory",
ADD COLUMN     "first_failed_at" TIMESTAMPTZ(6),
ADD COLUMN     "last_failed_at" TIMESTAMPTZ(6),
ADD COLUMN     "queued_at" TIMESTAMPTZ(6),
ADD COLUMN     "resolution" TEXT,
ADD COLUMN     "resolved_at" TIMESTAMPTZ(6),
ADD COLUMN     "retry_reminder_sent_at" TIMESTAMPTZ(6),
ADD COLUMN     "retry_scheduled_at" TIMESTAMPTZ(6),
ADD COLUMN     "retry_state" "RetryState" NOT NULL DEFAULT 'NONE';

-- CreateTable
CREATE TABLE "distribution_recipient_attempts" (
    "id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "status" "DistributionTxStatus" NOT NULL,
    "category" "FailureCategory",
    "error" TEXT,
    "tx_hash" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "distribution_recipient_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "distribution_recipient_attempts_recipient_id_created_at_idx" ON "distribution_recipient_attempts"("recipient_id", "created_at");

-- CreateIndex
CREATE INDEX "distribution_recipients_distribution_id_failure_category_idx" ON "distribution_recipients"("distribution_id", "failure_category");

-- CreateIndex
CREATE INDEX "distribution_recipients_failure_category_retry_state_idx" ON "distribution_recipients"("failure_category", "retry_state");

-- AddForeignKey
ALTER TABLE "distribution_recipient_attempts" ADD CONSTRAINT "distribution_recipient_attempts_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "distribution_recipients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

