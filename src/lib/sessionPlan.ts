import type { Book, CoachPreferences, GuidedSession, StructuredMemoryItem, UserMemory } from '../types/mempa';
import { isCovered, minuteOf } from './callTimes';
import { todayKey } from './gamification';
import { SKIP_MEMORY_PREFIX } from './personalizationMemory';

export const MIN_SESSION = 3;
export const MAX_SESSION = 45;
const FIRST_SESSION = 8;
const DAY_MS = 86_400_000;

/** Fixed id: one memory that is kept up to date, never a growing pile of guesses. */
export const RHYTHM_MEMORY_ID = 'smem-reading-rhythm';

type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';
type Line = [en: string, hinglish: string];

export type SessionPlan = {
  minutes: number;
  /** Shown to the reader, so the number is never a mystery */
  reason: Line;
  /** Set when this one book keeps losing the reader */
  suggestSwitch: boolean;
};

const PART_LABEL: Record<DayPart, Line> = {
  morning: ['in the morning', 'subah'],
  afternoon: ['in the afternoon', 'dopahar mein'],
  evening: ['in the evening', 'shaam ko'],
  night: ['late at night', 'raat ko'],
};

export function getDayPart(date: Date): DayPart {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

const clamp = (n: number) => Math.min(MAX_SESSION, Math.max(MIN_SESSION, Math.round(n)));
const median = (nums: number[]) => {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const calendarDaysBetween = (from: Date, to: Date) =>
  Math.round(
    (new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime() -
      new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()) /
      DAY_MS,
  );

/** Only what the reader said or corrected counts as a rule. Mempa's own guesses do not. */
export function getStatedNotes(structured: StructuredMemoryItem[], user: UserMemory[]): string[] {
  return [
    ...structured
      .filter((m) => (m.origin === 'user_said' || m.userConfirmed || m.userCorrected) && !m.id.startsWith(SKIP_MEMORY_PREFIX))
      .map((m) => m.content),
    ...user.filter((m) => !m.autoLearned).map((m) => m.content),
  ];
}

const MINUTES = '(\\d{1,2})\\s*-?\\s*(?:min\\b|mins\\b|minutes?\\b|मिनट)';
const LIMIT_RE = new RegExp(
  `(?:only|just|at most|max(?:imum)?|no more than|under|sirf|bas|zyada se zyada|सिर्फ़?|बस|ज़्यादा से ज़्यादा)[^.\\d]{0,24}${MINUTES}|${MINUTES}\\s*(?:max|at most|only|se zyada nahi|से ज़्यादा नहीं)`,
  'iu',
);
const READ_CONTEXT_RE = /\b(read|reading|padh|session|sitting|book)|पढ़/iu;

/** "I only have 10 minutes to read" is a ceiling Mempa must respect. */
export function findStatedLimit(notes: string[]): number | null {
  const limits = notes
    .filter((n) => READ_CONTEXT_RE.test(n))
    .map((n) => n.match(LIMIT_RE))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => Number(m[1] ?? m[2]))
    .filter((n) => n >= MIN_SESSION && n <= MAX_SESSION);
  return limits.length > 0 ? Math.min(...limits) : null;
}

/** "I am tired after 9 PM" makes later sessions shorter. */
export function isStatedTiredTime(notes: string[], now: Date): boolean {
  return notes.some((note) => {
    if (!/\b(tired|sleepy|low energy|exhausted|thak|neend)|थक|नींद/iu.test(note)) return false;
    const m = note.match(/\bafter\s+(\d{1,2})(?::\d{2})?\s*(am|pm)?|(\d{1,2})\s*(?:baje|बजे)?\s*(?:ke baad|के बाद)/iu);
    if (!m) return /night|raat|रात/iu.test(note) && getDayPart(now) === 'night';
    const raw = Number(m[1] ?? m[3]);
    if (raw > 23) return false;
    const from = raw < 12 && (m[2] || 'pm').toLowerCase() === 'pm' ? raw + 12 : raw;
    return now.getHours() >= from || now.getHours() < 4;
  });
}

/** Two sessions that ended early, back to back, on the same book. */
const keepsStopping = (sessions: GuidedSession[], bookId: string) => {
  const own = sessions.filter((s) => s.bookId === bookId).slice(0, 3);
  return own.length === 3 && own.every((s) => s.outcome === 'stopped');
};

/**
 * Chooses the next session length from real sittings: longer when they go well, shorter when they do not,
 * gentle after a break. Changes stay small so reading never suddenly feels like work.
 */
export function planNextSession(params: {
  sessions: GuidedSession[];
  book: Pick<Book, 'id' | 'minutesLeft'> | null;
  notes: string[];
  now?: Date;
}): SessionPlan {
  const { book, notes } = params;
  const now = params.now || new Date();
  const sessions = [...params.sessions].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const [last, before] = sessions;
  const limit = findStatedLimit(notes);
  let minutes: number;
  let reason: Line;

  if (!last) {
    minutes = FIRST_SESSION;
    reason = ['A short start. Mempa will adjust as you read.', 'Chhoti shuruaat. Aage Mempa aapke hisaab se badlegi.'];
  } else {
    const planned = last.plannedMinutes;
    const read = last.readMinutes;
    if (last.outcome === 'stopped') {
      const twice = before?.outcome === 'stopped';
      minutes = twice ? (read + before.readMinutes) / 2 : (planned + read) / 2;
      minutes = Math.min(minutes, planned - 1);
      reason = twice
        ? ['Shorter, to match what has felt comfortable.', 'Thoda chhota, jitna aapko aaram se hota hai.']
        : ['A little shorter than last time.', 'Pichhli baar se thoda chhota.'];
    } else if (last.outcome === 'extended') {
      minutes = Math.max(planned + 1, Math.min(planned + (read - planned) * 0.6, planned * 1.4));
      reason = ['A little longer, because you kept going last time.', 'Thoda lamba, kyunki pichhli baar aap rukey nahi.'];
    } else if (before && before.outcome !== 'stopped' && before.plannedMinutes >= planned) {
      // One small step, and only after the current length has worked twice.
      minutes = planned + Math.max(1, planned * 0.08);
      reason = ['A little longer. Your last two went well.', 'Thoda lamba. Pichhle do session achhe gaye.'];
    } else {
      minutes = planned;
      reason = ['Same as last time. It worked.', 'Pichhli baar jitna hi. Woh sahi raha.'];
    }

    const gap = calendarDaysBetween(new Date(last.startedAt), now);
    if (gap >= 3) {
      minutes = Math.min(minutes, planned) * (gap >= 7 ? 0.5 : 0.7);
      reason = ['An easy one to get back into it.', 'Wapas shuru karne ke liye aasaan wala.'];
    }

    // Some hours are simply harder. Needs a real pattern before it counts.
    const part = getDayPart(now);
    const samePart = sessions.filter((s) => getDayPart(new Date(s.startedAt)) === part).slice(0, 6);
    const stops = samePart.filter((s) => s.outcome === 'stopped');
    if (samePart.length >= 3 && stops.length / samePart.length >= 0.6) {
      const usual = median(samePart.map((s) => s.readMinutes));
      if (usual < minutes) {
        minutes = usual;
        reason = [
          `Shorter, because you often stop early ${PART_LABEL[part][0]}.`,
          `Chhota, kyunki aap aksar ${PART_LABEL[part][1]} jaldi rukte ho.`,
        ];
      }
    }
  }

  if (isStatedTiredTime(notes, now)) {
    minutes *= 0.7;
    reason = ['Shorter, because you said you get tired at this hour.', 'Chhota, kyunki aapne kaha tha is waqt thakaan hoti hai.'];
  }
  if (limit !== null && minutes >= limit) {
    minutes = limit;
    reason = [`Kept to ${limit}, as you told Mempa.`, `${limit} hi rakha hai, jaisa aapne kaha tha.`];
  }
  const left = Math.ceil(book?.minutesLeft || 0);
  if (left >= 1 && left <= minutes) {
    minutes = left;
    reason = ['This is enough to finish it.', 'Itne mein yeh poori ho jayegi.'];
  }

  return {
    minutes: clamp(minutes),
    reason,
    suggestSwitch: Boolean(book && keepsStopping(sessions, book.id)),
  };
}

/** How much "a little more" adds. */
export const getExtraStep = (plannedMinutes: number) => Math.max(3, Math.round(plannedMinutes / 3));

/** Real reading time decides the outcome, not which button was pressed. */
export function getSessionOutcome(plannedMinutes: number, readMinutes: number): GuidedSession['outcome'] {
  if (readMinutes >= plannedMinutes + 2) return 'extended';
  return readMinutes >= plannedMinutes * 0.9 ? 'finished' : 'stopped';
}

/** What the sittings show, in one sentence for the reader and the voice agent. Null until there is a pattern. */
export function describeRhythm(sessions: GuidedSession[]): string | null {
  const recent = [...sessions].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)).slice(0, 12);
  if (recent.length < 3) return null;
  const usual = Math.max(1, Math.round(median(recent.map((s) => s.readMinutes))));
  const parts = (['morning', 'afternoon', 'evening', 'night'] as DayPart[])
    .map((part) => {
      const own = recent.filter((s) => getDayPart(new Date(s.startedAt)) === part);
      return { part, count: own.length, done: own.filter((s) => s.outcome !== 'stopped').length };
    })
    .filter((p) => p.count >= 2);
  const best = [...parts].sort((a, b) => b.done / b.count - a.done / a.count || b.count - a.count)[0];
  const hard = parts.find((p) => p.part !== best?.part && p.done / p.count <= 0.4);
  return [
    `You usually read for about ${usual} minutes at a time.`,
    best && best.done / best.count >= 0.6 ? `You finish most sessions ${PART_LABEL[best.part][0]}.` : '',
    hard ? `You often stop early ${PART_LABEL[hard.part][0]}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Minutes in the last 7 days and in the 7 before. Sittings and background reading time overlap,
 * so each day counts whichever is larger, never both.
 */
/** The last seven days, oldest first, for the small week chart. */
export function getLastSevenDays(
  logged: Array<{ localDate: string; durationSeconds: number }>,
  sittings: Array<Pick<GuidedSession, 'localDate' | 'readMinutes'>>,
  now = new Date(),
) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
    return { date, minutes: Math.round(minutesOn(todayKey(date), logged, sittings)) };
  });
}

function minutesOn(
  key: string,
  logged: Array<{ localDate: string; durationSeconds: number }>,
  sittings: Array<Pick<GuidedSession, 'localDate' | 'readMinutes'>>,
) {
  return Math.max(
    logged.filter((s) => s.localDate === key).reduce((sum, s) => sum + s.durationSeconds / 60, 0),
    sittings.filter((s) => s.localDate === key).reduce((sum, s) => sum + s.readMinutes, 0),
  );
}

export function getWeeklyMinutes(
  logged: Array<{ localDate: string; durationSeconds: number }>,
  sittings: Array<Pick<GuidedSession, 'localDate' | 'readMinutes'>>,
  now = new Date(),
) {
  const dayMinutes = (key: string) => minutesOn(key, logged, sittings);
  const week = (daysAgo: number) =>
    Math.round(
      Array.from({ length: 7 }, (_, i) =>
        dayMinutes(todayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo - i))),
      ).reduce((sum, m) => sum + m, 0),
    );
  return { thisWeek: week(0), lastWeek: week(7) };
}

const RING_WINDOW_MIN = 60;

/** Mempa rings once at each chosen time, and not when the reader has read around it or said no. */
export function shouldRing(params: {
  coach: CoachPreferences;
  callTimes: string[];
  sessions: GuidedSession[];
  /** `until`: calls up to this minute of the day are dealt with. Without it, the whole day is. */
  callState: { date: string; answered?: boolean; until?: number } | null;
  now?: Date;
}): boolean {
  const { coach, callTimes, sessions, callState } = params;
  const now = params.now || new Date();
  const today = todayKey(now);
  if (!coach.notificationsEnabled || coach.reminderFrequency === 'off') return false;
  if (coach.skippedDates?.includes(today)) return false;
  const day = now.getDay();
  if (coach.reminderFrequency === 'weekdays' && (day === 0 || day === 6)) return false;
  if (coach.reminderFrequency === 'weekly' && day !== 0) return false;
  const done = callState?.date === today && callState.answered ? (callState.until ?? 1439) : -1;
  return callTimes.some((time) => {
    const late = now.getHours() * 60 + now.getMinutes() - minuteOf(time);
    return late >= 0 && late <= RING_WINDOW_MIN && minuteOf(time) > done && !isCovered(callTimes, time, sessions, now);
  });
}

/** A single call the reader asked for: "in 30 minutes", or by voice. Expires if the browser was closed too long. */
export function isOneOffDue(at: number | null, now = Date.now()): boolean {
  return at !== null && now >= at && now <= at + RING_WINDOW_MIN * 60_000;
}

/** Said when the minutes come from the reader's own plan. */
export const PLANNED_MINUTES_REASON: [string, string] = ['The time you set in your plan.', 'Jo time aapne plan mein rakha hai.'];

/** Said when the reader told Mempa a book feels too long. */
export const SHORT_PART_REASON: [string, string] = ['A short part, as you asked.', 'Chhota hissa, jaisa aapne kaha.'];
