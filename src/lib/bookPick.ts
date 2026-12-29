import { minutesLeftNow } from './minutesLeft';
import type { Book, BookSkip, BookSkipReason, GoalFit, GuidedSession, ReadingCommitment } from '../types/mempa';
import { assessBookWithPersonalization, SKIP_MEMORY_PREFIX, type PersonalizationProfile } from './personalizationMemory';
import { getReadingStatus } from './coach';
import { formatCommitmentDate, getAllActiveCommitments } from './commitments';

const DAY_MS = 86_400_000;
type Line = [en: string, hinglish: string];

export type BookPick = {
  book: Book | null;
  /** Specific to this book and this reader, never a generic line */
  reason: Line;
  /** What the reader can change to change this choice */
  from: 'goal' | 'date' | null;
  splitOffer: { bookId: string; recommendedParts: number; minutesPerPart: number } | null;
};

/** How long "not this one" lasts. Wrong mood is only about today. */
export const SKIP_DAYS: Record<BookSkipReason, number> = { boring: 21, hard: 5, mood: 1 };

export const skipMemoryId = (bookId: string) => `${SKIP_MEMORY_PREFIX}${bookId}`;

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function isSkipActive(skip: BookSkip, now: Date): boolean {
  const days = Math.round((dayStart(now) - dayStart(new Date(skip.at))) / DAY_MS);
  return days < SKIP_DAYS[skip.reason];
}

/** Early stops in a row, most recent first. Old ones fade: a book deserves another chance. */
export function countEarlyStops(sessions: GuidedSession[], bookId: string, now: Date): number {
  const own = sessions
    .filter((s) => s.bookId === bookId)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  if (!own[0] || now.getTime() - Date.parse(own[0].startedAt) > 14 * DAY_MS) return 0;
  const firstGood = own.findIndex((s) => s.outcome !== 'stopped');
  return firstGood === -1 ? own.length : firstGood;
}

/** Goals the reader stated themselves. Mempa's own guesses are never quoted back as their goal. */
export function getStatedGoals(profile: PersonalizationProfile): string[] {
  return profile.priorities.filter((p) => p.sourceLabel === 'You told Mempa').map((p) => p.content);
}

/** Changes only when the goals or the shelf change, so matching runs once and is then reused. */
export function getGoalFitKey(goals: string[], books: Book[]): string {
  return JSON.stringify([goals, books.map((b) => `${b.id}:${b.title}`).sort()]);
}

const shorten = (text: string) => {
  const clean = text.trim().replace(/[.।]+$/, '');
  return clean.length > 80 ? `${clean.slice(0, 78).trimEnd()}…` : clean;
};

type PickParams = Parameters<typeof pickBook>[0];

function scoreBooks(params: PickParams) {
  const { books, commitments, sessions, skips, profile, goalFits, excludeId } = params;
  const now = params.now || new Date();
  const pool = books.filter((b) => !b.archived && !b.finished && getReadingStatus(b) !== 'finished' && b.id !== excludeId);
  const statedGoals = profile ? getStatedGoals(profile) : [];
  const plans = getAllActiveCommitments(commitments, pool)
    .filter((p) => p.commitment.status === 'active')
    .map((p) => p.commitment);

  const candidates = pool.map((book) => {
    const assessment = profile ? assessBookWithPersonalization(book, profile, now.getHours()) : null;
    const fit = profile ? goalFits?.find((f) => f.bookId === book.id && statedGoals.includes(f.goal)) : undefined;
    const goal = goalFits
      ? fit?.goal || null
      : assessment?.matchedPriority && statedGoals.includes(assessment.matchedPriority)
        ? assessment.matchedPriority
        : null;
    const goalScore = goalFits ? (fit?.strength || 0) * 4 : Math.min(4, assessment?.score || 0) * 3;

    const plan = plans
      .filter((c) => c.bookId === book.id)
      .sort((a, b) => (Date.parse(a.targetDate || '') || Infinity) - (Date.parse(b.targetDate || '') || Infinity))[0];
    const due = plan?.targetDate ? new Date(`${plan.targetDate.slice(0, 10)}T00:00:00`) : null;
    const daysLeft = due ? Math.round((dayStart(due) - dayStart(now)) / DAY_MS) : null;
    // A date missed by over a week is a plan the reader has moved on from, not an emergency.
    const isStalePlan = daysLeft !== null && daysLeft < -7;
    const planScore = !plan ? 0 : isStalePlan ? 4 : 30 + (daysLeft === null ? 0 : Math.max(0, 10 - Math.max(0, daysLeft) / 3));

    const stops = countEarlyStops(sessions, book.id, now);
    const skip = skips.find((s) => s.bookId === book.id && isSkipActive(s, now));
    const avoid = (skip ? 70 : 0) + (stops >= 3 ? 50 : stops === 2 ? 8 : 0);
    const isReading = getReadingStatus(book) === 'reading';
    const appeal =
      planScore +
      goalScore +
      (isReading ? 4 : 0) +
      (book.progressPct >= 25 && book.progressPct < 95 ? 2 : 0) -
      (assessment?.isLateNightConflict ? 5 : 0) -
      (assessment?.isLongUnsplit && assessment.hasLongDropOffPattern ? 2 : 0);
    return { book, assessment, goal, due: isStalePlan ? null : due, daysLeft, stops, skip, appeal, score: appeal - avoid };
  });

  const byRecent = (a: Book, b: Book) => (Date.parse(b.lastOpenedAt || '') || 0) - (Date.parse(a.lastOpenedAt || '') || 0);
  const ranked = [...candidates].sort(
    // When everything has been skipped, the one skipped longest ago comes back first.
    (a, b) =>
      b.score - a.score ||
      Date.parse(a.skip?.at || '1970-01-01') - Date.parse(b.skip?.at || '1970-01-01') ||
      byRecent(a.book, b.book),
  );
  return { ranked, candidates, pool };
}

