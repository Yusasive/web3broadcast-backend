-- AlterTable
ALTER TABLE "airdrops" ADD COLUMN "snapshot_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "airdrop_tasks" ADD COLUMN "points" INTEGER NOT NULL DEFAULT 10;

-- AlterTable
ALTER TABLE "airdrop_participants"
ADD COLUMN "kyc_verified_at" TIMESTAMPTZ(6),
ADD COLUMN "status_locked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "review_reason" TEXT,
ADD COLUMN "bonus_amount" DECIMAL(20,8) NOT NULL DEFAULT 0,
ADD COLUMN "penalty_amount" DECIMAL(20,8) NOT NULL DEFAULT 0,
ADD COLUMN "claimed_at" TIMESTAMPTZ(6),
ADD COLUMN "claim_tx_hash" TEXT,
ADD COLUMN "onchain" JSONB,
ADD COLUMN "onchain_updated_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "airdrop_task_completions" (
    "id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SELF',
    "proof" TEXT,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "airdrop_task_completions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "airdrop_participant_activities" (
    "id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "airdrop_participant_activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "airdrop_task_completions_participant_id_task_id_key" ON "airdrop_task_completions"("participant_id", "task_id");
CREATE INDEX "airdrop_task_completions_task_id_verified_idx" ON "airdrop_task_completions"("task_id", "verified");
CREATE INDEX "airdrop_participant_activities_participant_id_created_at_idx" ON "airdrop_participant_activities"("participant_id", "created_at");

-- AddForeignKey
ALTER TABLE "airdrop_task_completions" ADD CONSTRAINT "airdrop_task_completions_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "airdrop_participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "airdrop_task_completions" ADD CONSTRAINT "airdrop_task_completions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "airdrop_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "airdrop_participant_activities" ADD CONSTRAINT "airdrop_participant_activities_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "airdrop_participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "airdrop_participant_activities" ADD CONSTRAINT "airdrop_participant_activities_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Move existing participants to the new statuses (VERIFIED = eligible, REJECTED = disqualified).
-- Statuses that were set by the owner are kept as manual overrides.
UPDATE "airdrop_participants" SET "status" = 'ELIGIBLE', "status_locked" = true WHERE "status" = 'VERIFIED';
UPDATE "airdrop_participants" SET "status" = 'DISQUALIFIED', "status_locked" = true WHERE "status" = 'REJECTED';

-- Backfill a "Joined" event for each participant
INSERT INTO "airdrop_participant_activities" ("id", "participant_id", "action", "to_status", "created_at")
SELECT gen_random_uuid(), "id", 'JOINED', "status"::text, "created_at" FROM "airdrop_participants";
