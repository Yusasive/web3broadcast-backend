-- AlterTable: ticket codes (backfilled per row by the volatile default)
ALTER TABLE "event_registrations" ADD COLUMN "ticket_code" TEXT NOT NULL DEFAULT upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12));

-- CreateIndex
CREATE UNIQUE INDEX "event_registrations_ticket_code_key" ON "event_registrations"("ticket_code");

-- CreateTable
CREATE TABLE "attendee_notes" (
    "id" UUID NOT NULL,
    "organiser_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendee_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attendee_notes_organiser_id_user_id_created_at_idx" ON "attendee_notes"("organiser_id", "user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "attendee_notes" ADD CONSTRAINT "attendee_notes_organiser_id_fkey" FOREIGN KEY ("organiser_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendee_notes" ADD CONSTRAINT "attendee_notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
