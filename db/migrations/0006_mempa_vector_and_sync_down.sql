-- =============================================================================
-- mempa Migration 0006 DOWN: Revert snapshots, sessions, reflections & embeddings
-- =============================================================================

DROP INDEX IF EXISTS mempa.idx_mempa_knowledge_embeddings_hnsw;
DROP INDEX IF EXISTS mempa.idx_mempa_knowledge_embeddings_user_item;
DROP TABLE IF EXISTS mempa.knowledge_embeddings;

DROP TABLE IF EXISTS mempa.weekly_reflections;

DROP INDEX IF EXISTS mempa.idx_mempa_reading_sessions_user_date;
DROP TABLE IF EXISTS mempa.reading_sessions;

DROP TABLE IF EXISTS mempa.workspace_snapshots;
