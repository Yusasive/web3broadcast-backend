-- AlterTable
ALTER TABLE "project_team_members" DROP COLUMN "avatar_key",
DROP COLUMN "name",
DROP COLUMN "profile_links",
DROP COLUMN "role",
ADD COLUMN     "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "user_id" UUID NOT NULL;

-- CreateTable
CREATE TABLE "project_investors" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_investors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_investors_project_id_idx" ON "project_investors"("project_id");

-- CreateIndex
CREATE INDEX "project_investors_user_id_idx" ON "project_investors"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_investors_project_id_user_id_key" ON "project_investors"("project_id", "user_id");

-- CreateIndex
CREATE INDEX "project_team_members_user_id_idx" ON "project_team_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_team_members_project_id_user_id_key" ON "project_team_members"("project_id", "user_id");

-- AddForeignKey
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_investors" ADD CONSTRAINT "project_investors_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_investors" ADD CONSTRAINT "project_investors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
