-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "proposedTags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Track" ADD COLUMN     "publishedAt" TIMESTAMP(3);

-- Tracks that already exist are live.
UPDATE "Track" SET "publishedAt" = CURRENT_TIMESTAMP;
