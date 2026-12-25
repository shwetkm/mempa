import type {
  Book,
  DailyLogEntry,
  DailyQuestState,
  GamificationState,
  MempaReadState,
  ReadingGoal,
  RecallSession,
} from '../types/mempa';
import { isBookDueNow, RECALL_PASS_THRESHOLD } from './srs';

export type ReaderRank = {
  level: number;
  title: string;
  minXp: number;
  nextXp: number;
  progressPct: number;
};

export type BadgeDef = {
  id: string;
  title: string;
  subtitle: string;
  tier?: 'Bronze' | 'Silver' | 'Gold';
  emoji: string;
};

const RANK_TITLES = [
  'Page Turner',
  'Margin Thinker',
  'Chapter Builder',
  'Idea Collector',
  'Active Reader',
  'Idea Weaver',
  'Deep Thinker',
  'Memory Keeper',
  'Book Scholar',
  'Polymath Apprentice',
  'Mind Architect',
  'Cross-Book Weaver',
  'Quiet Savant',
  'Living Library',
  'Senior Fellow',
  'Master Reader',
  'Knowledge Steward',
  'Keeper of Ideas',
  'Grand Reader',
  'Polymath Sage',
] as const;

/**
 * Geometric 20-level XP curve: 100 * (1.35^(L-1) - 1) / 0.35
 * Smooth early wins, real long-term progression over months of reading.
 */
export const READER_RANKS: Array<{ level: number; title: string; minXp: number }> = RANK_TITLES.map(
  (title, idx) => ({
    level: idx + 1,
    title,
    minXp: idx === 0 ? 0 : Math.round((100 * (Math.pow(1.35, idx) - 1)) / 0.35),
  }),
);

export const BADGE_CATALOG: BadgeDef[] = [
  { id: 'ideas-3', title: 'Idea Keeper', subtitle: 'Keep 3 ideas above 70% memory', tier: 'Bronze', emoji: '💡' },
  { id: 'ideas-10', title: 'Idea Vault', subtitle: 'Keep 10 ideas above 70% memory', tier: 'Silver', emoji: '🏛️' },
  { id: 'sharp-90', title: 'Crystal Clear', subtitle: 'Score 90%+ on a spoken recall', tier: 'Silver', emoji: '⚡' },
  { id: 'book-mastered', title: 'Proven Finisher', subtitle: 'Finish a book and pass its recall', tier: 'Gold', emoji: '🏆' },
  { id: 'streak-7', title: '7-Day Rhythm', subtitle: 'Keep a 7-day reading streak', tier: 'Silver', emoji: '🔥' },
  { id: 'blitz-combo', title: 'Quick Mind ×3', subtitle: 'Hit a 3× combo in Recall Blitz', tier: 'Bronze', emoji: '🎯' },
  { id: 'polyglot-reader', title: 'Two-Language Reader', subtitle: 'Translate or recall across 2 languages', tier: 'Bronze', emoji: '🌐' },
  { id: 'daily-chest', title: 'Daily Hat-Trick', subtitle: 'Complete all 3 daily quests', tier: 'Bronze', emoji: '🎁' },
];

/**
 * Local calendar day key (YYYY-MM-DD) in the user's own timezone (never UTC).
 */
export function todayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetweenLocalDates(fromKey: string, toKey: string): number {
  const [y1, m1, d1] = fromKey.split('-').map(Number);
  const [y2, m2, d2] = toKey.split('-').map(Number);
  if (!y1 || !y2) return 0;
  const utc1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const utc2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((utc2 - utc1) / (24 * 60 * 60 * 1000));
}

export function createFreshDailyQuests(date = todayKey()): DailyQuestState {
  return {
    date,
    minutesLogged: 0,
    recallsPassed: 0,
    capturesLogged: 0,
    audioSessionsToday: 0,
    readingXpToday: 0,
    captureXpCountToday: 0,
    chestClaimed: false,
  };
}

