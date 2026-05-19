-- CreateEnum
CREATE TYPE "ResearchPaperStatus" AS ENUM ('DRAFT', 'UNDER_REVIEW', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ResearchDocumentType" AS ENUM ('PDF', 'LATEX', 'DOCX');

-- CreateEnum
CREATE TYPE "ResearchPrivacyLevel" AS ENUM ('PRIVATE', 'PUBLIC');

-- CreateEnum
CREATE TYPE "InstitutionRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CareerEntryStatus" AS ENUM ('SAVED', 'DRAFT');

-- AlterTable: research_papers — add status, document type, privacy, and authorship fields
ALTER TABLE "research_papers"
  ADD COLUMN "status"                    "ResearchPaperStatus"  NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN "document_type"             "ResearchDocumentType",
  ADD COLUMN "privacy_level"             "ResearchPrivacyLevel" NOT NULL DEFAULT 'PUBLIC',
  ADD COLUMN "category"                  TEXT,
  ADD COLUMN "primary_author"            TEXT,
  ADD COLUMN "institutional_affiliation" TEXT;

CREATE INDEX "research_papers_status_idx"        ON "research_papers"("status");
CREATE INDEX "research_papers_privacy_level_idx" ON "research_papers"("privacy_level");

-- CreateTable: research_paper_versions
CREATE TABLE "research_paper_versions" (
  "id"             UUID           NOT NULL DEFAULT gen_random_uuid(),
  "paper_id"       UUID           NOT NULL,
  "version_number" INTEGER        NOT NULL,
  "paper_key"      TEXT           NOT NULL,
  "change_note"    TEXT,
  "uploaded_by_id" UUID           NOT NULL,
  "created_at"     TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "research_paper_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "research_paper_versions_paper_id_version_number_key"
  ON "research_paper_versions"("paper_id", "version_number");
CREATE INDEX "research_paper_versions_paper_id_idx"
  ON "research_paper_versions"("paper_id");

ALTER TABLE "research_paper_versions"
  ADD CONSTRAINT "research_paper_versions_paper_id_fkey"
    FOREIGN KEY ("paper_id")       REFERENCES "research_papers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "research_paper_versions_uploaded_by_id_fkey"
    FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id")           ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable: researcher_education
CREATE TABLE "researcher_education" (
  "id"                  UUID           NOT NULL DEFAULT gen_random_uuid(),
  "researcher_id"       UUID           NOT NULL,
  "institution"         TEXT           NOT NULL,
  "degree_type"         TEXT           NOT NULL,
  "year_of_graduation"  INTEGER,
  "location"            TEXT,
  "created_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"          TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "researcher_education_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "researcher_education_researcher_id_idx"
  ON "researcher_education"("researcher_id");

ALTER TABLE "researcher_education"
  ADD CONSTRAINT "researcher_education_researcher_id_fkey"
    FOREIGN KEY ("researcher_id") REFERENCES "researcher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: researcher_awards
CREATE TABLE "researcher_awards" (
  "id"            UUID           NOT NULL DEFAULT gen_random_uuid(),
  "researcher_id" UUID           NOT NULL,
  "award_title"   TEXT           NOT NULL,
  "institution"   TEXT           NOT NULL,
  "year_received" INTEGER,
  "official_link" TEXT,
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"    TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "researcher_awards_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "researcher_awards_researcher_id_idx"
  ON "researcher_awards"("researcher_id");

ALTER TABLE "researcher_awards"
  ADD CONSTRAINT "researcher_awards_researcher_id_fkey"
    FOREIGN KEY ("researcher_id") REFERENCES "researcher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: linked_institutions
CREATE TABLE "linked_institutions" (
  "id"             UUID                       NOT NULL DEFAULT gen_random_uuid(),
  "researcher_id"  UUID                       NOT NULL,
  "organization"   TEXT                       NOT NULL,
  "role_title"     TEXT                       NOT NULL,
  "is_primary"     BOOLEAN                    NOT NULL DEFAULT false,
  "request_status" "InstitutionRequestStatus" NOT NULL DEFAULT 'PENDING',
  "created_at"     TIMESTAMPTZ(6)             NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"     TIMESTAMPTZ(6)             NOT NULL,
  CONSTRAINT "linked_institutions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "linked_institutions_researcher_id_idx"
  ON "linked_institutions"("researcher_id");

ALTER TABLE "linked_institutions"
  ADD CONSTRAINT "linked_institutions_researcher_id_fkey"
    FOREIGN KEY ("researcher_id") REFERENCES "researcher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: research_grants
CREATE TABLE "research_grants" (
  "id"                UUID           NOT NULL DEFAULT gen_random_uuid(),
  "researcher_id"     UUID           NOT NULL,
  "project_title"     TEXT           NOT NULL,
  "funding_body"      TEXT           NOT NULL,
  "grant_amount"      DECIMAL(20,2),
  "grant_currency"    TEXT           NOT NULL DEFAULT 'USD',
  "verification_link" TEXT,
  "created_at"        TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"        TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "research_grants_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "research_grants_researcher_id_idx"
  ON "research_grants"("researcher_id");

ALTER TABLE "research_grants"
  ADD CONSTRAINT "research_grants_researcher_id_fkey"
    FOREIGN KEY ("researcher_id") REFERENCES "researcher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: career_roadmap
CREATE TABLE "career_roadmap" (
  "id"               UUID                NOT NULL DEFAULT gen_random_uuid(),
  "researcher_id"    UUID                NOT NULL,
  "appointment_type" TEXT                NOT NULL,
  "position_title"   TEXT                NOT NULL,
  "organization"     TEXT                NOT NULL,
  "start_date"       DATE                NOT NULL,
  "end_date"         DATE,
  "is_present"       BOOLEAN             NOT NULL DEFAULT false,
  "research_focus"   TEXT,
  "link_email"       TEXT,
  "image_key"        TEXT,
  "status"           "CareerEntryStatus" NOT NULL DEFAULT 'DRAFT',
  "created_at"       TIMESTAMPTZ(6)      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"       TIMESTAMPTZ(6)      NOT NULL,
  CONSTRAINT "career_roadmap_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "career_roadmap_researcher_id_start_date_idx"
  ON "career_roadmap"("researcher_id", "start_date" DESC);

ALTER TABLE "career_roadmap"
  ADD CONSTRAINT "career_roadmap_researcher_id_fkey"
    FOREIGN KEY ("researcher_id") REFERENCES "researcher_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
