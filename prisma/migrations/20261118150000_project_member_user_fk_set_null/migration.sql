-- project_team_members.user_id / project_investors.user_id are nullable and should
-- survive user deletion (SET NULL). The schema already declares this; the FKs did not.
ALTER TABLE "project_team_members" DROP CONSTRAINT "project_team_members_user_id_fkey";
ALTER TABLE "project_investors" DROP CONSTRAINT "project_investors_user_id_fkey";
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "project_investors" ADD CONSTRAINT "project_investors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
