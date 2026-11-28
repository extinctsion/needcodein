-- AlterTable
ALTER TABLE "ArticleRevision" ADD COLUMN     "submittedAt" TIMESTAMP(3),
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- Existing revisions were all sent for review when created.
UPDATE "ArticleRevision" SET "submittedAt" = "createdAt" WHERE "status" <> 'DRAFT';

-- At most one open revision per article (not expressible in the Prisma schema).
CREATE UNIQUE INDEX "ArticleRevision_one_open_per_article"
    ON "ArticleRevision"("articleId")
    WHERE "status" IN ('DRAFT', 'PENDING', 'CHANGES_REQUESTED');
