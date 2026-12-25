-- Reversal / Down Migration for 0002_mempa_structured_feedback.sql

ALTER TABLE mempa.review_events
  DROP COLUMN IF EXISTS missed_nuance,
  DROP COLUMN IF EXISTS understood_summary;

ALTER TABLE mempa.takeaways
  DROP COLUMN IF EXISTS missed_nuance,
  DROP COLUMN IF EXISTS understood_summary;