export function getReaderRank(xp: number): ReaderRank {
  let current = READER_RANKS[0];
  let next: (typeof READER_RANKS)[number] | null = READER_RANKS[1];

  for (let i = 0; i < READER_RANKS.length; i += 1) {
    if (xp >= READER_RANKS[i].minXp) {
      current = READER_RANKS[i];
      next = READER_RANKS[i + 1] ?? null;
    }
  }

  const nextXp = next ? next.minXp : current.minXp + 5000;
  const span = Math.max(1, nextXp - current.minXp);
  const progressPct = next ? Math.min(100, Math.round(((xp - current.minXp) / span) * 100)) : 100;

  return {
    level: current.level,
    title: current.title,
    minXp: current.minXp,
    nextXp,
    progressPct,
  };
}

/**
 * Recall XP reward: full XP when the book is actually due (or first recall);
 * 10% practice XP if repeated off-schedule so recalls cannot be farmed.
 */
export function computePrismRecallXp(
  masteryScore: number,
  comboCount = 1,
  wasDue = true,
): {
  xp: number;
  multiplier: number;
  tier: string;
} {
  const base = wasDue ? 50 : 5;
  const masteryMult =
    masteryScore >= 3.5 ? 2.0 : masteryScore >= 2.8 ? 1.5 : masteryScore >= 2.0 ? 1.2 : 1.0;
  const comboBonus = wasDue ? Math.max(0, comboCount - 1) * 15 : 0;
  const xp = Math.round(base * masteryMult) + comboBonus;
  const tier = !wasDue
    ? 'Early practice'
    : masteryScore >= 3.5
      ? 'Deep grasp'
      : masteryScore >= 2.8
        ? 'Solid recall'
        : masteryScore >= 2.0
          ? 'Growing recall'
          : 'Recall logged';
  return { xp, multiplier: masteryMult, tier };
}

/**
 * Counts recall-verified ideas whose book is still above 70% memory strength.
 */
export function getIdeasKeptCount(recalls: RecallSession[], books: Book[]): number {
  const bookRetention = new Map<string, number | null>(books.map((b) => [b.id, b.retentionPct]));
  return recalls.filter((r) => {
    const currentRet = bookRetention.get(r.bookId);
    const effective = currentRet !== undefined && currentRet !== null ? currentRet : r.retentionPct;
    return effective >= RECALL_PASS_THRESHOLD;
  }).length;
}

/**
 * Returns 3 daily quests using the user's single daily minute goal (no conflicting targets),
 * rotating the 3rd quest by local date so every day feels fresh.
 */
export function getDailyQuestItems(quests: DailyQuestState, goalMinutes: number) {
  const minTarget = Math.max(5, goalMinutes);
  const dateHash = quests.date.split('-').reduce((sum, part) => sum + Number(part || 0), 0);

  const rotatingThird =
    dateHash % 3 === 0
      ? {
          id: 'capture-thought',
          title: 'Highlight or note 1 passage',
          current: Math.min(1, quests.capturesLogged),
          target: 1,
          done: quests.capturesLogged >= 1,
          rewardXp: 25,
        }
      : dateHash % 3 === 1
        ? {
            id: 'audio-read',
            title: 'Listen to 1 audio passage or recap',
            current: Math.min(1, quests.audioSessionsToday || 0),
            target: 1,
            done: (quests.audioSessionsToday || 0) >= 1,
            rewardXp: 25,
          }
        : {
            id: 'capture-two',
            title: 'Save 2 highlights or notes',
            current: Math.min(2, quests.capturesLogged),
            target: 2,
            done: quests.capturesLogged >= 2,
            rewardXp: 30,
          };

  return [
    {
      id: 'read-minutes',
      title: `Read or listen for ${minTarget} min`,
      current: Math.min(minTarget, Math.floor(quests.minutesLogged)),
      target: minTarget,
      done: quests.minutesLogged >= minTarget,
      rewardXp: 35,
    },
    {
      id: 'pass-recall',
      title: 'Pass 1 voice recall (70%+)',
      current: Math.min(1, quests.recallsPassed),
      target: 1,
      done: quests.recallsPassed >= 1,
      rewardXp: 50,
    },
    rotatingThird,
  ];
}

