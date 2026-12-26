import { useMemo } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  FileText,
  Globe,
  Scissors,
  Sparkles,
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
import {
  detectDueAccountabilityCheckIns,
  type AccountabilityCheckInPrompt,
} from '../lib/accountability';
import { AccountabilityCheckInCard } from './AccountabilityCheckInCard';
import {
  selectPersonalizedTodayFocus,
  type PersonalizationProfile,
} from '../lib/personalizationMemory';
import {
  formatCommitmentDate,
  getActiveCommitmentForBook,
  getAllActiveCommitments,
  getPrimaryTodayCommitment,
} from '../lib/commitments';
import type { ImportSourceTab } from './AddBookDialog';
import {
  computeWeeklyRhythmAndObservations,
  getReadingStatus,
  inferSourceType,
  SOURCE_TYPE_META,
} from '../lib/coach';
import { isBookDueNow } from '../lib/srs';
import {
  deriveImplicitMultilingualContext,
  detectIndicScriptClass,
  GREETING_STRINGS,
} from '../lib/indicTypography';
import {
  MarginTickRuler,
  type CompanionVoiceState,
} from './MempaCompanionVisuals';

type TodayViewProps = {
  userName?: string | null;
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
  personalizationProfile?: PersonalizationProfile;
  weeklyReflections?: WeeklyReflectionEntry[];
  onSaveWeeklyReflection?: (entry: Omit<WeeklyReflectionEntry, 'id' | 'weekKey' | 'createdAt'>) => void;
  onOpenBook: (bookId: string, autoListen?: boolean) => void;
  onSplitBookIntoParts?: (bookId: string, numParts: number, minutesPerPart: number) => void;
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
  alwaysOnActive?: boolean;
  micMuted?: boolean;
  voiceError?: string | null;
  canRetryVoice?: boolean;
  recentVoiceTurns?: VoiceCompanionTurn[];
  onStartVoice?: () => void;
  onStopVoice?: (focusBook: Book | null) => void;
  onSleepVoice?: () => void;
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
  userName,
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
  personalizationProfile,
  onOpenBook,
  onSplitBookIntoParts,
  onResolveAccountabilityCheckIn,
  onUpdateReminderFrequency,
  onTalkThroughCheckIn,
  onOpenLibrary,
  onStartRecall,
  onOpenAddBook,
  onStartBlankShelf,
  onDismissSampleBanner,
}: TodayViewProps) {
  const activeLibrary = useMemo(() => books.filter((b) => !b.archived), [books]);

  const primaryCommitmentPair = useMemo(
    () => getPrimaryTodayCommitment(readingCommitments, activeLibrary),
    [readingCommitments, activeLibrary],
  );

  const allActiveCommitments = useMemo(
    () => getAllActiveCommitments(readingCommitments, activeLibrary),
    [readingCommitments, activeLibrary],
  );

  // Closed-loop personalization: honors explicit commitments first, otherwise picks highest-priority
  // & time-of-day-compatible read, with 1-line "why this today" + friction-reducing split offer.
  const todayFocus = useMemo(() => {
    if (personalizationProfile) {
      return selectPersonalizedTodayFocus({
        activeLibrary,
        primaryCommitmentBook: primaryCommitmentPair?.book || null,
        profile: personalizationProfile,
      });
    }
    const fallbackBook =
      primaryCommitmentPair?.book ||
      activeLibrary
        .filter((b) => getReadingStatus(b) === 'reading')
        .sort((a, b) => Date.parse(b.lastOpenedAt || '') - Date.parse(a.lastOpenedAt || ''))[0] ||
      activeLibrary.find((b) => getReadingStatus(b) !== 'finished') ||
      null;
    const fallbackNext =
      activeLibrary.find(
        (b) => b.id !== fallbackBook?.id && getReadingStatus(b) !== 'finished' && !b.archived,
      ) || null;
    return {
      primaryBook: fallbackBook,
      whyToday: null,
      whyTone: null,
      splitOffer: null,
      nextUpBook: fallbackNext,
      nextUpReason: null,
    };
  }, [activeLibrary, primaryCommitmentPair, personalizationProfile]);

  const activeReadingItem = todayFocus.primaryBook;

  const dueCheckIns = useMemo(
    () =>
      detectDueAccountabilityCheckIns({
        commitments: readingCommitments,
        books: activeLibrary,
        dailyLog,
        readingSessions,
        checkIns: accountabilityCheckIns,
        coachPreferences,
        knownPatterns: personalizationProfile?.patterns.map((p) => p.content) || [],
      }),
    [
      readingCommitments,
      activeLibrary,
      dailyLog,
      readingSessions,
      accountabilityCheckIns,
      coachPreferences,
      personalizationProfile,
    ],
  );

  const activeHeroCommitment = useMemo(
    () => (activeReadingItem ? getActiveCommitmentForBook(readingCommitments, activeReadingItem.id) : null),
    [readingCommitments, activeReadingItem],
  );

  const rhythm = useMemo(
    () =>
      computeWeeklyRhythmAndObservations({
        dailyLog,
        readingSessions,
        books,
        minutesToday,
        recallsToday,
        coachPreferences,
      }),
    [dailyLog, readingSessions, books, minutesToday, recallsToday, coachPreferences],
  );

  const multilingual = useMemo(
    () =>
      deriveImplicitMultilingualContext({
        languagePreferences,
        books: activeLibrary,
        activeBook: activeReadingItem,
      }),
    [languagePreferences, activeLibrary, activeReadingItem],
  );

  const greetingEntry = GREETING_STRINGS[multilingual.defaultGreetingLocale] || GREETING_STRINGS.en;
  const firstName = useMemo(() => {
    const raw = String(userName || '').trim();
    if (!raw || /^local reader$/i.test(raw) || /^reader$/i.test(raw)) return '';
    return raw.replace(/\s+demo$/i, '').split(/\s+/)[0] || '';
  }, [userName]);
  const greetingText = firstName ? `${greetingEntry.salutation}, ${firstName}` : greetingEntry.salutation;

  const resumeLocation = activeReadingItem
    ? activeReadingItem.format === 'physical_book' && activeReadingItem.totalPages
      ? `Page ${activeReadingItem.currentPage || 0} of ${activeReadingItem.totalPages}`
      : activeReadingItem.chapterTitle || `${activeReadingItem.progressPct}% read`
    : '';

  // Up to 1 quiet secondary item: a due recall OR the next read waiting on the shelf
  const dueRecallBook = useMemo(
    () => activeLibrary.find((b) => b.readingMode !== 'leisure' && isBookDueNow(b)) || null,
    [activeLibrary],
  );

  const nextUpBook = todayFocus.nextUpBook;
  const nextUpReason = todayFocus.nextUpReason;

  return (
    <div className="page-container today-calm-shell">
      {/* Subtle sample shelf banner (only on first visit) */}
      {isSampleShelf && (
        <div className="sample-shelf-banner" role="region" aria-label="Sample reading shelf">
          <span>Exploring sample reads — add your own anytime.</span>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <button type="button" className="btn btn-soft btn-sm" onClick={onStartBlankShelf}>
              Clear samples
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onDismissSampleBanner}>
              Keep
            </button>
          </div>
        </div>
      )}

      {/* 1. Calm Header */}
      <section className="today-calm-header">
        <div>
          <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
            {formatEditorialDate()}
            {minutesToday > 0 ? ` · ${Math.floor(minutesToday)} min read today` : ''}
            {rhythm.daysReadThisWeek > 0 ? ` · ${rhythm.daysReadThisWeek} of 7 days` : ''}
          </span>
          <h1 className="today-display-h1" style={{ marginBlockStart: '0.2rem' }}>
            {greetingText}
          </h1>
        </div>
      </section>

      {/* 1.5. Gentle Missed-Session / Target Check-In (ONLY rendered when genuinely due) */}
      {dueCheckIns.length > 0 &&
        onResolveAccountabilityCheckIn &&
        onUpdateReminderFrequency &&
        onTalkThroughCheckIn && (
          <AccountabilityCheckInCard
            prompts={dueCheckIns}
            coachPreferences={coachPreferences}
            onResolveCheckIn={onResolveAccountabilityCheckIn}
            onUpdateReminderFrequency={onUpdateReminderFrequency}
            onOpenReader={(bookId) => onOpenBook(bookId, false)}
            onTalkThroughCheckIn={onTalkThroughCheckIn}
          />
        )}

      {/* 2. Focal Point 1 — Today's Read (Single Uncluttered Hero) */}
      {activeReadingItem ? (
        <section className="today-commitment-hero" aria-label="Today's reading">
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
                <span style={{ fontSize: '0.62rem', textTransform: 'uppercase', letterSpacing: '0.08em', opacity: 0.82, fontWeight: 600 }}>
                  {SOURCE_TYPE_META[inferSourceType(activeReadingItem)].shortLabel}
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <span
                    className={detectIndicScriptClass(activeReadingItem.title)}
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: '0.92rem',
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', flex: 1, minInlineSize: 0 }}>
            <div className="today-continue-eyebrow">
              <span className="mempa-coral-dot" aria-hidden="true" />
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
                {activeHeroCommitment
                  ? `TODAY’S READ · ${activeHeroCommitment.targetMinutesPerSession} MIN${activeHeroCommitment.targetDate ? ` · BY ${formatCommitmentDate(activeHeroCommitment.targetDate)}` : ''}`
                  : `CONTINUE READING · ${goal.dailyGoalMinutes} MIN GOAL`}
              </span>
            </div>

            <h2
              className={detectIndicScriptClass(activeReadingItem.title)}
              style={{
                margin: 0,
                fontFamily: 'var(--font-serif)',
                fontSize: 'clamp(1.38rem, 2.5vw, 1.7rem)',
                lineHeight: 1.22,
                fontWeight: 600,
                color: 'var(--ink-primary)',
              }}
            >
              {activeReadingItem.title}
            </h2>

            <div style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
              {activeReadingItem.author} · {resumeLocation}
            </div>

            <MarginTickRuler
              pct={activeReadingItem.progressPct}
              label={`${activeReadingItem.progressPct}% read`}
            />

            {/* Closed-loop 1-line personalization cue grounded in Memory */}
            {todayFocus.whyToday && (
              <div className="today-memory-cue" data-tone={todayFocus.whyTone || 'priority'}>
                <Sparkles size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{todayFocus.whyToday}</span>
              </div>
            )}

            {/* Show non-destructive Checkpoints first if set, otherwise split Parts/Chapters */}
            {activeReadingItem.checkpoints && activeReadingItem.checkpoints.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {activeReadingItem.checkpoints.slice(0, 6).map((cp) => {
                  const isNext =
                    !cp.completed &&
                    activeReadingItem.checkpoints!.find((x) => !x.completed)?.id === cp.id;
                  return (
                    <span
                      key={cp.id}
                      className="font-mono-sm"
                      style={{
                        padding: '0.18rem 0.55rem',
                        borderRadius: '9999px',
                        background: cp.completed
                          ? 'rgba(11, 59, 46, 0.1)'
                          : isNext
                            ? 'rgba(171, 53, 19, 0.1)'
                            : 'var(--bg-surface-low)',
                        color: cp.completed
                          ? 'var(--brand-forest)'
                          : isNext
                            ? 'var(--brand-coral)'
                            : 'var(--ink-secondary)',
                        fontSize: '0.72rem',
                      }}
                    >
                      {cp.completed ? '✓ ' : ''}{cp.title} · {cp.rangeLabel} · {cp.minutes}m
                    </span>
                  );
                })}
              </div>
            ) : activeReadingItem.chapters && activeReadingItem.chapters.length > 1 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {activeReadingItem.chapters.slice(0, 5).map((ch) => (
                  <span
                    key={ch.id}
                    className="font-mono-sm"
                    style={{
                      padding: '0.18rem 0.55rem',
                      borderRadius: '9999px',
                      background: ch.completed
                        ? 'rgba(11, 59, 46, 0.1)'
                        : ch.id === activeReadingItem.activeChapterId
                          ? 'rgba(171, 53, 19, 0.1)'
                          : 'var(--bg-surface-low)',
                      color: ch.completed
                        ? 'var(--brand-forest)'
                        : ch.id === activeReadingItem.activeChapterId
                          ? 'var(--brand-coral)'
                          : 'var(--ink-secondary)',
                      fontSize: '0.72rem',
                    }}
                  >
                    {ch.completed ? '✓ ' : ''}{ch.title.length > 24 ? `${ch.title.slice(0, 24)}…` : ch.title} · {ch.minutes}m
                  </span>
                ))}
              </div>
            ) : null}

            {/* Single obvious reading CTA — Mempa lives cleanly in the unified bottom bar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', paddingBlockStart: '0.25rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onOpenBook(activeReadingItem.id, false)}
              >
                <BookOpen size={15} />
                <span>Continue Reading</span>
                <ArrowRight size={15} />
              </button>
              {todayFocus.splitOffer && onSplitBookIntoParts && (
                <button
                  type="button"
                  className="btn btn-soft"
                  title="Break this long read into short parts based on your reading patterns"
                  onClick={() =>
                    onSplitBookIntoParts(
                      todayFocus.splitOffer!.bookId,
                      todayFocus.splitOffer!.recommendedParts,
                      todayFocus.splitOffer!.minutesPerPart,
                    )
                  }
                >
                  <Scissors size={14} />
                  <span>{todayFocus.splitOffer.label}</span>
                </button>
              )}
              {onOpenLibrary && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={onOpenLibrary}
                >
                  Browse Library
                </button>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="today-commitment-hero" aria-label="Add your first read">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', flex: 1 }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
              START CALM
            </span>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.5rem', fontWeight: 600 }}>
              Add one thing you actually want to finish.
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-secondary)', maxInlineSize: '520px', lineHeight: 1.55 }}>
              Paste a link, upload a PDF, or track a book. Mempa handles planning, organizing, and
              remembering from the bar below so you only focus on reading.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingBlockStart: '0.2rem' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('url')}>
                <Globe size={14} /> Paste a link
              </button>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenAddBook('pdf')}>
                <FileText size={14} /> Upload PDF
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenAddBook('physical')}>
                <BookMarked size={14} /> Track a book
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Active Reading Commitments Strip (always clearly visible when user has plans!) */}
      {allActiveCommitments.length > 0 && (
        <section className="today-plans-section" aria-label="Your reading plans">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', letterSpacing: '0.07em' }}>
              YOUR READING PLANS ({allActiveCommitments.length})
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {allActiveCommitments.map(({ commitment, book }) => {
              const cpCount = (book.checkpoints || []).length;
              const doneCps = (book.checkpoints || []).filter((c) => c.completed).length;
              const partCount = (book.chapters || []).length;
              const doneParts = (book.chapters || []).filter((c) => c.completed).length;
              return (
                <div key={commitment.id} className="today-plan-row">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', minInlineSize: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1rem', color: 'var(--ink-primary)' }}>
                        {book.title}
                      </strong>
                      {commitment.status === 'paused' && (
                        <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>PAUSED</span>
                      )}
                    </div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                      {commitment.targetMinutesPerSession}m/session · {commitment.preferredTimeWindow}
                      {cpCount > 0
                        ? ` · ${doneCps}/${cpCount} checkpoints done`
                        : partCount > 1
                          ? ` · ${doneParts}/${partCount} parts done`
                          : ''}
                      {commitment.targetDate ? ` · by ${formatCommitmentDate(commitment.targetDate)}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    style={{ flexShrink: 0 }}
                    onClick={() => onOpenBook(book.id, false)}
                  >
                    Open →
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Focal Point 3 — Quiet 2-Card Strip (Only if there's a due recall or next read) */}
      {(dueRecallBook || nextUpBook) && (
        <section className="today-quiet-strip" aria-label="Up next">
          {dueRecallBook && (
            <div className="today-quiet-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>
                QUICK RECALL · 1 MIN
              </span>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem' }}>
                {dueRecallBook.title}
              </strong>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                See what stayed with you from this read — no pressure.
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => onStartRecall(dueRecallBook)}
                >
                  Recall idea
                </button>
              </div>
            </div>
          )}

          {nextUpBook && (
            <div className="today-quiet-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>
                UP NEXT IN LIBRARY
              </span>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem' }}>
                {nextUpBook.title}
              </strong>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                {nextUpReason ||
                  `${nextUpBook.author} · ${nextUpBook.progressPct > 0 ? `${nextUpBook.progressPct}% read` : 'Saved for later'}`}
              </p>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => onOpenBook(nextUpBook.id, false)}
                >
                  Open
                </button>
                {onOpenLibrary && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={onOpenLibrary}
                  >
                    Library →
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
