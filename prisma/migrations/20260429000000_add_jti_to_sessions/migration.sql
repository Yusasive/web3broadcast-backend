-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "jti" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "sessions_jti_key" ON "sessions"("jti");
