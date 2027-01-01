import type { Book, BookChapter } from '../types/mempa';

const wordsIn = (blocks: Array<{ text?: string }>) => blocks.reduce((sum, b) => sum + (b.text || '').split(/\s+/).filter(Boolean).length, 0);

const pageOf = (blockId: string) => Number(blockId.match(/(?:-p|page-)(\d+)(?:\.\d+)?$/i)?.[1] || 0);
/** The printed pages a chapter covers. Empty for anything that is not a PDF. */
export const pagesOf = (chapter: Pick<BookChapter, 'blocks'>) => (chapter.blocks || []).map((b) => pageOf(b.id)).filter(Boolean);

/** How much of a chapter has been read, from 0 to 1 */
export function readShare(book: Book, chapter: BookChapter): number {
  if (chapter.completed || book.finished) return 1;
  if (!book.pdfPageCount) return 0;
  const pages = pagesOf(chapter);
  if (!pages.length) return 0;
  const base = book.pdfReadBase ?? 0;
  const read = new Set(book.pdfReadPages || []);
  return pages.filter((p) => p <= base || read.has(p)).length / pages.length;
}

/**
 * Minutes still to read, counting from where the reader stopped.
 * `book.minutesLeft` only moves when a chapter is finished or a page number is typed in,
 * so half of a long article would otherwise still count as all of it.
 */
export function minutesLeftNow(book: Book): number {
  const stored = book.minutesLeft || 0;
  if (book.finished || stored <= 0) return stored;
  const chapters = book.chapters || [];

  if (book.pdfPageCount && chapters.length > 1 && chapters.every((c) => pagesOf(c).length > 0)) {
    return Math.round(chapters.reduce((sum, c) => sum + c.minutes * (1 - readShare(book, c)), 0));
  }
  if (book.pdfPageCount) {
    // `stored` was right when these pages started being counted.
    const base = book.pdfReadBase || 0;
    const toRead = book.pdfPageCount - base;
    if (chapters.some((c) => c.completed) || toRead <= 0) return stored;
    return Math.max(1, Math.round(stored * (1 - Math.min(1, (book.pdfReadPages?.length || 0) / toRead))));
  }

  const chapter = chapters.find((c) => !c.completed && c.blocks?.some((b) => b.id === book.lastBlockId));
  if (!book.lastBlockId || !chapter) return stored;
  // Less than the open chapters add up to: the reader already said how far they are.
  if (stored < chapters.filter((c) => !c.completed).reduce((sum, c) => sum + c.minutes, 0)) return stored;
  const all = wordsIn(chapter.blocks);
  const read = wordsIn(chapter.blocks.slice(0, chapter.blocks.findIndex((b) => b.id === book.lastBlockId)));
  return all ? Math.max(1, Math.round(stored - chapter.minutes * (read / all))) : stored;
}
