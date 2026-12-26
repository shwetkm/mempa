import type {
  AccountabilityCheckInRecord,
  Book,
  CoachPreferences,
  CommitmentCadence,
  CommitmentScopeType,
  DailyLogEntry,
  HiddenAgentSignals,
  LanguagePreferences,
  PersonalMemoryFacet,
  ReadingCommitment,
  ReadingGoal,
  ReadingSessionRecord,
  StructuredMemoryItem,
  UserMemory,
} from '../types/mempa';
import { getReadingStatus } from './coach';

export type ObservedReadingPattern = {
  id: string;
  kind: 'finish_driver' | 'drop_off_risk' | 'rhythm' | 'obstacle';
  label: string;
  detail: string;
  evidence: string;
};

export type PersonalMemoryEntry = {
  id: string;
  facet: PersonalMemoryFacet;
  content: string;
  sourceLabel: string;
  editable: boolean;
  persistedId?: string;
  updatedAt: string;
};

const PRIORITY_RE =
  /\b(goal|goals|priorit|focus|focusing|this month|this week|building|shipping|project|learn|master|improve|want to|trying to|career|startup|work on)\b/i;

const PATTERN_RE =
  /\b(finish|complete|drop|stall|abandon|distract|busy|evening|morning|night|weekend|weekday|tired|energy|minute|min|short|long|pdf|obstacle|skip|miss|consistent|habit|rhythm|tab|overwhelm)\b/i;

const WORKING_STYLE_RE =
  /\b(background|prefer|style|tone|explain|hinglish|hindi|english|kannada|tamil|voice|split|part|chunk|summary|concise|deep|technical|practical|gentle|guilt|reminder|check-in|coach)\b/i;

const SOURCE_KIND_LABELS: Record<string, string> = {
  book: 'books',
  'bilingual-classic': 'bilingual classics',
  'web-article': 'web articles',
  'scanned-page': 'scanned pages',
  pdf: 'PDFs',
  'research-paper': 'research papers',
  newsletter: 'newsletters',
  article: 'articles',
};

function formatSourceKindLabel(raw?: string): string {
  if (!raw) return '';
  const key = raw.trim().toLowerCase();
  if (SOURCE_KIND_LABELS[key]) return SOURCE_KIND_LABELS[key];
  return raw.replace(/[-_]+/g, ' ').trim();
}

export function inferPersonalMemoryFacet(
  text: string,
  userMemCategory?: UserMemory['category'],
): PersonalMemoryFacet {
  if (userMemCategory === 'goal') return 'priority';
  if (userMemCategory === 'tension') return 'pattern';
  if (userMemCategory === 'style' || userMemCategory === 'taste') {
    if (PATTERN_RE.test(text) && !WORKING_STYLE_RE.test(text)) return 'pattern';
    return 'working_style';
  }
  if (PRIORITY_RE.test(text)) return 'priority';
  if (PATTERN_RE.test(text)) return 'pattern';
  if (WORKING_STYLE_RE.test(text)) return 'working_style';
  return 'working_style';
}

/**
 * Computes 100% honest, evidence-backed behavioral patterns about WHEN this user finishes
 * vs. drops/stalls on books & articles — strictly from real activity (never fabricated).
 */
