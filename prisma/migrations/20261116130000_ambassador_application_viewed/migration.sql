-- AlterTable
ALTER TABLE "ambassador_applications" ADD COLUMN "viewed_at" TIMESTAMPTZ(6);

-- Anything already past the "new" stage has been looked at.
UPDATE "ambassador_applications" SET "viewed_at" = "updated_at" WHERE "status" <> 'pending';
