-- Mempa Core & Evidence-Based Review Schema (Forward / Additive Migration 0001)
-- Isolated inside dedicated `mempa` schema so root application tables are never touched.
-- Fully idempotent (safe to re-run) and paired with 0001_mempa_core_and_evidence_down.sql.

CREATE SCHEMA IF NOT EXISTS mempa;

-- 1. Reader profile, goals & language preferences
CREATE TABLE IF NOT EXISTS mempa.reader_profiles (
  user_id                        TEXT PRIMARY KEY,
  reader_types                   TEXT[] NOT NULL DEFAULT ARRAY['deep-learner'],
  topics                         TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  custom_topics                  TEXT,
  formats                        TEXT[] NOT NULL DEFAULT ARRAY['Books & PDFs', 'Web Articles & Newsletters'],
  default_reading_mode           TEXT NOT NULL DEFAULT 'remember'
                                   CHECK (default_reading_mode IN ('remember', 'reflect', 'leisure')),
  preferred_explanation_language TEXT NOT NULL DEFAULT 'en-IN',
  preferred_audio_language       TEXT NOT NULL DEFAULT 'en-IN',
  preferred_tts_speaker          TEXT NOT NULL DEFAULT 'simran_en_customer',
  yearly_book_goal               INT NOT NULL DEFAULT 12 CHECK (yearly_book_goal BETWEEN 1 AND 500),
  daily_goal_minutes             INT NOT NULL DEFAULT 15 CHECK (daily_goal_minutes BETWEEN 5 AND 240),
  ritual_time                    TEXT DEFAULT '21:00',
  ritual_label                   TEXT DEFAULT 'Before bed',
  streak_freezes                 INT NOT NULL DEFAULT 2,
  onboarding_completed           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at                     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Nested collections (arbitrary depth via self-referencing parent_id)
CREATE TABLE IF NOT EXISTS mempa.collections (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  parent_id            TEXT REFERENCES mempa.collections(id) ON DELETE SET NULL,
  name                 TEXT NOT NULL,
  tone                 TEXT NOT NULL DEFAULT 'forest',
  default_reading_mode TEXT CHECK (default_reading_mode IN ('remember', 'reflect', 'leisure')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rl_collections_user_parent
  ON mempa.collections (user_id, parent_id);

-- 3. Reading items: physical books, digital books, PDFs, EPUBs, Kindle, scanned pages & web articles
CREATE TABLE IF NOT EXISTS mempa.reading_items (
  id                             TEXT PRIMARY KEY,
  user_id                        TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  collection_id                  TEXT REFERENCES mempa.collections(id) ON DELETE SET NULL,
  title                          TEXT NOT NULL,
  author                         TEXT NOT NULL DEFAULT '',
  category                       TEXT NOT NULL DEFAULT 'Reading',
  format                         TEXT NOT NULL DEFAULT 'digital_book'
                                   CHECK (format IN ('physical_book', 'digital_book', 'pdf', 'epub', 'kindle', 'scanned_page', 'web_article')),
  source_url                     TEXT,
  total_pages                    INT CHECK (total_pages IS NULL OR total_pages >= 0),
  current_page                   INT NOT NULL DEFAULT 0 CHECK (current_page >= 0),
  progress_pct                   INT NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  book_metadata                  JSONB NOT NULL DEFAULT '{}'::JSONB,
  source_language                TEXT NOT NULL DEFAULT 'en-IN',
  preferred_explanation_language TEXT,
  preferred_audio_language       TEXT,
  reading_mode                   TEXT NOT NULL DEFAULT 'remember'
                                   CHECK (reading_mode IN ('remember', 'reflect', 'leisure')),
  curiosity_hook                 TEXT,
  pronunciation_dict_id          TEXT,
  finished                       BOOLEAN NOT NULL DEFAULT FALSE,
  finished_at                    TIMESTAMPTZ,
  last_opened_at                 TIMESTAMPTZ,
  is_sample                      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at                     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rl_items_user_col
  ON mempa.reading_items (user_id, collection_id);
CREATE INDEX IF NOT EXISTS idx_rl_items_user_opened
  ON mempa.reading_items (user_id, last_opened_at DESC);

-- 4. Highlights & inline notes anchored to chapter/section, page, or text block
CREATE TABLE IF NOT EXISTS mempa.highlights (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  item_id            TEXT NOT NULL REFERENCES mempa.reading_items(id) ON DELETE CASCADE,
  chapter_or_section TEXT,
  page_number        INT,
  block_id           TEXT,
  quote_text         TEXT NOT NULL,
  note_text          TEXT,
  source_kind        TEXT NOT NULL DEFAULT 'reader'
                       CHECK (source_kind IN ('reader', 'pdf', 'handwritten_margin', 'kindle', 'physical_photo')),
  pdf_rects          JSONB,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rl_highlights_item
  ON mempa.highlights (item_id, page_number);

-- 5. Takeaways & reflections with source anchors + user application example
CREATE TABLE IF NOT EXISTS mempa.takeaways (
  id                       TEXT PRIMARY KEY,
  user_id                  TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  item_id                  TEXT NOT NULL REFERENCES mempa.reading_items(id) ON DELETE CASCADE,
  kind                     TEXT NOT NULL DEFAULT 'recall_takeaway'
                             CHECK (kind IN ('recall_takeaway', 'reflection', 'followup')),
  chapter_or_section       TEXT,
  page_number              INT,
  prompt_question          TEXT,
  distilled_takeaway       TEXT NOT NULL,
  user_explanation         TEXT,
  user_application_example TEXT,
  companion_feedback       TEXT,
  detected_language        TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at               TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_rl_takeaways_user_item
  ON mempa.takeaways (user_id, item_id, created_at DESC);

-- 6. Immutable evidence log of every review / recall / 60s practice attempt
CREATE TABLE IF NOT EXISTS mempa.review_events (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  item_id            TEXT NOT NULL REFERENCES mempa.reading_items(id) ON DELETE CASCADE,
  takeaway_id        TEXT REFERENCES mempa.takeaways(id) ON DELETE SET NULL,
  review_surface     TEXT NOT NULL
                       CHECK (review_surface IN ('chapter_recall', 'daily_ritual', 'blitz_60s', 'scheduled_checkin')),
  chapter_or_section TEXT,
  page_number        INT,
  prompt_question    TEXT,
  user_response      TEXT NOT NULL,
  detected_language  TEXT,
  input_modality     TEXT NOT NULL DEFAULT 'text' CHECK (input_modality IN ('voice', 'text')),
  core_idea_prob     REAL CHECK (core_idea_prob BETWEEN 0 AND 1),
  mastery_score      REAL CHECK (mastery_score BETWEEN 0 AND 4),
  memory_gap         TEXT,
  retention_pct      INT NOT NULL CHECK (retention_pct BETWEEN 0 AND 100),
  passed             BOOLEAN NOT NULL,
  interval_before_d  INT,
  interval_after_d   INT,
  model_latency_ms   INT,
  raw_grader_payload JSONB,
  reviewed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rl_review_events_user_time
  ON mempa.review_events (user_id, reviewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_rl_review_events_item_time
  ON mempa.review_events (item_id, reviewed_at DESC);

-- 7. Active spaced-repetition schedule per item (or per takeaway)
CREATE TABLE IF NOT EXISTS mempa.review_schedules (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  item_id              TEXT NOT NULL REFERENCES mempa.reading_items(id) ON DELETE CASCADE,
  takeaway_id          TEXT REFERENCES mempa.takeaways(id) ON DELETE CASCADE,
  last_review_event_id TEXT REFERENCES mempa.review_events(id) ON DELETE SET NULL,
  status               TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'mastered')),
  interval_days        INT NOT NULL DEFAULT 1 CHECK (interval_days >= 1),
  stability            REAL NOT NULL DEFAULT 1.8,
  ease_factor          REAL NOT NULL DEFAULT 2.5,
  review_count         INT NOT NULL DEFAULT 0,
  lapse_count          INT NOT NULL DEFAULT 0,
  last_retention_pct   INT CHECK (last_retention_pct IS NULL OR last_retention_pct BETWEEN 0 AND 100),
  last_reviewed_at     TIMESTAMPTZ,
  due_at               TIMESTAMPTZ NOT NULL,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, item_id, takeaway_id)
);
CREATE INDEX IF NOT EXISTS idx_rl_schedules_due
  ON mempa.review_schedules (user_id, status, due_at);

-- 8. Daily reading activity log (evidence for streak, active days & actual reading pace)
CREATE TABLE IF NOT EXISTS mempa.reading_sessions (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  item_id          TEXT REFERENCES mempa.reading_items(id) ON DELETE SET NULL,
  local_date       DATE NOT NULL,
  duration_seconds INT NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  pages_read       INT NOT NULL DEFAULT 0 CHECK (pages_read >= 0),
  used_audio       BOOLEAN NOT NULL DEFAULT FALSE,
  ritual_completed BOOLEAN NOT NULL DEFAULT FALSE,
  freeze_used      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rl_sessions_user_date
  ON mempa.reading_sessions (user_id, local_date DESC);

-- 9. Living Idea Constellation (custom nodes, layout positions & typed ontology edges)
CREATE TABLE IF NOT EXISTS mempa.constellation_nodes (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('book', 'idea', 'theme')),
  item_id    TEXT REFERENCES mempa.reading_items(id) ON DELETE CASCADE,
  label      TEXT NOT NULL,
  summary    TEXT NOT NULL DEFAULT '',
  tone       TEXT,
  pos_x      REAL,
  pos_y      REAL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mempa.constellation_edges (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES mempa.reader_profiles(user_id) ON DELETE CASCADE,
  source_node_id TEXT NOT NULL REFERENCES mempa.constellation_nodes(id) ON DELETE CASCADE,
  target_node_id TEXT NOT NULL REFERENCES mempa.constellation_nodes(id) ON DELETE CASCADE,
  relation       TEXT NOT NULL
                   CHECK (relation IN ('reinforces', 'contradicts', 'extends', 'applies_to', 'example_of')),
  strength       REAL NOT NULL DEFAULT 0.75 CHECK (strength BETWEEN 0 AND 1),
  confidence     REAL CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
  note           TEXT NOT NULL DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, source_node_id, target_node_id)
);

-- Additive migration guards (safe if re-applied on partially evolved tables)
ALTER TABLE mempa.reading_items
  ADD COLUMN IF NOT EXISTS format TEXT NOT NULL DEFAULT 'digital_book',
  ADD COLUMN IF NOT EXISTS total_pages INT,
  ADD COLUMN IF NOT EXISTS current_page INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS book_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  ADD COLUMN IF NOT EXISTS source_language TEXT NOT NULL DEFAULT 'en-IN',
  ADD COLUMN IF NOT EXISTS preferred_explanation_language TEXT,
  ADD COLUMN IF NOT EXISTS preferred_audio_language TEXT;

ALTER TABLE mempa.takeaways
  ADD COLUMN IF NOT EXISTS chapter_or_section TEXT,
  ADD COLUMN IF NOT EXISTS page_number INT,
  ADD COLUMN IF NOT EXISTS user_application_example TEXT;
