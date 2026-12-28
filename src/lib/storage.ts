import type { Book, MempaReadState, RecallSession, ReviewEvent, ReviewSchedule, UserMemory } from '../types/mempa';
import { createDemoState } from '../data/demoLibrary';
import { createSarvamDemoState } from '../data/sarvamDemoLibrary';
import { DEFAULT_COACH_PREFERENCES, getBookCollectionIds, inferSourceType } from './coach';
import { createFreshDailyQuests, syncStreakAndQuests, todayKey } from './gamification';
import { RECALL_PASS_THRESHOLD } from './srs';
import { hydrateVoiceSessions } from './voiceSessions';

const DEFAULT_LANGUAGE_PREFS = {
  preferredExplanationLanguage: 'en-IN' as const,
  preferredExplanationStyle: 'code-mixed' as const,
  preferredAudioLanguage: 'en-IN' as const,
  preferredTtsSpeaker: 'simran_en_customer',
};

function inferBookFormat(book: Book): Book['format'] {
  if (book.format) return book.format;
  if (book.sourceKind === 'web-article') return 'web_article';
  if (book.pdfStorageKey) return 'pdf';
  if (book.sourceKind === 'scanned-page') return 'scanned_page';
  if (book.languageLabel?.toLowerCase().includes('kindle')) return 'kindle';
  if (book.languageLabel?.toLowerCase().includes('epub')) return 'epub';
  return 'digital_book';
}

function backfillReviewEvents(recalls: RecallSession[]): ReviewEvent[] {
  return recalls.map((r) => ({
    id: `ev-${r.id}`,
    bookId: r.bookId,
    takeawayId: r.id,
    reviewSurface: 'chapter_recall',
    chapterOrSection: r.chapterOrSection || r.chapterTitle,
    pageNumber: r.pageNumber,
    promptQuestion: r.promptQuestion,
    userResponse: r.transcript,
    detectedLanguage: r.detectedLanguage,
    inputModality: r.inputModality || 'text',
    coreIdeaProb: r.prismAnswers?.core_idea_grasped?.noul,
    masteryScore: r.prismAnswers?.mastery_level?.score,
    memoryGap: r.prismAnswers?.memory_gap?.choice,
    retentionPct: r.retentionPct,
    passed: r.retentionPct >= RECALL_PASS_THRESHOLD,
    intervalAfterDays: r.nextReviewDays,
    modelLatencyMs: r.prismLatencyMs,
    reviewedAt: r.createdAt,
  }));
}

function backfillReviewSchedules(books: Book[], events: ReviewEvent[]): ReviewSchedule[] {
  const eventsByBook = new Map<string, ReviewEvent[]>();
  for (const ev of events) {
    const arr = eventsByBook.get(ev.bookId) || [];
    arr.push(ev);
    eventsByBook.set(ev.bookId, arr);
  }
  const schedules: ReviewSchedule[] = [];
  for (const book of books) {
    const bookEvents = (eventsByBook.get(book.id) || []).sort(
      (a, b) => (Date.parse(b.reviewedAt) || 0) - (Date.parse(a.reviewedAt) || 0),
    );
    const latest = bookEvents[0];
    if (!latest && !book.dueAt) continue;
    schedules.push({
      id: `sched-${book.id}`,
      bookId: book.id,
      takeawayId: latest?.takeawayId || null,
      lastReviewEventId: latest?.id || null,
      status: book.readingMode === 'leisure' || book.readingMode === 'reflect' ? 'paused' : 'active',
      intervalDays: Math.max(1, book.nextReviewDays || latest?.intervalAfterDays || 1),
      stability: Math.max(1.8, (book.nextReviewDays || 1) * 1.35),
      reviewCount: bookEvents.length,
      lapseCount: bookEvents.filter((e) => !e.passed).length,
      lastRetentionPct: latest ? latest.retentionPct : null,
      lastReviewedAt: latest?.reviewedAt || book.lastReviewedAt,
      dueAt: book.dueAt || new Date().toISOString(),
      updatedAt: latest?.reviewedAt || new Date().toISOString(),
    });
  }
  return schedules;
}

