-- AlterTable
ALTER TABLE "form_responses" ADD COLUMN     "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "payout_amount" TEXT,
ADD COLUMN     "payout_status" TEXT,
ADD COLUMN     "reviewed_at" TIMESTAMPTZ(6),
ADD COLUMN     "severity" TEXT,
ADD COLUMN     "time_spent_sec" INTEGER,
ADD COLUMN     "voting_weight" DECIMAL(36,18);

-- CreateIndex
CREATE INDEX "form_responses_form_id_created_at_idx" ON "form_responses"("form_id", "created_at");

