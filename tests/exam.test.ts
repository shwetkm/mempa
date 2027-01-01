import { describe, expect, it } from 'vitest';
import { examBooks, examChapters, examDates, examPace, markChapter, withChapterNames } from '../src/lib/exam';
import { buildReadingPlan, dateKey } from '../src/lib/readingPlan';
import { chapterReviews } from '../src/lib/revision';
import { chaptersByPages } from '../src/lib/pageParts';
import { minutesLeftNow, readShare } from '../src/lib/minutesLeft';
import { book, chapter, event, exam, NOW, pages, planner } from './helpers';

const many = (id: string, minutes: number) => book(id, [chapter('1', { minutes })]);
const pace = (books = [many('bio', 1200)], settings = planner({ minutesPerDay: 30 }), extra = {}) =>
  examPace({ exam: exam(), books, settings, minutes: { weekday: 30, weekend: 30 }, minutesReadToday: 0, now: NOW, ...extra });

describe('the exam date', () => {
  it('keeps the last fifth for revision', () => {
    expect(examDates(exam(), NOW)).toMatchObject({ daysLeft: 100, revisionDays: 20, readBy: '2027-03-21', eve: '2027-04-10' });
  });
  it('does not move the revision days as the exam comes closer', () => {
    expect(examDates(exam(), new Date(2027, 1, 20)).readBy).toBe('2027-03-21');
  });
  it('copes with an exam tomorrow', () => {
    expect(examDates(exam({ date: '2027-01-02' }), NOW)).toMatchObject({ daysLeft: 1, revisionDays: 0, readBy: '2027-01-01' });
  });
});

describe('will the syllabus be read in time', () => {
  it('says yes, with the day', () => {
    expect(pace()).toMatchObject({ state: 'onTime', finishOn: '2027-02-09', minutesNeeded: null });
  });
  it('says when it eats into revision, and what would fix it', () => {
    const p = pace([many('bio', 2700)]);
    expect(p).toMatchObject({ state: 'tight', finishOn: '2027-03-31' });
    expect(pace([many('bio', 2700)], planner({ minutesPerDay: p.minutesNeeded })).state).toBe('onTime');
  });
  it('says no, and what would fix it', () => {
    const p = pace([many('bio', 9000)]);
    expect(p).toMatchObject({ state: 'late', finishOn: null });
    expect(pace([many('bio', 9000)], planner({ minutesPerDay: p.minutesNeeded })).state).toBe('onTime');
  });
  it('the amount it suggests always works, with days off and time already read today', () => {
    for (const minutes of [1500, 3333, 7777, 20000]) for (const daysOff of [[], [0], [0, 3, 6]]) for (const minutesReadToday of [0, 20, 200]) {
      const p = pace([many('bio', minutes)], planner({ minutesPerDay: 10, daysOff }), { minutesReadToday });
      if (p.minutesNeeded) expect(pace([many('bio', minutes)], planner({ minutesPerDay: p.minutesNeeded, daysOff }), { minutesReadToday }).state).toBe('onTime');
    }
  });
  it('suggests nothing impossible', () => {
    expect(pace([many('bio', 200_000)]).minutesNeeded).toBeNull();
  });
  it('knows the exam day, the day after, an empty shelf and a finished syllabus', () => {
    expect(pace(undefined, undefined, { now: new Date(2027, 3, 11, 8) }).state).toBe('today');
    expect(pace(undefined, undefined, { now: new Date(2027, 3, 12, 8) }).state).toBe('over');
    expect(pace([]).state).toBe('empty');
    expect(pace([book('bio', [chapter('1')], { finished: true })]).state).toBe('done');
  });
  it('once revision has started, aims for the day before the exam', () => {
    expect(pace([many('bio', 60)], undefined, { now: new Date(2027, 3, 1, 9) }).state).toBe('onTime');
  });
});

