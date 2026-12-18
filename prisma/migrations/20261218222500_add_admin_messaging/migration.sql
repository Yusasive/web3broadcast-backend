-- CreateTable
CREATE TABLE "admin_message_drafts" (
    "id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'DIRECT',
    "recipient_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "target_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "delivery_channel" TEXT NOT NULL DEFAULT 'IN_PLATFORM_AND_EMAIL',
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "scheduled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "admin_message_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_broadcasts" (
    "id" UUID NOT NULL,
    "sent_by_id" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "target_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "delivery_channel" TEXT NOT NULL DEFAULT 'IN_PLATFORM_AND_EMAIL',
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "opened_count" INTEGER NOT NULL DEFAULT 0,
    "clicked_count" INTEGER NOT NULL DEFAULT 0,
    "scheduled_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_broadcasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_message_templates" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT '✉️',
    "description" TEXT NOT NULL DEFAULT '',
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "admin_message_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "admin_message_drafts_author_id_updated_at_idx" ON "admin_message_drafts"("author_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "admin_broadcasts_sent_at_idx" ON "admin_broadcasts"("sent_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "admin_message_templates_slug_key" ON "admin_message_templates"("slug");
