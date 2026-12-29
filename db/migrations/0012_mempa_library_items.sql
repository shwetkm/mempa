-- Migration 0012: one row for every article, link, PDF and paper book, kept per reader.
-- Additive & idempotent. mempa.workspace_snapshots is left as it is, as a copy from before.
-- The app also creates these on first use (api/_lib/library.js), so keep the two the same.

CREATE SCHEMA IF NOT EXISTS mempa;

CREATE TABLE IF NOT EXISTS mempa.library_items (
  user_id      TEXT NOT NULL,
  id           TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'digital_book',
  title        TEXT NOT NULL,
  author       TEXT NOT NULL DEFAULT '',
  url          TEXT,
  status       TEXT NOT NULL DEFAULT 'to_read',
  progress_pct INT NOT NULL DEFAULT 0,
  shelf_ids    JSONB NOT NULL DEFAULT '[]',
  data         JSONB NOT NULL,
  saved_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at   TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS mempa.library_state (
  user_id    TEXT PRIMARY KEY,
  data       JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
