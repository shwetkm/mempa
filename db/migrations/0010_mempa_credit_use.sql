-- Migration 0010: how much Sarvam credit was used each day, so one busy day cannot run up the bill
-- Additive & idempotent. Amounts are in thousandths of a rupee. "who" is a scrambled id, never an address or email.

CREATE SCHEMA IF NOT EXISTS mempa;

CREATE TABLE IF NOT EXISTS mempa.credit_use (
  day TEXT NOT NULL,
  who TEXT NOT NULL,
  spent INTEGER NOT NULL DEFAULT 0,
  cap INTEGER NOT NULL,
  PRIMARY KEY (day, who)
);
