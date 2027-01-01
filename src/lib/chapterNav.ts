import type { BookChapter } from '../types/mempa';

const PRINTED_NUMBER = /(?:chapter|part|section|अध्याय|भाग)\s*(\d+)|^\s*(\d+)\s*[.:)·-]/i;

/** The number a reader sees in the title: "Chapter 3 …" is 3, even when it is fourth in the list. */
export function getPrintedChapterNumber(title: string): number | null {
  const m = title.match(PRINTED_NUMBER);
  return m ? Number(m[1] ?? m[2]) : null;
}

/** Finds "chapter N" the way a reader means it. List position is used only when titles have no numbers. */
export function findChapterByNumber(chapters: BookChapter[], n: number): BookChapter | null {
  const isNumbered = chapters.some((c) => getPrintedChapterNumber(c.title) !== null);
  return isNumbered
    ? chapters.find((c) => getPrintedChapterNumber(c.title) === n) || null
    : chapters[n - 1] || null;
}

const pageOf = (blockId?: string): number | null => {
  const m = blockId?.match(/(?:-p|page-)(\d+)(?:\.\d+)?$/i);
  return m ? Number(m[1]) : null;
};

/** First and last PDF page of a chapter, when its text carries page numbers. */
export function getChapterPages(chapter: BookChapter): { start: number; end: number } | null {
  const start = pageOf(chapter.blocks?.[0]?.id);
  const end = pageOf(chapter.blocks?.at(-1)?.id);
  return start !== null && end !== null ? { start, end } : null;
}
