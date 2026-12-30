import { withCredits } from '../_lib/creditGuard.js';
import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';
import { rankWorkspaceKnowledge } from '../_lib/embeddings.js';

const VALID_RELATIONS = new Set(['reinforces', 'nuances', 'contradicts', 'extends']);
const VALID_KINDS = new Set(['pattern', 'playbook', 'question', 'connection']);

function pickThemeLabel(themeName, triggerBook, existingThemes) {
  if (typeof themeName === 'string' && themeName.trim()) return themeName.trim().slice(0, 48);
  if (Array.isArray(triggerBook?.collectionNames) && triggerBook.collectionNames[0]) {
    return String(triggerBook.collectionNames[0]).trim().slice(0, 48);
  }
  if (triggerBook?.category && String(triggerBook.category).trim()) {
    return String(triggerBook.category).trim().slice(0, 48);
  }
  return existingThemes[0] || 'Core Ideas';
}

function buildFallbackDistillation({ theme, triggerBook, relatedBooks }) {
  const sources = [triggerBook, ...relatedBooks].filter(Boolean).slice(0, 4);
  const srcIds = sources.map((b) => b.id);
  const srcTitles = sources.map((b) => b.title);
  const peer = relatedBooks.find((b) => !triggerBook || b.id !== triggerBook.id) || null;

  const currentUnderstanding = triggerBook
    ? peer
      ? `Your thinking in ${theme} currently bridges ${peer.title} and ${triggerBook.title}. Recent highlights point toward turning passive concepts into repeatable, low-friction checks.`
      : `Your reading in ${theme} is anchored by ${triggerBook.title} (${triggerBook.progressPct || 0}% read). Keep testing one highlighted idea against real decisions.`
    : `Your ${theme} pillar brings together ${srcTitles.slice(0, 3).join(', ') || 'your recent reads'}.`;

  const evolutionEntry =
    triggerBook && peer
      ? {
          relation: 'extends',
          summary: `${triggerBook.title} adds a new practical angle alongside ${peer.title}.`,
          fromBookId: peer.id,
          fromBookTitle: peer.title,
          toBookId: triggerBook.id,
          toBookTitle: triggerBook.title,
        }
      : null;

  return {
    theme,
    currentUnderstanding,
    evolutionEntry,
    newInsight: null,
    sourceBookIds: srcIds,
    sourceBookTitles: srcTitles,
  };
}

/**
 * Incremental Background & On-Demand Living Theme Distillation (`POST /api/ai/distill-theme`).
 * Triggered automatically when a user finishes a chapter/book or accumulates highlights, OR manually via "Evolve theme".
 * Evolves the Living Theme's Current Understanding and detects real Tensions / Contradictions / Nuances / Reinforcements
 * across the user's entire library using hybrid semantic retrieval.
 */
