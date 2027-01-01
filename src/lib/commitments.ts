import type {
  Book,
  BookChapter,
  CommitmentCadence,
  CommitmentScopeType,
  ReaderBlock,
  ReadingCheckpoint,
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

export function getAllActiveCommitments(
  commitments: ReadingCommitment[] | undefined,
  books: Book[],
): Array<{ commitment: ReadingCommitment; book: Book }> {
  if (!commitments || commitments.length === 0) return [];
  const bookMap = new Map(books.map((b) => [b.id, b]));
  return commitments
    .filter(
      (c) =>
        (c.status === 'active' || c.status === 'paused') &&
        bookMap.has(c.bookId) &&
        !bookMap.get(c.bookId)?.archived &&
        !bookMap.get(c.bookId)?.finished,
    )
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map((commitment) => ({ commitment, book: bookMap.get(commitment.bookId)! }));
}

export function getPrimaryTodayCommitment(
  commitments: ReadingCommitment[] | undefined,
  books: Book[],
): { commitment: ReadingCommitment; book: Book } | null {
  const all = getAllActiveCommitments(commitments, books).filter(
    (pair) => pair.commitment.status === 'active',
  );
  if (all.length === 0) return null;
  return all[0];
}

/**
 * Splits a long article or book cleanly into N bite-sized BookChapter parts or named checkpoints/milestones
 * balanced by word count while preferring heading boundaries so no thought is cut awkwardly.
 */
export function splitBookIntoSections(
  book: Book,
  rawParts: number,
  minutesPerPart?: number,
  mode: 'parts' | 'checkpoints' = 'parts',
): BookChapter[] {
  const numParts = Math.max(2, Math.min(10, Math.round(rawParts || 3)));
  const labelPrefix = mode === 'checkpoints' ? 'Checkpoint' : 'Part';
  const existingChapters = book.chapters || [];
  const allBlocks: ReaderBlock[] =
    existingChapters.length > 0
      ? existingChapters.flatMap((c) => c.blocks || [])
      : [...(book.blocks || [])];

  if (allBlocks.length === 0) {
    const pagesEach =
      mode === 'checkpoints' && book.totalPages && book.totalPages >= numParts * 2
        ? Math.max(2, Math.round(book.totalPages / numParts))
        : null;
    return Array.from({ length: numParts }, (_, idx) => {
      const pageRange =
        pagesEach && book.totalPages
          ? ` (pp. ${idx * pagesEach + 1}–${idx === numParts - 1 ? book.totalPages : Math.min(book.totalPages, (idx + 1) * pagesEach)})`
          : '';
      return {
        id: `${mode === 'checkpoints' ? 'checkpoint' : 'part'}-${Date.now()}-${idx + 1}`,
        title: `${labelPrefix} ${idx + 1} of ${numParts}${pageRange}`,
        minutes: minutesPerPart || Math.max(5, Math.round((book.minutesLeft || 15) / numParts)),
        blocks: [],
        completed: false,
      };
    });
  }

  const countWords = (text: string) =>
    text.trim().split(/\s+/).filter(Boolean).length || 1;
  const weights = allBlocks.map((b) => Math.max(8, countWords(b.text || '')));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const targetPerPart = totalWeight / numParts;

  const actualParts = Math.min(numParts, allBlocks.length);
  const grouped: ReaderBlock[][] = [];
  let cursor = 0;

  for (let p = 0; p < actualParts; p += 1) {
    const remainingParts = actualParts - p;
    if (remainingParts === 1) {
      grouped.push(allBlocks.slice(cursor));
      break;
    }
    const minEnd = cursor + 1;
    const maxEnd = allBlocks.length - (remainingParts - 1);
    let acc = 0;
    let end = cursor;
    while (end < maxEnd && (end < minEnd || acc < targetPerPart)) {
      acc += weights[end];
      end += 1;
    }
    // Snap cleanly to a nearby heading if one sits right at the split boundary
    if (end < maxEnd && allBlocks[end]?.type !== 'heading') {
      if (end + 1 < maxEnd && allBlocks[end + 1]?.type === 'heading') {
        end += 1;
      } else if (end - 1 > minEnd && allBlocks[end - 1]?.type === 'heading') {
        end -= 1;
      }
    }
    grouped.push(allBlocks.slice(cursor, end));
    cursor = end;
  }

  return grouped.map((blocks, idx) => {
    const firstHeading = blocks.find((b) => b.type === 'heading')?.text?.trim();
    const cleanHeading = firstHeading
      ? firstHeading.length > 38
        ? `${firstHeading.slice(0, 38)}…`
        : firstHeading
      : '';
    const partWords = blocks.reduce((sum, b) => sum + countWords(b.text || ''), 0);
    const estMins = minutesPerPart || Math.max(3, Math.round(partWords / 190));
    return {
      id: `${mode === 'checkpoints' ? 'checkpoint' : 'part'}-${Date.now()}-${idx + 1}`,
      title: cleanHeading
        ? `${labelPrefix} ${idx + 1} · ${cleanHeading}`
        : `${labelPrefix} ${idx + 1} of ${grouped.length}`,
      minutes: estMins,
      blocks,
      completed: false,
    };
  });
}

function extractChapterPageBounds(chapter: Book['chapters'][number]): { start?: number; end?: number } {
  const nums: number[] = [];
  for (const blk of chapter.blocks || []) {
    const m = String(blk.id || '').match(/(?:-p|page-)(\d+)(?:\.\d+)?$/i);
    if (m) nums.push(Number(m[1]));
  }
  if (nums.length === 0) return {};
  return { start: Math.min(...nums), end: Math.max(...nums) };
}

/**
 * Builds non-destructive reading Checkpoints (milestones) layered ON TOP OF a book's
 * original chapters/pages — NEVER alters, renames, or deletes `book.chapters`!
 * For PDFs, ALWAYS attaches exact `startPage` and `endPage` so checkpoints work natively
 * inside the rendered PDF viewer (milestone rail, start/end page banners, and one-click jump).
 */
export function buildBookCheckpoints(
  book: Book,
  rawCount: number,
  minutesPerCheckpoint?: number,
): ReadingCheckpoint[] {
  const chapters = book.chapters || [];
  const totalPages = book.pdfPageCount || book.totalPages || 0;
  const isPdf = Boolean(book.pdfStorageKey || book.format === 'pdf');
  const currentPage = book.lastPdfPage || book.currentPage || 0;
  const totalRemainingMins = Math.max(
    10,
    book.minutesLeft || chapters.reduce((s, c) => s + (c.minutes || 8), 0) || 30,
  );
  const nowId = Date.now();

  // Case A: Multi-chapter book (>= 2 chapters) -> group real chapters into N checkpoints cleanly,
  // AND preserve exact PDF page bounds whenever this is a PDF/page-tracked book!
  if (chapters.length >= 2) {
    const count = Math.max(2, Math.min(chapters.length, Math.min(8, Math.round(rawCount || 3))));
    const perGroup = Math.ceil(chapters.length / count);
    const out: ReadingCheckpoint[] = [];
    let cursor = 0;
    let idx = 0;
    while (cursor < chapters.length) {
      const slice = chapters.slice(cursor, Math.min(chapters.length, cursor + perGroup));
      const startNum = cursor + 1;
      const endNum = cursor + slice.length;

      let startPage: number | undefined;
      let endPage: number | undefined;
      if (isPdf && totalPages >= 2) {
        const bounds = slice.map(extractChapterPageBounds);
        const validStarts = bounds.map((b) => b.start).filter((n): n is number => typeof n === 'number');
        const validEnds = bounds.map((b) => b.end).filter((n): n is number => typeof n === 'number');
        if (validStarts.length > 0 && validEnds.length > 0) {
          startPage = Math.min(...validStarts);
          endPage = Math.max(...validEnds);
        } else {
          startPage = Math.max(1, Math.floor((cursor / chapters.length) * totalPages) + 1);
          endPage = Math.min(totalPages, Math.max(startPage, Math.round((endNum / chapters.length) * totalPages)));
        }
      }

      const chapterSpanLabel =
        slice.length === 1
          ? `Ch. ${startNum} · ${slice[0].title.replace(/^Chapter\s+\d+\s*[·:-]?\s*/i, '').slice(0, 22)}`
          : `Ch. ${startNum}–${endNum}`;
      const rangeLabel =
        startPage && endPage
          ? `pp. ${startPage}–${endPage} · ${chapterSpanLabel}`
          : chapterSpanLabel;
      const mins =
        minutesPerCheckpoint ||
        Math.max(4, slice.reduce((s, c) => s + (c.minutes || 6), 0));
      const allDone =
        slice.every((c) => c.completed) || (Boolean(endPage) && currentPage >= (endPage as number));
      const targetPct =
        endPage && totalPages > 0
          ? Math.round((endPage / totalPages) * 100)
          : Math.round((endNum / chapters.length) * 100);
      out.push({
        id: `cp-${nowId}-${idx + 1}`,
        index: idx + 1,
        title: `Checkpoint ${idx + 1}`,
        rangeLabel,
        chapterIds: slice.map((c) => c.id),
        ...(startPage ? { startPage } : {}),
        ...(endPage ? { endPage } : {}),
        targetPct,
        minutes: mins,
        completed: allDone,
      });
      cursor += slice.length;
      idx += 1;
    }
    return out;
  }

  // Case B: Page-tracked book or PDF with known page count -> clean page milestones (instant even on 1000-page PDFs!)
  const count = Math.max(2, Math.min(8, Math.round(rawCount || 4)));
  if (totalPages >= count * 2) {
    const pagesPerCp = Math.ceil(totalPages / count);
    return Array.from({ length: count }, (_, idx) => {
      const startPage = idx * pagesPerCp + 1;
      const endPage = idx === count - 1 ? totalPages : Math.min(totalPages, (idx + 1) * pagesPerCp);
      const targetPct = Math.round((endPage / totalPages) * 100);
      const mins = minutesPerCheckpoint || Math.max(5, Math.round(totalRemainingMins / count));
      return {
        id: `cp-${nowId}-${idx + 1}`,
        index: idx + 1,
        title: `Checkpoint ${idx + 1}`,
        rangeLabel: `pp. ${startPage}–${endPage}`,
        startPage,
        endPage,
        targetPct,
        minutes: mins,
        completed: currentPage >= endPage,
      };
    });
  }

  // Case C: Single-chapter long web article -> clean percentage milestones
  return Array.from({ length: count }, (_, idx) => {
    const startPct = Math.round((idx / count) * 100);
    const targetPct = Math.round(((idx + 1) / count) * 100);
    const mins = minutesPerCheckpoint || Math.max(5, Math.round(totalRemainingMins / count));
    return {
      id: `cp-${nowId}-${idx + 1}`,
      index: idx + 1,
      title: `Checkpoint ${idx + 1}`,
      rangeLabel: `${startPct}%–${targetPct}%`,
      targetPct,
      minutes: mins,
      completed: (book.progressPct || 0) >= targetPct,
    };
  });
}
