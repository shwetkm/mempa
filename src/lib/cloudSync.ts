import type { MempaReadState } from '../types/mempa';

const SYNC_USER_ID_KEY = 'mempa_sync_user_id_v1';
let lastSyncedKey = 'mempa_last_synced_at_v1';
export const setSyncAccount = (accountId: string) => {
  lastSyncedKey = `mempa_last_synced_at_v1:${accountId}`;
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

export function getLastSyncedAt(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(lastSyncedKey);
  } catch {
    return null;
  }
}

function saveLastSyncedAt(iso: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(lastSyncedKey, iso);
  } catch {
    // ignore
  }
}

/**
 * Strips bulky inline base64 data-URI images before cloud sync so snapshots remain fast
 * and comfortably below serverless payload limits while keeping all metadata, text, notes & briefs.
 */
function buildCompactCloudSnapshot(state: MempaReadState): MempaReadState {
  const stripHugeDataUri = (val?: string) =>
    val && val.startsWith('data:image/') && val.length > 24_000 ? undefined : val;

  return {
    ...state,
    books: state.books.map((b) => ({
      ...b,
      coverImage: stripHugeDataUri(b.coverImage),
      scannedImageUrl: stripHugeDataUri(b.scannedImageUrl),
      blocks: b.blocks.map((blk) => ({
        ...blk,
        imageUrl: stripHugeDataUri(blk.imageUrl),
      })),
      chapters: b.chapters.map((ch) => ({
        ...ch,
        heroImage: stripHugeDataUri(ch.heroImage),
        scannedImageUrl: stripHugeDataUri(ch.scannedImageUrl),
        blocks: ch.blocks.map((blk) => ({
          ...blk,
          imageUrl: stripHugeDataUri(blk.imageUrl),
        })),
      })),
    })),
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

export async function pushCloudSnapshot(
  state: MempaReadState,
  userId: string = getSyncUserId(),
): Promise<{
  synced: boolean;
  storageMode: 'neon-postgres' | 'browser-local';
  syncedAt?: string;
  counts?: Record<string, number>;
  error?: string;
}> {
  try {
    const res = await fetch('/api/readloop-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'push',
        userId,
        snapshot: buildCompactCloudSnapshot(state),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        synced: false,
        storageMode: 'browser-local',
        error: data.error || `Sync failed (${res.status})`,
      };
    }
    if (data.synced && data.syncedAt) {
      saveLastSyncedAt(data.syncedAt);
    }
    return {
      synced: Boolean(data.synced),
      storageMode: data.storageMode === 'neon-postgres' ? 'neon-postgres' : 'browser-local',
      syncedAt: data.syncedAt,
      counts: data.counts,
      error: data.error,
    };
  } catch (err) {
    return {
      synced: false,
      storageMode: 'browser-local',
      error: err instanceof Error ? err.message : 'Network error during cloud sync',
    };
  }
}

export async function pullCloudSnapshot(
  userId: string = getSyncUserId(),
): Promise<{
  configured: boolean;
  found: boolean;
  snapshot?: MempaReadState;
  updatedAt?: string;
  error?: string;
}> {
  try {
    const res = await fetch(
      `/api/readloop-sync?action=pull&userId=${encodeURIComponent(userId)}`,
      { method: 'GET' },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { configured: false, found: false, error: data.error || `Pull failed (${res.status})` };
    }
    if (data.found && data.updatedAt) {
      saveLastSyncedAt(data.updatedAt);
    }
    return {
      configured: Boolean(data.configured),
      found: Boolean(data.found && data.snapshot),
      snapshot: data.snapshot,
      updatedAt: data.updatedAt,
    };
  } catch (err) {
    return {
      configured: false,
      found: false,
      error: err instanceof Error ? err.message : 'Network error pulling from cloud',
    };
  }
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
