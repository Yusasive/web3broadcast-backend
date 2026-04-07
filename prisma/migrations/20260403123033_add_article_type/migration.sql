-- CreateEnum
CREATE TYPE "ArticleType" AS ENUM ('ARTICLE', 'NEWS', 'INSIGHT', 'PROJECT_UPDATE');

-- AlterTable
ALTER TABLE "articles" ADD COLUMN     "type" "ArticleType" NOT NULL DEFAULT 'ARTICLE';

-- CreateIndex
CREATE INDEX "articles_type_idx" ON "articles"("type");
