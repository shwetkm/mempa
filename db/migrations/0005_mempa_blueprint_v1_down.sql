-- 0005_mempa_blueprint_v1_down.sql
-- Reversible rollback for 0005_mempa_blueprint_v1.sql (preserves all core 0001–0004 tables & records).

ALTER TABLE mempa.constellation_edges
  DROP COLUMN IF EXISTS inferred_reason,
  DROP COLUMN IF EXISTS provenance;

ALTER TABLE mempa.constellation_edges
  DROP CONSTRAINT IF EXISTS constellation_edges_relation_check;

ALTER TABLE mempa.constellation_edges
  ADD CONSTRAINT constellation_edges_relation_check
    CHECK (relation IN ('reinforces', 'contradicts', 'extends', 'applies_to', 'example_of'));

ALTER TABLE mempa.takeaways
  DROP COLUMN IF EXISTS approved_by_user,
  DROP COLUMN IF EXISTS block_id,
  DROP COLUMN IF EXISTS source_quote,
  DROP COLUMN IF EXISTS applied_confirmed;

ALTER TABLE mempa.review_schedules
  DROP COLUMN IF EXISTS snoozed_until;

ALTER TABLE mempa.reader_profiles
  DROP COLUMN IF EXISTS personalization_enabled,
  DROP COLUMN IF EXISTS notifications_enabled,
  DROP COLUMN IF EXISTS reminder_frequency,
  DROP COLUMN IF EXISTS quiet_hours_end,
  DROP COLUMN IF EXISTS quiet_hours_start,
  DROP COLUMN IF EXISTS quiet_hours_enabled,
  DROP COLUMN IF EXISTS habit_cue,
  DROP COLUMN IF EXISTS coach_style;

ALTER TABLE mempa.user_memories
  DROP COLUMN IF EXISTS source_explanation,
  DROP COLUMN IF EXISTS confirmation_status,
  DROP COLUMN IF EXISTS provenance_type,
  DROP COLUMN IF EXISTS user_id;

DROP TABLE IF EXISTS mempa.assistant_messages;
DROP TABLE IF EXISTS mempa.assistant_conversations;
DROP TABLE IF EXISTS mempa.knowledge_briefs;
DROP TABLE IF EXISTS mempa.item_collections;

ALTER TABLE mempa.reading_items
  DROP COLUMN IF EXISTS source_metadata,
  DROP COLUMN IF EXISTS first_encountered_at,
  DROP COLUMN IF EXISTS snoozed_until,
  DROP COLUMN IF EXISTS archived_at,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS source_type;
