-- Additive Migration 0002: Structured Source-Grounded Recall Feedback
-- Adds `understood_summary` and `missed_nuance` columns cleanly without touching existing rows.

ALTER TABLE mempa.takeaways
  ADD COLUMN IF NOT EXISTS understood_summary TEXT,
  ADD COLUMN IF NOT EXISTS missed_nuance TEXT;

ALTER TABLE mempa.review_events
  ADD COLUMN IF NOT EXISTS understood_summary TEXT,
  ADD COLUMN IF NOT EXISTS missed_nuance TEXT;
