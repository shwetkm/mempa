import { handlePreflight, readJsonBody } from '../_lib/sarvamClient.js';
import { getVerifiedSession } from '../_lib/authSession.js';
import { getMempaSqlClient, queryPaginatedMemoryFeed } from '../_lib/mempaDb.js';

/**
 * Server-Side Paginated Memory Feed (`POST /api/sarvam/memory-feed`).
 * Scales cleanly to 500–1,000+ books by querying Neon PostgreSQL with LIMIT/OFFSET pagination
 * when authenticated & configured, without shipping full-library arrays over the wire.
 */
export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const body = readJsonBody(req);
  const category = typeof body.category === 'string' && body.category !== 'all' ? body.category : null;
  const theme = typeof body.theme === 'string' && body.theme !== 'all' ? body.theme : null;
  const limit = Math.min(50, Math.max(1, Number(body.limit) || 12));
  const offset = Math.max(0, Number(body.offset) || 0);

  const authUser = getVerifiedSession(req);
  const isGuest = authUser?.provider === 'demo';
  const sql = authUser?.sub && !isGuest ? await getMempaSqlClient() : null;

  if (!sql || !authUser?.sub) {
    return res.status(200).json({
      source: 'local',
      configured: Boolean(sql),
      items: [],
      themes: [],
      totalCount: 0,
      hasMore: false,
      nextOffset: null,
    });
  }

  try {
    const page = await queryPaginatedMemoryFeed(sql, {
      userId: `google:${authUser.sub}`, // must match the key used by readloop-sync
      category,
      theme,
      limit,
      offset,
    });
    return res.status(200).json({
      source: 'neon',
      configured: true,
      ...page,
    });
  } catch (err) {
    return res.status(200).json({
      source: 'local',
      configured: true,
      error: err instanceof Error ? err.message : 'Memory feed fallback',
      items: [],
      themes: [],
      totalCount: 0,
      hasMore: false,
      nextOffset: null,
    });
  }
}
