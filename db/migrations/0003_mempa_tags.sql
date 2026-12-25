-- 0003_mempa_tags.sql
-- Additive, non-destructive book/article-level and page/section-level tags in mempa schema.

ALTER TABLE mempa.reading_items
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS page_tags JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE mempa.takeaways
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'::text[];

CREATE INDEX IF NOT EXISTS idx_mempa_items_tags_gin
  ON mempa.reading_items USING GIN (tags);

CREATE INDEX IF NOT EXISTS idx_mempa_takeaways_tags_gin
  ON mempa.takeaways USING GIN (tags);
