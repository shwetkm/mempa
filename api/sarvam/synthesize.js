import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';

const READER_DEFAULTS = {
  'deep-learner': { readingMode: 'remember', dailyMinutes: 20, label: 'Deep Learner' },
  'essay-collector': { readingMode: 'reflect', dailyMinutes: 15, label: 'Article & Essay Collector' },
  researcher: { readingMode: 'remember', dailyMinutes: 25, label: 'Research & Study' },
  leisure: { readingMode: 'leisure', dailyMinutes: 15, label: 'Calm & Story Reader' },
  bilingual: { readingMode: 'remember', dailyMinutes: 15, label: 'Bilingual Reader' },
};

const TOPIC_TREE_TEMPLATES = {
  'AI & Tech': { tone: 'indigo', children: ['Systems & Engineering', 'AI Papers & Essays'] },
  'Psychology & Mind': { tone: 'forest', children: ['Behavioral Science', 'Habits & Focus'] },
  'Finance & Investing': { tone: 'amber', children: ['Mental Models', 'Markets & Macro'] },
  'Business & Strategy': { tone: 'terracotta', children: ['Product & Startups', 'Leadership'] },
  'History & Culture': { tone: 'plum', children: ['World History', 'Cultural Essays'] },
  'Biographies & Memoirs': { tone: 'amber', children: ['Founders & Thinkers', 'Personal Memoirs'] },
  'Textbooks & Study': { tone: 'indigo', children: ['Core Concepts', 'Worked Notes'] },
  'Poetry & Literature': { tone: 'plum', children: ['Classic Verse', 'Modern Poetry'] },
  'Science & Health': { tone: 'forest', children: ['Deep Dives', 'Applied Health'] },
  Philosophy: { tone: 'indigo', children: ['Ethics & Stoicism', 'Modern Thinkers'] },
  'Fiction & Novels': { tone: 'terracotta', children: ['Literary Fiction', 'Short Stories'] },
  'Fiction & Stories': { tone: 'terracotta', children: ['Novels', 'Short Stories'] },
  'Productivity & Craft': { tone: 'amber', children: ['Writing & Thinking', 'Workflows'] },
  'Indian Classics': { tone: 'plum', children: ['Epics & Philosophy', 'Regional Literature'] },
  'Design & Art': { tone: 'terracotta', children: ['Product Design', 'Visual Craft'] },
  'Policy & World': { tone: 'indigo', children: ['Geopolitics', 'Economics & Society'] },
};

const TONES = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

const VALID_MODES = new Set(['remember', 'reflect', 'leisure']);

function normalizeReaderTypes(body) {
  if (Array.isArray(body.readerTypes) && body.readerTypes.length > 0) {
    return body.readerTypes.filter((t) => Boolean(READER_DEFAULTS[t]));
  }
  if (body.readerType && READER_DEFAULTS[body.readerType]) {
    return [body.readerType];
  }
  return ['deep-learner'];
}

function deriveOverallHabit(types) {
  const hasRemember = types.includes('deep-learner') || types.includes('researcher') || types.includes('bilingual');
  const hasReflect = types.includes('essay-collector');
  const onlyLeisure = types.length === 1 && types[0] === 'leisure';
  const readingMode = onlyLeisure ? 'leisure' : hasRemember ? 'remember' : hasReflect ? 'reflect' : 'remember';
  const dailyMinutes = Math.round(
    types.reduce((sum, t) => sum + (READER_DEFAULTS[t]?.dailyMinutes || 15), 0) / Math.max(1, types.length),
  );
  return { readingMode, dailyMinutes };
}

function defaultModeForTopic(name, types, fallbackMode) {
  const lower = String(name || '').toLowerCase();
  if (/fiction|story|stories|novel|poetry|memoir|leisure|slow read/.test(lower)) return 'leisure';
  if (/article|essay|web|newsletter|weekend|blog|saved link/.test(lower)) return 'reflect';
  if (types.includes('researcher') || types.includes('deep-learner')) return 'remember';
  return fallbackMode;
}

function buildFallbackDesignedCollections({
  readerTypes,
  readerType = 'deep-learner',
  topics = [],
  customTopics = '',
  formats = [],
  existingCollections = [],
}) {
  const types = normalizeReaderTypes({ readerTypes, readerType });
  const habit = deriveOverallHabit(types);
  const existingNames = new Set(
    (Array.isArray(existingCollections) ? existingCollections : []).map((c) =>
      String(c.name || '').trim().toLowerCase(),
    ),
  );
  const picked = Array.isArray(topics) ? topics.filter(Boolean) : [];
  const customList = String(customTopics || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 4);

  const out = [];
  let idx = 0;

  for (const topic of picked.slice(0, 4)) {
    if (existingNames.has(topic.toLowerCase())) continue;
    const tpl = TOPIC_TREE_TEMPLATES[topic];
    const tone = tpl?.tone || TONES[idx % TONES.length];
    const pMode = defaultModeForTopic(topic, types, habit.readingMode);
    const pId = `gen-p-${idx + 1}`;
    const children = (tpl?.children || ['Core Reads', 'Articles & Notes'])
      .filter((ch) => !existingNames.has(ch.toLowerCase()))
      .map((ch, cIdx) => ({
        tempId: `${pId}-c-${cIdx + 1}`,
        name: ch,
        tone: TONES[(idx + cIdx + 1) % TONES.length],
        defaultReadingMode: defaultModeForTopic(ch, types, pMode),
      }));
    out.push({ tempId: pId, name: topic, tone, defaultReadingMode: pMode, children });
    idx += 1;
  }

  for (const custom of customList) {
    if (existingNames.has(custom.toLowerCase())) continue;
    const pId = `gen-c-${idx + 1}`;
    const pMode = defaultModeForTopic(custom, types, habit.readingMode);
    out.push({
      tempId: pId,
      name: custom,
      tone: TONES[idx % TONES.length],
      defaultReadingMode: pMode,
      children: [
        { tempId: `${pId}-c-1`, name: 'Deep Dives', tone: TONES[(idx + 1) % TONES.length], defaultReadingMode: pMode },
        { tempId: `${pId}-c-2`, name: 'Saved Links', tone: TONES[(idx + 2) % TONES.length], defaultReadingMode: 'reflect' },
      ],
    });
    idx += 1;
  }

  const wantsArticles =
    types.includes('essay-collector') ||
    (Array.isArray(formats) &&
      formats.some((f) => /article|newsletter|web|essay/i.test(String(f))));
  if ((wantsArticles || out.length === 0) && !existingNames.has('web articles & essays')) {
    out.push({
      tempId: `gen-web-${Date.now()}`,
      name: 'Web Articles & Essays',
      tone: 'amber',
      defaultReadingMode: 'reflect',
      children: [
        { tempId: `gen-web-c1-${Date.now()}`, name: 'Weekend Reads', tone: 'forest', defaultReadingMode: 'reflect' },
      ],
    });
  }

  if (types.includes('leisure') && !out.some((c) => c.defaultReadingMode === 'leisure') && !existingNames.has('stories & slow reads')) {
    out.push({
      tempId: `gen-leisure-${Date.now()}`,
      name: 'Stories & Slow Reads',
      tone: 'terracotta',
      defaultReadingMode: 'leisure',
      children: [
        { tempId: `gen-leisure-c1-${Date.now()}`, name: 'Evening Fiction', tone: 'plum', defaultReadingMode: 'leisure' },
      ],
    });
  }

  const labels = types.map((t) => READER_DEFAULTS[t]?.label || t).join(' + ');
  return {
    summary: `Blended for ${labels} with tailored nested spaces and per-collection recall defaults.`,
    recommendedReadingMode: habit.readingMode,
    recommendedDailyMinutes: habit.dailyMinutes,
    collections: out.slice(0, 5),
  };
}