export function computeObservedReadingPatterns(params: {
  books: Book[];
  readingSessions?: ReadingSessionRecord[];
  commitments?: ReadingCommitment[];
  checkIns?: AccountabilityCheckInRecord[];
  dailyLog?: Record<string, DailyLogEntry>;
  goal: ReadingGoal;
}): ObservedReadingPattern[] {
  const { books, readingSessions = [], commitments = [], checkIns = [], dailyLog = {}, goal } = params;
  const activeBooks = books.filter((b) => !b.archived);
  const out: ObservedReadingPattern[] = [];

  if (activeBooks.length === 0) return out;

  // 1. Finished / strong momentum vs. untouched / stalled items
  const finishedOrStrong = activeBooks.filter((b) => b.finished || b.progressPct >= 50);
  const stalledOrUntouched = activeBooks.filter((b) => !b.finished && b.progressPct > 0 && b.progressPct < 25);
  const untouched = activeBooks.filter((b) => !b.finished && b.progressPct === 0);

  if (finishedOrStrong.length > 0) {
    const splitStrong = finishedOrStrong.filter((b) => (b.chapters || []).length >= 2).length;
    const avgMinStrong = Math.round(
      finishedOrStrong.reduce((s, b) => s + Math.max(5, b.minutesLeft || 12), 0) / finishedOrStrong.length,
    );
    const strongFormats = Array.from(
      new Set(finishedOrStrong.map((b) => formatSourceKindLabel(b.sourceKind || b.category)).filter(Boolean)),
    ).slice(0, 2);

    out.push({
      id: 'obs-finish-driver',
      kind: 'finish_driver',
      label: 'What helps you make progress',
      detail:
        splitStrong >= Math.ceil(finishedOrStrong.length / 2)
          ? `You make strongest progress when content is broken into bite-sized chapters or parts (${splitStrong} of ${finishedOrStrong.length} active/finished reads).`
          : `You build momentum most reliably on ${strongFormats.join(' & ') || 'focused reads'} around ~${Math.min(25, Math.max(8, avgMinStrong))} minutes.`,
      evidence: `${finishedOrStrong.length} read${finishedOrStrong.length === 1 ? '' : 's'} at 50%+ or done`,
    });
  }

  if (stalledOrUntouched.length > 0 || untouched.length >= 3) {
    const heavyStalled = [...stalledOrUntouched, ...untouched].filter(
      (b) => (b.minutesLeft || 0) >= 20 || Boolean(b.pdfStorageKey) || b.sourceType === 'textbook_pdf',
    );
    out.push({
      id: 'obs-dropoff-risk',
      kind: 'drop_off_risk',
      label: 'Where reads tend to stall',
      detail:
        heavyStalled.length > 0
          ? `${heavyStalled.length} longer item${heavyStalled.length === 1 ? '' : 's'} (20m+ or full PDFs) are sitting untouched or stalled early — splitting them into 5–10m parts helps you start.`
          : `${stalledOrUntouched.length + untouched.length} saved items haven’t built momentum yet — ask Mempa to pick just 1–2 that match your current priorities and park the rest.`,
      evidence: `${stalledOrUntouched.length} stalled · ${untouched.length} unstarted`,
    });
  }

  // 2. Real session rhythm (time-of-day + duration from real sessions or commitments)
  const completedSessions = readingSessions.filter((s) => s.durationSeconds >= 60);
  const activeCommitments = commitments.filter((c) => c.status === 'active');

  if (completedSessions.length >= 2) {
    const bucketCounts: Record<string, number> = { Morning: 0, Afternoon: 0, Evening: 0, Night: 0 };
    let totalMin = 0;
    for (const s of completedSessions.slice(0, 30)) {
      totalMin += s.durationSeconds / 60;
      const hr = new Date(s.startedAt).getHours();
      if (hr >= 5 && hr < 12) bucketCounts.Morning += 1;
      else if (hr >= 12 && hr < 17) bucketCounts.Afternoon += 1;
      else if (hr >= 17 && hr < 22) bucketCounts.Evening += 1;
      else bucketCounts.Night += 1;
    }
    const topBucket = Object.entries(bucketCounts).sort((a, b) => b[1] - a[1])[0];
    const avgSessionMin = Math.max(5, Math.round(totalMin / completedSessions.length));
    out.push({
      id: 'obs-rhythm',
      kind: 'rhythm',
      label: 'Your natural reading window',
      detail: `Most completed sessions happen in the ${topBucket[0].toLowerCase()}, averaging ~${avgSessionMin} minutes per sitting.`,
      evidence: `Observed across ${completedSessions.length} sessions`,
    });
  } else if (activeCommitments.length > 0) {
    const win = activeCommitments[0].preferredTimeWindow || 'Evening';
    const mins = activeCommitments[0].targetMinutesPerSession || goal.dailyGoalMinutes || 15;
    out.push({
      id: 'obs-rhythm-plan',
      kind: 'rhythm',
      label: 'Your planned reading window',
      detail: `You set ${mins}-minute sessions around ${win}. Mempa will calibrate this automatically as you complete sessions.`,
      evidence: `${activeCommitments.length} active plan${activeCommitments.length === 1 ? '' : 's'}`,
    });
  } else {
    const recentActiveDays = Object.values(dailyLog).filter((d) => (d.minutes || 0) >= 2).length;
    out.push({
      id: 'obs-rhythm-goal',
      kind: 'rhythm',
      label: 'Daily pace',
      detail:
        recentActiveDays > 0
          ? `Your daily goal is ${goal.dailyGoalMinutes} min (${recentActiveDays} active day${recentActiveDays === 1 ? '' : 's'} logged so far).`
          : `Daily intention is ${goal.dailyGoalMinutes} min. Complete 2–3 sessions and Mempa will learn your best time of day automatically.`,
      evidence: 'Reading goal',
    });
  }

  // 3. Real logged obstacles (from commitments & check-ins)
  const obstacleSet = new Set<string>();
  for (const c of commitments) {
    if (c.obstacle && c.obstacle.trim()) obstacleSet.add(c.obstacle.trim());
  }
  for (const ci of checkIns) {
    if (ci.resolution === 'logged_obstacle' && ci.userNote?.trim()) {
      obstacleSet.add(ci.userNote.trim());
    }
  }
  if (obstacleSet.size > 0) {
    const list = Array.from(obstacleSet).slice(0, 3);
    out.push({
      id: 'obs-obstacles',
      kind: 'obstacle',
      label: 'Known blockers to watch for',
      detail: list.join(' · '),
      evidence: 'Logged in your plans & check-ins',
    });
  }

  return out;
}

/**
 * Splits persisted personalization memories cleanly into Mempa's 3 human pillars:
 * 1. Current Priorities & Goals
 * 2. Reading Patterns & Blockers (when you finish vs drop off)
 * 3. Ways of Working & Preferences
 */
