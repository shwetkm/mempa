import type { Book, RecallSession } from '../types/mempa';
import { queryCloudSemanticSearch, type SemanticSearchHit } from './cloudSync';

const DIM = 384;

const CONCEPT_CLUSTERS: string[][] = [
  ['bias', 'biases', 'heuristic', 'heuristics', 'wysiati', 'illusion', 'overconfidence', 'intuition', 'system1', 'system2', 'cognitive', 'fallacy', 'judgment', 'rational'],
  ['antifragile', 'fragile', 'fragility', 'optionality', 'barbell', 'convexity', 'asymmetric', 'volatility', 'uncertainty', 'risk', 'tail', 'robust', 'upside'],
  ['memory', 'recall', 'retrieval', 'spaced', 'repetition', 'retention', 'forgetting', 'remember', 'learning', 'mastery', 'review', 'takeaway'],
  ['habit', 'habits', 'routine', 'cue', 'ritual', 'rhythm', 'consistency', 'discipline', 'daily', 'focus', 'attention'],
  ['research', 'paper', 'papers', 'methodology', 'method', 'study', 'dataset', 'sample', 'experiment', 'empirical', 'limitations', 'hypothesis', 'citation', 'threepass', 'academic'],
  ['strategy', 'decision', 'decisions', 'model', 'mental', 'framework', 'thinking', 'analysis', 'premortem', 'tradeoff', 'assumption', 'assumptions', 'counterargument'],
  ['story', 'fiction', 'character', 'motivation', 'plot', 'theme', 'symbolism', 'narrative', 'novel', 'literature', 'poetry'],
  ['product', 'leadership', 'management', 'team', 'startup', 'business', 'growth', 'compound', 'compounding', 'leverage'],
  ['ai', 'agent', 'agents', 'llm', 'neural', 'embedding', 'vector', 'semantic', 'software', 'engineering', 'systems'],
];

const TERM_TO_CLUSTERS = new Map<string, number[]>();
CONCEPT_CLUSTERS.forEach((terms, idx) => {
  terms.forEach((t) => {
    const prev = TERM_TO_CLUSTERS.get(t) || [];
    prev.push(idx);
    TERM_TO_CLUSTERS.set(t, prev);
  });
});

function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function tokenize(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9\u0900-\u0D7F]+/)
    .filter((w) => w.length >= 2);
}

export function embedLocalBrowserText(text: string): Float32Array {
  const vec = new Float32Array(DIM);
  const tokens = tokenize(text);
  if (tokens.length === 0) return vec;

  const add = (key: string, weight: number) => {
    const h = fnv1a(key);
    const idx = h % DIM;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    add(`w:${tok}`, 1.0);
    const stem = tok.replace(/(ing|ed|es|s|ly|tion|ment)$/, '');
    if (stem.length >= 3 && stem !== tok) add(`s:${stem}`, 0.75);
    const clusters = TERM_TO_CLUSTERS.get(tok) || TERM_TO_CLUSTERS.get(stem);
    if (clusters) {
      for (const c of clusters) add(`c:${c}`, 1.4);
    }
    if (i + 1 < tokens.length) add(`b:${tok}_${tokens[i + 1]}`, 0.7);
    if (tok.length >= 4) {
      const padded = `^${tok}$`;
      for (let k = 0; k <= padded.length - 3; k += 1) {
        add(`t:${padded.slice(k, k + 3)}`, 0.2);
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < DIM; i += 1) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < DIM; i += 1) vec[i] /= norm;
  return vec;
}

export function cosineSim(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += a[i] * b[i];
  return dot;
}

/**
 * Ranks books by hybrid semantic similarity (vector cosine + lexical boost) for conceptual search.
 */
export function rankBooksSemantically(
  query: string,
  books: Book[],
  recalls: RecallSession[] = [],
  minScore = 0.16,
): Map<string, number> {
  const cleanQ = query.trim();
  const scores = new Map<string, number>();
  if (cleanQ.length < 3) return scores;

  const qVec = embedLocalBrowserText(cleanQ);
  const recallsByBook = new Map<string, string[]>();
  for (const r of recalls) {
    const arr = recallsByBook.get(r.bookId) || [];
    arr.push(`${r.memoryCrystal} ${r.userApplicationExample || ''}`);
    recallsByBook.set(r.bookId, arr);
  }

  for (const b of books) {
    const fields = [
      `${b.title} ${b.author} ${b.category} ${b.chapterTitle} ${(b.tags || []).join(' ')}`,
      b.coverQuote || '',
      `${b.bookMetadata?.researchQuestion || ''} ${b.bookMetadata?.methodology || ''} ${b.bookMetadata?.results || ''} ${b.bookMetadata?.limitations || ''}`,
      ...b.highlights.slice(0, 6),
      ...b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 6),
      ...(recallsByBook.get(b.id) || []).slice(0, 4),
      ...b.blocks.slice(0, 4).map((blk) => blk.text),
    ].filter((s) => s.trim().length > 2);

    // MaxSim across short passages + full-doc average prevents long books from diluting semantic hits
    let bestSim = 0;
    for (const field of fields) {
      const s = cosineSim(qVec, embedLocalBrowserText(field));
      if (s > bestSim) bestSim = s;
    }
    const fullSim = cosineSim(qVec, embedLocalBrowserText(fields.join(' ')));
    const combined = Math.max(bestSim, fullSim);
    if (combined >= minScore) {
      scores.set(b.id, Number(combined.toFixed(4)));
    }
  }
  return scores;
}

