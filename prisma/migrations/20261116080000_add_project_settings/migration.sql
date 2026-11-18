-- AlterTable
ALTER TABLE "projects" ADD COLUMN "token_name" TEXT,
ADD COLUMN "token_standard" TEXT,
ADD COLUMN "show_applicant_counts" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "show_team" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "show_tokenomics" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "allow_watchlist" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "project_audits" ADD COLUMN "notes" TEXT;
