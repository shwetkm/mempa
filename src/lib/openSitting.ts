import type { ActiveSession } from '../components/MempaCallPanel';
import type { MempaCall } from './mempaCall';

const KEY = 'mempa_active_session_v1';
/** Survives a refresh, but not a new tab */
const TAB_KEY = 'mempa_sitting_here_v1';
/** Back after longer than this, it is a new sitting */
const RESUME_MS = 30 * 60_000;

type OpenSitting = { session: ActiveSession; seconds: number; call?: MempaCall | null; savedAt?: number };

/** Kept up to date while someone reads, so neither a refresh nor a closed tab loses the minutes. */
export function keepOpenSitting(sitting: OpenSitting) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...sitting, savedAt: Date.now() }));
    window.sessionStorage.setItem(TAB_KEY, sitting.session.id);
  } catch {
    // Private mode: a refresh simply ends this sitting.
  }
}

export const clearOpenSitting = () => window.localStorage.removeItem(KEY);

/** What was open before this page loaded. Read once: after this it is either running again or saved. */
export function takeOpenSitting(userId: string): (OpenSitting & { isResumable: boolean }) | null {
  try {
    const saved: OpenSitting | null = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (!saved?.session || saved.session.userId !== userId) return null;
    clearOpenSitting();
    const isSameTab = window.sessionStorage.getItem(TAB_KEY) === saved.session.id;
    return {
      ...saved,
      seconds: Number(saved.seconds) || 0,
      isResumable: isSameTab && Boolean(saved.call) && Date.now() - (saved.savedAt || 0) < RESUME_MS,
    };
  } catch {
    // Unreadable leftovers are not worth interrupting anyone for.
    return null;
  }
}
