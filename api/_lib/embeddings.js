/**
 * Modular Semantic Embedding & Hybrid Vector Retrieval Adapter for mempa.
 *
 * Provider precedence (auto-detected via env vars, zero secret leakage):
 *  1. GEMINI_API_KEY -> Gemini text-embedding-004 (768-dim)
 *  2. OPENAI_API_KEY -> OpenAI text-embedding-3-small (768-dim)
 *  3. Built-in local-semantic-768 -> Deterministic 768-dim L2-normalized semantic vector
 *     (concept-synonym expansion + word unigrams/bigrams + character trigrams).
 *
 * All providers emit a 768-dim L2-normalized float array compatible with pgvector vector(768).
 */

export const EMBEDDING_DIM = 768;

const CONCEPT_GROUPS = [
  ['bias', 'biases', 'heuristic', 'heuristics', 'wysiwati', 'wysiat', 'wysiaty', 'wysiati', 'illusion', 'overconfidence', 'intuition', 'system1', 'system2', 'cognitive', 'fallacy', 'judgment'],
  ['antifragile', 'fragile', 'fragility', 'optionality', 'barbell', 'convexity', 'asymmetric', 'volatility', 'uncertainty', 'risk', 'blackswan', 'tail', 'robust'],
  ['memory', 'recall', 'retrieval', 'spaced', 'repetition', 'retention', 'forgetting', 'remember', 'learning', 'mastery', 'review', 'takeaway'],
  ['habit', 'habits', 'routine', 'cue', 'ritual', 'rhythm', 'consistency', 'discipline', 'daily', 'focus', 'attention', 'deepwork'],
  ['research', 'paper', 'methodology', 'method', 'study', 'dataset', 'sample', 'experiment', 'empirical', 'limitations', 'hypothesis', 'citation', 'threepass', 'academic'],
  ['strategy', 'decision', 'decisions', 'model', 'mental', 'framework', 'thinking', 'analysis', 'premortem', 'tradeoff', 'assumption', 'assumptions', 'counterargument'],
  ['story', 'fiction', 'character', 'motivation', 'plot', 'theme', 'symbolism', 'narrative', 'novel', 'literature', 'poetry'],
  ['product', 'leadership', 'management', 'team', 'startup', 'business', 'growth', 'compound', 'compounding', 'leverage'],
  ['ai', 'agent', 'agents', 'llm', 'neural', 'embedding', 'vector', 'semantic', 'model', 'software', 'engineering', 'systems'],
];

const SYNONYM_LOOKUP = new Map();
for (let g = 0; g < CONCEPT_GROUPS.length; g += 1) {
  for (const term of CONCEPT_GROUPS[g]) {
    const existing = SYNONYM_LOOKUP.get(term) || [];
    existing.push(g);
    SYNONYM_LOOKUP.set(term, existing);
  }
}

export function getEmbeddingProviderInfo() {
  if ((process.env.GEMINI_API_KEY || '').trim()) {
    return { provider: 'gemini', model: 'text-embedding-004', dim: EMBEDDING_DIM, neural: true };
  }
  if ((process.env.OPENAI_API_KEY || '').trim()) {
    return { provider: 'openai', model: 'text-embedding-3-small', dim: EMBEDDING_DIM, neural: true };
  }
  return { provider: 'local-hybrid', model: 'local-semantic-768', dim: EMBEDDING_DIM, neural: false };
}

function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function tokenizeText(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9\u0900-\u0D7F]+/)
    .filter((w) => w.length >= 2);
}

