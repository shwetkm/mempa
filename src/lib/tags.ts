import type { Book, RecallSession } from '../types/mempa';

/**
 * Normalizes a single tag string: trims whitespace, strips leading '#',
 * collapses spaces to hyphens, lowercases, and limits to 28 chars.
 */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9\u0900-\u0D7F_-]/g, '')
    .toLowerCase()
    .slice(0, 28);
}

/** Parses comma- or space-separated tags into a deduplicated normalized list. */
export function parseTagInput(raw: string): string[] {
  const parts = raw
    .split(/[,;\n]+/)
    .map((p) => normalizeTag(p))
    .filter((t) => t.length >= 2);
  return [...new Set(parts)];
}

export function addTagToList(existing: string[] | undefined, raw: string): string[] {
  const incoming = parseTagInput(raw);
  if (incoming.length === 0) return existing || [];
  const base = existing || [];
  const merged = [...base];
  for (const tag of incoming) {
    if (!merged.includes(tag)) merged.push(tag);
  }
  return merged.slice(0, 12);
}

export function removeTagFromList(existing: string[] | undefined, tag: string): string[] {
  const target = normalizeTag(tag);
  return (existing || []).filter((t) => normalizeTag(t) !== target);
}

/** Returns all unique tags on a book (book-level + page/chapter-level + note-level). */
export function getAllTagsForBook(book: Book, bookRecalls: RecallSession[] = []): string[] {
  const set = new Set<string>();
  for (const t of book.tags || []) {
    const n = normalizeTag(t);
    if (n) set.add(n);
  }
  if (book.pageTags) {
    for (const list of Object.values(book.pageTags)) {
      for (const t of list || []) {
        const n = normalizeTag(t);
        if (n) set.add(n);
      }
    }
  }
  for (const ch of book.chapters || []) {
    for (const t of ch.tags || []) {
      const n = normalizeTag(t);
      if (n) set.add(n);
    }
  }
  for (const note of book.notes || []) {
    if (note.deleted) continue;
    for (const t of note.tags || []) {
      const n = normalizeTag(t);
      if (n) set.add(n);
    }
  }
  for (const rec of bookRecalls) {
    for (const t of rec.tags || []) {
      const n = normalizeTag(t);
      if (n) set.add(n);
    }
  }
  return [...set];
}

/** Aggregates unique tags across the entire library, sorted by item count desc. */
export function collectLibraryTags(
  books: Book[],
  recalls: RecallSession[] = [],
): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const book of books) {
    const bookRecalls = recalls.filter((r) => r.bookId === book.id);
    const uniqueForBook = getAllTagsForBook(book, bookRecalls);
    for (const t of uniqueForBook) {
      counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Builds a stable page/section key for page-level tags inside a book/article. */
export function getPageTagKey(opts: {
  isPdf?: boolean;
  pdfPage?: number;
  isPhysical?: boolean;
  physicalPage?: number;
  chapterId?: string;
}): { key: string; label: string } {
  if (opts.isPdf && opts.pdfPage && opts.pdfPage > 0) {
    return { key: `page:${opts.pdfPage}`, label: `Page ${opts.pdfPage}` };
  }
  if (opts.isPhysical && opts.physicalPage && opts.physicalPage > 0) {
    return { key: `page:${opts.physicalPage}`, label: `Page ${opts.physicalPage}` };
  }
  if (opts.chapterId) {
    return { key: `section:${opts.chapterId}`, label: 'This section' };
  }
  return { key: 'page:1', label: 'Page 1' };
}
