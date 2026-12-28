import type {
  AccountabilityCheckInRecord,
  Book,
  EpistemicStage,
  ReadingCommitment,
  ReadingSessionRecord,
  RecallSession,
  StructuredMemoryCategory,
  StructuredMemoryItem,
  StructuredMemoryOrigin,
  UserMemory,
} from '../types/mempa';
import { formatCommitmentDate } from './commitments';

export const MEMORY_CATEGORY_META: Record<
  StructuredMemoryCategory,
  { label: string; description: string }
> = {
  learned: {
    label: 'Learned',
    description: 'Ideas and concepts grounded in passages you read or recalled.',
  },
  personal: {
    label: 'Personal',
    description: 'Your own reflections, interpretations, preferences, and obstacles.',
  },
  connected: {
    label: 'Connected',
    description: 'Evidence-backed relationships between ideas across your readings.',
  },
  evolving: {
    label: 'Evolving',
    description: 'How your understanding or perspective has shifted over time.',
  },
  applied: {
    label: 'Applied',
    description: 'Ideas you explicitly reported applying in real life.',
  },
};

export const MEMORY_ORIGIN_LABELS: Record<StructuredMemoryOrigin, string> = {
  user_said: 'You said',
  observed_activity: 'Observed reading',
  system_inferred: 'Mempa inferred',
};

export const EPISTEMIC_STAGE_LABELS: Record<EpistemicStage, string> = {
  saved: 'Saved',
  read: 'Read',
  understood: 'Understood',
  recalled: 'Recalled',
  applied: 'Applied',
};

/**
 * Enforces strict epistemic integrity:
 * - Never labels a memory as `applied` unless the user explicitly said or confirmed it.
 * - Never labels a memory as `recalled` unless backed by recall/review evidence or explicit user confirmation.
 */
export function enforceEpistemicHonesty(
  item: Omit<StructuredMemoryItem, 'id' | 'createdAt' | 'updatedAt'>,
): Omit<StructuredMemoryItem, 'id' | 'createdAt' | 'updatedAt'> {
  let stage: EpistemicStage = item.epistemicStage;
  if (stage === 'applied' && item.origin !== 'user_said' && !item.userConfirmed) {
    stage = 'understood';
  }
  if (stage === 'recalled' && item.origin === 'system_inferred' && !item.userConfirmed) {
    stage = 'read';
  }
  return {
    ...item,
    epistemicStage: stage,
    confidence: Math.max(0.1, Math.min(1, Number(item.confidence.toFixed(2)))),
  };
}

/**
 * Derives an honest, evidence-backed view of all structured memories by combining
 * explicitly persisted `structuredMemories` with real user-authored reflections,
 * verified recalls, and real user-applied ideas (never fabricating missing entries).
 */
