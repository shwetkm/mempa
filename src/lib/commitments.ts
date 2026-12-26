import type {
  Book,
  CommitmentCadence,
  CommitmentScopeType,
  ReadingCommitment,
} from '../types/mempa';

export const CADENCE_LABELS: Record<CommitmentCadence, string> = {
  daily: 'Daily',
  weekdays: 'Weekdays (Mon–Fri)',
  three_per_week: '3× per week',
  weekends: 'Weekends (Sat–Sun)',
  custom: 'Custom days',
};

export const DAY_SHORT_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function localDateIso(offsetDays = 0): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftTargetDate(isoDate: string | null | undefined, deltaDays: number): string {
  const base = isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
    ? new Date(`${isoDate}T12:00:00`)
    : new Date();
  base.setHours(12, 0, 0, 0);
  base.setDate(base.getDate() + deltaDays);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const day = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatCommitmentDate(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Gentle pace · no fixed date';
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function daysUntilDate(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86_400_000);
}

export function sessionsPerWeekForCadence(
  cadence: CommitmentCadence,
  scheduleDays?: number[],
): number {
  if (cadence === 'daily') return 7;
  if (cadence === 'weekdays') return 5;
  if (cadence === 'three_per_week') return 3;
  if (cadence === 'weekends') return 2;
  const validDays = (scheduleDays || []).filter((d) => d >= 0 && d <= 6);
  return Math.max(1, Math.min(7, validDays.length || 3));
}

export function estimateRemainingMinutesForScope(
  book: Book,
  scopeType: CommitmentScopeType,
  targetChapterIds?: string[],
  timeBoxMinutes = 20,
): number {
  if (scopeType === 'time_boxed') {
    return Math.max(10, timeBoxMinutes);
  }
  const chapters = book.chapters || [];
  if (scopeType === 'selected_sections' && targetChapterIds && targetChapterIds.length > 0) {
    const selected = chapters.filter((c) => targetChapterIds.includes(c.id));
    if (selected.length > 0) {
      return Math.max(5, selected.reduce((sum, c) => sum + Math.max(5, c.minutes || 8), 0));
    }
  }
  const incompleteChapters = chapters.filter((c) => !c.completed);
  if (incompleteChapters.length > 0) {
    const chapterSum = incompleteChapters.reduce((sum, c) => sum + Math.max(5, c.minutes || 8), 0);
    return Math.max(book.minutesLeft || 10, chapterSum);
  }
  if (book.totalPages && book.totalPages > 0) {
    const remPages = Math.max(1, book.totalPages - (book.currentPage || 0));
    return Math.max(10, Math.round(remPages * 1.5));
  }
  return Math.max(10, book.minutesLeft || 25);
}

export type ComputedCommitmentPlan = {
  estimatedMinutes: number;
  estimatedSessions: number;
  projectedDate: string;
  isRealistic: boolean;
  gentleWarning: string | null;
  scheduleSummary: string;
};

export function computeCommitmentPlan(params: {
  book: Book;
  scopeType: CommitmentScopeType;
  targetChapterIds?: string[];
  targetMinutesPerSession: number;
  cadence: CommitmentCadence;
  scheduleDays?: number[];
  preferredTimeWindow: string;
  targetDate: string | null;
}): ComputedCommitmentPlan {
  const perSession = Math.max(5, Math.min(120, params.targetMinutesPerSession || 15));
  const estimatedMinutes = estimateRemainingMinutesForScope(
    params.book,
    params.scopeType,
    params.targetChapterIds,
    perSession,
  );
  const estimatedSessions = Math.max(1, Math.ceil(estimatedMinutes / perSession));
  const perWeek = sessionsPerWeekForCadence(params.cadence, params.scheduleDays);
  const neededCalendarDays = Math.max(1, Math.ceil((estimatedSessions / perWeek) * 7));
  const projectedDate = localDateIso(neededCalendarDays);

  let isRealistic = true;
  let gentleWarning: string | null = null;
  if (params.targetDate) {
    const delta = daysUntilDate(params.targetDate);
    if (delta !== null && delta < 0) {
      isRealistic = false;
      gentleWarning = 'That target date is in the past — let’s move it forward to a calmer date.';
    } else if (delta !== null && delta + 1 < neededCalendarDays) {
      const availableSessions = Math.max(1, Math.floor(((delta + 1) / 7) * perWeek));
      const requiredMins = Math.ceil(estimatedMinutes / availableSessions);
      if (requiredMins > perSession * 1.45) {
        isRealistic = false;
        gentleWarning = `Finishing by ${formatCommitmentDate(params.targetDate)} would take ~${requiredMins} min/session. Aiming for ${formatCommitmentDate(projectedDate)} keeps your ${perSession}-min rhythm sustainable.`;
      }
    }
  }

  const cadenceText =
    params.cadence === 'custom' && params.scheduleDays && params.scheduleDays.length > 0
      ? params.scheduleDays.map((d) => DAY_SHORT_LABELS[d]).join(', ')
      : CADENCE_LABELS[params.cadence];
  const scheduleSummary = `${perSession} min · ${cadenceText}${params.preferredTimeWindow ? ` (${params.preferredTimeWindow})` : ''}`;

  return {
    estimatedMinutes,
    estimatedSessions,
    projectedDate,
    isRealistic,
    gentleWarning,
    scheduleSummary,
  };
}

export function getActiveCommitmentForBook(
  commitments: ReadingCommitment[] | undefined,
  bookId: string,
): ReadingCommitment | null {
  if (!commitments || commitments.length === 0) return null;
  return (
    commitments.find((c) => c.bookId === bookId && (c.status === 'active' || c.status === 'paused')) ||
    null
  );
}

export function getPrimaryTodayCommitment(
  commitments: ReadingCommitment[] | undefined,
  books: Book[],
): { commitment: ReadingCommitment; book: Book } | null {
  if (!commitments || commitments.length === 0) return null;
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const active = commitments
    .filter((c) => c.status === 'active' && bookMap.has(c.bookId) && !bookMap.get(c.bookId)?.archived && !bookMap.get(c.bookId)?.finished)
    .sort((a, b) => {
      if (a.targetDate && b.targetDate) return a.targetDate.localeCompare(b.targetDate);
      if (a.targetDate) return -1;
      if (b.targetDate) return 1;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
  if (active.length === 0) return null;
  const book = bookMap.get(active[0].bookId)!;
  return { commitment: active[0], book };
}
