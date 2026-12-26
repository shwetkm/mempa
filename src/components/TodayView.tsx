import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  FileText,
  Globe,
  Headphones,
  MessageSquareText,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  AccountabilityCheckInRecord,
  AccountabilityResolution,
  Book,
  CoachPreferences,
  DailyLogEntry,
  LanguagePreferences,
  ReadingCommitment,
  ReadingGoal,
  ReadingSessionRecord,
  RecallSession,
  UserMemory,
  VoiceCompanionTurn,
  WeeklyReflectionEntry,
} from '../types/mempa';
import { AccountabilityCheckInCard } from './AccountabilityCheckInCard';
import { detectDueAccountabilityCheckIns, type AccountabilityCheckInPrompt } from '../lib/accountability';
import {
  formatCommitmentDate,
  getActiveCommitmentForBook,
  getPrimaryTodayCommitment,
} from '../lib/commitments';
import type { ImportSourceTab } from './AddBookDialog';
import {
  buildMemoryContextSummary,
  generateCuriosityHook,
  pickBestReadWithPrism,
} from '../lib/sarvamApi';
import {
  computeWeeklyRhythmAndObservations,
  getCoachGuidanceLine,
  getCurrentWeekKey,
  getReadingStatus,
  inferSourceType,
  SOURCE_TYPE_META,
} from '../lib/coach';
import { buildHeatmapDays } from '../lib/gamification';
import { formatTimestamp, isBookDueNow } from '../lib/srs';
import {
  deriveImplicitMultilingualContext,
  detectIndicScriptClass,
  GREETING_STRINGS,
  LANG_SHORT_NATIVE,
  type GreetingLocale,
} from '../lib/indicTypography';
import { OrganicThreadMark, ThoughtTrailSpine } from './BrandMarks';
import { LittleNudge, SomethingConnects, ThoughtWorthKeeping } from './AiMoments';
import {
  MarginTickRuler,
  MempaCompanionStage,
  type CompanionVoiceState,
} from './MempaCompanionVisuals';

type TodayViewProps = {
  goal: ReadingGoal;
  coachPreferences: CoachPreferences;
  languagePreferences?: LanguagePreferences;
  dailyLog: Record<string, DailyLogEntry>;
  readingSessions: ReadingSessionRecord[];
  minutesToday: number;
  recallsToday: number;
  isSampleShelf: boolean;
  books: Book[];
  readingCommitments?: ReadingCommitment[];
  accountabilityCheckIns?: AccountabilityCheckInRecord[];
  recalls: RecallSession[];
  userMemories?: UserMemory[];
  weeklyReflections?: WeeklyReflectionEntry[];
  onSaveWeeklyReflection?: (entry: Omit<WeeklyReflectionEntry, 'id' | 'weekKey' | 'createdAt'>) => void;
  onOpenBook: (bookId: string, autoListen?: boolean) => void;
  onOpenCommitment?: (book: Book) => void;
  onResolveAccountabilityCheckIn?: (params: {
    prompt: AccountabilityCheckInPrompt;
    resolution: AccountabilityResolution;
    newTargetDate?: string | null;
    userNote?: string;
    logObstacleToMemory?: boolean;
  }) => void;
  onUpdateReminderFrequency?: (freq: NonNullable<CoachPreferences['reminderFrequency']>) => void;
  onTalkThroughCheckIn?: (prompt: AccountabilityCheckInPrompt) => void;
  onOpenLibrary?: () => void;
  onOpenTalk?: () => void;
  voiceState?: CompanionVoiceState;
  voiceError?: string | null;
  canRetryVoice?: boolean;
  recentVoiceTurns?: VoiceCompanionTurn[];
  onStartVoice?: () => void;
  onStopVoice?: (focusBook: Book | null) => void;
  onSendVoiceText?: (text: string, focusBook: Book | null) => void;
  onInterruptVoice?: () => void;
  onRetryVoice?: () => void;
  onStartRecall: (book: Book) => void;
  onSnoozeRecall: (bookId: string, days: number) => void;
  onOpenReviewMore: () => void;
  onOpenAssistantForBook: (bookId: string) => void;
  onUpdateGoalMinutes: (minutes: number) => void;
  onToggleSkipToday: () => void;
  onUpdateCuriosityHook: (bookId: string, hook: string) => void;
  onOpenAddBook: (mode?: ImportSourceTab) => void;
  onOpenSettings: () => void;
  onOpenPersonalize: () => void;
  onStartBlankShelf: () => void;
  onDismissSampleBanner: () => void;
};

const QUICK_GOAL_MINUTES = [5, 10, 20, 30];

const MOODS = [
  { id: '5 min quick read', short: '5m quick' },
  { id: '10 min web article or essay', short: '10m article' },
  { id: '15 min bilingual reading', short: '15m bilingual' },
  { id: '30 min deep evening focus', short: '30m deep focus' },
];

const BASE_GREETING_LOCALES: GreetingLocale[] = ['en', 'hi', 'kn', 'ta'];

function formatTimeEstimate(minutesLeft: number, dailyGoalMinutes: number): string {
  if (minutesLeft <= 0) return 'Almost done';
  if (minutesLeft <= Math.max(20, dailyGoalMinutes)) {
    return `~${Math.max(3, minutesLeft)} min left`;
  }
  const sessions = Math.ceil(minutesLeft / Math.max(5, dailyGoalMinutes));
  return `~${minutesLeft} min left · ~${sessions} sessions`;
}

function formatEditorialDate(): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    }).format(new Date());
  } catch {
    return 'Today';
  }
}

