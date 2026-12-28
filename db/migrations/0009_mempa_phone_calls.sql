-- Migration 0009: people who asked Mempa to ring their phone at reading time
-- Additive & idempotent. DO NOT run against production without explicit approval.

CREATE SCHEMA IF NOT EXISTS mempa;

CREATE TABLE IF NOT EXISTS mempa.phone_calls (
  user_id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  call_time TEXT NOT NULL,
  time_zone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  lang TEXT NOT NULL DEFAULT 'en',
  book TEXT NOT NULL,
  page INTEGER NOT NULL DEFAULT 0,
  minutes INTEGER NOT NULL DEFAULT 8,
  -- False when they only asked for one call now
  daily BOOLEAN NOT NULL DEFAULT TRUE,
  read_on TEXT,
  called_on TEXT,
  next_call_at TIMESTAMPTZ,
  last_status TEXT,
  last_reply TEXT,
  last_attempt TEXT,
  last_at TIMESTAMPTZ,
  -- Times rung again after a missed call
  tries INTEGER NOT NULL DEFAULT 0,
  book_id TEXT NOT NULL DEFAULT '',
  -- Browsers that show "your page is ready" while the phone rings
  devices JSONB NOT NULL DEFAULT '[]',
  agreed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE mempa.phone_calls ADD COLUMN IF NOT EXISTS tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mempa.phone_calls ADD COLUMN IF NOT EXISTS book_id TEXT NOT NULL DEFAULT '';
ALTER TABLE mempa.phone_calls ADD COLUMN IF NOT EXISTS devices JSONB NOT NULL DEFAULT '[]';
