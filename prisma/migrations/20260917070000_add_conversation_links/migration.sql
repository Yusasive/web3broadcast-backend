-- AlterTable
ALTER TABLE "conversations" ADD COLUMN "subject" TEXT;
ALTER TABLE "conversations" ADD COLUMN "category" TEXT;

-- AlterTable
ALTER TABLE "articles" ADD COLUMN "conversation_id" UUID;

-- AlterTable
ALTER TABLE "verification_requests" ADD COLUMN "conversation_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "articles_conversation_id_key" ON "articles"("conversation_id");

-- CreateIndex
CREATE UNIQUE INDEX "verification_requests_conversation_id_key" ON "verification_requests"("conversation_id");

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
