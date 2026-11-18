-- AlterTable
ALTER TABLE "conversation_participants"
ADD COLUMN "starred_at" TIMESTAMPTZ(6),
ADD COLUMN "muted_until" TIMESTAMPTZ(6),
ADD COLUMN "archived_at" TIMESTAMPTZ(6),
ADD COLUMN "deleted_at" TIMESTAMPTZ(6),
ADD COLUMN "cleared_at" TIMESTAMPTZ(6),
ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "conversations"
ADD COLUMN "pinned_message_id" UUID,
ADD COLUMN "pinned_by_id" UUID,
ADD COLUMN "pinned_at" TIMESTAMPTZ(6),
ADD COLUMN "direct_key" TEXT,
ADD COLUMN "created_by_id" UUID;

-- AlterTable
ALTER TABLE "messages"
ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'TEXT',
ADD COLUMN "metadata" JSONB;

-- AlterTable
ALTER TABLE "users" ADD COLUMN "last_seen_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "user_settings"
ADD COLUMN "show_online_status" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "share_contact_details" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "message_reactions" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "emoji" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_reactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "conversations_direct_key_key" ON "conversations"("direct_key");
CREATE UNIQUE INDEX "message_reactions_message_id_user_id_emoji_key" ON "message_reactions"("message_id", "user_id", "emoji");
CREATE INDEX "message_reactions_message_id_idx" ON "message_reactions"("message_id");

-- AddForeignKey
ALTER TABLE "message_reactions" ADD CONSTRAINT "message_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "message_reactions" ADD CONSTRAINT "message_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
