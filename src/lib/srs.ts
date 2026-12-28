import type { Book, PrismRecallAnswers } from '../types/mempa';

export type SrsScheduleResult = {
  retentionPct: number;
  masteryScore: number; // 0..4 continuous calibrated score
  coreProbability: number; // 0..1 calibrated probability
  masteryLabel: string;
  plainSummary: string;
  nextReviewDays: number;
  nextReviewLabel: string;
  dueAt: string;
  gapLabel: string;
  forgettingCurve: Array<{ day: number; strength: number }>;
};

export const RECALL_PASS_THRESHOLD = 70;

const GAP_LABELS: Record<string, string> = {
  none: 'You nailed both the idea and why it matters.',
  missed_mechanism: 'Next time, mention how or why it works.',
  missed_example: 'Add one concrete example next time to lock it in.',
  surface_only: 'Go one level deeper than the headline term next time.',
  factual_slip: 'Double-check one small detail from the chapter.',
};

const MASTERY_LABELS = ['Needs review', 'Early grasp', 'Partial', 'Solid', 'Deep grasp'];

/**
 * Converts calibrated recall scores into an adaptive spaced-repetition interval,
 * concrete due date (`dueAt`), plain-language summary, and forgetting curve.
 */
export function computePrismSrsSchedule(
  answers: PrismRecallAnswers,
  previousIntervalDays = 1,
  now = new Date(),
): SrsScheduleResult {
  const coreProb = clamp(answers.core_idea_grasped?.noul ?? 0.65, 0, 1);
  const rawScore = clamp(answers.mastery_level?.score ?? coreProb * 3.8, 0, 4);
  const gapKey = answers.memory_gap?.choice || 'none';

  const retentionPct = Math.round(clamp((coreProb * 0.45 + (rawScore / 4) * 0.55) * 100, 15, 99));

  let nextReviewDays: number;
  if (rawScore < 1.2) {
    nextReviewDays = 1;
  } else if (rawScore < 2.2) {
    nextReviewDays = Math.max(2, Math.round(previousIntervalDays * 1.4));
  } else if (rawScore < 3.1) {
    nextReviewDays = Math.max(4, Math.round(previousIntervalDays * 2.1 + 2));
  } else if (rawScore < 3.6) {
    nextReviewDays = Math.max(8, Math.round(previousIntervalDays * 2.7 + 4));
  } else {
    nextReviewDays = Math.min(30, Math.max(14, Math.round(previousIntervalDays * 3.2 + 7)));
  }

  const dueDate = new Date(now.getTime() + nextReviewDays * 24 * 60 * 60 * 1000);
  const dueAt = dueDate.toISOString();

  const nextReviewLabel = formatDueLabel(dueAt, now);
  const masteryLabel = MASTERY_LABELS[Math.min(4, Math.max(0, Math.round(rawScore)))];
  const gapLabel = GAP_LABELS[gapKey] || gapKey.replace(/_/g, ' ');

  const plainSummary =
    retentionPct >= 85
      ? `${masteryLabel} — you captured the core idea clearly. ${gapLabel}`
      : retentionPct >= RECALL_PASS_THRESHOLD
        ? `${masteryLabel} — you got the main idea. ${gapLabel}`
        : `${masteryLabel} — worth a quick revisit tomorrow. ${gapLabel}`;

  const stability = Math.max(1.8, nextReviewDays * 1.35);
  const forgettingCurve = [0, 1, 3, 7, 14, 21, 30].map((day) => ({
    day,
    strength: Math.round(Math.exp(-day / stability) * 100),
  }));

  return {
    retentionPct,
    masteryScore: Number(rawScore.toFixed(2)),
    coreProbability: Number(coreProb.toFixed(3)),
    masteryLabel,
    plainSummary,
    nextReviewDays,
    nextReviewLabel,
    dueAt,
    gapLabel,
    forgettingCurve,
  };
}

/**
 * Evaluates whether a book is actually due for recall right now based on its `dueAt` timestamp.
 * Books in "Just Enjoy" (`leisure`) or "Light Reflection" (`reflect`) mode are never nagged as due.
 */
export function isBookDueNow(book: Book, nowMs = Date.now()): boolean {
  if (book.archived) return false;
  if (book.readingMode === 'leisure') return false;
  // Light-reflection books are only asked about once the reader has chosen to explain them.
  if (book.readingMode === 'reflect' && !book.dueAt) return false;
  if (book.snoozedUntil) {
    const snoozeMs = Date.parse(book.snoozedUntil);
    if (!Number.isNaN(snoozeMs) && nowMs < snoozeMs) return false;
  }
  if (book.dueAt) {
    const dueMs = Date.parse(book.dueAt);
    if (!Number.isNaN(dueMs)) return nowMs >= dueMs;
  }
  return Boolean(book.dueForRecall);
}

/**
 * Formats a concrete due timestamp relative to now (e.g. "Due now", "Tomorrow", "In 4 days").
 */
export function formatDueLabel(dueAt?: string, now = new Date()): string {
  if (!dueAt) return 'Not scheduled yet';
  const dueMs = Date.parse(dueAt);
  if (Number.isNaN(dueMs)) return 'Not scheduled yet';
  const diffDays = Math.ceil((dueMs - now.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return 'Due now';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays <= 6) return `In ${diffDays} days`;
  if (diffDays <= 13) return `In ${diffDays} days`;
  return `In ${diffDays} days`;
}

/**
 * Formats an ISO timestamp into a human-friendly relative string (handles legacy plain strings safely).
 */
export function formatTimestamp(value: string, now = new Date()): string {
  if (!value) return '';
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return value;
  const diffSec = Math.max(0, Math.floor((now.getTime() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}