/**
 * Qualifies today for the user's reading streak when they log >= 5 minutes OR complete 1 recall.
 * Increments streak at most once per local calendar day.
 */
export function applyStreakQualification(
  goal: ReadingGoal,
  minutesLoggedToday: number,
  recallsToday: number,
): ReadingGoal {
  const today = todayKey();
  if (goal.lastQualifiedDate === today) return goal;
  if (minutesLoggedToday < 5 && recallsToday < 1) return goal;
  return {
    ...goal,
    streakDays: goal.streakDays + 1,
    lastQualifiedDate: today,
  };
}

/**
 * Reconciles local calendar date, streak freezes/resets, daily quests, and live book due dates.
 */
export function syncStreakAndQuests(state: MempaReadState, now = new Date()): MempaReadState {
  const today = todayKey(now);
  const nowMs = now.getTime();

  const quests =
    state.gamification.dailyQuests.date === today
      ? state.gamification.dailyQuests
      : createFreshDailyQuests(today);

  // Recompute real dueForRecall on every book from `dueAt`
  const syncedBooks = state.books.map((book) => ({
    ...book,
    dueForRecall: isBookDueNow(book, nowMs),
  }));

  // Real streak check: if days were missed since lastQualifiedDate, consume streak freezes or reset to 0
  let streakDays = state.goal.streakDays;
  let streakFreezes = state.goal.streakFreezes;
  let lastQualifiedDate = state.goal.lastQualifiedDate;
  const nextDailyLog: Record<string, DailyLogEntry> = { ...(state.dailyLog || {}) };

  if (lastQualifiedDate && lastQualifiedDate !== today) {
    const gap = daysBetweenLocalDates(lastQualifiedDate, today);
    if (gap > 1) {
      const missedDays = gap - 1;
      if (streakFreezes >= missedDays) {
        streakFreezes -= missedDays;
        for (let offset = 1; offset <= missedDays; offset += 1) {
          const missedDate = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
          const k = todayKey(missedDate);
          nextDailyLog[k] = { ...(nextDailyLog[k] || { minutes: 0, recalls: 0 }), freezeUsed: true };
        }
        const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        lastQualifiedDate = todayKey(yesterday);
      } else {
        streakFreezes = 0;
        streakDays = 0;
        lastQualifiedDate = undefined;
      }
    }
  }

  return {
    ...state,
    books: syncedBooks,
    dailyLog: nextDailyLog,
    goal: {
      ...state.goal,
      streakDays,
      streakFreezes,
      lastQualifiedDate,
      minutesToday: quests.minutesLogged,
      lastActiveDate: today,
    },
    gamification: {
      ...state.gamification,
      dailyQuests: quests,
    },
  };
}

/**
 * Generates last N local calendar days (oldest → today) for the Reading Habit Heatmap.
 */
export function buildHeatmapDays(
  dailyLog: Record<string, DailyLogEntry> = {},
  todayMinutes = 0,
  todayRecalls = 0,
  days = 28,
  now = new Date(),
): Array<{
  dateKey: string;
  label: string;
  isToday: boolean;
  minutes: number;
  recalls: number;
  freezeUsed: boolean;
  level: 0 | 1 | 2 | 3;
}> {
  const result = [];
  const todayStr = todayKey(now);
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = todayKey(d);
    const stored = dailyLog[key];
    const isToday = key === todayStr;
    const minutes = isToday ? Math.max(stored?.minutes || 0, Math.floor(todayMinutes)) : stored?.minutes || 0;
    const recalls = isToday ? Math.max(stored?.recalls || 0, todayRecalls) : stored?.recalls || 0;
    const freezeUsed = Boolean(stored?.freezeUsed);
    const level: 0 | 1 | 2 | 3 =
      recalls >= 1 && minutes >= 5
        ? 3
        : recalls >= 1 || minutes >= 10
          ? 2
          : minutes >= 1
            ? 1
            : 0;
    result.push({
      dateKey: key,
      label: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
      isToday,
      minutes,
      recalls,
      freezeUsed,
      level,
    });
  }
  return result;
}

