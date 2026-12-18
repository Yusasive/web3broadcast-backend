-- AlterTable
ALTER TABLE "external_sources"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "integration_method" TEXT NOT NULL DEFAULT 'RSS',
  ADD COLUMN "api_key" TEXT,
  ADD COLUMN "content_types" TEXT[] DEFAULT ARRAY['ARTICLES_NEWS']::TEXT[];
