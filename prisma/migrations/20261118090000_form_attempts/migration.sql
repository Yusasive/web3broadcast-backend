-- CreateTable
CREATE TABLE "form_attempts" (
    "id" UUID NOT NULL,
    "form_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "ip_hash" TEXT,
    "device_hash" TEXT,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadline_at" TIMESTAMPTZ(6),
    "answers" JSONB NOT NULL DEFAULT '{}',
    "order" JSONB NOT NULL DEFAULT '[]',
    "social" JSONB NOT NULL DEFAULT '{}',
    "tab_switches" INTEGER NOT NULL DEFAULT 0,
    "token_hash" TEXT NOT NULL,
    "submitted_at" TIMESTAMPTZ(6),
    "response_id" UUID,

    CONSTRAINT "form_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "form_attempts_response_id_key" ON "form_attempts"("response_id");

-- CreateIndex
CREATE INDEX "form_attempts_form_id_email_idx" ON "form_attempts"("form_id", "email");

-- CreateIndex
CREATE INDEX "form_attempts_form_id_ip_hash_idx" ON "form_attempts"("form_id", "ip_hash");

-- CreateIndex
CREATE INDEX "form_attempts_form_id_device_hash_idx" ON "form_attempts"("form_id", "device_hash");

-- CreateIndex
CREATE UNIQUE INDEX "form_attempts_form_id_wallet_address_key" ON "form_attempts"("form_id", "wallet_address");

-- AddForeignKey
ALTER TABLE "form_attempts" ADD CONSTRAINT "form_attempts_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

