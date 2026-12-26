import type {
  Book,
  CoachPreferences,
  CoachStyle,
  DailyLogEntry,
  ReadingSessionRecord,
  ReadingStatus,
  ReviewEvent,
  SourceType,
} from '../types/mempa';
import { todayKey } from './gamification';
import { RECALL_PASS_THRESHOLD } from './srs';

export const DEFAULT_COACH_PREFERENCES: CoachPreferences = {
  style: 'gentle',
  habitCue: 'After dinner, read for 10 minutes',
  quietHoursEnabled: true,
  quietHoursStart: '22:30',
  quietHoursEnd: '07:00',
  reminderFrequency: 'daily',
  notificationsEnabled: false,
  personalizationEnabled: true,
  skippedDates: [],
};

export const SOURCE_TYPE_META: Record<
  SourceType,
  {
    label: string;
    shortLabel: string;
    description: string;
    aiFocus: string;
  }
> = {
  book_nonfiction: {
    label: 'Book / Non-fiction',
    shortLabel: 'Non-fiction',
    description: 'Concepts, principles, mental models, examples, and applications.',
    aiFocus: 'Focus on concepts, mental models, core arguments, real-world examples, and applications.',
  },
  fiction: {
    label: 'Fiction / Story',
    shortLabel: 'Fiction',
    description: 'Character motivation, plot, themes, symbolism, and spoiler-safe reflection.',
    aiFocus: 'Explore character motivation, themes, symbolism, and reflection while strictly respecting reading-position spoiler boundaries.',
  },
  research_paper: {
    label: 'Research Paper',
    shortLabel: 'Paper',
    description: 'Claims, research question, methodology, sample/dataset, results, and limitations.',
    aiFocus: 'Evaluate claims, explain methodology and datasets, surface limitations, and compare findings across studies.',
  },
  article_essay: {
    label: 'Article / Essay',
    shortLabel: 'Article',
    description: 'Central argument, evidence, assumptions, counterarguments, and implications.',
    aiFocus: 'Highlight the central thesis, supporting evidence, hidden assumptions, counterarguments, and practical implications.',
  },
  textbook_pdf: {
    label: 'Textbook / Educational PDF',
    shortLabel: 'Textbook',
    description: 'Sections, concepts, definitions, worked examples, formulas, and practice.',
    aiFocus: 'Explain definitions and concepts clearly, walk through formulas/examples, and generate targeted practice.',
  },
  physical_book: {
    label: 'Physical Book',
    shortLabel: 'Physical Book',
    description: 'Page/chapter tracking, scanned pages, and user-entered highlights/notes.',
    aiFocus: 'Ground every answer strictly in user-entered notes, highlights, and scanned pages; never claim to have read unseen pages.',
  },
};

export function inferSourceType(book: Partial<Book>): SourceType {
  if (book.sourceType && book.sourceType in SOURCE_TYPE_META) return book.sourceType;
  const blob = `${book.title || ''} ${book.category || ''} ${book.languageLabel || ''} ${book.sourceUrl || ''}`.toLowerCase();
  if (book.format === 'physical_book') return 'physical_book';
  if (
    /arxiv|doi\.org|research|paper|three-pass|journal|proceedings|study|experiment/.test(blob)
  ) {
    return 'research_paper';
  }
  if (/fiction|novel|story|stories|poetry|verse|literature|fantasy|sci-fi/.test(blob)) {
    return 'fiction';
  }
  if (/textbook|handbook|course|calculus|algorithms|workbook|study notes/.test(blob)) {
    return 'textbook_pdf';
  }
  if (book.format === 'web_article' || book.sourceKind === 'web-article') {
    return 'article_essay';
  }
  return 'book_nonfiction';
}

export function getBookCollectionIds(book: Pick<Book, 'collectionId' | 'collectionIds'>): string[] {
  const out: string[] = [];
  if (Array.isArray(book.collectionIds)) {
    for (const id of book.collectionIds) {
      if (id && !out.includes(id)) out.push(id);
    }
  }
  if (book.collectionId && !out.includes(book.collectionId)) {
    out.push(book.collectionId);
  }
  return out;
}