export function computeLocalSemanticVector(rawText, dim = EMBEDDING_DIM) {
  const vec = new Float64Array(dim);
  const tokens = tokenizeText(rawText);
  if (tokens.length === 0) return Array.from(vec);

  const addFeature = (key, weight) => {
    const h = fnv1a32(key);
    const idx = h % dim;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    addFeature(`w:${tok}`, 1.0);
    // Light stem (strips common English suffixes for recall/recalling/recalled)
    const stem = tok.replace(/(ing|ed|es|s|ly|tion|ment)$/, '');
    if (stem.length >= 3 && stem !== tok) addFeature(`s:${stem}`, 0.75);

    // Concept-cluster expansion so semantically related vocabulary aligns in cosine space
    const groups = SYNONYM_LOOKUP.get(tok) || SYNONYM_LOOKUP.get(stem);
    if (groups) {
      for (const g of groups) {
        addFeature(`c:cluster_${g}`, 1.35);
      }
    }

    // Word bigrams
    if (i + 1 < tokens.length) {
      addFeature(`b:${tok}_${tokens[i + 1]}`, 0.7);
    }

    // Character trigrams for morphological & Indic/bilingual similarity
    if (tok.length >= 4) {
      const padded = `^${tok}$`;
      for (let c = 0; c <= padded.length - 3; c += 1) {
        addFeature(`t:${padded.slice(c, c + 3)}`, 0.22);
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < dim; i += 1) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  const out = new Array(dim);
  for (let i = 0; i < dim; i += 1) {
    out[i] = Number((vec[i] / norm).toFixed(6));
  }
  return out;
}

async function fetchGeminiEmbedding(text) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'models/text-embedding-004',
      content: { parts: [{ text: String(text || '').slice(0, 6000) }] },
      outputDimensionality: EMBEDDING_DIM,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Gemini embed failed (${res.status})`);
  const data = await res.json();
  const values = data?.embedding?.values;
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIM) {
    throw new Error('Invalid Gemini embedding shape');
  }
  return values;
}

async function fetchOpenAiEmbeddings(texts) {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'text-embedding-3-small',
      dimensions: EMBEDDING_DIM,
      input: texts.map((t) => String(t || '').slice(0, 6000)),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`OpenAI embed failed (${res.status})`);
  const data = await res.json();
  if (!Array.isArray(data?.data)) throw new Error('Invalid OpenAI embeddings shape');
  return data.data.map((row) => row.embedding);
}

export async function embedText(text) {
  const info = getEmbeddingProviderInfo();
  try {
    if (info.provider === 'gemini') {
      return { vector: await fetchGeminiEmbedding(text), model: info.model, provider: info.provider };
    }
    if (info.provider === 'openai') {
      const [vec] = await fetchOpenAiEmbeddings([text]);
      return { vector: vec, model: info.model, provider: info.provider };
    }
  } catch {
    // Graceful fallback to deterministic local semantic vector
  }
  return {
    vector: computeLocalSemanticVector(text),
    model: 'local-semantic-768',
    provider: 'local-hybrid',
  };
}

export async function embedBatch(texts) {
  if (!Array.isArray(texts) || texts.length === 0) {
    return { vectors: [], model: 'local-semantic-768', provider: 'local-hybrid' };
  }
  const info = getEmbeddingProviderInfo();
  try {
    if (info.provider === 'openai') {
      const vectors = await fetchOpenAiEmbeddings(texts.slice(0, 64));
      return { vectors, model: info.model, provider: info.provider };
    }
    if (info.provider === 'gemini') {
      const vectors = await Promise.all(texts.slice(0, 24).map((t) => fetchGeminiEmbedding(t)));
      return { vectors, model: info.model, provider: info.provider };
    }
  } catch {
    // Fall back cleanly to local semantic vectors
  }
  return {
    vectors: texts.map((t) => computeLocalSemanticVector(t)),
    model: 'local-semantic-768',
    provider: 'local-hybrid',
  };
}

export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = Number(a[i]) || 0;
    const y = Number(b[i]) || 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function formatPgVectorLiteral(vec) {
  return `[${vec.map((n) => (Number.isFinite(n) ? Number(n).toFixed(6) : '0')).join(',')}]`;
}

/**
 * Extracts compact, source-attributed knowledge chunks from a mempa snapshot
 * for indexing into mempa.knowledge_embeddings.
 */
export function buildChunksFromSnapshot(snapshot) {
  const chunks = [];
  const books = Array.isArray(snapshot?.books) ? snapshot.books : [];
  for (const b of books.slice(0, 40)) {
    if (b.archived) continue;
    const baseText = [
      b.title,
      b.author,
      b.category,
      b.coverQuote,
      b.bookMetadata?.researchQuestion,
      b.bookMetadata?.results,
      ...(Array.isArray(b.blocks) ? b.blocks.slice(0, 3).map((blk) => blk.text) : []),
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 1200);

    if (baseText) {
      chunks.push({
        id: `emb-src-${b.id}`,
        itemId: b.id,
        chunkKind: 'source_passage',
        sourceTitle: b.title || '',
        sourceLocation: b.chapterTitle || (b.currentPage ? `p. ${b.currentPage}` : 'Overview'),
        contentText: baseText,
      });
    }

    for (const [idx, hl] of (b.highlights || []).slice(0, 4).entries()) {
      chunks.push({
        id: `emb-hl-${b.id}-${idx}`,
        itemId: b.id,
        chunkKind: 'highlight',
        sourceTitle: b.title || '',
        sourceLocation: b.chapterTitle || 'Highlight',
        contentText: String(hl).slice(0, 700),
      });
    }

    const notes = (b.notes || []).filter((n) => !n.deleted && n.text);
    for (const [idx, note] of notes.slice(0, 4).entries()) {
      chunks.push({
        id: `emb-note-${b.id}-${idx}`,
        itemId: b.id,
        chunkKind: 'note',
        sourceTitle: b.title || '',
        sourceLocation: note.chapterOrSection || (note.pageNumber ? `p. ${note.pageNumber}` : 'User note'),
        contentText: String(note.text).slice(0, 700),
      });
    }
  }

  const recalls = Array.isArray(snapshot?.recalls) ? snapshot.recalls : [];
  for (const r of recalls.slice(0, 30)) {
    const txt = [r.memoryCrystal, r.userApplicationExample, r.transcript].filter(Boolean).join(' — ').slice(0, 800);
    if (!txt) continue;
    chunks.push({
      id: `emb-rec-${r.id}`,
      itemId: r.bookId,
      chunkKind: 'takeaway',
      sourceTitle: r.bookTitle || '',
      sourceLocation: r.chapterOrSection || r.chapterTitle || 'Takeaway',
      contentText: txt,
    });
  }

  return chunks.slice(0, 120);
}
