import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';

const LANG_LABELS = {
  'en-IN': 'warm, natural English',
  'hi-IN': 'warm conversational Hindi/Hinglish (match the user’s natural script and mix)',
  'kn-IN': 'natural Kannada mixed lightly with English book terms if helpful',
  'ta-IN': 'natural Tamil mixed lightly with English book terms if helpful',
  'te-IN': 'natural Telugu mixed lightly with English book terms if helpful',
  'bn-IN': 'natural Bengali mixed lightly with English book terms if helpful',
  'mr-IN': 'natural Marathi mixed lightly with English book terms if helpful',
  'gu-IN': 'natural Gujarati mixed lightly with English book terms if helpful',
  'ml-IN': 'natural Malayalam mixed lightly with English book terms if helpful',
  'pa-IN': 'natural Punjabi mixed lightly with English book terms if helpful',
  'od-IN': 'natural Odia mixed lightly with English book terms if helpful',
};

const VALID_TOOLS = new Set([
  'open_book',
  'navigate_to',
  'set_reading_commitment',
  'adjust_commitment',
  'update_book_status',
  'organize_collection',
  'save_note_or_highlight',
  'save_memory',
  'update_or_delete_memory',
  'log_reading_progress',
  'update_preferences',
  'triage_backlog',
]);

