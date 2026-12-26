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
  ['bias', 'biases', 'heuristic', 'heuristics', 'shortcut', 'shortcuts', 'wysiwati', 'wysiat', 'wysiaty', 'wysiati', 'illusion', 'overconfidence', 'intuition', 'system1', 'system2', 'cognitive', 'fallacy', 'judgment', 'fluency', 'mental'],
  ['antifragile', 'fragile', 'fragility', 'optionality', 'barbell', 'convexity', 'asymmetric', 'volatility', 'uncertainty', 'risk', 'blackswan', 'tail', 'robust', 'resilience', 'lindy'],
  ['memory', 'recall', 'retrieval', 'spaced', 'repetition', 'retention', 'forgetting', 'remember', 'learning', 'mastery', 'review', 'takeaway', 'abhyasa', 'practice'],
  ['habit', 'habits', 'routine', 'cue', 'ritual', 'rhythm', 'consistency', 'discipline', 'daily', 'focus', 'attention', 'deepwork', 'energy', 'willpower'],
  ['research', 'paper', 'methodology', 'method', 'study', 'dataset', 'sample', 'experiment', 'empirical', 'limitations', 'hypothesis', 'citation', 'threepass', 'academic'],
  ['strategy', 'decision', 'decisions', 'model', 'mental', 'framework', 'thinking', 'analysis', 'premortem', 'tradeoff', 'assumption', 'assumptions', 'counterargument', 'principles'],
  ['story', 'fiction', 'character', 'motivation', 'plot', 'theme', 'symbolism', 'narrative', 'novel', 'literature', 'poetry', 'philosophy', 'ethics', 'wisdom', 'niti', 'chanakya'],
  ['product', 'leadership', 'management', 'team', 'startup', 'business', 'growth', 'compound', 'compounding', 'leverage', 'wealth', 'capital', 'economics'],
  ['ai', 'agent', 'agents', 'llm', 'neural', 'embedding', 'vector', 'semantic', 'model', 'software', 'engineering', 'systems', 'recursive', 'selfimprovement', 'benchmark', 'eval', 'coding'],
  ['agriculture', 'spirulina', 'solar', 'cultivation', 'energy', 'climate', 'sustainability', 'biotech', 'production', 'facility', 'project', 'infrastructure'],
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
  for (const b of books.slice(0, 120)) {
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

    for (const [idx, hl] of (b.highlights || []).slice(0, 8).entries()) {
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
    for (const [idx, note] of notes.slice(0, 6).entries()) {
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
  for (const r of recalls.slice(0, 50)) {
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

  const structuredMemories = Array.isArray(snapshot?.structuredMemories) ? snapshot.structuredMemories : [];
  for (const m of structuredMemories.slice(0, 80)) {
    const txt = String(m.content || '').trim().slice(0, 700);
    if (!txt) continue;
    chunks.push({
      id: `emb-smem-${m.id}`,
      itemId: m.sourceBookId || null,
      chunkKind: 'memory',
      sourceTitle: m.sourceBookTitle || `Memory (${m.category || 'personal'})`,
      sourceLocation: m.category || 'personal',
      contentText: txt,
    });
  }

  const derivedInsights = Array.isArray(snapshot?.derivedInsights) ? snapshot.derivedInsights : [];
  for (const d of derivedInsights.slice(0, 60)) {
    const txt = [d.theme, d.title, d.insight, d.actionableStep].filter(Boolean).join(' — ').slice(0, 900);
    if (!txt) continue;
    chunks.push({
      id: `emb-ins-${d.id}`,
      itemId: Array.isArray(d.sourceBookIds) ? d.sourceBookIds[0] || null : null,
      chunkKind: 'insight',
      sourceTitle: d.title || 'Synthesized Insight',
      sourceLocation: d.theme || d.kind || 'insight',
      contentText: txt,
    });
  }

  const livingMap =
    snapshot?.livingThemeSyntheses && typeof snapshot.livingThemeSyntheses === 'object'
      ? snapshot.livingThemeSyntheses
      : {};
  for (const [k, lt] of Object.entries(livingMap).slice(0, 24)) {
    if (!lt?.currentUnderstanding) continue;
    const evSummary = Array.isArray(lt.evolutionLog)
      ? lt.evolutionLog.slice(0, 3).map((e) => `[${e.relation}] ${e.summary}`).join(' | ')
      : '';
    const txt = [lt.theme || k, lt.currentUnderstanding, evSummary].filter(Boolean).join(' — ').slice(0, 1000);
    chunks.push({
      id: `emb-theme-${k.replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
      itemId: Array.isArray(lt.sourceBookIds) ? lt.sourceBookIds[0] || null : null,
      chunkKind: 'theme',
      sourceTitle: lt.theme || k,
      sourceLocation: 'Living Theme',
      contentText: txt,
    });
  }

  return chunks.slice(0, 440);
}

/**
 * Fast, full-library hybrid semantic + lexical retriever (768-dim cosine + concept-cluster + token overlap).
 * Scales smoothly to 100+ books and thousands of highlights/notes/memories/insights without truncation blind spots.
 */
export function rankWorkspaceKnowledge({
  query,
  books = [],
  memories = [],
  derivedInsights = [],
  livingThemeSyntheses = {},
  recalls = [],
  topK = 10,
  minScore = 0.08,
}) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ) return [];

  const qVec = computeLocalSemanticVector(cleanQ);
  const qTokens = new Set(tokenizeText(cleanQ).filter((t) => t.length >= 3));
  const candidates = [];

  if (livingThemeSyntheses && typeof livingThemeSyntheses === 'object') {
    for (const [k, lt] of Object.entries(livingThemeSyntheses)) {
      if (!lt?.currentUnderstanding) continue;
      const evLines = Array.isArray(lt.evolutionLog)
        ? lt.evolutionLog.slice(0, 4).map((e) => `${e.relation}: ${e.summary}`).join(' | ')
        : '';
      const searchBody = [lt.theme || k, lt.currentUnderstanding, evLines].filter(Boolean).join(' — ');
      candidates.push({
        id: `theme-${k}`,
        kind: 'insight',
        title: `Living Theme · ${lt.theme || k}`,
        text: evLines ? `${lt.currentUnderstanding} (${evLines.slice(0, 140)})` : lt.currentUnderstanding,
        theme: lt.theme || k,
        sourceBookId: Array.isArray(lt.sourceBookIds) ? lt.sourceBookIds[0] : undefined,
        sourceBookTitle: Array.isArray(lt.sourceBookTitles) ? lt.sourceBookTitles.join(', ') : undefined,
        searchBody,
        boost: 1.18,
      });
    }
  }

  for (const d of Array.isArray(derivedInsights) ? derivedInsights : []) {
    const text = [d.theme, d.title, d.insight, d.actionableStep].filter(Boolean).join(' — ');
    if (!text.trim()) continue;
    candidates.push({
      id: `ins-${d.id || d.title}`,
      kind: 'insight',
      title: d.title || 'Derived Insight',
      text: d.insight || text,
      theme: d.theme || undefined,
      sourceBookId: Array.isArray(d.sourceBookIds) ? d.sourceBookIds[0] : undefined,
      sourceBookTitle: Array.isArray(d.sourceBookTitles) ? d.sourceBookTitles.join(', ') : undefined,
      searchBody: text,
      boost: 1.15,
    });
  }

  for (const m of Array.isArray(memories) ? memories : []) {
    const text = String(m.content || '').trim();
    if (!text) continue;
    candidates.push({
      id: `mem-${m.id || text.slice(0, 24)}`,
      kind: 'memory',
      title: m.category ? `Memory (${m.category})` : 'Memory',
      text,
      sourceBookId: m.sourceBookId || undefined,
      sourceBookTitle: m.sourceBookTitle || undefined,
      searchBody: `${m.category || ''} ${m.sourceBookTitle || ''} ${text}`,
      boost: 1.08,
    });
  }

  for (const r of Array.isArray(recalls) ? recalls : []) {
    const text = String(r.memoryCrystal || r.transcript || '').trim();
    if (!text) continue;
    candidates.push({
      id: `rec-${r.id || r.bookId || text.slice(0, 24)}`,
      kind: 'takeaway',
      title: r.bookTitle || 'Takeaway',
      text,
      sourceBookId: r.bookId || undefined,
      sourceBookTitle: r.bookTitle || undefined,
      searchBody: `${r.bookTitle || ''} ${text}`,
      boost: 1.06,
    });
  }

  for (const b of Array.isArray(books) ? books : []) {
    const title = String(b.title || '').trim();
    const cols = Array.isArray(b.collectionNames) ? b.collectionNames.join(' ') : '';
    const highlights = Array.isArray(b.highlights) ? b.highlights : [];
    const notes = Array.isArray(b.notes) ? b.notes : [];

    for (let i = 0; i < highlights.length; i += 1) {
      const hl = String(highlights[i] || '').trim();
      if (!hl) continue;
      candidates.push({
        id: `hl-${b.id}-${i}`,
        kind: 'highlight',
        title: title || 'Highlight',
        text: hl,
        theme: Array.isArray(b.collectionNames) ? b.collectionNames[0] : b.category || undefined,
        sourceBookId: b.id,
        sourceBookTitle: title,
        searchBody: `${title} ${cols} ${hl}`,
        boost: 1.04,
      });
    }

    for (let i = 0; i < notes.length; i += 1) {
      const noteText = typeof notes[i] === 'string' ? notes[i] : String(notes[i]?.text || '');
      if (!noteText.trim()) continue;
      candidates.push({
        id: `note-${b.id}-${i}`,
        kind: 'note',
        title: title || 'Note',
        text: noteText.trim(),
        theme: Array.isArray(b.collectionNames) ? b.collectionNames[0] : b.category || undefined,
        sourceBookId: b.id,
        sourceBookTitle: title,
        searchBody: `${title} ${cols} ${noteText}`,
        boost: 1.05,
      });
    }

    // Book-level record so older titles/authors/topics remain retrievable even without highlights
    if (title) {
      const bookSummary = [title, b.author, b.category, cols, b.chapterTitle].filter(Boolean).join(' · ');
      candidates.push({
        id: `book-${b.id}`,
        kind: 'book',
        title,
        text: bookSummary,
        theme: Array.isArray(b.collectionNames) ? b.collectionNames[0] : b.category || undefined,
        sourceBookId: b.id,
        sourceBookTitle: title,
        searchBody: bookSummary,
        boost: 0.95,
      });
    }
  }

  const scored = [];
  for (const c of candidates) {
    const cVec = computeLocalSemanticVector(c.searchBody);
    const cos = cosineSimilarity(qVec, cVec);
    let lexHits = 0;
    if (qTokens.size > 0) {
      const lowerBody = c.searchBody.toLowerCase();
      for (const tok of qTokens) {
        if (lowerBody.includes(tok)) lexHits += 1;
      }
    }
    const lexRatio = qTokens.size > 0 ? lexHits / qTokens.size : 0;
    const score = (cos * 0.72 + lexRatio * 0.28) * c.boost;
    if (score >= minScore) {
      scored.push({
        id: c.id,
        kind: c.kind,
        title: c.title,
        text: c.text.slice(0, 320),
        theme: c.theme,
        sourceBookId: c.sourceBookId,
        sourceBookTitle: c.sourceBookTitle,
        similarity: Number(Math.min(0.99, score).toFixed(4)),
      });
    }
  }

  scored.sort((a, b) => b.similarity - a.similarity);

  // Deduplicate near-identical snippets while keeping diversity across books
  const out = [];
  const seenText = new Set();
  for (const hit of scored) {
    const key = hit.text.toLowerCase().replace(/\s+/g, ' ').slice(0, 56);
    if (seenText.has(key)) continue;
    seenText.add(key);
    out.push(hit);
    if (out.length >= topK) break;
  }
  return out;
}
