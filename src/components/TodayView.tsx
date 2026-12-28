import { useMemo, useState } from 'react';
import { BookMarked, BookOpen, FileText, Globe, Headphones, Mic, Minus, Phone, Plus } from 'lucide-react';
import type {
  AccountabilityCheckInRecord,
  AccountabilityResolution,
  Book,
  CoachPreferences,
  DailyLogEntry,
  GuidedSession,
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
import type { PersonalizationProfile } from '../lib/personalizationMemory';
import type { BookPick } from '../lib/bookPick';
import {
  formatCommitmentDate,
  getAllActiveCommitments,
} from '../lib/commitments';
import type { ImportSourceTab } from './AddBookDialog';
import { isBookDueNow } from '../lib/srs';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { useT, useUiLang } from '../lib/uiText';
import { shortTitle, spokenTime } from '../lib/mempaCall';
import { getLastSevenDays, getWeeklyMinutes, MAX_SESSION, MIN_SESSION, type SessionPlan } from '../lib/sessionPlan';
import { DailyCall, type DailyCallProps } from './DailyCall';
import { getRememberedIdeas } from './RememberedIdeas';
import type { CompanionVoiceState } from './MempaCompanionVisuals';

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
  pick: BookPick;
  onSkipBook: (bookId: string) => void;
  /** One thing at a time for someone new. 'call': no call yet. 'own': tried the sample only. 'time': no daily time yet. */
  step: 'call' | 'own' | 'time' | null;
  /** Mempa rings on this screen, now */
  onRingMe: () => void;
  /** How long the next sitting of this book should be, and why */
  getPlan: (book: Book) => SessionPlan;
  guidedSessions: GuidedSession[];
  onStartSession: (bookId: string, minutes: number) => void;
  dailyCall: DailyCallProps;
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

export function TodayView({
  userName,
  coachPreferences,
  dailyLog,
  readingSessions,
  isSampleShelf,
  books,
  recalls,
  readingCommitments = [],
  accountabilityCheckIns = [],
  personalizationProfile,
  pick,
  onSkipBook,
  step,
  onRingMe,
  getPlan,
  guidedSessions,
  onStartSession,
  dailyCall,
  onOpenBook,
  onSplitBookIntoParts,
  onResolveAccountabilityCheckIn,
  onUpdateReminderFrequency,
  onTalkThroughCheckIn,
  onStartRecall,
  onOpenAddBook,
  onStartBlankShelf,
  onDismissSampleBanner,
}: TodayViewProps) {
  const t = useT();
  const activeLibrary = useMemo(() => books.filter((b) => !b.archived), [books]);

  const allActiveCommitments = useMemo(
    () => getAllActiveCommitments(readingCommitments, activeLibrary),
    [readingCommitments, activeLibrary],
  );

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

  const readyIdea = useMemo(
    () => getRememberedIdeas(recalls, books).find((i) => i.ready && i.book) || null,
    [recalls, books],
  );
  const readyBook =
    readyIdea?.book || activeLibrary.find((b) => b.progressPct > 0 && isBookDueNow(b)) || null;
  const firstName = (() => {
    const raw = String(userName || '').trim();
    return !raw || /^(local reader|reader|guest|sarvam demo)$/i.test(raw) ? '' : raw.split(/\s+/)[0];
  })();
  const { book, splitOffer } = pick;
  const plan = book ? getPlan(book) : null;
  const [override, setOverride] = useState<{ bookId: string; minutes: number } | null>(null);
  const minutes = (override && override.bookId === book?.id ? override.minutes : plan?.minutes) || MIN_SESSION;
  const changeMinutes = (by: number) =>
    book &&
    setOverride({ bookId: book.id, minutes: Math.min(MAX_SESSION, Math.max(MIN_SESSION, minutes + by)) });
  const weekly = getWeeklyMinutes(readingSessions, guidedSessions);
  const days = getLastSevenDays(readingSessions, guidedSessions);
  const mostRead = Math.max(1, ...days.map((d) => d.minutes));
  const hasReadToday = days[6].minutes > 0;
  const lang = useUiLang();
  const plainLang = lang === 'hinglish' ? 'en' : lang;
  const at = spokenTime(dailyCall.time, plainLang);
  const dayName = (date: Date, weekday: 'short' | 'long') =>
    new Intl.DateTimeFormat(`${plainLang === 'od' ? 'or' : plainLang}-IN`, { weekday }).format(date);
  // Not when Mempa is about to ask for it: seeing the answer first would spoil the asking.
  const lastWords =
    book && readyBook?.id !== book.id
      ? [...recalls].filter((r) => r.bookId === book.id && r.transcript).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]?.transcript
      : undefined;
  const otherPlans = allActiveCommitments.filter((c) => c.book.id !== book?.id);

  const addButtons = (
    <div className="today-actions">
      <button type="button" className="btn btn-primary" onClick={() => onOpenAddBook('url')}>
        <Globe size={16} /> {t('Paste a link', 'Link daalo')}
      </button>
      <button type="button" className="btn" onClick={() => onOpenAddBook('pdf')}>
        <FileText size={16} /> {t('Upload a PDF', 'PDF daalo')}
      </button>
      <button type="button" className="btn" onClick={() => onOpenAddBook('physical')}>
        <BookMarked size={16} /> {t('A paper book', 'Kaagaz wali book')}
      </button>
    </div>
  );

  if (book && step === 'call') {
    return (
      <div className="page-container today-simple">
        <section className="today-date today-next">
          <h1>{t('Let Mempa call you', 'Mempa ko call karne do')}</h1>
          <p>
            {t(
              'It rings on this screen. You read for a few minutes, then say what you remember. Mempa helps with both.',
              'Isi screen par ring hoga. Kuch minute padho, phir bolo kya yaad raha. Dono mein Mempa saath hai.',
            )}
          </p>
          <button type="button" className="call-answer" onClick={onRingMe}>
            <Phone size={20} aria-hidden="true" /> {t('Call me now', 'Abhi call karo')}
          </button>
          <p className="today-next-book">
            {t('You will read', 'Aap padhoge')}: <strong className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</strong>
          </p>
          <div className="today-else">
            <button type="button" onClick={() => onOpenBook(book.id)}>
              <BookOpen size={16} aria-hidden="true" /> {t('Read without a call', 'Bina call ke padho')}
            </button>
          </div>
        </section>
        {dailyCall.enabled && <DailyCall key={dailyCall.time} {...dailyCall} />}
      </div>
    );
  }

  if (book && step === 'own') {
    return (
      <div className="page-container today-simple">
        <section className="today-own">
          <h1>{t('Now read something of your own', 'Ab apna kuch padho')}</h1>
          <p>{t('Add one thing you have been meaning to read. Mempa does the same with it.', 'Ek cheez daalo jo kab se padhni hai. Mempa uske saath bhi yahi karegi.')}</p>
          {addButtons}
        </section>
        <section className="today-recall">
          <div>
            <h2>{t('Or carry on with the sample', 'Ya sample hi aage padho')}</h2>
            <p className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</p>
          </div>
          <button type="button" className="btn" onClick={onRingMe}>
            <Phone size={16} aria-hidden="true" /> {t('Call me now', 'Abhi call karo')}
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="page-container today-simple">
      {isSampleShelf && (
        <p className="today-sample">
          {t('These are sample books.', 'Yeh sample books hain.')}{' '}
          <button type="button" className="recall-link" onClick={onStartBlankShelf}>
            {t('Start with an empty shelf', 'Khaali shelf se shuru karo')}
          </button>
          <button type="button" className="recall-link" onClick={onDismissSampleBanner}>
            {t('Keep them', 'Rehne do')}
          </button>
        </p>
      )}

      <header>
        <h1>{firstName ? t(`Hello, ${firstName}`, `Namaste, ${firstName}`) : t('Hello', 'Namaste')}</h1>
      </header>

      {book ? (
        <section className="today-date" aria-label={t('Read today', 'Aaj padho')}>
          <div className="today-date-main">
            <div className={`today-cover cover-${book.coverTone}`} aria-hidden="true">
              {book.coverImage ? <img src={book.coverImage} alt="" /> : <span>{shortTitle(book.title)}</span>}
            </div>
            <div>
              <p className="today-when">
                {hasReadToday
                  ? t('You have read today. More if you like.', 'Aaj padh liya. Mann ho toh aur.')
                  : dailyCall.enabled
                    ? t(`Your reading time: ${at}`, `Padhne ka time: ${at}`)
                    : t('Your next read', 'Ab yeh padho')}
              </p>
              <h2 className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</h2>
              <p>{t(...pick.reason)}</p>
            </div>
          </div>
          {lastWords && (
            <blockquote className={detectIndicScriptClass(lastWords)}>
              <span>{t('Last time you said', 'Pichhli baar aapne kaha')}</span>“{lastWords}”
            </blockquote>
          )}
          <div className="today-start">
            <button type="button" className="call-answer" onClick={() => onStartSession(book.id, minutes)}>
              <BookOpen size={20} aria-hidden="true" />
              {t(`Read for ${minutes} minutes`, `${minutes} minute padho`)}
            </button>
            <div className="today-length">
              <button type="button" onClick={() => changeMinutes(-1)} disabled={minutes <= MIN_SESSION} aria-label={t('One minute less', 'Ek minute kam')}>
                <Minus size={16} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => changeMinutes(1)} disabled={minutes >= MAX_SESSION} aria-label={t('One minute more', 'Ek minute zyada')}>
                <Plus size={16} aria-hidden="true" />
              </button>
              <span>{minutes === plan?.minutes ? t(...plan.reason) : t('Your choice for today.', 'Aaj ke liye aapki pasand.')}</span>
            </div>
          </div>
          <div className="today-else">
            <button type="button" onClick={onRingMe}>
              <Phone size={16} aria-hidden="true" /> {t('Call me now', 'Abhi call karo')}
            </button>
            {book.format !== 'physical_book' && (
              <button type="button" onClick={() => onOpenBook(book.id, true)}>
                <Headphones size={16} aria-hidden="true" /> {t('Listen instead', 'Sunna hai')}
              </button>
            )}
            {books.some((b) => b.id !== book.id && !b.finished && !b.archived) && (
              <button type="button" onClick={() => onSkipBook(book.id)}>
                {t('Not this one', 'Yeh nahi')}
              </button>
            )}
            {splitOffer && onSplitBookIntoParts && (
              <button
                type="button"
                onClick={() => onSplitBookIntoParts(splitOffer.bookId, splitOffer.recommendedParts, splitOffer.minutesPerPart)}
              >
                {t('Too long? Break it into small parts', 'Bahut lamba hai? Chhote hisson mein baant do')}
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="today-empty">
          <h2>{t('Add one thing you want to finish', 'Ek cheez daalo jo poori karni hai')}</h2>
          {addButtons}
        </section>
      )}

      {book && step === 'time' && (
        <section className="today-time">
          <DailyCall key={dailyCall.time} {...dailyCall} />
        </section>
      )}

      {readyBook && (
        <section className="today-recall" aria-label={t('Say it again', 'Dobara bolo')}>
          <div>
            <h2>{t('Do you still remember this?', 'Yeh abhi bhi yaad hai?')}</h2>
            <p>
              {readyBook.title}.{' '}
              {t('One minute, in your own words.', 'Ek minute, apne shabdon mein.')}
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => onStartRecall(readyBook)}>
            <Mic size={16} aria-hidden="true" /> {t('Tell Mempa', 'Mempa ko batao')}
          </button>
        </section>
      )}

      <div className="today-pair">
        <section className="today-week">
          <h2>{t(`${weekly.thisWeek} minutes this week`, `Is hafte ${weekly.thisWeek} minute`)}</h2>
          <ol aria-label={t('Minutes read each day', 'Roz kitne minute padha')}>
            {days.map(({ date, minutes: read }) => (
              <li key={date.toISOString()} data-read={read > 0} aria-label={`${dayName(date, 'long')}: ${read}`}>
                <b>{read || ''}</b>
                <i style={{ blockSize: `${read ? 10 + (read / mostRead) * 46 : 4}px` }} />
                <span>{dayName(date, 'short')}</span>
              </li>
            ))}
          </ol>
          {weekly.lastWeek > 0 && <p>{t(`The week before: ${weekly.lastWeek}`, `Pichhle hafte: ${weekly.lastWeek}`)}</p>}
        </section>
        {book && step !== 'time' && <DailyCall key={dailyCall.time} {...dailyCall} />}
      </div>

      {(otherPlans.length > 0 || dueCheckIns.length > 0) && (
        <details className="today-more">
          <summary>
            {dueCheckIns.length > 0
              ? t('Need to change your plan?', 'Plan badalna hai?')
              : t(`Other plans (${otherPlans.length})`, `Baaki plans (${otherPlans.length})`)}
          </summary>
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
          <ul>
            {otherPlans.map(({ commitment, book: planned }) => (
              <li key={commitment.id}>
                <button type="button" onClick={() => onOpenBook(planned.id, false)}>
                  <strong>{planned.title}</strong>
                  <span>
                    {commitment.targetMinutesPerSession} min · {commitment.preferredTimeWindow}
                    {commitment.targetDate ? ` · ${formatCommitmentDate(commitment.targetDate)}` : ''}
                    {commitment.status === 'paused' ? ` · ${t('paused', 'ruka hua')}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
