-- 0003_mempa_tags_down.sql
-- Reversible rollback for book/article and page-level tags.

DROP INDEX IF EXISTS mempa.idx_mempa_takeaways_tags_gin;
DROP INDEX IF EXISTS mempa.idx_mempa_items_tags_gin;

ALTER TABLE mempa.takeaways
  DROP COLUMN IF EXISTS tags;

ALTER TABLE mempa.reading_items
  DROP COLUMN IF EXISTS page_tags,
  DROP COLUMN IF EXISTS tags;
