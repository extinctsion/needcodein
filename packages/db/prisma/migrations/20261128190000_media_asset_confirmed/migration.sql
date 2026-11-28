-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "confirmedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "MediaAsset_confirmedAt_createdAt_idx" ON "MediaAsset"("confirmedAt", "createdAt");