export function getReadingStatus(book: Book): ReadingStatus {
  if (book.archived) return 'archived';
  if (book.finished || book.progressPct >= 100) return 'finished';
  if (book.progressPct > 0 || (book.currentPage ?? 0) > 0 || (book.lastPdfPage ?? 0) > 1) {
    return 'reading';
  }
  if (book.planned) return 'planned';
  return 'to_read';
}

export function getReadingStatusLabel(status: ReadingStatus): string {
  switch (status) {
    case 'to_read':
      return 'Waiting';
    case 'planned':
      return 'Planned';
    case 'reading':
      return 'Reading Now';
    case 'finished':
      return 'Completed';
    case 'archived':
      return 'Archived';
  }
}

export function isBookSnoozed(book: Pick<Book, 'snoozedUntil'>, nowMs = Date.now()): boolean {
  if (!book.snoozedUntil) return false;
  const until = Date.parse(book.snoozedUntil);
  return !Number.isNaN(until) && until > nowMs;
}

export function isInQuietHours(prefs?: CoachPreferences, now = new Date()): boolean {
  if (!prefs?.quietHoursEnabled || !prefs.quietHoursStart || !prefs.quietHoursEnd) return false;
  const parseMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const current = now.getHours() * 60 + now.getMinutes();
  const start = parseMinutes(prefs.quietHoursStart);
  const end = parseMinutes(prefs.quietHoursEnd);
  if (start <= end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

export type ObservedReadingPattern = {
  id: string;
  label: string;
  detail: string;
  sampleSize: number;
};

export type WeeklyRhythmStats = {
  daysReadThisWeek: number;
  sessionsThisWeek: number;
  minutesThisWeek: number;
  skippedToday: boolean;
  typicalSessionMinutes: number | null;
  preferredWindow: string | null;
  observations: ObservedReadingPattern[];
};

export function computeWeeklyRhythmAndObservations(params: {
  dailyLog: Record<string, DailyLogEntry>;
  readingSessions: ReadingSessionRecord[];
  books: Book[];
  minutesToday: number;
  recallsToday: number;
  coachPreferences?: CoachPreferences;
}): WeeklyRhythmStats {
  const today = todayKey();
  const now = new Date();
  let daysReadThisWeek = 0;
  let minutesThisWeek = 0;
  const weekDateKeys = new Set<string>();

  for (let i = 0; i < 7; i += 1) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = todayKey(d);
    weekDateKeys.add(key);
    const entry = params.dailyLog[key];
    const mins =
      key === today
        ? Math.max(entry?.minutes || 0, Math.floor(params.minutesToday))
        : entry?.minutes || 0;
    const recs =
      key === today
        ? Math.max(entry?.recalls || 0, params.recallsToday)
        : entry?.recalls || 0;
    minutesThisWeek += mins;
    if (mins > 0 || recs > 0) daysReadThisWeek += 1;
  }

  const recentSessions = params.readingSessions.filter((s) => weekDateKeys.has(s.localDate));
  const sessionsThisWeek = Math.max(recentSessions.length, daysReadThisWeek);

  const observations: ObservedReadingPattern[] = [];

  // Observed session duration
  let typicalSessionMinutes: number | null = null;
  const completedDurations = params.readingSessions
    .filter((s) => s.durationSeconds >= 60)
    .map((s) => Math.round(s.durationSeconds / 60));
  if (completedDurations.length >= 2) {
    const avg = Math.round(
      completedDurations.reduce((sum, m) => sum + m, 0) / completedDurations.length,
    );
    typicalSessionMinutes = Math.max(3, avg);
    observations.push({
      id: 'obs-duration',
      label: `Typical session length: ~${typicalSessionMinutes} min`,
      detail: `Observed across ${completedDurations.length} recorded reading sessions.`,
      sampleSize: completedDurations.length,
    });
  }

  // Observed time-of-day window
  let preferredWindow: string | null = null;
  if (params.readingSessions.length >= 2) {
    const buckets: Record<string, number> = {
      Morning: 0,
      Afternoon: 0,
      Evening: 0,
      'Late evening': 0,
    };
    for (const s of params.readingSessions) {
      const hr = new Date(s.startedAt).getHours();
      if (hr >= 5 && hr < 12) buckets.Morning += 1;
      else if (hr >= 12 && hr < 17) buckets.Afternoon += 1;
      else if (hr >= 17 && hr < 21) buckets.Evening += 1;
      else buckets['Late evening'] += 1;
    }
    const top = Object.entries(buckets).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 2) {
      preferredWindow = top[0];
      observations.push({
        id: 'obs-time',
        label: `Most active window: ${preferredWindow}`,
        detail: `${top[1]} of ${params.readingSessions.length} sessions happened in the ${preferredWindow.toLowerCase()}.`,
        sampleSize: params.readingSessions.length,
      });
    }
  }

  // Observed format preference
  const activeFormats = new Map<string, number>();
  for (const b of params.books) {
    if (b.progressPct > 0 || b.finished) {
      const label = SOURCE_TYPE_META[inferSourceType(b)].shortLabel;
      activeFormats.set(label, (activeFormats.get(label) || 0) + 1);
    }
  }
  const topFormat = [...activeFormats.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topFormat && topFormat[1] >= 2) {
    observations.push({
      id: 'obs-format',
      label: `Most read format: ${topFormat[0]}`,
      detail: `Observed across ${topFormat[1]} started or finished items in your library.`,
      sampleSize: topFormat[1],
    });
  }

  const skippedToday = Boolean(params.coachPreferences?.skippedDates?.includes(today));

  return {
    daysReadThisWeek,
    sessionsThisWeek,
    minutesThisWeek,
    skippedToday,
    typicalSessionMinutes,
    preferredWindow,
    observations,
  };
}

