-- =============================================================================
-- mempa Migration 0006: Neon Cloud Snapshots, Sessions, Weekly Reflections & pgvector
-- Strictly additive, idempotent, reversible (paired with 0006_mempa_vector_and_sync_down.sql)
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS mempa;

-- 1. Full lossless workspace snapshots for instant cross-device restore
CREATE TABLE IF NOT EXISTS mempa.workspace_snapshots (
  user_id        TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL DEFAULT 6,
  snapshot_json  JSONB NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Structured reading session logs (Blueprint Sec 10 & 12: observed behavior & habit metrics)
CREATE TABLE IF NOT EXISTS mempa.reading_sessions (
  id                     TEXT PRIMARY KEY,
  user_id                TEXT NOT NULL,
  item_id                TEXT REFERENCES mempa.reading_items(id) ON DELETE SET NULL,
  started_at             TIMESTAMPTZ NOT NULL,
  ended_at               TIMESTAMPTZ NOT NULL,
  duration_seconds       INTEGER NOT NULL DEFAULT 60,
  local_date             TEXT NOT NULL,
  completed_meaningfully BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mempa_reading_sessions_user_date
  ON mempa.reading_sessions(user_id, local_date DESC);

-- 3. Calm weekly reflections (Blueprint Sec 14, Phase 2)
CREATE TABLE IF NOT EXISTS mempa.weekly_reflections (
  id                    TEXT PRIMARY KEY,
  user_id               TEXT NOT NULL,
  week_key              TEXT NOT NULL,
  what_stood_out        TEXT NOT NULL,
  idea_to_carry_forward TEXT,
  pace_feeling          TEXT NOT NULL DEFAULT 'just_right'
                        CHECK (pace_feeling IN ('too_fast', 'just_right', 'room_for_more')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, week_key)
);

-- 4. Semantic / Vector Knowledge Embeddings (Blueprint Sec 13)
CREATE TABLE IF NOT EXISTS mempa.knowledge_embeddings (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL,
  item_id         TEXT REFERENCES mempa.reading_items(id) ON DELETE CASCADE,
  chunk_kind      TEXT NOT NULL CHECK (chunk_kind IN ('source_passage', 'highlight', 'note', 'takeaway', 'brief')),
  source_title    TEXT NOT NULL DEFAULT '',
  source_location TEXT NOT NULL DEFAULT '',
  content_text    TEXT NOT NULL,
  embedding_model TEXT NOT NULL DEFAULT 'local-semantic-768',
  embedding_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mempa_knowledge_embeddings_user_item
  ON mempa.knowledge_embeddings(user_id, item_id);

-- 5. Enable Neon pgvector extension & HNSW cosine index when available on host
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
  ALTER TABLE mempa.knowledge_embeddings
    ADD COLUMN IF NOT EXISTS embedding vector(768);
  CREATE INDEX IF NOT EXISTS idx_mempa_knowledge_embeddings_hnsw
    ON mempa.knowledge_embeddings
    USING hnsw (embedding vector_cosine_ops);
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pgvector extension unavailable on this host; falling back cleanly to embedding_json.';
END
$$;