async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const books = Array.isArray(body.books) ? body.books : [];
  const memories = Array.isArray(body.memories) ? body.memories : [];
  const recalls = Array.isArray(body.recalls) ? body.recalls : [];
  const existingInsights = Array.isArray(body.existingInsights) ? body.existingInsights : [];
  const existingThemes = Array.isArray(body.existingThemes)
    ? body.existingThemes.map((t) => String(t || '').trim()).filter(Boolean)
    : [];
  const existingSynthesis = body.existingSynthesis && typeof body.existingSynthesis === 'object'
    ? body.existingSynthesis
    : null;
  const triggerBook = body.triggerBook && typeof body.triggerBook === 'object' ? body.triggerBook : null;
  const triggerReason = String(body.triggerReason || 'manual');
  const responseLanguage = String(body.responseLanguage || 'en-IN');

  const theme = pickThemeLabel(body.themeName, triggerBook, existingThemes);

  // Use hybrid semantic retrieval across ALL books (even 100+ books!) to find peer reads & tensions in this Theme
  const searchSeed = [
    theme,
    triggerBook?.title || '',
    triggerBook?.chapterTitle || '',
    ...(Array.isArray(triggerBook?.highlights) ? triggerBook.highlights.slice(0, 3) : []),
    ...(Array.isArray(triggerBook?.notes) ? triggerBook.notes.slice(0, 2) : []),
  ]
    .filter(Boolean)
    .join(' ');

  const semanticHits = rankWorkspaceKnowledge({
    query: searchSeed || theme,
    books,
    memories,
    derivedInsights: existingInsights,
    recalls,
    topK: 14,
    minScore: 0.06,
  });

  const bookById = new Map(books.map((b) => [b.id, b]));
  const relatedBookIds = new Set();
  if (triggerBook?.id) relatedBookIds.add(triggerBook.id);
  for (const h of semanticHits) {
    if (h.sourceBookId && bookById.has(h.sourceBookId)) relatedBookIds.add(h.sourceBookId);
  }
  for (const b of books) {
    const matchesTheme =
      (Array.isArray(b.collectionNames) &&
        b.collectionNames.some((c) => String(c).toLowerCase() === theme.toLowerCase())) ||
      String(b.category || '').toLowerCase() === theme.toLowerCase();
    if (matchesTheme) relatedBookIds.add(b.id);
  }

  const relatedBooks = Array.from(relatedBookIds)
    .map((id) => bookById.get(id))
    .filter(Boolean)
    .slice(0, 12);

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 95,
      ...buildFallbackDistillation({ theme, triggerBook, relatedBooks }),
    });
  }

  const booksDigest = relatedBooks
    .map((b) => {
      const marker = triggerBook && b.id === triggerBook.id ? ' [NEWLY UPDATED / TRIGGER READ]' : '';
      const lines = [
        `bookId="${b.id}"${marker} | "${b.title}" (${b.progressPct || 0}% read)`,
        Array.isArray(b.highlights) && b.highlights.length > 0
          ? `  Highlights: ${b.highlights.slice(0, 6).join(' | ')}`
          : '',
        Array.isArray(b.notes) && b.notes.length > 0
          ? `  Notes: ${b.notes.slice(0, 4).join(' | ')}`
          : '',
      ].filter(Boolean);
      return lines.join('\n');
    })
    .join('\n\n');

  const semanticLines = semanticHits
    .slice(0, 10)
    .map((h) => `- [${h.kind}${h.sourceBookTitle ? ` · ${h.sourceBookTitle}` : ''}] ${h.text.slice(0, 220)}`)
    .join('\n');

  const existingInsightTitles = existingInsights
    .slice(0, 12)
    .map((ins) => ins.title)
    .filter(Boolean);

  const langRule =
    responseLanguage === 'hi-IN'
      ? 'Write clearly in crisp English (or clean Hinglish only if source notes are in Hindi).'
      : 'Write strictly in crisp, clear English.';

  try {
    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          response_format: { type: 'json_object' },
          temperature: 0.3,
          max_tokens: 950,
          messages: [
            {
              role: 'system',
              content:
                `You are Mempa's Living Theme Distillation & Conflict-Detection Engine.\n` +
                `${langRule}\n` +
                `You maintain ONE evolving mental model for the Living Theme "${theme}" (trigger: ${triggerReason}).\n` +
                `STRICT HONESTY: Ground EVERY sentence strictly in the books, highlights, notes, and memories supplied below. NEVER invent quotes or unread sources.\n` +
                `Your job:\n` +
                `1. Synthesize "currentUnderstanding": 2-3 sharp sentences capturing what the reader currently understands across ALL reads in "${theme}" (updating any prior understanding smoothly).\n` +
                `2. Detect ONE meaningful "evolutionEntry" (if 2+ books/ideas exist in "${theme}") showing how the newest read relates to an earlier read:\n` +
                `   - "contradicts": genuine intellectual tension or disagreement (e.g., Book A advocates deliberate forecasting/System 2 analysis, while Book B argues prediction is fragile and favors barbell optionality).\n` +
                `   - "nuances": adds a crucial boundary condition or caveat to an earlier idea.\n` +
                `   - "reinforces": independently validates an earlier idea from a completely different era/domain.\n` +
                `   - "extends": turns an earlier theory into a concrete new workflow or framework.\n` +
                `3. Optionally produce ONE fresh "newInsight" ONLY if there is a genuinely new cross-book connection or actionable playbook NOT duplicating: ${JSON.stringify(existingInsightTitles)}.\n\n` +
                `Return ONLY valid JSON:\n` +
                `{"currentUnderstanding": "2-3 crisp sentences", "sourceBookIds": ["exact bookId(s)"], "evolutionEntry": {"relation": "contradicts"|"nuances"|"reinforces"|"extends", "summary": "1 crisp sentence naming both books and the exact shift/tension", "fromBookId": "earlier exact bookId", "toBookId": "newer exact bookId"} | null, "newInsight": {"kind": "connection"|"playbook"|"pattern"|"question", "title": "4-9 word headline", "insight": "2 sharp sentences", "actionableStep": "1 short concrete next step under 150 chars", "sourceBookIds": ["exact bookId(s)"]} | null}`,
            },
            {
              role: 'user',
              content:
                `LIVING THEME: ${theme}\n` +
                (existingSynthesis?.currentUnderstanding
                  ? `PRIOR UNDERSTANDING:\n${String(existingSynthesis.currentUnderstanding).slice(0, 450)}\n\n`
                  : '') +
                `BOOKS & HIGHLIGHTS IN THIS THEME:\n${booksDigest || '(None)'}\n\n` +
                `SEMANTICALLY RETRIEVED CROSS-LIBRARY EVIDENCE:\n${semanticLines || '(None)'}`,
            },
          ],
        }),
      },
      cfg.apiKey,
      25_000,
    );

    if (!resp.ok) {
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        ...buildFallbackDistillation({ theme, triggerBook, relatedBooks }),
      });
    }

    const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content || '');
    const currentUnderstanding =
      typeof parsed?.currentUnderstanding === 'string' && parsed.currentUnderstanding.trim()
        ? parsed.currentUnderstanding.trim().slice(0, 620)
        : buildFallbackDistillation({ theme, triggerBook, relatedBooks }).currentUnderstanding;

    const rawSrcIds = Array.isArray(parsed?.sourceBookIds) ? parsed.sourceBookIds : [];
    const validSrcIds = Array.from(
      new Set([
        ...rawSrcIds.filter((id) => typeof id === 'string' && bookById.has(id)),
        ...(triggerBook?.id && bookById.has(triggerBook.id) ? [triggerBook.id] : []),
      ]),
    ).slice(0, 8);
    const finalSrcIds = validSrcIds.length > 0 ? validSrcIds : relatedBooks.slice(0, 4).map((b) => b.id);

    let evolutionEntry = null;
    if (parsed?.evolutionEntry && typeof parsed.evolutionEntry === 'object') {
      const ev = parsed.evolutionEntry;
      const summary = typeof ev.summary === 'string' ? ev.summary.trim().slice(0, 280) : '';
      if (summary) {
        const fromBook = typeof ev.fromBookId === 'string' ? bookById.get(ev.fromBookId) : null;
        const toBook =
          typeof ev.toBookId === 'string'
            ? bookById.get(ev.toBookId)
            : triggerBook && bookById.has(triggerBook.id)
              ? triggerBook
              : null;
        evolutionEntry = {
          relation: VALID_RELATIONS.has(ev.relation) ? ev.relation : 'extends',
          summary,
          fromBookId: fromBook?.id,
          fromBookTitle: fromBook?.title,
          toBookId: toBook?.id,
          toBookTitle: toBook?.title,
        };
      }
    }

    let newInsight = null;
    if (
      parsed?.newInsight &&
      typeof parsed.newInsight === 'object' &&
      typeof parsed.newInsight.title === 'string' &&
      typeof parsed.newInsight.insight === 'string'
    ) {
      const ni = parsed.newInsight;
      const niIds = Array.from(
        new Set(
          (Array.isArray(ni.sourceBookIds) ? ni.sourceBookIds : []).filter(
            (id) => typeof id === 'string' && bookById.has(id),
          ),
        ),
      ).slice(0, 4);
      const idsToUse = niIds.length > 0 ? niIds : finalSrcIds.slice(0, 3);
      newInsight = {
        kind: VALID_KINDS.has(ni.kind) ? ni.kind : 'connection',
        theme,
        title: ni.title.trim().slice(0, 120),
        insight: ni.insight.trim().slice(0, 500),
        actionableStep:
          typeof ni.actionableStep === 'string' && ni.actionableStep.trim()
            ? ni.actionableStep.trim().slice(0, 340)
            : undefined,
        sourceBookIds: idsToUse,
        sourceBookTitles: idsToUse.map((id) => bookById.get(id)?.title || '').filter(Boolean),
      };
    }

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      latencyMs: resp.latencyMs,
      theme,
      currentUnderstanding,
      evolutionEntry,
      newInsight,
      sourceBookIds: finalSrcIds,
      sourceBookTitles: finalSrcIds.map((id) => bookById.get(id)?.title || '').filter(Boolean),
    });
  } catch {
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 0,
      ...buildFallbackDistillation({ theme, triggerBook, relatedBooks }),
    });
  }
}

export default withCredits(handler, { needs: 'plus' });