export function buildPersonalizationProfile(params: {
  structuredMemories: StructuredMemoryItem[];
  userMemories: UserMemory[];
  books: Book[];
  readingSessions?: ReadingSessionRecord[];
  commitments?: ReadingCommitment[];
  checkIns?: AccountabilityCheckInRecord[];
  dailyLog?: Record<string, DailyLogEntry>;
  goal: ReadingGoal;
  coachPreferences?: CoachPreferences;
  languagePreferences?: LanguagePreferences;
}) {
  const {
    structuredMemories,
    userMemories,
    books,
    readingSessions,
    commitments,
    checkIns,
    dailyLog,
    goal,
  } = params;

  const priorities: PersonalMemoryEntry[] = [];
  const patterns: PersonalMemoryEntry[] = [];
  const workingStyles: PersonalMemoryEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (entry: PersonalMemoryEntry) => {
    const key = entry.content.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 56);
    if (!key || seen.has(key)) return;
    seen.add(key);
    if (entry.facet === 'priority') priorities.push(entry);
    else if (entry.facet === 'pattern') patterns.push(entry);
    else workingStyles.push(entry);
  };

  // 1. User-persisted StructuredMemoryItems (only personalization/preference/priority/pattern items, not raw book highlights)
  for (const sm of structuredMemories) {
    // Skip items that are purely factual book summaries unless explicitly tagged with a profileFacet
    if (!sm.profileFacet && sm.category === 'learned' && sm.sourceBookId) continue;
    const facet = sm.profileFacet || inferPersonalMemoryFacet(sm.content);
    pushEntry({
      id: sm.id,
      persistedId: sm.id,
      facet,
      content: sm.content,
      sourceLabel:
        sm.origin === 'user_said'
          ? 'You told Mempa'
          : sm.origin === 'observed_activity'
            ? 'Observed from reading'
            : 'Learned by Mempa',
      editable: true,
      updatedAt: sm.updatedAt || sm.createdAt,
    });
  }

  // 2. Legacy UserMemory items (goal -> priority, habit -> pattern, preference/interest -> working_style)
  // Skip pure book-idea intellectual tensions (e.g., Kahneman vs Taleb) so this page stays strictly about YOU.
  for (const um of userMemories) {
    if (um.category === 'tension' && um.sourceBookId && !PATTERN_RE.test(um.content)) continue;
    const facet = inferPersonalMemoryFacet(um.content, um.category);
    pushEntry({
      id: `um-${um.id}`,
      facet,
      content: um.content,
      sourceLabel:
        um.provenanceType === 'explicit'
          ? 'You told Mempa'
          : um.provenanceType === 'observed'
            ? 'Observed from reading'
            : 'Learned by Mempa',
      editable: false,
      updatedAt: um.updatedAt || um.createdAt,
    });
  }

  const observedPatterns = computeObservedReadingPatterns({
    books,
    readingSessions,
    commitments,
    checkIns,
    dailyLog,
    goal,
  });

  return {
    priorities,
    patterns,
    workingStyles,
    observedPatterns,
  };
}

export type PersonalizationProfile = ReturnType<typeof buildPersonalizationProfile>;

const STOPWORDS = new Set([
  'about', 'after', 'again', 'against', 'also', 'always', 'around', 'because', 'before',
  'being', 'better', 'between', 'book', 'books', 'build', 'building', 'could', 'current',
  'currently', 'daily', 'doing', 'every', 'finish', 'finishing', 'focus', 'focusing',
  'from', 'goal', 'goals', 'have', 'having', 'help', 'ideas', 'into', 'item', 'items',
  'just', 'keep', 'learn', 'learning', 'like', 'long', 'make', 'making', 'material',
  'mempa', 'month', 'more', 'most', 'much', 'need', 'next', 'only', 'other', 'over',
  'part', 'parts', 'prefer', 'priorit', 'prioritizing', 'priority', 'read', 'reading',
  'reads', 'really', 'right', 'sharper', 'should', 'some', 'stay', 'still', 'that',
  'their', 'them', 'then', 'there', 'these', 'they', 'thing', 'things', 'this', 'time',
  'today', 'trying', 'user', 'very', 'want', 'week', 'what', 'when', 'where', 'which',
  'while', 'with', 'work', 'working', 'would', 'your',
]);

function extractKeywords(text: string): string[] {
  const raw = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u0d7f\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
  const out = new Set<string>();
  for (const w of raw) {
    out.add(w);
    // Light stem matching (e.g., agents -> agent, decisions -> decision, systems -> system)
    if (w.length >= 5 && w.endsWith('s')) out.add(w.slice(0, -1));
    if (w.length >= 6 && w.endsWith('ing')) out.add(w.slice(0, -3));
  }
  return Array.from(out);
}

