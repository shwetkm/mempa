import { withCredits } from '../_lib/creditGuard.js';
import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';
import { rankWorkspaceKnowledge } from '../_lib/embeddings.js';

const VALID_KINDS = new Set(['pattern', 'playbook', 'question', 'connection']);

function inferThemeFromBook(book, collectionNames = []) {
  if (Array.isArray(book?.collectionNames) && book.collectionNames[0]) {
    return String(book.collectionNames[0]).trim();
  }
  if (book?.category && String(book.category).trim()) {
    return String(book.category).trim();
  }
  return collectionNames[0] || 'Core Ideas';
}

function buildFallbackInsights(books, memories, recalls, collectionNames, focusTheme) {
  const activeBooks = (Array.isArray(books) ? books : []).filter(
    (b) => (b.highlights?.length || 0) > 0 || (b.notes?.length || 0) > 0 || (b.progressPct || 0) > 0,
  );
  const out = [];
  if (activeBooks.length >= 2) {
    out.push({
      kind: 'connection',
      theme: focusTheme || inferThemeFromBook(activeBooks[0], collectionNames),
      title: `Bridge between ${activeBooks[0].title} and ${activeBooks[1].title}`,
      insight: `Your recent reading spans ${activeBooks[0].title} and ${activeBooks[1].title}. Look for one recurring principle that holds across both sources.`,
      actionableStep: `Ask Mempa to compare the core mental model of ${activeBooks[0].title} against ${activeBooks[1].title} in 2 minutes.`,
      sourceBookIds: [activeBooks[0].id, activeBooks[1].id],
      sourceBookTitles: [activeBooks[0].title, activeBooks[1].title],
    });
  }
  if (activeBooks[0]) {
    const leadHighlight = activeBooks[0].highlights?.[0] || activeBooks[0].notes?.[0] || '';
    out.push({
      kind: 'playbook',
      theme: focusTheme || inferThemeFromBook(activeBooks[0], collectionNames),
      title: `Turn ${activeBooks[0].title} into a habit`,
      insight: leadHighlight
        ? `Key anchor you kept: “${String(leadHighlight).slice(0, 140)}”. Translating one highlight into a concrete weekly check prevents passive forgetting.`
        : `You are ${activeBooks[0].progressPct || 0}% into ${activeBooks[0].title}. Pick one core idea to test in your work this week.`,
      actionableStep: 'Try applying this principle once before Friday and tell Mempa how it went.',
      sourceBookIds: [activeBooks[0].id],
      sourceBookTitles: [activeBooks[0].title],
    });
  }
  if (memories.length > 0 || recalls.length > 0) {
    out.push({
      kind: 'question',
      theme: focusTheme || inferThemeFromBook(activeBooks[1] || activeBooks[0], collectionNames),
      title: 'What assumption should you stress-test next?',
      insight:
        'Your saved reflections show strong curiosity about mental models and systems. Where might your current favorite framework break under edge cases?',
      actionableStep: 'Tap Discuss to debate this open question with Mempa by voice.',
      sourceBookIds: activeBooks.slice(0, 2).map((b) => b.id),
      sourceBookTitles: activeBooks.slice(0, 2).map((b) => b.title),
    });
  }
  return out;
}

/**
 * Theme-aware Knowledge Synthesis (`POST /api/ai/insights`).
 * Scales cleanly past 100+ books by semantically selecting the highest-signal reads & memories
 * (overall or focused on a specific Living Theme) and clustering insights under durable Theme pillars.
 */
