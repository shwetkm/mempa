-- Migration 0011: weekdays a reader has marked as days off, when Mempa must not ring
-- Additive & idempotent. DO NOT run against production without explicit approval.

ALTER TABLE mempa.phone_calls ADD COLUMN IF NOT EXISTS days_off JSONB NOT NULL DEFAULT '[]';