/**
 * Downloads a real recurring daily calendar invite (.ics) for the user's chosen reading ritual time.
 */
export function downloadReadingRitualIcs(params: {
  timeHHMM: string;
  ritualLabel: string;
  dailyMinutes: number;
  bookTitle?: string;
}) {
  const [hhStr, mmStr] = (params.timeHHMM || '21:00').split(':');
  const hh = Math.min(23, Math.max(0, Number(hhStr) || 21));
  const mm = Math.min(59, Math.max(0, Number(mmStr) || 0));
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
  if (start.getTime() < now.getTime()) start.setDate(start.getDate() + 1);
  const end = new Date(start.getTime() + Math.max(10, params.dailyMinutes) * 60 * 1000);

  const fmtLocal = (d: Date) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;

  const title = `Mempa Reading Ritual · ${params.ritualLabel || 'Daily Read'}`;
  const desc = params.bookTitle
    ? `Open Mempa Read and continue "${params.bookTitle}" for ${params.dailyMinutes} minutes (even 5 min keeps your streak alive).`
    : `Open Mempa Read for ${params.dailyMinutes} calm minutes of reading and a 30-second spoken recall.`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mempa Read//Reading Ritual//EN',
    'BEGIN:VEVENT',
    `UID:mempa-reading-ritual-${Date.now()}@mempa.online`,
    `DTSTAMP:${fmtLocal(now)}`,
    `DTSTART:${fmtLocal(start)}`,
    `DTEND:${fmtLocal(end)}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${title}`,
    `DESCRIPTION:${desc}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT5M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${title}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'mempa-daily-reading-ritual.ics';
  a.click();
  URL.revokeObjectURL(url);
}

export function checkNewBadges(
  gam: GamificationState,
  books: Book[],
  recalls: RecallSession[],
  goal: ReadingGoal,
  latestRetentionPct?: number,
): string[] {
  const earned = new Set(gam.unlockedBadges);
  const newlyUnlocked: string[] = [];
  const grant = (id: string) => {
    if (!earned.has(id)) {
      earned.add(id);
      newlyUnlocked.push(id);
    }
  };

  const ideasKept = getIdeasKeptCount(recalls, books);
  if (ideasKept >= 3) grant('ideas-3');
  if (ideasKept >= 10) grant('ideas-10');
  if (
    (latestRetentionPct ?? 0) >= 90 ||
    books.some((b) => (b.retentionPct ?? 0) >= 90)
  ) {
    grant('sharp-90');
  }
  if (books.some((b) => b.finished && (b.retentionPct ?? 0) >= RECALL_PASS_THRESHOLD)) {
    grant('book-mastered');
  }
  if (goal.streakDays >= 7) grant('streak-7');
  if (gam.bestBlitzCombo >= 3) grant('blitz-combo');
  if (gam.totalTranslations >= 1 || new Set(books.map((b) => b.language)).size >= 2) {
    grant('polyglot-reader');
  }
  if (gam.dailyQuests.chestClaimed) grant('daily-chest');

  return newlyUnlocked;
}

export function getBookActiveChapter(book: Book) {
  if (!book.chapters || book.chapters.length === 0) {
    return {
      id: `${book.id}-ch1`,
      title: book.chapterTitle,
      minutes: book.minutesLeft || 6,
      completed: Boolean(book.finished),
      blocks: book.blocks,
      scannedImageUrl: book.scannedImageUrl,
    };
  }
  return (
    book.chapters.find((c) => c.id === book.activeChapterId) ||
    book.chapters.find((c) => !c.completed) ||
    book.chapters[0]
  );
}