async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const books = Array.isArray(body.books) ? body.books : [];
  const memories = Array.isArray(body.memories) ? body.memories : [];
  const recalls = Array.isArray(body.recalls) ? body.recalls : [];
  const existingTitles = Array.isArray(body.existingTitles) ? body.existingTitles : [];
  const existingThemes = Array.isArray(body.existingThemes)
    ? body.existingThemes.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 14)
    : [];
  const focusTheme = typeof body.focusTheme === 'string' && body.focusTheme.trim()
    ? body.focusTheme.trim().slice(0, 60)
    : '';
  const responseLanguage = String(body.responseLanguage || 'en-IN');

  // Scale-safe selection: prioritize semantically relevant books when focusTheme is specified,
  // otherwise prioritize books with richest highlights/notes/progress across the ENTIRE library!
  let selectedBooks = books;
  let semanticContextLines = '';
  if (focusTheme) {
    const themeHits = rankWorkspaceKnowledge({
      query: focusTheme,
      books,
      memories,
      recalls,
      topK: 16,
      minScore: 0.05,
    });
    const hitBookIds = new Set(themeHits.map((h) => h.sourceBookId).filter(Boolean));
    const exactThemeBooks = books.filter(
      (b) =>
        hitBookIds.has(b.id) ||
        (Array.isArray(b.collectionNames) &&
          b.collectionNames.some((c) => String(c).toLowerCase().includes(focusTheme.toLowerCase()))) ||
        String(b.category || '').toLowerCase().includes(focusTheme.toLowerCase()),
    );
    selectedBooks = exactThemeBooks.length > 0 ? exactThemeBooks : books;
    if (themeHits.length > 0) {
      semanticContextLines = themeHits
        .slice(0, 10)
        .map((h) => `- [${h.kind} · ${h.sourceBookTitle || h.title}] ${h.text.slice(0, 220)}`)
        .join('\n');
    }
  } else {
    selectedBooks = [...books].sort((a, b) => {
      const scoreA = (a.highlights?.length || 0) * 3 + (a.notes?.length || 0) * 3 + (a.progressPct > 0 ? 2 : 0);
      const scoreB = (b.highlights?.length || 0) * 3 + (b.notes?.length || 0) * 3 + (b.progressPct > 0 ? 2 : 0);
      return scoreB - scoreA;
    });
  }

  const topBooks = selectedBooks.slice(0, 18);

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 110,
      insights: buildFallbackInsights(topBooks, memories, recalls, existingThemes, focusTheme),
    });
  }

  const bookDigest = topBooks
    .map((b) => {
      const cols = Array.isArray(b.collectionNames) && b.collectionNames.length > 0
        ? ` | themes=[${b.collectionNames.join(', ')}]`
        : b.category
          ? ` | category="${b.category}"`
          : '';
      const parts = [
        `bookId="${b.id}" | "${b.title}" (${b.progressPct || 0}% read)${cols}`,
        Array.isArray(b.highlights) && b.highlights.length > 0
          ? `  Highlights: ${b.highlights.slice(0, 5).join(' | ')}`
          : '',
        Array.isArray(b.notes) && b.notes.length > 0
          ? `  Notes: ${b.notes.slice(0, 4).join(' | ')}`
          : '',
      ].filter(Boolean);
      return parts.join('\n');
    })
    .join('\n\n');

  const memoryDigest = memories
    .slice(0, 24)
    .map((m) => `- [${m.category}] ${String(m.content || '').slice(0, 180)}${m.sourceBookTitle ? ` (${m.sourceBookTitle})` : ''}`)
    .join('\n');

  const recallDigest = recalls
    .slice(0, 14)
    .map((r) => `- [${r.bookTitle}] ${String(r.memoryCrystal || '').slice(0, 180)}`)
    .join('\n');

  const langRule =
    responseLanguage === 'hi-IN'
      ? 'Write clearly in natural English or light Hinglish (clean, concise, punchy).'
      : 'Write strictly in crisp, clear English.';

  const themeInstruction = focusTheme
    ? `THEME FOCUS: Generate 2-3 deeper insights specifically for the Living Theme "${focusTheme}". Set "theme": "${focusTheme}" on EVERY insight.`
    : `THEME CLUSTERING (CRITICAL FOR SCALE): Group every insight under a concise 2-4 word durable Living Theme (prefer reusing these existing themes/collections whenever fitting: ${JSON.stringify(existingThemes)} so the user's Memory stays bounded to ~5-12 clean Living Themes instead of fragmenting!).`;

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
          temperature: 0.35,
          max_tokens: 1150,
          messages: [
            {
              role: 'system',
              content:
                `You are Mempa's Knowledge Synthesis Engine. Your job is to turn a reader's raw highlights, notes, recalls, and memories into ${focusTheme ? '2' : '3'} genuinely useful, non-obvious DERIVED INSIGHTS that compound into Living Themes.\n` +
                `${langRule}\n` +
                `${themeInstruction}\n` +
                `STRICT HONESTY: Ground every insight ONLY in the books, highlights, notes, and memories supplied below. Never invent quotes or unread books. Avoid duplicating these existing insight titles: ${JSON.stringify(existingTitles.slice(0, 12))}.\n` +
                `Mix these kinds:\n` +
                `- "connection": a meaningful link or tension across 2+ books/sections the user read.\n` +
                `- "playbook": a concrete, actionable rule or checklist derived from their highlights/notes.\n` +
                `- "pattern" or "question": an emerging theme in their thinking OR a sharp open question / blind spot.\n\n` +
                `Return ONLY valid JSON:\n` +
                `{"insights": [{"kind": "connection"|"playbook"|"pattern"|"question", "theme": "2-4 word Living Theme", "title": "Crisp 4-9 word headline", "insight": "2-3 sharp sentences synthesizing what this actually means across their reading.", "actionableStep": "1 short concrete next step (under 150 characters, complete sentence).", "sourceBookIds": ["exact bookId(s)"]}]}`,
            },
            {
              role: 'user',
              content:
                `READER LIBRARY & HIGHLIGHTS (${books.length} total items, top ${topBooks.length} active/relevant shown):\n${bookDigest || '(None)'}` +
                (semanticContextLines ? `\n\nSEMANTICALLY MATCHED PASSAGES FOR "${focusTheme}":\n${semanticContextLines}` : '') +
                `\n\nSAVED MEMORIES:\n${memoryDigest || '(None)'}\n\nRECALL TAKEAWAYS:\n${recallDigest || '(None)'}`,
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
        insights: buildFallbackInsights(topBooks, memories, recalls, existingThemes, focusTheme),
      });
    }

    const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content || '');
    const bookById = new Map(books.map((b) => [b.id, b]));
    const rawList = Array.isArray(parsed?.insights) ? parsed.insights : [];

    const insights = rawList
      .filter((item) => item && typeof item.title === 'string' && typeof item.insight === 'string')
      .slice(0, 4)
      .map((item) => {
        const ids = Array.from(
          new Set(
            (Array.isArray(item.sourceBookIds) ? item.sourceBookIds : []).filter(
              (id) => typeof id === 'string' && bookById.has(id),
            ),
          ),
        ).slice(0, 4);
        const leadBook = ids[0] ? bookById.get(ids[0]) : topBooks[0];
        const rawTheme =
          focusTheme ||
          (typeof item.theme === 'string' && item.theme.trim()
            ? item.theme.trim().slice(0, 48)
            : inferThemeFromBook(leadBook, existingThemes));
        return {
          kind: VALID_KINDS.has(item.kind) ? item.kind : 'pattern',
          theme: rawTheme,
          title: item.title.trim().slice(0, 120),
          insight: item.insight.trim().slice(0, 500),
          actionableStep:
            typeof item.actionableStep === 'string' && item.actionableStep.trim()
              ? item.actionableStep.trim().slice(0, 340)
              : undefined,
          sourceBookIds: ids,
          sourceBookTitles: ids.map((id) => bookById.get(id)?.title || '').filter(Boolean),
        };
      });

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      latencyMs: resp.latencyMs,
      insights:
        insights.length > 0
          ? insights
          : buildFallbackInsights(topBooks, memories, recalls, existingThemes, focusTheme),
    });
  } catch {
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 0,
      insights: buildFallbackInsights(topBooks, memories, recalls, existingThemes, focusTheme),
    });
  }
}

export default withCredits(handler, { needs: 'plus' });
