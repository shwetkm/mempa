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
      const userId = session
        ? `${session.provider === 'demo' ? 'demo' : 'google'}:${session.sub}`
        : String(req.query?.userId || 'local-reader').slice(0, 120);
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
    const userId = session
      ? `${session.provider === 'demo' ? 'demo' : 'google'}:${session.sub}`
      : String(body.userId || 'local-reader').slice(0, 120);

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