describe('the plan with an exam', () => {
  const plan = (books: ReturnType<typeof many>[], minutesPerDay: number, lastRead = {}, settings = {}) =>
    buildReadingPlan({ ranked: books, commitments: [], settings: planner({ minutesPerDay, ...settings }), minutes: { weekday: 30, weekend: 30 }, minutesReadToday: 0, exam: { bookIds: books.filter((b) => b.id !== 'novel').map((b) => b.id), readBy: '2027-03-21' }, lastRead, now: NOW });
  const three = [many('physics', 3000), many('chemistry', 3000), many('biology', 3000)];
  it('gives every subject a turn on a long day', () => {
    expect(plan(three, 180).days[0].items.map((x) => [x.book.id, x.minutes])).toEqual([['physics', 60], ['chemistry', 60], ['biology', 60]]);
  });
  it('takes turns over the days when there is time for one', () => {
    expect(plan(three, 30).days.slice(0, 4).map((d) => d.items[0].book.id)).toEqual(['physics', 'chemistry', 'biology', 'physics']);
  });
  it('starts with the subject read longest ago', () => {
    expect(plan(three, 30, { physics: '2026-12-31T10:00:00Z', chemistry: '2026-12-30T10:00:00Z', biology: '2026-12-31T18:00:00Z' }).days[0].items[0].book.id).toBe('chemistry');
  });
  it('uses the whole day when one book is left', () => {
    expect(plan([many('physics', 3000)], 240).days[0].items).toMatchObject([{ minutes: 240 }]);
  });
  it('puts the exam before other reading, but not before the top priority', () => {
    const books = [many('novel', 300), ...three];
    expect(plan(books, 30).days[0].items[0].book.id).toBe('physics');
    expect(plan(books, 30, {}, { top: 'novel' }).days[0].items[0].book.id).toBe('novel');
  });
  it('without an exam, stays as it was', () => {
    const old = buildReadingPlan({ ranked: three, commitments: [], settings: planner({ minutesPerDay: 40 }), minutes: { weekday: 30, weekend: 30 }, minutesReadToday: 0, now: NOW });
    expect(old.days.slice(0, 3).map((d) => d.items[0].book.id)).toEqual(['physics', 'physics', 'physics']);
    expect(old.days).toHaveLength(28);
    expect(old.days[0].date).toBe(dateKey(NOW));
  });
});

describe('chapters', () => {
  const pdf = book('bio', [chapter('1', { minutes: 20, blocks: pages(1, 10) }), chapter('2', { minutes: 40, blocks: pages(11, 20) })], { pdfPageCount: 20, pdfReadBase: 0, pdfReadPages: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
  it('counts a chapter as read from its pages', () => {
    expect(examChapters([pdf], []).map((c) => c.state)).toEqual(['read', 'unread']);
    expect(readShare(pdf, pdf.chapters[1])).toBe(0);
    expect(minutesLeftNow(pdf)).toBe(42);
  });
  it('shows how well each is known', () => {
    const b = book('bio', ['1', '2', '3', '4'].map((id) => chapter(id, { completed: id !== '4' })));
    const events = [event('bio', 'Chapter 1', '2026-12-31T10:00:00', 9), event('bio', 'Chapter 2', '2026-12-31T10:00:00', 1, false)];
    expect(examChapters([b], chapterReviews({ books: [b], events, now: NOW })).map((c) => c.state)).toEqual(['remembered', 'weak', 'read', 'unread']);
  });
  it('can be ticked and unticked without losing track', () => {
    const done = markChapter(pdf, '2', true);
    expect(done).toMatchObject({ progressPct: 97, minutesLeft: 2, finished: false });
    expect(markChapter(done, '1', true)).toMatchObject({ finished: true, progressPct: 100, minutesLeft: 0 });
    expect(markChapter(markChapter(done, '1', true), '1', false)).toMatchObject({ finished: false, minutesLeft: 20, activeChapterId: '1' });
  });
  it('unticking also takes back pages that were counted together', () => {
    const b = { ...pdf, pdfReadBase: 15, pdfReadPages: [] };
    const next = markChapter(b, '1', false);
    expect([readShare(next, next.chapters[0]), readShare(next, next.chapters[1])]).toEqual([0, 0.5]);
  });
  it('takes a typed list for a paper book', () => {
    const paper = book('ncert', [chapter('1', { minutes: 400 })], { format: 'physical_book' });
    const next = withChapterNames(paper, ' Cells \n\nTissues\nCells\nGenetics')!;
    expect(next.chapters.map((c) => c.title)).toEqual(['Cells', 'Tissues', 'Genetics']);
    expect(withChapterNames(paper, 'Only one')).toBeNull();
  });
  it('splits a long PDF with no chapter list into parts, losing no page', () => {
    const parts = chaptersByPages(pages(1, 105))!;
    expect(parts.map((p) => p.title)).toEqual(['Pages 1–20', 'Pages 21–40', 'Pages 41–60', 'Pages 61–80', 'Pages 81–105']);
    expect(parts.flatMap((p) => p.blocks)).toHaveLength(105);
    expect(chaptersByPages(pages(1, 25))).toBeUndefined();
  });
  it('leaves out what the reader left out', () => {
    expect(examBooks([many('a', 1), many('b', 1), many('sample', 1), { ...many('c', 1), archived: true }], exam({ leftOut: ['b'] }), 'sample').map((b) => b.id)).toEqual(['a']);
  });
});