function truncateInline(text: string, maxLen = 68): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1).trim()}…`;
}

export type BookPriorityAssessment = {
  score: number;
  matchedPriority: string | null;
  matchedKeywords: string[];
  isLongUnsplit: boolean;
  hasLongDropOffPattern: boolean;
  isLateNightConflict: boolean;
  recommendedParts: number;
  minutesPerPart: number;
};

/**
 * Evaluates a single book/article against the user's Personalization Memory:
 * - Priority alignment (does it serve a current goal/priority?)
 * - Drop-off risk (is it a long unsplit item when the user stalls on long items?)
 * - Time-of-day friction (is it late evening when the user drops dense reads?)
 */
export function assessBookWithPersonalization(
  book: Book,
  profile: PersonalizationProfile,
  nowHour: number = new Date().getHours(),
): BookPriorityAssessment {
  const bookCorpus = [
    book.title,
    book.author,
    book.category,
    ...(book.tags || []),
    book.coverQuote || '',
    book.curiosityHook || '',
    book.chapterTitle || '',
  ]
    .join(' ')
    .toLowerCase();
  const bookKeywords = new Set(extractKeywords(bookCorpus));

  let bestScore = 0;
  let matchedPriority: string | null = null;
  let matchedKeywords: string[] = [];

  for (const p of profile.priorities) {
    const pKeys = extractKeywords(p.content);
    if (pKeys.length === 0) continue;
    const hits: string[] = [];
    for (const k of pKeys) {
      if (bookKeywords.has(k) || (k.length >= 4 && bookCorpus.includes(k))) {
        hits.push(k);
      }
    }
    const uniqueHits = Array.from(new Set(hits));
    // Require at least 1 strong keyword hit; title/category hits count extra
    let score = uniqueHits.length * 2;
    const titleCat = `${book.title} ${book.category || ''}`.toLowerCase();
    for (const k of uniqueHits) {
      if (titleCat.includes(k)) score += 2;
    }
    if (score > bestScore && uniqueHits.length >= 1) {
      bestScore = score;
      matchedPriority = p.content;
      matchedKeywords = uniqueHits.slice(0, 3);
    }
  }

  const patternCorpus = [
    ...profile.patterns.map((p) => p.content),
    ...profile.observedPatterns.map((o) => `${o.label} ${o.detail}`),
    ...profile.workingStyles.map((w) => w.content),
  ]
    .join(' ')
    .toLowerCase();

  const hasLongDropOffPattern =
    /\b(stall|drop|long|pdf|unsplit|split|chunk|part|bite-sized|shorter|short|5-min|5 min|10-min|10 min)\b/.test(
      patternCorpus,
    );

  const isNightBlocker =
    /\b(night|after 9|9 pm|9pm|late work|low energy|tired|evening.*drop|drop.*night)\b/.test(
      patternCorpus,
    );

  const estimatedMinutes = Math.max(
    book.minutesLeft || 0,
    (book.chapters || []).reduce((s, c) => s + (c.completed ? 0 : c.minutes || 6), 0),
  );
  const isLongUnsplit =
    !book.finished &&
    (book.chapters || []).length <= 1 &&
    (estimatedMinutes >= 18 || Boolean(book.pdfStorageKey) || book.sourceType === 'textbook_pdf');

  const isLateNightConflict =
    isNightBlocker && nowHour >= 20 && (estimatedMinutes >= 18 || Boolean(book.pdfStorageKey));

  const targetPartLen = /\b(5-min|5 min|5m)\b/.test(patternCorpus) ? 5 : 7;
  const recommendedParts = Math.min(6, Math.max(2, Math.round(Math.max(15, estimatedMinutes) / targetPartLen)));
  const minutesPerPart = Math.max(4, Math.min(10, Math.round(Math.max(12, estimatedMinutes) / recommendedParts)));

  return {
    score: bestScore,
    matchedPriority,
    matchedKeywords,
    isLongUnsplit,
    hasLongDropOffPattern,
    isLateNightConflict,
    recommendedParts,
    minutesPerPart,
  };
}

export type PersonalizedTodayFocus = {
  primaryBook: Book | null;
  whyToday: string | null;
  whyTone: 'priority' | 'pattern' | 'commitment' | null;
  splitOffer: {
    bookId: string;
    recommendedParts: number;
    minutesPerPart: number;
    label: string;
  } | null;
  nextUpBook: Book | null;
  nextUpReason: string | null;
};

/**
 * Selects Today's reading focus and subtle 1-line "Why this today" guidance using
 * active commitments first, then Current Priorities & Finish-vs-Drop-Off patterns.
 */
export function selectPersonalizedTodayFocus(params: {
  activeLibrary: Book[];
  primaryCommitmentBook: Book | null;
  profile: PersonalizationProfile;
  nowHour?: number;
}): PersonalizedTodayFocus {
  const { activeLibrary, primaryCommitmentBook, profile, nowHour = new Date().getHours() } = params;
  const unreadPool = activeLibrary.filter((b) => getReadingStatus(b) !== 'finished' && !b.archived);

  if (unreadPool.length === 0) {
    return {
      primaryBook: null,
      whyToday: null,
      whyTone: null,
      splitOffer: null,
      nextUpBook: null,
      nextUpReason: null,
    };
  }

  const assessments = new Map<string, BookPriorityAssessment>();
  for (const b of unreadPool) {
    assessments.set(b.id, assessBookWithPersonalization(b, profile, nowHour));
  }

  // Pick primary book: explicit active commitment always wins, otherwise score by priority + momentum + night-fit
  let primaryBook: Book | null = primaryCommitmentBook;
  let whyToday: string | null = null;
  let whyTone: PersonalizedTodayFocus['whyTone'] = null;

  if (primaryBook) {
    const a = assessments.get(primaryBook.id);
    if (a?.matchedPriority) {
      whyToday = `Matches your priority: “${truncateInline(a.matchedPriority, 74)}”`;
      whyTone = 'priority';
    } else if (a?.isLateNightConflict) {
      whyToday = `It’s late evening — aim for just a calm 5-minute start tonight.`;
      whyTone = 'pattern';
    } else if (a?.isLongUnsplit && a.hasLongDropOffPattern) {
      whyToday = `Long unsplit reads tend to stall for you — splitting this into quick parts makes starting effortless.`;
      whyTone = 'pattern';
    }
  } else {
    const ranked = [...unreadPool].sort((a, b) => {
      const aa = assessments.get(a.id)!;
      const ba = assessments.get(b.id)!;
      const aTotal =
        aa.score * 3 +
        (getReadingStatus(a) === 'reading' ? 4 : 0) +
        (a.progressPct >= 25 && a.progressPct < 95 ? 2 : 0) -
        (aa.isLateNightConflict ? 5 : 0) -
        (aa.isLongUnsplit && aa.hasLongDropOffPattern ? 2 : 0);
      const bTotal =
        ba.score * 3 +
        (getReadingStatus(b) === 'reading' ? 4 : 0) +
        (b.progressPct >= 25 && b.progressPct < 95 ? 2 : 0) -
        (ba.isLateNightConflict ? 5 : 0) -
        (ba.isLongUnsplit && ba.hasLongDropOffPattern ? 2 : 0);
      if (bTotal !== aTotal) return bTotal - aTotal;
      return Date.parse(b.lastOpenedAt || '') - Date.parse(a.lastOpenedAt || '');
    });

    primaryBook = ranked[0] || null;
    if (primaryBook) {
      const a = assessments.get(primaryBook.id)!;
      if (a.matchedPriority) {
        whyToday = `Picked for your priority: “${truncateInline(a.matchedPriority, 74)}”`;
        whyTone = 'priority';
      } else if (a.isLateNightConflict) {
        whyToday = `Late evening — try just 5 quiet minutes or switch to a lighter read.`;
        whyTone = 'pattern';
      } else if (
        primaryBook.minutesLeft <= 15 &&
        profile.observedPatterns.some((o) => o.kind === 'finish_driver')
      ) {
        whyToday = `Quick ~${Math.max(5, primaryBook.minutesLeft || 8)} min read — right in the length you finish most reliably.`;
        whyTone = 'pattern';
      }
    }
  }

  // Offer a 1-click split when the hero read is long & unsplit AND the user's memory shows long-item drop-off
  const primaryAssessment = primaryBook ? assessments.get(primaryBook.id) : null;
  const splitOffer =
    primaryBook &&
    primaryAssessment &&
    primaryAssessment.isLongUnsplit &&
    primaryAssessment.hasLongDropOffPattern
      ? {
          bookId: primaryBook.id,
          recommendedParts: primaryAssessment.recommendedParts,
          minutesPerPart: primaryAssessment.minutesPerPart,
          label: `Split into ${primaryAssessment.recommendedParts} × ~${primaryAssessment.minutesPerPart}m parts`,
        }
      : null;

  // Next up book: highest priority-aligned unread item other than primary
  const remaining = unreadPool
    .filter((b) => b.id !== primaryBook?.id)
    .sort((a, b) => {
      const aa = assessments.get(a.id)!;
      const ba = assessments.get(b.id)!;
      if (ba.score !== aa.score) return ba.score - aa.score;
      return (b.progressPct || 0) - (a.progressPct || 0);
    });
  const nextUpBook = remaining[0] || null;
  const nextAssessment = nextUpBook ? assessments.get(nextUpBook.id) : null;
  const nextUpReason = nextAssessment?.matchedPriority
    ? `Aligns with: “${truncateInline(nextAssessment.matchedPriority, 58)}”`
    : null;

  return {
    primaryBook,
    whyToday,
    whyTone,
    splitOffer,
    nextUpBook,
    nextUpReason,
  };
}

export type SmartCommitmentDefaults = {
  targetMinutes: number;
  cadence: CommitmentCadence;
  preferredTimeWindow: string;
  obstacle: string;
  scopeType: CommitmentScopeType;
  shouldOfferSplit: boolean;
  recommendedParts: number;
  minutesPerPart: number;
  priorityAlignment: 'aligned' | 'off_priority' | 'neutral';
  matchedPriority: string | null;
  memoryHint: string | null;
  spokenOpeningPrompt: string;
};

/**
 * Pre-fills realistic commitment settings (session length, time window, likely blocker, split offer,
 * and personalized voice onboarding question) directly from the user's Personalization Memory & real sessions.
 */
export function computeSmartCommitmentDefaults(params: {
  book: Book;
  profile: PersonalizationProfile;
  readingSessions?: ReadingSessionRecord[];
  commitments?: ReadingCommitment[];
  goal: ReadingGoal;
}): SmartCommitmentDefaults {
  const { book, profile, readingSessions = [], commitments = [], goal } = params;
  const assessment = assessBookWithPersonalization(book, profile);

  const combinedText = [
    ...profile.patterns.map((p) => p.content),
    ...profile.workingStyles.map((w) => w.content),
    ...profile.observedPatterns.map((o) => `${o.label} ${o.detail}`),
  ]
    .join(' ')
    .toLowerCase();

  // 1. Session length: observed session avg -> stated preference -> daily goal (snapped to allowed chips)
  const SNAP_MINS = [10, 15, 20, 30, 45];
  const snapMin = (m: number) =>
    SNAP_MINS.reduce((best, curr) => (Math.abs(curr - m) < Math.abs(best - m) ? curr : best), 15);

  let rawMin = goal.dailyGoalMinutes || 15;
  const completedSessions = readingSessions.filter((s) => s.durationSeconds >= 60);
  if (completedSessions.length >= 2) {
    const avg =
      completedSessions.slice(0, 20).reduce((s, x) => s + x.durationSeconds / 60, 0) /
      Math.min(20, completedSessions.length);
    rawMin = avg;
  } else {
    const explicitMinMatch = combinedText.match(/\b(5|10|12|15|20|25|30)\s*(?:-|\s)?(?:min|minute)/);
    if (explicitMinMatch) rawMin = Number(explicitMinMatch[1]);
  }
  const targetMinutes = snapMin(rawMin);

  // 2. Time window: explicit user working-style preference FIRST -> observed sessions -> inferred patterns -> Evening default
  const explicitWorkingText = profile.workingStyles
    .filter((w) => w.sourceLabel === 'You told Mempa')
    .map((w) => w.content)
    .join(' ')
    .toLowerCase();

  const detectWindow = (txt: string): string | null => {
    if (/\bmorning\b/.test(txt)) return 'Morning (8:00 AM)';
    if (/\bafternoon\b/.test(txt)) return 'Afternoon';
    if (/\bbefore bed\b|\bbedtime\b/.test(txt)) return 'Before bed';
    if (/\bevening\b/.test(txt)) return 'Evening (8:30 PM)';
    return null;
  };

  let preferredTimeWindow = detectWindow(explicitWorkingText) || 'Evening (8:30 PM)';
  if (!detectWindow(explicitWorkingText)) {
    if (completedSessions.length >= 2) {
      const buckets: Record<string, number> = {
        'Morning (8:00 AM)': 0,
        Afternoon: 0,
        'Evening (8:30 PM)': 0,
        'Before bed': 0,
      };
      for (const s of completedSessions.slice(0, 20)) {
        const hr = new Date(s.startedAt).getHours();
        if (hr >= 5 && hr < 12) buckets['Morning (8:00 AM)'] += 1;
        else if (hr >= 12 && hr < 17) buckets.Afternoon += 1;
        else if (hr >= 17 && hr < 21) buckets['Evening (8:30 PM)'] += 1;
        else buckets['Before bed'] += 1;
      }
      preferredTimeWindow = Object.entries(buckets).sort((a, b) => b[1] - a[1])[0][0];
    } else {
      preferredTimeWindow = detectWindow(combinedText) || 'Evening (8:30 PM)';
    }
  }

  // 3. Obstacle pre-selection from known blockers / patterns
  let obstacle = 'Late work evenings';
  if (/\b(night|after 9|9 pm|low energy|tired)\b/.test(combinedText)) {
    obstacle = 'Low energy at night';
  } else if (/\b(dense|technical|pdf|heavy)\b/.test(combinedText)) {
    obstacle = 'Dense technical sections';
  } else if (/\b(tab|tabs|distract|overwhelm)\b/.test(combinedText)) {
    obstacle = 'Too many tabs open';
  } else {
    const loggedObs = commitments.find((c) => c.obstacle)?.obstacle;
    if (loggedObs) obstacle = loggedObs;
  }

  // 4. Cadence
  const cadence: CommitmentCadence =
    /\bweekend\b/.test(combinedText) && !/\bweekday|daily\b/.test(combinedText)
      ? 'weekends'
      : /\bweekday\b/.test(combinedText)
        ? 'weekdays'
        : 'three_per_week';

  // 5. Priority alignment & split offer
  const hasPriorities = profile.priorities.length > 0;
  const activeCommitmentCount = commitments.filter((c) => c.status === 'active').length;
  const priorityAlignment: SmartCommitmentDefaults['priorityAlignment'] = assessment.matchedPriority
    ? 'aligned'
    : hasPriorities && activeCommitmentCount >= 2
      ? 'off_priority'
      : 'neutral';

  const shouldOfferSplit = assessment.isLongUnsplit && assessment.hasLongDropOffPattern;
  const scopeType: CommitmentScopeType =
    (book.chapters || []).length > 3 && assessment.hasLongDropOffPattern
      ? 'selected_sections'
      : 'whole_item';

  // Build crisp 1-line memory hint + natural spoken opening prompt
  const hintParts: string[] = [];
  if (assessment.matchedPriority) {
    hintParts.push(`Matches your priority (“${truncateInline(assessment.matchedPriority, 52)}”)`);
  } else if (priorityAlignment === 'off_priority') {
    hintParts.push(
      `You already have ${activeCommitmentCount} active plans — saving this to Waiting is totally fine if it’s outside your current priorities`,
    );
  }
  if (shouldOfferSplit) {
    hintParts.push(
      `Long unsplit reads tend to stall for you — splitting into ${assessment.recommendedParts} × ~${assessment.minutesPerPart}m parts will make it much easier to finish`,
    );
  } else {
    hintParts.push(`Pre-filled ${targetMinutes}m around ${preferredTimeWindow} based on your Memory`);
  }

  const spokenOpeningPrompt = shouldOfferSplit
    ? `Nice pick! Since longer unsplit reads can stall early for you, want me to split ${book.title} into ${assessment.recommendedParts} short parts and plan ${targetMinutes}-minute sessions around ${preferredTimeWindow}?`
    : assessment.matchedPriority
      ? `Great fit — ${book.title} lines right up with your current priorities. Shall we plan ${targetMinutes}-minute sessions around ${preferredTimeWindow}, or save it for later?`
      : priorityAlignment === 'off_priority'
        ? `Saved ${book.title}. You already have ${activeCommitmentCount} active plans — want to park this in Waiting for now, or carve out a light ${targetMinutes}-minute slot?`
        : `Another interesting read! Let's make sure ${book.title} doesn't just sit in your list. Does ${targetMinutes} minutes around ${preferredTimeWindow} feel realistic, or would you prefer to save it to Waiting?`;

  return {
    targetMinutes,
    cadence,
    preferredTimeWindow,
    obstacle,
    scopeType,
    shouldOfferSplit,
    recommendedParts: assessment.recommendedParts,
    minutesPerPart: assessment.minutesPerPart,
    priorityAlignment,
    matchedPriority: assessment.matchedPriority,
    memoryHint: hintParts.join(' · '),
    spokenOpeningPrompt,
  };
}

export type BacklogTriageSuggestion = {
  decision: 'read_now' | 'commit_later' | 'keep_background' | 'archive_let_go';
  badge: string;
  reason: string;
  tone: 'priority' | 'stall' | 'park';
};

/**
 * Generates priority-aware triage suggestions for Backlog Reset so decluttering a
 * noisy shelf takes 30 seconds instead of heavy decision fatigue.
 */
export function suggestBacklogTriage(params: {
  books: Book[];
  commitments: ReadingCommitment[];
  profile: PersonalizationProfile;
}): Record<string, BacklogTriageSuggestion> {
  const { books, commitments, profile } = params;
  const activeCommitBookIds = new Set(
    commitments.filter((c) => c.status === 'active').map((c) => c.bookId),
  );
  const out: Record<string, BacklogTriageSuggestion> = {};
  let readNowBudget = 2;

  const scored = books
    .map((book) => ({
      book,
      assessment: assessBookWithPersonalization(book, profile),
      committed: activeCommitBookIds.has(book.id),
    }))
    .sort((a, b) => {
      if (a.committed !== b.committed) return a.committed ? -1 : 1;
      if (b.assessment.score !== a.assessment.score) return b.assessment.score - a.assessment.score;
      return (b.book.progressPct || 0) - (a.book.progressPct || 0);
    });

  for (const { book, assessment, committed } of scored) {
    if (committed) {
      out[book.id] = {
        decision: 'read_now',
        badge: 'Active plan',
        reason: assessment.matchedPriority
          ? `Active commitment & matches: “${truncateInline(assessment.matchedPriority, 52)}”`
          : 'You already have an active reading plan for this item.',
        tone: 'priority',
      };
      if (readNowBudget > 0) readNowBudget -= 1;
      continue;
    }

    if (assessment.matchedPriority) {
      if (readNowBudget > 0) {
        readNowBudget -= 1;
        out[book.id] = {
          decision: 'read_now',
          badge: 'Priority match',
          reason: `Directly supports: “${truncateInline(assessment.matchedPriority, 54)}”`,
          tone: 'priority',
        };
      } else {
        out[book.id] = {
          decision: 'commit_later',
          badge: 'Priority · queue next',
          reason: `Matches “${truncateInline(assessment.matchedPriority, 48)}” — schedule right after your top 2.`,
          tone: 'priority',
        };
      }
      continue;
    }

    if (book.progressPct >= 35) {
      out[book.id] = {
        decision: 'commit_later',
        badge: 'Already underway',
        reason: `You’re ${book.progressPct}% in — worth scheduling a short finish window.`,
        tone: 'priority',
      };
      continue;
    }

    if (book.progressPct === 0 && assessment.isLongUnsplit && assessment.hasLongDropOffPattern) {
      out[book.id] = {
        decision: profile.priorities.length > 0 ? 'archive_let_go' : 'keep_background',
        badge: 'High drop-off risk',
        reason:
          profile.priorities.length > 0
            ? 'Long unstarted item outside your current priorities — safe to let go for focus.'
            : 'Long unstarted read — park in background until you’re ready to split it.',
        tone: 'stall',
      };
      continue;
    }

    out[book.id] = {
      decision: profile.priorities.length > 0 && book.progressPct === 0 ? 'keep_background' : 'keep_background',
      badge: profile.priorities.length > 0 ? 'Outside current priorities' : 'Safe to park',
      reason:
        profile.priorities.length > 0
          ? 'Doesn’t tie directly to your stated priorities right now — keep quietly in background.'
          : 'Keep in background without pressure until it feels timely.',
      tone: 'park',
    };
  }

  return out;
}

/**
 * Computes HIDDEN agent-only behavioral telemetry (NEVER rendered in UI):
 * 1. Procrastination detector: tracks how many times the user has moved target dates
 *    per commitment and overall, escalating coaching tone from gentle -> firm -> strict.
 * 2. Long-document checkpoint candidates: identifies lengthy books/PDFs/articles that
 *    lack bite-sized milestones so Mempa can proactively offer checkpoints.
 */
export function computeHiddenAgentSignals(params: {
  books: Book[];
  commitments?: ReadingCommitment[];
  checkIns?: AccountabilityCheckInRecord[];
  dailyGoalMinutes?: number;
}): HiddenAgentSignals {
  const { books, commitments = [], checkIns = [], dailyGoalMinutes = 15 } = params;
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const fourteenDaysAgoMs = Date.now() - 14 * 24 * 60 * 60 * 1000;

  let totalTargetMoves = 0;
  let recentMoves14d = 0;
  let maxSingleActiveBookMoves = 0;
  const perBookMap = new Map<
    string,
    {
      bookId: string;
      bookTitle: string;
      moveCount: number;
      progressPct: number;
      lastMovedAt?: string;
      targetDate?: string | null;
      isActive: boolean;
    }
  >();

  // 1. Aggregate target-date moves from every commitment (rescheduleCount + rescheduleHistory)
  for (const c of commitments) {
    const book = bookMap.get(c.bookId);
    const history = Array.isArray(c.rescheduleHistory) ? c.rescheduleHistory : [];
    const count = Math.max(Number(c.rescheduleCount || 0), history.length);
    if (count <= 0) continue;

    totalTargetMoves += count;
    if (history.length > 0) {
      for (const h of history) {
        const ts = Date.parse(h.movedAt || '');
        if (!Number.isNaN(ts) && ts >= fourteenDaysAgoMs) recentMoves14d += 1;
      }
    } else {
      const updatedMs = Date.parse(c.updatedAt || '');
      if (!Number.isNaN(updatedMs) && updatedMs >= fourteenDaysAgoMs) {
        recentMoves14d += count;
      }
    }

    const isActive = (c.status === 'active' || c.status === 'paused') && Boolean(book && !book.finished && !book.archived);
    const existing = perBookMap.get(c.bookId);
    const mergedCount = (existing?.moveCount || 0) + count;
    const latestTs = history[history.length - 1]?.movedAt || c.updatedAt;
    perBookMap.set(c.bookId, {
      bookId: c.bookId,
      bookTitle: book?.title || 'Untitled read',
      moveCount: mergedCount,
      progressPct: book?.progressPct || 0,
      lastMovedAt: latestTs,
      targetDate: c.targetDate ?? null,
      isActive: Boolean(existing?.isActive || isActive),
    });
  }

  // Also include rescheduled check-ins if any commitment was later cancelled/replaced
  for (const ci of checkIns) {
    if (ci.resolution !== 'rescheduled') continue;
    if (perBookMap.has(ci.bookId)) continue;
    const book = bookMap.get(ci.bookId);
    totalTargetMoves += 1;
    const ts = Date.parse(ci.createdAt || '');
    if (!Number.isNaN(ts) && ts >= fourteenDaysAgoMs) recentMoves14d += 1;
    perBookMap.set(ci.bookId, {
      bookId: ci.bookId,
      bookTitle: book?.title || 'Untitled read',
      moveCount: 1,
      progressPct: book?.progressPct || 0,
      lastMovedAt: ci.createdAt,
      targetDate: ci.newTargetDate ?? null,
      isActive: Boolean(book && !book.finished && !book.archived),
    });
  }

  const perBook = Array.from(perBookMap.values())
    .sort((a, b) => b.moveCount - a.moveCount)
    .map(({ isActive, ...rest }) => {
      if (isActive && rest.moveCount > maxSingleActiveBookMoves) {
        maxSingleActiveBookMoves = rest.moveCount;
      }
      return rest;
    })
    .slice(0, 8);

  const escalationTier: HiddenAgentSignals['procrastination']['escalationTier'] =
    maxSingleActiveBookMoves >= 3 || recentMoves14d >= 4
      ? 'strict'
      : maxSingleActiveBookMoves >= 2 || recentMoves14d >= 2
        ? 'firm'
        : 'gentle';

  // 2. Identify long documents that lack bite-sized checkpoints/milestones
  const idealChunkMins = Math.max(5, Math.min(12, Math.round((dailyGoalMinutes || 15) * 0.6)));
  const checkpointCandidates: HiddenAgentSignals['checkpointCandidates'] = [];

  for (const b of books) {
    if (b.archived || b.finished) continue;
    // Already has non-destructive checkpoints -> skip
    if (Array.isArray(b.checkpoints) && b.checkpoints.length >= 2) continue;

    const chapters = b.chapters || [];
    const incompleteChapters = chapters.filter((c) => !c.completed);
    const totalRemainingMins = Math.max(
      b.minutesLeft || 0,
      incompleteChapters.reduce((s, c) => s + (c.minutes || 6), 0),
    );
    const hasAlreadySplitParts =
      chapters.length >= 3 &&
      chapters.some((c) => /^(checkpoint|part)\s+\d+/i.test(c.title || ''));
    if (hasAlreadySplitParts) continue;

    const avgSectionMins =
      incompleteChapters.length > 0 ? totalRemainingMins / incompleteChapters.length : totalRemainingMins;
    const totalPages = b.pdfPageCount || b.totalPages || 0;
    // Only suggest checkpoints for GENUINELY long reads (never for a short 10-min 2-chapter item!)
    const isGenuinelyLong =
      totalRemainingMins >= 20 ||
      totalPages >= 30 ||
      incompleteChapters.length >= 4 ||
      Boolean(b.pdfStorageKey && totalRemainingMins >= 15);
    const benefitsFromMilestones = chapters.length <= 1 || avgSectionMins >= 18 || incompleteChapters.length >= 4;

    if (!isGenuinelyLong || !benefitsFromMilestones) continue;

    const suggestedCheckpoints = Math.min(
      6,
      Math.max(3, Math.round(Math.max(20, totalRemainingMins) / idealChunkMins)),
    );
    const minutesPerCheckpoint = Math.max(
      5,
      Math.min(12, Math.round(Math.max(15, totalRemainingMins) / suggestedCheckpoints)),
    );
    const remainingPages =
      totalPages > 0
        ? Math.max(0, totalPages - (b.lastPdfPage || b.currentPage || 0))
        : 0;
    const pagesPerCheckpoint =
      remainingPages >= suggestedCheckpoints * 2
        ? Math.max(2, Math.round(remainingPages / suggestedCheckpoints))
        : undefined;

    checkpointCandidates.push({
      bookId: b.id,
      bookTitle: b.title,
      estimatedMinutes: Math.round(totalRemainingMins),
      totalPages: totalPages || undefined,
      currentSections: chapters.length,
      suggestedCheckpoints,
      minutesPerCheckpoint,
      pagesPerCheckpoint,
    });
  }

  return {
    procrastination: {
      totalTargetMoves,
      recentMoves14d,
      escalationTier,
      perBook,
    },
    checkpointCandidates: checkpointCandidates.slice(0, 10),
  };
}
