-- 0005_mempa_blueprint_v1.sql
-- Additive, idempotent, reversible migration evolving mempa schema for the Product Experience Blueprint:
--   1. Source-aware reading item metadata, status (to_read/reading/finished/archived), and first_encountered_at
--   2. Many-to-many item_collections join table (lightweight folders without duplicating items)
--   3. Editable Knowledge Synthesis Briefs (knowledge_briefs)
--   4. Optional Assistant conversations & messages (never auto-saved as long-term memory)
--   5. Transparent provenance & confirmation workflow on user_memories
--   6. Adaptive Reading Coach preferences & quiet hours on reader_profiles
--   7. Review snoozing, user-confirmed idea application, and `learned_from` ontology relation

-- 1. Source-aware reading items
ALTER TABLE mempa.reading_items
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'book_nonfiction'
    CHECK (source_type IN ('book_nonfiction', 'fiction', 'research_paper', 'article_essay', 'textbook_pdf', 'physical_book')),
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'to_read'
    CHECK (status IN ('to_read', 'reading', 'finished', 'archived')),
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS first_encountered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS source_metadata JSONB NOT NULL DEFAULT '{}'::JSONB;

-- 2. Many-to-many collections per reading item
CREATE TABLE IF NOT EXISTS mempa.item_collections (
  user_id       TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  item_id       TEXT NOT NULL REFERENCES mempa.reading_items(id) ON DELETE CASCADE,
  collection_id TEXT NOT NULL REFERENCES mempa.collections(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, item_id, collection_id)
);
CREATE INDEX IF NOT EXISTS idx_mempa_item_collections_col
  ON mempa.item_collections (user_id, collection_id);

-- Backfill existing single collection_id into item_collections safely
INSERT INTO mempa.item_collections (user_id, item_id, collection_id)
SELECT user_id, id, collection_id
FROM mempa.reading_items
WHERE collection_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- 3. Editable Knowledge Synthesis Briefs
CREATE TABLE IF NOT EXISTS mempa.knowledge_briefs (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  title              TEXT NOT NULL,
  question           TEXT NOT NULL,
  scope              TEXT NOT NULL DEFAULT 'selected' CHECK (scope IN ('selected', 'library')),
  source_item_ids    TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  overview           TEXT NOT NULL DEFAULT '',
  key_themes         JSONB NOT NULL DEFAULT '[]'::JSONB,
  agreements         JSONB NOT NULL DEFAULT '[]'::JSONB,
  disagreements      JSONB NOT NULL DEFAULT '[]'::JSONB,
  user_notes_section JSONB NOT NULL DEFAULT '[]'::JSONB,
  knowledge_gaps     JSONB NOT NULL DEFAULT '[]'::JSONB,
  source_links       JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mempa_knowledge_briefs_user
  ON mempa.knowledge_briefs (user_id, updated_at DESC);

-- 4. Contextual & Library Assistant Conversations (explicitly separated from long-term user memory)
CREATE TABLE IF NOT EXISTS mempa.assistant_conversations (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  title           TEXT NOT NULL DEFAULT 'Conversation',
  scope           TEXT NOT NULL DEFAULT 'library' CHECK (scope IN ('source', 'selected', 'library')),
  source_item_ids TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mempa.assistant_messages (
  id                      TEXT PRIMARY KEY,
  conversation_id         TEXT NOT NULL REFERENCES mempa.assistant_conversations(id) ON DELETE CASCADE,
  user_id                 TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  role                    TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content                 TEXT NOT NULL,
  selected_passage        TEXT,
  source_grounding        JSONB NOT NULL DEFAULT '[]'::JSONB,
  user_notes_referenced   JSONB NOT NULL DEFAULT '[]'::JSONB,
  analysis_note           TEXT,
  external_knowledge_used BOOLEAN NOT NULL DEFAULT FALSE,
  uncertainty_note        TEXT,
  saved_as                TEXT CHECK (saved_as IS NULL OR saved_as IN ('note', 'takeaway', 'brief')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mempa_assistant_messages_conv
  ON mempa.assistant_messages (conversation_id, created_at ASC);

-- 5. Provenance & confirmation controls on Personal Context memories
ALTER TABLE mempa.user_memories
  ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS provenance_type TEXT NOT NULL DEFAULT 'inferred'
    CHECK (provenance_type IN ('explicit', 'observed', 'inferred')),
  ADD COLUMN IF NOT EXISTS confirmation_status TEXT NOT NULL DEFAULT 'pending_confirmation'
    CHECK (confirmation_status IN ('confirmed', 'pending_confirmation', 'dismissed')),
  ADD COLUMN IF NOT EXISTS source_explanation TEXT NOT NULL DEFAULT '';

-- 6. Adaptive Reading Coach & Quiet Hours on reader_profiles
ALTER TABLE mempa.reader_profiles
  ADD COLUMN IF NOT EXISTS coach_style TEXT NOT NULL DEFAULT 'gentle'
    CHECK (coach_style IN ('gentle', 'balanced', 'accountable')),
  ADD COLUMN IF NOT EXISTS habit_cue TEXT DEFAULT 'After dinner, read for 10 minutes',
  ADD COLUMN IF NOT EXISTS quiet_hours_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS quiet_hours_start TEXT DEFAULT '22:30',
  ADD COLUMN IF NOT EXISTS quiet_hours_end TEXT DEFAULT '07:00',
  ADD COLUMN IF NOT EXISTS reminder_frequency TEXT NOT NULL DEFAULT 'daily'
    CHECK (reminder_frequency IN ('daily', 'weekdays', 'weekly', 'off')),
  ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS personalization_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- 7. Snooze support on review_schedules, application confirmation & source quotes on takeaways
ALTER TABLE mempa.review_schedules
  ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ;

ALTER TABLE mempa.takeaways
  ADD COLUMN IF NOT EXISTS applied_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS source_quote TEXT,
  ADD COLUMN IF NOT EXISTS block_id TEXT,
  ADD COLUMN IF NOT EXISTS approved_by_user BOOLEAN NOT NULL DEFAULT TRUE;

-- 8. Constellation `learned_from` relation & provenance columns
ALTER TABLE mempa.constellation_edges
  DROP CONSTRAINT IF EXISTS constellation_edges_relation_check;

ALTER TABLE mempa.constellation_edges
  ADD CONSTRAINT constellation_edges_relation_check
    CHECK (relation IN ('reinforces', 'contradicts', 'extends', 'applies_to', 'example_of', 'learned_from'));

ALTER TABLE mempa.constellation_edges
  ADD COLUMN IF NOT EXISTS provenance TEXT NOT NULL DEFAULT 'user' CHECK (provenance IN ('user', 'inferred')),
  ADD COLUMN IF NOT EXISTS inferred_reason TEXT NOT NULL DEFAULT '';
