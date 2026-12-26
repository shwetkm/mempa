import type { VoiceChatSession, VoiceCompanionTurn } from '../types/mempa';

/** Auto-start a fresh chat session when returning after 30 minutes of inactivity. */
export const VOICE_SESSION_IDLE_MS = 30 * 60 * 1000;
export const MAX_VOICE_SESSIONS = 25;
export const MAX_TURNS_PER_SESSION = 50;

export function createVoiceChatSession(initialTitle = 'New conversation'): VoiceChatSession {
  const now = new Date().toISOString();
  return {
    id: `vsess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: initialTitle,
    startedAt: now,
    updatedAt: now,
    summary: '',
    turns: [],
  };
}

export function deriveSessionTitle(turns: VoiceCompanionTurn[], fallback = 'New conversation'): string {
  const firstUser = turns.find((t) => t.role === 'user' && t.text.trim().length > 0);
  if (!firstUser) return fallback;
  const clean = firstUser.text.replace(/\s+/g, ' ').trim();
  return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean;
}

export function buildSessionSummary(turns: VoiceCompanionTurn[]): string {
  if (turns.length === 0) return '';
  const userLines = turns
    .filter((t) => t.role === 'user')
    .slice(-4)
    .map((t) => t.text.replace(/\s+/g, ' ').trim().slice(0, 95));
  const mempaLines = turns
    .filter((t) => t.role === 'mempa')
    .slice(-2)
    .map((t) => t.text.replace(/\s+/g, ' ').trim().slice(0, 110));
  const actions = turns
    .flatMap((t) => t.toolActions || [])
    .map((a) => (a.detail ? `${a.label} (${a.detail})` : a.label))
    .slice(-4);

  const parts: string[] = [];
  if (userLines.length > 0) parts.push(`User discussed: ${userLines.join(' | ')}`);
  if (actions.length > 0) parts.push(`Actions taken: ${actions.join(', ')}`);
  if (mempaLines.length > 0) parts.push(`Mempa noted: ${mempaLines[mempaLines.length - 1]}`);
  return parts.join(' ; ').slice(0, 420);
}

/**
 * Formats compact cross-session history from previous chat sessions
 * so the Voice Agent remembers earlier conversations even inside a brand-new session.
 */
export function buildPastSessionsContext(
  sessions: VoiceChatSession[] | undefined,
  activeSessionId: string | null | undefined,
): Array<{ id: string; title: string; updatedAt: string; summary: string }> {
  if (!Array.isArray(sessions) || sessions.length === 0) return [];
  return sessions
    .filter((s) => s.id !== activeSessionId && s.turns.length > 0)
    .slice(0, 6)
    .map((s) => ({
      id: s.id,
      title: s.title,
      updatedAt: s.updatedAt,
      summary: s.summary || buildSessionSummary(s.turns),
    }))
    .filter((s) => s.summary.length > 0);
}

/**
 * Normalizes persisted voice sessions + legacy flat turns on app load.
 * If the latest session has messages and is older than VOICE_SESSION_IDLE_MS,
 * automatically starts a fresh clean active session while keeping prior sessions intact.
 */
export function hydrateVoiceSessions(params: {
  rawSessions?: unknown;
  legacyTurns?: VoiceCompanionTurn[];
  rawActiveId?: string | null;
}): {
  voiceChatSessions: VoiceChatSession[];
  activeVoiceSessionId: string;
  activeTurns: VoiceCompanionTurn[];
} {
  const cleanTurns = (arr: unknown): VoiceCompanionTurn[] =>
    Array.isArray(arr)
      ? (arr as VoiceCompanionTurn[])
          .filter((t) => t && typeof t.text === 'string' && !/^\s*\{\s*"toolCalls"/.test(t.text))
          .slice(-MAX_TURNS_PER_SESSION)
      : [];

  let sessions: VoiceChatSession[] = [];
  if (Array.isArray(params.rawSessions) && params.rawSessions.length > 0) {
    sessions = (params.rawSessions as VoiceChatSession[])
      .filter((s) => s && typeof s.id === 'string')
      .map((s) => {
        const turns = cleanTurns(s.turns);
        return {
          id: s.id,
          title: typeof s.title === 'string' && s.title.trim() ? s.title : deriveSessionTitle(turns),
          startedAt: s.startedAt || turns[0]?.createdAt || new Date().toISOString(),
          updatedAt: s.updatedAt || turns[turns.length - 1]?.createdAt || new Date().toISOString(),
          summary: s.summary || buildSessionSummary(turns),
          turns,
        };
      })
      .slice(0, MAX_VOICE_SESSIONS);
  } else if (params.legacyTurns && params.legacyTurns.length > 0) {
    const cleaned = cleanTurns(params.legacyTurns);
    if (cleaned.length > 0) {
      sessions = [
        {
          id: `vsess-legacy-${Date.now()}`,
          title: deriveSessionTitle(cleaned, 'Earlier conversation'),
          startedAt: cleaned[0].createdAt || new Date().toISOString(),
          updatedAt: cleaned[cleaned.length - 1].createdAt || new Date().toISOString(),
          summary: buildSessionSummary(cleaned),
          turns: cleaned,
        },
      ];
    }
  }

  let active =
    (params.rawActiveId && sessions.find((s) => s.id === params.rawActiveId)) || sessions[0] || null;

  // Auto-open a fresh clean session if the most recent non-empty session is older than 30 min
  if (active && active.turns.length > 0) {
    const lastTs = Date.parse(active.updatedAt || '');
    if (!Number.isNaN(lastTs) && Date.now() - lastTs > VOICE_SESSION_IDLE_MS) {
      const fresh = createVoiceChatSession();
      sessions = [fresh, ...sessions].slice(0, MAX_VOICE_SESSIONS);
      active = fresh;
    }
  }

  if (!active) {
    const fresh = createVoiceChatSession();
    sessions = [fresh];
    active = fresh;
  }

  return {
    voiceChatSessions: sessions,
    activeVoiceSessionId: active.id,
    activeTurns: active.turns,
  };
}
