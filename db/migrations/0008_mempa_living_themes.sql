-- Migration 0008: Living Themes (Auto-Evolving Syntheses & Conflict/Evolution Timelines) + Persisted Derived Insights
-- Additive & idempotent: preserves all existing mempa.* tables, user records, and reading history.
-- DO NOT run against production without explicit approval and a tested development branch run first.

CREATE SCHEMA IF NOT EXISTS mempa;

-- 1. Living Themes: Bounded durable mental-model pillars that evolve incrementally as the user reads
CREATE TABLE IF NOT EXISTS mempa.living_themes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  theme_key TEXT NOT NULL,
  theme_name TEXT NOT NULL,
  current_understanding TEXT NOT NULL,
  evolution_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_book_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_book_titles JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_trigger_book_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, theme_key)
);

CREATE INDEX IF NOT EXISTS idx_mempa_living_themes_user_updated
  ON mempa.living_themes (user_id, updated_at DESC);

-- 2. Persisted Derived Insights: Cross-read connections, playbooks, patterns, and open questions linked to Living Themes
CREATE TABLE IF NOT EXISTS mempa.derived_insights (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  theme_key TEXT NOT NULL DEFAULT 'core ideas',
  theme_name TEXT NOT NULL DEFAULT 'Core Ideas',
  kind TEXT NOT NULL CHECK (kind IN ('connection', 'playbook', 'pattern', 'question')),
  title TEXT NOT NULL,
  insight TEXT NOT NULL,
  actionable_step TEXT,
  source_book_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_book_titles JSONB NOT NULL DEFAULT '[]'::jsonb,
  applied BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL DEFAULT 'synthesize_button' CHECK (created_by IN ('voice_agent', 'synthesize_button', 'auto_distill')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mempa_derived_insights_user_theme
  ON mempa.derived_insights (user_id, theme_key, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_mempa_derived_insights_user_updated
  ON mempa.derived_insights (user_id, updated_at DESC);