function buildFallbackLibraryOrganization({ books = [], collections = [], onlyUnsorted = false }) {
  const validIds = new Set(collections.map((c) => c.id));
  const targets = onlyUnsorted
    ? books.filter((b) => !b.collectionId || !validIds.has(b.collectionId))
    : books;

  const newCollections = [];
  let webColId =
    collections.find((c) => /article|essay|web/i.test(`${c.name} ${c.path || ''}`))?.id || null;

  const assignments = [];
  for (const book of targets) {
    const blob = `${book.title} ${book.author} ${book.category} ${book.excerpt || ''}`.toLowerCase();
    let bestCol = null;
    let bestScore = 0;

    for (const col of collections) {
      const tokens = `${col.name} ${col.path || ''}`
        .toLowerCase()
        .split(/[^a-z0-9\u0900-\u097F]+/)
        .filter((t) => t.length >= 3);
      let score = 0;
      for (const tok of tokens) {
        if (blob.includes(tok)) score += 2;
      }
      if (book.sourceKind === 'web-article' && /article|essay|web/i.test(col.name)) score += 1.5;
      if (score > bestScore) {
        bestScore = score;
        bestCol = col;
      }
    }

    if (bestCol && bestScore >= 1.5 && bestCol.id !== book.collectionId) {
      assignments.push({
        bookId: book.id,
        targetRef: bestCol.id,
        targetPath: bestCol.path || bestCol.name,
        reason: `Matches ${bestCol.name} by topic`,
      });
    } else if (book.sourceKind === 'web-article') {
      if (!webColId) {
        webColId = 'new-web-articles';
        newCollections.push({
          tempId: webColId,
          name: 'Web Articles & Essays',
          parentRef: null,
          tone: 'amber',
        });
      }
      if (book.collectionId !== webColId) {
        assignments.push({
          bookId: book.id,
          targetRef: webColId,
          targetPath: 'Web Articles & Essays',
          reason: 'Saved web article',
        });
      }
    } else if (!book.collectionId && collections[0]) {
      assignments.push({
        bookId: book.id,
        targetRef: collections[0].id,
        targetPath: collections[0].path || collections[0].name,
        reason: 'Suggested home in your library',
      });
    }
  }

  return {
    summary:
      assignments.length > 0
        ? `Proposed ${assignments.length} organization move${assignments.length === 1 ? '' : 's'} across your collections.`
        : 'Your library already looks well organized!',
    newCollections,
    assignments,
  };
}

const VALID_MEMORY_CATEGORIES = new Set(['goal', 'taste', 'style', 'fact', 'tension']);

const MEMORY_LANG_LABELS = {
  'en-IN': 'clear Indian English',
  'hi-IN': 'natural conversational Hindi (or simple Hinglish)',
  'kn-IN': 'natural Kannada (ಕನ್ನಡ)',
  'ta-IN': 'natural Tamil (தமிழ்)',
  'te-IN': 'natural Telugu (తెలుగు)',
  'bn-IN': 'natural Bengali (বাংলা)',
  'mr-IN': 'natural Marathi (मराठी)',
};

function buildFallbackExtractedMemories({ books = [], recalls = [], existingMemories = [] }) {
  const existingBlob = existingMemories.map((m) => String(m.content || '').toLowerCase()).join(' ');
  const out = [];
  const categories = [...new Set(books.map((b) => b.category).filter(Boolean))].slice(0, 3);
  if (categories.length > 0 && !existingBlob.includes(categories[0].toLowerCase())) {
    out.push({
      category: 'taste',
      content: `Consistently drawn to ${categories.join(', ')} across books and articles.`,
      evidence: `Learned from ${books.length} items on your shelf`,
      tags: categories.map((c) => c.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)),
      confidence: 0.82,
    });
  }
  const latestRecall = recalls[0];
  if (latestRecall?.memoryCrystal && !existingBlob.includes(latestRecall.memoryCrystal.slice(0, 24).toLowerCase())) {
    out.push({
      category: 'fact',
      content: latestRecall.memoryCrystal,
      evidence: `Distilled from your recall of ${latestRecall.bookTitle}`,
      sourceBookId: latestRecall.bookId,
      tags: (latestRecall.tags || []).slice(0, 3),
      confidence: 0.88,
    });
  }
  return { memories: out };
}

function buildFallbackAskMemory({ question = '', books = [], recalls = [], userMemories = [] }) {
  const qTokens = String(question || '')
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u0D7F]+/)
    .filter((w) => w.length >= 3);
  const scored = [];
  for (const b of books) {
    const corpus = `${b.title} ${b.author} ${b.category} ${(b.highlights || []).join(' ')} ${(b.notes || []).join(' ')} ${(b.tags || []).join(' ')}`.toLowerCase();
    let hits = 0;
    for (const tok of qTokens) if (corpus.includes(tok)) hits += 1;
    if (hits > 0) {
      scored.push({
        bookId: b.id,
        title: b.title,
        snippet: (b.highlights || [])[0] || b.coverQuote || b.chapterTitle,
        hits,
      });
    }
  }
  scored.sort((a, b) => b.hits - a.hits);
  const top = scored.slice(0, 3);
  if (top.length === 0) {
    return {
      notFound: true,
      answer: `I couldn't find anything directly matching “${question}” in your saved books, highlights, or personal memories yet.`,
      citations: [],
      followUpPrompt: 'Add a book, essay, or voice note on this topic to start building memory around it.',
    };
  }
  const relRecall = recalls.find((r) => top.some((t) => t.bookId === r.bookId));
  const memMatch = userMemories.find((m) => qTokens.some((tok) => String(m.content || '').toLowerCase().includes(tok)));
  return {
    notFound: false,
    answer: [
      `From your library, ${top.map((t) => `“${t.title}”`).join(' and ')} speak most directly to this.`,
      relRecall ? `Your saved takeaway: ${relRecall.memoryCrystal}` : top[0].snippet,
      memMatch ? `Personal memory link: ${memMatch.content}` : '',
    ]
      .filter(Boolean)
      .join(' '),
    citations: top.map(({ bookId, title, snippet }) => ({ bookId, title, snippet })),
    followUpPrompt: `Want to jump back into ${top[0].title} or run a 30-second recall on this idea?`,
  };
}

