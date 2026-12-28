import type { Book, GuidedSession, ReadingCommitment, ReadingPlannerSettings } from '../types/mempa';
import { estimateRemainingMinutesForScope, getAllActiveCommitments } from './commitments';
import { MAX_SESSION, MIN_SESSION } from './sessionPlan';

export const PLAN_DAYS = 28;
/** Longer than this is a "long read"; every third day goes to the other kind, so neither pile is forgotten. */
const LONG_READ = 60;
/** Minutes at a time for a book the reader finds too long */
export const SHORT_PART = 5;
/** Put off this many times, a book is worth asking about */
export const PUT_OFF_LIMIT = 3;
const MAX_PER_DAY = 3;
const DAY_MS = 86_400_000;

export const NO_PLANNER: ReadingPlannerSettings = { minutesPerDay: null, daysOff: [], startOn: [], later: [] };

export type PlanItem = { book: Book; minutes: number; finishes: boolean; chosenByReader: boolean };
export type PlanDay = { date: string; weekday: number; isOff: boolean; isDone: boolean; items: PlanItem[] };
export type LatePlan = { book: Book; targetDate: string; finishOn: string | null; minutesNeeded: number };
export type ReadingPlan = {
  days: PlanDay[];
  finishes: Array<{ book: Book; date: string }>;
  late: LatePlan[];
  /** Everything that does not fit in these four weeks, best first */
  waiting: Book[];
};

export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromKey = (key: string) => new Date(`${key}T12:00:00`);

export const minutesToFinish = (book: Book) =>
  Math.max(1, Math.round(book.minutesLeft > 0 ? book.minutesLeft : estimateRemainingMinutesForScope(book, 'whole_item')));

const median = (nums: number[]) => [...nums].sort((a, b) => a - b)[Math.floor(nums.length / 2)];
const isWeekend = (day: number) => day === 0 || day === 6;

/** Weekends get their own length, but only once real sittings show they are different. */
export function learnDailyMinutes(sessions: GuidedSession[], usual: number, limit: number | null): { weekday: number; weekend: number } {
  const recent = sessions.slice(0, 40);
  const read = (weekend: boolean) => recent.filter((s) => isWeekend(new Date(s.startedAt).getDay()) === weekend).map((s) => s.readMinutes);
  const [week, end] = [read(false), read(true)];
  const fit = (n: number) => Math.min(limit ?? MAX_SESSION, MAX_SESSION, Math.max(MIN_SESSION, Math.round(n)));
  if (week.length < 4 || end.length < 4 || Math.abs(median(end) - median(week)) < 4) return { weekday: fit(usual), weekend: fit(usual) };
  return { weekday: fit(usual), weekend: fit(median(end)) };
}

/** A weekday they have never read on, once there are at least three weeks to judge by. */
export function suggestDayOff(sessions: GuidedSession[], daysOff: number[], now = new Date()): number | null {
  const recent = sessions.filter((s) => now.getTime() - Date.parse(s.startedAt) < 42 * DAY_MS);
  if (recent.length < 9 || daysOff.length > 0) return null;
  const first = Math.min(...recent.map((s) => Date.parse(s.startedAt)));
  if (now.getTime() - first < 21 * DAY_MS) return null;
  const read = new Set(recent.map((s) => new Date(s.startedAt).getDay()));
  const never = [0, 1, 2, 3, 4, 5, 6].filter((d) => !read.has(d));
  return never.length === 1 ? never[0] : null;
}

/**
 * Lays out four weeks from the order Mempa would suggest books in.
 * The reader's own choices come first, then dates they want to finish by, then the best fit.
 */
