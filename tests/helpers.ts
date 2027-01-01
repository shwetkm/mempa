import type { Book, BookChapter, ExamGoal, ReviewEvent } from '../src/types/mempa';
import { NO_PLANNER } from '../src/lib/readingPlan';

export const chapter = (id: string, extra: Partial<BookChapter> = {}): BookChapter => ({ id, title: `Chapter ${id}`, minutes: 30, completed: false, blocks: [], ...extra });

export function book(id: string, chapters: BookChapter[], extra: Partial<Book> = {}): Book {
  return {
    id, title: id, author: '', chapterTitle: chapters[0].title, category: '', language: 'en-IN', languageLabel: '', coverTone: 'forest', coverQuote: '',
    sourceKind: 'book', progressPct: 0, minutesLeft: chapters.reduce((s, c) => s + c.minutes, 0), retentionPct: null, nextReviewDays: 1, dueForRecall: false,
    curiosityHook: '', reminderTime: '', keyterms: [], highlights: [], notes: [], chapters, blocks: [], ...extra,
  } as Book;
}

export const event = (bookId: string, title: string, at: string, days: number, passed = true): ReviewEvent => ({
  id: `${bookId}-${title}-${at}`, bookId, reviewSurface: 'chapter_recall', chapterOrSection: title, userResponse: 'x', inputModality: 'text',
  retentionPct: passed ? 80 : 20, passed, intervalAfterDays: days, reviewedAt: at,
});

export const pages = (from: number, to: number, text = 'word '.repeat(200)) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ id: `pdf-p${from + i}`, type: 'paragraph' as const, text }));

export const exam = (extra: Partial<ExamGoal> = {}): ExamGoal => ({ name: 'NEET', date: '2027-04-11', setOn: '2027-01-01', leftOut: [], ...extra });
export const planner = (extra = {}) => ({ ...NO_PLANNER, ...extra });
/** Friday 1 January 2027, 9 in the morning, wherever the tests run */
export const NOW = new Date(2027, 0, 1, 9);
export const on = (month: number, day: number, hour = 9) => new Date(2027, month - 1, day, hour).toISOString();
