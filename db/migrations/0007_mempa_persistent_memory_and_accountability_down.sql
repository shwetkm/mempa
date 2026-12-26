-- Rollback for Migration 0007 (drops ONLY tables introduced in 0007; preserves all prior tables & user data)

DROP TABLE IF EXISTS mempa.voice_companion_turns;
DROP TABLE IF EXISTS mempa.accountability_checkins;
DROP TABLE IF EXISTS mempa.structured_memories;
DROP TABLE IF EXISTS mempa.reading_bookmarks;
DROP TABLE IF EXISTS mempa.reading_commitments;
