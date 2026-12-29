import type { GuidedSession, ReadingGoal } from '../types/mempa';

/** Up to three reading times a day. api/_lib/phoneCalls.js follows the same rules for real phone calls. */
export const MAX_TIMES = 3;
/** Closer than this, one call would run into the next */
const MIN_GAP = 60;

export const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const isTime = (time: unknown): time is string => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

/** Earliest first, each once */
export const tidyTimes = (times: unknown[]): string[] => [...new Set(times.filter(isTime))].sort().slice(0, MAX_TIMES);

export function areTooClose(times: string[]): boolean {
  const at = times.map(minuteOf).sort((a, b) => a - b);
  return at.some((m, i) => (i + 1 < at.length ? at[i + 1] - m < MIN_GAP : at.length > 1 && at[0] + 1440 - m < MIN_GAP));
}

/** `ritualTime` alone is what earlier versions keep. When it is not in the list, it was changed there and it wins. */
export function getCallTimes(goal: Pick<ReadingGoal, 'ritualTime' | 'callTimes'>): string[] {
  const first = isTime(goal.ritualTime) ? goal.ritualTime : '20:30';
  const all = tidyTimes(goal.callTimes || []);
  return all.includes(first) ? all : [first];
}

/** A sensible time to suggest next to the ones already chosen */
export const suggestTime = (times: string[]) => ['08:00', '13:00', '21:00', '18:00', '10:30'].find((c) => !areTooClose([...times, c])) || '08:00';

/** One time said aloud. It replaces a single time, and joins several. */
export function withTime(times: string[], time: string): string[] {
  if (times.length < 2) return [time];
  if (times.length < MAX_TIMES && !areTooClose([...times, time])) return tidyTimes([...times, time]);
  const nearest = times[nearestIndex(times, minuteOf(time))];
  const next = tidyTimes([...times.filter((x) => x !== nearest), time]);
  return areTooClose(next) ? times : next;
}

const nearestIndex = (times: string[], minute: number) =>
  times.reduce((best, x, i) => (Math.abs(minuteOf(x) - minute) < Math.abs(minuteOf(times[best]) - minute) ? i : best), 0);

const minuteOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();
const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Reading counts for the nearest time, so an evening call still comes after a morning read. */
export function isCovered(times: string[], time: string, sessions: Array<Pick<GuidedSession, 'startedAt'>>, now = new Date()): boolean {
  return sessions
    .map((s) => new Date(s.startedAt))
    .some((d) => isSameDay(d, now) && times[nearestIndex(times, minuteOfDay(d))] >= time);
}

export function nextCallTime(times: string[], sessions: Array<Pick<GuidedSession, 'startedAt'>>, now = new Date()): { time: string; isTomorrow: boolean } {
  const time = times.find((x) => minuteOf(x) > minuteOfDay(now) && !isCovered(times, x, sessions, now));
  return time ? { time, isTomorrow: false } : { time: times[0], isTomorrow: true };
}
