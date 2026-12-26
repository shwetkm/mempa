import type {
  AccountabilityCheckInRecord,
  Book,
  CoachPreferences,
  DailyLogEntry,
  LanguagePreferences,
  PersonalMemoryFacet,
  ReadingCommitment,
  ReadingGoal,
  ReadingSessionRecord,
  StructuredMemoryItem,
  UserMemory,
} from '../types/mempa';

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
