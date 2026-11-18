-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED');

-- CreateTable
CREATE TABLE "project_transfers" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "from_user_id" UUID NOT NULL,
    "to_user_id" UUID NOT NULL,
    "include_content" BOOLEAN NOT NULL DEFAULT false,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_team_invites" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "user_id" UUID,
    "email" TEXT,
    "name" TEXT,
    "title" TEXT,
    "token" TEXT NOT NULL DEFAULT replace((gen_random_uuid())::text, '-'::text, ''::text),
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_team_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_transfers_project_id_status_idx" ON "project_transfers"("project_id", "status");
CREATE INDEX "project_transfers_to_user_id_status_idx" ON "project_transfers"("to_user_id", "status");
CREATE UNIQUE INDEX "project_team_invites_token_key" ON "project_team_invites"("token");
CREATE INDEX "project_team_invites_project_id_status_idx" ON "project_team_invites"("project_id", "status");
CREATE INDEX "project_team_invites_user_id_status_idx" ON "project_team_invites"("user_id", "status");
CREATE INDEX "project_team_invites_email_status_idx" ON "project_team_invites"("email", "status");

-- One open transfer per project, one open invite per person per project
CREATE UNIQUE INDEX "project_transfers_one_pending_per_project" ON "project_transfers"("project_id") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "project_team_invites_one_pending_user" ON "project_team_invites"("project_id", "user_id") WHERE "status" = 'PENDING' AND "user_id" IS NOT NULL;
CREATE UNIQUE INDEX "project_team_invites_one_pending_email" ON "project_team_invites"("project_id", "email") WHERE "status" = 'PENDING' AND "email" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "project_transfers" ADD CONSTRAINT "project_transfers_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_transfers" ADD CONSTRAINT "project_transfers_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_transfers" ADD CONSTRAINT "project_transfers_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_team_invites" ADD CONSTRAINT "project_team_invites_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_team_invites" ADD CONSTRAINT "project_team_invites_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_team_invites" ADD CONSTRAINT "project_team_invites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
