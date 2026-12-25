-- 0004_mempa_user_memories.sql
-- Additive, reversible Personal Memory store for auto-learned & user-curated facts, goals, tastes, and styles.

CREATE TABLE IF NOT EXISTS mempa.user_memories (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  category TEXT NOT NULL CHECK (category IN ('goal', 'taste', 'style', 'fact', 'tension')),
  content TEXT NOT NULL,
  evidence TEXT NOT NULL DEFAULT '',
  source_book_id TEXT REFERENCES mempa.reading_items(id) ON DELETE SET NULL,
  tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  auto_learned BOOLEAN NOT NULL DEFAULT TRUE,
  confidence REAL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mempa_user_memories_ws_cat
  ON mempa.user_memories (workspace_id, category, pinned DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_mempa_user_memories_tags_gin
  ON mempa.user_memories USING GIN (tags);