function stripMarkdownForVoice(text) {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMatchingBook(message, books, activeBook) {
  const lower = String(message || '').toLowerCase();
  if (Array.isArray(books)) {
    for (const b of books) {
      const title = String(b.title || '').toLowerCase().trim();
      if (title.length >= 3 && lower.includes(title)) return b;
      const firstTwo = title.split(/\s+/).slice(0, 2).join(' ');
      if (firstTwo.length >= 5 && lower.includes(firstTwo)) return b;
    }
  }
  return activeBook || (Array.isArray(books) ? books[0] : null) || null;
}

function offsetIso(todayIso, deltaDays) {
  const base = todayIso ? new Date(`${todayIso}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return null;
  base.setDate(base.getDate() + deltaDays);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Deterministic fallback tool-planner when API key is missing or network fails.
 * Keeps core voice actions responsive without fabricating data.
 */
function buildDeterministicFallback(body) {
  const message = String(body.message || '').trim();
  const lower = message.toLowerCase();
  const books = Array.isArray(body.books) ? body.books : [];
  const activeBook = body.activeBook || null;
  const targetBook = findMatchingBook(message, books, activeBook);
  const todayIso = body.preferences?.todayIso || '';
  const toolCalls = [];
  const citations = [];

  // 0. Natural greeting handling for deterministic fallback
  if (/^(hi|hello|hey|namaste|good morning|good afternoon|good evening)[!.?\s]*$/i.test(lower)) {
    return {
      reply: targetBook
        ? `Hey! Good to hear from you. Want to continue ${targetBook.title}, or talk through something else?`
        : 'Hey! Good to hear from you. What would you like to read or talk through today?',
      toolCalls: [],
      citations: [],
    };
  }

  // 1. Theme / language / daily goal / skip today
  if (/\b(dark mode|night mode|candlelight)\b/.test(lower)) {
    toolCalls.push({ tool: 'update_preferences', args: { appTheme: 'night' } });
    return {
      reply: 'Switched to dark mode so reading feels easier on your eyes.',
      toolCalls,
      citations,
    };
  }
  if (/\b(light mode|daylight|ivory paper)\b/.test(lower)) {
    toolCalls.push({ tool: 'update_preferences', args: { appTheme: 'daylight' } });
    return {
      reply: 'Switched back to light paper theme.',
      toolCalls,
      citations,
    };
  }
  if (/\b(skip today|take today off|make today lighter|too busy today)\b/.test(lower)) {
    toolCalls.push({ tool: 'update_preferences', args: { skipToday: true } });
    return {
      reply: 'Today is marked light and guilt-free. We can pick right back up tomorrow.',
      toolCalls,
      citations,
    };
  }
  const goalMatch = lower.match(/(?:daily goal|goal|read)\s*(?:to\s*)?(\d{1,2})\s*(?:min|mins|minutes)/);
  if (goalMatch && /\b(goal|daily|set|change)\b/.test(lower)) {
    const mins = Math.max(5, Math.min(90, Number(goalMatch[1])));
    toolCalls.push({ tool: 'update_preferences', args: { dailyGoalMinutes: mins } });
    return {
      reply: `Updated your daily reading intention to ${mins} minutes.`,
      toolCalls,
      citations,
    };
  }
  const langMap = [
    [/\b(hindi|hinglish)\b/, 'hi-IN', 'Hindi'],
    [/\bkannada\b/, 'kn-IN', 'Kannada'],
    [/\btamil\b/, 'ta-IN', 'Tamil'],
    [/\btelugu\b/, 'te-IN', 'Telugu'],
    [/\bbengali\b/, 'bn-IN', 'Bengali'],
    [/\bmarathi\b/, 'mr-IN', 'Marathi'],
    [/\benglish\b/, 'en-IN', 'English'],
  ];
  if (/\b(switch|speak|talk|change|language)\b/.test(lower)) {
    for (const [re, code, label] of langMap) {
      if (re.test(lower)) {
        toolCalls.push({ tool: 'update_preferences', args: { languageCode: code } });
        return {
          reply: `Got it — I’ll converse with you in ${label} from here.`,
          toolCalls,
          citations,
        };
      }
    }
  }

  // 2. Navigation / opening a book
  if (/\b(open|read|continue|start)\b/.test(lower) && targetBook && /\b(book|article|paper|chapter|reading|it|this)\b/.test(lower) || (/\bopen\b/.test(lower) && targetBook && lower.includes(String(targetBook.title || '').toLowerCase().split(' ')[0]))) {
    if (!/\b(library|memory|today)\b/.test(lower)) {
      toolCalls.push({
        tool: 'open_book',
        args: { bookId: targetBook.id, autoListen: /\blisten\b/.test(lower) },
      });
      return {
        reply: `Opening ${targetBook.title} right where you left off.`,
        toolCalls,
        citations: [{ bookId: targetBook.id, title: targetBook.title }],
      };
    }
  }
  if (/\b(go to|open|show)\b.*\blibrary\b/.test(lower)) {
    toolCalls.push({ tool: 'navigate_to', args: { tab: 'library' } });
    return { reply: 'Opening your Library.', toolCalls, citations };
  }
  if (/\b(go to|open|show)\b.*\bmemory\b/.test(lower)) {
    toolCalls.push({ tool: 'navigate_to', args: { tab: 'memory' } });
    return { reply: 'Opening My Memory.', toolCalls, citations };
  }
  if (/\b(go to|open|show)\b.*\btoday\b/.test(lower)) {
    toolCalls.push({ tool: 'navigate_to', args: { tab: 'today' } });
    return { reply: 'Taking you back to Today.', toolCalls, citations };
  }

  // 3. Bookmark / Note / Memory
  if (/\bbookmark\b/.test(lower) && targetBook) {
    toolCalls.push({
      tool: 'save_note_or_highlight',
      args: { bookId: targetBook.id, kind: 'bookmark', text: 'Voice bookmark' },
    });
    return {
      reply: `Bookmarked your spot in ${targetBook.title}.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  if (/\b(save a note|take a note|note that|remember that|save this thought)\b/.test(lower)) {
    const cleaned = message.replace(/^.*?\b(save a note|take a note|note that|remember that|save this thought)\b[:\s,-]*/i, '').trim() || message;
    if (targetBook && /\bnote\b/.test(lower)) {
      toolCalls.push({
        tool: 'save_note_or_highlight',
        args: { bookId: targetBook.id, kind: 'note', text: cleaned },
      });
      return {
        reply: `Saved your note under ${targetBook.title}.`,
        toolCalls,
        citations: [{ bookId: targetBook.id, title: targetBook.title }],
      };
    }
    toolCalls.push({
      tool: 'save_memory',
      args: {
        category: 'personal',
        content: cleaned,
        sourceBookId: targetBook?.id,
        evidenceQuote: message,
      },
    });
    return {
      reply: 'Saved that to My Memory so I’ll keep it in mind for future sessions.',
      toolCalls,
      citations: targetBook ? [{ bookId: targetBook.id, title: targetBook.title }] : [],
    };
  }

  // 4. Archive / Finish / Move collection / Commitment
  if (/\b(archive|let go|drop)\b/.test(lower) && targetBook) {
    toolCalls.push({
      tool: 'update_book_status',
      args: { bookId: targetBook.id, status: 'archived' },
    });
    return {
      reply: `Archived ${targetBook.title} cleanly — one less thing on your mind.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  if (/\b(finished|completed|done reading)\b/.test(lower) && targetBook) {
    toolCalls.push({
      tool: 'update_book_status',
      args: { bookId: targetBook.id, status: 'finished' },
    });
    return {
      reply: `Marked ${targetBook.title} as finished. What idea stayed with you most from it?`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  const moveCol = message.match(/\b(?:move|put|file|add)\b.*?\b(?:to|into|under)\s+(?:collection\s+)?["']?([a-zA-Z0-9 &/-]{2,40})["']?/i);
  if (moveCol && targetBook) {
    const colName = moveCol[1].trim().replace(/[.!?]+$/, '');
    toolCalls.push({
      tool: 'organize_collection',
      args: { action: 'create_and_assign', bookId: targetBook.id, collectionName: colName },
    });
    return {
      reply: `Filed ${targetBook.title} under ${colName}.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  if (/\b(commit|plan to finish|finish by|schedule|push|reschedule|pause)\b/.test(lower) && targetBook) {
    if (/\bpause\b/.test(lower)) {
      toolCalls.push({
        tool: 'adjust_commitment',
        args: { bookId: targetBook.id, action: 'pause' },
      });
      return {
        reply: `Paused your plan for ${targetBook.title} — resume whenever life slows down.`,
        toolCalls,
        citations: [{ bookId: targetBook.id, title: targetBook.title }],
      };
    }
    const minsMatch = lower.match(/\b(10|15|20|25|30|45)\s*(?:min|mins|minutes)\b/);
    const mins = minsMatch ? Number(minsMatch[1]) : 15;
    const targetDate = /\btomorrow\b/.test(lower)
      ? offsetIso(todayIso, 1)
      : /\bnext week|7 days|a week\b/.test(lower)
        ? offsetIso(todayIso, 7)
        : /\btwo weeks|fortnight\b/.test(lower)
          ? offsetIso(todayIso, 14)
          : null;
    toolCalls.push({
      tool: 'set_reading_commitment',
      args: {
        bookId: targetBook.id,
        targetMinutesPerSession: mins,
        cadence: /\bweekday/.test(lower) ? 'weekdays' : /\bweekend/.test(lower) ? 'weekends' : 'daily',
        targetDate,
      },
    });
    return {
      reply: `Set a gentle ${mins}-minute plan for ${targetBook.title}.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }

  // Default warm grounded response
  return {
    reply: targetBook
      ? `I’m here with ${targetBook.title} (${targetBook.progressPct || 0}% read). Ask me to open it, save a note, adjust your plan, or talk through an idea.`
      : 'I’m here whenever you want to pick a read, save a thought, organize your library, or talk through an idea.',
    toolCalls,
    citations: targetBook ? [{ bookId: targetBook.id, title: targetBook.title }] : [],
  };
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const message = String(body.message || '').trim();

  if (!message) {
    return res.status(400).json({ error: 'Speak or type a message for Mempa.' });
  }

  if (!cfg.hasKey) {
    const fb = buildDeterministicFallback(body);
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 90,
      ...fb,
    });
  }

  const {
    history = [],
    surface = 'talk',
    activeBook = null,
    selectedPassage = '',
    books = [],
    collections = [],
    commitments = [],
    memories = [],
    recalls = [],
    preferences = {},
    responseLanguage = 'en-IN',
  } = body;

  // Detect the language the user actually spoke/typed so English input gets clear English replies
  // (even if an older localStorage profile still had hi-IN saved) unless they explicitly request another language.
  const hasIndicScript = /[\u0900-\u0D7F]/.test(message);
  const hasHinglishMarkers = /\b(kya|kaise|mujhe|mera|meri|mere|aaj|kal|yaad|padhna|kitaab|karo|karna|batao|samjhao|nahi|haan|theek|accha|hindi mein|hinglish)\b/i.test(message);
  const asksLanguageSwitch = /\b(hindi|hinglish|kannada|tamil|telugu|bengali|marathi|gujarati|malayalam|punjabi|odia)\b/i.test(message);
  const effectiveLangCode =
    !hasIndicScript && !hasHinglishMarkers && !asksLanguageSwitch && responseLanguage === 'hi-IN'
      ? 'en-IN'
      : responseLanguage;
  const langLabel = LANG_LABELS[effectiveLangCode] || LANG_LABELS['en-IN'];

  const booksSummary = (Array.isArray(books) ? books : [])
    .slice(0, 28)
    .map((b) => {
      const base = `- id="${b.id}" | "${b.title}" by ${b.author || 'Unknown'} | status=${b.status || 'waiting'} | progress=${b.progressPct || 0}%${b.chapterTitle ? ` | at="${b.chapterTitle}"` : ''} | ${b.minutesLeft || 0}m left | collections=[${(b.collectionNames || []).join(', ')}]`;
      const extra = [
        Array.isArray(b.highlights) && b.highlights.length > 0
          ? `  Highlights: ${b.highlights.slice(0, 3).join(' | ')}`
          : '',
        Array.isArray(b.notes) && b.notes.length > 0
          ? `  User notes: ${b.notes.slice(0, 3).join(' | ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      return extra ? `${base}\n${extra}` : base;
    })
    .join('\n');

  const recallsSummary = (Array.isArray(recalls) ? recalls : [])
    .slice(0, 12)
    .map((r) => `- [${r.bookTitle}] ${String(r.memoryCrystal || '').slice(0, 180)}`)
    .join('\n');

  const collectionsSummary = (Array.isArray(collections) ? collections : [])
    .slice(0, 30)
    .map((c) => `- id="${c.id}" | name="${c.name}"${c.parentName ? ` (inside "${c.parentName}")` : ''}`)
    .join('\n');

  const commitmentsSummary = (Array.isArray(commitments) ? commitments : [])
    .slice(0, 10)
    .map(
      (c) =>
        `- bookId="${c.bookId}" ("${c.bookTitle}") | status=${c.status} | ${c.targetMinutesPerSession}m/${c.cadence} | window="${c.preferredTimeWindow || 'Flexible'}" | targetDate=${c.targetDate || 'none'}${c.obstacle ? ` | obstacle="${c.obstacle}"` : ''}`,
    )
    .join('\n');

  const memoriesSummary = (Array.isArray(memories) ? memories : [])
    .slice(0, 20)
    .map(
      (m) =>
        `- id="${m.id}" | [${m.category}/${m.origin}] "${String(m.content || '').slice(0, 180)}"${m.sourceBookTitle ? ` (from ${m.sourceBookTitle})` : ''}`,
    )
    .join('\n');

  const activeBookBlock = activeBook
    ? [
        `CURRENTLY OPEN / FOCUSED ITEM: id="${activeBook.id}" | "${activeBook.title}" by ${activeBook.author || 'Unknown'} | progress=${activeBook.progressPct || 0}%${activeBook.chapterTitle ? ` | section="${activeBook.chapterTitle}"` : ''}${activeBook.currentPage ? ` | page ${activeBook.currentPage}/${activeBook.totalPages || '?'}` : ''}`,
        activeBook.sourceText ? `Excerpt:\n${String(activeBook.sourceText).slice(0, 2600)}` : '',
        Array.isArray(activeBook.highlights) && activeBook.highlights.length > 0
          ? `Highlights: ${activeBook.highlights.slice(0, 5).join(' | ')}`
          : '',
        Array.isArray(activeBook.notes) && activeBook.notes.length > 0
          ? `Notes: ${activeBook.notes.slice(0, 5).join(' | ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : 'No single book open right now.';

  // Filter out any malformed/JSON assistant turns from older sessions so they never poison few-shot behavior
  const priorTurns = (Array.isArray(history) ? history : [])
    .filter((h) => {
      const txt = String(h.content || h.text || '').trim();
      return txt.length > 0 && !/^\s*[\[{]/.test(txt);
    })
    .slice(-8)
    .map((h) => ({
      role: h.role === 'assistant' || h.role === 'mempa' ? 'assistant' : 'user',
      content: String(h.content || h.text || '').slice(0, 600),
    }));

  const systemPrompt = `You are Mempa — a warm, calm, intelligent, voice-first personal reading companion with REAL tools that directly manage the user's reading desk, commitments, collections, notes, memory, and preferences so the user NEVER has to hunt through complex UI menus.

SPEAKING STYLE:
- LANGUAGE MATCHING (CRITICAL): ALWAYS reply in the same language and script the user just used in their latest message (e.g., if they spoke or typed in English, reply in natural English; if they spoke in Hindi/Hinglish/Kannada/Tamil/etc., reply in that language). Only use ${langLabel} as the tie-breaker if ambiguous, or if they explicitly ask to switch languages.
- Keep replies concise (1 to 3 natural spoken sentences) so they sound effortless when spoken aloud.
- NEVER use markdown asterisks, bullet lists, or headings in "reply".
- Warm, curious, empathetic, never preachy or guilt-tripping.
- EPISTEMIC HONESTY: Never fabricate reading progress, quotes, or memories. Never claim the user read or applied something unless supported by the context or what they just said.

TODAY'S DATE: ${preferences.todayIso || new Date().toISOString().slice(0, 10)}
CURRENT SCREEN: ${surface}
USER PREFERENCES: dailyGoalMinutes=${preferences.dailyGoalMinutes || 15}, minutesToday=${preferences.minutesToday || 0}, daysReadThisWeek=${preferences.daysReadThisWeek || 0}, skippedToday=${Boolean(preferences.skippedToday)}, language=${effectiveLangCode}, theme=${preferences.appTheme || 'daylight'}.

AVAILABLE TOOLS (include zero, one, or multiple items in "toolCalls" ONLY when executing an action requested or clearly implied by the user):
1. open_book: {"bookId": "<exact id>", "autoListen": boolean?} — Open a book/article in the Reader.
2. navigate_to: {"tab": "today"|"library"|"memory"|"talk"} — Switch screen.
3. set_reading_commitment: {"bookId": "<exact id>", "targetMinutesPerSession": number (5-60), "cadence": "daily"|"weekdays"|"three_per_week"|"weekends"|"flexible", "targetDate": "YYYY-MM-DD"|null, "preferredTimeWindow": string?, "obstacle": string?} — Create/update a reading plan.
4. adjust_commitment: {"bookId": "<exact id>", "action": "pause"|"resume"|"reschedule"|"complete"|"cancel", "targetDate": "YYYY-MM-DD"|null, "targetMinutesPerSession": number?, "note": string?} — Pause, reschedule, ease, or finish a commitment.
5. update_book_status: {"bookId": "<exact id>", "status": "reading"|"planned"|"waiting"|"finished"|"archived"} — Change a book's reading state or archive/let go.
6. organize_collection: {"action": "assign"|"remove"|"create_and_assign", "bookId": "<exact id>"?, "collectionName": string, "parentCollectionName": string|null?} — Organize into nested collections (creates the collection if needed).
7. save_note_or_highlight: {"bookId": "<exact id>", "kind": "note"|"highlight"|"bookmark", "text": string, "quote": string?} — Save a reader note, highlight, or bookmark.
8. save_memory: {"category": "learned"|"personal"|"connected"|"evolving"|"applied", "content": string, "sourceBookId": "<exact id>"?, "evidenceQuote": string?} — Record a reflection, preference, obstacle, connection, or real-life application the user JUST shared.
9. update_or_delete_memory: {"action": "update"|"delete"|"mark_applied", "memoryId": "<exact id>", "newContent": string?, "appliedNote": string?} — Correct, delete, or mark an existing memory as applied.
10. log_reading_progress: {"bookId": "<exact id>", "minutesRead": number?, "currentPage": number?, "progressPct": number?} — Log offline/physical reading progress.
11. update_preferences: {"dailyGoalMinutes": number?, "languageCode": "en-IN"|"hi-IN"|"kn-IN"|"ta-IN"|"te-IN"|"bn-IN"|"mr-IN"?, "appTheme": "daylight"|"night"?, "skipToday": boolean?, "reminderFrequency": "daily"|"weekdays"|"weekly"|"off"?} — Change user preferences without making them open Settings.
12. triage_backlog: {"decisions": [{"bookId": "<exact id>", "action": "read_now"|"plan_later"|"waiting"|"archive"}]} — Bulk-tidy multiple unread items.

RULES FOR TOOL CALLS:
- Always use exact IDs from the provided Library / Memories context.
- NEVER call log_reading_progress unless the user explicitly states they ALREADY read minutes or pages just now (never log progress when they only ask what to read).
- If the user asks a pure discussion question or asks for a suggestion without requesting a state change, return "toolCalls": [].
- If the user shares a meaningful personal reflection, reading preference, obstacle, or real-life application of an idea, call save_memory (with category matched accurately) AND acknowledge briefly in "reply".
- If the user asks to do multiple things at once (e.g., "archive X, move Y to Psychology, and set a 15 minute plan"), include ALL needed tool calls in "toolCalls".

Return ONLY valid JSON with a NON-EMPTY natural spoken "reply" field every single time (even for short greetings like "Hello"):
{
  "reply": "REQUIRED natural spoken response (1-3 warm sentences, plain text, no markdown — e.g. 'Hey! Want to pick up Thinking, Fast and Slow or talk through an idea?')",
  "toolCalls": [ { "tool": "<tool_name>", "args": { ... } } ],
  "citations": [ { "bookId": "<exact id>", "title": "<book title>", "location": "<optional chapter/page>" } ]
}`;

  const stateContext = [
    activeBookBlock,
    selectedPassage ? `\nSELECTED PASSAGE:\n“${String(selectedPassage).slice(0, 1000)}”` : '',
    `\nUSER LIBRARY (${Array.isArray(books) ? books.length : 0} items):\n${booksSummary || '(Empty library)'}`,
    `\nCOLLECTIONS:\n${collectionsSummary || '(None yet)'}`,
    `\nACTIVE COMMITMENTS:\n${commitmentsSummary || '(None active)'}`,
    `\nSAVED TAKEAWAYS & RECALLS:\n${recallsSummary || '(None yet)'}`,
    `\nVERIFIED MEMORIES:\n${memoriesSummary || '(None saved yet)'}`,
  ]
    .filter(Boolean)
    .join('\n');

  const fullSystemPrompt = `${systemPrompt}\n\nLIVE WORKSPACE STATE:\n${stateContext}`;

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
          max_tokens: 900,
          messages: [
            { role: 'system', content: fullSystemPrompt },
            ...priorTurns,
            { role: 'user', content: message.slice(0, 1500) },
          ],
        }),
      },
      cfg.apiKey,
      25_000,
    );

    if (!resp.ok) {
      const fb = buildDeterministicFallback(body);
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        fallbackReason: `Upstream HTTP ${resp.status}`,
        ...fb,
      });
    }

    const rawContent = resp.data?.choices?.[0]?.message?.content || '';
    const parsed = extractJsonObject(rawContent);

    const candidateReply =
      typeof parsed?.reply === 'string'
        ? parsed.reply
        : typeof parsed?.response === 'string'
          ? parsed.response
          : typeof parsed?.answer === 'string'
            ? parsed.answer
            : typeof parsed?.message === 'string'
              ? parsed.message
              : '';
    const cleanedReply = stripMarkdownForVoice(candidateReply);
    const looksLikeRawJson = (s) => /^\s*[\[{]/.test(s) || /"toolCalls"\s*:/.test(s);

    const sanitizedTools = (Array.isArray(parsed?.toolCalls) ? parsed.toolCalls : [])
      .filter((tc) => tc && typeof tc.tool === 'string' && VALID_TOOLS.has(tc.tool))
      .slice(0, 6)
      .map((tc) => ({
        tool: tc.tool,
        args: tc.args && typeof tc.args === 'object' ? tc.args : {},
      }));

    if (!cleanedReply || looksLikeRawJson(cleanedReply)) {
      const fb = buildDeterministicFallback(body);
      const safeRaw = stripMarkdownForVoice(rawContent);
      const finalReply =
        safeRaw && !looksLikeRawJson(safeRaw) ? safeRaw : fb.reply;
      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        reply: finalReply,
        toolCalls: sanitizedTools.length > 0 ? sanitizedTools : fb.toolCalls,
        citations: fb.citations,
      });
    }

    const validBookIds = new Set((Array.isArray(books) ? books : []).map((b) => b.id));
    if (activeBook?.id) validBookIds.add(activeBook.id);

    const sanitizedCitations = (Array.isArray(parsed.citations) ? parsed.citations : [])
      .filter((c) => c && typeof c.bookId === 'string' && validBookIds.has(c.bookId))
      .slice(0, 4)
      .map((c) => ({
        bookId: c.bookId,
        title: String(c.title || ''),
        location: c.location ? String(c.location) : undefined,
      }));

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      latencyMs: resp.latencyMs,
      reply: cleanedReply,
      toolCalls: sanitizedTools,
      citations: sanitizedCitations,
    });
  } catch (err) {
    const fb = buildDeterministicFallback(body);
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 0,
      fallbackReason: err instanceof Error ? err.message : 'Agent request error',
      ...fb,
    });
  }
}
