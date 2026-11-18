-- AlterTable
ALTER TABLE "conversation_participants"
ADD COLUMN "last_read_at" TIMESTAMPTZ(6),
ADD COLUMN "role" TEXT NOT NULL DEFAULT 'MEMBER';

ALTER TABLE "conversations"
ADD COLUMN "is_group" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "title" TEXT,
ADD COLUMN "avatar_key" TEXT;

ALTER TABLE "messages"
ADD COLUMN "edited_at" TIMESTAMPTZ(6),
ADD COLUMN "deleted_at" TIMESTAMPTZ(6);

ALTER TABLE "users" ADD COLUMN "messaging_restricted_until" TIMESTAMPTZ(6);

-- Read position per person (works for group chats). Existing chats: everything the person sent or has read.
UPDATE "conversation_participants" p
SET "last_read_at" = COALESCE(
  (SELECT MAX(m."created_at") FROM "messages" m
    WHERE m."conversation_id" = p."conversation_id" AND (m."sender_id" = p."user_id" OR m."is_read")),
  p."joined_at");

-- CreateTable
CREATE TABLE "message_edits" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "reason" TEXT NOT NULL DEFAULT 'EDIT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_edits_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "message_hidden" (
    "message_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_hidden_pkey" PRIMARY KEY ("message_id", "user_id")
);

CREATE TABLE "user_blocks" (
    "id" UUID NOT NULL,
    "blocker_id" UUID NOT NULL,
    "blocked_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "message_reports" (
    "id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "reported_user_id" UUID NOT NULL,
    "conversation_id" UUID,
    "message_id" UUID,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolution_note" TEXT,
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "conversation_calls" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "caller_id" UUID NOT NULL,
    "callee_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RINGING',
    "room_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ(6),
    "ended_at" TIMESTAMPTZ(6),
    "duration_sec" INTEGER,
    CONSTRAINT "conversation_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "message_edits_message_id_created_at_idx" ON "message_edits"("message_id", "created_at");
CREATE INDEX "message_edits_created_at_idx" ON "message_edits"("created_at");
CREATE INDEX "message_hidden_user_id_idx" ON "message_hidden"("user_id");
CREATE UNIQUE INDEX "user_blocks_blocker_id_blocked_id_key" ON "user_blocks"("blocker_id", "blocked_id");
CREATE INDEX "user_blocks_blocked_id_idx" ON "user_blocks"("blocked_id");
CREATE INDEX "message_reports_status_created_at_idx" ON "message_reports"("status", "created_at" DESC);
CREATE INDEX "message_reports_reported_user_id_created_at_idx" ON "message_reports"("reported_user_id", "created_at" DESC);
CREATE UNIQUE INDEX "conversation_calls_room_name_key" ON "conversation_calls"("room_name");
CREATE INDEX "conversation_calls_conversation_id_created_at_idx" ON "conversation_calls"("conversation_id", "created_at" DESC);
CREATE INDEX "conversation_calls_status_created_at_idx" ON "conversation_calls"("status", "created_at");
-- A conversation can only have one live call at a time
CREATE UNIQUE INDEX "conversation_calls_one_live_per_conversation" ON "conversation_calls"("conversation_id") WHERE "status" IN ('RINGING', 'ACTIVE');

-- AddForeignKey
ALTER TABLE "message_edits" ADD CONSTRAINT "message_edits_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "message_hidden" ADD CONSTRAINT "message_hidden_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "message_reports" ADD CONSTRAINT "message_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "message_reports" ADD CONSTRAINT "message_reports_reported_user_id_fkey" FOREIGN KEY ("reported_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "conversation_calls" ADD CONSTRAINT "conversation_calls_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "conversation_calls" ADD CONSTRAINT "conversation_calls_caller_id_fkey" FOREIGN KEY ("caller_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
