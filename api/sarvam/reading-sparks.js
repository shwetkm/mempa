import { handlePreflight, readJsonBody } from '../_lib/sarvamClient.js';
import { rankWorkspaceKnowledge } from '../_lib/embeddings.js';

/**
 * Reading-Time Cross-Book Memory Sparks (`POST /api/sarvam/reading-sparks`).
 * Fast (~5ms), zero-hallucination 768-dim hybrid semantic check that surfaces up to 2 genuine
 * connections or intellectual tensions from the user's OTHER reads & Living Themes right as they read.
 */
export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const startedAt = Date.now();
  const body = readJsonBody(req);
  const activeBookId = String(body.activeBookId || '').trim();
  const activeBookTitle = String(body.activeBookTitle || '').trim();
  const chapterTitle = String(body.chapterTitle || '').trim();
  const excerpt = String(body.excerpt || '').trim().slice(0, 1400);

  if (!excerpt && !activeBookTitle) {
    return res.status(200).json({ latencyMs: 0, sparks: [] });
  }

  const allBooks = Array.isArray(body.books) ? body.books : [];
  const otherBooks = allBooks.filter((b) => b && b.id !== activeBookId && !b.archived);
  const memories = (Array.isArray(body.memories) ? body.memories : []).filter(
    (m) => m && m.sourceBookId !== activeBookId,
  );
  const recalls = (Array.isArray(body.recalls) ? body.recalls : []).filter(
    (r) => r && r.bookId !== activeBookId,
  );
  const derivedInsights = Array.isArray(body.derivedInsights) ? body.derivedInsights : [];
  const livingThemeSyntheses =
    body.livingThemeSyntheses && typeof body.livingThemeSyntheses === 'object'
      ? body.livingThemeSyntheses
      : {};

  const sparks = [];

  // 1. Check Living Theme evolution logs FIRST for an explicit tension / shift involving this book!
  for (const lt of Object.values(livingThemeSyntheses)) {
    if (!lt || !Array.isArray(lt.evolutionLog)) continue;
    for (const ev of lt.evolutionLog) {
      if (!ev?.summary) continue;
      const involvesCurrent = ev.fromBookId === activeBookId || ev.toBookId === activeBookId;
      if (!involvesCurrent) continue;
      const peerId = ev.fromBookId === activeBookId ? ev.toBookId : ev.fromBookId;
      const peerTitle = ev.fromBookId === activeBookId ? ev.toBookTitle : ev.fromBookTitle;
      if (!peerId || !peerTitle || peerId === activeBookId) continue;
      sparks.push({
        id: `spark-ev-${ev.id || peerId}`,
        relation: ev.relation || 'extends',
        theme: lt.theme || undefined,
        sourceBookId: peerId,
        sourceBookTitle: peerTitle,
        snippet: String(ev.summary).slice(0, 220),
        similarity: 0.92,
      });
      if (sparks.length >= 1) break;
    }
    if (sparks.length >= 1) break;
  }

  // 2. Hybrid semantic retrieval across all OTHER reads, highlights, notes, recalls & cross-book insights
  const queryText = [activeBookTitle, chapterTitle, excerpt].filter(Boolean).join(' · ');
  const otherInsights = derivedInsights.filter(
    (ins) =>
      Array.isArray(ins.sourceBookIds) &&
      ins.sourceBookIds.some((id) => id && id !== activeBookId),
  );

  const hits = rankWorkspaceKnowledge({
    query: queryText,
    books: otherBooks,
    memories,
    derivedInsights: otherInsights,
    recalls,
    topK: 8,
    minScore: 0.16,
  });

  const usedBooks = new Set(sparks.map((s) => s.sourceBookId));
  for (const h of hits) {
    // Pick a peer book ID that is NOT the currently open book
    let peerId = h.sourceBookId;
    let peerTitle = h.sourceBookTitle;
    if (peerId === activeBookId) continue;
    if (!peerId || !peerTitle) continue;
    if (usedBooks.has(peerId)) continue;
    usedBooks.add(peerId);
    sparks.push({
      id: `spark-${h.id}`,
      relation: h.kind === 'insight' ? 'connection' : 'memory',
      theme: h.theme || undefined,
      sourceBookId: peerId,
      sourceBookTitle: peerTitle,
      snippet: String(h.text || '').slice(0, 220),
      similarity: h.similarity,
    });
    if (sparks.length >= 2) break;
  }

  return res.status(200).json({
    latencyMs: Date.now() - startedAt,
    sparks,
  });
}
