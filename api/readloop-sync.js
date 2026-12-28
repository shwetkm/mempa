import { handlePreflight, readJsonBody } from './_lib/sarvamClient.js';
import { getVerifiedSession } from './_lib/authSession.js';
import {
  checkVectorSupport,
  fetchMempaSnapshot,
  getMempaDatabaseUrl,
  getMempaSqlClient,
  semanticSearchMempa,
  upsertMempaSnapshot,
} from './_lib/mempaDb.js';
import { getEmbeddingProviderInfo } from './_lib/embeddings.js';
import { getWebSearchProviderInfo } from './_lib/webSearch.js';

/**
 * Signed-in readers get their own namespaced row. Unsigned callers may only use a plain local id:
 * without this check anyone could read an account's library by sending its "google:<id>" key.
 */
function resolveSyncUserId(session, requested) {
  if (session) return `google:${session.sub}`;
  const id = String(requested || 'local-reader').slice(0, 120);
  return /^\s*(google|demo):/i.test(id) ? null : id;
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
      const userId = resolveSyncUserId(session, req.query?.userId);
      if (!userId) return res.status(403).json({ error: 'Please sign in to open this library.' });
      const pulled = await fetchMempaSnapshot(sql, userId);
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
    const userId = resolveSyncUserId(session, body.userId);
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

    const snapshot = body.snapshot || {};
    const counts = await upsertMempaSnapshot(sql, userId, snapshot);
    return res.status(200).json({
      configured: true,
      synced: true,
      storageMode: 'neon-postgres',
      counts,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(502).json({
      configured: true,
      synced: false,
      error: err instanceof Error ? err.message : 'Neon sync failed.',
    });
  }
}