/**
 * Hybrid semantic passage retrieval: tries Neon pgvector first when cloud sync is active,
 * and falls back seamlessly to local in-browser vector cosine search.
 */
export async function retrieveHybridPassages(params: {
  query: string;
  books: Book[];
  recalls: RecallSession[];
  scopeBookIds?: string[];
  cloudConfigured?: boolean;
  limit?: number;
}): Promise<{ engine: 'pgvector' | 'local-semantic'; hits: SemanticSearchHit[] }> {
  const limit = params.limit || 6;
  if (params.cloudConfigured) {
    const cloud = await queryCloudSemanticSearch({
      query: params.query,
      scopeBookIds: params.scopeBookIds,
      limit,
    });
    if (cloud.usedCloud && cloud.hits.length > 0) {
      return { engine: cloud.engine, hits: cloud.hits };
    }
  }

  const qVec = embedLocalBrowserText(params.query);
  const allowed = params.scopeBookIds && params.scopeBookIds.length > 0 ? new Set(params.scopeBookIds) : null;
  const candidates: SemanticSearchHit[] = [];

  for (const b of params.books) {
    if (b.archived) continue;
    if (allowed && !allowed.has(b.id)) continue;

    const overview = [b.title, b.author, b.coverQuote, b.blocks[0]?.text || ''].filter(Boolean).join(' · ');
    candidates.push({
      id: `local-src-${b.id}`,
      itemId: b.id,
      chunkKind: 'source_passage',
      sourceTitle: b.title,
      sourceLocation: b.chapterTitle || 'Overview',
      contentText: overview.slice(0, 320),
      similarity: Number(cosineSim(qVec, embedLocalBrowserText(overview)).toFixed(4)),
      engine: 'local-semantic',
    });

    b.highlights.slice(0, 5).forEach((hl, i) => {
      candidates.push({
        id: `local-hl-${b.id}-${i}`,
        itemId: b.id,
        chunkKind: 'highlight',
        sourceTitle: b.title,
        sourceLocation: b.chapterTitle || 'Highlight',
        contentText: hl.slice(0, 300),
        similarity: Number(cosineSim(qVec, embedLocalBrowserText(`${b.title} ${hl}`)).toFixed(4)),
        engine: 'local-semantic',
      });
    });

    b.notes
      .filter((n) => !n.deleted && n.text)
      .slice(0, 5)
      .forEach((n, i) => {
        candidates.push({
          id: `local-note-${b.id}-${i}`,
          itemId: b.id,
          chunkKind: 'note',
          sourceTitle: b.title,
          sourceLocation: n.chapterOrSection || (n.pageNumber ? `p. ${n.pageNumber}` : 'Your note'),
          contentText: n.text.slice(0, 300),
          similarity: Number(cosineSim(qVec, embedLocalBrowserText(`${b.title} ${n.text}`)).toFixed(4)),
          engine: 'local-semantic',
        });
      });
  }

  for (const r of params.recalls) {
    if (allowed && !allowed.has(r.bookId)) continue;
    const text = `${r.memoryCrystal}${r.userApplicationExample ? ` (Applied: ${r.userApplicationExample})` : ''}`;
    candidates.push({
      id: `local-rec-${r.id}`,
      itemId: r.bookId,
      chunkKind: 'takeaway',
      sourceTitle: r.bookTitle,
      sourceLocation: r.chapterOrSection || r.chapterTitle || 'Takeaway',
      contentText: text.slice(0, 300),
      similarity: Number(cosineSim(qVec, embedLocalBrowserText(`${r.bookTitle} ${text}`)).toFixed(4)),
      engine: 'local-semantic',
    });
  }

  const hits = candidates
    .filter((c) => c.similarity >= 0.12)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);

  return { engine: 'local-semantic', hits };
}