const STORAGE_KEY = 'mempa_read_sarvam_v3';
const SARVAM_DEMO_STORAGE_KEY = 'mempa_demo_sarvam_v2';
const LEGACY_KEYS = ['mempa_read_sarvam_v2', 'mempa_read_sarvam_v1'] as const;

export type SaveStateResult = {
  ok: boolean;
  warning?: string;
};

function clearLegacyStorageKeys() {
  try {
    LEGACY_KEYS.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function loadMempaState(): MempaReadState {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem('mempa_read_sarvam_v2') ||
      window.localStorage.getItem('mempa_read_sarvam_v1');
    if (!raw) {
      return {
        ...createDemoState(),
        readerProfile: {
          readerTypes: ['deep-learner'],
          topics: [],
          formats: ['Books & PDFs', 'Web Articles & Newsletters'],
          onboardingCompleted: false,
          updatedAt: new Date().toISOString(),
        },
      };
    }
    const parsed = JSON.parse(raw) as Partial<MempaReadState>;
    if (!parsed || !Array.isArray(parsed.books)) {
      return createDemoState();
    }
    const base = createDemoState();
    const seenIds = new Set<string>();
    const normalizedBooks = parsed.books
      .filter((book) => {
        if (!book || !book.id || seenIds.has(book.id)) return false;
        seenIds.add(book.id);
        return true;
      })
      .map((book) => {
      const chapters =
        Array.isArray(book.chapters) && book.chapters.length > 0
          ? book.chapters
          : [
              {
                id: `${book.id}-ch1`,
                title: book.chapterTitle || 'Chapter 1',
                minutes: book.minutesLeft || 8,
                completed: Boolean(book.finished),
                blocks: book.blocks || [],
                scannedImageUrl: book.scannedImageUrl,
              },
            ];
      const colIds = getBookCollectionIds(book);
      return {
        ...book,
        format: inferBookFormat(book),
        sourceType: inferSourceType(book),
        collectionIds: colIds,
        collectionId: colIds[0] ?? null,
        sourceLanguage: book.sourceLanguage || book.language,
        firstEncounteredAt: book.firstEncounteredAt || book.lastOpenedAt || new Date().toISOString(),
        retentionPct: typeof book.retentionPct === 'number' ? book.retentionPct : null,
        chapters,
        activeChapterId: book.activeChapterId || chapters[0].id,
        blocks: (chapters.find((c) => c.id === book.activeChapterId) || chapters[0]).blocks,
      };
    });

    const resolvedRecalls = Array.isArray(parsed.recalls) ? parsed.recalls : base.recalls;
    const resolvedEvents = Array.isArray(parsed.reviewEvents)
      ? parsed.reviewEvents
      : backfillReviewEvents(resolvedRecalls);

    // Ensure books without any real ReviewEvent do not retain legacy ghost retentionPct scores
    const latestEventByBook = new Map<string, ReviewEvent>();
    for (const ev of [...resolvedEvents].sort(
      (a, b) => (Date.parse(b.reviewedAt) || 0) - (Date.parse(a.reviewedAt) || 0),
    )) {
      if (!latestEventByBook.has(ev.bookId)) latestEventByBook.set(ev.bookId, ev);
    }
    const evidenceBackedBooks = normalizedBooks.map((book) => {
      const latestEv = latestEventByBook.get(book.id);
      return {
        ...book,
        retentionPct: latestEv ? latestEv.retentionPct : null,
      };
    });

    const resolvedSchedules = Array.isArray(parsed.reviewSchedules)
      ? parsed.reviewSchedules
      : backfillReviewSchedules(evidenceBackedBooks, resolvedEvents);

    const normalizedMemories: UserMemory[] = (
      Array.isArray(parsed.userMemories) ? parsed.userMemories : base.userMemories || []
    ).map((m) => ({
      ...m,
      provenanceType: m.provenanceType || (m.autoLearned ? 'inferred' : 'explicit'),
      confirmationStatus:
        m.confirmationStatus || (m.autoLearned ? 'pending_confirmation' : 'confirmed'),
      sourceExplanation: m.sourceExplanation || m.evidence || '',
    }));

    const merged: MempaReadState = {
      goal: {
        ...base.goal,
        ...(parsed.goal || {}),
        streakFreezes: parsed.goal?.streakFreezes ?? 2,
        lastActiveDate: parsed.goal?.lastActiveDate || todayKey(),
      },
      gamification: {
        ...base.gamification,
        ...(parsed.gamification || {}),
        dailyQuests: parsed.gamification?.dailyQuests || createFreshDailyQuests(),
      },
      preferences: parsed.preferences || base.preferences,
      languagePreferences: {
        ...DEFAULT_LANGUAGE_PREFS,
        ...(parsed.languagePreferences || {}),
      },
      dailyLog: parsed.dailyLog || base.dailyLog,
      knowledgeGraph: parsed.knowledgeGraph || base.knowledgeGraph,
      collections: Array.isArray(parsed.collections) ? parsed.collections : base.collections,
      readerProfile: parsed.readerProfile
        ? {
            ...parsed.readerProfile,
            readerTypes:
              Array.isArray(parsed.readerProfile.readerTypes) && parsed.readerProfile.readerTypes.length > 0
                ? parsed.readerProfile.readerTypes
                : parsed.readerProfile.readerType
                  ? [parsed.readerProfile.readerType]
                  : ['deep-learner'],
          }
        : {
            readerTypes: ['deep-learner'],
            topics: ['Psychology & Mind', 'Philosophy'],
            formats: ['Books & PDFs', 'Web Articles & Newsletters'],
            onboardingCompleted: true,
            updatedAt: new Date().toISOString(),
          },
      userMemories: normalizedMemories,
      autoLearnMemory: parsed.autoLearnMemory ?? base.autoLearnMemory ?? true,
      reviewEvents: resolvedEvents,
      reviewSchedules: resolvedSchedules,
      knowledgeBriefs: Array.isArray(parsed.knowledgeBriefs) ? parsed.knowledgeBriefs : [],
      assistantThreads: Array.isArray(parsed.assistantThreads) ? parsed.assistantThreads : [],
      readingSessions: Array.isArray(parsed.readingSessions) ? parsed.readingSessions : [],
      guidedSessions: Array.isArray(parsed.guidedSessions) ? parsed.guidedSessions.slice(0, 120) : [],
      rhythmMemoryOff: Boolean(parsed.rhythmMemoryOff),
      bookSkips: Array.isArray(parsed.bookSkips) ? parsed.bookSkips : [],
      goalFits: Array.isArray(parsed.goalFits?.fits) ? parsed.goalFits : undefined,
      readingCommitments: Array.isArray(parsed.readingCommitments)
        ? parsed.readingCommitments.filter(
            (c) => c && typeof c.id === 'string' && evidenceBackedBooks.some((b) => b.id === c.bookId),
          )
        : [],
      ...(() => {
        const legacyTurns = Array.isArray(parsed.voiceCompanionTurns)
          ? parsed.voiceCompanionTurns
              .filter((t) => t && typeof t.text === 'string' && !/^\s*\{\s*"toolCalls"/.test(t.text))
              .slice(-60)
          : [];
        const hydrated = hydrateVoiceSessions({
          rawSessions: parsed.voiceChatSessions,
          legacyTurns,
          rawActiveId: parsed.activeVoiceSessionId,
        });
        return {
          voiceChatSessions: hydrated.voiceChatSessions,
          activeVoiceSessionId: hydrated.activeVoiceSessionId,
          voiceCompanionTurns: hydrated.activeTurns,
        };
      })(),
      structuredMemories: Array.isArray(parsed.structuredMemories) ? parsed.structuredMemories : [],
      derivedInsights: Array.isArray(parsed.derivedInsights) ? parsed.derivedInsights.slice(0, 60) : [],
      livingThemeSyntheses:
        parsed.livingThemeSyntheses && typeof parsed.livingThemeSyntheses === 'object'
          ? parsed.livingThemeSyntheses
          : {},
      accountabilityCheckIns: Array.isArray(parsed.accountabilityCheckIns) ? parsed.accountabilityCheckIns.slice(0, 80) : [],
      coachPreferences: {
        ...DEFAULT_COACH_PREFERENCES,
        ...(parsed.coachPreferences || {}),
      },
      feedbackLog: Array.isArray(parsed.feedbackLog) ? parsed.feedbackLog : [],
      weeklyReflections: Array.isArray(parsed.weeklyReflections) ? parsed.weeklyReflections : [],
      isSampleShelf: parsed.isSampleShelf ?? false,
      books: evidenceBackedBooks,
      recalls: resolvedRecalls,
      sparks: Array.isArray(parsed.sparks) ? parsed.sparks : base.sparks,
    };
    return syncStreakAndQuests(merged);
  } catch {
    return createDemoState();
  }
}

/**
 * Trims oversized inline base64 data-URI images only if localStorage hits quota,
 * preserving all books, highlights, notes, recalls, and progress.
 */
function createCompactStateForStorage(state: MempaReadState): MempaReadState {
  const trimDataUrl = (url?: string) => (url && url.startsWith('data:image/') && url.length > 40_000 ? undefined : url);
  return {
    ...state,
    books: state.books.map((b) => ({
      ...b,
      coverImage: trimDataUrl(b.coverImage),
      scannedImageUrl: trimDataUrl(b.scannedImageUrl),
      blocks: b.blocks.map((blk) =>
        blk.imageUrl && blk.imageUrl.startsWith('data:image/') && blk.imageUrl.length > 40_000
          ? { ...blk, imageUrl: undefined }
          : blk,
      ),
      chapters: b.chapters.map((ch) => ({
        ...ch,
        heroImage: trimDataUrl(ch.heroImage),
        scannedImageUrl: trimDataUrl(ch.scannedImageUrl),
        blocks: ch.blocks.map((blk) =>
          blk.imageUrl && blk.imageUrl.startsWith('data:image/') && blk.imageUrl.length > 40_000
            ? { ...blk, imageUrl: undefined }
            : blk,
        ),
      })),
    })),
  };
}

export function loadSarvamDemoState(): MempaReadState {
  try {
    const raw = window.localStorage.getItem(SARVAM_DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MempaReadState;
      if (parsed && Array.isArray(parsed.books) && parsed.books.length > 0) {
        const freshSeed = createSarvamDemoState();
        let upgradedBooks = [...parsed.books];
        let didUpgrade = false;

        // Upgrade legacy 1-chapter Chanakya stub to full multi-chapter edition
        const seedChanakya = freshSeed.books.find((b) => b.id === 'sarvam-chanakya');
        if (seedChanakya) {
          const idx = upgradedBooks.findIndex((b) => b.id === 'sarvam-chanakya');
          if (idx >= 0 && (upgradedBooks[idx].chapters?.length || 0) < seedChanakya.chapters.length) {
            upgradedBooks[idx] = {
              ...seedChanakya,
              highlights: upgradedBooks[idx].highlights?.length
                ? upgradedBooks[idx].highlights
                : seedChanakya.highlights,
              notes: upgradedBooks[idx].notes || [],
              bookmarks: upgradedBooks[idx].bookmarks || [],
            };
            didUpgrade = true;
          }
        }

        // Inject Screenwise original PDF book if missing from cached demo state
        const seedScreenwise = freshSeed.books.find((b) => b.id === 'sarvam-screenwise');
        if (seedScreenwise && !upgradedBooks.some((b) => b.id === 'sarvam-screenwise')) {
          const chanakyaIdx = upgradedBooks.findIndex((b) => b.id === 'sarvam-chanakya');
          if (chanakyaIdx >= 0) {
            upgradedBooks.splice(chanakyaIdx + 1, 0, seedScreenwise);
          } else {
            upgradedBooks.unshift(seedScreenwise);
          }
          didUpgrade = true;
        }

        // Backfill missing date-added (`firstEncounteredAt`) timestamps from demo seed or `lastOpenedAt`
        const seedById = new Map(freshSeed.books.map((b) => [b.id, b]));
        upgradedBooks = upgradedBooks.map((b) => {
          if (b.firstEncounteredAt) return b;
          const seedMatch = seedById.get(b.id);
          const fallbackAdded =
            seedMatch?.firstEncounteredAt || b.lastOpenedAt || new Date().toISOString();
          didUpgrade = true;
          return {
            ...b,
            firstEncounteredAt: fallbackAdded,
          };
        });

        const hydrated = hydrateVoiceSessions({
          rawSessions: parsed.voiceChatSessions,
          legacyTurns: parsed.voiceCompanionTurns,
          rawActiveId: parsed.activeVoiceSessionId,
        });
        const mergedState: MempaReadState = {
          ...parsed,
          books: upgradedBooks,
          voiceChatSessions: hydrated.voiceChatSessions,
          activeVoiceSessionId: hydrated.activeVoiceSessionId,
          voiceCompanionTurns: hydrated.activeTurns,
        };
        if (didUpgrade) {
          try {
            window.localStorage.setItem(SARVAM_DEMO_STORAGE_KEY, JSON.stringify(mergedState));
          } catch {
            // ignore quota
          }
        }
        return mergedState;
      }
    }
  } catch {
    // fall through to fresh seeded demo state
  }
  const fresh = createSarvamDemoState();
  try {
    window.localStorage.setItem(SARVAM_DEMO_STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // ignore storage quota
  }
  return fresh;
}

export function saveSarvamDemoState(state: MempaReadState): SaveStateResult {
  try {
    window.localStorage.setItem(SARVAM_DEMO_STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch {
    return { ok: false, warning: 'Could not save demo workspace locally.' };
  }
}

export function resetSarvamDemoState(): MempaReadState {
  const fresh = createSarvamDemoState();
  try {
    window.localStorage.setItem(SARVAM_DEMO_STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // ignore
  }
  return fresh;
}

export function saveMempaState(state: MempaReadState): SaveStateResult {
  // Always remove legacy v1/v2 keys first so they never consume quota or resurrect deleted books on reload
  clearLegacyStorageKeys();
  try {
    const serialized = JSON.stringify(state);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    if (serialized.length > 3_800_000) {
      return {
        ok: true,
        warning: 'Local browser storage is nearly full. Export a JSON backup in Settings soon.',
      };
    }
    return { ok: true };
  } catch {
    try {
      const compact = createCompactStateForStorage(state);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
      return {
        ok: true,
        warning:
          'Browser storage was full, so large scanned images were compacted to keep your reading progress, notes, and recalls safely saved.',
      };
    } catch {
      return {
        ok: false,
        warning:
          'Browser storage is full — recent changes could not be saved locally. Export a JSON backup or remove an old scanned book.',
      };
    }
  }
}

export function createBlankState(): MempaReadState {
  const today = todayKey();
  return {
    goal: {
      targetBooks: 12,
      booksFinished: 0,
      streakDays: 0,
      streakFreezes: 2,
      minutesToday: 0,
      dailyGoalMinutes: 15,
      ritualTime: '21:00',
      ritualLabel: 'Before bed',
      lastActiveDate: today,
    },
    gamification: {
      xp: 0,
      bestBlitzCombo: 0,
      totalRecalls: 0,
      totalTranslations: 0,
      totalScans: 0,
      totalAudioSessions: 0,
      unlockedBadges: [],
      dailyQuests: createFreshDailyQuests(today),
    },
    preferences: { theme: 'paper', fontSize: 'M', appTheme: 'daylight' },
    languagePreferences: { ...DEFAULT_LANGUAGE_PREFS },
    dailyLog: {},
    knowledgeGraph: { customNodes: [], edges: [], nodePositions: {} },
    collections: [
      { id: 'col-reading', name: 'Books & PDFs', parentId: null, tone: 'forest', defaultReadingMode: 'remember' },
      { id: 'col-articles', name: 'Web Articles', parentId: null, tone: 'amber', defaultReadingMode: 'reflect' },
    ],
    userMemories: [],
    autoLearnMemory: true,
    reviewEvents: [],
    reviewSchedules: [],
    knowledgeBriefs: [],
    assistantThreads: [],
    readingSessions: [],
    coachPreferences: { ...DEFAULT_COACH_PREFERENCES },
    feedbackLog: [],
    weeklyReflections: [],
    isSampleShelf: false,
    books: [],
    recalls: [],
    sparks: [],
  };
}

export function resetMempaState(): MempaReadState {
  const fresh = createDemoState();
  saveMempaState(fresh);
  return fresh;
}

export function exportMempaBackup(state: MempaReadState) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mempa-read-backup-${todayKey()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
