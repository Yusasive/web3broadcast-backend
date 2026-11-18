-- CreateEnum
CREATE TYPE "EventInviteChannel" AS ENUM ('EMAIL', 'DIRECTORY');

-- AlterTable
ALTER TABLE "event_profiles" ADD COLUMN "invite_link_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "invite_link_expires_at" TIMESTAMPTZ(6),
ADD COLUMN "invite_link_max_uses" INTEGER,
ADD COLUMN "invite_link_views" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "event_registrations" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'DIRECT',
ADD COLUMN "invite_id" UUID;

-- CreateTable
CREATE TABLE "event_invites" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "email" TEXT,
    "user_id" UUID,
    "token" TEXT NOT NULL DEFAULT replace((gen_random_uuid())::text, '-'::text, ''::text),
    "channel" "EventInviteChannel" NOT NULL,
    "remind" BOOLEAN NOT NULL DEFAULT false,
    "reminder_sent_at" TIMESTAMPTZ(6),
    "opened_at" TIMESTAMPTZ(6),
    "registered_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "event_invites_token_key" ON "event_invites"("token");

-- CreateIndex
CREATE UNIQUE INDEX "event_invites_article_id_email_key" ON "event_invites"("article_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "event_invites_article_id_user_id_key" ON "event_invites"("article_id", "user_id");

-- CreateIndex
CREATE INDEX "event_invites_article_id_created_at_idx" ON "event_invites"("article_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "event_invites" ADD CONSTRAINT "event_invites_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_invites" ADD CONSTRAINT "event_invites_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_invites" ADD CONSTRAINT "event_invites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
