import { describe, expect, it } from 'vitest';
import { chapterReviews, dueDate, gapAfterAnswer, gapBeforeExam, hasTextToCheck, nextDueAt, passageToCheck } from '../src/lib/revision';
import { book, chapter, event, NOW, on, pages } from './helpers';

const two = book('bio', [chapter('1'), chapter('2')]);

describe('when a chapter is asked about again', () => {
  it('keeps a date for each chapter, so a new one does not hide an older one', () => {
    const events = [event('bio', 'Chapter 1', '2026-12-30T10:00:00', 1), event('bio', 'Chapter 2', '2026-12-31T20:00:00', 10)];
    const reviews = chapterReviews({ books: [two], events, now: NOW });
    expect(reviews.filter((r) => r.isDue).map((r) => r.chapter.id)).toEqual(['1']);
    expect(new Date(nextDueAt(two, events)!).getDate()).toBe(31);
  });
  it('uses only the newest answer', () => {
    const events = [event('bio', 'Chapter 1', '2026-12-20T10:00:00', 1, false), event('bio', 'Chapter 1', '2026-12-31T10:00:00', 9)];
    const [review] = chapterReviews({ books: [two], events, now: NOW });
    expect(review).toMatchObject({ isWeak: false, isDue: false, times: 2 });
  });
  it('puts wrong answers first', () => {
    const events = [event('bio', 'Chapter 1', '2026-12-01T10:00:00', 1), event('bio', 'Chapter 2', '2026-12-30T10:00:00', 1, false)];
    expect(chapterReviews({ books: [two], events, now: NOW }).map((r) => r.chapter.id)).toEqual(['2', '1']);
  });
  it('stays quiet for snoozed, archived and just-for-pleasure books', () => {
    const events = [event('bio', 'Chapter 1', '2026-12-01T10:00:00', 1)];
    const due = (extra: object) => chapterReviews({ books: [{ ...two, ...extra }], events, now: NOW }).filter((r) => r.isDue).length;
    expect([due({}), due({ snoozedUntil: on(1, 5) }), due({ archived: true }), due({ readingMode: 'leisure' })]).toEqual([1, 0, 0, 0]);
  });
  it('ignores a chapter that is no longer in the book', () => {
    expect(chapterReviews({ books: [two], events: [event('bio', 'Gone', '2026-12-01T10:00:00', 1)], now: NOW })).toEqual([]);
  });
});

describe('after a right answer', () => {
  it('waits a day the first time, and after a correction', () => {
    expect(gapAfterAnswer(null, 14, NOW)).toBe(1);
    expect(gapAfterAnswer({ passed: false, reviewedAt: NOW.toISOString() }, 14, NOW)).toBe(1);
    expect(gapAfterAnswer({ passed: false, reviewedAt: on(1, 1, 7) }, 14, new Date(2027, 0, 2, 7))).toBe(3);
    expect(gapAfterAnswer({ passed: true, reviewedAt: on(1, 1, 7) }, 14, NOW)).toBe(14);
  });
});

describe('gaps before an exam', () => {
  it('never lets a chapter wait until after the exam', () => {
    for (let left = 2; left <= 200; left += 1) {
      const examDay = new Date(2027, 0, 1 + left, 12);
      const key = `${examDay.getFullYear()}-${String(examDay.getMonth() + 1).padStart(2, '0')}-${String(examDay.getDate()).padStart(2, '0')}`;
      const due = dueDate({ reviewedAt: NOW.toISOString(), intervalAfterDays: 30 }, key);
      expect(due.getTime()).toBeLessThan(new Date(2027, 0, 1 + left).getTime());
    }
  });
  it('changes nothing without an exam, or after it', () => {
    expect([gapBeforeExam(14, NOW, null), gapBeforeExam(14, NOW, '2026-12-01'), gapBeforeExam(3, NOW, '2027-06-01')]).toEqual([14, 14, 3]);
  });
});

describe('what an answer is checked against', () => {
  it('finds the right pages in a chapter too long to send', () => {
    const blocks = [...pages(1, 60), { id: 'pdf-p61', type: 'paragraph' as const, text: `The nephron filters blood in the glomerulus. ${'word '.repeat(150)}` }];
    const passage = passageToCheck(blocks, 'nephron filters blood');
    expect(passage.length).toBeLessThanOrEqual(38_000);
    expect(passage).toContain('glomerulus');
  });
  it('sends a short chapter whole, in order', () => {
    expect(passageToCheck([{ text: 'one' }, { text: 'two' }], 'two')).toBe('one\ntwo');
  });
  it('still sends something when one page alone is too long', () => {
    expect(passageToCheck([{ text: 'a'.repeat(90_000) }], 'x')).toHaveLength(38_000);
  });
  it('knows a paper book has nothing to check against', () => {
    const note = { blocks: [{ id: 'x', type: 'paragraph' as const, text: 'Open your copy of “Biology” and start reading. Mempa keeps the time and answers if you ask.' }] };
    expect(hasTextToCheck({ format: 'physical_book' }, note)).toBe(false);
    expect(hasTextToCheck({ format: 'physical_book' }, { blocks: pages(1, 1, 'photosynthesis needs light and water '.repeat(12)) })).toBe(true);
    expect(hasTextToCheck({ format: 'pdf' }, { blocks: [] })).toBe(false);
  });
  it('reads Hindi as words too', () => {
    expect(hasTextToCheck({ format: 'pdf' }, { blocks: [{ id: 'a', type: 'paragraph', text: 'पौधे सूर्य के प्रकाश से अपना भोजन बनाते हैं '.repeat(4) }] })).toBe(true);
  });
});
