import type { Book, MempaReadState } from '../types/mempa';
import { mergeLibrary } from './mergeLibrary';

const SYNC_USER_ID_KEY = 'mempa_sync_user_id_v1';
let lastSyncedKey = 'mempa_last_synced_at_v1';
export const setSyncAccount = (accountId: string) => {
  lastSyncedKey = `mempa_last_synced_at_v1:${accountId}`;
  unsavedPrefix = `mempa_unsaved_v1:${accountId}:`;
  takenOver = [];
  baseAt = null;
  waiting = null;
  inCloud = new Map();
  stateInCloud = '';
};

export type CloudSyncStatus = {
  configured: boolean;
  storageMode: 'neon-postgres' | 'browser-local';
  schema: string;
  vectorEnabled: boolean;
  embeddingProvider: string;
  webSearchProvider: string;
  checked: boolean;
};

export type SemanticSearchHit = {
  id: string;
  itemId: string;
  chunkKind: 'source_passage' | 'highlight' | 'note' | 'takeaway' | 'brief';
  sourceTitle: string;
  sourceLocation: string;
  contentText: string;
  similarity: number;
  engine: 'pgvector' | 'local-semantic';
};

export function getSyncUserId(): string {
  if (typeof window === 'undefined') return 'local-reader';
  try {
    const existing = window.localStorage.getItem(SYNC_USER_ID_KEY);
    if (existing && existing.trim().length >= 4) return existing.trim();
    const generated = `reader-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(SYNC_USER_ID_KEY, generated);
    return generated;
  } catch {
    return 'local-reader';
  }
}

export function setSyncUserId(nextId: string): string {
  const cleaned = nextId.trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64);
  const finalId = cleaned.length >= 3 ? cleaned : getSyncUserId();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SYNC_USER_ID_KEY, finalId);
    } catch {
      // ignore storage errors
    }
  }
  return finalId;
}

/** When the old full copy in this browser was last in step with the cloud. New visits no longer keep one. */
export function getLastSyncedAt(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(lastSyncedKey);
  } catch {
    return null;
  }
}

const bytesOf = (text: string) => new Blob([text]).size;
/** The server takes at most 4.5 MB at once, so a book heavier than this goes without its biggest pictures. */
const MAX_BOOK = 3_500_000;

/** A book as the cloud keeps it. The open chapter's text is in its chapters already, so it is sent once. */
function toCloudBook(b: Book): Book {
  const open = b.chapters?.find((c) => c.id === b.activeChapterId) || b.chapters?.[0];
  const book = open?.blocks && (open.blocks === b.blocks || JSON.stringify(open.blocks) === JSON.stringify(b.blocks)) ? { ...b, blocks: [] } : b;
  if (bytesOf(JSON.stringify(book)) <= MAX_BOOK) return book;
  const small = (url?: string) => (url?.startsWith('data:image/') && url.length > 24_000 ? undefined : url);
  const light = (blocks: Book['blocks']) => blocks.map((x) => ({ ...x, imageUrl: small(x.imageUrl) }));
  return {
    ...book,
    coverImage: small(book.coverImage),
    scannedImageUrl: small(book.scannedImageUrl),
    blocks: light(book.blocks),
    chapters: book.chapters.map((c) => ({ ...c, heroImage: small(c.heroImage), scannedImageUrl: small(c.scannedImageUrl), blocks: light(c.blocks) })),
  };
}

export async function fetchCloudStatus(): Promise<CloudSyncStatus> {
  try {
    const res = await fetch('/api/readloop-sync', { method: 'GET' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      configured: Boolean(data.configured),
      storageMode: data.configured && data.storageMode === 'neon-postgres' ? 'neon-postgres' : 'browser-local',
      schema: String(data.schema || 'mempa'),
      vectorEnabled: Boolean(data.vectorEnabled),
      embeddingProvider: String(data.embeddingProvider || 'local-hybrid'),
      webSearchProvider: String(data.webSearchProvider || 'open-web (Wikipedia + OpenAlex)'),
      checked: true,
    };
  } catch {
    return {
      configured: false,
      storageMode: 'browser-local',
      schema: 'mempa',
      vectorEnabled: false,
      embeddingProvider: 'local-hybrid',
      webSearchProvider: 'open-web (Wikipedia + OpenAlex)',
      checked: true,
    };
  }
}

/** The cloud copy this tab started from. The server refuses a save made from an older one. */
let baseAt: string | null = null;
/** Each book as the cloud has it, so only the ones that changed are sent */
let inCloud = new Map<string, string>();
/** Everything but the books, as the cloud has it */
let stateInCloud = '';
/** The same book gives the same text, whatever order the database returned its fields in */
const toText = (value: unknown) =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : typeof v === 'string' ? v.replaceAll('\u0000', '') : v,
  );
/** The server takes at most 4.5 MB at once */
const MAX_SEND = 1_500_000;

type CloudLibrary = { configured: boolean; found: boolean; snapshot?: MempaReadState; updatedAt?: string; error?: string };
type PushResult = { synced: boolean; error?: string; /** Another tab or device saved first. This is what it saved. */ newer?: MempaReadState; since?: string | null };

async function send(body: object): Promise<{ savedAt?: string; isOlder?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/readloop-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', baseAt, ...body }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data.isOlder) return { isOlder: true };
    if (!res.ok || !data.synced) return { error: data.error || `Sync failed (${res.status})` };
    baseAt = data.syncedAt;
    return { savedAt: data.syncedAt };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Network error during cloud sync' };
  }
}

/** What the cloud does not have yet */
function findChanges(state: MempaReadState) {
  const { books, ...rest } = state;
  const changed = books.map((b) => ({ id: b.id, json: toText(toCloudBook(b)) })).filter((b) => inCloud.get(b.id) !== b.json);
  return { changed, stateText: toText({ ...rest, bookOrder: books.map((b) => b.id) }) };
}

// A signed-in library is not kept in the browser. Only changes the cloud has not confirmed are, so closing
// the page or losing the connection does not lose them.
const TAB = Math.random().toString(36).slice(2, 10);
let unsavedPrefix = '';
/** Changes left behind by an earlier visit, to clear once the cloud has them */
let takenOver: string[] = [];
let noted: MempaReadState | null = null;
type Unsaved = { baseAt: string | null; state: Omit<MempaReadState, 'books'> & { bookOrder: string[] }; books: Book[] };

/** False when the browser has no room even for these. */
export function noteUnsaved(state: MempaReadState): boolean {
  noted = state;
  const { changed, stateText } = findChanges(state);
  try {
    if (!changed.length && stateText === stateInCloud) window.localStorage.removeItem(unsavedPrefix + TAB);
    else window.localStorage.setItem(unsavedPrefix + TAB, `{"baseAt":${JSON.stringify(baseAt)},"state":${stateText},"books":[${changed.map((b) => b.json).join(',')}]}`);
    return true;
  } catch {
    return false;
  }
}

function clearUnsaved(saved: MempaReadState) {
  try {
    takenOver.forEach((key) => window.localStorage.removeItem(key));
    takenOver = [];
    if (noted === saved) window.localStorage.removeItem(unsavedPrefix + TAB);
  } catch {
    // Nothing was kept.
  }
}

/** The cloud's library with any changes an earlier visit could not send. Null when there is neither. */
export function addUnsaved(cloud: MempaReadState | null, updatedAt: string | null): MempaReadState | null {
  let library = cloud;
  try {
    const keys = Object.keys(window.localStorage).filter((k) => k.startsWith(unsavedPrefix) && k !== unsavedPrefix + TAB);
    for (const key of keys) {
      const left = JSON.parse(window.localStorage.getItem(key) || 'null') as Unsaved | null;
      takenOver.push(key);
      if (!left?.state || !Array.isArray(left.books)) continue;
      const { bookOrder = [], ...rest } = left.state;
      const removed = new Set((rest.removedBooks || []).map((r) => r.id));
      const changed = new Map(left.books.map((b) => [b.id, withOpenText(b)]));
      const books = [...(cloud?.books || []).filter((b) => !changed.has(b.id) && !removed.has(b.id)), ...changed.values()];
      const theirs = { ...rest, books: inOrder(books, bookOrder) } as MempaReadState;
      library = library && !(library === cloud && left.baseAt === updatedAt) ? mergeLibrary(library, theirs, left.baseAt || '') : theirs;
    }
  } catch {
    // Unreadable. The cloud's copy stands.
  }
  return library;
}

const inOrder = (books: Book[], order: string[]) => {
  const place = new Map(order.map((id, i) => [id, i]));
  return [...books].sort((a, b) => (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1));
};
const withOpenText = (book: Book): Book =>
  book.blocks?.length ? book : { ...book, blocks: (book.chapters?.find((c) => c.id === book.activeChapterId) || book.chapters?.[0])?.blocks || [] };

async function pushOnce(state: MempaReadState): Promise<PushResult> {
  const { changed, stateText } = findChanges(state);
  if (!changed.length && stateText === stateInCloud) return { synced: true };
  const batches: Array<typeof changed> = [[]];
  let size = 0;
  for (const book of changed) {
    const weight = bytesOf(book.json);
    if (size && size + weight > MAX_SEND) {
      batches.push([]);
      size = 0;
    }
    batches[batches.length - 1].push(book);
    size += weight;
  }
  let error: string | undefined;
  for (const [i, batch] of batches.entries()) {
    const since = baseAt;
    const result = await send({
      ...(i === 0 ? { state: JSON.parse(stateText), removed: (state.removedBooks || []).map((r) => r.id) } : {}),
      items: batch.map((b) => JSON.parse(b.json)),
    });
    if (result.isOlder) {
      const cloud = await pullCloudSnapshot();
      return cloud.snapshot ? { synced: false, newer: cloud.snapshot, since } : { synced: false, error: cloud.error || 'A newer copy is saved.' };
    }
    // One book that will not go must not hold back the others.
    if (result.error) error = result.error;
    else {
      if (i === 0) stateInCloud = stateText;
      for (const b of batch) inCloud.set(b.id, b.json);
    }
  }
  return { synced: !error, error };
}

let isPushing = false;
let waiting: MempaReadState | null = null;
/** One save at a time, so a slow one is not mistaken for another device. Only the latest state waits. */
export async function pushCloudSnapshot(state: MempaReadState, onResult: (result: PushResult) => void) {
  waiting = state;
  if (isPushing) return;
  isPushing = true;
  while (waiting) {
    const next: MempaReadState = waiting;
    waiting = null;
    const result = await pushOnce(next);
    // What waited was made without the newer copy. The merged library is saved next instead.
    if (result.newer) waiting = null;
    if (result.synced) clearUnsaved(next);
    onResult(result);
  }
  isPushing = false;
}

/** The whole library, a page at a time */
export async function pullCloudSnapshot(isRetry = false): Promise<CloudLibrary> {
  try {
    const books: MempaReadState['books'] = [];
    let first: { configured?: boolean; found?: boolean; updatedAt?: string; state?: MempaReadState & { bookOrder?: string[] } } | null = null;
    let after = '';
    do {
      const res = await fetch(`/api/readloop-sync?action=pull${after ? `&after=${encodeURIComponent(after)}` : ''}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { configured: false, found: false, error: data.error || `Pull failed (${res.status})` };
      // Saved by another device between two pages: start over, once.
      if (first && data.updatedAt !== first.updatedAt) return isRetry ? { configured: false, found: false, error: 'The library kept changing.' } : pullCloudSnapshot(true);
      first ||= data;
      books.push(...(data.items || []));
      after = data.next || '';
    } while (after);
    const found = Boolean(first?.found && first.state);
    baseAt = found ? first!.updatedAt || null : null;
    inCloud = new Map(books.map((b) => [b.id, toText(b)]));
    if (!found) return { configured: Boolean(first?.configured), found: false };
    stateInCloud = toText(first!.state!);
    const { bookOrder = [], ...rest } = first!.state!;
    return { configured: true, found: true, updatedAt: first!.updatedAt, snapshot: { ...rest, books: inOrder(books.map(withOpenText), bookOrder) } as MempaReadState };
  } catch (err) {
    return { configured: false, found: false, error: err instanceof Error ? err.message : 'Network error pulling from cloud' };
  }
}

