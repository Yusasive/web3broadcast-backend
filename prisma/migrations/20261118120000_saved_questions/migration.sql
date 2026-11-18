-- CreateEnum
CREATE TYPE "SavedQuestionType" AS ENUM ('MULTIPLE_CHOICE', 'TRUE_FALSE', 'SINGLE_ANSWER');

-- CreateEnum
CREATE TYPE "QuestionDifficulty" AS ENUM ('EASY', 'MEDIUM', 'ADVANCED');

-- CreateTable
CREATE TABLE "saved_questions" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "type" "SavedQuestionType" NOT NULL,
    "difficulty" "QuestionDifficulty" NOT NULL DEFAULT 'MEDIUM',
    "points" INTEGER NOT NULL DEFAULT 10,
    "topic" TEXT NOT NULL DEFAULT 'General',
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "correct" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "saved_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_question_usages" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "form_id" UUID NOT NULL,
    "added_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_question_usages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_questions_owner_id_created_at_idx" ON "saved_questions"("owner_id", "created_at");

-- CreateIndex
CREATE INDEX "saved_questions_owner_id_topic_idx" ON "saved_questions"("owner_id", "topic");

-- CreateIndex
CREATE INDEX "saved_question_usages_form_id_idx" ON "saved_question_usages"("form_id");

-- CreateIndex
CREATE UNIQUE INDEX "saved_question_usages_question_id_form_id_key" ON "saved_question_usages"("question_id", "form_id");

-- AddForeignKey
ALTER TABLE "saved_questions" ADD CONSTRAINT "saved_questions_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_question_usages" ADD CONSTRAINT "saved_question_usages_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "saved_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_question_usages" ADD CONSTRAINT "saved_question_usages_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