export function buildReadingPlan(params: {
  /** Best first, as ranked by bookPick */
  ranked: Book[];
  commitments: ReadingCommitment[];
  settings: ReadingPlannerSettings;
  minutes: { weekday: number; weekend: number };
  minutesReadToday: number;
  now?: Date;
}): ReadingPlan {
  const { commitments, settings, minutesReadToday } = params;
  const now = params.now || new Date();
  const today = dateKey(now);
  const ranked = params.ranked.filter((b) => !settings.later.includes(b.id));
  const left = new Map(ranked.map((b) => [b.id, minutesToFinish(b)]));
  const startOn = new Map(settings.startOn.filter((s) => s.date >= today).map((s) => [s.bookId, s.date]));
  const targets = new Map(
    getAllActiveCommitments(commitments, ranked)
      .filter(({ commitment }) => commitment.status === 'active' && commitment.targetDate && commitment.targetDate >= today)
      .map(({ commitment }) => [commitment.bookId, commitment.targetDate as string]),
  );
  const planDays = new Map(
    getAllActiveCommitments(commitments, ranked)
      .filter(({ commitment }) => commitment.status === 'active')
      .map(({ commitment: c }) => [c.bookId, { weekdays: [1, 2, 3, 4, 5], weekends: [0, 6], three_per_week: [1, 3, 5], custom: c.scheduleDays?.length ? c.scheduleDays : null, daily: null }[c.cadence]]),
  );
  const minutesOn = (weekday: number) => settings.minutesPerDay ?? (isWeekend(weekday) ? params.minutes.weekend : params.minutes.weekday);
  const readingDaysUntil = (from: Date, target: string) => {
    let count = 0;
    for (const d = new Date(from); dateKey(d) <= target && count < 400; d.setDate(d.getDate() + 1)) {
      if (!settings.daysOff.includes(d.getDay())) count += 1;
    }
    return Math.max(1, count);
  };

  const finishes: ReadingPlan['finishes'] = [];
  const planned = new Set<string>();
  const days: PlanDay[] = [];
  for (let i = 0; i < PLAN_DAYS; i += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
    const date = dateKey(day);
    const weekday = day.getDay();
    const isChosen = (b: Book) => startOn.get(b.id) === date;
    // Something moved to a day off turns it back into a reading day.
    const isOff = settings.daysOff.includes(weekday) && !ranked.some(isChosen);
    const usual = minutesOn(weekday);
    let room = usual - (i === 0 ? minutesReadToday : 0);
    const isDone = i === 0 && minutesReadToday > 0 && room < MIN_SESSION;
    const items: PlanItem[] = [];
    if (!isOff && !isDone) {
      const isOtherDay = Math.floor(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / DAY_MS) % 3 === 2;
      while (room >= MIN_SESSION && items.length < MAX_PER_DAY) {
        const open = ranked.filter(
          (b) => (left.get(b.id) || 0) > 0 && (startOn.get(b.id) || '') <= date && (isChosen(b) || (planDays.get(b.id)?.includes(weekday) ?? true)) && !items.some((x) => x.book.id === b.id),
        );
        if (open.length === 0) break;
        const urgent = open
          .filter((b) => targets.has(b.id) && targets.get(b.id)! >= date)
          // It takes over once only one spare day is left before its date.
          .filter((b) => Math.ceil(left.get(b.id)! / usual) >= readingDaysUntil(day, targets.get(b.id)!) - 1)
          .sort((a, b) => targets.get(a.id)!.localeCompare(targets.get(b.id)!))[0];
        const isLong = (b: Book) => left.get(b.id)! > LONG_READ;
        const other = isOtherDay && items.length === 0 ? open.find((b) => isLong(b) !== isLong(open[0])) : undefined;
        const chosen = open.find(isChosen);
        const book = chosen || urgent || other || open[0];
        const remaining = left.get(book.id)!;
        // Never leave a scrap of a minute or two for another day.
        // A finish date needs the full time, so short parts wait until there is none.
        const most = settings.short?.includes(book.id) && !targets.has(book.id) ? Math.min(room, SHORT_PART) : room;
        const minutes = remaining - most < MIN_SESSION ? remaining : most;
        const finishes_ = minutes >= remaining;
        left.set(book.id, remaining - minutes);
        room -= minutes;
        planned.add(book.id);
        if (finishes_) finishes.push({ book, date });
        items.push({ book, minutes, finishes: finishes_, chosenByReader: book === chosen });
      }
    }
    days.push({ date, weekday, isOff, isDone, items });
  }

  const late: LatePlan[] = [];
  for (const [bookId, targetDate] of targets) {
    const book = ranked.find((b) => b.id === bookId)!;
    const finishOn = finishes.find((f) => f.book.id === bookId)?.date || null;
    if (finishOn ? finishOn <= targetDate : targetDate > days[PLAN_DAYS - 1].date) continue;
    late.push({ book, targetDate, finishOn, minutesNeeded: Math.ceil(minutesToFinish(book) / readingDaysUntil(now, targetDate)) });
  }
  return { days, finishes, late, waiting: ranked.filter((b) => !planned.has(b.id)) };
}

/** True when this move puts the book later than the plan had it. Bringing one forward is not putting it off. */
export function isPuttingOff(plan: ReadingPlan, bookId: string, date: string): boolean {
  const planned = plan.days.find((d) => d.items.some((x) => x.book.id === bookId))?.date;
  return Boolean(planned && date > planned);
}
