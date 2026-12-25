import { handlePreflight, readJsonBody } from './_lib/sarvamClient.js';
import { getMempaDatabaseUrl, getMempaSqlClient, upsertMempaSnapshot } from './_lib/mempaDb.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  const hasDbUrl = Boolean(getMempaDatabaseUrl());
  if (req.method === 'GET') {
    return res.status(200).json({
      configured: hasDbUrl,
      storageMode: hasDbUrl ? 'neon-postgres' : 'browser-local',
      schema: 'mempa',
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const sql = await getMempaSqlClient();
  if (!sql) {
    return res.status(200).json({
      synced: false,
      storageMode: 'browser-local',
      note: 'Neon DATABASE_URL not configured — data remains safely persisted in local browser storage.',
    });
  }

  try {
    const body = readJsonBody(req);
    const userId = String(body.userId || 'local-reader').slice(0, 120);
    const snapshot = body.snapshot || {};
    const counts = await upsertMempaSnapshot(sql, userId, snapshot);
    return res.status(200).json({
      synced: true,
      storageMode: 'neon-postgres',
      counts,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(502).json({
      synced: false,
      error: err instanceof Error ? err.message : 'Neon sync failed.',
    });
  }
}