export function TodayView({
  goal,
  coachPreferences,
  languagePreferences,
  dailyLog,
  readingSessions,
  minutesToday,
  recallsToday,
  isSampleShelf,
  books,
  readingCommitments = [],
  accountabilityCheckIns = [],
  recalls,
  userMemories = [],
  weeklyReflections = [],
  onSaveWeeklyReflection,
  onOpenBook,
  onOpenCommitment,
  onResolveAccountabilityCheckIn,
  onUpdateReminderFrequency,
  onTalkThroughCheckIn,
  onOpenLibrary,
  onOpenTalk,
  voiceState,
  voiceError,
  canRetryVoice,
  recentVoiceTurns = [],
  onStartVoice,
  onStopVoice,
  onSendVoiceText,
  onInterruptVoice,
  onRetryVoice,
  onStartRecall,
  onSnoozeRecall,
  onOpenReviewMore,
  onOpenAssistantForBook,
  onUpdateGoalMinutes,
  onToggleSkipToday,
  onUpdateCuriosityHook,
  onOpenAddBook,
  onOpenSettings,
  onOpenPersonalize,
  onStartBlankShelf,
  onDismissSampleBanner,
}: TodayViewProps) {
  const startFreshDialogRef = useRef<HTMLDialogElement | null>(null);
  const startFreshTitleId = useId();
  const [confirmStartFresh, setConfirmStartFresh] = useState(false);

  const [showMoodPicker, setShowMoodPicker] = useState(false);
  const [selectedMood, setSelectedMood] = useState('');
  const [matchPick, setMatchPick] = useState<{ bookId: string; confidence: number } | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [refreshingHook, setRefreshingHook] = useState(false);
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [companionVoiceState, setCompanionVoiceState] = useState<CompanionVoiceState>('speaking');
  const [companionDraft, setCompanionDraft] = useState('');
  const [companionCustomReply, setCompanionCustomReply] = useState<string | null>(null);

  const activeLibrary = useMemo(() => books.filter((b) => !b.archived), [books]);

  const primaryCommitmentPair = useMemo(
    () => getPrimaryTodayCommitment(readingCommitments, activeLibrary),
    [readingCommitments, activeLibrary],
  );

  const dueAccountabilityPrompts = useMemo(
    () =>
      detectDueAccountabilityCheckIns({
        commitments: readingCommitments,
        books: activeLibrary,
        dailyLog,
        readingSessions,
        checkIns: accountabilityCheckIns,
        coachPreferences,
      }),
    [readingCommitments, activeLibrary, dailyLog, readingSessions, accountabilityCheckIns, coachPreferences],
  );

  // 1. Continue Reading: prioritize real active Reading Commitment, else most recently opened in-progress item
  const activeReadingItem = useMemo(() => {
    if (primaryCommitmentPair) return primaryCommitmentPair.book;
    const inProgress = activeLibrary
      .filter((b) => getReadingStatus(b) === 'reading')
      .sort((a, b) => Date.parse(b.lastOpenedAt || '') - Date.parse(a.lastOpenedAt || ''));
    return inProgress[0] || null;
  }, [activeLibrary, primaryCommitmentPair]);

  const activeHeroCommitment = useMemo(
    () => (activeReadingItem ? getActiveCommitmentForBook(readingCommitments, activeReadingItem.id) : null),
    [readingCommitments, activeReadingItem],
  );

  // Implicit multilingual context derived from preferences, active/recent books, and browser locale
  const multilingual = useMemo(
    () =>
      deriveImplicitMultilingualContext({
        languagePreferences,
        books: activeLibrary,
        activeBook: activeReadingItem,
      }),
    [languagePreferences, activeLibrary, activeReadingItem],
  );

  const [greetingLocale, setGreetingLocale] = useState<GreetingLocale>(
    () => multilingual.defaultGreetingLocale,
  );
  const [greetingManuallyPicked, setGreetingManuallyPicked] = useState(false);

  useEffect(() => {
    if (!greetingManuallyPicked) {
      setGreetingLocale(multilingual.defaultGreetingLocale);
    }
  }, [multilingual.defaultGreetingLocale, greetingManuallyPicked]);

  const greetingLocales = useMemo<GreetingLocale[]>(() => {
    if (BASE_GREETING_LOCALES.includes(multilingual.defaultGreetingLocale)) {
      return BASE_GREETING_LOCALES;
    }
    return [...BASE_GREETING_LOCALES, multilingual.defaultGreetingLocale];
  }, [multilingual.defaultGreetingLocale]);

  const activeGreeting = GREETING_STRINGS[greetingLocale] || GREETING_STRINGS.en;
  const todayDateLabel = useMemo(() => formatEditorialDate(), []);

  const currentWeekKey = getCurrentWeekKey();
  const thisWeekReflection = useMemo(
    () => weeklyReflections.find((r) => r.weekKey === currentWeekKey) || null,
    [weeklyReflections, currentWeekKey],
  );
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [weeklyStoodOut, setWeeklyStoodOut] = useState(thisWeekReflection?.whatStoodOut || '');
  const [weeklyCarry, setWeeklyCarry] = useState(thisWeekReflection?.ideaToCarryForward || '');
  const [weeklyPace, setWeeklyPace] = useState<WeeklyReflectionEntry['paceFeeling']>(
    thisWeekReflection?.paceFeeling || 'just_right',
  );

  useEffect(() => {
    if (thisWeekReflection) {
      setWeeklyStoodOut(thisWeekReflection.whatStoodOut);
      setWeeklyCarry(thisWeekReflection.ideaToCarryForward || '');
      setWeeklyPace(thisWeekReflection.paceFeeling);
    }
  }, [thisWeekReflection]);

  useEffect(() => {
    const dialog = startFreshDialogRef.current;
    if (!dialog) return;
    if (confirmStartFresh && !dialog.open) dialog.showModal();
    else if (!confirmStartFresh && dialog.open) dialog.close();
  }, [confirmStartFresh]);

  useEffect(() => {
    const dialog = startFreshDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Latest saved note/highlight or recall takeaway for the Thought Trail coral node
  const latestThought = useMemo(() => {
    const recentRecall = recalls[0] || null;
    let latestAnnotation: {
      text: string;
      bookId: string;
      bookTitle: string;
      createdAt: string;
      kindLabel: string;
    } | null = null;

    for (const b of activeLibrary) {
      for (const n of b.notes || []) {
        if (n.deleted || !n.text?.trim()) continue;
        if (!latestAnnotation || Date.parse(n.createdAt || '') > Date.parse(latestAnnotation.createdAt || '')) {
          latestAnnotation = {
            text: n.text.trim(),
            bookId: b.id,
            bookTitle: b.title,
            createdAt: n.createdAt || '',
            kindLabel: 'Note',
          };
        }
      }
      for (const ph of b.pdfHighlights || []) {
        if (!ph.text?.trim()) continue;
        if (!latestAnnotation || Date.parse(ph.createdAt || '') > Date.parse(latestAnnotation.createdAt || '')) {
          latestAnnotation = {
            text: ph.text.trim(),
            bookId: b.id,
            bookTitle: b.title,
            createdAt: ph.createdAt || '',
            kindLabel: `Highlight · p.${ph.pageNumber}`,
          };
        }
      }
    }

    if (recentRecall && (!latestAnnotation || Date.parse(recentRecall.createdAt || '') >= Date.parse(latestAnnotation.createdAt || ''))) {
      return {
        eyebrow: `Thought worth keeping · ${recentRecall.bookTitle}`,
        excerpt: recentRecall.memoryCrystal || recentRecall.transcript,
        meta: `${recentRecall.chapterOrSection || recentRecall.chapterTitle} · ${formatTimestamp(recentRecall.createdAt)}`,
        bookId: recentRecall.bookId,
      };
    }

    if (latestAnnotation) {
      return {
        eyebrow: `Thought worth keeping · ${latestAnnotation.kindLabel} from ${latestAnnotation.bookTitle}`,
        excerpt: latestAnnotation.text,
        meta: formatTimestamp(latestAnnotation.createdAt),
        bookId: latestAnnotation.bookId,
      };
    }

    return null;
  }, [activeLibrary, recalls]);

  // Next Read / Cross-book connection candidate for the right-column Periwinkle bridge card
  const companionBridge = useMemo(() => {
    const candidates = activeLibrary.filter(
      (b) => !b.finished && b.id !== activeReadingItem?.id,
    );
    if (candidates.length === 0) return null;

    const activeCategory = (activeReadingItem?.category || '').toLowerCase();
    const activeTags = new Set((activeReadingItem?.tags || []).map((t) => t.toLowerCase()));
    const targetMins = Math.max(5, goal.dailyGoalMinutes);

    const scored = candidates.map((b) => {
      const sameCategory = activeCategory && (b.category || '').toLowerCase() === activeCategory ? 25 : 0;
      const sharedTag = (b.tags || []).some((t) => activeTags.has(t.toLowerCase())) ? 30 : 0;
      const fitsSession = b.minutesLeft <= targetMins ? 22 : Math.max(0, 14 - (b.minutesLeft - targetMins) * 0.25);
      const started = b.progressPct > 0 ? 12 : 8;
      const crossLang =
        activeReadingItem && (b.sourceLanguage || b.language) !== (activeReadingItem.sourceLanguage || activeReadingItem.language)
          ? 14
          : 0;
      return { book: b, score: sameCategory + sharedTag + fitsSession + started + crossLang, sameCategory: sameCategory > 0 || sharedTag > 0 };
    });

    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0].book;
    const typeLabel = SOURCE_TYPE_META[inferSourceType(chosen)].shortLabel.toLowerCase();
    const chosenLangNative = LANG_SHORT_NATIVE[chosen.sourceLanguage || chosen.language || 'en-IN'] || 'EN';
    const activeLangNative = activeReadingItem
      ? LANG_SHORT_NATIVE[activeReadingItem.sourceLanguage || activeReadingItem.language || 'en-IN'] || 'EN'
      : multilingual.explainNative;

    const langBridge =
      chosenLangNative !== activeLangNative
        ? `${chosenLangNative} + ${activeLangNative}`
        : chosenLangNative;

    const reason = scored[0].sameCategory && activeReadingItem
      ? `Pairs naturally with your current reading in ${chosen.category || 'this theme'} — ${chosen.author} adds another angle on ideas from ${activeReadingItem.title}.`
      : chosen.minutesLeft <= targetMins
        ? `A focused ${typeLabel} (~${Math.max(3, chosen.minutesLeft)} min left) that fits cleanly inside your ${targetMins}-minute intention.`
        : chosen.progressPct > 0
          ? `You’re already ${chosen.progressPct}% into this ${typeLabel} — easy to pick up whenever you want a change of pace.`
          : `Queued next in ${chosen.category || 'your library'} with ~${Math.max(5, chosen.minutesLeft)} min remaining.`;

    return {
      book: chosen,
      reason,
      langBridge,
      secondaryBook: scored[1]?.book || null,
    };
  }, [activeLibrary, activeReadingItem, goal.dailyGoalMinutes, multilingual.explainNative]);

  // Single due recall prompt (at most ONE, butter yellow, unpressured)
  const singleDueBook = useMemo(() => {
    const due = activeLibrary.filter((b) => isBookDueNow(b));
    if (due.length === 0) return null;
    return [...due].sort((a, b) => (Date.parse(a.dueAt || '') || 0) - (Date.parse(b.dueAt || '') || 0))[0];
  }, [activeLibrary]);

  const totalDueCount = useMemo(
    () => activeLibrary.filter((b) => isBookDueNow(b)).length,
    [activeLibrary],
  );

  const duePromptQuestion = singleDueBook
    ? singleDueBook.intelligentQuestions?.[0]?.question ||
      singleDueBook.recallQuestions?.[0] ||
      `In your own words, what is the core idea worth remembering from “${singleDueBook.chapterTitle}”?`
    : '';

  // Supportive Reading Rhythm
  const rhythm = useMemo(
    () =>
      computeWeeklyRhythmAndObservations({
        dailyLog,
        readingSessions,
        books: activeLibrary,
        minutesToday,
        recallsToday,
        coachPreferences,
      }),
    [dailyLog, readingSessions, activeLibrary, minutesToday, recallsToday, coachPreferences],
  );

  const last7Days = useMemo(
    () => buildHeatmapDays(dailyLog, minutesToday, recallsToday, 7),
    [dailyLog, minutesToday, recallsToday],
  );

  const coachLine = getCoachGuidanceLine({
    style: coachPreferences.style || 'gentle',
    daysReadThisWeek: rhythm.daysReadThisWeek,
    minutesToday,
    dailyGoalMinutes: goal.dailyGoalMinutes,
    skippedToday: rhythm.skippedToday,
    typicalSessionMinutes: rhythm.typicalSessionMinutes,
    habitCue: coachPreferences.habitCue,
  });

  const handleMoodMatch = async (mood: string) => {
    setSelectedMood(mood);
    setLoadingMatch(true);
    try {
      const res = await pickBestReadWithPrism(mood, activeLibrary);
      const bookId = res.answers.best_book?.choice || activeLibrary[0]?.id || '';
      setMatchPick({
        bookId,
        confidence: Math.round((res.answers.best_book?.confidence ?? 0.74) * 100),
      });
    } finally {
      setLoadingMatch(false);
    }
  };

  const handleRefreshHeroHook = async () => {
    if (!activeReadingItem) return;
    setRefreshingHook(true);
    try {
      const res = await generateCuriosityHook(
        activeReadingItem,
        coachPreferences.personalizationEnabled === false ? '' : buildMemoryContextSummary(userMemories),
      );
      if (res.hook) onUpdateCuriosityHook(activeReadingItem.id, res.hook);
    } finally {
      setRefreshingHook(false);
    }
  };

  const recommendedBook = matchPick ? activeLibrary.find((b) => b.id === matchPick.bookId) : null;

  const resumeLocation = activeReadingItem
    ? activeReadingItem.format === 'physical_book' && activeReadingItem.totalPages
      ? `Page ${activeReadingItem.currentPage || 0} of ${activeReadingItem.totalPages}`
      : activeReadingItem.pdfStorageKey && activeReadingItem.pdfPageCount
        ? `Page ${activeReadingItem.lastPdfPage || 1} of ${activeReadingItem.pdfPageCount}`
        : activeReadingItem.chapterTitle
    : '';

  const activeBookLangLabel = activeReadingItem
    ? LANG_SHORT_NATIVE[activeReadingItem.sourceLanguage || activeReadingItem.language || 'en-IN'] || 'EN'
    : 'EN';

  const hasThoughtTrail = Boolean(latestThought || singleDueBook);

  const shelfCounts = useMemo(() => {
    let readingNow = 0;
    let planned = 0;
    let waiting = 0;
    let completed = 0;
    for (const b of activeLibrary) {
      const st = getReadingStatus(b);
      if (st === 'reading') readingNow += 1;
      else if (st === 'planned') planned += 1;
      else if (st === 'finished') completed += 1;
      else waiting += 1;
    }
    return { active: readingNow + planned, readingNow, planned, waiting, completed };
  }, [activeLibrary]);

  const companionQuote = companionCustomReply
    ? companionCustomReply
    : activeReadingItem
      ? `You have ~${Math.max(3, Math.min(goal.dailyGoalMinutes, activeReadingItem.minutesLeft || goal.dailyGoalMinutes))} quiet minutes on “${activeReadingItem.title}” — shall we pick up at ${resumeLocation}?`
      : companionBridge
        ? `Your shelf is calm. Whenever you’re ready, “${companionBridge.book.title}” fits a ${goal.dailyGoalMinutes}-minute reading session.`
        : 'Add a book, article, or research paper to begin — we can take it one calm session at a time.';

  const companionRememberedMeta = activeReadingItem
    ? `REMEMBERED · ${rhythm.daysReadThisWeek} OF 7 DAYS READ THIS WEEK · ${activeReadingItem.highlights.length} HIGHLIGHTS SAVED`
    : `REMEMBERED · DAILY INTENTION ${goal.dailyGoalMinutes} MIN · ${shelfCounts.completed} COMPLETED`;

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem', paddingBlockEnd: '5rem' }}>
      {isSampleShelf && (
        <div className="sample-banner">
          <span>
            <strong>Sample library active</strong> — explore reading, voice companion check-ins, and memory, or start with your own content.
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('physical')}>
              <Plus size={12} /> Add My Content
            </button>
            <button type="button" className="btn btn-sm" onClick={onOpenPersonalize}>
              <OrganicThreadMark state="connected" size="sm" /> Personalize
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', padding: '0.25rem 0.45rem' }}
              onClick={() => setConfirmStartFresh(true)}
            >
              Start Fresh
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Dismiss sample shelf banner"
              onClick={onDismissSampleBanner}
              style={{ padding: '0.2rem' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Editorial Greeting + Quiet Marginalia Shelf Note (Primary Stitch Today.html) */}
      <section
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '1.25rem',
          paddingBlockEnd: '1.25rem',
          borderBlockEnd: '1px solid var(--border-hairline)',
        }}
      >
        <div className="today-greeting-block" style={{ maxInlineSize: '680px', flex: '1 1 360px' }}>
          <div className="today-greeting-meta">
            <span className={`today-salutation ${activeGreeting.scriptClass}`}>
              {activeGreeting.salutation} · {todayDateLabel}
            </span>
            <div className="today-script-switcher" role="group" aria-label="Greeting language">
              {greetingLocales.map((loc) => {
                const cfg = GREETING_STRINGS[loc];
                const isActive = greetingLocale === loc;
                return (
                  <button
                    key={loc}
                    type="button"
                    className={`today-script-btn ${isActive ? 'active' : ''} ${cfg.scriptClass}`}
                    aria-pressed={isActive}
                    onClick={() => {
                      setGreetingLocale(loc);
                      setGreetingManuallyPicked(true);
                    }}
                  >
                    {cfg.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <h1
            className={`today-display-h1 ${activeGreeting.scriptClass}`}
            style={{ fontFamily: activeGreeting.scriptClass ? undefined : 'var(--font-serif)', fontWeight: 600 }}
          >
            {activeGreeting.headline}
          </h1>
        </div>

        <aside className="today-marginalia-shelf" aria-label="Shelf summary">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.12rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
              YOUR SHELF
            </span>
            <span style={{ fontSize: '0.88rem', color: 'var(--ink-primary)', fontVariantNumeric: 'tabular-nums' }}>
              <strong style={{ color: 'var(--brand-coral)' }}>{shelfCounts.active}</strong> active ·{' '}
              <strong>{shelfCounts.waiting}</strong> waiting ·{' '}
              <strong style={{ color: 'var(--brand-forest)' }}>{shelfCounts.completed}</strong> completed
            </span>
          </div>
          {onOpenLibrary && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ color: 'var(--brand-coral)', fontWeight: 600, fontSize: '0.78rem' }}
              onClick={onOpenLibrary}
            >
              Open Library
            </button>
          )}
        </aside>
      </section>

      {/* Deep Forest-Ink Mempa Voice Companion Stage (MEMPA · WITH YOU TODAY) */}
      <MempaCompanionStage
        kicker="MEMPA · WITH YOU TODAY"
        quote={companionQuote}
        rememberedMeta={companionRememberedMeta}
        voiceState={voiceState && voiceState !== 'idle' ? voiceState : companionVoiceState}
        onVoiceStateChange={setCompanionVoiceState}
        errorMsg={voiceError}
        canRetry={canRetryVoice}
        onRetry={onRetryVoice}
        transcriptLines={
          recentVoiceTurns.length > 0
            ? recentVoiceTurns.map((t) => ({
                speaker: t.role === 'user' ? ('YOU' as const) : ('MEMPA' as const),
                text: t.text.slice(0, 150),
              }))
            : latestThought
              ? [
                  { speaker: 'YOU', text: latestThought.excerpt.slice(0, 120) },
                  {
                    speaker: 'MEMPA',
                    text: activeReadingItem
                      ? `Ready for a calm ${goal.dailyGoalMinutes}-minute session on ${activeReadingItem.title}, or would later feel lighter?`
                      : 'Whenever you feel like it, we can pick one quiet read from your Library.',
                  },
                ]
              : undefined
        }
        quickActions={
          <>
            {activeReadingItem && (
              <button
                type="button"
                className="mempa-stage-chip primary"
                onClick={() => onOpenBook(activeReadingItem.id, false)}
              >
                <BookOpen size={13} /> Open {resumeLocation.slice(0, 26)}
              </button>
            )}
            <button
              type="button"
              className="mempa-stage-chip"
              onClick={() => {
                onToggleSkipToday();
                setCompanionCustomReply(
                  rhythm.skippedToday
                    ? `Welcome back — your ${goal.dailyGoalMinutes}-minute intention is active again whenever you’re ready.`
                    : 'No problem at all — today is marked light and guilt-free. We’ll pick up smoothly tomorrow.',
                );
              }}
            >
              {rhythm.skippedToday ? 'Resume today’s plan' : 'Make today lighter'}
            </button>
            <button
              type="button"
              className="mempa-stage-chip"
              onClick={() => (onOpenTalk ? onOpenTalk() : activeReadingItem && onOpenAssistantForBook(activeReadingItem.id))}
            >
              Talk to Mempa
            </button>
          </>
        }
        draft={companionDraft}
        onDraftChange={setCompanionDraft}
        onSubmitDraft={() => {
          const text = companionDraft.trim();
          if (!text) return;
          setCompanionDraft('');
          if (onSendVoiceText) {
            onSendVoiceText(text, activeReadingItem);
          } else if (onOpenTalk) {
            onOpenTalk();
          }
        }}
        onStartSpeak={() => {
          if (voiceState === 'listening' && onStopVoice) {
            onStopVoice(activeReadingItem);
          } else if ((voiceState === 'thinking' || voiceState === 'speaking') && onInterruptVoice) {
            onInterruptVoice();
          } else if (onStartVoice) {
            onStartVoice();
          } else {
            setCompanionVoiceState((prev) => (prev === 'listening' ? 'thinking' : 'listening'));
          }
        }}
        onInterrupt={() => {
          if (onInterruptVoice) onInterruptVoice();
          setCompanionVoiceState('idle');
        }}
      />

      {/* User-Approved Missed-Session & Approaching-Target Accountability Check-In (Milestone 4) */}
      {dueAccountabilityPrompts.length > 0 && onResolveAccountabilityCheckIn && (
        <AccountabilityCheckInCard
          prompts={dueAccountabilityPrompts}
          coachPreferences={coachPreferences}
          onResolveCheckIn={onResolveAccountabilityCheckIn}
          onUpdateReminderFrequency={(freq) => onUpdateReminderFrequency?.(freq)}
          onOpenReader={(id) => onOpenBook(id, false)}
          onTalkThroughCheckIn={(prompt) => onTalkThroughCheckIn?.(prompt)}
        />
      )}

      {/* Asymmetric 12-Col Editorial Grid (7 cols left: Today's Commitment Hero + Thought Trail / 5 cols right: Connections) */}
      <section className="today-editorial-grid">
        {/* LEFT 7 COLS: Today's Commitment Hero + Marginalia Worth Remembering */}
        <div className="today-left-col">
          {/* Today's Commitment Hero Card */}
          {activeReadingItem ? (
            <div className="today-commitment-hero">
              <button
                type="button"
                aria-label={`Continue reading ${activeReadingItem.title}`}
                onClick={() => onOpenBook(activeReadingItem.id, false)}
                className={`today-tactile-cover cover-${activeReadingItem.coverTone}`}
              >
                {activeReadingItem.coverImage ? (
                  <img src={activeReadingItem.coverImage} alt={activeReadingItem.title} />
                ) : (
                  <div className="today-tactile-cover-plate">
                    <span
                      style={{
                        fontSize: '0.62rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        opacity: 0.82,
                        fontWeight: 600,
                      }}
                    >
                      {SOURCE_TYPE_META[inferSourceType(activeReadingItem)].shortLabel}
                    </span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                      <span
                        className={detectIndicScriptClass(activeReadingItem.title)}
                        style={{
                          fontFamily: 'var(--font-serif)',
                          fontSize: '0.9rem',
                          lineHeight: 1.25,
                          fontWeight: 600,
                          display: '-webkit-box',
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {activeReadingItem.title}
                      </span>
                      <span style={{ fontSize: '0.66rem', opacity: 0.78 }}>
                        {activeReadingItem.author}
                      </span>
                    </div>
                  </div>
                )}
              </button>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', flex: 1, minInlineSize: 0 }}>
                <div className="today-continue-eyebrow">
                  <span className="mempa-coral-dot" aria-hidden="true" />
                  <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
                    {activeHeroCommitment
                      ? `TODAY’S COMMITMENT · ${activeHeroCommitment.targetMinutesPerSession} MIN · ${activeHeroCommitment.targetDate ? `BY ${formatCommitmentDate(activeHeroCommitment.targetDate)}` : 'GENTLE PACE'}`
                      : `TODAY’S READING · ${goal.dailyGoalMinutes} MIN · ${activeBookLangLabel}`}
                  </span>
                </div>

                <h2
                  className={detectIndicScriptClass(activeReadingItem.title)}
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-serif)',
                    fontSize: '1.52rem',
                    lineHeight: 1.24,
                    fontWeight: 600,
                    color: 'var(--ink-primary)',
                  }}
                >
                  {activeReadingItem.title}
                </h2>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                    flexWrap: 'wrap',
                    fontSize: '0.84rem',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <span>{activeReadingItem.author}</span>
                  <span aria-hidden="true">·</span>
                  <span>{resumeLocation}</span>
                </div>

                {/* Primary Stitch Margin-Tick Reading Progress Ruler */}
                <MarginTickRuler
                  pct={activeReadingItem.progressPct}
                  label={`${activeReadingItem.progressPct}% · ${formatTimeEstimate(activeReadingItem.minutesLeft, goal.dailyGoalMinutes)}`}
                />

                {activeReadingItem.curiosityHook && (
                  <div className="today-hook-row">
                    <p
                      className={`font-reading-md italic ${detectIndicScriptClass(activeReadingItem.curiosityHook)}`}
                      style={{
                        margin: 0,
                        color: 'var(--ink-primary)',
                        flex: 1,
                        fontSize: '1.02rem',
                        lineHeight: 1.55,
                      }}
                    >
                      “{activeReadingItem.curiosityHook}”
                    </p>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      title="Refresh where you left off"
                      aria-label="Refresh reading prompt"
                      onClick={handleRefreshHeroHook}
                      disabled={refreshingHook}
                      style={{ padding: '0.25rem', flexShrink: 0 }}
                    >
                      <RefreshCw size={13} className={refreshingHook ? 'spin-icon' : ''} />
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', paddingBlockStart: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onOpenBook(activeReadingItem.id, false)}
                  >
                    <span>Open {activeReadingItem.format === 'physical_book' ? 'Session' : 'Reader'}</span>
                    <ArrowRight size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenBook(activeReadingItem.id, true)}
                  >
                    <Headphones size={13} /> Listen
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onOpenAssistantForBook(activeReadingItem.id)}
                  >
                    <MessageSquareText size={13} /> Discuss
                  </button>
                  {onOpenCommitment && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onOpenCommitment(activeReadingItem)}
                    >
                      <CalendarDays size={13} /> {activeHeroCommitment ? 'Adjust plan' : 'Commit to finish'}
                    </button>
                  )}
                  {activeLibrary.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ marginInlineStart: 'auto', fontSize: '0.76rem', color: 'var(--ink-muted)' }}
                      onClick={() => setShowMoodPicker((v) => !v)}
                    >
                      <Compass size={12} /> Match time {showMoodPicker ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                  )}
                </div>

                {showMoodPicker && (
                  <div className="today-mood-drawer">
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                      {MOODS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`today-mood-chip ${selectedMood === m.id ? 'active' : ''}`}
                          onClick={() => handleMoodMatch(m.id)}
                          disabled={loadingMatch}
                        >
                          {m.short}
                        </button>
                      ))}
                    </div>
                    {(loadingMatch || recommendedBook) && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                          {loadingMatch
                            ? 'Finding a quiet fit from your library…'
                            : recommendedBook
                              ? <>Suggested fit: <strong style={{ color: 'var(--ink-primary)' }}>{recommendedBook.title}</strong></>
                              : null}
                        </span>
                        {recommendedBook && !loadingMatch && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => onOpenBook(recommendedBook.id, false)}
                          >
                            Open
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : companionBridge ? (
            <div className="today-continue-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', flex: 1 }}>
                <div className="today-continue-eyebrow">
                  <span className="ai-dot ai-dot-forest" aria-hidden="true" />
                  <span>Choose your next read · {SOURCE_TYPE_META[inferSourceType(companionBridge.book)].shortLabel}</span>
                </div>
                <h2
                  className={detectIndicScriptClass(companionBridge.book.title)}
                  style={{ margin: 0, fontSize: '1.35rem', fontWeight: 600, color: 'var(--ink-primary)' }}
                >
                  {companionBridge.book.title}
                </h2>
                <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                  {companionBridge.book.author} · {formatTimeEstimate(companionBridge.book.minutesLeft, goal.dailyGoalMinutes)}
                </div>
                <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--ink-secondary)' }}>
                  {companionBridge.reason}
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingBlockStart: '0.25rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onOpenBook(companionBridge.book.id, false)}
                  >
                    <BookOpen size={14} /> Start Reading
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => onOpenAddBook('url')}>
                    <Plus size={13} /> Add Something New
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="today-continue-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', flex: 1 }}>
                <div className="today-continue-eyebrow">
                  <span className="ai-dot ai-dot-forest" aria-hidden="true" />
                  <span>Begin your reading trail</span>
                </div>
                <h2 style={{ margin: 0, fontSize: '1.32rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
                  Read more. Think deeper. Remember what matters.
                </h2>
                <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.58, color: 'var(--ink-secondary)' }}>
                  Add a physical book, paste an essay or research paper link, or upload a PDF/EPUB to start your personal knowledge library.
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingBlockStart: '0.2rem' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('physical')}>
                    <BookMarked size={14} /> Add a Book
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => onOpenAddBook('url')}>
                    <Globe size={13} /> Paste a Link
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => onOpenAddBook('pdf')}>
                    <FileText size={13} /> Upload a File
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Organic Thought Trail Spine: Latest Thought Worth Keeping → Single Due Recall Nudge */}
          {hasThoughtTrail && (
            <div className="thought-trail">
              <ThoughtTrailSpine height={singleDueBook && latestThought ? 220 : 120} />

              {latestThought && (
                <div className="thought-trail-node">
                  <span className="thought-trail-dot dot-coral" aria-hidden="true" />
                  <div style={{ flex: 1, minInlineSize: 0 }}>
                    <ThoughtWorthKeeping
                      eyebrow={latestThought.eyebrow}
                      excerpt={latestThought.excerpt}
                      meta={latestThought.meta}
                      action={
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.12rem 0.35rem', fontSize: '0.75rem', color: 'var(--brand-forest)' }}
                          onClick={() => onOpenBook(latestThought.bookId, false)}
                        >
                          Open source
                        </button>
                      }
                    />
                  </div>
                </div>
              )}

              {singleDueBook && (
                <div className="thought-trail-node" aria-label="Remember something">
                  <span className="thought-trail-dot dot-butter" aria-hidden="true" />
                  <div style={{ flex: 1, minInlineSize: 0 }}>
                    <LittleNudge
                      eyebrow={`A little nudge · From ${singleDueBook.title}`}
                      rightLabel={totalDueCount > 1 ? `No rush · 1 of ${totalDueCount}` : 'No rush'}
                      headline={duePromptQuestion}
                      actions={
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', inlineSize: '100%' }}>
                          <button
                            type="button"
                            className="btn-butter-primary"
                            onClick={() => onStartRecall(singleDueBook)}
                          >
                            Recall idea
                          </button>

                          <div style={{ position: 'relative' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--ink-butter)' }}
                              aria-expanded={snoozeOpen}
                              onClick={() => setSnoozeOpen((v) => !v)}
                            >
                              <Clock size={13} /> Snooze
                            </button>
                            {snoozeOpen && (
                              <div
                                className="reader-popover"
                                role="menu"
                                style={{
                                  minInlineSize: '150px',
                                  insetBlockEnd: 'calc(100% + 0.35rem)',
                                  insetBlockStart: 'auto',
                                }}
                              >
                                {(
                                  [
                                    [1, 'Until tomorrow'],
                                    [3, 'For 3 days'],
                                    [7, 'For 1 week'],
                                  ] as const
                                ).map(([days, label]) => (
                                  <button
                                    key={days}
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ justifyContent: 'flex-start', fontSize: '0.78rem' }}
                                    onClick={() => {
                                      onSnoozeRecall(singleDueBook.id, days);
                                      setSnoozeOpen(false);
                                    }}
                                  >
                                    {label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ marginInlineStart: 'auto', color: 'var(--ink-butter)' }}
                            onClick={onOpenReviewMore}
                          >
                            Review more <ArrowRight size={13} />
                          </button>
                        </div>
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT 5 COLS: Periwinkle Something Connects Bridge + Hairline Topic Continuation */}
        <aside className="today-aside-col" aria-label="Connections and next reading">
          {companionBridge ? (
            <>
              <SomethingConnects
                eyebrow={`Something connects · ${companionBridge.langBridge}`}
                action={
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{
                        padding: 0,
                        color: 'var(--brand-periwinkle)',
                        fontWeight: 600,
                        fontSize: '0.84rem',
                      }}
                      onClick={() => onOpenBook(companionBridge.book.id, false)}
                    >
                      Open in Reader <ArrowRight size={14} />
                    </button>
                    {onOpenLibrary && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{
                          padding: 0,
                          color: 'var(--ink-secondary)',
                          fontSize: '0.8rem',
                        }}
                        onClick={onOpenLibrary}
                      >
                        Explore in Library
                      </button>
                    )}
                  </div>
                }
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  {companionBridge.book.coverImage ? (
                    <img
                      src={companionBridge.book.coverImage}
                      alt={companionBridge.book.title}
                      style={{
                        inlineSize: '100%',
                        aspectRatio: '16 / 9',
                        objectFit: 'cover',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    />
                  ) : (
                    <div className={`today-connect-plate cover-${companionBridge.book.coverTone}`}>
                      <span
                        style={{
                          fontSize: '0.66rem',
                          textTransform: 'uppercase',
                          letterSpacing: '0.08em',
                          opacity: 0.82,
                          marginBlockEnd: '0.2rem',
                        }}
                      >
                        {companionBridge.book.category || SOURCE_TYPE_META[inferSourceType(companionBridge.book)].shortLabel}
                      </span>
                      <span
                        className={detectIndicScriptClass(companionBridge.book.title)}
                        style={{
                          fontFamily: 'var(--font-serif)',
                          fontSize: '1.12rem',
                          fontWeight: 500,
                          lineHeight: 1.3,
                        }}
                      >
                        {companionBridge.book.title}
                      </span>
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <h3
                      className={detectIndicScriptClass(companionBridge.book.title)}
                      style={{
                        margin: 0,
                        fontSize: '1.15rem',
                        fontWeight: 600,
                        color: 'var(--ink-primary)',
                        lineHeight: 1.32,
                      }}
                    >
                      {companionBridge.book.title}
                      {companionBridge.book.chapterTitle ? ` · ${companionBridge.book.chapterTitle}` : ''}
                    </h3>
                    <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.56, color: 'var(--ink-secondary)' }}>
                      {companionBridge.reason}
                    </p>
                  </div>
                </div>
              </SomethingConnects>

              {companionBridge.secondaryBook && (
                <div className="today-topic-footer">
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: 'var(--brand-forest)',
                    }}
                  >
                    Continuing a topic · {companionBridge.secondaryBook.category || 'On your shelf'}
                  </span>
                  <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.56, color: 'var(--ink-secondary)' }}>
                    Whenever you feel like it, {companionBridge.secondaryBook.author}’s{' '}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{
                        display: 'inline',
                        padding: 0,
                        fontWeight: 600,
                        color: 'var(--ink-primary)',
                        textDecoration: 'underline',
                        textUnderlineOffset: '3px',
                        fontSize: 'inherit',
                      }}
                      onClick={() => onOpenBook(companionBridge.secondaryBook!.id, false)}
                    >
                      {companionBridge.secondaryBook.title}
                    </button>{' '}
                    is waiting quietly on your shelf.
                  </p>
                </div>
              )}
            </>
          ) : (
            <SomethingConnects eyebrow="Personal knowledge companion">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
                  Your reading becomes your living memory.
                </h3>
                <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.58, color: 'var(--ink-secondary)' }}>
                  Start with one book, essay, or paper. Highlight or take notes only when something resonates, discuss tricky passages in your preferred language, and revisit ideas without pressure.
                </p>
                <div style={{ paddingBlockStart: '0.25rem' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('url')}>
                    <Plus size={13} /> Add Your First Read
                  </button>
                </div>
              </div>
            </SomethingConnects>
          )}
        </aside>
      </section>

      {/* Below Hairline: Calm Reading Rhythm (no compulsory rings, no streak threats) */}
      <section className="today-rhythm-section" aria-label="Reading rhythm">
        <div className="today-rhythm-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.85rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', flex: '1 1 280px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: 'var(--brand-forest)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                  }}
                >
                  <CalendarDays size={13} /> Reading Rhythm
                </span>
                <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                  {rhythm.daysReadThisWeek} of 7 days · {rhythm.sessionsThisWeek}{' '}
                  {rhythm.sessionsThisWeek === 1 ? 'session' : 'sessions'} this week
                  {minutesToday > 0 ? ` · ${Math.floor(minutesToday)}m today` : ''}
                </span>
              </div>
              <div style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                {coachLine}
              </div>
            </div>

            {/* 7-Day Calm Rhythm Dots */}
            <div className="week-strip" role="img" aria-label={`Read on ${rhythm.daysReadThisWeek} of the last 7 days`}>
              {last7Days.map((day) => {
                const shortWeekday = day.label.slice(0, 3);
                const didRead = day.minutes > 0 || day.recalls > 0;
                return (
                  <div
                    key={day.dateKey}
                    className="week-day-pill"
                    title={`${day.label}: ${day.minutes > 0 ? `${day.minutes}m read` : 'Rest day'}`}
                  >
                    <div
                      className={`week-day-circle ${didRead ? 'done-read' : ''} ${day.isToday ? 'is-today' : ''}`}
                      style={
                        didRead
                          ? { background: 'var(--brand-forest)', color: 'var(--on-brand-forest)', borderColor: 'var(--brand-forest)' }
                          : undefined
                      }
                    >
                      {didRead ? <Check size={13} /> : null}
                    </div>
                    <span style={{ color: day.isToday ? 'var(--brand-forest)' : undefined }}>
                      {day.isToday ? 'Today' : shortWeekday}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Intention Controls: 5 / 10 / 20 / 30 min or Custom + Weekly reflection + Skip today */}
          <div
            style={{
              paddingTop: '0.75rem',
              borderBlockStart: '1px solid var(--border-hairline)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.55rem',
              fontSize: '0.76rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>Daily intention:</span>
              {QUICK_GOAL_MINUTES.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className={`btn btn-sm ${goal.dailyGoalMinutes === mins ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ padding: '0.18rem 0.54rem', fontSize: '0.73rem' }}
                  onClick={() => onUpdateGoalMinutes(mins)}
                >
                  {mins}m
                </button>
              ))}
              <button
                type="button"
                className={`btn btn-sm ${!QUICK_GOAL_MINUTES.includes(goal.dailyGoalMinutes) ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '0.18rem 0.54rem', fontSize: '0.73rem' }}
                onClick={onOpenSettings}
              >
                <SlidersHorizontal size={11} />{' '}
                {!QUICK_GOAL_MINUTES.includes(goal.dailyGoalMinutes) ? `${goal.dailyGoalMinutes}m` : 'Custom'}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              {onSaveWeeklyReflection && (
                <button
                  type="button"
                  className={`btn btn-sm ${weeklyOpen || thisWeekReflection ? 'btn-soft' : 'btn-ghost'}`}
                  style={{ fontSize: '0.74rem' }}
                  aria-expanded={weeklyOpen}
                  onClick={() => setWeeklyOpen((v) => !v)}
                >
                  <OrganicThreadMark state="connected" size="sm" />{' '}
                  {thisWeekReflection ? 'Weekly reflection ✓' : 'Weekly reflection'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}
                onClick={onToggleSkipToday}
              >
                {rhythm.skippedToday ? 'Resume today’s intention' : 'Skip today (guilt-free)'}
              </button>
            </div>
          </div>

          {/* Optional Calm Weekly Reflection Panel */}
          {weeklyOpen && onSaveWeeklyReflection && (
            <div
              style={{
                padding: '0.95rem 1.05rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-hairline)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.68rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--brand-forest)' }}>
                    Weekly Reflection · {currentWeekKey} (Optional)
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginBlockStart: '0.1rem' }}>
                    {rhythm.daysReadThisWeek} reading {rhythm.daysReadThisWeek === 1 ? 'day' : 'days'} · {rhythm.sessionsThisWeek}{' '}
                    {rhythm.sessionsThisWeek === 1 ? 'session' : 'sessions'} · {rhythm.minutesThisWeek} min logged this week.
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setWeeklyOpen(false)} aria-label="Close weekly reflection">
                  <X size={14} />
                </button>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.24rem', fontSize: '0.76rem', fontWeight: 600 }}>
                What idea or passage stood out most this week?
                <textarea
                  rows={2}
                  placeholder="One sentence is plenty…"
                  value={weeklyStoodOut}
                  onChange={(e) => setWeeklyStoodOut(e.target.value)}
                  style={{
                    padding: '0.5rem 0.68rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-paper)',
                    color: 'var(--ink-primary)',
                    fontSize: '0.84rem',
                    lineHeight: 1.5,
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.24rem', fontSize: '0.76rem', fontWeight: 600 }}>
                One idea to carry into next week (optional)
                <input
                  type="text"
                  placeholder="e.g., Try a 5-minute pre-mortem before Monday’s sprint plan"
                  value={weeklyCarry}
                  onChange={(e) => setWeeklyCarry(e.target.value)}
                  style={{
                    padding: '0.46rem 0.68rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-hairline)',
                    background: 'var(--bg-paper)',
                    color: 'var(--ink-primary)',
                    fontSize: '0.83rem',
                  }}
                />
              </label>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--ink-muted)' }}>How did this week’s pace feel?</span>
                  {(
                    [
                      ['too_fast', 'Felt too heavy'],
                      ['just_right', 'Just right'],
                      ['room_for_more', 'Room for more'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`btn btn-sm ${weeklyPace === id ? 'btn-primary' : ''}`}
                      style={{ fontSize: '0.72rem', padding: '0.18rem 0.52rem' }}
                      onClick={() => setWeeklyPace(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  {weeklyPace === 'too_fast' && goal.dailyGoalMinutes > 5 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.72rem' }}
                      onClick={() => onUpdateGoalMinutes(Math.max(5, goal.dailyGoalMinutes - 5))}
                    >
                      Ease goal to {Math.max(5, goal.dailyGoalMinutes - 5)}m
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!weeklyStoodOut.trim()}
                    onClick={() => {
                      onSaveWeeklyReflection({
                        whatStoodOut: weeklyStoodOut.trim(),
                        ideaToCarryForward: weeklyCarry.trim() || undefined,
                        paceFeeling: weeklyPace,
                      });
                      setWeeklyOpen(false);
                    }}
                  >
                    Save Reflection
                  </button>
                </div>
              </div>

              {weeklyReflections.length > 0 && (
                <div style={{ paddingTop: '0.55rem', borderBlockStart: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                    Recent Weekly Reflections ({weeklyReflections.length})
                  </div>
                  {weeklyReflections.slice(0, 3).map((ref) => (
                    <div key={ref.id} style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', lineHeight: 1.48 }}>
                      <strong style={{ color: 'var(--ink-primary)' }}>{ref.weekKey}:</strong> {ref.whatStoodOut}
                      {ref.ideaToCarryForward && <span style={{ color: 'var(--brand-forest)' }}> · Next: {ref.ideaToCarryForward}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Confirmation Dialog for Start Fresh */}
      <dialog
        ref={startFreshDialogRef}
        className="mempa-dialog"
        style={{ inlineSize: 'min(460px, calc(100dvw - 2rem))' }}
        aria-labelledby={startFreshTitleId}
        onClose={() => setConfirmStartFresh(false)}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="dialog-header">
          <div>
            <div className="section-kicker">Confirm Reset</div>
            <h1 id={startFreshTitleId} className="dialog-title">
              Start with a blank library?
            </h1>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setConfirmStartFresh(false)}
            aria-label="Close confirmation"
          >
            <X size={16} />
          </button>
        </div>
        <div className="dialog-body">
          <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--ink-secondary)' }}>
            This clears the sample books, takeaways, and sample reading log so you can start completely fresh with your own books, articles, and PDFs. You can restore the sample library anytime from Settings.
          </p>
        </div>
        <div className="dialog-footer">
          <button type="button" className="btn" autoFocus onClick={() => setConfirmStartFresh(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn"
            style={{ background: 'var(--brand-coral)', borderColor: 'var(--brand-coral)', color: '#fff' }}
            onClick={() => {
              setConfirmStartFresh(false);
              onStartBlankShelf();
            }}
          >
            Yes, Start Fresh
          </button>
        </div>
      </dialog>
    </div>
  );
}