/** What another device saved since this one last looked, if anything */
export async function pullIfNewer(): Promise<{ snapshot: MempaReadState; since: string } | null> {
  const since = baseAt;
  if (!since || isPushing) return null;
  try {
    const res = await fetch(`/api/readloop-sync?action=pull&have=${encodeURIComponent(since)}`);
    const data = res.ok ? await res.json() : null;
    // A save of our own may have finished while we asked.
    if (!data?.found || data.isSame || isPushing || baseAt !== since) return null;
  } catch {
    return null;
  }
  const cloud = await pullCloudSnapshot();
  return cloud.snapshot ? { snapshot: cloud.snapshot, since } : null;
}

export async function queryCloudSemanticSearch(params: {
  query: string;
  scopeBookIds?: string[];
  limit?: number;
  userId?: string;
}): Promise<{
  usedCloud: boolean;
  engine: 'pgvector' | 'local-semantic';
  hits: SemanticSearchHit[];
}> {
  try {
    const res = await fetch('/api/readloop-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'semantic-search',
        userId: params.userId || getSyncUserId(),
        query: params.query,
        scopeBookIds: params.scopeBookIds || [],
        limit: params.limit || 6,
      }),
    });
    if (!res.ok) return { usedCloud: false, engine: 'local-semantic', hits: [] };
    const data = await res.json();
    if (data?.configured && Array.isArray(data.hits)) {
      return {
        usedCloud: true,
        engine: data.engine === 'pgvector' ? 'pgvector' : 'local-semantic',
        hits: data.hits,
      };
    }
  } catch {
    // Graceful fallback to local browser semantic search
  }
  return { usedCloud: false, engine: 'local-semantic', hits: [] };
}
