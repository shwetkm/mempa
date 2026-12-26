-- Migration 0007: Persistent Memory, Reading Commitments, Bookmarks, Voice Turns, and Accountability Check-ins
-- Additive & idempotent: preserves all existing mempa.* tables, user records, and reading history.
-- DO NOT run against production without explicit approval and a tested development branch run first.

CREATE SCHEMA IF NOT EXISTS mempa;

-- 1. Reading Commitments (optional per item; never forced for every saved read)
CREATE TABLE IF NOT EXISTS mempa.reading_commitments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('whole_item', 'selected_sections', 'time_boxed')),
  scope_label TEXT NOT NULL,
  target_chapter_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_minutes_per_session INTEGER NOT NULL DEFAULT 15 CHECK (target_minutes_per_session BETWEEN 5 AND 180),
  cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekdays', 'three_per_week', 'weekends', 'custom')),
  schedule_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_time_window TEXT NOT NULL DEFAULT 'Evening (8:30 PM)',
  target_date DATE,
  estimated_sessions INTEGER NOT NULL DEFAULT 1,
  obstacle TEXT,
  obstacle_note TEXT,
  check_in_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'cancelled')),
  paused_until DATE,
  reschedule_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mempa_commitments_user_status
  ON mempa.reading_commitments (user_id, status, target_date);

-- 2. Reader Bookmarks (persisted per user + book)
CREATE TABLE IF NOT EXISTS mempa.reading_bookmarks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  chapter_id TEXT,
  chapter_title TEXT,
  block_id TEXT,
  page_number INTEGER,
  scroll_pct REAL,
  excerpt TEXT,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mempa_bookmarks_user_book
  ON mempa.reading_bookmarks (user_id, book_id, created_at DESC);

-- 3. Structured Persistent Memory (5 categories + strict origin & epistemic stage separation)
-- Strictly distinguishes user_said vs observed_activity vs system_inferred;
-- never claims recalled or applied without supporting evidence.
CREATE TABLE IF NOT EXISTS mempa.structured_memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('learned', 'personal', 'connected', 'evolving', 'applied')),
  origin TEXT NOT NULL CHECK (origin IN ('user_said', 'observed_activity', 'system_inferred')),
  epistemic_stage TEXT NOT NULL DEFAULT 'saved' CHECK (epistemic_stage IN ('saved', 'read', 'understood', 'recalled', 'applied')),
  content TEXT NOT NULL,
  evidence_quote TEXT,
  source_book_id TEXT,
  source_book_title TEXT,
  related_book_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence REAL NOT NULL DEFAULT 0.85 CHECK (confidence >= 0.0 AND confidence <= 1.0),
  user_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  user_corrected BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mempa_structured_memories_user_cat
  ON mempa.structured_memories (user_id, category, updated_at DESC)
  WHERE deleted_at IS NULL;

-- 4. User-Approved Accountability Check-Ins & Missed-Session Resolutions
CREATE TABLE IF NOT EXISTS mempa.accountability_checkins (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  commitment_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  checkin_date DATE NOT NULL,
  trigger_reason TEXT NOT NULL CHECK (trigger_reason IN ('missed_session', 'approaching_target', 'weekly_rhythm', 'user_requested')),
  resolution TEXT NOT NULL CHECK (resolution IN ('rescheduled', 'lighter_today', 'paused', 'resumed_reading', 'logged_obstacle', 'dismissed')),
  user_note TEXT,
  previous_target_date DATE,
  new_target_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mempa_accountability_checkins_user_date
  ON mempa.accountability_checkins (user_id, checkin_date DESC);

-- 5. Persistent Voice Companion Conversation Turns
CREATE TABLE IF NOT EXISTS mempa.voice_companion_turns (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'mempa')),
  text TEXT NOT NULL,
  modality TEXT NOT NULL CHECK (modality IN ('voice', 'text')),
  language_code TEXT,
  surface TEXT NOT NULL,
  book_id TEXT,
  book_title TEXT,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mempa_voice_turns_user_created
  ON mempa.voice_companion_turns (user_id, created_at DESC);
