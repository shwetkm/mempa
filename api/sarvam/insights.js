import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';

const VALID_KINDS = new Set(['pattern', 'playbook', 'question', 'connection']);

function buildFallbackInsights(books, memories, recalls) {
  const activeBooks = (Array.isArray(books) ? books : []).filter(
    (b) => (b.highlights?.length || 0) > 0 || (b.notes?.length || 0) > 0 || (b.progressPct || 0) > 0,
  );
  const out = [];
  if (activeBooks.length >= 2) {
    out.push({
      kind: 'connection',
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
 * Derives durable, evidence-grounded insights (cross-book patterns, actionable playbooks,
 * and open questions) from the user's real reading highlights, notes, recalls, and memories.
 */
export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const books = Array.isArray(body.books) ? body.books : [];
  const memories = Array.isArray(body.memories) ? body.memories : [];
  const recalls = Array.isArray(body.recalls) ? body.recalls : [];
  const existingTitles = Array.isArray(body.existingTitles) ? body.existingTitles : [];
  const responseLanguage = String(body.responseLanguage || 'en-IN');

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 110,
      insights: buildFallbackInsights(books, memories, recalls),
    });
  }

  const bookDigest = books
    .slice(0, 14)
    .map((b) => {
      const parts = [
        `bookId="${b.id}" | "${b.title}" (${b.progressPct || 0}% read)`,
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
    .slice(0, 20)
    .map((m) => `- [${m.category}] ${String(m.content || '').slice(0, 180)}${m.sourceBookTitle ? ` (${m.sourceBookTitle})` : ''}`)
    .join('\n');

  const recallDigest = recalls
    .slice(0, 10)
    .map((r) => `- [${r.bookTitle}] ${String(r.memoryCrystal || '').slice(0, 180)}`)
    .join('\n');

  const langRule =
    responseLanguage === 'hi-IN'
      ? 'Write clearly in natural English or light Hinglish (clean, concise, punchy).'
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
          temperature: 0.35,
          max_tokens: 1100,
          messages: [
            {
              role: 'system',
              content:
                `You are Mempa's Knowledge Synthesis Engine. Your job is to turn a reader's raw highlights, notes, recalls, and memories into 3 genuinely useful, non-obvious DERIVED INSIGHTS that go far beyond a simple log.\n` +
                `${langRule}\n` +
                `STRICT HONESTY: Ground every insight ONLY in the books, highlights, notes, and memories supplied below. Never invent quotes or unread books. Avoid duplicating these existing insight titles: ${JSON.stringify(existingTitles.slice(0, 8))}.\n` +
                `Produce 3 distinct derived insights mixing these kinds:\n` +
                `- "connection": a meaningful link or tension across 2+ books/sections the user read.\n` +
                `- "playbook": a concrete, actionable rule or checklist derived from their highlights/notes that they can apply in real life.\n` +
                `- "pattern" or "question": an emerging theme in their thinking OR a sharp open question / blind spot worth exploring next.\n\n` +
                `Return ONLY valid JSON:\n` +
                `{"insights": [{"kind": "connection"|"playbook"|"pattern"|"question", "title": "Crisp 4-9 word headline", "insight": "2-3 sharp sentences synthesizing what this actually means across their reading.", "actionableStep": "1 short concrete next step (under 150 characters, complete sentence).", "sourceBookIds": ["exact bookId(s)"]}]}`,
            },
            {
              role: 'user',
              content: `READER LIBRARY & HIGHLIGHTS:\n${bookDigest || '(None)'}\n\nSAVED MEMORIES:\n${memoryDigest || '(None)'}\n\nRECALL TAKEAWAYS:\n${recallDigest || '(None)'}`,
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
        insights: buildFallbackInsights(books, memories, recalls),
      });
    }

    const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content || '');
    const bookById = new Map(books.map((b) => [b.id, b]));
    const rawList = Array.isArray(parsed?.insights) ? parsed.insights : [];

    const insights = rawList
      .filter((item) => item && typeof item.title === 'string' && typeof item.insight === 'string')
      .slice(0, 4)
      .map((item) => {
        const ids = (Array.isArray(item.sourceBookIds) ? item.sourceBookIds : [])
          .filter((id) => typeof id === 'string' && bookById.has(id))
          .slice(0, 4);
        return {
          kind: VALID_KINDS.has(item.kind) ? item.kind : 'pattern',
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
      insights: insights.length > 0 ? insights : buildFallbackInsights(books, memories, recalls),
    });
  } catch {
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 0,
      insights: buildFallbackInsights(books, memories, recalls),
    });
  }
}
