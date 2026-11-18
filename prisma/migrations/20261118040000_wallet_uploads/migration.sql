-- CreateEnum
CREATE TYPE "WalletEntryStatus" AS ENUM ('VALID', 'DUPLICATE', 'INVALID');

-- CreateEnum
CREATE TYPE "WalletEntrySource" AS ENUM ('CSV', 'PASTE', 'MANUAL', 'AMBASSADOR', 'AIRDROP');

-- CreateTable
CREATE TABLE "wallet_uploads" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "file_size" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "wallet_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_upload_entries" (
    "id" UUID NOT NULL,
    "upload_id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "raw_address" TEXT NOT NULL,
    "address" TEXT,
    "raw_amount" TEXT,
    "amount" DECIMAL(36,18),
    "weight" DECIMAL(20,8),
    "user_id" UUID,
    "status" "WalletEntryStatus" NOT NULL DEFAULT 'VALID',
    "error" TEXT,
    "source" "WalletEntrySource" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_upload_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "wallet_uploads_owner_id_updated_at_idx" ON "wallet_uploads"("owner_id", "updated_at");

-- CreateIndex
CREATE INDEX "wallet_upload_entries_upload_id_seq_idx" ON "wallet_upload_entries"("upload_id", "seq");

-- CreateIndex
CREATE INDEX "wallet_upload_entries_upload_id_status_idx" ON "wallet_upload_entries"("upload_id", "status");

-- AddForeignKey
ALTER TABLE "wallet_uploads" ADD CONSTRAINT "wallet_uploads_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_upload_entries" ADD CONSTRAINT "wallet_upload_entries_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "wallet_uploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

