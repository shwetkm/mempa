import type { Book } from '../types/mempa';

const wordsIn = (blocks: Array<{ text?: string }>) => blocks.reduce((sum, b) => sum + (b.text || '').split(/\s+/).filter(Boolean).length, 0);

/**
 * Minutes still to read, counting from where the reader stopped.
 * `book.minutesLeft` only moves when a chapter is finished or a page number is typed in,
 * so half of a long article would otherwise still count as all of it.
 */
export function minutesLeftNow(book: Book): number {
  const stored = book.minutesLeft || 0;
  if (book.finished || stored <= 0) return stored;
  const chapters = book.chapters || [];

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
