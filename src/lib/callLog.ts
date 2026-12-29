import type { CallLogEntry, GuidedSession, VoiceChatSession, VoiceCompanionTurn } from '../types/mempa';

export const MAX_CALLS = 60;
/** Reading this long after a call still counts as reading because of it. */
const AFTER_MS = 2 * 60 * 60_000;
/** Ringing again this soon, for example after a reload, is the same call. */
const SAME_RING_MS = 60 * 60_000;

const ms = (iso: string) => new Date(iso).getTime();

/** Newest first. A call already in the list is updated, not added twice. */
export function logCall(log: CallLogEntry[] = [], entry: CallLogEntry): CallLogEntry[] {
  const same = log.find((c) => c.id === entry.id || (c.where === 'screen' && entry.where === 'screen' && c.outcome === 'missed' && c.bookId === entry.bookId && Math.abs(ms(entry.at) - ms(c.at)) < SAME_RING_MS));
  return [entry, ...log.filter((c) => c !== same)].sort((a, b) => ms(b.at) - ms(a.at)).slice(0, MAX_CALLS);
}

/** The call that just ended. Anything said later belongs to another conversation. */
export function endCall(log: CallLogEntry[] = [], at: string): CallLogEntry[] {
  const open = log.find((c) => c.where === 'screen' && c.outcome === 'yes' && !c.endedAt);
  return open ? log.map((c) => (c === open ? { ...c, endedAt: at } : c)) : log;
}

export type CallStory = CallLogEntry & { minutesRead: number; words: VoiceCompanionTurn[] };

/** What was said comes from the saved conversations, so deleting those removes it here too. */
export function tellCalls(log: CallLogEntry[], sittings: GuidedSession[], conversations: VoiceChatSession[]): CallStory[] {
  const turns = conversations.flatMap((c) => c.turns).sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
  return log.map((call, i) => {
    const start = ms(call.at);
    const until = Math.min(start + AFTER_MS, i > 0 ? ms(log[i - 1].at) : Infinity);
    const lastWord = call.endedAt ? ms(call.endedAt) : until;
    return {
      ...call,
      minutesRead: sittings.filter((s) => ms(s.startedAt) >= start && ms(s.startedAt) < until).reduce((sum, s) => sum + s.readMinutes, 0),
      words: call.where === 'screen' && call.outcome === 'yes' ? turns.filter((w) => ms(w.createdAt) >= start && ms(w.createdAt) <= lastWord && w.text.trim()) : [],
    };
  });
}
