import { withCredits } from '../_lib/creditGuard.js';
import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';

const VALID_FACETS = new Set(['priority', 'pattern', 'working_style']);

const SOURCE_LABELS = {
  book: 'book',
  'bilingual-classic': 'bilingual classic',
  'web-article': 'web article',
  'scanned-page': 'scanned page',
  pdf: 'PDF',
  'research-paper': 'research paper',
  newsletter: 'newsletter',
};

function humanSourceKind(kind) {
  if (!kind) return 'read';
  return SOURCE_LABELS[String(kind).toLowerCase()] || String(kind).replace(/[-_]+/g, ' ');
}

function buildFallbackPersonalization(books, commitments) {
  const active = (Array.isArray(books) ? books : []).filter((b) => !b.archived);
  const finished = active.filter((b) => b.finished || (b.progressPct || 0) >= 50);
  const stalled = active.filter((b) => !b.finished && (b.progressPct || 0) < 25);
  const out = [];

  if (finished.length > 0) {
    const topics = Array.from(new Set(finished.map((b) => b.category).filter(Boolean))).slice(0, 2);
    if (topics.length > 0) {
      out.push({
        facet: 'priority',
        content: `You're currently investing most of your attention in ${topics.join(' and ')}.`,
      });
    }
  }
  if (stalled.length > 0) {
    out.push({
      facet: 'pattern',
      content: `Longer or unsplit items tend to stall (${stalled.length} waiting) — breaking them into 5–10 minute parts makes finishing much easier.`,
    });
  }
  if (Array.isArray(commitments) && commitments[0]?.preferredTimeWindow) {
    out.push({
      facet: 'working_style',
      content: `You prefer ${commitments[0].targetMinutesPerSession || 15}-minute reading sessions around ${commitments[0].preferredTimeWindow}.`,
    });
  }
  return out;
}

/**
 * Analyzes the user's real reading completion history, stalled items, commitments, and chat history
 * to surface crisp, honest Personalization Memories (Priorities, Completion/Drop-off Patterns, Ways of Working).
 */
async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const books = Array.isArray(body.books) ? body.books : [];
  const commitments = Array.isArray(body.commitments) ? body.commitments : [];
  const recentChats = Array.isArray(body.recentChats) ? body.recentChats : [];
  const existingItems = Array.isArray(body.existingItems) ? body.existingItems : [];
  const dailyGoalMinutes = Number(body.dailyGoalMinutes || 15);
  const preferredLanguage = String(body.preferredLanguage || 'en-IN');

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 90,
      memories: buildFallbackPersonalization(books, commitments),
    });
  }

  const booksDigest = books
    .slice(0, 30)
    .map(
      (b) =>
        `- "${b.title}" (${b.category || 'General'}, ${humanSourceKind(b.sourceKind)}) | progress=${b.progressPct || 0}% | finished=${Boolean(b.finished)} | minutesLeft=${b.minutesLeft || 0} | parts=${b.partCount || 1} | highlights=${b.highlightCount || 0} | notes=${b.noteCount || 0}`,
    )
    .join('\n');

  const commitmentsDigest = commitments
    .slice(0, 10)
    .map(
      (c) =>
        `- "${c.bookTitle}" | status=${c.status} | ${c.targetMinutesPerSession}m/${c.cadence} | window="${c.preferredTimeWindow}"${c.obstacle ? ` | obstacle="${c.obstacle}"` : ''}`,
    )
    .join('\n');

  const chatsDigest = recentChats
    .slice(0, 12)
    .map((c) => `- ${String(c).slice(0, 180)}`)
    .join('\n');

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
          temperature: 0.25,
          max_tokens: 700,
          messages: [
            {
              role: 'system',
              content:
                `You are Mempa's User Personalization Analyst. Your ONLY job is to understand THIS SPECIFIC USER so Mempa can personalize coaching and prioritize their reading material.\n` +
                `STRICT HONESTY: Derive observations ONLY from the real reading progress, completions vs. stalls, commitments, and user statements below. NEVER fabricate habits or invent goals.\n` +
                `VOICE & STYLE: Write directly to the user in warm, concise second-person ("You...", "Your..."). NEVER refer to them in the third person ("The user...", "They..."). Use natural words like "books", "articles", "PDFs" (never hyphenated slugs).\n` +
                `Avoid duplicating existing personalization memories: ${JSON.stringify(existingItems.slice(0, 14))}.\n` +
                `Return 2 to 4 crisp, plain-English 1-sentence observations covering:\n` +
                `- "priority": what topics, projects, or goals you are clearly prioritizing right now.\n` +
                `- "pattern": when you finish books/articles vs. when you tend to stall or drop off (length, format, time of day, blockers).\n` +
                `- "working_style": how you prefer to work with Mempa (depth, splitting articles, coaching style, pace, language).\n\n` +
                `Return ONLY valid JSON:\n` +
                `{"memories": [{"facet": "priority"|"pattern"|"working_style", "content": "One warm, direct second-person sentence starting with You or Your."}]}`,
            },
            {
              role: 'user',
              content:
                `DAILY GOAL: ${dailyGoalMinutes} min | PREFERRED LANGUAGE: ${preferredLanguage}\n\n` +
                `BOOKS & COMPLETION STATUS:\n${booksDigest || '(None)'}\n\n` +
                `COMMITMENTS & OBSTACLES:\n${commitmentsDigest || '(None)'}\n\n` +
                `RECENT USER STATEMENTS:\n${chatsDigest || '(None)'}`,
            },
          ],
        }),
      },
      cfg.apiKey,
      20_000,
    );

    if (!resp.ok) {
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        memories: buildFallbackPersonalization(books, commitments),
      });
    }

    const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content || '');
    const rawList = Array.isArray(parsed?.memories) ? parsed.memories : [];
    const memories = rawList
      .filter((m) => m && typeof m.content === 'string' && m.content.trim().length >= 8)
      .slice(0, 4)
      .map((m) => ({
        facet: VALID_FACETS.has(m.facet) ? m.facet : 'working_style',
        content: m.content.trim().slice(0, 220),
      }));

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      latencyMs: resp.latencyMs,
      memories: memories.length > 0 ? memories : buildFallbackPersonalization(books, commitments),
    });
  } catch {
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 0,
      memories: buildFallbackPersonalization(books, commitments),
    });
  }
}

export default withCredits(handler, { needs: 'plus' });
