import type { MempaReadState } from '../types/mempa';

/** Records that belong to one book */
const PER_BOOK = ['recalls', 'reviewEvents', 'reviewSchedules', 'readingSessions', 'guidedSessions', 'callLog', 'bookSkips', 'readingCommitments', 'accountabilityCheckIns'] as const;
/** What happened. Kept from both copies, because neither one is wrong. */
const HISTORY = ['recalls', 'reviewEvents', 'readingSessions', 'guidedSessions', 'callLog'] as const;
const MEMORIES = ['structuredMemories', 'userMemories'] as const;

type Row = { id?: string; bookId?: string; createdAt?: string; at?: string };
const ms = (iso?: string | null) => (iso ? Date.parse(iso) || 0 : 0);

/**
 * Two copies of one library, from two tabs or two devices, become one. `base` wins where they disagree,
 * but a book is never dropped unless the reader removed it.
 * `since` is when `other` was last in step with the cloud: anything written there after that is new.
 */
export function mergeLibrary(base: MempaReadState, other: MempaReadState, since: string | null = null): MempaReadState {
  const have = new Set(base.books.map((b) => b.id));
  const marks = [...(base.removedBooks || []), ...(other.removedBooks || [])];
  const removed = new Set(marks.map((r) => r.id));
  // Only a removal made after the two went separate ways counts. An older one may since have been undone.
  const isGone = (id: string) => since !== null && Boolean(other.removedBooks?.some((r) => r.id === id && ms(r.at) > ms(since))) && !other.books.some((b) => b.id === id);
  const missing = other.books.filter((b) => !have.has(b.id) && !removed.has(b.id));
  const added = new Set(missing.map((b) => b.id));
  const kept = base.books
    .filter((b) => !isGone(b.id))
    .map((b) => {
      const twin = since !== null ? other.books.find((o) => o.id === b.id) : undefined;
      return twin && ms(twin.lastOpenedAt) > ms(b.lastOpenedAt) ? twin : b;
    });

  const next = { ...base } as Record<string, unknown>;
  let hasChanged = missing.length > 0 || kept.some((b, i) => b !== base.books[i]) || kept.length !== base.books.length;
  const add = (key: string, isWanted: (row: Row) => boolean) => {
    const mine = ((next[key] as Row[]) || []);
    const known = new Set(mine.map((r) => r.id || r.bookId));
    const extra = (((other as Record<string, unknown>)[key] as Row[]) || []).filter((r) => !known.has(r.id || r.bookId) && isWanted(r));
    if (!extra.length) return;
    hasChanged = true;
    next[key] = [...extra, ...mine];
  };
  for (const key of PER_BOOK) add(key, (r) => added.has(r.bookId || ''));
  if (since !== null) {
    for (const key of HISTORY) add(key, (r) => !removed.has(r.bookId || '') && !(key === 'callLog' && ms(r.at) <= ms(base.callLogClearedAt)));
    for (const key of MEMORIES) add(key, (r) => ms(r.createdAt) > ms(since));
  }
  const shelves = new Set((base.collections || []).map((c) => c.id));
  const wanted = new Set(missing.flatMap((b) => [...(b.collectionIds || []), ...(b.collectionId ? [b.collectionId] : [])]));
  // A shelf comes with the shelves it is inside.
  for (let i = 0; i < 8; i += 1) for (const c of other.collections || []) if (wanted.has(c.id) && c.parentId) wanted.add(c.parentId);
  const newShelves = (other.collections || []).filter((c) => !shelves.has(c.id) && wanted.has(c.id));
  if (!hasChanged) return base;
  const books = [...missing, ...kept];
  const ids = new Set(books.map((b) => b.id));
  return {
    ...(next as unknown as MempaReadState),
    books,
    isSampleShelf: books.length ? false : base.isSampleShelf,
    collections: [...(base.collections || []), ...newShelves],
    removedBooks: marks.filter((r, i) => !ids.has(r.id) && marks.findIndex((m) => m.id === r.id) === i).slice(-500),
  };
}
