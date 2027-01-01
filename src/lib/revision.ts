import type { Book, BookChapter, ReviewEvent } from '../types/mempa';

const DAY_MS = 86_400_000;
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const daysBetween = (from: Date, to: Date) => Math.round((dayStart(to) - dayStart(from)) / DAY_MS);

/** What the reader last said about one chapter, and when Mempa asks about it again */
export type ChapterReview = {
  book: Book;
  chapter: BookChapter;
  event: ReviewEvent;
  dueAt: Date;
  isDue: boolean;
  /** The last answer was wrong, or the reader said it did not stick */
  isWeak: boolean;
  times: number;
};

/** With an exam ahead, a gap is never longer than a quarter of the days left, so every chapter comes back before it. */
export function gapBeforeExam(days: number, from: Date, examDate?: string | null): number {
  const left = examDate ? daysBetween(from, new Date(`${examDate}T12:00:00`)) : 0;
  return left > 0 ? Math.max(1, Math.min(days, Math.floor(left / 4))) : days;
}

/** Due from early morning, so something explained tonight is ready with tomorrow's tea. */
export function dueDate(event: Pick<ReviewEvent, 'reviewedAt' | 'intervalAfterDays'>, examDate?: string | null): Date {
  const from = new Date(event.reviewedAt);
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + gapBeforeExam(event.intervalAfterDays || 1, from, examDate), 4);
}

/**
 * The newest answer for each chapter decides when that chapter is asked about again.
 * One date for a whole book would let chapter 2 push chapter 1 out of sight.
 */
export function chapterReviews(params: { books: Book[]; events: ReviewEvent[]; examDate?: string | null; now?: Date }): ChapterReview[] {
  const now = params.now || new Date();
  const books = new Map(params.books.filter((b) => !b.archived).map((b) => [b.id, b]));
  const byChapter = new Map<string, ChapterReview>();
  const newestFirst = params.events
    .filter((e) => e.reviewSurface !== 'blitz_60s' && Number.isFinite(Date.parse(e.reviewedAt)))
    .sort((a, b) => Date.parse(b.reviewedAt) - Date.parse(a.reviewedAt));
  for (const event of newestFirst) {
    const book = books.get(event.bookId);
    if (!book) continue;
    const chapter = book.chapters.find((c) => c.title === event.chapterOrSection) || (book.chapters.length === 1 ? book.chapters[0] : undefined);
    if (!chapter) continue;
    const key = `${book.id}::${chapter.id}`;
    const known = byChapter.get(key);
    if (known) {
      known.times += 1;
      continue;
    }
    const dueAt = dueDate(event, params.examDate);
    const isQuiet = book.readingMode === 'leisure' || Boolean(book.snoozedUntil && Date.parse(book.snoozedUntil) > now.getTime());
    byChapter.set(key, { book, chapter, event, dueAt, isDue: !isQuiet && dueAt <= now, isWeak: !event.passed, times: 1 });
  }
  // What went wrong comes first, then what has waited longest.
  return [...byChapter.values()].sort((a, b) => Number(b.isWeak) - Number(a.isWeak) || a.dueAt.getTime() - b.dueAt.getTime());
}

/** When a book next has anything to ask about, from all of its chapters */
export function nextDueAt(book: Book, events: ReviewEvent[], examDate?: string | null): string | undefined {
  const dates = chapterReviews({ books: [{ ...book, archived: false }], events, examDate }).map((r) => r.dueAt.getTime());
  return dates.length ? new Date(Math.min(...dates)).toISOString() : undefined;
}

/**
 * Days until a chapter that was just explained well comes back. The first time, and right after being told the answer,
 * it is the next day: repeating something a minute later is not remembering it.
 */
export function gapAfterAnswer(last: Pick<ReviewEvent, 'passed' | 'reviewedAt'> | null, suggested: number, now = new Date()): number {
  if (!last) return 1;
  if (last.passed) return suggested;
  return daysBetween(new Date(last.reviewedAt), now) < 1 ? 1 : Math.min(3, suggested);
}

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || [];

/** Mempa can only check an answer against the book's own words. A paper book without photos of its pages has none. */
export function hasTextToCheck(book: Pick<Book, 'format'>, chapter: Pick<BookChapter, 'blocks'>): boolean {
  const words = (chapter.blocks || []).reduce((sum, b) => sum + wordsOf(b.text || '').length, 0);
  return words >= (book.format === 'physical_book' ? 40 : 15);
}

/** The server reads at most 40,000 characters, and a textbook chapter can be three times that. */
const MAX_PASSAGE = 38_000;

/** The parts of a chapter an answer should be checked against: all of it, or the pages closest to what was said. */
export function passageToCheck(blocks: Array<{ text: string }>, said: string): string {
  const texts = blocks.map((b) => b.text || '');
  if (texts.join('\n').length <= MAX_PASSAGE) return texts.join('\n');
  const wanted = new Set(wordsOf(said));
  const inHowMany = new Map<string, number>();
  const words = texts.map((text) => new Set(wordsOf(text)));
  for (const set of words) for (const w of set) if (wanted.has(w)) inHowMany.set(w, (inHowMany.get(w) || 0) + 1);
  // A word found on every page says nothing about which page is meant.
  const score = words.map((set) => [...wanted].reduce((sum, w) => sum + (set.has(w) ? Math.log(1 + texts.length / inHowMany.get(w)!) : 0), 0));
  const best = texts.map((_, i) => i).sort((a, b) => score[b] - score[a] || a - b);
  const kept = new Set<number>();
  let size = 0;
  for (const i of best) {
    if (size + texts[i].length + 1 > MAX_PASSAGE) continue;
    kept.add(i);
    size += texts[i].length + 1;
  }
  if (!kept.size) return texts[best[0]].slice(0, MAX_PASSAGE);
  return texts.filter((_, i) => kept.has(i)).join('\n');
}
