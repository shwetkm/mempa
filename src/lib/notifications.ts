import type { CoachPreferences, DailyLogEntry, ReadingGoal } from '../types/mempa';
import { isInQuietHours } from './coach';
import { todayKey } from './gamification';

const LAST_NOTIFIED_DATE_KEY = 'mempa_last_notified_date_v1';

export type BrowserNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission as BrowserNotificationPermission;
}

export async function requestNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    const res = await window.Notification.requestPermission();
    return res as BrowserNotificationPermission;
  } catch {
    return getNotificationPermission();
  }
}

export function getLastNotifiedDate(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LAST_NOTIFIED_DATE_KEY);
  } catch {
    return null;
  }
}

export function markNotifiedToday(dateKey: string = todayKey()) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_NOTIFIED_DATE_KEY, dateKey);
  } catch {
    // ignore
  }
}

export function sendReadingReminderNotification(params: {
  title: string;
  body: string;
  tag?: string;
}): boolean {
  if (getNotificationPermission() !== 'granted') return false;
  try {
    const n = new window.Notification(params.title, {
      body: params.body,
      tag: params.tag || 'mempa-reading-rhythm',
      silent: false,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Evaluates whether a calm scheduled reminder should fire right now.
 * Strictly honors: opt-in enabled, granted permission, quiet hours, skipped rest days,
 * reminder frequency, and avoids double-notifying on the same day or after today's goal is met.
 */
export function shouldFireScheduledReminder(params: {
  coachPreferences: CoachPreferences;
  goal: ReadingGoal;
  dailyLog: Record<string, DailyLogEntry>;
  minutesToday: number;
  now?: Date;
  lastNotifiedDate?: string | null;
}): { shouldFire: boolean; reason: string } {
  const { coachPreferences, goal, dailyLog, minutesToday } = params;
  const now = params.now || new Date();
  const today = todayKey(now);

  if (!coachPreferences.notificationsEnabled || coachPreferences.reminderFrequency === 'off') {
    return { shouldFire: false, reason: 'Reminders disabled' };
  }
  if (getNotificationPermission() !== 'granted') {
    return { shouldFire: false, reason: 'Browser notification permission not granted' };
  }
  if (isInQuietHours(coachPreferences, now)) {
    return { shouldFire: false, reason: 'Inside quiet hours' };
  }
  if ((coachPreferences.skippedDates || []).includes(today)) {
    return { shouldFire: false, reason: 'Today marked as a guilt-free rest day' };
  }
  const lastNotified = params.lastNotifiedDate ?? getLastNotifiedDate();
  if (lastNotified === today) {
    return { shouldFire: false, reason: 'Already reminded today' };
  }
  const todayMins = Math.max(dailyLog[today]?.minutes || 0, Math.floor(minutesToday));
  if (todayMins >= Math.max(5, goal.dailyGoalMinutes || 10)) {
    return { shouldFire: false, reason: 'Today’s reading intention already met' };
  }

  // Respect reminderFrequency: weekly (Sun) or weekdays (Mon-Fri)
  const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
  if (coachPreferences.reminderFrequency === 'weekly' && dayOfWeek !== 0) {
    return { shouldFire: false, reason: 'Weekly schedule fires on Sundays' };
  }
  if (
    coachPreferences.reminderFrequency === 'weekdays' &&
    (dayOfWeek === 0 || dayOfWeek === 6)
  ) {
    return { shouldFire: false, reason: 'Weekdays schedule rests on weekends' };
  }

  // Check if current local time is within [ritualTime, ritualTime + 90 min]
  const [rh, rm] = (goal.ritualTime || '21:00').split(':').map((n) => Number(n) || 0);
  const ritualMins = rh * 60 + rm;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  if (nowMins < ritualMins || nowMins > ritualMins + 90) {
    return { shouldFire: false, reason: 'Outside scheduled reminder window' };
  }

  return { shouldFire: true, reason: 'Ready for calm scheduled reminder' };
}

export function buildCalmReminderCopy(params: {
  coachPreferences: CoachPreferences;
  goal: ReadingGoal;
  activeBookTitle?: string;
}): { title: string; body: string } {
  const { coachPreferences, goal } = params;
  const mins = goal.dailyGoalMinutes || 10;
  const cue = coachPreferences.habitCue || `${mins} minutes of calm reading`;
  const bookPart = params.activeBookTitle ? ` Continue “${params.activeBookTitle}” whenever you’re ready.` : '';

  if (coachPreferences.style === 'accountable') {
    return {
      title: `mempa · ${mins}-minute reading check-in`,
      body: `${cue}.${bookPart}`,
    };
  }
  if (coachPreferences.style === 'balanced') {
    return {
      title: 'mempa · Time for a short reading session',
      body: `${cue}.${bookPart}`,
    };
  }
  return {
    title: 'mempa · A quiet moment to read',
    body: `${cue} — or skip today guilt-free.${bookPart}`,
  };
}