function buildFallbackBacklogRescue({ items = [], availableMinutes = 15, dailyGoalMinutes = 15 }) {
  const unread = (Array.isArray(items) ? items : []).filter((b) => !b.finished);
  const scored = unread.map((item) => {
    const mins = Number(item.minutesLeft) || 10;
    const fitBonus = mins <= availableMinutes ? 35 : Math.max(0, 25 - (mins - availableMinutes) * 0.4);
    const inProgressBonus = (Number(item.progressPct) || 0) > 0 && (Number(item.progressPct) || 0) < 90 ? 22 : 10;
    const dueBonus = item.dueForRecall ? 18 : 0;
    return { item, score: fitBonus + inProgressBonus + dueBonus };
  });
  scored.sort((a, b) => b.score - a.score);

  const picked = [];
  const seenCategories = new Set();
  for (const entry of scored) {
    if (picked.length >= 3) break;
    const cat = String(entry.item.category || '').toLowerCase();
    if (picked.length >= 1 && seenCategories.has(cat) && scored.length > 3) continue;
    seenCategories.add(cat);
    const mins = Number(entry.item.minutesLeft) || 10;
    const pct = Number(entry.item.progressPct) || 0;
    picked.push({
      bookId: entry.item.id,
      reason:
        mins <= availableMinutes
          ? `Fits your ${availableMinutes}-min window cleanly (${mins}m left)${pct > 0 ? ` and you're already ${pct}% in` : ''}.`
          : `High-value pick for your ${dailyGoalMinutes}m/day goal with fresh topic variety.`,
      fitTag: mins <= availableMinutes ? `Fits ${availableMinutes}m` : pct > 0 ? 'Momentum pick' : 'Fresh topic',
    });
  }
  return {
    summary:
      picked.length > 0
        ? `Top ${picked.length} pick${picked.length === 1 ? '' : 's'} for a ${availableMinutes}-minute session, balanced for momentum and variety.`
        : 'All caught up! Add a new book or web article to start your next read.',
    picks: picked,
  };
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const action = String(body.action || 'cross-book-sparks');

  if (!cfg.hasKey) {
    if (action === 'extract-memories') {
      const extracted = buildFallbackExtractedMemories(body);
      return res.status(200).json({ mode: 'preview', model: 'sarvam-105b', latencyMs: 180, ...extracted });
    }
    if (action === 'ask-memory') {
      const answered = buildFallbackAskMemory(body);
      return res.status(200).json({ mode: 'preview', model: 'sarvam-105b', latencyMs: 200, ...answered });
    }
    if (action === 'capture-voice-memory') {
      const raw = String(body.thought || '').trim();
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: 160,
        memory: {
          category: 'fact',
          content: raw.slice(0, 220),
          evidence: 'Captured directly via voice/quick memory',
          tags: ['personal-note'],
          confidence: 0.95,
        },
      });
    }
    if (action === 'backlog-rescue') {
      const rescued = buildFallbackBacklogRescue(body);
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: 210,
        ...rescued,
      });
    }
    if (action === 'design-collections') {
      const designed = buildFallbackDesignedCollections(body);
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: 220,
        ...designed,
      });
    }

    if (action === 'organize-library') {
      const organized = buildFallbackLibraryOrganization(body);
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: 240,
        ...organized,
      });
    }

    if (action === 'link-rationale') {
      const { sourceLabel = '', targetLabel = '', relation = 'reinforces' } = body;
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: 240,
        note: `${sourceLabel} ${String(relation).replace(/_/g, ' ')} ${targetLabel} through a shared mental model.`,
      });
    }

    if (action === 'recall-questions') {
      const title = body.bookTitle || 'this chapter';
      const chapter = body.chapterTitle || 'this section';
      return res.status(200).json({
        mode: 'preview',
        awaitingKey: true,
        model: 'sarvam-105b',
        endpoint: '/v2/chat/completions',
        latencyMs: 280,
        questions: [
          {
            id: 'q-why',
            angle: 'why',
            angleLabel: 'Core Mechanism',
            question: `In ${chapter} of ${title}, what hidden assumption is the author challenging, and why does it matter?`,
          },
          {
            id: 'q-apply',
            angle: 'apply',
            angleLabel: 'Real-World Use',
            question: `Where in your own week or work have you seen the main idea from ${title} play out?`,
          },
          {
            id: 'q-challenge',
            angle: 'challenge',
            angleLabel: 'Push Back',
            question: `When might the author's argument in ${chapter} break down or fail to apply?`,
          },
        ],
      });
    }

    if (action === 'extract-memories') {
    const {
      books = [],
      recalls = [],
      existingMemories = [],
      goal = {},
      languagePreferences = {},
    } = body;

    const shelfContext = (Array.isArray(books) ? books : [])
      .slice(0, 14)
      .map(
        (b) =>
          `- id="${b.id}" | "${b.title}" (${b.author}) | cat=${b.category} | mode=${b.readingMode || 'remember'} | tags=[${(b.tags || []).join(',')}] | highlights=${(b.highlights || []).slice(0, 2).join(' ; ')}`,
      )
      .join('\n');

    const recallContext = (Array.isArray(recalls) ? recalls : [])
      .slice(0, 8)
      .map(
        (r) =>
          `- Book: "${r.bookTitle}" (${r.bookId}) | Takeaway: ${r.memoryCrystal} | User said: ${String(r.transcript || '').slice(0, 180)}${r.userApplicationExample ? ` | Real-life example: ${r.userApplicationExample}` : ''}`,
      )
      .join('\n');

    const existingText = (Array.isArray(existingMemories) ? existingMemories : [])
      .map((m) => `- [${m.category}] ${m.content}`)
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
            temperature: 0.35,
            max_tokens: 700,
            messages: [
              {
                role: 'system',
                content:
                  'You are Mempa’s Personal Memory Architect. Analyze a reader’s shelf, highlights, recalls, personal examples, and reading rhythm to auto-learn 1 to 4 NEW, high-signal, non-duplicate personal memories that will make future coaching, analogies, and recommendations deeply personal. Categories: "goal" (active work/life focus or aspiration), "taste" (reading curiosity/genre/format preference), "style" (preferred explanation tone, language, or habit cadence), "fact" (atomic mental model or personal insight the user values), "tension" (interesting contradiction/debate across two ideas they read). NEVER duplicate existing memories. Return ONLY valid JSON: {"memories": [{"category": "goal"|"taste"|"style"|"fact"|"tension", "content": "crisp 1-sentence memory (max 150 chars)", "evidence": "short citation e.g. Learned from your highlight in ...", "sourceBookId": "exact book id or null", "tags": ["short-tag"], "confidence": 0.75..0.98}]}.',
              },
              {
                role: 'user',
                content: `Daily goal: ${goal.dailyGoalMinutes || 15}m/day, ritual ${goal.ritualTime || '21:00'}, explainLang=${languagePreferences.preferredExplanationLanguage || 'en-IN'}\n\nExisting memories (DO NOT duplicate these):\n${existingText || '(none yet)'}\n\nShelf & highlights:\n${shelfContext || '(empty)'}\n\nRecent recalls & personal examples:\n${recallContext || '(none yet)'}`,
              },
            ],
          }),
        },
        cfg.apiKey,
        22_000,
      );

      const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
      const validBookIds = new Set((Array.isArray(books) ? books : []).map((b) => b.id));
      const existingNorm = new Set(
        (Array.isArray(existingMemories) ? existingMemories : []).map((m) =>
          String(m.content || '').trim().toLowerCase().slice(0, 48),
        ),
      );
      const memories = Array.isArray(parsed?.memories)
        ? parsed.memories
            .filter((m) => m && typeof m.content === 'string' && m.content.trim().length >= 8)
            .filter((m) => !existingNorm.has(m.content.trim().toLowerCase().slice(0, 48)))
            .slice(0, 4)
            .map((m) => ({
              category: VALID_MEMORY_CATEGORIES.has(m.category) ? m.category : 'fact',
              content: m.content.trim().slice(0, 200),
              evidence: String(m.evidence || 'Auto-learned from your recent reading').slice(0, 120),
              ...(m.sourceBookId && validBookIds.has(String(m.sourceBookId))
                ? { sourceBookId: String(m.sourceBookId) }
                : {}),
              tags: Array.isArray(m.tags)
                ? m.tags
                    .map((t) => String(t).toLowerCase().replace(/^#+/, '').replace(/[^a-z0-9\u0900-\u0D7F_-]+/g, '-').slice(0, 24))
                    .filter((t) => t.length >= 2)
                    .slice(0, 3)
                : [],
              confidence: typeof m.confidence === 'number' ? Math.max(0.5, Math.min(0.99, m.confidence)) : 0.85,
            }))
        : [];

      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        memories,
      });
    } catch {
      const fallback = buildFallbackExtractedMemories(body);
      return res.status(200).json({ mode: 'preview', model: 'sarvam-105b', latencyMs: 140, ...fallback });
    }
  }

  if (action === 'ask-memory') {
    const {
      question = '',
      responseLanguage = 'en-IN',
      books = [],
      recalls = [],
      userMemories = [],
    } = body;

    if (!String(question || '').trim()) {
      return res.status(400).json({ error: 'Ask a question about your saved reading or memories.' });
    }

    const langLabel = MEMORY_LANG_LABELS[responseLanguage] || MEMORY_LANG_LABELS['en-IN'];
    const memBlock = (Array.isArray(userMemories) ? userMemories : [])
      .slice(0, 16)
      .map((m) => `- [${m.category}] ${m.content} (${m.evidence || 'Personal memory'})`)
      .join('\n');
    const recallBlock = (Array.isArray(recalls) ? recalls : [])
      .slice(0, 14)
      .map(
        (r) =>
          `- bookId="${r.bookId}" | "${r.bookTitle}" (${r.chapterOrSection || r.chapterTitle}${r.pageNumber ? ` p.${r.pageNumber}` : ''}): Takeaway: ${r.memoryCrystal} | User note: ${String(r.transcript || '').slice(0, 180)}${r.userApplicationExample ? ` | Example: ${r.userApplicationExample}` : ''}`,
      )
      .join('\n');
    const shelfBlock = (Array.isArray(books) ? books : [])
      .slice(0, 18)
      .map(
        (b) =>
          `- bookId="${b.id}" | "${b.title}" by ${b.author} | tags=[${(b.tags || []).join(',')}] | highlights: ${(b.highlights || []).slice(0, 4).join(' ; ')} | notes: ${(b.notes || []).slice(0, 3).join(' ; ')} | quote: ${String(b.coverQuote || '').slice(0, 180)}`,
      )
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
            temperature: 0.3,
            max_tokens: 650,
            messages: [
              {
                role: 'system',
                content:
                  `You are Mempa’s grounded Personal Memory Recall engine. Answer the user’s question STRICTLY using ONLY their saved books, highlights, notes, takeaways, and personal memories provided below. NEVER invent books or facts outside their memory. If nothing in their library addresses the question, set "notFound": true and say so honestly. Write all user-facing text in ${langLabel}. Return ONLY JSON: {"notFound": boolean, "answer": "crisp 2-4 sentence synthesis referencing their exact books/notes", "citations": [{"bookId": "exact bookId", "title": "Book Title", "snippet": "short 1-line supporting quote or note"}], "followUpPrompt": "1 actionable next step or recall prompt"}.`,
              },
              {
                role: 'user',
                content: `Question: ${question}\n\nPersonal Memories:\n${memBlock || '(none)'}\n\nSaved Takeaways & Recalls:\n${recallBlock || '(none)'}\n\nBooks, Highlights & Notes:\n${shelfBlock || '(none)'}`,
              },
            ],
          }),
        },
        cfg.apiKey,
        22_000,
      );

      const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
      const validBookMap = new Map((Array.isArray(books) ? books : []).map((b) => [b.id, b.title]));
      const citations = Array.isArray(parsed?.citations)
        ? parsed.citations
            .filter((c) => c && validBookMap.has(String(c.bookId)))
            .slice(0, 4)
            .map((c) => ({
              bookId: String(c.bookId),
              title: String(c.title || validBookMap.get(String(c.bookId))),
              snippet: String(c.snippet || '').slice(0, 160),
            }))
        : [];

      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        notFound: Boolean(parsed?.notFound),
        answer: String(parsed?.answer || 'I searched your memory but could not form a grounded answer.').trim(),
        citations,
        followUpPrompt: String(parsed?.followUpPrompt || '').trim(),
      });
    } catch {
      const fallback = buildFallbackAskMemory(body);
      return res.status(200).json({ mode: 'preview', model: 'sarvam-105b', latencyMs: 140, ...fallback });
    }
  }

  if (action === 'capture-voice-memory') {
    const { thought = '', books = [] } = body;
    const cleaned = String(thought || '').trim();
    if (!cleaned) {
      return res.status(400).json({ error: 'Share or speak a thought to save into Memory.' });
    }

    const shelfList = (Array.isArray(books) ? books : [])
      .slice(0, 14)
      .map((b) => `- id="${b.id}" | "${b.title}" (${b.category})`)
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
            temperature: 0.3,
            max_tokens: 300,
            messages: [
              {
                role: 'system',
                content:
                  'Distill a user’s spoken or typed thought (in English, Hindi, Hinglish, or any Indian language) into ONE crisp, durable Personal Memory entry. Choose category: "goal" (personal/work goal or project), "taste" (reading preference/topic interest), "style" (how they like to read/learn), "fact" (mental model, life rule, or insight), or "tension" (question/debate). Link to the most relevant book id from their shelf if clearly related, else null. Return ONLY JSON: {"category": "goal"|"taste"|"style"|"fact"|"tension", "content": "crisp 1-sentence memory preserving their meaning", "sourceBookId": "book id or null", "tags": ["short-tag"]}.',
              },
              {
                role: 'user',
                content: `User thought: ${cleaned}\n\nBooks on shelf:\n${shelfList || '(none)'}`,
              },
            ],
          }),
        },
        cfg.apiKey,
        16_000,
      );

      const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
      const validIds = new Set((Array.isArray(books) ? books : []).map((b) => b.id));
      const matchedBook =
        parsed?.sourceBookId && validIds.has(String(parsed.sourceBookId))
          ? books.find((b) => b.id === String(parsed.sourceBookId))
          : null;

      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        memory: {
          category: VALID_MEMORY_CATEGORIES.has(parsed?.category) ? parsed.category : 'fact',
          content: String(parsed?.content || cleaned).trim().slice(0, 220),
          evidence: matchedBook
            ? `Captured by you · linked to ${matchedBook.title}`
            : 'Captured directly into your Memory',
          ...(matchedBook ? { sourceBookId: matchedBook.id } : {}),
          tags: Array.isArray(parsed?.tags)
            ? parsed.tags
                .map((t) => String(t).toLowerCase().replace(/^#+/, '').replace(/[^a-z0-9\u0900-\u0D7F_-]+/g, '-').slice(0, 24))
                .filter((t) => t.length >= 2)
                .slice(0, 3)
            : [],
          confidence: 1.0,
        },
      });
    } catch {
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: 100,
        memory: {
          category: 'fact',
          content: cleaned.slice(0, 220),
          evidence: 'Captured directly into your Memory',
          tags: ['personal-note'],
          confidence: 1.0,
        },
      });
    }
  }

  if (action === 'backlog-rescue') {
    const { items = [], availableMinutes = 15, dailyGoalMinutes = 15, targetBooks = 24, memoryContext = '' } = body;
    const unread = (Array.isArray(items) ? items : []).filter((b) => !b.finished);
    if (unread.length === 0) {
      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: 10,
        summary: 'Every item on your shelf is finished! Add a new book or article to keep reading.',
        picks: [],
      });
    }

    const catalogText = unread
      .slice(0, 24)
      .map(
        (b) =>
          `- id="${b.id}" | "${b.title}" by ${b.author} | format=${b.format || b.sourceKind} | category=${b.category} | progress=${b.progressPct}% | estLeft=${b.minutesLeft}m | mode=${b.readingMode || 'remember'}${b.dueForRecall ? ' | DUE_FOR_RECALL' : ''}`,
      )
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
            temperature: 0.4,
            max_tokens: 480,
            messages: [
              {
                role: 'system',
                content:
                  'You are a thoughtful reading coach helping a reader pick what to read next from their backlog. Rank up to 3 unread/in-progress items based on available time, momentum, reading goals, and topic diversity. Return ONLY JSON: {"summary": "1 crisp encouraging sentence", "picks": [{"bookId": "<exact id>", "fitTag": "2-3 word badge like Quick 5m Read | Momentum Pick | Deep Focus", "reason": "1 concise sentence explaining why now"}]}.',
              },
              {
                role: 'user',
                content: `Time available right now: ${availableMinutes} minutes\nDaily goal: ${dailyGoalMinutes} min/day · Yearly target: ${targetBooks} books${memoryContext ? `\nReader personal memory & goals:\n${String(memoryContext).slice(0, 500)}` : ''}\n\nUnread / in-progress items:\n${catalogText}`,
              },
            ],
          }),
        },
        cfg.apiKey,
        18_000,
      );

      const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
      const validIds = new Set(unread.map((u) => u.id));
      const picks = Array.isArray(parsed?.picks)
        ? parsed.picks
            .filter((p) => p && validIds.has(String(p.bookId)))
            .slice(0, 3)
            .map((p) => ({
              bookId: String(p.bookId),
              fitTag: String(p.fitTag || `Fits ${availableMinutes}m`).slice(0, 26),
              reason: String(p.reason || 'Strong match for your current reading window.').slice(0, 180),
            }))
        : [];

      if (picks.length === 0) {
        const fallback = buildFallbackBacklogRescue(body);
        return res.status(200).json({ mode: 'live', model: 'sarvam-105b', latencyMs: resp.latencyMs, ...fallback });
      }

      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        summary: String(parsed?.summary || `Top picks for your ${availableMinutes}-minute window.`).slice(0, 180),
        picks,
      });
    } catch {
      const fallback = buildFallbackBacklogRescue(body);
      return res.status(200).json({ mode: 'preview', model: 'sarvam-105b', latencyMs: 120, ...fallback });
    }
  }

  if (action === 'curiosity-hook') {
      const title = body.bookTitle || 'your book';
      return res.status(200).json({
        mode: 'preview',
        awaitingKey: true,
        model: 'sarvam-105b',
        endpoint: '/v2/chat/completions',
        latencyMs: 310,
        hook: `Before tonight’s 8:30 PM read in ${title}: why does the brain mistake fluency and familiarity for truth—even when the numbers disagree?`,
      });
    }

    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      model: 'sarvam-105b',
      endpoint: '/v2/chat/completions',
      latencyMs: 340,
      sparks: [
        {
          id: 'spark-kahneman-taleb',
          type: 'tension',
          books: ['Thinking, Fast and Slow', 'Antifragile'],
          headline: 'Slow deliberation vs. structural optionality',
          insight:
            'Kahneman urges waking up System 2 to catch intuitive errors, while Taleb argues you shouldn’t trust prediction at all—build a barbell where small errors can’t hurt you.',
          appliedPrompt: 'Which decision on your plate this week needs deeper analysis vs. a small reversible experiment?',
        },
        {
          id: 'spark-chanakya-naval',
          type: 'echo',
          books: ['Chanakya Neeti', 'Leverage & Specific Knowledge'],
          headline: 'Portable knowledge outlives fragile titles',
          insight:
            'Chanakya calls Vidya the companion that travels across every land; Naval frames specific knowledge the same way—irreplaceable because it grows from authentic curiosity.',
          appliedPrompt: 'What skill are you compounding right now that stays valuable even if your current role disappears?',
        },
      ],
    });
  }

  if (action === 'design-collections') {
    const {
      topics = [],
      customTopics = '',
      formats = [],
      existingCollections = [],
    } = body;
    const types = normalizeReaderTypes(body);
    const habit = deriveOverallHabit(types);
    const readerLabels = types.map((t) => `${READER_DEFAULTS[t]?.label || t} (${t})`).join(', ');
    const existingList = Array.isArray(existingCollections)
      ? existingCollections.map((c) => c.name).filter(Boolean)
      : [];

    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          response_format: { type: 'json_object' },
          temperature: 0.55,
          max_tokens: 1050,
          messages: [
            {
              role: 'system',
              content:
                'You are a personal library architect. Design a clean, human-friendly 2-level nested collection taxonomy blending ALL selected reader styles (a reader can be both a deep learner for non-fiction, an essay collector for web articles, and a leisure reader for stories). Assign a fitting defaultReadingMode per collection: "remember" (spaced active recall for deep study/non-fiction), "reflect" (light unscored reflection for essays/classics), or "leisure" (pure enjoyment, zero recall for fiction/stories). Return ONLY valid JSON: {"summary":"1 concise warm sentence","recommendedReadingMode":"remember"|"reflect"|"leisure","recommendedDailyMinutes":15,"collections":[{"tempId":"p1","name":"Parent Name","tone":"forest"|"amber"|"terracotta"|"indigo"|"plum","defaultReadingMode":"remember"|"reflect"|"leisure","children":[{"tempId":"p1-c1","name":"Sub-collection Name","tone":"forest"|"amber"|"terracotta"|"indigo"|"plum","defaultReadingMode":"remember"|"reflect"|"leisure"}]}]}. Rules: 3 to 5 top-level collections, 1 to 3 sub-collections each, short 2-4 word names, NEVER duplicate any existing collection names provided.',
            },
            {
              role: 'user',
              content: `Reader styles (blend ALL of these): ${readerLabels}\nSelected topics: ${(Array.isArray(topics) ? topics : []).join(', ') || 'General Non-Fiction'}\nCustom topics/interests: ${String(customTopics || '(none)').slice(0, 300)}\nFormats they read: ${(Array.isArray(formats) ? formats : []).join(', ') || 'Books, PDFs, Web Articles'}\nExisting collections to avoid duplicating: ${existingList.join(', ') || '(none)'}`,
            },
          ],
        }),
      },
      cfg.apiKey,
      24_000,
    );

    const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
    const rawCols = Array.isArray(parsed?.collections) ? parsed.collections : [];
    const existingLower = new Set(existingList.map((n) => n.toLowerCase()));
    const validTones = new Set(TONES);
    const stamp = Date.now();

    const cleanedCols = rawCols
      .filter((c) => c && typeof c.name === 'string' && c.name.trim().length > 1)
      .filter((c) => !existingLower.has(c.name.trim().toLowerCase()))
      .slice(0, 5)
      .map((c, idx) => {
        const pId = `gen-${stamp}-${idx + 1}`;
        const tone = validTones.has(c.tone) ? c.tone : TONES[idx % TONES.length];
        const pMode = VALID_MODES.has(c.defaultReadingMode)
          ? c.defaultReadingMode
          : defaultModeForTopic(c.name, types, habit.readingMode);
        const children = (Array.isArray(c.children) ? c.children : [])
          .filter((ch) => ch && typeof ch.name === 'string' && ch.name.trim().length > 1)
          .filter((ch) => !existingLower.has(ch.name.trim().toLowerCase()))
          .slice(0, 3)
          .map((ch, cIdx) => ({
            tempId: `${pId}-c-${cIdx + 1}`,
            name: String(ch.name).trim(),
            tone: validTones.has(ch.tone) ? ch.tone : TONES[(idx + cIdx + 1) % TONES.length],
            defaultReadingMode: VALID_MODES.has(ch.defaultReadingMode)
              ? ch.defaultReadingMode
              : defaultModeForTopic(ch.name, types, pMode),
          }));
        return {
          tempId: pId,
          name: String(c.name).trim(),
          tone,
          defaultReadingMode: pMode,
          children,
        };
      });

    if (cleanedCols.length === 0) {
      const fb = buildFallbackDesignedCollections(body);
      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        ...fb,
      });
    }

    const modeVal = VALID_MODES.has(parsed?.recommendedReadingMode)
      ? parsed.recommendedReadingMode
      : habit.readingMode;
    const minsVal =
      typeof parsed?.recommendedDailyMinutes === 'number'
        ? Math.min(60, Math.max(5, Math.round(parsed.recommendedDailyMinutes)))
        : habit.dailyMinutes;

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      latencyMs: resp.latencyMs,
      summary: String(parsed?.summary || `Built ${cleanedCols.length} nested collections around your reading styles and interests.`).trim(),
      recommendedReadingMode: modeVal,
      recommendedDailyMinutes: minsVal,
      collections: cleanedCols,
    });
  }

  if (action === 'organize-library') {
    const { books = [], collections = [], onlyUnsorted = false, instruction = '' } = body;
    const validIds = new Set(collections.map((c) => c.id));
    const scopeBooks = onlyUnsorted
      ? books.filter((b) => !b.collectionId || !validIds.has(b.collectionId))
      : books;

    if (!Array.isArray(scopeBooks) || scopeBooks.length === 0) {
      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: 12,
        summary: 'No unsorted items to organize right now.',
        newCollections: [],
        assignments: [],
      });
    }

    const existingPrompt = collections
      .map((c) => `- id="${c.id}" | path="${c.path || c.name}"`)
      .join('\n');
    const itemsPrompt = scopeBooks
      .slice(0, 24)
      .map(
        (b) =>
          `- bookId="${b.id}" | kind=${b.sourceKind || 'book'} | currentCol="${b.collectionId || 'unsorted'}" | title="${String(b.title || '').slice(0, 90)}" | author="${String(b.author || '').slice(0, 45)}" | category="${String(b.category || '').slice(0, 40)}" | snippet="${String(b.excerpt || '').slice(0, 120)}"`,
      )
      .join('\n');

    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          response_format: { type: 'json_object' },
          temperature: 0.4,
          max_tokens: 1100,
          messages: [
            {
              role: 'system',
              content:
                'You organize a reader’s library of books, PDFs, and web articles into clean nested collections. Prefer existing collections when they fit well; propose new top-level or nested sub-collections ONLY when items clearly need a better home or when the reader’s instruction requests it. Return ONLY valid JSON: {"summary":"1 crisp sentence","newCollections":[{"tempId":"new-1","name":"Short Name","parentRef":null|"existing-id"|"new-tempId","tone":"forest"|"amber"|"terracotta"|"indigo"|"plum"}],"assignments":[{"bookId":"...","targetRef":"existing-id-or-new-tempId","targetPath":"Parent / Child","reason":"6-10 word reason"}]}. Omit items that are already in the best collection.',
            },
            {
              role: 'user',
              content: `Existing collections:\n${existingPrompt || '(none yet)'}\n\nReader instruction: ${String(instruction || 'File each item into the clearest existing or nested collection.').slice(0, 300)}\n\nItems to organize:\n${itemsPrompt}`,
            },
          ],
        }),
      },
      cfg.apiKey,
      26_000,
    );

    const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
    const validTones = new Set(TONES);
    const bookById = new Map(scopeBooks.map((b) => [b.id, b]));
    const colPathById = new Map(collections.map((c) => [c.id, c.path || c.name]));

    const rawNew = Array.isArray(parsed?.newCollections) ? parsed.newCollections : [];
    const newCols = rawNew
      .filter((c) => c && typeof c.name === 'string' && c.name.trim().length > 1 && typeof c.tempId === 'string')
      .slice(0, 8)
      .map((c, idx) => ({
        tempId: String(c.tempId).trim(),
        name: String(c.name).trim(),
        parentRef: c.parentRef ? String(c.parentRef).trim() : null,
        tone: validTones.has(c.tone) ? c.tone : TONES[idx % TONES.length],
      }));
    const newById = new Map(newCols.map((c) => [c.tempId, c]));

    const resolvePath = (ref, depth = 0) => {
      if (!ref || depth > 5) return '';
      if (colPathById.has(ref)) return colPathById.get(ref);
      const nc = newById.get(ref);
      if (!nc) return '';
      if (!nc.parentRef) return nc.name;
      const pPath = resolvePath(nc.parentRef, depth + 1);
      return pPath ? `${pPath} / ${nc.name}` : nc.name;
    };

    const rawAssign = Array.isArray(parsed?.assignments) ? parsed.assignments : [];
    const assignments = rawAssign
      .filter((a) => a && bookById.has(a.bookId) && (validIds.has(a.targetRef) || newById.has(a.targetRef)))
      .filter((a) => bookById.get(a.bookId)?.collectionId !== a.targetRef)
      .map((a) => ({
        bookId: String(a.bookId),
        targetRef: String(a.targetRef),
        targetPath: resolvePath(a.targetRef) || String(a.targetPath || ''),
        reason: String(a.reason || 'Matches topic').trim(),
      }));

    if (assignments.length === 0 && newCols.length === 0 && !parsed?.summary) {
      const fb = buildFallbackLibraryOrganization(body);
      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        ...fb,
      });
    }

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      latencyMs: resp.latencyMs,
      summary: String(
        parsed?.summary ||
          (assignments.length > 0
            ? `Suggested ${assignments.length} move${assignments.length === 1 ? '' : 's'} to keep your library tidy.`
            : 'Your items are already in great collections!'),
      ).trim(),
      newCollections: newCols,
      assignments,
    });
  }

  if (action === 'link-rationale') {
    const { sourceLabel = '', sourceSummary = '', targetLabel = '', targetSummary = '', relation = 'reinforces' } = body;
    if (!cfg.hasKey) {
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: 240,
        note: `${sourceLabel} ${relation.replace(/_/g, ' ')} ${targetLabel} by offering a complementary lens on the same underlying principle.`,
      });
    }
    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          response_format: { type: 'json_object' },
          temperature: 0.5,
          max_tokens: 180,
          messages: [
            {
              role: 'system',
              content:
                'Write ONE crisp, insightful sentence (max 24 words) explaining why Source relates to Target with the given ontology relation. Return ONLY JSON: {"note": "..."}.',
            },
            {
              role: 'user',
              content: `Relation: ${relation}\nSource: ${sourceLabel} (${String(sourceSummary).slice(0, 320)})\nTarget: ${targetLabel} (${String(targetSummary).slice(0, 320)})`,
            },
          ],
        }),
      },
      cfg.apiKey,
      16_000,
    );
    const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      latencyMs: resp.latencyMs,
      note: String(parsed?.note || `${sourceLabel} connects with ${targetLabel}.`).trim(),
    });
  }

  if (action === 'recall-questions') {
    const {
      bookTitle = '',
      chapterTitle = '',
      excerpt = '',
      highlights = [],
      readingMode = 'remember',
      language = 'en-IN',
      excludeQuestions = [],
    } = body;

    const isReflect = readingMode === 'reflect';
    const hasExcludes = Array.isArray(excludeQuestions) && excludeQuestions.length > 0;
    const langHint =
      language === 'hi-IN'
        ? 'Write questions in clear, natural Hindi (or simple Hinglish) matching the passage.'
        : 'Write questions in crisp, warm English.';
    const avoidHint = hasExcludes
      ? `\n\nDo NOT repeat or paraphrase any of these previous questions — ask 3 completely different, fresh questions:\n- ${excludeQuestions.slice(0, 6).join('\n- ')}`
      : '';

    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          response_format: { type: 'json_object' },
          temperature: hasExcludes ? 0.85 : 0.65,
          max_tokens: 950,
          messages: [
            {
              role: 'system',
              content: isReflect
                ? `You are a thoughtful reading companion. Craft 3 warm, open-ended reflection questions grounded in the passage and highlights (NO quiz tone, NO trivia). ${langHint} Return ONLY valid JSON: {"questions":[{"id":"q1","angle":"why","angleLabel":"What Stood Out","question":"..."},{"id":"q2","angle":"apply","angleLabel":"Personal Connection","question":"..."},{"id":"q3","angle":"challenge","angleLabel":"Another View","question":"..."}]}. Keep each question concise (1 sentence).`
                : `You are an expert reading coach. Craft 3 intelligent, thought-provoking recall questions directly grounded in the exact passage and highlights (NOT generic template questions, NOT trivial facts). Cover: (1) "why" = core mechanism/argument, (2) "apply" = real-world example or decision, (3) "challenge" = nuance, edge case, or counterexample. ${langHint} Return ONLY valid JSON: {"questions":[{"id":"q1","angle":"why","angleLabel":"Core Mechanism","question":"..."},{"id":"q2","angle":"apply","angleLabel":"Real-World Use","question":"..."},{"id":"q3","angle":"challenge","angleLabel":"Push Back","question":"..."}]}. Keep each question concise (1 sentence).`,
            },
            {
              role: 'user',
              content: `Book: ${bookTitle}\nChapter: ${chapterTitle}\nUser highlights:\n${(Array.isArray(highlights) ? highlights : []).slice(0, 4).join('\n- ') || '(none yet)'}\n\nPassage:\n${String(excerpt).slice(0, 1800)}${avoidHint}`,
            },
          ],
        }),
      },
      cfg.apiKey,
      24_000,
    );

    const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
    const rawList = Array.isArray(parsed?.questions) ? parsed.questions : [];
    const stamp = Date.now();
    let questions = rawList
      .filter((q) => q && typeof q.question === 'string' && q.question.trim().length > 8)
      .slice(0, 3)
      .map((q, idx) => ({
        id: `q-${stamp}-${idx + 1}`,
        angle: q.angle === 'apply' || q.angle === 'challenge' ? q.angle : 'why',
        angleLabel: String(q.angleLabel || (idx === 0 ? 'Core Mechanism' : idx === 1 ? 'Real-World Use' : 'Push Back')),
        question: String(q.question).trim(),
      }));

    if (questions.length === 0) {
      questions = [
        {
          id: `q-${stamp}-1`,
          angle: 'why',
          angleLabel: isReflect ? 'What Stood Out' : 'Core Mechanism',
          question: `What single idea in “${chapterTitle || bookTitle}” surprised you or shifted how you see the topic?`,
        },
        {
          id: `q-${stamp}-2`,
          angle: 'apply',
          angleLabel: isReflect ? 'Personal Connection' : 'Real-World Use',
          question: `How could you apply one concept from “${bookTitle}” to a real decision or project this week?`,
        },
        {
          id: `q-${stamp}-3`,
          angle: 'challenge',
          angleLabel: isReflect ? 'Another View' : 'Push Back',
          question: `What assumption in “${chapterTitle || bookTitle}” might fail in a different context?`,
        },
      ];
    }

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      endpoint: '/v2/chat/completions',
      latencyMs: resp.latencyMs,
      questions,
    });
  }

  if (action === 'extract-memories') {
    const {
      books = [],
      recalls = [],
      existingMemories = [],
      goal = {},
      languagePreferences = {},
    } = body;

    const shelfContext = (Array.isArray(books) ? books : [])
      .slice(0, 14)
      .map(
        (b) =>
          `- id="${b.id}" | "${b.title}" (${b.author}) | cat=${b.category} | mode=${b.readingMode || 'remember'} | tags=[${(b.tags || []).join(',')}] | highlights=${(b.highlights || []).slice(0, 2).join(' ; ')}`,
      )
      .join('\n');

    const recallContext = (Array.isArray(recalls) ? recalls : [])
      .slice(0, 8)
      .map(
        (r) =>
          `- Book: "${r.bookTitle}" (${r.bookId}) | Takeaway: ${r.memoryCrystal} | User said: ${String(r.transcript || '').slice(0, 180)}${r.userApplicationExample ? ` | Real-life example: ${r.userApplicationExample}` : ''}`,
      )
      .join('\n');

    const existingText = (Array.isArray(existingMemories) ? existingMemories : [])
      .map((m) => `- [${m.category}] ${m.content}`)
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
            temperature: 0.35,
            max_tokens: 700,
            messages: [
              {
                role: 'system',
                content:
                  'You are Mempa’s Personal Memory Architect. Analyze a reader’s shelf, highlights, recalls, personal examples, and reading rhythm to auto-learn 1 to 4 NEW, high-signal, non-duplicate personal memories that will make future coaching, analogies, and recommendations deeply personal. Categories: "goal" (active work/life focus or aspiration), "taste" (reading curiosity/genre/format preference), "style" (preferred explanation tone, language, or habit cadence), "fact" (atomic mental model or personal insight the user values), "tension" (interesting contradiction/debate across two ideas they read). NEVER duplicate existing memories. Return ONLY valid JSON: {"memories": [{"category": "goal"|"taste"|"style"|"fact"|"tension", "content": "crisp 1-sentence memory (max 150 chars)", "evidence": "short citation e.g. Learned from your highlight in ...", "sourceBookId": "exact book id or null", "tags": ["short-tag"], "confidence": 0.75..0.98}]}.',
              },
              {
                role: 'user',
                content: `Daily goal: ${goal.dailyGoalMinutes || 15}m/day, ritual ${goal.ritualTime || '21:00'}, explainLang=${languagePreferences.preferredExplanationLanguage || 'en-IN'}\n\nExisting memories (DO NOT duplicate these):\n${existingText || '(none yet)'}\n\nShelf & highlights:\n${shelfContext || '(empty)'}\n\nRecent recalls & personal examples:\n${recallContext || '(none yet)'}`,
              },
            ],
          }),
        },
        cfg.apiKey,
        22_000,
      );

      const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
      const validBookIds = new Set((Array.isArray(books) ? books : []).map((b) => b.id));
      const existingNorm = new Set(
        (Array.isArray(existingMemories) ? existingMemories : []).map((m) =>
          String(m.content || '').trim().toLowerCase().slice(0, 48),
        ),
      );
      const memories = Array.isArray(parsed?.memories)
        ? parsed.memories
            .filter((m) => m && typeof m.content === 'string' && m.content.trim().length >= 8)
            .filter((m) => !existingNorm.has(m.content.trim().toLowerCase().slice(0, 48)))
            .slice(0, 4)
            .map((m) => ({
              category: VALID_MEMORY_CATEGORIES.has(m.category) ? m.category : 'fact',
              content: m.content.trim().slice(0, 200),
              evidence: String(m.evidence || 'Auto-learned from your recent reading').slice(0, 120),
              ...(m.sourceBookId && validBookIds.has(String(m.sourceBookId))
                ? { sourceBookId: String(m.sourceBookId) }
                : {}),
              tags: Array.isArray(m.tags)
                ? m.tags
                    .map((t) => String(t).toLowerCase().replace(/^#+/, '').replace(/[^a-z0-9\u0900-\u0D7F_-]+/g, '-').slice(0, 24))
                    .filter((t) => t.length >= 2)
                    .slice(0, 3)
                : [],
              confidence: typeof m.confidence === 'number' ? Math.max(0.5, Math.min(0.99, m.confidence)) : 0.85,
            }))
        : [];

      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        memories,
      });
    } catch {
      const fallback = buildFallbackExtractedMemories(body);
      return res.status(200).json({ mode: 'preview', model: 'sarvam-105b', latencyMs: 140, ...fallback });
    }
  }

  if (action === 'ask-memory') {
    const {
      question = '',
      responseLanguage = 'en-IN',
      books = [],
      recalls = [],
      userMemories = [],
    } = body;

    if (!String(question || '').trim()) {
      return res.status(400).json({ error: 'Ask a question about your saved reading or memories.' });
    }

    const langLabel = MEMORY_LANG_LABELS[responseLanguage] || MEMORY_LANG_LABELS['en-IN'];
    const memBlock = (Array.isArray(userMemories) ? userMemories : [])
      .slice(0, 16)
      .map((m) => `- [${m.category}] ${m.content} (${m.evidence || 'Personal memory'})`)
      .join('\n');
    const recallBlock = (Array.isArray(recalls) ? recalls : [])
      .slice(0, 14)
      .map(
        (r) =>
          `- bookId="${r.bookId}" | "${r.bookTitle}" (${r.chapterOrSection || r.chapterTitle}${r.pageNumber ? ` p.${r.pageNumber}` : ''}): Takeaway: ${r.memoryCrystal} | User note: ${String(r.transcript || '').slice(0, 180)}${r.userApplicationExample ? ` | Example: ${r.userApplicationExample}` : ''}`,
      )
      .join('\n');
    const shelfBlock = (Array.isArray(books) ? books : [])
      .slice(0, 18)
      .map(
        (b) =>
          `- bookId="${b.id}" | "${b.title}" by ${b.author} | tags=[${(b.tags || []).join(',')}] | highlights: ${(b.highlights || []).slice(0, 4).join(' ; ')} | notes: ${(b.notes || []).slice(0, 3).join(' ; ')} | quote: ${String(b.coverQuote || '').slice(0, 180)}`,
      )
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
            temperature: 0.3,
            max_tokens: 650,
            messages: [
              {
                role: 'system',
                content:
                  `You are Mempa’s grounded Personal Memory Recall engine. Answer the user’s question STRICTLY using ONLY their saved books, highlights, notes, takeaways, and personal memories provided below. NEVER invent books or facts outside their memory. If nothing in their library addresses the question, set "notFound": true and say so honestly. Write all user-facing text in ${langLabel}. Return ONLY JSON: {"notFound": boolean, "answer": "crisp 2-4 sentence synthesis referencing their exact books/notes", "citations": [{"bookId": "exact bookId", "title": "Book Title", "snippet": "short 1-line supporting quote or note"}], "followUpPrompt": "1 actionable next step or recall prompt"}.`,
              },
              {
                role: 'user',
                content: `Question: ${question}\n\nPersonal Memories:\n${memBlock || '(none)'}\n\nSaved Takeaways & Recalls:\n${recallBlock || '(none)'}\n\nBooks, Highlights & Notes:\n${shelfBlock || '(none)'}`,
              },
            ],
          }),
        },
        cfg.apiKey,
        22_000,
      );

      const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
      const validBookMap = new Map((Array.isArray(books) ? books : []).map((b) => [b.id, b.title]));
      const citations = Array.isArray(parsed?.citations)
        ? parsed.citations
            .filter((c) => c && validBookMap.has(String(c.bookId)))
            .slice(0, 4)
            .map((c) => ({
              bookId: String(c.bookId),
              title: String(c.title || validBookMap.get(String(c.bookId))),
              snippet: String(c.snippet || '').slice(0, 160),
            }))
        : [];

      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        notFound: Boolean(parsed?.notFound),
        answer: String(parsed?.answer || 'I searched your memory but could not form a grounded answer.').trim(),
        citations,
        followUpPrompt: String(parsed?.followUpPrompt || '').trim(),
      });
    } catch {
      const fallback = buildFallbackAskMemory(body);
      return res.status(200).json({ mode: 'preview', model: 'sarvam-105b', latencyMs: 140, ...fallback });
    }
  }

  if (action === 'capture-voice-memory') {
    const { thought = '', books = [] } = body;
    const cleaned = String(thought || '').trim();
    if (!cleaned) {
      return res.status(400).json({ error: 'Share or speak a thought to save into Memory.' });
    }

    const shelfList = (Array.isArray(books) ? books : [])
      .slice(0, 14)
      .map((b) => `- id="${b.id}" | "${b.title}" (${b.category})`)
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
            temperature: 0.3,
            max_tokens: 300,
            messages: [
              {
                role: 'system',
                content:
                  'Distill a user’s spoken or typed thought (in English, Hindi, Hinglish, or any Indian language) into ONE crisp, durable Personal Memory entry. Choose category: "goal" (personal/work goal or project), "taste" (reading preference/topic interest), "style" (how they like to read/learn), "fact" (mental model, life rule, or insight), or "tension" (question/debate). Link to the most relevant book id from their shelf if clearly related, else null. Return ONLY JSON: {"category": "goal"|"taste"|"style"|"fact"|"tension", "content": "crisp 1-sentence memory preserving their meaning", "sourceBookId": "book id or null", "tags": ["short-tag"]}.',
              },
              {
                role: 'user',
                content: `User thought: ${cleaned}\n\nBooks on shelf:\n${shelfList || '(none)'}`,
              },
            ],
          }),
        },
        cfg.apiKey,
        16_000,
      );

      const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
      const validIds = new Set((Array.isArray(books) ? books : []).map((b) => b.id));
      const matchedBook =
        parsed?.sourceBookId && validIds.has(String(parsed.sourceBookId))
          ? books.find((b) => b.id === String(parsed.sourceBookId))
          : null;

      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        memory: {
          category: VALID_MEMORY_CATEGORIES.has(parsed?.category) ? parsed.category : 'fact',
          content: String(parsed?.content || cleaned).trim().slice(0, 220),
          evidence: matchedBook
            ? `Captured by you · linked to ${matchedBook.title}`
            : 'Captured directly into your Memory',
          ...(matchedBook ? { sourceBookId: matchedBook.id } : {}),
          tags: Array.isArray(parsed?.tags)
            ? parsed.tags
                .map((t) => String(t).toLowerCase().replace(/^#+/, '').replace(/[^a-z0-9\u0900-\u0D7F_-]+/g, '-').slice(0, 24))
                .filter((t) => t.length >= 2)
                .slice(0, 3)
            : [],
          confidence: 1.0,
        },
      });
    } catch {
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: 100,
        memory: {
          category: 'fact',
          content: cleaned.slice(0, 220),
          evidence: 'Captured directly into your Memory',
          tags: ['personal-note'],
          confidence: 1.0,
        },
      });
    }
  }

  if (action === 'backlog-rescue') {
    const { items = [], availableMinutes = 15, dailyGoalMinutes = 15, targetBooks = 24, memoryContext = '' } = body;
    const unread = (Array.isArray(items) ? items : []).filter((b) => !b.finished);
    if (unread.length === 0) {
      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: 10,
        summary: 'Every item on your shelf is finished! Add a new book or article to keep reading.',
        picks: [],
      });
    }

    const catalogText = unread
      .slice(0, 24)
      .map(
        (b) =>
          `- id="${b.id}" | "${b.title}" by ${b.author} | format=${b.format || b.sourceKind} | category=${b.category} | progress=${b.progressPct}% | estLeft=${b.minutesLeft}m | mode=${b.readingMode || 'remember'}${b.dueForRecall ? ' | DUE_FOR_RECALL' : ''}`,
      )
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
            temperature: 0.4,
            max_tokens: 480,
            messages: [
              {
                role: 'system',
                content:
                  'You are a thoughtful reading coach helping a reader pick what to read next from their backlog. Rank up to 3 unread/in-progress items based on available time, momentum, reading goals, and topic diversity. Return ONLY JSON: {"summary": "1 crisp encouraging sentence", "picks": [{"bookId": "<exact id>", "fitTag": "2-3 word badge like Quick 5m Read | Momentum Pick | Deep Focus", "reason": "1 concise sentence explaining why now"}]}.',
              },
              {
                role: 'user',
                content: `Time available right now: ${availableMinutes} minutes\nDaily goal: ${dailyGoalMinutes} min/day · Yearly target: ${targetBooks} books${memoryContext ? `\nReader personal memory & goals:\n${String(memoryContext).slice(0, 500)}` : ''}\n\nUnread / in-progress items:\n${catalogText}`,
              },
            ],
          }),
        },
        cfg.apiKey,
        18_000,
      );

      const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
      const validIds = new Set(unread.map((u) => u.id));
      const picks = Array.isArray(parsed?.picks)
        ? parsed.picks
            .filter((p) => p && validIds.has(String(p.bookId)))
            .slice(0, 3)
            .map((p) => ({
              bookId: String(p.bookId),
              fitTag: String(p.fitTag || `Fits ${availableMinutes}m`).slice(0, 26),
              reason: String(p.reason || 'Strong match for your current reading window.').slice(0, 180),
            }))
        : [];

      if (picks.length === 0) {
        const fallback = buildFallbackBacklogRescue(body);
        return res.status(200).json({ mode: 'live', model: 'sarvam-105b', latencyMs: resp.latencyMs, ...fallback });
      }

      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        summary: String(parsed?.summary || `Top picks for your ${availableMinutes}-minute window.`).slice(0, 180),
        picks,
      });
    } catch {
      const fallback = buildFallbackBacklogRescue(body);
      return res.status(200).json({ mode: 'preview', model: 'sarvam-105b', latencyMs: 120, ...fallback });
    }
  }

  if (action === 'curiosity-hook') {
    const { bookTitle = '', chapterTitle = '', unreadExcerpt = '', memoryContext = '' } = body;
    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          response_format: { type: 'json_object' },
          temperature: 0.7,
          max_tokens: 180,
          messages: [
            {
              role: 'system',
              content:
                'You write irresistible 1-sentence Curiosity Pull reading reminders (under 140 characters). Spark genuine intrigue from the upcoming chapter WITHOUT spoiling the answer. When reader memory/goals are provided, angle the intrigue toward what they care about. Return ONLY JSON: {"hook": "your intriguing question?"}.',
            },
            {
              role: 'user',
              content: `Book: ${bookTitle}\nChapter: ${chapterTitle}${memoryContext ? `\nReader memory:\n${String(memoryContext).slice(0, 360)}` : ''}\nExcerpt:\n${String(unreadExcerpt).slice(0, 900)}`,
            },
          ],
        }),
      },
      cfg.apiKey,
      18_000,
    );

    const parsedHook = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
    const hook =
      parsedHook?.hook ||
      resp.data?.choices?.[0]?.message?.content?.trim() ||
      `What idea in ${bookTitle} might challenge how you make decisions tomorrow?`;
    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      endpoint: '/v2/chat/completions',
      latencyMs: resp.latencyMs,
      hook: hook.replace(/^["'“”]+|["'“”]+$/g, ''),
    });
  }

  // cross-book-sparks
  const booksSummary = Array.isArray(body.books)
    ? body.books
        .map(
          (b) =>
            `Book: ${b.title} (${b.author})\nHighlights: ${(b.highlights || []).slice(0, 3).join(' ; ')}\nExcerpt: ${String(b.excerpt || '').slice(0, 260)}`,
        )
        .join('\n\n')
    : '';

  const resp = await sarvamFetchJson(
    `${cfg.baseUrl}/v2/chat/completions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'sarvam-105b',
        reasoning_effort: 'none',
        response_format: { type: 'json_object' },
        temperature: 0.6,
        max_tokens: 650,
        messages: [
          {
            role: 'system',
            content:
              'You are Mempa’s cross-book memory synthesizer. Find 2 surprising connections (1 creative tension and 1 deep echo) across the user’s books so ideas form a lasting mental lattice. Return ONLY JSON: {"sparks": [{"id": "s1", "type": "tension"|"echo", "books": ["Book A", "Book B"], "headline": "max 8 words", "insight": "2 crisp sentences", "appliedPrompt": "1 practical reflection question"}]}.',
          },
          { role: 'user', content: booksSummary.slice(0, 3600) },
        ],
      }),
    },
    cfg.apiKey,
    22_000,
  );

  const parsed = extractJsonObject(resp.data?.choices?.[0]?.message?.content);
  return res.status(200).json({
    mode: 'live',
    model: 'sarvam-105b',
    endpoint: '/v2/chat/completions',
    latencyMs: resp.latencyMs,
    sparks: Array.isArray(parsed?.sparks) ? parsed.sparks : [],
  });
}
