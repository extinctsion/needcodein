-- Hand-written: generated full-text columns for search (docs/search.md), like Article's.
ALTER TABLE "Topic" ADD COLUMN "searchVector" tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce("title", '')), 'A') ||
    setweight(to_tsvector('english', coalesce("summary", '')), 'B')
) STORED;

ALTER TABLE "Tag" ADD COLUMN "searchVector" tsvector GENERATED ALWAYS AS (
    to_tsvector('english', coalesce("name", '') || ' ' || replace(coalesce("slug", ''), '-', ' '))
) STORED;

CREATE INDEX "Topic_searchVector_idx" ON "Topic" USING GIN ("searchVector");
CREATE INDEX "Tag_searchVector_idx" ON "Tag" USING GIN ("searchVector");
