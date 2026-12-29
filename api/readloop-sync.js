import { handlePreflight, readJsonBody } from './_lib/sarvamClient.js';
import { getVerifiedSession } from './_lib/authSession.js';
import {
  checkVectorSupport,
  getMempaDatabaseUrl,
  getMempaSqlClient,
  semanticSearchMempa,
  upsertMempaSnapshot,
} from './_lib/mempaDb.js';
import { readLibrary, saveLibrary } from './_lib/library.js';
import { getEmbeddingProviderInfo } from './_lib/embeddings.js';
import { getWebSearchProviderInfo } from './_lib/webSearch.js';

/** Only signed-in readers have a cloud library, and only their own: an id sent by the caller is never trusted. */
function resolveSyncUserId(session) {
  return session ? `google:${session.sub}` : null;
}

const GUEST_RESPONSE = {
  configured: false,
  found: false,
  synced: false,
  storageMode: 'browser-local',
  hits: [],
  note: 'Guest sessions stay on this device.',
};

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  const hasDbUrl = Boolean(getMempaDatabaseUrl());
  const embInfo = getEmbeddingProviderInfo();
  const webInfo = getWebSearchProviderInfo();

  if (req.method === 'GET') {
    const action = String(req.query?.action || 'status');
    const sql = hasDbUrl ? await getMempaSqlClient() : null;

    if (action === 'pull') {
      if (!sql) {
        return res.status(200).json({
          configured: false,
          found: false,
          storageMode: 'browser-local',
          note: 'Neon DATABASE_URL not configured on server.',
        });
      }
      const session = getVerifiedSession(req);
      if (session?.provider === 'demo') return res.status(200).json(GUEST_RESPONSE);
      const userId = resolveSyncUserId(session);
      if (!userId) return res.status(403).json({ error: 'Please sign in to open this library.' });
      let pulled;
      try {
        pulled = await readLibrary(sql, userId, String(req.query?.after || ''), String(req.query?.have || ''));
      } catch (err) {
        console.error('[library] could not read:', err instanceof Error ? err.message : err);
        return res.status(503).json({ error: 'Your library could not be read just now.' });
      }
      return res.status(200).json({
        configured: true,
        storageMode: 'neon-postgres',
        ...pulled,
      });
    }

    const vectorEnabled = sql ? await checkVectorSupport(sql) : false;
    return res.status(200).json({
      configured: Boolean(sql),
      storageMode: sql ? 'neon-postgres' : 'browser-local',
      schema: 'mempa',
      vectorEnabled,
      embeddingProvider: embInfo.model,
      webSearchProvider: webInfo.label,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = readJsonBody(req);
  const action = String(body.action || 'push');
  const sql = await getMempaSqlClient();

  if (!sql) {
    return res.status(200).json({
      configured: false,
      synced: false,
      storageMode: 'browser-local',
      hits: [],
      note: 'Neon DATABASE_URL not configured — data remains safely persisted in local browser storage.',
    });
  }

  try {
    const session = getVerifiedSession(req);
    if (session?.provider === 'demo') return res.status(200).json(GUEST_RESPONSE);
    const userId = resolveSyncUserId(session);
    if (!userId) return res.status(403).json({ configured: true, synced: false, error: 'Please sign in to open this library.' });

    if (action === 'semantic-search') {
      const searchRes = await semanticSearchMempa(sql, {
        userId,
        query: body.query || '',
        scopeBookIds: Array.isArray(body.scopeBookIds) ? body.scopeBookIds : [],
        limit: Number(body.limit) || 6,
      });
      return res.status(200).json({
        configured: true,
        ...searchRes,
      });
    }

    // A page opened before libraries had rows sends everything at once. Its changes stay in that browser and join in on reload.
    if (action !== 'save') return res.status(409).json({ configured: true, synced: false, error: 'Please reload Mempa.' });
    const items = Array.isArray(body.items) ? body.items : [];
    const savedAt = await saveLibrary(sql, userId, {
      state: body.state || null,
      items,
      removed: Array.isArray(body.removed) ? body.removed : [],
      baseAt: body.baseAt,
    });
    if (!savedAt) return res.status(409).json({ configured: true, synced: false, isOlder: true, error: 'A newer copy is saved.' });
    // The library is safe by now, so trouble with the copies used for search is only worth a log line.
    const counts = body.state
      ? await upsertMempaSnapshot(sql, userId, { ...body.state, books: items }).catch((err) => {
          console.error('[library] saved, but not every part was copied:', err instanceof Error ? err.message : err);
          return null;
        })
      : null;
    return res.status(200).json({
      configured: true,
      synced: true,
      storageMode: 'neon-postgres',
      counts,
      syncedAt: savedAt,
    });
  } catch (err) {
    console.error('[library] could not save:', err instanceof Error ? err.message : err);
    return res.status(502).json({
      configured: true,
      synced: false,
      error: err instanceof Error ? err.message : 'Neon sync failed.',
    });
  }
}
