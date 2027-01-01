import { withCredits } from '../_lib/creditGuard.js';
import { handlePreflight, readJsonBody } from '../_lib/sarvamClient.js';
import { rankWorkspaceKnowledge } from '../_lib/embeddings.js';
import { getMempaSqlClient, semanticSearchMempa } from '../_lib/mempaDb.js';
import { getVerifiedSession } from '../_lib/authSession.js';

/**
 * Hybrid Semantic Memory Search (`POST /api/ai/memory-search`).
 * Combines Neon pgvector `mempa.knowledge_embeddings` retrieval (when signed in & configured)
 * with fast 768-dim hybrid vector+lexical ranking across the user's full library, highlights,
 * notes, recalls, structured memories, and derived insights.
 */
async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const startedAt = Date.now();
  const body = readJsonBody(req);
  const query = String(body.query || '').trim();
  const limit = Math.min(20, Math.max(1, Number(body.limit) || 10));

  if (!query) {
    return res.status(200).json({
      engine: 'local-hybrid',
      latencyMs: 0,
      hits: [],
    });
  }

  const books = Array.isArray(body.books) ? body.books : [];
  const memories = Array.isArray(body.memories) ? body.memories : [];
  const derivedInsights = Array.isArray(body.derivedInsights) ? body.derivedInsights : [];
  const livingThemeSyntheses =
    body.livingThemeSyntheses && typeof body.livingThemeSyntheses === 'object'
      ? body.livingThemeSyntheses
      : {};
  const recalls = Array.isArray(body.recalls) ? body.recalls : [];

  // 1. Local full-workspace 768-dim hybrid ranking (covers unsynced/local edits instantaneously)
  const localHits = rankWorkspaceKnowledge({
    query,
    books,
    memories,
    derivedInsights,
    livingThemeSyntheses,
    recalls,
    topK: limit,
    minScore: 0.08,
  });

  // 2. Optional Neon pgvector search when authenticated & DATABASE_URL is configured
  let dbHits = [];
  let usedPgVector = false;
  try {
    const authUser = getVerifiedSession(req);
    // Guests share one demo identity, so they never read from the shared database.
    const isGuest = authUser?.provider === 'demo';
    const sql = authUser?.sub && !isGuest ? await getMempaSqlClient() : null;
    if (sql && authUser?.sub) {
      const dbRes = await semanticSearchMempa(sql, {
        userId: `google:${authUser.sub}`, // must match the key used by readloop-sync
        query,
        limit: Math.min(8, limit),
      });
      if (Array.isArray(dbRes?.hits) && dbRes.hits.length > 0) {
        usedPgVector = dbRes.engine === 'pgvector';
        dbHits = dbRes.hits.map((h) => ({
          id: `pg-${h.id}`,
          kind: h.chunkKind === 'source_passage' ? 'book' : h.chunkKind || 'note',
          title: h.sourceTitle || 'Library match',
          text: String(h.contentText || '').slice(0, 320),
          sourceBookId: h.itemId || undefined,
          sourceBookTitle: h.sourceTitle || undefined,
          similarity: Number(h.similarity || 0),
        }));
      }
    }
  } catch {
    // Graceful fallback to local hybrid hits
  }

  // Merge and deduplicate DB pgvector hits + workspace hybrid hits
  const merged = [...dbHits, ...localHits].sort((a, b) => b.similarity - a.similarity);
  const seen = new Set();
  const hits = [];
  for (const hit of merged) {
    const key = hit.text.toLowerCase().replace(/\s+/g, ' ').slice(0, 56);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    hits.push(hit);
    if (hits.length >= limit) break;
  }

  return res.status(200).json({
    engine: usedPgVector ? 'pgvector+hybrid' : 'local-hybrid',
    latencyMs: Date.now() - startedAt,
    hits,
  });
}

export default withCredits(handler, { worksWithoutAi: true });
