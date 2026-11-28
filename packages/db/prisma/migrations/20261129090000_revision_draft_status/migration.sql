-- AlterEnum
-- On its own: Postgres can't use a new enum value in the transaction that adds it.
ALTER TYPE "RevisionStatus" ADD VALUE 'DRAFT' BEFORE 'PENDING';
