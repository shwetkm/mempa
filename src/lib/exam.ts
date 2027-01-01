import type { Book, BookChapter, ExamGoal, ReadingPlannerSettings } from '../types/mempa';
import { readShare } from './minutesLeft';
import { dateKey, fromKey, MAX_STUDY_DAY, minutesToFinish } from './readingPlan';
import { daysBetween, type ChapterReview } from './revision';

/** The last part before the exam is for going over things, not for new chapters: a fifth of the time, 45 days at most. */
export function examDates(exam: ExamGoal, now = new Date()) {
  const day = fromKey(exam.date);
  const daysLeft = daysBetween(now, day);
  const total = Math.max(0, daysBetween(fromKey(exam.setOn), day));
  const revisionDays = total < 5 ? 0 : Math.min(45, Math.max(1, Math.round(total * 0.2)));
  const before = (days: number) => dateKey(new Date(day.getFullYear(), day.getMonth(), day.getDate() - days, 12));
  /** The last day to study, and the day every chapter should have been read once */
  const eve = before(1);
  return { daysLeft, revisionDays, eve, readBy: before(1 + revisionDays) };
}

export const examBooks = (books: Book[], exam: ExamGoal, sampleId = '') =>
  books.filter((b) => !b.archived && b.id !== sampleId && !exam.leftOut.includes(b.id));

export type ExamPace = {
  state: 'empty' | 'done' | 'onTime' | 'tight' | 'late' | 'today' | 'over';
  daysLeft: number;
  revisionDays: number;
  readBy: string;
  minutesLeft: number;
  /** Null when it is not finished before the exam */
  finishOn: string | null;
  /** Minutes a day that would finish in time. Null when it already does, or when no sensible day would. */
  minutesNeeded: number | null;
};

/** Whether the syllabus will be read in time, at the pace the reader has chosen. */
export function examPace(params: {
  exam: ExamGoal;
  books: Book[];
  settings: ReadingPlannerSettings;
  minutes: { weekday: number; weekend: number };
  minutesReadToday: number;
  now?: Date;
}): ExamPace {
  const { exam, books, settings, minutes } = params;
  const now = params.now || new Date();
  const { daysLeft, revisionDays, eve, readBy } = examDates(exam, now);
  const minutesLeft = books.filter((b) => !b.finished && !settings.later.includes(b.id)).reduce((sum, b) => sum + minutesToFinish(b), 0);
  const base = { daysLeft, revisionDays, readBy, minutesLeft, finishOn: null, minutesNeeded: null };
  if (daysLeft < 0) return { ...base, state: 'over' };
  if (daysLeft === 0) return { ...base, state: 'today' };
  if (!books.length) return { ...base, state: 'empty' };
  if (!minutesLeft) return { ...base, state: 'done' };

  const today = dateKey(now);
  const target = readBy >= today ? readBy : eve;
  let left = minutesLeft;
  let finishOn: string | null = null;
  let studyDays = 0;
  for (const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12); dateKey(d) <= eve; d.setDate(d.getDate() + 1)) {
    const weekday = d.getDay();
    if (settings.daysOff.includes(weekday)) continue;
    const date = dateKey(d);
    if (date <= target) studyDays += 1;
    const usual = settings.minutesPerDay ?? (weekday === 0 || weekday === 6 ? minutes.weekend : minutes.weekday);
    left -= Math.max(0, usual - (date === today ? params.minutesReadToday : 0));
    if (left <= 0 && !finishOn) finishOn = date;
  }
  const state = !finishOn ? 'late' : finishOn > target ? 'tight' : 'onTime';
  const needed = Math.ceil((minutesLeft + Math.min(params.minutesReadToday, minutesLeft)) / Math.max(1, studyDays) / 5) * 5;
  return { ...base, state, finishOn, minutesNeeded: state === 'onTime' || !studyDays || needed > MAX_STUDY_DAY ? null : needed };
}

export type ChapterState = 'unread' | 'read' | 'remembered' | 'weak' | 'due';
export type ExamChapter = { book: Book; chapter: BookChapter; state: ChapterState; isRead: boolean; review?: ChapterReview };

/** Every chapter of the syllabus, and how well it is known */
export function examChapters(books: Book[], reviews: ChapterReview[]): ExamChapter[] {
  const byChapter = new Map(reviews.map((r) => [`${r.book.id}::${r.chapter.id}`, r]));
  return books.flatMap((book) =>
    book.chapters.map((chapter) => {
      const review = byChapter.get(`${book.id}::${chapter.id}`);
      // The cover of a chapter is often skipped, so nearly all of its pages is all of it.
      const isRead = readShare(book, chapter) >= 0.9;
      const state: ChapterState = review ? (review.isWeak ? 'weak' : review.isDue ? 'due' : 'remembered') : isRead ? 'read' : 'unread';
      return { book, chapter, state, isRead, review };
    }),
  );
}

/** Chapters ticked off by hand, for paper books and for what was read elsewhere. Minutes left follow from them. */
export function markChapter(book: Book, chapterId: string, isRead: boolean): Book {
  const chapters = book.chapters.map((c) => (c.id === chapterId ? { ...c, completed: isRead } : c));
  const next: Book = { ...book, finished: false, chapters };
  if (!isRead && book.pdfPageCount) {
    const pages = new Set((chapters.find((c) => c.id === chapterId)?.blocks || []).map((b) => Number(b.id.match(/(?:-p|page-)(\d+)(?:\.\d+)?$/i)?.[1] || 0)));
    const base = book.pdfReadBase || 0;
    // Spell out the pages counted together, so this chapter's can be taken away.
    const read = new Set([...Array.from({ length: base }, (_, i) => i + 1), ...(book.pdfReadPages || [])]);
    next.pdfReadBase = 0;
    next.pdfReadPages = [...read].filter((p) => !pages.has(p));
  }
  const all = chapters.reduce((sum, c) => sum + c.minutes, 0);
  const left = chapters.reduce((sum, c) => sum + c.minutes * (1 - readShare(next, c)), 0);
  const isDone = chapters.every((c) => c.completed);
  const open = chapters.find((c) => c.id === book.activeChapterId);
  const upNext = open && !open.completed ? open : chapters.find((c) => !c.completed) || open || chapters[0];
  return {
    ...next,
    finished: isDone,
    progressPct: isDone ? 100 : Math.min(99, Math.round((1 - left / Math.max(1, all)) * 100)),
    minutesLeft: Math.round(left),
    activeChapterId: upNext.id,
    chapterTitle: upNext.title,
    blocks: upNext.blocks,
  };
}

/** A paper book's own list of chapters, typed or pasted one on each line */
export function withChapterNames(book: Book, text: string): Book | null {
  const names = [...new Set(text.split('\n').map((x) => x.trim().slice(0, 120)).filter(Boolean))].slice(0, 100);
  if (names.length < 2) return null;
  const minutes = Math.max(3, Math.round((book.minutesLeft || 420) / names.length));
  const first = book.chapters[0];
  const chapters: BookChapter[] = names.map((title, i) => ({
    id: `${book.id}-own-${i + 1}`,
    title,
    minutes,
    completed: false,
    // Photos and notes already added stay with the first chapter.
    blocks: i === 0 ? first?.blocks || [] : [],
  }));
  return { ...book, chapters, activeChapterId: chapters[0].id, chapterTitle: chapters[0].title, blocks: chapters[0].blocks, minutesLeft: minutes * names.length };
}
