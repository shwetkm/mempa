import type { MempaReadState } from '../types/mempa';
import { isSampleBook as isSample, loadGuestLibrary, saveMempaState, saveSarvamDemoState } from './storage';

/** What someone added while trying Mempa as a guest, so it can follow them into their own account. */
const TAB_KEY = 'mempa_guest_tab_v1';
const NOT_MINE_KEY = 'mempa_guest_not_mine_v1';
/** Everything that belongs to one book. The sample's own records never match, so they stay behind. */
const PER_BOOK = ['recalls', 'reviewEvents', 'reviewSchedules', 'readingSessions', 'guidedSessions', 'callLog', 'bookSkips', 'readingCommitments', 'accountabilityCheckIns'] as const;

export const markGuestTab = () => {
  try {
    window.sessionStorage.setItem(TAB_KEY, '1');
  } catch {
    // Private mode: Mempa asks instead of assuming.
  }
};
/** The guest was here a moment ago, in this very tab, so it is the same person. */
export const wasGuestInThisTab = () => {
  try {
    return window.sessionStorage.getItem(TAB_KEY) === '1';
  } catch {
    return false;
  }
};

const readNotMine = (): string[] => {
  try {
    const list = JSON.parse(window.localStorage.getItem(NOT_MINE_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

/** Titles of what a guest added here. Empty when there is nothing, or this account already said it is not theirs. */
export function guestTitles(accountId: string): string[] {
  const refused = new Set(readNotMine());
  return (loadGuestLibrary()?.books || []).filter((b) => !isSample(b.id) && !refused.has(`${accountId}|${b.id}`)).map((b) => b.title);
}

export function refuseGuestWork(accountId: string) {
  const ids = (loadGuestLibrary()?.books || []).filter((b) => !isSample(b.id)).map((b) => `${accountId}|${b.id}`);
  try {
    window.localStorage.setItem(NOT_MINE_KEY, JSON.stringify([...new Set([...readNotMine(), ...ids])].slice(-200)));
  } catch {
    // It may ask once more next time.
  }
}

/** Adds the guest's own books and their records to a library. Nothing already there is replaced. */
export function mergeGuestWork(library: MempaReadState, guest: MempaReadState, accountId: string): MempaReadState {
  const have = new Set(library.books.map((b) => b.id));
  const books = guest.books.filter((b) => !isSample(b.id) && !have.has(b.id));
  const moved = new Set(books.map((b) => b.id));
  const usedCollections = new Set(books.flatMap((b) => [...(b.collectionIds || []), ...(b.collectionId ? [b.collectionId] : [])]));
  const known = new Set((library.collections || []).map((c) => c.id));
  const next: MempaReadState = {
    ...library,
    isSampleShelf: false,
    books: [...books, ...library.books],
    collections: [...(library.collections || []), ...(guest.collections || []).filter((c) => usedCollections.has(c.id) && !known.has(c.id))],
  };
  // Days off and minutes set as a guest move too, unless this account already has its own plan.
  if (guest.readingPlanner && !library.readingPlanner) {
    const { startOn, later, top, ...rest } = guest.readingPlanner;
    next.readingPlanner = { ...rest, startOn: startOn.filter((s) => moved.has(s.bookId)), later: later.filter((id) => moved.has(id)), top: top && moved.has(top) ? top : null, extra: rest.extra?.filter((x) => moved.has(x.bookId)), notOn: rest.notOn?.filter((x) => moved.has(x.bookId)), short: rest.short?.filter((id) => moved.has(id)), putOff: rest.putOff?.filter((p) => moved.has(p.bookId)) };
  }
  for (const key of PER_BOOK) {
    const extra = ((guest[key] || []) as Array<{ bookId: string }>).filter((r) => moved.has(r.bookId));
    const own = key === 'guidedSessions' ? extra.map((r) => ({ ...r, userId: accountId })) : extra;
    if (own.length) (next as Record<string, unknown>)[key] = [...own, ...((library[key] || []) as unknown[])];
  }
  return next;
}

/** Moves the guest's things into this account. The guest copy goes only once the new one is safely saved. */
export function bringGuestWork(library: MempaReadState, accountId: string): MempaReadState | null {
  const guest = loadGuestLibrary();
  if (!guest) return null;
  const next = mergeGuestWork(library, guest, accountId);
  if (!saveMempaState(next).ok) return null;
  const isLeft = (r: { bookId: string }) => isSample(r.bookId);
  const rest = { ...guest, books: guest.books.filter((b) => isSample(b.id)) } as MempaReadState;
  for (const key of PER_BOOK) {
    if (guest[key]) (rest as Record<string, unknown>)[key] = (guest[key] as Array<{ bookId: string }>).filter(isLeft);
  }
  saveSarvamDemoState(rest);
  return next;
}
