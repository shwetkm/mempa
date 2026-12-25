-- 0004_mempa_user_memories_down.sql
-- Reversible rollback for mempa.user_memories.

DROP INDEX IF EXISTS mempa.idx_mempa_user_memories_tags_gin;
DROP INDEX IF EXISTS mempa.idx_mempa_user_memories_ws_cat;
DROP TABLE IF EXISTS mempa.user_memories;
