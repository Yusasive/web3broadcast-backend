-- AlterTable
ALTER TABLE "airdrops"
ADD COLUMN "chain_id" INTEGER,
ADD COLUMN "token_contract" TEXT,
ADD COLUMN "token_decimals" INTEGER NOT NULL DEFAULT 18,
ADD COLUMN "staking_contract" TEXT,
ADD COLUMN "referral_bonus" DECIMAL(20,8),
ADD COLUMN "referral_bonus_cap" DECIMAL(20,8);

-- AlterTable
ALTER TABLE "airdrop_tasks"
ADD COLUMN "min_balance" DECIMAL(30,12),
ADD COLUMN "min_referrals" INTEGER;

-- AlterTable (the volatile default gives every existing row its own code)
ALTER TABLE "airdrop_participants"
ADD COLUMN "referral_code" TEXT NOT NULL DEFAULT upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 10)),
ADD COLUMN "referred_by_id" UUID,
ADD COLUMN "ip_hash" TEXT,
ADD COLUMN "risk_score" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "risk_signals" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "claim_verified_at" TIMESTAMPTZ(6),
ADD COLUMN "claim_amount" DECIMAL(30,12);

-- CreateIndex
CREATE UNIQUE INDEX "airdrop_participants_referral_code_key" ON "airdrop_participants"("referral_code");
CREATE INDEX "airdrop_participants_airdrop_id_ip_hash_idx" ON "airdrop_participants"("airdrop_id", "ip_hash");
CREATE INDEX "airdrop_participants_referred_by_id_idx" ON "airdrop_participants"("referred_by_id");

-- AddForeignKey
ALTER TABLE "airdrop_participants" ADD CONSTRAINT "airdrop_participants_referred_by_id_fkey" FOREIGN KEY ("referred_by_id") REFERENCES "airdrop_participants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A claim hash can only be used once per campaign
CREATE UNIQUE INDEX "airdrop_participants_claim_tx_per_airdrop" ON "airdrop_participants"("airdrop_id", "claim_tx_hash") WHERE "claim_tx_hash" IS NOT NULL;
