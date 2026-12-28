import type { Book } from '../types/mempa';

/**
 * Honest PDF progress: jumping to page 75 is not the same as reading 75 pages.
 * A page only counts once the reader turns forward from it. Progress never moves on a jump.
 */
export function advancePdfProgress(
  book: Pick<Book, 'progressPct' | 'lastPdfPage' | 'pdfReadBase' | 'pdfReadPages'>,
  pageNumber: number,
  pageCount: number,
): Pick<Book, 'progressPct' | 'pdfReadBase' | 'pdfReadPages'> {
  const base = book.pdfReadBase ?? Math.round((book.progressPct / 100) * pageCount);
  const read = new Set(book.pdfReadPages || []);
  const previous = book.lastPdfPage || 1;
  const step = pageNumber - previous;

  // 1–2 page steps cover single-page and two-page-spread layouts.
  if (step >= 1 && step <= 2) {
    for (let p = previous; p < pageNumber; p += 1) if (p > base) read.add(p);
    if (pageNumber === pageCount) read.add(pageNumber);
  }

  const pct = Math.min(100, Math.round(((base + read.size) / Math.max(1, pageCount)) * 100));
  return {
    progressPct: Math.max(book.progressPct, pct),
    pdfReadBase: base,
    pdfReadPages: Array.from(read),
  };
}
