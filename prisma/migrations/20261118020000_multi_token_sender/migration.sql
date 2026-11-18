-- CreateEnum
CREATE TYPE "DistributionKind" AS ENUM ('TOKEN', 'NFT');

-- CreateEnum
CREATE TYPE "DistributionSource" AS ENUM ('CSV', 'AMBASSADOR', 'AIRDROP');

-- CreateEnum
CREATE TYPE "DistributionStatus" AS ENUM ('DRAFT', 'PENDING', 'PROCESSING', 'COMPLETED', 'PARTIAL_FAIL', 'FAILED');

-- CreateEnum
CREATE TYPE "DistributionRecipientStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "DistributionTxStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "distributions" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "DistributionKind" NOT NULL DEFAULT 'TOKEN',
    "source" "DistributionSource" NOT NULL DEFAULT 'CSV',
    "source_ref_id" UUID,
    "chain" TEXT NOT NULL,
    "token_symbol" TEXT,
    "token_address" TEXT,
    "status" "DistributionStatus" NOT NULL DEFAULT 'DRAFT',
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "sent_count" INTEGER NOT NULL DEFAULT 0,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(36,18) NOT NULL DEFAULT 0,
    "usd_value" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "gas_spent" DECIMAL(36,18) NOT NULL DEFAULT 0,
    "gas_spent_usd" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "distributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "distribution_recipients" (
    "id" UUID NOT NULL,
    "distribution_id" UUID NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "amount" DECIMAL(36,18) NOT NULL,
    "token_id" TEXT,
    "user_id" UUID,
    "status" "DistributionRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "transaction_id" UUID,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "distribution_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "distribution_transactions" (
    "id" UUID NOT NULL,
    "distribution_id" UUID NOT NULL,
    "tx_hash" TEXT NOT NULL,
    "wallet_count" INTEGER NOT NULL,
    "amount" DECIMAL(36,18) NOT NULL,
    "gas_used" DECIMAL(36,18) NOT NULL DEFAULT 0,
    "gas_usd" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "status" "DistributionTxStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "distribution_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sender_wallet_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "wallet_type" TEXT NOT NULL,
    "chain_id" INTEGER,
    "verified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "disconnected_at" TIMESTAMPTZ(6),

    CONSTRAINT "sender_wallet_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "distributions_owner_id_created_at_idx" ON "distributions"("owner_id", "created_at");

-- CreateIndex
CREATE INDEX "distributions_owner_id_chain_idx" ON "distributions"("owner_id", "chain");

-- CreateIndex
CREATE INDEX "distributions_source_source_ref_id_idx" ON "distributions"("source", "source_ref_id");

-- CreateIndex
CREATE INDEX "distribution_recipients_distribution_id_status_idx" ON "distribution_recipients"("distribution_id", "status");

-- CreateIndex
CREATE INDEX "distribution_recipients_transaction_id_idx" ON "distribution_recipients"("transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "distribution_recipients_distribution_id_wallet_address_key" ON "distribution_recipients"("distribution_id", "wallet_address");

-- CreateIndex
CREATE INDEX "distribution_transactions_distribution_id_idx" ON "distribution_transactions"("distribution_id");

-- CreateIndex
CREATE INDEX "distribution_transactions_created_at_idx" ON "distribution_transactions"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "distribution_transactions_distribution_id_tx_hash_key" ON "distribution_transactions"("distribution_id", "tx_hash");

-- CreateIndex
CREATE INDEX "sender_wallet_sessions_user_id_disconnected_at_idx" ON "sender_wallet_sessions"("user_id", "disconnected_at");

-- AddForeignKey
ALTER TABLE "distributions" ADD CONSTRAINT "distributions_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "distribution_recipients" ADD CONSTRAINT "distribution_recipients_distribution_id_fkey" FOREIGN KEY ("distribution_id") REFERENCES "distributions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "distribution_recipients" ADD CONSTRAINT "distribution_recipients_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "distribution_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "distribution_transactions" ADD CONSTRAINT "distribution_transactions_distribution_id_fkey" FOREIGN KEY ("distribution_id") REFERENCES "distributions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sender_wallet_sessions" ADD CONSTRAINT "sender_wallet_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

