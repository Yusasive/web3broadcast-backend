-- AlterTable
ALTER TABLE "articles" ADD COLUMN     "capacity" INTEGER,
ADD COLUMN     "event_date" TIMESTAMPTZ(6),
ADD COLUMN     "registration_deadline" TIMESTAMPTZ(6),
ADD COLUMN     "venue" TEXT,
ADD COLUMN     "venue_type" "VenueType";

-- AlterTable
ALTER TABLE "job_posts" ADD COLUMN     "responsibilities" TEXT;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "attachments" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "event_registrations" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_registrations_article_id_idx" ON "event_registrations"("article_id");

-- CreateIndex
CREATE INDEX "event_registrations_user_id_idx" ON "event_registrations"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "event_registrations_article_id_user_id_key" ON "event_registrations"("article_id", "user_id");

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
