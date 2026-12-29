import type { MempaReadState } from '../types/mempa';
import { todayKey } from '../lib/gamification';
import { localDateIso } from '../lib/commitments';
import { VIVEKANANDA_PARTS } from './vivekanandaSpeech';

export const DEMO_BOOK_ID = 'demo-vivekananda';

export function createSarvamDemoState(): MempaReadState {
  const now = new Date();
  const today = todayKey(now);
  const dayOffsetKey = (daysAgo: number) =>
    todayKey(new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000));
  const isoDaysAgo = (daysAgo: number, hour = 20) => {
    const d = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
    d.setHours(hour, 15, 0, 0);
    return d.toISOString();
  };
  const dueNowIso = new Date(now.getTime() - 45 * 60 * 1000).toISOString();

  // Realistic 3-week rhythm — deliberately NO reading logged yesterday so Today's
  // guilt-free Missed-Session Check-In fires authentically for the demo!
  const dailyLog: Record<string, { minutes: number; recalls: number; freezeUsed?: boolean }> = {
    [dayOffsetKey(2)]: { minutes: 14, recalls: 1 },
    [dayOffsetKey(3)]: { minutes: 12, recalls: 0 },
    [dayOffsetKey(4)]: { minutes: 16, recalls: 1 },
    [dayOffsetKey(6)]: { minutes: 11, recalls: 0 },
    [dayOffsetKey(8)]: { minutes: 18, recalls: 1 },
    [dayOffsetKey(10)]: { minutes: 15, recalls: 0 },
    [dayOffsetKey(13)]: { minutes: 10, recalls: 1 },
    [dayOffsetKey(16)]: { minutes: 14, recalls: 0 },
  };

  return {
    isSampleShelf: false,
    goal: {
      targetBooks: 12,
      booksFinished: 3,
      streakDays: 6,
      streakFreezes: 2,
      minutesToday: 0,
      dailyGoalMinutes: 10,
      ritualTime: '21:00',
      ritualLabel: 'After dinner',
      defaultReadingMode: 'remember',
      lastActiveDate: today,
      lastQualifiedDate: dayOffsetKey(2),
    },
    gamification: {
      xp: 420,
      bestBlitzCombo: 3,
      totalRecalls: 4,
      totalTranslations: 3,
      totalScans: 1,
      totalAudioSessions: 5,
      unlockedBadges: ['polyglot-reader'],
      dailyQuests: {
        date: today,
        minutesLogged: 0,
        recallsPassed: 0,
        capturesLogged: 0,
        audioSessionsToday: 0,
        readingXpToday: 0,
        captureXpCountToday: 0,
        chestClaimed: false,
      },
    },
    preferences: {
      theme: 'paper',
      fontSize: 'M',
      appTheme: 'daylight',
    },
    languagePreferences: {
      preferredExplanationLanguage: 'en-IN',
      preferredExplanationStyle: 'code-mixed',
      preferredAudioLanguage: 'en-IN',
      preferredTtsSpeaker: 'shalini_enhi_companion',
    },
    dailyLog,
    autoLearnMemory: true,
    coachPreferences: {
      style: 'gentle',
      habitCue: 'After dinner, 10 quiet minutes',
      quietHoursEnabled: true,
      quietHoursStart: '22:30',
      quietHoursEnd: '07:00',
      reminderFrequency: 'daily',
      notificationsEnabled: false,
      personalizationEnabled: true,
      skippedDates: [],
    },
    knowledgeBriefs: [],
    assistantThreads: [],
    readingSessions: [2, 3, 4].map((daysAgo, i) => ({
      id: `sess-demo-${i + 1}`,
      bookId: DEMO_BOOK_ID,
      localDate: dayOffsetKey(daysAgo),
      startedAt: isoDaysAgo(daysAgo, 21),
      endedAt: isoDaysAgo(daysAgo, 21),
      durationSeconds: 540,
      completedMeaningfully: true,
    })),
    feedbackLog: [],
    structuredMemories: [
      {
        id: 'smem-sarvam-p1',
        category: 'personal',
        profileFacet: 'priority',
        origin: 'user_said',
        epistemicStage: 'understood',
        content: 'I want to know the stories of great Indians.',
        confidence: 1,
        userConfirmed: true,
        createdAt: isoDaysAgo(8),
        updatedAt: isoDaysAgo(2),
      },
      {
        id: 'smem-sarvam-pat1',
        category: 'personal',
        profileFacet: 'pattern',
        origin: 'observed_activity',
        epistemicStage: 'understood',
        content: 'You usually finish short reads, and stop early in long books.',
        confidence: 0.9,
        userConfirmed: false,
        createdAt: isoDaysAgo(5),
        updatedAt: isoDaysAgo(2),
      },
      {
        id: 'smem-sarvam-ws1',
        category: 'personal',
        profileFacet: 'working_style',
        origin: 'user_said',
        epistemicStage: 'understood',
        content: 'I like simple explanations in Hinglish.',
        confidence: 1,
        userConfirmed: true,
        createdAt: isoDaysAgo(7),
        updatedAt: isoDaysAgo(2),
      },
    ],
    userMemories: [],
    collections: [],
    readingCommitments: [],
    accountabilityCheckIns: [],
    derivedInsights: [],
    livingThemeSyntheses: {},
    voiceChatSessions: [],
    voiceCompanionTurns: [],
    // One short, famous speech most Indians know of, so a right or wrong answer makes sense at once.
    books: [
      {
        id: DEMO_BOOK_ID,
        title: 'Vivekananda’s Chicago Speech, 1893',
        author: 'Swami Vivekananda',
        chapterTitle: VIVEKANANDA_PARTS[1].title,
        category: 'Indian history',
        language: 'en-IN',
        languageLabel: 'English',
        coverTone: 'indigo',
        coverQuote: 'Sisters and Brothers of America',
        sourceKind: 'web-article',
        sourceType: 'article_essay',
                format: 'web_article',
        collectionId: null,
        collectionIds: [],
        tags: ['vivekananda', 'india', 'speech'],
        progressPct: 33,
        minutesLeft: VIVEKANANDA_PARTS.slice(1).reduce((sum, part) => sum + part.minutes, 0),
        retentionPct: 86,
        nextReviewDays: 0,
        dueForRecall: true,
        lastOpenedAt: isoDaysAgo(2, 21),
        firstEncounteredAt: isoDaysAgo(4, 20),
        finished: false,
        planned: false,
        archived: false,
        readingMode: 'remember',
        curiosityHook: 'What did a frog in a well have to do with it?',
        reminderTime: '21:00',
        keyterms: ['Vivekananda', 'Chicago', 'toleration', 'Gita'],
        activeChapterId: VIVEKANANDA_PARTS[1].id,
        blocks: VIVEKANANDA_PARTS[1].blocks,
        chapters: VIVEKANANDA_PARTS,
        highlights: [],
        notes: [],
        bookmarks: [],
      },
    ],
    recalls: [
      {
        id: 'rec-demo-vivekananda-1',
        bookId: DEMO_BOOK_ID,
        bookTitle: 'Vivekananda’s Chicago Speech, 1893',
        chapterTitle: VIVEKANANDA_PARTS[0].title,
        chapterOrSection: VIVEKANANDA_PARTS[0].title,
        transcript: 'Jaise alag alag nadiyan ek hi samundar mein milti hain, waise hi alag raaste ek hi manzil tak jaate hain.',
        detectedLanguage: 'en-IN',
        inputModality: 'voice',
        prismLatencyMs: 92,
        prismAnswers: {
          core_idea_grasped: { type: 'noul', noul: 0.94 },
          mastery_level: { type: 'score', score: 3.4, confidence: 0.9, probabilities: { '3': 0.55, '4': 0.45 } },
          memory_gap: { type: 'choice', choice: 'none', confidence: 0.88, probabilities: { none: 0.88, minor: 0.12 } },
        },
        retentionPct: 86,
        nextReviewDays: 4,
        nextReviewLabel: 'Due now',
        understood: 'You remembered the streams that all meet in the same sea.',
        companionReply: 'Bilkul sahi. Different paths, one sea. That is the hymn he quoted.',
        followUpQuestion: 'What was he proud that India had done for refugees?',
        memoryCrystal: 'Different streams meet in one sea, and different paths lead to one goal.',
        xpEarned: 45,
        createdAt: isoDaysAgo(4, 8),
        mode: 'live',
      },
    ],
    reviewEvents: [],
    reviewSchedules: [],
    sparks: [],
  };
}
