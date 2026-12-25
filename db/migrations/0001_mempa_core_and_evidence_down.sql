-- Reversal / Down Migration for 0001_mempa_core_and_evidence.sql
-- Removes ONLY Mempa-owned tables inside the isolated `mempa` schema.
-- Never touches `public` or any root application tables.

DROP TABLE IF EXISTS mempa.constellation_edges;
DROP TABLE IF EXISTS mempa.constellation_nodes;
DROP TABLE IF EXISTS mempa.reading_sessions;
DROP TABLE IF EXISTS mempa.review_schedules;
DROP TABLE IF EXISTS mempa.review_events;
DROP TABLE IF EXISTS mempa.takeaways;
DROP TABLE IF EXISTS mempa.highlights;
DROP TABLE IF EXISTS mempa.reading_items;
DROP TABLE IF EXISTS mempa.collections;
DROP TABLE IF EXISTS mempa.reader_profiles;

DROP SCHEMA IF EXISTS mempa;