export function collectUnifiedStructuredMemories(params: {
  structuredMemories: StructuredMemoryItem[];
  books: Book[];
  recalls: RecallSession[];
  userMemories: UserMemory[];
}): StructuredMemoryItem[] {
  const { structuredMemories, books, recalls, userMemories } = params;
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const existingIds = new Set(structuredMemories.map((m) => m.id));
  const derived: StructuredMemoryItem[] = [...structuredMemories];

  // 1. Real user-authored recalls -> 'learned' (and 'applied' ONLY if user explicitly reported & confirmed applying it)
  for (const r of recalls) {
    const recallMemId = `derived-recall-${r.id}`;
    if (!existingIds.has(recallMemId) && (r.memoryCrystal || r.transcript)) {
      const hasApplied = Boolean(r.appliedConfirmed && r.userApplicationExample?.trim());
      derived.push({
        id: recallMemId,
        category: hasApplied ? 'applied' : 'learned',
        // The reader's own words are the memory. Mempa's one-line summary is only a fallback, and labelled as ours.
        origin: r.transcript?.trim() ? 'user_said' : 'system_inferred',
        epistemicStage: hasApplied ? 'applied' : 'recalled',
        content: hasApplied
          ? `${r.transcript?.trim() || r.memoryCrystal} — Applied: ${r.userApplicationExample}`
          : r.transcript?.trim() || r.memoryCrystal,
        evidenceQuote: r.sourceQuote || r.transcript.slice(0, 180),
        sourceBookId: r.bookId,
        sourceBookTitle: r.bookTitle,
        confidence: Math.max(0.6, Math.min(1, (r.retentionPct || 75) / 100)),
        userConfirmed: true,
        createdAt: r.createdAt,
        updatedAt: r.createdAt,
      });
    }
  }

  // 2. Real user-written notes & personal reflections -> 'personal'
  for (const b of books) {
    if (b.archived) continue;
    for (const n of b.notes || []) {
      if (n.deleted || !n.text?.trim()) continue;
      const noteMemId = `derived-note-${b.id}-${n.id}`;
      if (existingIds.has(noteMemId)) continue;
      derived.push({
        id: noteMemId,
        category: 'personal',
        origin: 'user_said',
        epistemicStage: b.progressPct > 0 ? 'read' : 'saved',
        content: n.text.trim(),
        evidenceQuote: n.chapterOrSection ? `${b.title} · ${n.chapterOrSection}` : b.title,
        sourceBookId: b.id,
        sourceBookTitle: b.title,
        confidence: 1.0,
        userConfirmed: true,
        createdAt: n.createdAt,
        updatedAt: n.createdAt,
      });
    }
  }

  // 3. Legacy UserMemory preferences/obstacles/facts -> 'personal' (preserving exact origin)
  for (const um of userMemories) {
    if (um.confirmationStatus === 'dismissed') continue;
    const legacyId = `derived-um-${um.id}`;
    if (existingIds.has(legacyId)) continue;
    const origin: StructuredMemoryOrigin =
      um.provenanceType === 'explicit'
        ? 'user_said'
        : um.provenanceType === 'observed'
          ? 'observed_activity'
          : 'system_inferred';
    const srcBook = um.sourceBookId ? bookMap.get(um.sourceBookId) : undefined;
    derived.push({
      id: legacyId,
      category: um.category === 'tension' ? 'evolving' : 'personal',
      origin,
      epistemicStage: origin === 'user_said' ? 'understood' : 'read',
      content: um.content,
      evidenceQuote: um.evidence,
      sourceBookId: um.sourceBookId,
      sourceBookTitle: srcBook?.title,
      confidence: typeof um.confidence === 'number' ? um.confidence : origin === 'user_said' ? 0.95 : 0.72,
      userConfirmed: um.confirmationStatus === 'confirmed' || origin === 'user_said',
      createdAt: um.createdAt,
      updatedAt: um.updatedAt,
    });
  }

  return derived.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/**
 * Builds a grounded, provenance-labeled cross-session memory summary for Sarvam 105B
 * so Mempa remembers commitments, actual sessions, missed check-ins, reflections, and obstacles
 * while strictly separating user-said facts from observed activity and tentative inferences.
 */
export function retrieveCrossSessionMemoryContext(params: {
  structuredMemories: StructuredMemoryItem[];
  books: Book[];
  commitments: ReadingCommitment[];
  readingSessions: ReadingSessionRecord[];
  checkIns: AccountabilityCheckInRecord[];
  focusBookId?: string | null;
}): string {
  const { structuredMemories, books, commitments, readingSessions, checkIns, focusBookId } = params;
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const sections: string[] = [];

  // 1. Active & paused commitments
  const activeCommits = commitments.filter((c) => c.status === 'active' || c.status === 'paused');
  if (activeCommits.length > 0) {
    sections.push(
      '[OBSERVED COMMITMENTS]\n' +
        activeCommits
          .slice(0, 5)
          .map((c) => {
            const b = bookMap.get(c.bookId);
            return `- "${b?.title || c.bookId}" (${c.status}, ${b?.progressPct ?? 0}% read): ${c.targetMinutesPerSession}m/session (${c.cadence}, ${c.preferredTimeWindow}), target ${formatCommitmentDate(c.targetDate)}${c.obstacle ? `, user-stated obstacle: "${c.obstacle}"` : ''}`;
          })
          .join('\n'),
    );
  }

  // 2. Recent accountability check-ins (missed sessions / reschedules)
  if (checkIns.length > 0) {
    sections.push(
      '[OBSERVED ACCOUNTABILITY HISTORY]\n' +
        checkIns
          .slice(0, 4)
          .map((ci) => {
            const b = bookMap.get(ci.bookId);
            return `- ${ci.checkinDate} (${ci.triggerReason} -> ${ci.resolution}) on "${b?.title || ci.bookId}"${ci.userNote ? `: user said "${ci.userNote}"` : ''}`;
          })
          .join('\n'),
    );
  }

  // 3. Recent real reading sessions
  if (readingSessions.length > 0) {
    const recentMins = readingSessions
      .slice(0, 5)
      .map((s) => {
        const b = bookMap.get(s.bookId);
        return `- ${s.localDate}: ${Math.max(1, Math.round(s.durationSeconds / 60))}m on "${b?.title || s.bookId}"`;
      });
    sections.push('[OBSERVED READING SESSIONS]\n' + recentMins.join('\n'));
  }

  // 4. Structured memories (prioritizing focusBookId + user-confirmed)
  const prioritized = [...structuredMemories].sort((a, b) => {
    const aFocus = focusBookId && a.sourceBookId === focusBookId ? 1 : 0;
    const bFocus = focusBookId && b.sourceBookId === focusBookId ? 1 : 0;
    if (aFocus !== bFocus) return bFocus - aFocus;
    if (a.origin === 'user_said' && b.origin !== 'user_said') return -1;
    if (b.origin === 'user_said' && a.origin !== 'user_said') return 1;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });

  if (prioritized.length > 0) {
    sections.push(
      '[PERSISTENT MEMORY — RESPECT ORIGIN & EPISTEMIC STAGE]\n' +
        prioritized
          .slice(0, 8)
          .map(
            (m) =>
              `- [${MEMORY_ORIGIN_LABELS[m.origin].toUpperCase()} | ${m.category.toUpperCase()} | stage:${m.epistemicStage}] ${m.content}${m.sourceBookTitle ? ` (Source: ${m.sourceBookTitle})` : ''}`,
          )
          .join('\n'),
    );
  }

  sections.push(
    '[HONESTY RULE] Never claim the user read, understood, recalled, or applied something unless supported by the observed/user-said records above.',
  );

  return sections.join('\n\n');
}
