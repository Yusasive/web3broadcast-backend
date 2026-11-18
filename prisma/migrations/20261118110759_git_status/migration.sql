/*
  Warnings:

  - The values [QUIZ] on the enum `DistributionSource` will be removed. If these variants are still used in the database, this will fail.
  - The values [SCHEDULED] on the enum `DistributionStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `failed_attempts` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `failure_category` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `first_failed_at` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `last_failed_at` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `queued_at` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `resolution` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `resolved_at` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `retry_reminder_sent_at` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `retry_scheduled_at` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `retry_state` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `weight` on the `distribution_recipients` table. All the data in the column will be lost.
  - You are about to drop the column `amount_per_recipient` on the `distributions` table. All the data in the column will be lost.
  - You are about to drop the column `description` on the `distributions` table. All the data in the column will be lost.
  - You are about to drop the column `method` on the `distributions` table. All the data in the column will be lost.
  - You are about to drop the column `reminder_sent_at` on the `distributions` table. All the data in the column will be lost.
  - You are about to drop the column `scheduled_at` on the `distributions` table. All the data in the column will be lost.
  - You are about to drop the column `token_ids` on the `distributions` table. All the data in the column will be lost.
  - You are about to drop the column `token_standard` on the `distributions` table. All the data in the column will be lost.
  - You are about to drop the column `total_budget` on the `distributions` table. All the data in the column will be lost.
  - You are about to drop the `distribution_recipient_attempts` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `form_attempts` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `form_drafts` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `form_responses` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `forms` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `saved_question_usages` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `saved_questions` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `wallet_upload_entries` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `wallet_uploads` table. If the table is not empty, all the data it contains will be lost.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "DistributionSource_new" AS ENUM ('CSV', 'AMBASSADOR', 'AIRDROP');
ALTER TABLE "public"."distributions" ALTER COLUMN "source" DROP DEFAULT;
ALTER TABLE "distributions" ALTER COLUMN "source" TYPE "DistributionSource_new" USING ("source"::text::"DistributionSource_new");
ALTER TYPE "DistributionSource" RENAME TO "DistributionSource_old";
ALTER TYPE "DistributionSource_new" RENAME TO "DistributionSource";
DROP TYPE "public"."DistributionSource_old";
ALTER TABLE "distributions" ALTER COLUMN "source" SET DEFAULT 'CSV';
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "DistributionStatus_new" AS ENUM ('DRAFT', 'PENDING', 'PROCESSING', 'COMPLETED', 'PARTIAL_FAIL', 'FAILED');
ALTER TABLE "public"."distributions" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "distributions" ALTER COLUMN "status" TYPE "DistributionStatus_new" USING ("status"::text::"DistributionStatus_new");
ALTER TYPE "DistributionStatus" RENAME TO "DistributionStatus_old";
ALTER TYPE "DistributionStatus_new" RENAME TO "DistributionStatus";
DROP TYPE "public"."DistributionStatus_old";
ALTER TABLE "distributions" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- DropForeignKey
ALTER TABLE "distribution_recipient_attempts" DROP CONSTRAINT "distribution_recipient_attempts_recipient_id_fkey";

-- DropForeignKey
ALTER TABLE "form_attempts" DROP CONSTRAINT "form_attempts_form_id_fkey";

-- DropForeignKey
ALTER TABLE "form_drafts" DROP CONSTRAINT "form_drafts_form_id_fkey";

-- DropForeignKey
ALTER TABLE "form_responses" DROP CONSTRAINT "form_responses_form_id_fkey";

-- DropForeignKey
ALTER TABLE "form_responses" DROP CONSTRAINT "form_responses_user_id_fkey";

-- DropForeignKey
ALTER TABLE "forms" DROP CONSTRAINT "forms_owner_id_fkey";

-- DropForeignKey
ALTER TABLE "project_investors" DROP CONSTRAINT "project_investors_user_id_fkey";

-- DropForeignKey
ALTER TABLE "project_team_members" DROP CONSTRAINT "project_team_members_user_id_fkey";

-- DropForeignKey
ALTER TABLE "saved_question_usages" DROP CONSTRAINT "saved_question_usages_form_id_fkey";

-- DropForeignKey
ALTER TABLE "saved_question_usages" DROP CONSTRAINT "saved_question_usages_question_id_fkey";

-- DropForeignKey
ALTER TABLE "saved_questions" DROP CONSTRAINT "saved_questions_owner_id_fkey";

-- DropForeignKey
ALTER TABLE "wallet_upload_entries" DROP CONSTRAINT "wallet_upload_entries_upload_id_fkey";

-- DropForeignKey
ALTER TABLE "wallet_uploads" DROP CONSTRAINT "wallet_uploads_owner_id_fkey";

-- DropIndex
DROP INDEX "distribution_recipients_distribution_id_failure_category_idx";

-- DropIndex
DROP INDEX "distribution_recipients_failure_category_retry_state_idx";

-- AlterTable
ALTER TABLE "distribution_recipients" DROP COLUMN "failed_attempts",
DROP COLUMN "failure_category",
DROP COLUMN "first_failed_at",
DROP COLUMN "last_failed_at",
DROP COLUMN "queued_at",
DROP COLUMN "resolution",
DROP COLUMN "resolved_at",
DROP COLUMN "retry_reminder_sent_at",
DROP COLUMN "retry_scheduled_at",
DROP COLUMN "retry_state",
DROP COLUMN "weight",
ALTER COLUMN "amount" DROP DEFAULT;

-- AlterTable
ALTER TABLE "distributions" DROP COLUMN "amount_per_recipient",
DROP COLUMN "description",
DROP COLUMN "method",
DROP COLUMN "reminder_sent_at",
DROP COLUMN "scheduled_at",
DROP COLUMN "token_ids",
DROP COLUMN "token_standard",
DROP COLUMN "total_budget";

-- DropTable
DROP TABLE "distribution_recipient_attempts";

-- DropTable
DROP TABLE "form_attempts";

-- DropTable
DROP TABLE "form_drafts";

-- DropTable
DROP TABLE "form_responses";

-- DropTable
DROP TABLE "forms";

-- DropTable
DROP TABLE "saved_question_usages";

-- DropTable
DROP TABLE "saved_questions";

-- DropTable
DROP TABLE "wallet_upload_entries";

-- DropTable
DROP TABLE "wallet_uploads";

-- DropEnum
DROP TYPE "DistributionMethod";

-- DropEnum
DROP TYPE "FailureCategory";

-- DropEnum
DROP TYPE "FormStatus";

-- DropEnum
DROP TYPE "FormType";

-- DropEnum
DROP TYPE "QuestionDifficulty";

-- DropEnum
DROP TYPE "RetryState";

-- DropEnum
DROP TYPE "SavedQuestionType";

-- DropEnum
DROP TYPE "WalletEntrySource";

-- DropEnum
DROP TYPE "WalletEntryStatus";

-- AddForeignKey
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_investors" ADD CONSTRAINT "project_investors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