export type RetentionBucketMetric = {
  label: string;
  minDays: number;
  sampleSize: number;
  passRatePct: number | null;
  avgRetentionPct: number | null;
};

export function getCurrentWeekKey(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export type HonestImpactMetrics = {
  totalReviews: number;
  overallAvgRetentionPct: number | null;
  buckets: RetentionBucketMetric[];
  weeklyRetainedQualified: boolean;
  weeklyRetainedCount: number;
  savedToStartPct: number | null;
  totalActiveBooks: number;
  startedToCompletedPct: number | null;
  startedCount: number;
  completedCount: number;
  activeWeeksLast4: number;
};

/**
 * Computes transparent, strictly evidence-based retention & completion metrics.
 * Never fabricates scores when sample size is zero.
 */
export function computeHonestImpactMetrics(params: {
  books: Book[];
  reviewEvents: ReviewEvent[];
  daysReadThisWeek: number;
  dailyLog?: Record<string, DailyLogEntry>;
  readingSessions?: ReadingSessionRecord[];
}): HonestImpactMetrics {
  const bookFirstSeen = new Map<string, number>();
  for (const b of params.books) {
    const ts = Date.parse(b.firstEncounteredAt || b.lastOpenedAt || '');
    if (!Number.isNaN(ts)) bookFirstSeen.set(b.id, ts);
  }

  // Fallback: earliest review per book if firstEncounteredAt missing
  for (const ev of params.reviewEvents) {
    const evTs = Date.parse(ev.reviewedAt);
    if (Number.isNaN(evTs)) continue;
    const prev = bookFirstSeen.get(ev.bookId);
    if (prev === undefined || evTs < prev) {
      bookFirstSeen.set(ev.bookId, evTs);
    }
  }

  const nowMs = Date.now();
  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;

  const day1: ReviewEvent[] = [];
  const day7: ReviewEvent[] = [];
  const day30: ReviewEvent[] = [];
  let weeklyRetainedCount = 0;

  for (const ev of params.reviewEvents) {
    const evMs = Date.parse(ev.reviewedAt);
    if (Number.isNaN(evMs)) continue;
    const firstMs = bookFirstSeen.get(ev.bookId) ?? evMs;
    const ageDays = Math.max(0, (evMs - firstMs) / (24 * 60 * 60 * 1000));

    if (ageDays >= 30) day30.push(ev);
    else if (ageDays >= 7) day7.push(ev);
    else if (ageDays >= 1) day1.push(ev);

    if (evMs >= sevenDaysAgoMs && ev.passed && ageDays >= 7) {
      weeklyRetainedCount += 1;
    }
  }

  const summarize = (label: string, minDays: number, list: ReviewEvent[]): RetentionBucketMetric => {
    if (list.length === 0) {
      return { label, minDays, sampleSize: 0, passRatePct: null, avgRetentionPct: null };
    }
    const passed = list.filter((e) => e.passed || e.retentionPct >= RECALL_PASS_THRESHOLD).length;
    const avg = Math.round(list.reduce((s, e) => s + e.retentionPct, 0) / list.length);
    return {
      label,
      minDays,
      sampleSize: list.length,
      passRatePct: Math.round((passed / list.length) * 100),
      avgRetentionPct: avg,
    };
  };

  const totalReviews = params.reviewEvents.length;
  const overallAvgRetentionPct =
    totalReviews > 0
      ? Math.round(params.reviewEvents.reduce((s, e) => s + e.retentionPct, 0) / totalReviews)
      : null;

  const nonArchived = params.books.filter((b) => !b.archived);
  const startedBooks = nonArchived.filter((b) => b.progressPct > 0 || b.finished);
  const completedBooks = nonArchived.filter((b) => b.finished || b.progressPct >= 100);

  // Multi-week persistence across the last 4 rolling 7-day weeks (strictly from real logs)
  const nowDate = new Date();
  let activeWeeksLast4 = 0;
  for (let w = 0; w < 4; w += 1) {
    let weekActive = w === 0 && params.daysReadThisWeek > 0;
    if (!weekActive) {
      for (let d = 0; d < 7; d += 1) {
        const dt = new Date(nowDate);
        dt.setDate(nowDate.getDate() - (w * 7 + d));
        const key = todayKey(dt);
        const logEntry = params.dailyLog?.[key];
        const hasSession = (params.readingSessions || []).some((s) => s.localDate === key);
        if ((logEntry && (logEntry.minutes > 0 || logEntry.recalls > 0)) || hasSession) {
          weekActive = true;
          break;
        }
      }
    }
    if (weekActive) activeWeeksLast4 += 1;
  }

  return {
    totalReviews,
    overallAvgRetentionPct,
    buckets: [
      summarize('1+ day', 1, day1),
      summarize('7+ days', 7, day7),
      summarize('30+ days', 30, day30),
    ],
    weeklyRetainedQualified: params.daysReadThisWeek > 0 && weeklyRetainedCount > 0,
    weeklyRetainedCount,
    savedToStartPct:
      nonArchived.length > 0
        ? Math.round((startedBooks.length / nonArchived.length) * 100)
        : null,
    totalActiveBooks: nonArchived.length,
    startedToCompletedPct:
      startedBooks.length > 0
        ? Math.round((completedBooks.length / startedBooks.length) * 100)
        : null,
    startedCount: startedBooks.length,
    completedCount: completedBooks.length,
    activeWeeksLast4,
  };
}

export function getCoachGuidanceLine(params: {
  style: CoachStyle;
  daysReadThisWeek: number;
  minutesToday: number;
  dailyGoalMinutes: number;
  skippedToday: boolean;
  typicalSessionMinutes: number | null;
  habitCue?: string;
}): string {
  const { style, daysReadThisWeek, minutesToday, dailyGoalMinutes, skippedToday, typicalSessionMinutes, habitCue } = params;

  if (skippedToday) {
    return 'Taking a breather today — your library will be right here when you return.';
  }
  if (minutesToday >= dailyGoalMinutes) {
    return style === 'accountable'
      ? `Today’s ${dailyGoalMinutes}-min intention is complete (${daysReadThisWeek}/7 days this week).`
      : `You reached today’s ${dailyGoalMinutes}-min intention — calm momentum.`;
  }

  const sessionSuggestion =
    typicalSessionMinutes && typicalSessionMinutes < dailyGoalMinutes
      ? ` Even a focused ${typicalSessionMinutes}-minute session fits your recent rhythm.`
      : '';

  if (style === 'gentle') {
    return habitCue
      ? `Intention: ${habitCue}.${sessionSuggestion}`
      : `Read at your own pace today — even 5 quiet minutes counts.${sessionSuggestion}`;
  }
  if (style === 'balanced') {
    return `${daysReadThisWeek} reading ${daysReadThisWeek === 1 ? 'day' : 'days'} this week · ${Math.max(0, dailyGoalMinutes - Math.floor(minutesToday))} min left for today’s intention.${sessionSuggestion}`;
  }
  return `Goal: ${dailyGoalMinutes} min today (${daysReadThisWeek}/7 days this week). Pick one short section and finish it cleanly.${sessionSuggestion}`;
}