/** Everything unfinished, best first. The reading plan is laid out in this order. Books set aside are left out. */
export function rankBooks(params: PickParams): Book[] {
  const { ranked } = scoreBooks(params);
  const kept = ranked.filter((c) => !c.skip);
  return (kept.length > 0 ? kept : ranked).map((c) => c.book);
}

/**
 * The one place that decides what to read. Today, the daily call and the voice agent all use it.
 * A plan counts most, then goals, then momentum. Being skipped or repeatedly dropped outweighs all of them.
 */
export function pickBook(params: {
  books: Book[];
  commitments: ReadingCommitment[];
  sessions: GuidedSession[];
  skips: BookSkip[];
  /** Null when the reader has turned personalization off */
  profile: PersonalizationProfile | null;
  /** Null until Sarvam has matched goals to books; shared words are used meanwhile */
  goalFits: GoalFit[] | null;
  excludeId?: string;
  now?: Date;
}): BookPick {
  const { ranked, candidates, pool } = scoreBooks(params);
  const top = ranked[0];
  if (!top) return { book: null, reason: ['', ''], from: null, splitOffer: null };

  const { book, goal, due, daysLeft, assessment } = top;
  const parts: Line[] = [];
  if (due && daysLeft !== null) {
    const date = formatCommitmentDate(toKey(due));
    parts.push(
      daysLeft < 0
        ? [`you planned to finish it by ${date}`, `aapne ise ${date} tak khatam karne ka socha tha`]
        : [`you plan to finish it by ${date}`, `aap ise ${date} tak khatam karna chahte ho`],
    );
  } else if (book.progressPct > 0) {
    parts.push([`you are ${book.progressPct}% in`, `aap ${book.progressPct}% padh chuke ho`]);
  }
  if (goal) parts.push([`it fits your goal: “${shorten(goal)}”`, `yeh aapke goal se judi hai: “${shorten(goal)}”`]);

  const dropped = candidates.find((c) => c.stops >= 2 && !c.skip && c.appeal > top.appeal);
  if (dropped && parts.length < 2) {
    parts.push([
      `“${shorten(dropped.book.title)}” kept stopping early, so here is a change`,
      `“${shorten(dropped.book.title)}” baar baar chhoot rahi thi, isliye kuch alag`,
    ]);
  }
  if (parts.length === 0) {
    parts.push(
      book.minutesLeft > 0 && minutesLeftNow(book) <= 15
        ? [`you can finish it in ${Math.ceil(minutesLeftNow(book))} minutes`, `yeh ${Math.ceil(minutesLeftNow(book))} minute mein poori ho jayegi`]
        : ['it is on your shelf and not started yet', 'yeh aapki shelf par hai, abhi shuru nahi hui'],
    );
  }
  const sentence = (i: 0 | 1, joiner: string) => {
    const text = parts.map((p) => p[i]).join(joiner);
    return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
  };

  return {
    book,
    reason: [sentence(0, ', and '), sentence(1, ', aur ')],
    from: goal ? 'goal' : due ? 'date' : null,
    splitOffer:
      assessment?.isLongUnsplit && assessment.hasLongDropOffPattern
        ? { bookId: book.id, recommendedParts: assessment.recommendedParts, minutesPerPart: assessment.minutesPerPart }
        : null,
  };
}

function toKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Said when it is the one book the reader put first. */
export const TOP_REASON: [string, string] = ['It is your top priority.', 'Yeh aapki sabse zaroori hai.'];

/** Said when the reader put this book on today themselves. */
export const CHOSEN_REASON: [string, string] = ['You chose this one for today.', 'Aapne aaj ke liye yahi chuni thi.'];
