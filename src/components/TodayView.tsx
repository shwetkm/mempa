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
  Lightbulb,
  MessageSquareText,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  Book,
  CoachPreferences,
  DailyLogEntry,
  ReadingGoal,
  ReadingSessionRecord,
  RecallSession,
  UserMemory,
  WeeklyReflectionEntry,
} from '../types/mempa';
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

type TodayViewProps = {
  goal: ReadingGoal;
  coachPreferences: CoachPreferences;
  dailyLog: Record<string, DailyLogEntry>;
  readingSessions: ReadingSessionRecord[];
  minutesToday: number;
  recallsToday: number;
  isSampleShelf: boolean;
  books: Book[];
  recalls: RecallSession[];
  userMemories?: UserMemory[];
  weeklyReflections?: WeeklyReflectionEntry[];
  onSaveWeeklyReflection?: (entry: Omit<WeeklyReflectionEntry, 'id' | 'weekKey' | 'createdAt'>) => void;
  onOpenBook: (bookId: string, autoListen?: boolean) => void;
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

function formatTimeEstimate(minutesLeft: number, dailyGoalMinutes: number): string {
  if (minutesLeft <= 0) return 'Almost done';
  if (minutesLeft <= Math.max(20, dailyGoalMinutes)) {
    return `~${Math.max(3, minutesLeft)} min left`;
  }
  const sessions = Math.ceil(minutesLeft / Math.max(5, dailyGoalMinutes));
  return `~${minutesLeft} min left · ~${sessions} sessions`;
}

export function TodayView({
  goal,
  coachPreferences,
  dailyLog,
  readingSessions,
  minutesToday,
  recallsToday,
  isSampleShelf,
  books,
  recalls,
  userMemories = [],
  weeklyReflections = [],
  onSaveWeeklyReflection,
  onOpenBook,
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

  const activeLibrary = useMemo(() => books.filter((b) => !b.archived), [books]);

  // 1. Continue Reading: one prominent active in-progress item
  const activeReadingItem = useMemo(() => {
    const inProgress = activeLibrary
      .filter((b) => getReadingStatus(b) === 'reading')
      .sort((a, b) => Date.parse(b.lastOpenedAt || '') - Date.parse(a.lastOpenedAt || ''));
    return inProgress[0] || null;
  }, [activeLibrary]);

  // Next Read suggestion (used when no active item exists, OR in the secondary slot when no review is due)
  const nextReadSuggestion = useMemo(() => {
    const candidates = activeLibrary.filter(
      (b) => !b.finished && b.id !== activeReadingItem?.id,
    );
    if (candidates.length === 0) return null;

    const targetMins = Math.max(5, goal.dailyGoalMinutes);
    const scored = candidates.map((b) => {
      const fitsSession = b.minutesLeft <= targetMins ? 30 : Math.max(0, 20 - (b.minutesLeft - targetMins) * 0.3);
      const started = b.progressPct > 0 ? 15 : 10;
      return { book: b, score: fitsSession + started };
    });
    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0].book;
    const typeLabel = SOURCE_TYPE_META[inferSourceType(chosen)].shortLabel.toLowerCase();
    const reason =
      chosen.minutesLeft <= targetMins
        ? `A focused ${typeLabel} (${Math.max(3, chosen.minutesLeft)} min left) that fits cleanly inside your ${targetMins}-minute goal.`
        : chosen.progressPct > 0
          ? `You’re already ${chosen.progressPct}% into this ${typeLabel} — easy to pick right back up.`
          : `Queued next in ${chosen.category || 'your library'} with ~${Math.max(5, chosen.minutesLeft)} min remaining.`;
    return { book: chosen, reason };
  }, [activeLibrary, activeReadingItem?.id, goal.dailyGoalMinutes]);

  // 2. Remember Something: at most ONE prominent due-memory prompt
  const singleDueBook = useMemo(() => {
    const due = activeLibrary.filter((b) => isBookDueNow(b));
    if (due.length === 0) return null;
    // Prefer the oldest due item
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

  const recentTakeaway = recalls[0] || null;

  // 3. Supportive Reading Rhythm (no compulsory rings, no punitive streaks)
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

  const renderThumbIcon = (book: Book) => {
    const pct = Math.max(0, Math.min(100, book.finished ? 100 : book.progressPct));
    const r = 18;
    const circ = 2 * Math.PI * r;
    const dashOffset = circ * (1 - pct / 100);
    const HeroIcon =
      book.sourceKind === 'web-article' || book.format === 'web_article'
        ? Globe
        : book.format === 'physical_book'
          ? BookMarked
          : book.format === 'pdf' || book.pdfStorageKey || book.sourceKind === 'scanned-page'
            ? FileText
            : BookOpen;
    return (
      <div style={{ position: 'relative', inlineSize: '44px', blockSize: '44px', display: 'grid', placeItems: 'center' }}>
        <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
          <circle cx="22" cy="22" r={r} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="2.4" />
          <circle
            cx="22"
            cy="22"
            r={r}
            fill="none"
            stroke="#8be6be"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 320ms ease' }}
          />
        </svg>
        <HeroIcon size={18} color="#faf7f0" strokeWidth={1.9} />
      </div>
    );
  };

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {isSampleShelf && (
        <div className="sample-banner">
          <span>
            <strong>Sample library active</strong> — explore reading, contextual discussion, and synthesis, or start with your own books and articles.
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('physical')}>
              <Plus size={12} /> Add My Content
            </button>
            <button type="button" className="btn btn-sm" onClick={onOpenPersonalize}>
              <Sparkles size={12} /> Personalize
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

      {/* Primary Hierarchy: 1. Continue Reading (or Choose Your Next Read) + 2. Remember Something (or Next Read / Recent Takeaway) */}
      <div className="studio-split-grid">
        {/* LEFT: Continue Reading OR Choose Your Next Read */}
        <section className="hero-banner today-hero-single" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          {activeReadingItem ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.95rem' }}>
                <button
                  type="button"
                  aria-label={`Continue reading ${activeReadingItem.title}`}
                  onClick={() => onOpenBook(activeReadingItem.id, false)}
                  className={`hero-book-thumb cover-${activeReadingItem.coverTone}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                    ...(activeReadingItem.coverImage
                      ? {
                          backgroundImage: `url("${activeReadingItem.coverImage}")`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : {}),
                  }}
                >
                  {!activeReadingItem.coverImage && renderThumbIcon(activeReadingItem)}
                </button>

                <div style={{ minInlineSize: 0, flex: 1 }}>
                  <div className="hero-eyebrow" style={{ marginBlockEnd: '0.22rem', color: '#8be6be' }}>
                    <BookOpen size={12} /> Continue Reading · {SOURCE_TYPE_META[inferSourceType(activeReadingItem)].shortLabel} · {activeReadingItem.progressPct}%
                  </div>
                  <h1 className="hero-heading" style={{ marginBottom: '0.22rem', fontSize: 'clamp(1.48rem, 2.3vw, 1.95rem)' }}>
                    {activeReadingItem.title}
                  </h1>
                  <div style={{ fontSize: '0.84rem', color: 'rgba(246,243,235,0.84)' }}>
                    {activeReadingItem.author} · <strong>{resumeLocation}</strong>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#b4d6c5', marginBlockStart: '0.22rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Clock size={12} /> {formatTimeEstimate(activeReadingItem.minutesLeft, goal.dailyGoalMinutes)}
                  </div>
                </div>
              </div>

              <div className="goal-bar-track" style={{ background: 'rgba(255,255,255,0.14)', blockSize: '6px' }}>
                <div className="goal-bar-fill" style={{ width: `${Math.max(4, activeReadingItem.progressPct)}%`, background: '#8be6be' }} />
              </div>

              {activeReadingItem.curiosityHook && (
                <div className="hero-curiosity-box">
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#f5bc62', fontWeight: 700, marginBlockEnd: '0.2rem' }}>
                      Where You Left Off
                    </div>
                    <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: '0.94rem', lineHeight: 1.46, color: '#faf7f0' }}>
                      “{activeReadingItem.curiosityHook}”
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    title="Refresh prompt"
                    aria-label="Refresh reading prompt"
                    onClick={handleRefreshHeroHook}
                    disabled={refreshingHook}
                    style={{ color: '#c4e4d4', padding: '0.28rem', flexShrink: 0 }}
                  >
                    <RefreshCw size={13} className={refreshingHook ? 'spin-icon' : ''} />
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#faf7f0', color: '#14332a', borderColor: '#faf7f0', padding: '0.5rem 1rem', fontSize: '0.84rem' }}
                  onClick={() => onOpenBook(activeReadingItem.id, false)}
                >
                  <BookOpen size={14} /> Continue Reading
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.24)', color: '#fff' }}
                  onClick={() => onOpenBook(activeReadingItem.id, true)}
                >
                  <Headphones size={13} /> Listen
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: '#dff2e8', fontSize: '0.77rem' }}
                  onClick={() => onOpenAssistantForBook(activeReadingItem.id)}
                >
                  <MessageSquareText size={13} /> Discuss
                </button>
                {activeLibrary.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: '#f5bc62', fontSize: '0.76rem', marginInlineStart: 'auto' }}
                    onClick={() => setShowMoodPicker((v) => !v)}
                  >
                    <Compass size={12} /> Match time {showMoodPicker ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                )}
              </div>

              {showMoodPicker && (
                <div className="hero-catchup-drawer" style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div className="mood-chip-row">
                    {MOODS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`mood-chip ${selectedMood === m.id ? 'active' : ''}`}
                        onClick={() => handleMoodMatch(m.id)}
                        disabled={loadingMatch}
                      >
                        {m.short}
                      </button>
                    ))}
                  </div>
                  {(loadingMatch || recommendedBook) && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.8rem', color: '#dff2e8' }}>
                        {loadingMatch
                          ? 'Finding a good fit from your library…'
                          : recommendedBook
                            ? <>Suggested fit: <strong>{recommendedBook.title}</strong></>
                            : null}
                      </span>
                      {recommendedBook && !loadingMatch && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ background: '#faf7f0', color: '#14332a', borderColor: '#faf7f0', padding: '0.25rem 0.65rem' }}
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
          ) : nextReadSuggestion ? (
            /* Empty Continue Reading state → Choose Your Next Read */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div className="hero-eyebrow" style={{ color: '#8be6be' }}>
                <Compass size={12} /> Choose Your Next Read · {SOURCE_TYPE_META[inferSourceType(nextReadSuggestion.book)].shortLabel}
              </div>
              <h1 className="hero-heading" style={{ marginBottom: '0.15rem', fontSize: 'clamp(1.48rem, 2.3vw, 1.95rem)' }}>
                {nextReadSuggestion.book.title}
              </h1>
              <div style={{ fontSize: '0.84rem', color: 'rgba(246,243,235,0.84)' }}>
                {nextReadSuggestion.book.author} · {formatTimeEstimate(nextReadSuggestion.book.minutesLeft, goal.dailyGoalMinutes)}
              </div>
              <p className="hero-copy" style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.52 }}>
                {nextReadSuggestion.reason}
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBlockStart: '0.2rem' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#faf7f0', color: '#14332a', borderColor: '#faf7f0', padding: '0.5rem 1rem', fontSize: '0.84rem' }}
                  onClick={() => onOpenBook(nextReadSuggestion.book.id, false)}
                >
                  <BookOpen size={14} /> Start Reading
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.24)', color: '#fff' }}
                  onClick={() => onOpenAddBook('url')}
                >
                  <Plus size={13} /> Add Something New
                </button>
              </div>
            </div>
          ) : (
            /* Completely empty library state */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div className="hero-eyebrow" style={{ color: '#8be6be' }}>
                <BookOpen size={12} /> Choose Your Next Read
              </div>
              <h1 className="hero-heading">Read more. Think deeper. Remember what matters.</h1>
              <p className="hero-copy">
                Add a physical book, paste an essay or research paper link, or upload a PDF/EPUB to start your personal knowledge library.
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#faf7f0', color: '#14332a', borderColor: '#faf7f0', padding: '0.5rem 0.95rem' }}
                  onClick={() => onOpenAddBook('physical')}
                >
                  <BookMarked size={14} /> Add a Book
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.24)', color: '#fff' }}
                  onClick={() => onOpenAddBook('url')}
                >
                  <Globe size={13} /> Paste a Link
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.24)', color: '#fff' }}
                  onClick={() => onOpenAddBook('pdf')}
                >
                  <FileText size={13} /> Upload a File
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT: Remember Something (AT MOST ONE due prompt) OR Next Read / Recent Takeaway (never an empty review card!) */}
        {singleDueBook ? (
          <section className="ritual-deck-card" aria-label="Remember something">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
              <div>
                <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
                  Remember Something
                </div>
                <h2 style={{ margin: '0.12rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.18rem', fontWeight: 700 }}>
                  {singleDueBook.title}
                </h2>
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginBlockStart: '0.12rem' }}>
                  {singleDueBook.chapterTitle}
                  {singleDueBook.retentionPct !== null ? ` · Last recall ${singleDueBook.retentionPct}%` : ''}
                </div>
              </div>
              {totalDueCount > 1 && (
                <span className="pill pill-amber" style={{ fontSize: '0.7rem' }}>
                  1 of {totalDueCount} due
                </span>
              )}
            </div>

            <div
              style={{
                padding: '0.95rem 1.05rem',
                borderRadius: '12px',
                background: 'var(--bg-paper)',
                border: '1px solid var(--border-hairline)',
                fontFamily: 'var(--font-serif)',
                fontSize: '0.98rem',
                lineHeight: 1.5,
                color: 'var(--ink-primary)',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
              }}
            >
              <div>{duePromptQuestion}</div>
              <div style={{ fontFamily: 'var(--font-sans)', fontSize: '0.74rem', color: 'var(--ink-muted)', marginBlockStart: '0.5rem' }}>
                Try recalling in your own words before checking your notes. Optional — snooze anytime.
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', position: 'relative' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onStartRecall(singleDueBook)}
              >
                <Lightbulb size={13} /> Recall now
              </button>

              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-expanded={snoozeOpen}
                  onClick={() => setSnoozeOpen((v) => !v)}
                >
                  <Clock size={13} /> Snooze
                </button>
                {snoozeOpen && (
                  <div className="reader-popover" role="menu" style={{ minInlineSize: '150px', insetBlockEnd: 'calc(100% + 0.35rem)', insetBlockStart: 'auto' }}>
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
                style={{ marginInlineStart: 'auto' }}
                onClick={onOpenReviewMore}
              >
                Review more <ArrowRight size={13} />
              </button>
            </div>
          </section>
        ) : nextReadSuggestion && activeReadingItem ? (
          /* No review due → Next Read suggestion (no empty review card!) */
          <section className="ritual-deck-card" aria-label="Next read suggestion">
            <div>
              <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
                Up Next When Ready
              </div>
              <h2 style={{ margin: '0.12rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.16rem', fontWeight: 700 }}>
                {nextReadSuggestion.book.title}
              </h2>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginBlockStart: '0.1rem' }}>
                {nextReadSuggestion.book.author} · {SOURCE_TYPE_META[inferSourceType(nextReadSuggestion.book)].shortLabel}
              </div>
            </div>

            <div
              style={{
                padding: '0.9rem 1rem',
                borderRadius: '12px',
                background: 'var(--bg-paper)',
                border: '1px solid var(--border-hairline)',
                fontSize: '0.86rem',
                lineHeight: 1.55,
                color: 'var(--ink-secondary)',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: '0.4rem',
              }}
            >
              <div>{nextReadSuggestion.reason}</div>
              {nextReadSuggestion.book.coverQuote && (
                <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: '0.88rem', color: 'var(--ink-primary)' }}>
                  “{nextReadSuggestion.book.coverQuote.slice(0, 140)}{nextReadSuggestion.book.coverQuote.length > 140 ? '…' : ''}”
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onOpenBook(nextReadSuggestion.book.id, false)}
              >
                <BookOpen size={13} /> Open Next Read
              </button>
              {recentTakeaway && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenReviewMore}>
                  Recent ideas <ArrowRight size={13} />
                </button>
              )}
            </div>
          </section>
        ) : recentTakeaway ? (
          /* Fallback when no review due & no extra unread item → Recent Takeaway */
          <section className="ritual-deck-card" aria-label="Recent takeaway">
            <div>
              <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
                Recent Takeaway
              </div>
              <h2 style={{ margin: '0.12rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.14rem', fontWeight: 700 }}>
                {recentTakeaway.bookTitle}
              </h2>
              <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                {recentTakeaway.chapterOrSection || recentTakeaway.chapterTitle} · {formatTimestamp(recentTakeaway.createdAt)}
              </div>
            </div>

            <div
              style={{
                padding: '0.9rem 1rem',
                borderRadius: '12px',
                background: 'var(--bg-sage-soft)',
                color: '#173f2f',
                fontFamily: 'var(--font-serif)',
                fontSize: '0.96rem',
                lineHeight: 1.52,
                flex: 1,
              }}
            >
              “{recentTakeaway.memoryCrystal}”
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <button type="button" className="btn btn-sm" onClick={() => onOpenBook(recentTakeaway.bookId, false)}>
                <BookOpen size={13} /> Open Source
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenReviewMore}>
                All ideas <ArrowRight size={13} />
              </button>
            </div>
          </section>
        ) : (
          /* Clean companion intro when user has a brand-new blank library */
          <section className="ritual-deck-card" aria-label="Getting started">
            <div>
              <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
                Personal Knowledge Companion
              </div>
              <h2 style={{ margin: '0.12rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.16rem', fontWeight: 700 }}>
                Your reading becomes your knowledge.
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.58, color: 'var(--ink-secondary)', flex: 1 }}>
              Start with one book, essay, or paper. Highlight or take notes only when something resonates, discuss tricky passages with your Assistant, and revisit key ideas at your own pace.
            </p>
            <div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('url')}>
                <Plus size={13} /> Add Your First Read
              </button>
            </div>
          </section>
        )}
      </div>

      {/* 3. Supportive Reading Rhythm (NO compulsory rings, NO streak threats, skippable intention) */}
      <section
        className="surface-card"
        style={{
          padding: '1.05rem 1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.85rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flex: '1 1 280px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <CalendarDays size={13} /> Reading Rhythm
              </span>
              <span className="pill pill-sage" style={{ fontSize: '0.71rem' }}>
                {rhythm.daysReadThisWeek} of 7 days · {rhythm.sessionsThisWeek} {rhythm.sessionsThisWeek === 1 ? 'session' : 'sessions'} this week
              </span>
              {minutesToday > 0 && (
                <span className="pill" style={{ fontSize: '0.71rem' }}>
                  {Math.floor(minutesToday)} min today
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', lineHeight: 1.48 }}>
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
                        ? { background: 'var(--brand-forest)', color: '#fff', borderColor: 'var(--brand-forest)' }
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

        {/* Intention Controls: 5 / 10 / 20 / 30 min or Custom + Allow Skipping */}
        <div
          style={{
            paddingTop: '0.7rem',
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
                style={{ padding: '0.16rem 0.52rem', fontSize: '0.73rem' }}
                onClick={() => onUpdateGoalMinutes(mins)}
              >
                {mins}m
              </button>
            ))}
            <button
              type="button"
              className={`btn btn-sm ${!QUICK_GOAL_MINUTES.includes(goal.dailyGoalMinutes) ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '0.16rem 0.52rem', fontSize: '0.73rem' }}
              onClick={onOpenSettings}
            >
              <SlidersHorizontal size={11} />{' '}
              {!QUICK_GOAL_MINUTES.includes(goal.dailyGoalMinutes) ? `${goal.dailyGoalMinutes}m` : 'Custom'}
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            {onSaveWeeklyReflection && (
              <button
                type="button"
                className={`btn btn-sm ${weeklyOpen || thisWeekReflection ? 'btn-soft' : 'btn-ghost'}`}
                style={{ fontSize: '0.74rem' }}
                aria-expanded={weeklyOpen}
                onClick={() => setWeeklyOpen((v) => !v)}
              >
                <Sparkles size={12} />{' '}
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

        {/* Optional Calm Weekly Reflection Panel (Phase 2 Blueprint) */}
        {weeklyOpen && onSaveWeeklyReflection && (
          <div
            style={{
              padding: '0.9rem 1rem',
              borderRadius: '12px',
              background: 'var(--bg-paper)',
              border: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--brand-forest)' }}>
                  Weekly Reflection · {currentWeekKey} (Optional)
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginBlockStart: '0.1rem' }}>
                  {rhythm.daysReadThisWeek} reading {rhythm.daysReadThisWeek === 1 ? 'day' : 'days'} · {rhythm.sessionsThisWeek} {rhythm.sessionsThisWeek === 1 ? 'session' : 'sessions'} · {rhythm.minutesThisWeek} min logged this week.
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
                style={{ padding: '0.48rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.83rem', lineHeight: 1.48 }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.24rem', fontSize: '0.76rem', fontWeight: 600 }}>
              One idea to carry into next week (optional)
              <input
                type="text"
                placeholder="e.g., Try a 5-minute pre-mortem before Monday’s sprint plan"
                value={weeklyCarry}
                onChange={(e) => setWeeklyCarry(e.target.value)}
                style={{ padding: '0.44rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.82rem' }}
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
              <div style={{ paddingTop: '0.5rem', borderBlockStart: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                  Recent Weekly Reflections ({weeklyReflections.length})
                </div>
                {weeklyReflections.slice(0, 3).map((ref) => (
                  <div key={ref.id} style={{ fontSize: '0.77rem', color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
                    <strong style={{ color: 'var(--ink-primary)' }}>{ref.weekKey}:</strong> {ref.whatStoodOut}
                    {ref.ideaToCarryForward && <span style={{ color: 'var(--brand-forest)' }}> · Next: {ref.ideaToCarryForward}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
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
            style={{ background: '#b93829', borderColor: '#b93829', color: '#fff' }}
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
