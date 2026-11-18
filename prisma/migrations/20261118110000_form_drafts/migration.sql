-- CreateTable
CREATE TABLE "form_drafts" (
    "id" UUID NOT NULL,
    "form_id" UUID NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "ip_hash" TEXT,
    "token_hash" TEXT NOT NULL,
    "submitted_at" TIMESTAMPTZ(6),
    "response_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "form_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "form_drafts_response_id_key" ON "form_drafts"("response_id");

-- CreateIndex
CREATE INDEX "form_drafts_form_id_ip_hash_idx" ON "form_drafts"("form_id", "ip_hash");

-- AddForeignKey
ALTER TABLE "form_drafts" ADD CONSTRAINT "form_drafts_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

