import type { Book, BookChapter, ReaderBlock } from '../types/mempa';

const PART_PAGES = 20;

/** A long PDF with no list of chapters, in parts of 20 pages, so each part can be read, explained and revised on its own. */
export function chaptersByPages(blocks: ReaderBlock[]): BookChapter[] | undefined {
  const pageOf = (b: ReaderBlock) => Number(b.id.match(/-p(\d+)$/)?.[1] || 0);
  const last = Math.max(0, ...blocks.map(pageOf));
  if (last < PART_PAGES * 1.5) return undefined;
  const parts: BookChapter[] = [];
  for (let from = 1; from <= last; from += PART_PAGES) {
    // A few pages left over join the part before them.
    const to = last - (from + PART_PAGES - 1) < PART_PAGES / 2 ? last : from + PART_PAGES - 1;
    const own = blocks.filter((b) => pageOf(b) >= from && pageOf(b) <= to);
    const words = own.reduce((sum, b) => sum + b.text.split(/\s+/).length, 0);
    if (own.length) parts.push({ id: `ch-pages-${from}`, title: `Pages ${from}–${to}`, minutes: Math.max(3, Math.round(words / 200)), completed: false, blocks: own });
    if (to === last) break;
  }
  return parts.length >= 2 ? parts : undefined;
}

/**
 * The text of a PDF once all of it has been read. It lives in the chapters: text kept only beside them is lost on the
 * next visit, and an answer about page 200 would be checked against page 5.
 */
export function withPdfText(book: Book, blocks: ReaderBlock[], found?: BookChapter[]): Pick<Book, 'chapters' | 'blocks' | 'activeChapterId' | 'chapterTitle'> {
  const only = book.chapters.length === 1 ? book.chapters[0] : null;
  const chapters = only && found && found.length >= 2 ? found : only && blocks.length > only.blocks.length ? [{ ...only, blocks }] : book.chapters;
  const page = new RegExp(`-p${book.lastPdfPage || 1}$`);
  const open = chapters.find((c) => c.id === book.activeChapterId) || chapters.find((c) => c.blocks.some((b) => page.test(b.id))) || chapters[0];
  return { chapters, blocks: open.blocks, activeChapterId: open.id, chapterTitle: open.title };
}
