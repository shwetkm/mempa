import { localeOf, useRegion } from './lib/region';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mic, X } from 'lucide-react';
import type {
  AppTheme,
  AssistantConversation,
  Book,
  BookChapter,
  BookMetadata,
  CoachPreferences,
  Collection,
  DerivedInsight,
  DerivedInsightKind,
  GamificationState,
  HighlightColor,
  InlineNote,
  IntelligentQuestion,
  KnowledgeBrief,
  KnowledgeGraphState,
  LanguagePreferences,
  LivingThemeSynthesis,
  MempaReadState,
  NavTab,
  PdfHighlight,
  ReaderJumpTarget,
  ReaderPreferences,
  ReaderProfile,
  ReadingBookmark,
  ReadingCommitment,
  ReadingPlannerSettings,
  ReadingGoal,
  ReadingMode,
  BookSkipReason,
  GuidedSession,
  ReadingSessionRecord,
  RecallSession,
  ReviewEvent,
  ReviewSchedule,
  ReviewSurface,
  SourceType,
  StructuredMemoryItem,
  SupportedLanguageCode,
  UserMemory,
  VoiceChatSession,
  VoiceCompanionSurface,
  VoiceCompanionTurn,
  WeeklyReflectionEntry,
  CallLogEntry,
} from './types/mempa';
import {
  distillLivingTheme,
  extractUserMemories,
  refreshPersonalizationMemory,
  synthesizeDerivedInsights,
  type DesignedCollectionGroup,
} from './lib/sarvamApi';
import {
  adoptSnapshot,
  claimOldLibrary,
  countOldBooks,
  createBlankState,
  hasSavedLibrary,
  loadMempaState,
  openLibraryOf,
  loadSarvamDemoState,
  saveMempaState,
  hasOtherTabSaved,
  setInCloud,
  dropBrowserCopy,
  saveSarvamDemoState,
} from './lib/storage';
import { deletePdfBinary } from './lib/pdfStore';
import { getDescendantCollectionIds } from './lib/collections';
import {
  computeWeeklyRhythmAndObservations,
  DEFAULT_COACH_PREFERENCES,
  getBookCollectionIds,
  getCurrentWeekKey,
} from './lib/coach';
import { mergeLibrary } from './lib/mergeLibrary';
import { getLastSyncedAt, pullCloudSnapshot, pullIfNewer, addUnsaved, pushCloudSnapshot, setSyncAccount } from './lib/cloudSync';
import { requestNotificationPermission, sendReadingReminderNotification } from './lib/notifications';
import { getChapterPages } from './lib/chapterNav';
import {
  describeRhythm,
  findStatedLimit,
  getLastSevenDays,
  getExtraStep,
  getSessionOutcome,
  getStatedNotes,
  getWeeklyMinutes,
  isOneOffDue,
  planNextSession,
  PLANNED_MINUTES_REASON,
  RHYTHM_MEMORY_ID,
  SHORT_PART_REASON,
  shouldRing,
  MAX_SESSION, MIN_SESSION,
  type SessionPlan,
} from './lib/sessionPlan';
import { MEMPA_VOICE, toCode } from './lib/languages';
import { useT, useUiLang, voiceLangOf, isLangNew, isUiLang, markLangSaved, markLangSettled, showUiLang } from './lib/uiText';
import { getGoalFitKey, getStatedGoals, CHOSEN_REASON, TOP_REASON, pickBook, rankBooks, skipMemoryId } from './lib/bookPick';
import { matchGoalsToBooks } from './lib/sarvamApi';
import { NotThisOneDialog } from './components/NotThisOneDialog';
import { MempaCallPanel, type CameraSeen, type ActiveSession } from './components/MempaCallPanel';
import { SNOOZE_MINUTES, useMempaCall } from './hooks/useMempaCall';
import type { VoiceConversation } from './hooks/useMempaVoiceCompanion';
import { shortTitle, type MempaCall } from './lib/mempaCall';
import { hasDeclinedCalls, type PhoneDetails } from './lib/phoneCall';
import { usePhoneCall } from './hooks/usePhoneCall';
import { endCall, logCall } from './lib/callLog';
import { PhoneRinging } from './components/PhoneRinging';
import { IncomingCall } from './components/IncomingCall';
import { decodeSharedReadParam } from './lib/shareDiscuss';
import {
  applyStreakQualification,
  syncStreakAndQuests,
  getBookActiveChapter,
  todayKey,
} from './lib/gamification';
import { RECALL_PASS_THRESHOLD } from './lib/srs';
import { chapterReviews, gapAfterAnswer, gapBeforeExam, nextDueAt } from './lib/revision';
import { examBooks, examChapters, examDates, examPace, markChapter, withChapterNames } from './lib/exam';
import { ExamDialog } from './components/ExamDialog';
import { ExamCard, ExamInvite } from './components/ExamCard';
import { ChapterList } from './components/ChapterList';
import type { PlanSpan } from './components/PlannerView';
import { PrimaryNavShell } from './components/PrimaryNavShell';
import { TodayView } from './components/TodayView';
import { BookshelfView } from './components/BookshelfView';
import { BookPlanDialog } from './components/BookPlanDialog';
import { BacklogResetModal, type BacklogDecision } from './components/BacklogResetModal';
import { HowToReadDialog } from './components/HowToReadDialog';
import { ReadyDialog } from './components/ReadyDialog';
import { LandingPageView } from './components/LandingPageView';
import { executeVoiceAgentTools } from './lib/voiceAgentTools';
import { indexPdfInBackground } from './lib/pdfExtract';
import { withPdfText } from './lib/pageParts';
import {
  fetchAuthSession,
  signOutAuth,
  type AuthSessionState,
} from './lib/googleAuth';

const ReaderView = lazy(() =>
  import('./components/ReaderView').then((m) => ({ default: m.ReaderView })),
);
const MyMemoryView = lazy(() =>
  import('./components/MyMemoryView').then((m) => ({ default: m.MyMemoryView })),
);
import { useMempaVoiceCompanion } from './hooks/useMempaVoiceCompanion';
import {
  buildBookCheckpoints,
  getActiveCommitmentForBook,
  localDateIso,
  splitBookIntoSections,
} from './lib/commitments';
import { resolveBookPrimaryTheme, resolveInsightTheme } from './lib/memoryThemes';
import {
  buildPersonalizationProfile,
  computeHiddenAgentSignals,
  computeSmartCommitmentDefaults,
} from './lib/personalizationMemory';
import {
  buildPastSessionsContext,
  buildSessionSummary,
  createVoiceChatSession,
  deriveSessionTitle,
  MAX_TURNS_PER_SESSION,
  MAX_VOICE_SESSIONS,
} from './lib/voiceSessions';
import { enforceEpistemicHonesty } from './lib/memoryEngine';
import { startNewCameraSitting } from './lib/cameraChoice';
import { createPaperBook } from './lib/paperBook';
import { advancePdfProgress } from './lib/pdfProgress';
import { PlannerView } from './components/PlannerView';
import { PutOffDialog, type PutOffAnswer } from './components/PutOffDialog';
import { minutesLeftNow } from './lib/minutesLeft';
import { getCallTimes, withTime } from './lib/callTimes';
import { clearOpenSitting, keepOpenSitting, takeOpenSitting } from './lib/openSitting';
import { buildReadingPlan, dateKey, fromKey, groupGoals, MAX_STUDY_DAY, minutesThatFit, isPuttingOff, learnDailyMinutes, NO_PLANNER, PUT_OFF_LIMIT, SHORT_PART, suggestDayOff } from './lib/readingPlan';
import { AddBookDialog, type ImportSourceTab } from './components/AddBookDialog';
import { callLine } from './lib/mempaCall';
import { setFullScreen, useFullScreen } from './lib/fullScreen';
import { describeLook, nextTextSize, startListening, zoomOpenPdf } from './lib/readerLook';
import { DEMO_BOOK_ID } from './data/sarvamDemoLibrary';
import { TRY_MINUTES, TryGuide } from './components/TryGuide';
import { GuestWorkDialog } from './components/GuestWorkDialog';
import { bringGuestWork, guestTitles, markGuestTab, refuseGuestWork, wasGuestInThisTab } from './lib/guestWork';
import { WelcomeDialog, hasSeenWelcome, markWelcomeSeen } from './components/WelcomeDialog';
import { isSameTitle, takeWish, type LandingWish } from './lib/landingWish';
import { SettingsDialog } from './components/SettingsDialog';
import { CollectionOnboardingDialog } from './components/CollectionOnboardingDialog';
import { OrganizeLibraryDialog } from './components/OrganizeLibraryDialog';

type CalmNotice = {
  id: string;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
};

const CALL_STATE_KEY = 'mempa_daily_call_v1';
const CALL_ONCE_KEY = 'mempa_call_once_v1';

/** A guest has been through the four steps once */
/** What would take a first-time visitor away from the guided story */
const NOT_WHILE_TRYING = ['open_book', 'skip_book', 'navigate_to', 'plan_reading', 'add_book'];
const TRIED_KEY = 'mempa_tried_v1';

export default function App() {
  const [state, setState] = useState<MempaReadState>(() => loadMempaState());
  const [authLoading, setAuthLoading] = useState(true);
  /** Already signed in when the page opened, rather than signing in now */
  const wasSignedInRef = useRef(false);
  const [authSession, setAuthSession] = useState<AuthSessionState>({
    authenticated: false,
    configured: false,
    googleClientId: null,
    user: null,
  });

  useEffect(() => {
    let cancelled = false;
    void fetchAuthSession().then((session) => {
      if (!cancelled) {
        wasSignedInRef.current = session.authenticated;
        setAuthSession(session);
        setAuthLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window === 'undefined') return 'today';
    const hash = window.location.hash.replace(/^#\/?/, '').trim();
    if (hash === 'library') return 'library';
    if (hash === 'memory') return 'memory';
    if (hash === 'talk' || hash === 'assistant') return 'today';
    if (hash.startsWith('read/')) {
      const id = decodeURIComponent(hash.slice(5));
      const initial = loadMempaState();
      if (initial.books.some((b) => b.id === id)) return 'reader';
    }
    return 'today';
  });
  // "Back" in the reader returns to wherever the reader came from.
  const lastDeskTabRef = useRef<NavTab>('today');
  useEffect(() => {
    if (activeTab !== 'reader') lastDeskTabRef.current = activeTab;
  }, [activeTab]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [activeBookId, setActiveBookId] = useState<string>(() => {
    const initial = loadMempaState();
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace(/^#\/?/, '').trim();
      if (hash.startsWith('read/')) {
        const id = decodeURIComponent(hash.slice(5));
        if (initial.books.some((b) => b.id === id)) return id;
      }
    }
    const recent = [...initial.books].sort(
      (a, b) => Date.parse(b.lastOpenedAt || '') - Date.parse(a.lastOpenedAt || ''),
    )[0];
    return recent?.id || initial.books[0]?.id || 'book-kahneman';
  });
  const [autoListen, setAutoListen] = useState(false);
  const isFull = useFullScreen();
  useEffect(() => {
    if (activeTab !== 'reader') setFullScreen(false);
  }, [activeTab]);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [readerJumpTarget, setReaderJumpTarget] = useState<ReaderJumpTarget | null>(null);

  const [planBookId, setPlanBookId] = useState<string | null>(null);
  const [voiceSelectedPassage, setVoiceSelectedPassage] = useState('');
  const [namedBook, setNamedBook] = useState<string | null>(null);
  /** Moved to a later day three times: time to ask why */
  const [putOffBookId, setPutOffBookId] = useState<string | null>(null);
  /** Opens "What Mempa knows about you" straight away, when a link leads there */
  const [showKnows, setShowKnows] = useState(false);
  const [readyBookId, setReadyBookId] = useState<string | null>(null);
  const [oldBooks, setOldBooks] = useState(0);
  /** Things a guest added in this browser, waiting for "yes, mine" */
  const [guestWork, setGuestWork] = useState<string[]>([]);
  const [backlogResetOpen, setBacklogResetOpen] = useState(false);
  const [synthesizingInsights, setSynthesizingInsights] = useState(false);
  const [synthesizingTheme, setSynthesizingTheme] = useState<string | null>(null);
  const [refreshingPersonalization, setRefreshingPersonalization] = useState(false);
  const lastAutoDistillRef = useRef<Map<string, number>>(new Map());
  const [addBookState, setAddBookState] = useState<{
    open: boolean;
    mode: ImportSourceTab;
    targetBookId: string;
    title?: string;
  }>({ open: false, mode: 'pdf', targetBookId: 'new' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [landingWish, setLandingWish] = useState<LandingWish | null>(null);
  const landingWishRef = useRef(landingWish);
  landingWishRef.current = landingWish;
  /** A guest's first visit: 'ring' until they answer, then the steps follow the call */
  const [tryOut, setTryOut] = useState<'ring' | 'on' | null>(null);
  const [tryCamera, setTryCamera] = useState<CameraSeen | null>(null);
  // The link in a calendar reading date. It survives signing in, then becomes a ringing call.
  const [joinRequested, setJoinRequested] = useState(() => typeof window !== 'undefined' && /^#\/?call$/.test(window.location.hash));
  // Tapped "your page is ready" during a phone call: they already said yes, so reading starts without ringing again.
  const [readNow, setReadNow] = useState<string | null>(
    () => (typeof window === 'undefined' ? null : (window.location.hash.match(/^#\/?now\/([\w-]*)$/)?.[1] ?? null)),
  );
  // A link or notification already says what happens next, so the first question would be in the way.
  const opensByLinkRef = useRef(false);
  opensByLinkRef.current = joinRequested || readNow !== null;
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'mempa-read-now') setReadNow(String(e.data.bookId || ''));
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);
  const uiLang = useUiLang();
  // Prices, dates and phone calls follow it, so everything is drawn again when it changes.
  useRegion();
  const t = useT();
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const sessionSecondsRef = useRef(0);
  const [call, setCall] = useState<MempaCall | null>(null);
  const conversationRef = useRef<VoiceConversation | null>(null);
  const [callMicOff, setCallMicOff] = useState(false);
  useEffect(() => setCallMicOff(false), [call?.id]);
  const keepMicOpen = Boolean(call?.voice) && call?.phase !== 'done' && !callMicOff;
  const afterReplyRef = useRef<(() => void) | null>(null);
  const [ringingBookId, setRingingBookId] = useState<string | null>(null);
  const [skipBookId, setSkipBookId] = useState<string | null>(null);
  const goalMatchTriedRef = useRef<string | null>(null);
  const [onboardingModal, setOnboardingModal] = useState<{
    open: boolean;
    mode: 'onboarding' | 'personalize';
  }>({ open: false, mode: 'personalize' });
  const [organizeModal, setOrganizeModal] = useState<{
    open: boolean;
    onlyUnsorted: boolean;
  }>({ open: false, onlyUnsorted: false });
  const [notices, setNotices] = useState<CalmNotice[]>([]);
  const queuedNoticesRef = useRef<Array<Omit<CalmNotice, 'id'>>>([]);
  const cloudSyncTimerRef = useRef<number | null>(null);
  /** Sends the latest changes now instead of in a moment */
  const sendNowRef = useRef<() => void>(() => undefined);
  const [cannotOpen, setCannotOpen] = useState(false);
  const [openTry, setOpenTry] = useState(0);
  const failedSavesRef = useRef(0);
  /** Taken from another tab, which has already saved it */
  const adoptedRef = useRef<MempaReadState | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const isSarvamDemoUser = authSession.authenticated && authSession.user?.provider === 'demo';

  // Whose library is on screen. Nothing is saved or uploaded until this matches who is signed in.
  const accountId = authSession.authenticated ? (isSarvamDemoUser ? 'demo' : authSession.user?.id || 'reader') : null;
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const isLibraryReady = !authLoading && accountId !== null && loadedFor === accountId;
  // Choosing Tamil for the screens means wanting Mempa to speak Tamil too. It is kept with the preferences,
  // because signing in swaps them. A voice language picked separately in the menu stays.
  const followedLang = state.languagePreferences?.screenLang;
  useEffect(() => {
    if (isLibraryReady) markLangSettled();
    if (followedLang === uiLang) {
      if (isLibraryReady) markLangSaved();
      return;
    }
    const isNew = isLangNew();
    // Signing in brings back the account's language, unless another was picked just before.
    if (isLibraryReady && accountId !== 'demo' && isUiLang(followedLang) && !isNew) {
      void showUiLang(followedLang);
      return;
    }
    // The first demo had Mempa explaining in Hindi and reading in English, whatever the screens said.
    const isOldDemoDefault = isSarvamDemoUser && state.languagePreferences?.preferredExplanationLanguage === 'hi-IN' && state.languagePreferences.preferredAudioLanguage === 'en-IN';
    if (!followedLang && !isNew && (uiLang === 'en' || uiLang === 'hinglish') && !isOldDemoDefault) return;
    const code = toCode(voiceLangOf(uiLang));
    setState((prev) => ({
      ...prev,
      languagePreferences: {
        ...(prev.languagePreferences || {
          preferredExplanationStyle: 'code-mixed' as const,
          preferredTtsSpeaker: MEMPA_VOICE,
        }),
        preferredExplanationLanguage: code,
        preferredAudioLanguage: code,
        screenLang: uiLang,
      },
    }));
  }, [uiLang, followedLang, isLibraryReady, accountId, isSarvamDemoUser, state.languagePreferences?.preferredExplanationLanguage, state.languagePreferences?.preferredAudioLanguage]);

  /** The cloud has been asked, so an empty shelf really is empty */
  const [isLibrarySettled, setIsLibrarySettled] = useState(false);
  const canUploadRef = useRef(false);
  const isShelfTrustedRef = useRef(false);
  const showLibrary = (next: MempaReadState, id: string) => {
    setState(next);
    setSelectedCollectionId('all');
    const linked = window.location.hash.match(/^#\/?read\/(.+)$/)?.[1];
    const linkedBook = linked && next.books.find((b) => b.id === decodeURIComponent(linked));
    setActiveBookId(linkedBook ? linkedBook.id : next.books[0]?.id || '');
    if (linkedBook) setActiveTab('reader');
    else setActiveTab((tab) => (tab === 'reader' ? 'today' : tab));
    setLoadedFor(id);
  };
  /** They tapped "Try it in 3 minutes" just now, so it starts, first visit or not */
  const askedToTryRef = useRef(false);
  const [hasTried, setHasTried] = useState(() => {
    try {
      return window.localStorage.getItem(TRIED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const startTry = () => {
    setTryOut('ring');
    setRingingBookId(DEMO_BOOK_ID);
  };
  const startTryRef = useRef(startTry);
  startTryRef.current = startTry;
  const showLibraryRef = useRef(showLibrary);
  showLibraryRef.current = showLibrary;
  useEffect(() => {
    if (authLoading) return;
    canUploadRef.current = false;
    setIsLibrarySettled(false);
    if (!accountId) {
      setLoadedFor(null);
      return;
    }
    openLibraryOf(accountId);
    setGuestWork([]);
    if (accountId === 'demo') {
      markGuestTab();
      const guestLibrary = loadSarvamDemoState(true);
      showLibraryRef.current(guestLibrary, accountId);
      setIsLibrarySettled(true);
      const wantsTry = askedToTryRef.current || !hasSeenWelcome();
      askedToTryRef.current = false;
      if (!wantsTry || opensByLinkRef.current) return;
      // Someone who already named their own book on the homepage goes straight to it.
      if (landingWishRef.current?.book) setWelcomeOpen(true);
      else if (guestLibrary.books.some((b) => b.id === DEMO_BOOK_ID)) startTryRef.current();
      return;
    }
    setSyncAccount(accountId);
    // Someone still signed in from before is the one who was using the shared library.
    if (!hasSavedLibrary() && wasSignedInRef.current) claimOldLibrary();
    const isKnownHere = hasSavedLibrary();
    if (isKnownHere) showLibraryRef.current(loadMempaState(), accountId);
    const syncedAt = getLastSyncedAt();
    let isCurrent = true;
    setCannotOpen(false);
    void pullCloudSnapshot().then((cloud) => {
      if (!isCurrent) return;
      // Showing an empty shelf here would look as if everything was gone.
      if (cloud.error && !isKnownHere) {
        setCannotOpen(true);
        return;
      }
      setInCloud(cloud.configured && !cloud.error);
      if (cloud.configured && !cloud.error) cloud.snapshot = addUnsaved(cloud.snapshot || null, cloud.updatedAt || null) || undefined;
      const isNewer = Boolean(cloud.updatedAt && syncedAt && Date.parse(cloud.updatedAt) > Date.parse(syncedAt));
      if (cloud.snapshot && Array.isArray(cloud.snapshot.books)) {
        if (!isKnownHere) showLibraryRef.current(adoptSnapshot(cloud.snapshot), accountId);
        else {
          const here = stateRef.current;
          // Nothing that is only in one of the two copies gets lost.
          const next = isNewer ? mergeLibrary(cloud.snapshot, here, syncedAt || '') : mergeLibrary(here, cloud.snapshot);
          if (next !== here) setState(adoptSnapshot(next));
        }
      } else if (!isKnownHere) {
        showLibraryRef.current(createBlankState(), accountId);
      }
      setOldBooks(countOldBooks());
      setIsLibrarySettled(true);
      // If the cloud could not be read, uploading might replace a library that is there.
      canUploadRef.current = cloud.configured && !cloud.error;
      // Without the cloud's copy, a later one could replace what is added now. It waits for the next visit.
      isShelfTrustedRef.current = !cloud.error;
    });
    return () => {
      isCurrent = false;
    };
  }, [accountId, authLoading, openTry]);

  // An empty shelf has one useful question, on every visit until it is answered.
  const isShelfEmpty = isLibrarySettled && state.books.length === 0;
  useEffect(() => {
    if (isShelfEmpty && !opensByLinkRef.current) setWelcomeOpen(true);
  }, [isShelfEmpty]);

  // What someone added as a guest should be waiting for them once they sign in.
  const takeGuestWork = () => {
    setGuestWork([]);
    if (!accountId) return;
    const next = bringGuestWork(state, accountId);
    if (!next) {
      enqueueNotice(t('Could not bring them over', 'Yeh nahi aa paya'), t('They are still safe in the guest library on this browser.', 'Guest library mein abhi bhi safe hain.'));
      return;
    }
    setState(next);
    setWelcomeOpen(false);
    setActiveTab('today');
    enqueueNotice(t('What you added is here', 'Aapka daala hua yahan hai'), t('It is saved to your account now.', 'Ab aapke account mein save hai.'));
  };
  useEffect(() => {
    if (!isLibrarySettled || !accountId || accountId === 'demo' || !isShelfTrustedRef.current) return;
    const titles = guestTitles(accountId);
    if (!titles.length) return;
    // Same tab and an empty shelf: it can only be them. Otherwise this may be a shared computer, so ask.
    if (isShelfEmpty && wasGuestInThisTab()) takeGuestWork();
    else setGuestWork(titles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLibrarySettled, accountId]);

  useEffect(() => {
    if (!isLibraryReady) return;
    if (state === adoptedRef.current) return;
    // Another tab saved since this one last looked. Keep both, instead of writing over it.
    if (!isSarvamDemoUser && hasOtherTabSaved()) {
      setState(mergeLibrary(loadMempaState(), state, getLastSyncedAt() || ''));
      return;
    }
    const res = isSarvamDemoUser ? saveSarvamDemoState(state) : saveMempaState(state);
    setStorageWarning(res.warning || null);
    // Guests all share one demo identity, so their activity never leaves this browser.
    if (canUploadRef.current && !isSarvamDemoUser) {
      if (cloudSyncTimerRef.current) window.clearTimeout(cloudSyncTimerRef.current);
      const sendNow = () => {
        if (cloudSyncTimerRef.current) window.clearTimeout(cloudSyncTimerRef.current);
        sendNowRef.current = () => undefined;
        void pushCloudSnapshot(state, (result) => {
          if (result.synced) dropBrowserCopy();
          if (result.newer) setState((now) => mergeLibrary(result.newer!, now, result.since || ''));
          failedSavesRef.current = result.error ? failedSavesRef.current + 1 : 0;
          if (failedSavesRef.current === 3) {
            enqueueNotice(t('Your library is not backing up right now', 'Library ka backup abhi nahi ho raha'), t('It is safe in this browser. Mempa keeps trying.', 'Is browser mein safe hai. Mempa koshish karta rahega.'));
          }
        });
      };
      sendNowRef.current = sendNow;
      cloudSyncTimerRef.current = window.setTimeout(sendNow, 3000);
    }
  }, [state, isSarvamDemoUser, isLibraryReady]);

  // Coming back to a device that was left open: see what the others saved meanwhile.
  useEffect(() => {
    if (!isLibraryReady || isSarvamDemoUser) return;
    let askedAt = Date.now();
    const look = () => {
      if (document.visibilityState === 'hidden') sendNowRef.current();
      if (document.visibilityState === 'hidden' || !canUploadRef.current || Date.now() - askedAt < 5000) return;
      askedAt = Date.now();
      void pullIfNewer().then((cloud) => {
        if (cloud && canUploadRef.current) setState((now) => mergeLibrary(cloud.snapshot, now, cloud.since));
      });
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    window.addEventListener('pagehide', look);
    return () => {
      window.removeEventListener('pagehide', look);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
    };
  }, [isLibraryReady, isSarvamDemoUser]);

  // Two tabs show the same library: when one saves, the other catches up.
  useEffect(() => {
    if (!isLibraryReady || isSarvamDemoUser) return;
    const catchUp = () => {
      if (document.visibilityState === 'hidden' || !hasOtherTabSaved()) return;
      const next = loadMempaState();
      adoptedRef.current = next;
      setState(next);
    };
    window.addEventListener('storage', catchUp);
    document.addEventListener('visibilitychange', catchUp);
    window.addEventListener('focus', catchUp);
    return () => {
      window.removeEventListener('storage', catchUp);
      document.removeEventListener('visibilitychange', catchUp);
      window.removeEventListener('focus', catchUp);
    };
  }, [isLibraryReady, isSarvamDemoUser]);

  useEffect(
    () => () => {
      if (cloudSyncTimerRef.current) window.clearTimeout(cloudSyncTimerRef.current);
    },
    [isLibraryReady],
  );

  // Sync URL hash with active destination so refresh & browser Back/Forward preserve context
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyHash = () => {
      const hash = window.location.hash.replace(/^#\/?/, '').trim();
      if (!hash) return;
      if (hash === 'call') setJoinRequested(true);
      else if (hash === 'today') setActiveTab('today');
      else if (hash === 'library') setActiveTab('library');
      else if (hash === 'plan') setActiveTab('plan');
      else if (hash === 'memory') {
        setActiveTab('memory');
      } else if (hash === 'talk' || hash === 'assistant') {
        setActiveTab('today');
      } else if (hash.startsWith('read/')) {
        const id = decodeURIComponent(hash.slice(5));
        if (stateRef.current.books.some((b) => b.id === id)) {
          setActiveBookId(id);
          setActiveTab('reader');
        }
      }
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Until the library is here, the address still says which page to open.
    if (typeof window === 'undefined' || !isLibraryReady) return;
    const targetHash =
      activeTab === 'reader' && activeBookId
        ? `#/read/${encodeURIComponent(activeBookId)}`
        : `#/${activeTab}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  }, [activeTab, activeBookId, isLibraryReady]);


  // Open shared Discuss Mode links (?share=...) directly in Reader with Discuss Mode active
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareParam = params.get('share');
    if (!shareParam) return;
    const sharedBook = decodeSharedReadParam(shareParam);
    // Clean URL immediately so refreshes don't duplicate
    params.delete('share');
    const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
    if (!sharedBook) return;

    setState((prev) => ({
      ...prev,
      isSampleShelf: false,
      books: [sharedBook, ...prev.books],
    }));
    setActiveBookId(sharedBook.id);
    setAutoListen(false);
    setActiveTab('reader');
    enqueueNotice(`Opened shared read`, `“${sharedBook.title}” with highlights & comments`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Apply app-wide Daylight / Candlelight Night theme cleanly on documentElement
  const appTheme: AppTheme = state.preferences?.appTheme || 'daylight';
  useEffect(() => {
    document.documentElement.dataset.appTheme = appTheme;
  }, [appTheme]);

  // Flush quiet status notices outside state updaters (StrictMode-safe)
  useEffect(() => {
    if (queuedNoticesRef.current.length === 0) return;
    const batch = queuedNoticesRef.current.splice(0);
    const created: CalmNotice[] = batch.map((n, idx) => ({
      id: `notice-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      ...n,
    }));
    setNotices((prev) => [...created, ...prev].slice(0, 3));
    created.forEach((item) => {
      window.setTimeout(() => {
        setNotices((prev) => prev.filter((x) => x.id !== item.id));
      }, item.onAction ? 9000 : 3600);
    });
  }, [state]);

  // Keep due dates and local-day state synced while open or on focus
  useEffect(() => {
    const sync = () => setState((prev) => syncStreakAndQuests(prev));
    const timer = window.setInterval(sync, 15 * 60 * 1000);
    window.addEventListener('focus', sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, []);

  const enqueueNotice = (
    title: string,
    subtitle?: string,
    action?: { label: string; onAction: () => void },
  ) => {
    if (queuedNoticesRef.current.some((n) => n.title === title && n.subtitle === subtitle)) return;
    queuedNoticesRef.current.push({
      title,
      subtitle,
      actionLabel: action?.label,
      onAction: action?.onAction,
    });
  };

  /**
   * Updates daily habit log & streak qualification cleanly (no XP, no RPG levels).
   */
  const applyHabitProgress = (
    prev: MempaReadState,
    opts: {
      noticeTitle?: string;
      noticeSubtitle?: string;
      books?: Book[];
      recalls?: RecallSession[];
      goalPatch?: Partial<ReadingGoal>;
      gamPatch?: (g: GamificationState) => GamificationState;
    },
  ): MempaReadState => {
    const nextBooks = opts.books ?? prev.books;
    const nextRecalls = opts.recalls ?? prev.recalls;
    const nextGam = opts.gamPatch ? opts.gamPatch(prev.gamification) : prev.gamification;

    const mergedGoalBase = opts.goalPatch ? { ...prev.goal, ...opts.goalPatch } : prev.goal;
    const qualifiedGoal = applyStreakQualification(
      mergedGoalBase,
      nextGam.dailyQuests.minutesLogged,
      nextGam.dailyQuests.recallsPassed,
    );

    if (opts.noticeTitle) {
      enqueueNotice(opts.noticeTitle, opts.noticeSubtitle);
    }

    const today = todayKey();
    const prevLog = prev.dailyLog || {};
    const nextDailyLog = {
      ...prevLog,
      [today]: {
        ...(prevLog[today] || { minutes: 0, recalls: 0 }),
        minutes: Math.max(prevLog[today]?.minutes || 0, Math.floor(nextGam.dailyQuests.minutesLogged)),
        recalls: Math.max(prevLog[today]?.recalls || 0, nextGam.dailyQuests.recallsPassed),
      },
    };

    return {
      ...prev,
      goal: qualifiedGoal,
      books: nextBooks,
      recalls: nextRecalls,
      dailyLog: nextDailyLog,
      gamification: nextGam,
    };
  };

  const activeBook = state.books.find((b) => b.id === activeBookId) || state.books[0];
  const exam = state.readingPlanner?.exam || null;
  const examDate = exam?.date || null;
  const reviews = chapterReviews({ books: state.books, events: state.reviewEvents || [], examDate });
  const dueCount = reviews.filter((r) => r.isDue).length;
  const [isExamOpen, setExamOpen] = useState(false);
  const [planSpan, setPlanSpan] = useState<PlanSpan>('goals');
  const coachPreferences: CoachPreferences = {
    ...DEFAULT_COACH_PREFERENCES,
    ...(state.coachPreferences || {}),
  };
  const personalizationEnabled = coachPreferences.personalizationEnabled !== false;
  const weeklyRhythm = computeWeeklyRhythmAndObservations({
    dailyLog: state.dailyLog || {},
    readingSessions: state.readingSessions || [],
    books: state.books,
    minutesToday: state.gamification.dailyQuests.minutesLogged,
    recallsToday: state.gamification.dailyQuests.recallsPassed,
    coachPreferences,
  });
  const daysReadThisWeek = weeklyRhythm.daysReadThisWeek;

  const handleOpenBook = (
    bookId: string,
    listen = false,
    jump?: Omit<ReaderJumpTarget, 'bookId'>,
  ) => {
    const openedAt = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === bookId ? { ...b, lastOpenedAt: openedAt } : b)),
    }));
    setActiveBookId(bookId);
    setAutoListen(listen);
    setReaderJumpTarget(jump ? { bookId, ...jump } : null);
    setActiveTab('reader');
  };

  const handleSaveReadingPosition = (
    bookId: string,
    pos: { lastScrollPct?: number; lastBlockId?: string },
  ) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              ...(pos.lastScrollPct !== undefined ? { lastScrollPct: pos.lastScrollPct } : {}),
              ...(pos.lastBlockId !== undefined ? { lastBlockId: pos.lastBlockId } : {}),
            }
          : b,
      ),
    }));
  };

  const handleSaveWeeklyReflection = (
    entry: Omit<WeeklyReflectionEntry, 'id' | 'weekKey' | 'createdAt'>,
  ) => {
    const weekKey = getCurrentWeekKey();
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const existing = (prev.weeklyReflections || []).filter((r) => r.weekKey !== weekKey);
      const next: WeeklyReflectionEntry = {
        id: `wr-${weekKey}`,
        weekKey,
        whatStoodOut: entry.whatStoodOut,
        ideaToCarryForward: entry.ideaToCarryForward,
        paceFeeling: entry.paceFeeling,
        createdAt: nowIso,
      };
      return {
        ...prev,
        weeklyReflections: [next, ...existing].slice(0, 26),
      };
    });
    enqueueNotice('Weekly reflection saved', `${weekKey} · Stored cleanly in your reading journal`);
  };

  const handleSelectChapter = (bookId: string, chapterId: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const ch = b.chapters.find((c) => c.id === chapterId);
        if (!ch) return b;
        // Keep the PDF on the same chapter as the text.
        const pages = b.pdfStorageKey ? getChapterPages(ch) : null;
        return {
          ...b,
          ...(pages ? { lastPdfPage: pages.start, currentPage: pages.start } : {}),
          activeChapterId: ch.id,
          chapterTitle: ch.title,
          blocks: ch.blocks,
          lastOpenedAt: now,
        };
      }),
    }));
  };

  const handleJumpToPage = (bookId: string, pageNumber: number) => {
    const targetBook = state.books.find((b) => b.id === bookId);
    if (!targetBook) return;
    const total = targetBook.pdfPageCount || targetBook.totalPages || pageNumber;
    const clamped = Math.max(1, Math.min(Math.max(total, pageNumber), Math.round(pageNumber)));
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const pageRe = new RegExp(`(?:-p|page-)${clamped}(?:\\.\\d+)?$`, 'i');
        const matchedChapter = (b.chapters || []).find((c) =>
          (c.blocks || []).some((blk) => pageRe.test(blk.id)),
        );
        return {
          ...b,
          lastPdfPage: b.pdfStorageKey ? clamped : b.lastPdfPage,
          currentPage: clamped, // jumping is not reading, so progress stays put
          ...(matchedChapter
            ? {
                activeChapterId: matchedChapter.id,
                chapterTitle: matchedChapter.title,
                blocks: matchedChapter.blocks,
              }
            : {}),
          lastOpenedAt: now,
        };
      }),
    }));
    setReaderJumpTarget({ bookId, pageNumber: clamped });
  };

  const handleUpdatePdfPage = (bookId: string, pageNumber: number, pageCount: number) => {
    if (pageCount < 1) return;
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const advanced = advancePdfProgress(b, pageNumber, pageCount);
        const nextProgress = advanced.progressPct;
        const readyForFirstRecall =
          (b.readingMode || 'remember') === 'remember' &&
          b.retentionPct === null &&
          !b.dueAt &&
          nextProgress >= 25
            ? true
            : b.dueForRecall;
        const pageRe = new RegExp(`(?:-p|page-)${pageNumber}(?:\\.\\d+)?$`, 'i');
        const matchedChapter = (b.chapters || []).find((c) =>
          (c.blocks || []).some((blk) => pageRe.test(blk.id)),
        );
        return {
          ...b,
          lastPdfPage: pageNumber,
          currentPage: pageNumber,
          pdfPageCount: pageCount,
          ...advanced,
          dueForRecall: readyForFirstRecall,
          ...(matchedChapter
            ? {
                activeChapterId: matchedChapter.id,
                chapterTitle: matchedChapter.title,
                blocks: matchedChapter.blocks,
              }
            : {}),
          lastOpenedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  const handleCompleteChapter = (bookId: string, chapterId: string) => {
    setState((prev) => {
      const targetBook = prev.books.find((b) => b.id === bookId);
      const targetCh = targetBook?.chapters.find((c) => c.id === chapterId);
      if (!targetBook || !targetCh || targetCh.completed) return prev;

      let bookJustFinished = false;
      const nextBooks = prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const nextChapters = b.chapters.map((c) =>
          c.id === chapterId ? { ...c, completed: true } : c,
        );
        const doneCount = nextChapters.filter((c) => c.completed).length;
        const progressPct = Math.round((doneCount / Math.max(1, nextChapters.length)) * 100);
        const allDone = doneCount === nextChapters.length;
        if (allDone && !b.finished) bookJustFinished = true;
        const nextUnread = nextChapters.find((c) => !c.completed);
        return {
          ...b,
          chapters: nextChapters,
          progressPct,
          finished: b.finished || allDone,
          dueForRecall:
            (b.readingMode || 'remember') === 'remember' && b.retentionPct === null
              ? true
              : b.dueForRecall,
          activeChapterId: nextUnread ? nextUnread.id : b.activeChapterId,
          chapterTitle: nextUnread ? nextUnread.title : b.chapterTitle,
          blocks: nextUnread ? nextUnread.blocks : b.blocks,
          minutesLeft: nextChapters.filter((c) => !c.completed).reduce((s, c) => s + c.minutes, 0),
        };
      });

      const nextState = applyHabitProgress(prev, {
        noticeTitle: bookJustFinished ? `Finished “${targetBook.title}”` : 'Chapter completed',
        noticeSubtitle: bookJustFinished ? 'Removed from Continue Reading & added to your goal' : undefined,
        books: nextBooks,
        goalPatch: bookJustFinished
          ? { booksFinished: prev.goal.booksFinished + 1, minutesToday: prev.goal.minutesToday + 2 }
          : { minutesToday: prev.goal.minutesToday + 2 },
        gamPatch: (g) => ({
          ...g,
          dailyQuests: { ...g.dailyQuests, minutesLogged: g.dailyQuests.minutesLogged + 2 },
        }),
      });
      if (!bookJustFinished) return nextState;
      const nowIso = new Date().toISOString();
      return {
        ...nextState,
        readingCommitments: (nextState.readingCommitments || []).map((c) =>
          c.bookId === bookId && (c.status === 'active' || c.status === 'paused')
            ? { ...c, status: 'completed' as const, updatedAt: nowIso }
            : c,
        ),
      };
    });

    // Phase 2: Auto-evolve the book's Living Theme in background on chapter completion
    const completedTarget = state.books.find((b) => b.id === bookId);
    if (completedTarget) {
      void handleDistillTheme({
        triggerBook: completedTarget,
        triggerReason: 'chapter_completed',
      });
      const doneAfter = completedTarget.chapters.filter((c) => c.completed || c.id === chapterId).length;
      if (doneAfter >= completedTarget.chapters.length) {
        void maybeAutoRefreshPersonalization('book_finished');
      }
      // The moment that builds memory: say it back while it is still fresh.
      if ((completedTarget.readingMode || 'remember') !== 'leisure') mempaCall.beginRecall(bookId, { chapterId });
    }
  };

  const handleToggleFinishBook = (bookId: string) => {
    setState((prev) => {
      const target = prev.books.find((b) => b.id === bookId);
      if (!target) return prev;
      const markingFinished = !target.finished;

      const now = new Date().toISOString();
      const nextBooks = prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              finished: markingFinished,
              planned: markingFinished ? false : b.planned,
              progressPct: markingFinished ? 100 : Math.min(90, b.progressPct),
              minutesLeft: markingFinished ? 0 : b.minutesLeft,
              dueForRecall:
                markingFinished && (b.readingMode || 'remember') === 'remember' && b.retentionPct === null
                  ? true
                  : b.dueForRecall,
              chapters: b.chapters.map((c) => ({ ...c, completed: markingFinished ? true : c.completed })),
            }
          : b,
      );

      const nextCommitments = markingFinished
        ? (prev.readingCommitments || []).map((c) =>
            c.bookId === bookId && (c.status === 'active' || c.status === 'paused')
              ? { ...c, status: 'completed' as const, updatedAt: now }
              : c,
          )
        : prev.readingCommitments || [];

      if (markingFinished) {
        enqueueNotice(`Marked “${target.title}” as read`, 'Removed from Continue Reading');
      }

      return {
        ...prev,
        books: nextBooks,
        readingCommitments: nextCommitments,
        goal: {
          ...prev.goal,
          booksFinished: markingFinished
            ? prev.goal.booksFinished + 1
            : Math.max(0, prev.goal.booksFinished - 1),
        },
      };
    });

    const finishedTarget = state.books.find((b) => b.id === bookId);
    if (finishedTarget && !finishedTarget.finished) {
      void handleDistillTheme({
        triggerBook: { ...finishedTarget, finished: true, progressPct: 100 },
        triggerReason: 'book_finished',
      });
      void maybeAutoRefreshPersonalization('book_finished');
      if ((finishedTarget.readingMode || 'remember') !== 'leisure') mempaCall.beginRecall(bookId);
    }
  };

  /** Explicitly marks a book as read (e.g. from the Last-Page check-in or voice confirmation) and clears it from Continue Reading. */
  const handleMarkBookAsRead = (bookId: string) => {
    const target = state.books.find((b) => b.id === bookId);
    if (!target || target.finished) return;
    handleToggleFinishBook(bookId);
  };

  /** Records honest partial progress when a user reached 100%/last page without finishing the book. */
  const handleSetActualProgress = (
    bookId: string,
    payload: { progressPct: number; pageNumber?: number },
  ) => {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return;
    const clampedPct = Math.min(99, Math.max(0, Math.round(payload.progressPct)));
    const now = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const totalP = b.pdfPageCount || b.totalPages || 0;
        const resolvedPage =
          payload.pageNumber !== undefined && totalP > 0
            ? Math.max(0, Math.min(totalP - 1, Math.round(payload.pageNumber)))
            : totalP > 0
              ? Math.max(0, Math.min(totalP - 1, Math.round((clampedPct / 100) * totalP)))
              : undefined;
        const baseTotalMins = Math.max(
          15,
          (b.chapters || []).reduce((s, c) => s + (c.minutes || 8), 0),
          totalP > 0 ? Math.round(totalP * 1.5) : 20,
        );
        const remainingMins = Math.max(1, Math.round((baseTotalMins * (100 - clampedPct)) / 100));
        return {
          ...b,
          finished: false,
          progressPct: clampedPct,
          pdfReadBase: undefined,
          pdfReadPages: undefined,
          ...(b.pdfPageCount && resolvedPage !== undefined ? { lastPdfPage: Math.max(1, resolvedPage) } : {}),
          ...(b.totalPages && resolvedPage !== undefined ? { currentPage: resolvedPage } : {}),
          lastScrollPct: clampedPct,
          minutesLeft: remainingMins,
          lastOpenedAt: now,
        };
      }),
    }));
    enqueueNotice(
      `Updated “${target.title}” to ${clampedPct}% read`,
      'Kept accurately in Continue Reading',
    );
  };

  const handleUpdateKnowledgeGraph = (updater: (prev: KnowledgeGraphState) => KnowledgeGraphState) => {
    setState((prev) => {
      const current: KnowledgeGraphState = prev.knowledgeGraph || {
        customNodes: [],
        edges: [],
        nodePositions: {},
      };
      return {
        ...prev,
        knowledgeGraph: updater(current),
      };
    });
  };

  const collections: Collection[] = state.collections || [];

  const handleCreateCollection = (
    name: string,
    parentId?: string | null,
    tone: Book['coverTone'] = 'forest',
    defaultReadingMode?: ReadingMode,
  ): string => {
    const cleaned = name.trim();
    if (!cleaned) return '';
    const id = `col-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const parentCol = parentId ? collections.find((c) => c.id === parentId) : undefined;
    const nextCol: Collection = {
      id,
      name: cleaned,
      parentId: parentId || null,
      tone,
      defaultReadingMode: defaultReadingMode || parentCol?.defaultReadingMode,
    };
    setState((prev) => ({
      ...prev,
      collections: [...(prev.collections || []), nextCol],
    }));
    enqueueNotice(
      parentCol ? `Created “${parentCol.name} / ${cleaned}”` : `Added the shelf “${cleaned}”`,
    );
    return id;
  };

  const handleRenameCollection = (collectionId: string, newName: string) => {
    const cleaned = newName.trim().slice(0, 60);
    if (!cleaned) return;
    setState((prev) => ({
      ...prev,
      collections: (prev.collections || []).map((c) =>
        c.id === collectionId ? { ...c, name: cleaned } : c,
      ),
    }));
    enqueueNotice(`The shelf is now called “${cleaned}”`);
  };

  const handleMoveCollection = (collectionId: string, newParentId: string | null) => {
    const blocked = getDescendantCollectionIds(collections, collectionId);
    if (newParentId && blocked.has(newParentId)) return; // prevent cycles
    const col = collections.find((c) => c.id === collectionId);
    const parent = newParentId ? collections.find((c) => c.id === newParentId) : null;
    setState((prev) => ({
      ...prev,
      collections: (prev.collections || []).map((c) =>
        c.id === collectionId ? { ...c, parentId: newParentId } : c,
      ),
    }));
    if (col) {
      enqueueNotice(
        parent ? `Nested “${col.name}” inside “${parent.name}”` : `Moved “${col.name}” to top level`,
      );
    }
  };

  /** One place up or down among the shelves next to it. */
  const handleShiftCollection = (collectionId: string, by: -1 | 1) => {
    setState((prev) => {
      const list = [...(prev.collections || [])];
      const known = new Set(list.map((c) => c.id));
      const parentOf = (c: Collection) => (c.parentId && known.has(c.parentId) ? c.parentId : null);
      const own = list.find((c) => c.id === collectionId);
      if (!own) return prev;
      const siblings = list.filter((c) => parentOf(c) === parentOf(own));
      const other = siblings[siblings.indexOf(own) + by];
      if (!other) return prev;
      const [i, j] = [list.indexOf(own), list.indexOf(other)];
      [list[i], list[j]] = [other, own];
      return { ...prev, collections: list };
    });
  };
  const handleAddBooksToCollection = (bookIds: string[], collectionId: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (!bookIds.includes(b.id)) return b;
        const ids = [...new Set([...getBookCollectionIds(b), collectionId])];
        return { ...b, collectionIds: ids, collectionId: ids[0] };
      }),
    }));
  };

  const handleDeleteCollection = (collectionId: string) => {
    const victim = collections.find((c) => c.id === collectionId);
    setState((prev) => ({
      ...prev,
      // Shelves inside it move up to where it was. Only this one goes.
      collections: (prev.collections || [])
        .filter((c) => c.id !== collectionId)
        .map((c) => (c.parentId === collectionId ? { ...c, parentId: victim?.parentId || null } : c)),
      books: prev.books.map((b) => {
        const nextIds = getBookCollectionIds(b).filter((id) => id !== collectionId);
        return { ...b, collectionIds: nextIds, collectionId: nextIds[0] ?? null };
      }),
    }));
    if (selectedCollectionId === collectionId) {
      setSelectedCollectionId('all');
    }
    if (victim) enqueueNotice(`Deleted the shelf “${victim.name}”`, 'What was on it is still in My books');
  };

  const handleMoveBookToCollection = (bookId: string, collectionId: string | null) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        if (!collectionId) return { ...b, collectionId: null, collectionIds: [] };
        const existing = getBookCollectionIds(b).filter((id) => id !== collectionId);
        return { ...b, collectionId, collectionIds: [collectionId, ...existing] };
      }),
    }));
  };

  const handleToggleBookCollection = (bookId: string, collectionId: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const existing = getBookCollectionIds(b);
        const has = existing.includes(collectionId);
        const nextIds = has
          ? existing.filter((id) => id !== collectionId)
          : [...existing, collectionId];
        return {
          ...b,
          collectionIds: nextIds,
          collectionId: nextIds[0] ?? null,
        };
      }),
    }));
  };

  const handleUpdateBookMeta = (
    bookId: string,
    patch: {
      sourceType?: SourceType;
      bookMetadata?: BookMetadata;
      planned?: boolean;
      archived?: boolean;
      finished?: boolean;
      progressPct?: number;
      currentPage?: number;
      totalPages?: number;
    },
  ) => {
    setState((prev) => {
      const target = prev.books.find((b) => b.id === bookId);
      if (!target) return prev;
      const finishedChanged =
        patch.finished !== undefined && patch.finished !== target.finished;
      const nextBooks = prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const nextArchived = patch.archived !== undefined ? patch.archived : b.archived;
        return {
          ...b,
          ...(patch.sourceType !== undefined ? { sourceType: patch.sourceType } : {}),
          ...(patch.bookMetadata !== undefined
            ? { bookMetadata: { ...(b.bookMetadata || {}), ...patch.bookMetadata } }
            : {}),
          ...(patch.planned !== undefined ? { planned: patch.planned } : {}),
          ...(patch.archived !== undefined
            ? {
                archived: nextArchived,
                archivedAt: nextArchived ? new Date().toISOString() : undefined,
                dueForRecall: nextArchived ? false : b.dueForRecall,
              }
            : {}),
          ...(patch.finished !== undefined ? { finished: patch.finished } : {}),
          ...(patch.progressPct !== undefined ? { progressPct: patch.progressPct } : {}),
          ...(patch.currentPage !== undefined ? { currentPage: patch.currentPage } : {}),
          ...(patch.totalPages !== undefined ? { totalPages: patch.totalPages } : {}),
        };
      });
      return {
        ...prev,
        books: nextBooks,
        goal: finishedChanged
          ? {
              ...prev.goal,
              booksFinished: patch.finished
                ? prev.goal.booksFinished + 1
                : Math.max(0, prev.goal.booksFinished - 1),
            }
          : prev.goal,
      };
    });
    if (patch.archived === true) enqueueNotice('Moved item to Archive');
    else if (patch.archived === false) enqueueNotice('Restored item to active Library');
  };

  const handleCloseOnboarding = (skipped?: boolean) => {
    setOnboardingModal((m) => ({ ...m, open: false }));
    if (skipped) {
      setState((prev) => ({
        ...prev,
        readerProfile: {
          readerTypes: prev.readerProfile?.readerTypes?.length
            ? prev.readerProfile.readerTypes
            : prev.readerProfile?.readerType
              ? [prev.readerProfile.readerType]
              : ['deep-learner'],
          topics: prev.readerProfile?.topics || [],
          customTopics: prev.readerProfile?.customTopics,
          formats: prev.readerProfile?.formats || ['Books & PDFs', 'Web Articles & Newsletters'],
          onboardingCompleted: true,
          updatedAt: new Date().toISOString(),
        },
      }));
    }
  };

  const handleApplyPersonalizedCollections = (payload: {
    profile: ReaderProfile;
    groups: DesignedCollectionGroup[];
    mergeStrategy: 'merge' | 'replace';
    recommendedReadingMode: ReadingMode;
    recommendedDailyMinutes: number;
    preferredExplainAudioLanguage?: SupportedLanguageCode;
  }) => {
    // Snapshot prior library setup so the user can Undo in one click (reads are never deleted)
    const undoSnapshot = {
      collections: state.collections || [],
      bookColMap: new Map(state.books.map((b) => [b.id, b.collectionId ?? null])),
      readerProfile: state.readerProfile,
      goal: state.goal,
      languagePreferences: state.languagePreferences,
    };

    const stamp = Date.now();
    const created: Collection[] = [];
    payload.groups.forEach((group, gIdx) => {
      const parentId = `col-${stamp}-p${gIdx + 1}`;
      created.push({
        id: parentId,
        name: group.name,
        parentId: null,
        tone: group.tone,
        defaultReadingMode: group.defaultReadingMode || payload.recommendedReadingMode,
      });
      group.children.forEach((child, cIdx) => {
        created.push({
          id: `col-${stamp}-p${gIdx + 1}-c${cIdx + 1}`,
          name: child.name,
          parentId,
          tone: child.tone,
          defaultReadingMode:
            child.defaultReadingMode || group.defaultReadingMode || payload.recommendedReadingMode,
        });
      });
    });

    setState((prev) => {
      const existing = prev.collections || [];
      let nextCollections: Collection[];
      if (payload.mergeStrategy === 'merge') {
        const existingKeys = new Set(
          existing.map((c) => `${c.parentId || 'root'}::${c.name.trim().toLowerCase()}`),
        );
        const deduped = created.filter(
          (c) => !existingKeys.has(`${c.parentId || 'root'}::${c.name.trim().toLowerCase()}`),
        );
        nextCollections = [...existing, ...deduped];
      } else {
        nextCollections = created;
      }

      const validIds = new Set(nextCollections.map((c) => c.id));
      const nextBooks = prev.books.map((b) => {
        const filteredIds = getBookCollectionIds(b).filter((id) => validIds.has(id));
        return { ...b, collectionIds: filteredIds, collectionId: filteredIds[0] ?? null };
      });

      const nextLangPrefs: LanguagePreferences = {
        preferredExplanationLanguage:
          payload.preferredExplainAudioLanguage ||
          prev.languagePreferences?.preferredExplanationLanguage ||
          'hi-IN',
        preferredExplanationStyle: prev.languagePreferences?.preferredExplanationStyle || 'code-mixed',
        preferredAudioLanguage:
          payload.preferredExplainAudioLanguage ||
          prev.languagePreferences?.preferredAudioLanguage ||
          'en-IN',
        preferredTtsSpeaker: prev.languagePreferences?.preferredTtsSpeaker || MEMPA_VOICE,
      };

      return {
        ...prev,
        collections: nextCollections,
        readerProfile: payload.profile,
        books: nextBooks,
        languagePreferences: nextLangPrefs,
        goal: {
          ...prev.goal,
          defaultReadingMode: payload.recommendedReadingMode,
          dailyGoalMinutes: payload.recommendedDailyMinutes,
        },
      };
    });

    setOnboardingModal((m) => ({ ...m, open: false }));
    setSelectedCollectionId('all');
    if (onboardingModal.mode === 'personalize') {
      setActiveTab('library');
    }
    enqueueNotice(
      `Applied ${created.length} collection${created.length === 1 ? '' : 's'}`,
      payload.mergeStrategy === 'merge'
        ? 'Added alongside existing folders · all reads preserved'
        : 'Folders updated · all reads preserved',
      {
        label: 'Undo',
        onAction: () => {
          setState((prev) => ({
            ...prev,
            collections: undoSnapshot.collections,
            books: prev.books.map((b) =>
              undoSnapshot.bookColMap.has(b.id)
                ? { ...b, collectionId: undoSnapshot.bookColMap.get(b.id) ?? null }
                : b,
            ),
            readerProfile: undoSnapshot.readerProfile,
            goal: undoSnapshot.goal,
            languagePreferences: undoSnapshot.languagePreferences,
          }));
          setSelectedCollectionId('all');
        },
      },
    );
  };

  const handleApplyOrganization = (payload: {
    newCollections: Array<{
      tempId: string;
      name: string;
      parentRef: string | null;
      tone: Book['coverTone'];
    }>;
    assignments: Array<{
      bookId: string;
      targetRef: string;
    }>;
  }) => {
    const stamp = Date.now();
    const idMap = new Map<string, string>();
    payload.newCollections.forEach((nc, idx) => {
      idMap.set(nc.tempId, `col-org-${stamp}-${idx + 1}`);
    });

    setState((prev) => {
      const existingCols = prev.collections || [];
      const existingIds = new Set(existingCols.map((c) => c.id));

      const createdCols: Collection[] = payload.newCollections.map((nc) => {
        const resolvedParent = nc.parentRef
          ? idMap.get(nc.parentRef) || (existingIds.has(nc.parentRef) ? nc.parentRef : null)
          : null;
        return {
          id: idMap.get(nc.tempId)!,
          name: nc.name,
          parentId: resolvedParent,
          tone: nc.tone,
        };
      });

      const nextCols = [...existingCols, ...createdCols];
      const validIds = new Set(nextCols.map((c) => c.id));
      const moveMap = new Map<string, string>();
      payload.assignments.forEach((a) => {
        const targetId = idMap.get(a.targetRef) || a.targetRef;
        if (validIds.has(targetId)) {
          moveMap.set(a.bookId, targetId);
        }
      });

      return {
        ...prev,
        collections: nextCols,
        books: prev.books.map((b) => {
          if (!moveMap.has(b.id)) return b;
          const targetId = moveMap.get(b.id)!;
          const rest = getBookCollectionIds(b).filter((id) => id !== targetId);
          return { ...b, collectionId: targetId, collectionIds: [targetId, ...rest] };
        }),
      };
    });

    const parts: string[] = [];
    if (payload.newCollections.length > 0) {
      parts.push(`${payload.newCollections.length} new folder${payload.newCollections.length === 1 ? '' : 's'}`);
    }
    if (payload.assignments.length > 0) {
      parts.push(`${payload.assignments.length} item${payload.assignments.length === 1 ? '' : 's'} filed`);
    }
    enqueueNotice('Library organized', parts.join(' · ') || 'Updated');
  };

  const handleDeleteBook = (bookId: string) => {
    const victim = state.books.find((b) => b.id === bookId);
    const remaining = state.books.filter((b) => b.id !== bookId);
    if (victim?.pdfStorageKey) deletePdfBinary(victim.pdfStorageKey);

    setState((prev) => {
      const target = prev.books.find((b) => b.id === bookId);
      const prevGraph = prev.knowledgeGraph || { customNodes: [], edges: [], nodePositions: {} };
      const nextState: MempaReadState = {
        ...prev,
        books: prev.books.filter((b) => b.id !== bookId),
        removedBooks: [...(prev.removedBooks || []), { id: bookId, at: new Date().toISOString() }].slice(-500),
        recalls: prev.recalls.filter((r) => r.bookId !== bookId),
        reviewEvents: (prev.reviewEvents || []).filter((e) => e.bookId !== bookId),
        reviewSchedules: (prev.reviewSchedules || []).filter((s) => s.bookId !== bookId),
        sparks: target
          ? prev.sparks.filter((s) => !s.books.includes(target.title))
          : prev.sparks,
        knowledgeGraph: {
          ...prevGraph,
          edges: prevGraph.edges.filter((e) => e.sourceId !== bookId && e.targetId !== bookId),
        },
        goal: {
          ...prev.goal,
          booksFinished: target?.finished
            ? Math.max(0, prev.goal.booksFinished - 1)
            : prev.goal.booksFinished,
        },
      };
      saveMempaState(nextState);
      return nextState;
    });

    if (victim) {
      enqueueNotice(`Removed “${victim.title}”`);
    }
    if (call?.bookId === bookId) mempaCall.hangUp();
    if (activeBookId === bookId) {
      setActiveBookId(remaining[0]?.id || '');
      if (activeTab === 'reader') setActiveTab('library');
    }
  };

  const handleAddPdfHighlight = (bookId: string, highlight: PdfHighlight) => {
    setState((prev) =>
      applyHabitProgress(prev, {
        books: prev.books.map((b) =>
          b.id === bookId
            ? {
                ...b,
                pdfHighlights: (b.pdfHighlights || []).some(
                  (h) => h.pageNumber === highlight.pageNumber && h.text === highlight.text,
                )
                  ? b.pdfHighlights
                  : [...(b.pdfHighlights || []), highlight],
                highlights: b.highlights.includes(highlight.text)
                  ? b.highlights
                  : [...b.highlights, highlight.text],
              }
            : b,
        ),
        gamPatch: (g) => ({
          ...g,
          dailyQuests: { ...g.dailyQuests, capturesLogged: g.dailyQuests.capturesLogged + 1 },
        }),
      }),
    );
  };

  const handleRemovePdfHighlight = (bookId: string, highlightId: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const target = (b.pdfHighlights || []).find((h) => h.id === highlightId);
        return {
          ...b,
          pdfHighlights: (b.pdfHighlights || []).filter((h) => h.id !== highlightId),
          highlights: target ? b.highlights.filter((t) => t !== target.text) : b.highlights,
        };
      }),
    }));
  };

  const handleLogReadingMinutes = (minutes: number) => {
    if (minutes <= 0) return;
    const nowIso = new Date().toISOString();
    const durationSeconds = Math.max(60, Math.round(minutes * 60));
    const startedAt = new Date(Date.now() - durationSeconds * 1000).toISOString();
    const record: ReadingSessionRecord = {
      id: `rs-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      bookId: activeBook?.id || 'general',
      startedAt,
      endedAt: nowIso,
      durationSeconds,
      localDate: todayKey(),
      completedMeaningfully: true,
    };
    setState((prev) => {
      const updated = applyHabitProgress(prev, {
        goalPatch: { minutesToday: prev.goal.minutesToday + minutes },
        gamPatch: (g) => ({
          ...g,
          dailyQuests: {
            ...g.dailyQuests,
            minutesLogged: g.dailyQuests.minutesLogged + minutes,
          },
        }),
      });
      return {
        ...updated,
        readingSessions: [record, ...(prev.readingSessions || [])].slice(0, 180),
      };
    });
  };

  const handleLogAudioSession = () => {
    setState((prev) =>
      applyHabitProgress(prev, {
        goalPatch: { minutesToday: prev.goal.minutesToday + 2 },
        gamPatch: (g) => ({
          ...g,
          totalAudioSessions: g.totalAudioSessions + 1,
          dailyQuests: {
            ...g.dailyQuests,
            minutesLogged: g.dailyQuests.minutesLogged + 2,
            audioSessionsToday: (g.dailyQuests.audioSessionsToday || 0) + 1,
          },
        }),
      }),
    );
  };

  const handleLogTranslation = () => {
    setState((prev) => ({
      ...prev,
      gamification: { ...prev.gamification, totalTranslations: prev.gamification.totalTranslations + 1 },
    }));
  };

  const handleToggleHighlight = (bookId: string, text: string, color?: HighlightColor) => {
    setState((prev) => {
      const target = prev.books.find((b) => b.id === bookId);
      const exists = Boolean(target && target.highlights.includes(text));
      const currentColor: HighlightColor = target?.highlightColors?.[text] || 'amber';
      const recoloring = Boolean(exists && color && color !== currentColor);
      const adding = Boolean(target && !exists);
      const nextBooks = prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const nextColors = { ...(b.highlightColors || {}) };
        if (recoloring && color) {
          nextColors[text] = color;
          return { ...b, highlightColors: nextColors };
        }
        if (exists) {
          delete nextColors[text];
          return {
            ...b,
            highlights: b.highlights.filter((h) => h !== text),
            highlightColors: nextColors,
          };
        }
        nextColors[text] = color || 'amber';
        return {
          ...b,
          highlights: [...b.highlights, text],
          highlightColors: nextColors,
        };
      });
      if (!adding) return { ...prev, books: nextBooks };
      return applyHabitProgress(prev, {
        books: nextBooks,
        gamPatch: (g) => ({
          ...g,
          dailyQuests: { ...g.dailyQuests, capturesLogged: g.dailyQuests.capturesLogged + 1 },
        }),
      });
    });

    // Phase 2: Auto-evolve Living Theme quietly on every 3rd highlight milestone for this read
    const hlBook = state.books.find((b) => b.id === bookId);
    if (hlBook && !hlBook.highlights.includes(text)) {
      const nextCount = hlBook.highlights.length + 1;
      if (nextCount >= 3 && nextCount % 3 === 0) {
        void handleDistillTheme({
          triggerBook: { ...hlBook, highlights: [...hlBook.highlights, text] },
          triggerReason: 'highlights_milestone',
        });
      }
    }
  };

  const handleAddNote = (
    bookId: string,
    blockId: string,
    text: string,
    meta?: { chapterOrSection?: string; pageNumber?: number; userApplicationExample?: string; author?: string },
  ) => {
    setState((prev) =>
      applyHabitProgress(prev, {
        books: prev.books.map((b) =>
          b.id === bookId
            ? {
                ...b,
                notes: [
                  ...b.notes,
                  {
                    id: `note-${Date.now()}`,
                    blockId,
                    author: meta?.author?.trim() || 'You',
                    text,
                    createdAt: new Date().toISOString(),
                    source: b.format === 'physical_book' ? ('physical_photo' as const) : ('reader' as const),
                    chapterOrSection: meta?.chapterOrSection,
                    pageNumber: meta?.pageNumber,
                    userApplicationExample: meta?.userApplicationExample,
                  },
                ],
              }
            : b,
        ),
        gamPatch: (g) => ({
          ...g,
          dailyQuests: { ...g.dailyQuests, capturesLogged: g.dailyQuests.capturesLogged + 1 },
        }),
      }),
    );
  };

  const handleDeleteNote = (bookId: string, noteId: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const target = b.notes.find((n) => n.id === noteId);
        if (!target) return b;
        const sameBlock = b.notes.filter((n) => n.blockId === target.blockId);
        const authors = new Set(sameBlock.filter((n) => !n.deleted).map((n) => n.author));
        if (authors.size <= 1) return { ...b, notes: b.notes.filter((n) => n.id !== noteId) };
        const updated = b.notes.map((n) => (n.id === noteId ? { ...n, text: '', deleted: true } : n));
        const activeLeft = updated.filter((n) => n.blockId === target.blockId && !n.deleted);
        return {
          ...b,
          notes: activeLeft.length === 0 ? updated.filter((n) => n.blockId !== target.blockId) : updated,
        };
      }),
    }));
  };

  const handleDeleteRecall = (recallId: string) => {
    setState((prev) => {
      const victim = prev.recalls.find((r) => r.id === recallId);
      const nextRecalls = prev.recalls.filter((r) => r.id !== recallId);
      const nextEvents = (prev.reviewEvents || []).filter((e) => e.takeawayId !== recallId);
      const nextBooks = victim
        ? prev.books.map((b) => {
            if (b.id !== victim.bookId) return b;
            const latestEv = nextEvents
              .filter((e) => e.bookId === b.id)
              .sort((a, x) => (Date.parse(x.reviewedAt) || 0) - (Date.parse(a.reviewedAt) || 0))[0];
            return { ...b, retentionPct: latestEv ? latestEv.retentionPct : null, dueAt: nextDueAt(b, nextEvents, prev.readingPlanner?.exam?.date) };
          })
        : prev.books;
      return {
        ...prev,
        books: nextBooks,
        recalls: nextRecalls,
        reviewEvents: nextEvents,
      };
    });
  };

  const handleUpdateRecallExample = (recallId: string, userApplicationExample: string) => {
    const cleaned = userApplicationExample.trim();
    setState((prev) => ({
      ...prev,
      recalls: prev.recalls.map((r) =>
        r.id === recallId ? { ...r, userApplicationExample: cleaned || undefined } : r,
      ),
    }));
    if (cleaned) enqueueNotice('Saved personal example to takeaway');
  };

  const handleUpdateBookTags = (bookId: string, tags: string[]) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === bookId ? { ...b, tags } : b)),
    }));
  };

  const handleUpdatePageTags = (bookId: string, pageKey: string, tags: string[]) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const nextPageTags = { ...(b.pageTags || {}) };
        if (tags.length === 0) {
          delete nextPageTags[pageKey];
        } else {
          nextPageTags[pageKey] = tags;
        }
        return { ...b, pageTags: nextPageTags };
      }),
    }));
  };

  const handleUpdateRecallTags = (recallId: string, tags: string[]) => {
    setState((prev) => ({
      ...prev,
      recalls: prev.recalls.map((r) => (r.id === recallId ? { ...r, tags } : r)),
    }));
  };

  const handleAddUserMemories = (
    incoming: Array<Omit<UserMemory, 'id' | 'createdAt' | 'updatedAt'>>,
    showToast = false,
  ) => {
    if (incoming.length === 0) return;
    const nowIso = new Date().toISOString();
    let addedCount = 0;
    setState((prev) => {
      const existing = prev.userMemories || [];
      const seen = new Set(existing.map((m) => m.content.trim().toLowerCase().slice(0, 48)));
      const fresh: UserMemory[] = [];
      incoming.forEach((item, idx) => {
        const key = item.content.trim().toLowerCase().slice(0, 48);
        if (!key || seen.has(key)) return;
        seen.add(key);
        fresh.push({
          ...item,
          id: `mem-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      });
      addedCount = fresh.length;
      if (fresh.length === 0) return prev;
      return { ...prev, userMemories: [...fresh, ...existing].slice(0, 60) };
    });
    if (showToast && addedCount > 0) {
      enqueueNotice(
        `Saved ${addedCount} personal memor${addedCount === 1 ? 'y' : 'ies'}`,
        'Used automatically across Today, Reader & Backlog Rescue',
      );
    }
  };

  const handleUpdateUserMemory = (memoryId: string, patch: Partial<UserMemory>) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      userMemories: (prev.userMemories || []).map((m) =>
        m.id === memoryId ? { ...m, ...patch, updatedAt: nowIso } : m,
      ),
    }));
  };

  const handleDeleteUserMemory = (memoryId: string) => {
    setState((prev) => ({
      ...prev,
      userMemories: (prev.userMemories || []).filter((m) => m.id !== memoryId),
    }));
  };

  const triggerBackgroundMemoryAutoLearn = (latestRecall: RecallSession) => {
    if (state.autoLearnMemory === false || !personalizationEnabled) return;
    extractUserMemories({
      books: state.books,
      recalls: [latestRecall, ...state.recalls],
      existingMemories: state.userMemories || [],
      goal: state.goal,
      languagePreferences: state.languagePreferences,
    })
      .then((res) => {
        if (res.memories && res.memories.length > 0) {
          handleAddUserMemories(
            res.memories.map((m) => ({
              ...m,
              autoLearned: true,
              provenanceType: 'inferred',
              confirmationStatus: 'pending_confirmation',
              sourceExplanation: m.evidence || 'Inferred from recent recall notes',
            })),
            false,
          );
        }
      })
      .catch(() => {
        // silent background auto-learn failure
      });
  };

  const handleSnoozeRecall = (bookId: string, days: number) => {
    const snoozedUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === bookId ? { ...b, snoozedUntil } : b)),
      reviewSchedules: (prev.reviewSchedules || []).map((s) =>
        s.bookId === bookId ? { ...s, dueAt: snoozedUntil, updatedAt: new Date().toISOString() } : s,
      ),
    }));
    enqueueNotice(`Snoozed for ${days} day${days === 1 ? '' : 's'}`, 'It will reappear when you are ready');
  };

  const handleToggleSkipToday = () => {
    const today = todayKey();
    const alreadySkipped = (coachPreferences.skippedDates || []).includes(today);
    setState((prev) => {
      const prevCoach = { ...DEFAULT_COACH_PREFERENCES, ...(prev.coachPreferences || {}) };
      const existing = prevCoach.skippedDates || [];
      const nextSkipped = alreadySkipped
        ? existing.filter((d) => d !== today)
        : [...existing, today].slice(-60);
      return {
        ...prev,
        coachPreferences: { ...prevCoach, skippedDates: nextSkipped },
      };
    });
    enqueueNotice(
      alreadySkipped ? 'Rest day cleared' : 'Today marked as a guilt-free rest day',
      alreadySkipped ? 'Your reading intention is active again' : 'Your weekly rhythm stays intact — see you tomorrow',
    );
  };

  const handleSaveCoachPreferences = (patch: Partial<CoachPreferences>) => {
    setState((prev) => ({
      ...prev,
      coachPreferences: {
        ...DEFAULT_COACH_PREFERENCES,
        ...(prev.coachPreferences || {}),
        ...patch,
      },
    }));
  };

  const handleSaveAssistantTakeaway = (params: {
    bookId: string;
    chapterOrSection: string;
    pageNumber?: number;
    sourceQuote?: string;
    blockId?: string;
    takeawayText: string;
    userNote?: string;
  }) => {
    const targetBook = state.books.find((b) => b.id === params.bookId);
    if (!targetBook) return;
    const nowIso = new Date().toISOString();
    const session: RecallSession = {
      id: `takeaway-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      bookId: targetBook.id,
      bookTitle: targetBook.title,
      chapterTitle: params.chapterOrSection || targetBook.chapterTitle,
      chapterOrSection: params.chapterOrSection || targetBook.chapterTitle,
      pageNumber: params.pageNumber,
      sourceQuote: params.sourceQuote,
      blockId: params.blockId,
      approvedByUser: true,
      promptQuestion: 'Saved from Assistant discussion',
      transcript: params.userNote || params.takeawayText,
      detectedLanguage: state.languagePreferences?.preferredExplanationLanguage || 'en-IN',
      inputModality: 'text',
      retentionPct: 0,
      nextReviewDays: 3,
      nextReviewLabel: 'In 3 days',
      understood: params.takeawayText,
      missedNuance: '',
      prismLatencyMs: 0,
      prismAnswers: {},
      companionReply: '',
      followUpQuestion: '',
      memoryCrystal: params.takeawayText,
      createdAt: nowIso,
      mode: 'live',
    };
    setState((prev) => ({
      ...prev,
      recalls: [session, ...prev.recalls],
    }));
    enqueueNotice('Saved to Ideas & Takeaways', `Linked to “${targetBook.title}”`);
  };

  const handleToggleRecallApplied = (recallId: string) => {
    setState((prev) => ({
      ...prev,
      recalls: prev.recalls.map((r) =>
        r.id === recallId ? { ...r, appliedConfirmed: !r.appliedConfirmed } : r,
      ),
    }));
  };

  const handleSaveThread = (thread: AssistantConversation) => {
    setState((prev) => {
      const existing = prev.assistantThreads || [];
      const rest = existing.filter((t) => t.id !== thread.id);
      return {
        ...prev,
        assistantThreads: [thread, ...rest].slice(0, 30),
      };
    });
  };

  const handleDeleteThread = (threadId: string) => {
    setState((prev) => ({
      ...prev,
      assistantThreads: (prev.assistantThreads || []).filter((t) => t.id !== threadId),
    }));
  };

  const handleSaveBrief = (brief: KnowledgeBrief) => {
    setState((prev) => ({
      ...prev,
      knowledgeBriefs: [brief, ...(prev.knowledgeBriefs || [])],
    }));
    enqueueNotice('Comparison saved', `${brief.sourceBookIds.length} source${brief.sourceBookIds.length === 1 ? '' : 's'} synthesized`);
  };

  const handleUpdateBrief = (briefId: string, patch: Partial<KnowledgeBrief>) => {
    setState((prev) => ({
      ...prev,
      knowledgeBriefs: (prev.knowledgeBriefs || []).map((b) =>
        b.id === briefId ? { ...b, ...patch, updatedAt: new Date().toISOString() } : b,
      ),
    }));
    enqueueNotice('Comparison updated');
  };

  const handleDeleteBrief = (briefId: string) => {
    setState((prev) => ({
      ...prev,
      knowledgeBriefs: (prev.knowledgeBriefs || []).filter((b) => b.id !== briefId),
    }));
    enqueueNotice('Comparison deleted');
  };

  const handleOpenAssistantForBook = (bookId: string) =>
    talkToMempa({ surface: 'library', focusBook: state.books.find((b) => b.id === bookId) || null });

  const handleOpenReviewMore = () => setActiveTab('memory');

  const handleUpdatePhysicalProgress = (
    bookId: string,
    currentPage: number,
    totalPages?: number,
    chapterOrSection?: string,
  ) => {
    setState((prev) => {
      const target = prev.books.find((b) => b.id === bookId);
      if (!target) return prev;
      const resolvedTotal = Math.max(1, totalPages ?? target.totalPages ?? 250);
      const clampedPage = Math.max(0, Math.min(resolvedTotal, Math.round(currentPage)));
      const prevPage = target.currentPage ?? 0;
      const pct = Math.min(100, Math.round((clampedPage / resolvedTotal) * 100));
      const reachedEnd = clampedPage >= resolvedTotal;
      const loggedMin = clampedPage > prevPage ? Math.min(15, Math.max(2, Math.round((clampedPage - prevPage) * 1.2))) : 0;

      const nextBooks = prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              currentPage: clampedPage,
              totalPages: resolvedTotal,
              progressPct: pct,
              chapterTitle: chapterOrSection?.trim() || b.chapterTitle,
              minutesLeft: Math.max(0, Math.round((resolvedTotal - clampedPage) * 1.5)),
              lastOpenedAt: new Date().toISOString(),
            }
          : b,
      );

      if (loggedMin > 0) {
        return applyHabitProgress(prev, {
          noticeTitle: reachedEnd && !target.finished
            ? `Reached the last page of “${target.title}”`
            : `Updated to page ${clampedPage} of ${resolvedTotal}`,
          noticeSubtitle: reachedEnd && !target.finished ? 'Confirm if you want to mark it as read' : undefined,
          books: nextBooks,
          goalPatch: {
            minutesToday: prev.goal.minutesToday + loggedMin,
          },
          gamPatch: (g) => ({
            ...g,
            dailyQuests: { ...g.dailyQuests, minutesLogged: g.dailyQuests.minutesLogged + loggedMin },
          }),
        });
      }
      return { ...prev, books: nextBooks };
    });
  };

  const handleSaveLanguagePreferences = (patch: Partial<LanguagePreferences>) => {
    setState((prev) => ({
      ...prev,
      languagePreferences: {
        preferredExplanationLanguage: prev.languagePreferences?.preferredExplanationLanguage || 'en-IN',
        preferredExplanationStyle: prev.languagePreferences?.preferredExplanationStyle || 'code-mixed',
        preferredAudioLanguage: prev.languagePreferences?.preferredAudioLanguage || 'en-IN',
        preferredTtsSpeaker: prev.languagePreferences?.preferredTtsSpeaker || MEMPA_VOICE,
        ...patch,
      },
    }));
  };

  const handleUpdateBookLanguages = (
    bookId: string,
    patch: {
      sourceLanguage?: SupportedLanguageCode;
      preferredExplanationLanguage?: SupportedLanguageCode;
      preferredAudioLanguage?: SupportedLanguageCode;
    },
  ) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              ...(patch.sourceLanguage ? { sourceLanguage: patch.sourceLanguage, language: patch.sourceLanguage } : {}),
              ...(patch.preferredExplanationLanguage !== undefined
                ? { preferredExplanationLanguage: patch.preferredExplanationLanguage }
                : {}),
              ...(patch.preferredAudioLanguage !== undefined
                ? { preferredAudioLanguage: patch.preferredAudioLanguage }
                : {}),
            }
          : b,
      ),
    }));
  };

  const handleSavePronunciationDict = (
    bookId: string,
    dictId: string | null,
    pronunciations: Record<string, Record<string, string>>,
  ) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) =>
        b.id === bookId ? { ...b, pronunciationDictId: dictId, pronunciationMap: pronunciations } : b,
      ),
    }));
  };

  const handleSaveRecallSession = (
    session: RecallSession,
    reviewSurface: ReviewSurface = 'chapter_recall',
  ) => {
    setState((prev) => {
      const nowIso = new Date().toISOString();
      // Due from early morning, so something explained tonight is ready with tomorrow's tea.
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + session.nextReviewDays);
      dueDate.setHours(4, 0, 0, 0);
      const dueAt = dueDate.toISOString();
      const passed = session.retentionPct >= RECALL_PASS_THRESHOLD;
      const targetBook = prev.books.find((b) => b.id === session.bookId);

      const newEvent: ReviewEvent = {
        id: `ev-${session.id}`,
        bookId: session.bookId,
        takeawayId: session.id,
        reviewSurface,
        chapterOrSection: session.chapterOrSection || session.chapterTitle,
        pageNumber: session.pageNumber,
        promptQuestion: session.promptQuestion,
        userResponse: session.transcript,
        detectedLanguage: session.detectedLanguage,
        inputModality: session.inputModality || 'text',
        coreIdeaProb: session.prismAnswers?.core_idea_grasped?.noul,
        masteryScore: session.prismAnswers?.mastery_level?.score,
        memoryGap: session.prismAnswers?.memory_gap?.choice,
        understood: session.understood,
        missedNuance: session.missedNuance,
        retentionPct: session.retentionPct,
        passed,
        intervalBeforeDays: targetBook?.nextReviewDays || 1,
        intervalAfterDays: session.nextReviewDays,
        modelLatencyMs: session.prismLatencyMs,
        reviewedAt: nowIso,
      };

      const existingSched = (prev.reviewSchedules || []).find((s) => s.bookId === session.bookId);
      const nextSchedule: ReviewSchedule = {
        id: existingSched?.id || `sched-${session.bookId}`,
        bookId: session.bookId,
        takeawayId: session.id,
        lastReviewEventId: newEvent.id,
        status: 'active',
        intervalDays: session.nextReviewDays,
        stability: Number(Math.max(1.8, session.nextReviewDays * 1.35).toFixed(2)),
        reviewCount: (existingSched?.reviewCount || 0) + 1,
        lapseCount: (existingSched?.lapseCount || 0) + (passed ? 0 : 1),
        lastRetentionPct: session.retentionPct,
        lastReviewedAt: nowIso,
        dueAt,
        updatedAt: nowIso,
      };
      const nextSchedules = existingSched
        ? (prev.reviewSchedules || []).map((s) => (s.id === existingSched.id ? nextSchedule : s))
        : [...(prev.reviewSchedules || []), nextSchedule];

      const nextBooks = prev.books.map((b) => {
        if (b.id !== session.bookId) return b;
        return {
          ...b,
          retentionPct: session.retentionPct,
          nextReviewDays: session.nextReviewDays,
          lastReviewedAt: nowIso,
          // The chapter that comes up first, which need not be this one
          dueAt: nextDueAt(b, [newEvent, ...(prev.reviewEvents || [])], prev.readingPlanner?.exam?.date) || dueAt,
          dueForRecall: false,
          chapters: b.chapters.map((ch) =>
            ch.title === session.chapterTitle && passed ? { ...ch, mastered: true } : ch,
          ),
        };
      });

      const nextRecalls = [session, ...prev.recalls];
      const nextState = applyHabitProgress(prev, {
        // During a call the panel already says so.
        noticeTitle: call ? undefined : 'Saved in your own words',
        noticeSubtitle:
          session.nextReviewDays === 1
            ? 'Mempa will ask you again tomorrow'
            : `Mempa will ask you again in ${session.nextReviewDays} days`,
        books: nextBooks,
        recalls: nextRecalls,
        goalPatch: { minutesToday: prev.goal.minutesToday + 2 },
        gamPatch: (g) => ({
          ...g,
          totalRecalls: g.totalRecalls + 1,
          dailyQuests: {
            ...g.dailyQuests,
            minutesLogged: g.dailyQuests.minutesLogged + 2,
            recallsPassed: g.dailyQuests.recallsPassed + (passed ? 1 : 0),
          },
        }),
      });
      return {
        ...nextState,
        reviewEvents: [newEvent, ...(prev.reviewEvents || [])],
        reviewSchedules: nextSchedules,
      };
    });
  };

  /** An answer that was wrong, or a chapter the reader judged for themselves. It decides when the chapter comes back. */
  const addReview = (review: Pick<ReviewEvent, 'bookId' | 'userResponse' | 'passed' | 'intervalAfterDays'> & Partial<ReviewEvent>) =>
    setState((prev) => {
      const event: ReviewEvent = {
        id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        reviewSurface: 'chapter_recall',
        inputModality: 'text',
        retentionPct: review.passed ? RECALL_PASS_THRESHOLD : 20,
        reviewedAt: new Date().toISOString(),
        ...review,
      };
      const reviewEvents = [event, ...(prev.reviewEvents || [])];
      return {
        ...prev,
        reviewEvents,
        books: prev.books.map((b) =>
          b.id === event.bookId
            ? { ...b, dueForRecall: false, dueAt: nextDueAt(b, reviewEvents, prev.readingPlanner?.exam?.date), ...(event.isSelfChecked ? {} : { retentionPct: event.retentionPct }) }
            : b,
        ),
      };
    });
  const lastReview = (bookId: string, chapterTitle: string) => reviews.find((r) => r.book.id === bookId && r.event.chapterOrSection === chapterTitle)?.event || null;
  const handleSelfCheck = (bookId: string, chapterId: string, isKnown: boolean) => {
    const title = state.books.find((b) => b.id === bookId)?.chapters.find((c) => c.id === chapterId)?.title;
    if (!title) return;
    const last = lastReview(bookId, title);
    const days = isKnown ? gapBeforeExam(gapAfterAnswer(last, Math.min(30, (last?.intervalAfterDays || 1) * 2 + 1)), new Date(), examDate) : 1;
    addReview({ bookId, chapterOrSection: title, userResponse: '', passed: isKnown, intervalAfterDays: days, isSelfChecked: true, reviewSurface: 'scheduled_checkin' });
    enqueueNotice(days === 1 ? t('Mempa will ask you again tomorrow', 'Mempa kal phir poochhegi') : t(`Mempa will ask you again in ${days} days`, `Mempa ${days} din baad phir poochhegi`));
  };
  const changeBook = (bookId: string, change: (book: Book) => Book) => setState((prev) => ({ ...prev, books: prev.books.map((b) => (b.id === bookId ? change(b) : b)) }));

  const handleCompleteBlitzTurn = (params: {
    bookId: string;
    promptQuestion: string;
    userResponse: string;
    inputModality: 'voice' | 'text';
    coreIdeaProb?: number;
    masteryScore?: number;
    memoryGap?: string;
    modelLatencyMs?: number;
    retentionPct: number;
    nextReviewDays: number;
    combo: number;
    passed: boolean;
    updateSchedule: boolean;
  }) => {
    setState((prev) => {
      const nowIso = new Date().toISOString();
      const targetBook = prev.books.find((b) => b.id === params.bookId);
      const dueAt = new Date(Date.now() + params.nextReviewDays * 24 * 60 * 60 * 1000).toISOString();

      const blitzEvent: ReviewEvent = {
        id: `ev-blitz-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        bookId: params.bookId,
        takeawayId: null,
        reviewSurface: 'blitz_60s',
        chapterOrSection: targetBook?.chapterTitle,
        pageNumber: targetBook?.currentPage || targetBook?.lastPdfPage,
        promptQuestion: params.promptQuestion,
        userResponse: params.userResponse,
        inputModality: params.inputModality,
        coreIdeaProb: params.coreIdeaProb,
        masteryScore: params.masteryScore,
        memoryGap: params.memoryGap,
        retentionPct: params.retentionPct,
        passed: params.passed,
        intervalBeforeDays: targetBook?.nextReviewDays || 1,
        intervalAfterDays: params.updateSchedule ? params.nextReviewDays : targetBook?.nextReviewDays || 1,
        modelLatencyMs: params.modelLatencyMs,
        reviewedAt: nowIso,
      };

      const existingSched = (prev.reviewSchedules || []).find((s) => s.bookId === params.bookId);
      const nextSchedules = params.updateSchedule
        ? existingSched
          ? (prev.reviewSchedules || []).map((s) =>
              s.id === existingSched.id
                ? {
                    ...s,
                    lastReviewEventId: blitzEvent.id,
                    intervalDays: params.nextReviewDays,
                    stability: Number(Math.max(1.8, params.nextReviewDays * 1.35).toFixed(2)),
                    reviewCount: s.reviewCount + 1,
                    lapseCount: s.lapseCount + (params.passed ? 0 : 1),
                    lastRetentionPct: params.retentionPct,
                    lastReviewedAt: nowIso,
                    dueAt,
                    updatedAt: nowIso,
                  }
                : s,
            )
          : [
              ...(prev.reviewSchedules || []),
              {
                id: `sched-${params.bookId}`,
                bookId: params.bookId,
                takeawayId: null,
                lastReviewEventId: blitzEvent.id,
                status: 'active' as const,
                intervalDays: params.nextReviewDays,
                stability: Number(Math.max(1.8, params.nextReviewDays * 1.35).toFixed(2)),
                reviewCount: 1,
                lapseCount: params.passed ? 0 : 1,
                lastRetentionPct: params.retentionPct,
                lastReviewedAt: nowIso,
                dueAt,
                updatedAt: nowIso,
              },
            ]
        : prev.reviewSchedules || [];

      const nextBooks = prev.books.map((b) => {
        if (b.id !== params.bookId) return b;
        if (!params.updateSchedule) return { ...b, retentionPct: params.retentionPct };
        return {
          ...b,
          retentionPct: params.retentionPct,
          nextReviewDays: params.nextReviewDays,
          lastReviewedAt: nowIso,
          dueAt,
          dueForRecall: false,
        };
      });

      const nextState = applyHabitProgress(prev, {
        books: nextBooks,
        gamPatch: (g) => ({
          ...g,
          totalRecalls: g.totalRecalls + 1,
          bestBlitzCombo: Math.max(g.bestBlitzCombo, params.combo),
          dailyQuests: {
            ...g.dailyQuests,
            recallsPassed: g.dailyQuests.recallsPassed + (params.passed ? 1 : 0),
          },
        }),
      });
      return {
        ...nextState,
        reviewEvents: [blitzEvent, ...(prev.reviewEvents || [])],
        reviewSchedules: nextSchedules,
      };
    });
  };

  const handleAddNewBooks = (incoming: Book[], _sourceLabel: string, isScanOrPdf = false) => {
    if (incoming.length === 0) return;
    const openedAt = new Date().toISOString();
    const stamped = incoming.map((b, idx) => ({
      ...b,
      firstEncounteredAt: b.firstEncounteredAt || openedAt,
      ...(idx === 0 ? { lastOpenedAt: openedAt } : {}),
    }));
    const finishedDelta = stamped.filter((b) => b.finished).length;
    setState((prev) => ({
      ...prev,
      isSampleShelf: false,
      books: [...stamped, ...prev.books],
      goal: finishedDelta > 0 ? { ...prev.goal, booksFinished: prev.goal.booksFinished + finishedDelta } : prev.goal,
      gamification: {
        ...prev.gamification,
        totalScans: prev.gamification.totalScans + (isScanOrPdf ? 1 : 0),
      },
    }));
    setActiveBookId(stamped[0].id);
    setAutoListen(false);
    setActiveTab(stamped.length === 1 ? 'today' : 'library');

    // Kick off non-blocking background PDF indexing for large PDFs (using PDF.js Web Worker + idle batches)
    for (const added of stamped) {
      const totalPdfPages = added.pdfPageCount || added.totalPages || 0;
      if (added.pdfStorageKey && totalPdfPages > 1) {
        void indexPdfInBackground({
          pdfStorageKey: added.pdfStorageKey,
          onComplete: ({ pageCount, blocks, chapters, estimatedMinutes, textKind }) => {
            setState((prev) => ({
              ...prev,
              books: prev.books.map((b) => {
                if (b.id !== added.id) return b;
                return {
                  ...b,
                  pdfPageCount: pageCount,
                  totalPages: pageCount,
                  ...withPdfText(b, blocks, chapters),
                  minutesLeft: b.progressPct === 0 ? estimatedMinutes : b.minutesLeft,
                };
              }),
            }));
            // For a scan, the Add dialog has already said what will not work.
            if (textKind === 'text')
              enqueueNotice(
                t(`All ${pageCount} pages are ready`, `Saare ${pageCount} pages taiyaar hain`),
                chapters && chapters.length >= 2 ? t(`${chapters.length} chapters found`, `${chapters.length} chapters mile`) : undefined,
              );
          },
        });
      }
    }

    // The Add dialog has its own "Added" screen, and Today asks for a daily time next.
    if (!stamped[0].finished && !addBookState.open) setReadyBookId(stamped[0].id);
  };

  /** For a PDF added before Mempa looked for chapters, or whose list of chapters was not found */
  const handleFindChapters = async (book: Book) => {
    if (!book.pdfStorageKey) return;
    enqueueNotice(t('Looking for the chapters', 'Chapters dhoondh rahi hoon'));
    setState((prev) => ({ ...prev }));
    let found = 0;
    const isRead = await indexPdfInBackground({
      pdfStorageKey: book.pdfStorageKey,
      onComplete: ({ pageCount, blocks, chapters }) => {
        found = chapters?.length || 0;
        changeBook(book.id, (b) => ({ ...b, pdfPageCount: pageCount, totalPages: pageCount, ...withPdfText(b, blocks, chapters) }));
      },
    });
    enqueueNotice(
      found > 1
        ? t(`${found} chapters found`, `${found} chapters mile`)
        : isRead
          ? t('No chapters found in this PDF', 'Is PDF mein chapters nahi mile')
          : t('This PDF could not be read here. Open Mempa on the device where you added it.', 'Yeh PDF yahan nahi khuli. Jis device par daali thi, wahan Mempa kholo.'),
    );
    setState((prev) => ({ ...prev }));
  };

  const handleAppendChapter = (
    bookId: string,
    chapter: BookChapter,
    extraNotes: InlineNote[],
    extraHighlights: string[],
    isScanOrPdf = false,
  ) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const nextChapters = [...b.chapters, chapter];
        const doneCount = nextChapters.filter((c) => c.completed).length;
        return {
          ...b,
          chapters: nextChapters,
          activeChapterId: chapter.id,
          chapterTitle: chapter.title,
          blocks: chapter.blocks,
          finished: false,
          progressPct: Math.round((doneCount / nextChapters.length) * 100),
          minutesLeft: b.minutesLeft + chapter.minutes,
          notes: [...b.notes, ...extraNotes],
          highlights: [...new Set([...b.highlights, ...extraHighlights])],
        };
      }),
      gamification: {
        ...prev.gamification,
        totalScans: prev.gamification.totalScans + (isScanOrPdf ? 1 : 0),
      },
    }));
    setActiveBookId(bookId);
    setActiveTab('reader');
  };

  const handleUpdateCuriosityHook = (bookId: string, hook: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === bookId ? { ...b, curiosityHook: hook } : b)),
    }));
  };

  const handleSaveGoal = (goalPatch: Partial<ReadingGoal>) => {
    setState((prev) => ({ ...prev, goal: { ...prev.goal, ...goalPatch } }));
    enqueueNotice('Reading rhythm saved');
  };

  const handleUpdateBookReadingMode = (bookId: string, readingMode: ReadingMode) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              readingMode,
              dueForRecall: readingMode === 'remember' ? b.dueForRecall : false,
            }
          : b,
      ),
    }));
  };

  const handleSaveIntelligentQuestions = (bookId: string, questions: IntelligentQuestion[]) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              intelligentQuestions: questions,
              recallQuestions: questions.map((q) => q.question),
            }
          : b,
      ),
    }));
  };

  const handleToggleAppTheme = () => {
    const nextAppTheme: AppTheme = appTheme === 'daylight' ? 'candlelight' : 'daylight';
    setState((prev) => ({
      ...prev,
      preferences: {
        theme: nextAppTheme === 'candlelight' ? 'night' : prev.preferences?.theme === 'night' ? 'paper' : prev.preferences?.theme || 'paper',
        fontSize: prev.preferences?.fontSize || 'M',
        appTheme: nextAppTheme,
      },
    }));
  };

  const handleUpdatePreferences = (patch: Partial<ReaderPreferences>) => {
    setState((prev) => ({
      ...prev,
      preferences: {
        theme: prev.preferences?.theme || 'paper',
        fontSize: prev.preferences?.fontSize || 'M',
        appTheme: prev.preferences?.appTheme || 'daylight',
        ...patch,
      },
    }));
  };

  const handleRefreshWebBook = (
    bookId: string,
    payload: {
      title: string;
      author: string;
      heroImage?: string;
      coverImage?: string;
      blocks: Book['blocks'];
    },
  ) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const activeId = b.activeChapterId || b.chapters[0]?.id;
        const updatedChapters = b.chapters.map((ch) =>
          ch.id === activeId ? { ...ch, blocks: payload.blocks, heroImage: payload.heroImage } : ch,
        );
        return {
          ...b,
          title: payload.title || b.title,
          author: payload.author || b.author,
          coverImage: payload.coverImage || b.coverImage,
          blocks: payload.blocks,
          chapters: updatedChapters,
        };
      }),
    }));
  };

  const handleStartBlankShelf = () => {
    const blank = createBlankState();
    setState(blank);
    setActiveBookId('');
    setActiveTab('today');
    setStorageWarning(null);
  };

  const handleDismissSampleBanner = () => {
    setState((prev) => ({ ...prev, isSampleShelf: false }));
  };

  // Hidden internal helper: logs target-date pushes for the agent's procrastination detector (never shown in UI)
  const withLoggedTargetMove = (
    c: ReadingCommitment,
    nextTargetDate: string | null,
    source: 'modal' | 'checkin' | 'voice',
    now: string,
    forceLog = false,
  ): Pick<ReadingCommitment, 'rescheduleCount' | 'rescheduleHistory'> => {
    const prevDate = c.targetDate ?? null;
    const pushedLater =
      forceLog ||
      (prevDate !== nextTargetDate &&
        ((prevDate !== null && nextTargetDate === null) ||
          (prevDate !== null && nextTargetDate !== null && nextTargetDate > prevDate)));
    if (!pushedLater) {
      return {
        rescheduleCount: c.rescheduleCount || 0,
        rescheduleHistory: c.rescheduleHistory,
      };
    }
    const nextHistory = [
      ...(c.rescheduleHistory || []),
      { movedAt: now, fromDate: prevDate, toDate: nextTargetDate, source },
    ].slice(-25);
    return {
      rescheduleCount: (c.rescheduleCount || 0) + 1,
      rescheduleHistory: nextHistory,
    };
  };

  // Reading Commitments handlers (Milestone 2)
  const handleSaveCommitment = (
    payload: Omit<ReadingCommitment, 'id' | 'createdAt' | 'updatedAt' | 'rescheduleCount'>,
    existingId?: string,
  ) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const existingList = prev.readingCommitments || [];
      let nextCommitments: ReadingCommitment[];
      if (existingId && existingList.some((c) => c.id === existingId)) {
        nextCommitments = existingList.map((c) =>
          c.id === existingId
            ? {
                ...c,
                ...payload,
                ...withLoggedTargetMove(c, payload.targetDate ?? null, 'modal', now),
                updatedAt: now,
              }
            : c,
        );
      } else {
        const created: ReadingCommitment = {
          ...payload,
          id: `commit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          rescheduleCount: 0,
          rescheduleHistory: [],
          createdAt: now,
          updatedAt: now,
        };
        nextCommitments = [
          created,
          ...existingList.filter((c) => !(c.bookId === payload.bookId && c.status !== 'completed')),
        ];
      }
      // Gently mark unstarted items as Planned without overriding Reading Now or Completed
      const nextBooks = prev.books.map((b) =>
        b.id === payload.bookId && !b.finished && !b.archived && b.progressPct === 0
          ? { ...b, planned: true }
          : b,
      );
      return {
        ...prev,
        readingCommitments: nextCommitments,
        books: nextBooks,
      };
    });
    enqueueNotice(
      existingId ? 'Reading commitment updated' : 'Reading commitment saved',
      payload.targetDate ? `Target finish: ${payload.targetDate}` : 'Gentle pace · no fixed deadline',
    );
  };

  // Reader Bookmarks handlers (Milestone 2)
  const handleToggleBookmark = (
    bookId: string,
    bookmark: Omit<ReadingBookmark, 'id' | 'createdAt'>,
  ) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const existing = b.bookmarks || [];
        const matchIdx = existing.findIndex(
          (bm) =>
            bm.chapterId === bookmark.chapterId &&
            (bookmark.pageNumber ? bm.pageNumber === bookmark.pageNumber : true),
        );
        if (matchIdx >= 0) {
          return {
            ...b,
            bookmarks: existing.filter((_, idx) => idx !== matchIdx),
          };
        }
        const created: ReadingBookmark = {
          ...bookmark,
          id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: now,
        };
        return {
          ...b,
          bookmarks: [created, ...existing],
        };
      }),
    }));
  };

  const handleDeleteBookmark = (bookId: string, bookmarkId: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) =>
        b.id === bookId
          ? { ...b, bookmarks: (b.bookmarks || []).filter((bm) => bm.id !== bookmarkId) }
          : b,
      ),
    }));
  };

  // Persistent Chat Sessions (isolated current thread + cross-session agent memory)
  const voiceChatSessions: VoiceChatSession[] = state.voiceChatSessions || [];
  const activeVoiceSession =
    voiceChatSessions.find((s) => s.id === state.activeVoiceSessionId) ||
    voiceChatSessions[0] ||
    null;
  const activeVoiceTurns: VoiceCompanionTurn[] =
    activeVoiceSession ? activeVoiceSession.turns : state.voiceCompanionTurns || [];
  const pastVoiceSessionsContext = buildPastSessionsContext(
    voiceChatSessions,
    activeVoiceSession?.id,
  );

  const handleAppendVoiceTurns = (newTurns: VoiceCompanionTurn[]) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const existingSessions = [...(prev.voiceChatSessions || [])];
      let targetId = prev.activeVoiceSessionId || existingSessions[0]?.id;
      let targetIdx = existingSessions.findIndex((s) => s.id === targetId);
      if (targetIdx === -1) {
        const created = createVoiceChatSession();
        existingSessions.unshift(created);
        targetId = created.id;
        targetIdx = 0;
      }
      const current = existingSessions[targetIdx];
      const mergedTurns = [...current.turns, ...newTurns].slice(-MAX_TURNS_PER_SESSION);
      const updatedSession: VoiceChatSession = {
        ...current,
        title:
          current.title === 'New conversation' || current.turns.length === 0
            ? deriveSessionTitle(mergedTurns, current.title)
            : current.title,
        updatedAt: now,
        summary: buildSessionSummary(mergedTurns),
        turns: mergedTurns,
      };
      const rest = existingSessions.filter((_, idx) => idx !== targetIdx);
      const nextSessions = [updatedSession, ...rest].slice(0, MAX_VOICE_SESSIONS);
      return {
        ...prev,
        voiceChatSessions: nextSessions,
        activeVoiceSessionId: updatedSession.id,
        voiceCompanionTurns: mergedTurns,
      };
    });
  };

  const handleStartNewVoiceSession = () => {
    setState((prev) => {
      const existing = (prev.voiceChatSessions || []).filter((s) => s.turns.length > 0);
      const fresh = createVoiceChatSession();
      return {
        ...prev,
        voiceChatSessions: [fresh, ...existing].slice(0, MAX_VOICE_SESSIONS),
        activeVoiceSessionId: fresh.id,
        voiceCompanionTurns: [],
      };
    });
  };

  const handleDeleteConversations = () => {
    const fresh = createVoiceChatSession();
    setState((prev) => ({ ...prev, voiceChatSessions: [fresh], activeVoiceSessionId: fresh.id, voiceCompanionTurns: [] }));
  };

  // Structured Persistent Memory CRUD (Milestone 4: create, edit/correct, confirm, delete)
  const handleAddStructuredMemory = (
    item: Omit<StructuredMemoryItem, 'id' | 'createdAt' | 'updatedAt'>,
    replaces: string[] = [],
  ) => {
    const safe = enforceEpistemicHonesty(item);
    const now = new Date().toISOString();
    const normKey = safe.content.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 64);
    const created: StructuredMemoryItem = {
      ...safe,
      id: `smem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
      updatedAt: now,
    };
    setState((prev) => {
      const step = <T extends { content: string; replacedAt?: string }>(m: T): T =>
        m.content.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 64) === normKey
          ? { ...m, replacedAt: undefined }
          : replaces.includes(m.content)
            ? { ...m, replacedAt: now }
            : m;
      const existing = (prev.structuredMemories || []).map(step);
      const userMemories = (prev.userMemories || []).map(step);
      // Prevent duplicate memory saves when user confirms a previously saved memory
      if (
        normKey &&
        existing.some(
          (m) => m.content.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 64) === normKey,
        )
      ) {
        return { ...prev, structuredMemories: existing, userMemories };
      }
      return {
        ...prev,
        userMemories,
        structuredMemories: [created, ...existing],
      };
    });
  };

  /** A goal they had moved on from counts again. */
  const handleReuseGoal = (content: string) => {
    const back = <T extends { content: string; replacedAt?: string }>(m: T): T => (m.content === content ? { ...m, replacedAt: undefined } : m);
    setState((prev) => ({ ...prev, structuredMemories: (prev.structuredMemories || []).map(back), userMemories: (prev.userMemories || []).map(back) }));
  };

  const handleUpdateStructuredMemory = (
    memoryId: string,
    patch: Partial<Pick<StructuredMemoryItem, 'content' | 'category' | 'userConfirmed' | 'userCorrected' | 'epistemicStage'>>,
  ) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      structuredMemories: (prev.structuredMemories || []).map((m) =>
        m.id === memoryId
          ? {
              ...m,
              ...patch,
              userCorrected: patch.content !== undefined ? true : m.userCorrected,
              userConfirmed: patch.content !== undefined ? true : patch.userConfirmed ?? m.userConfirmed,
              updatedAt: now,
            }
          : m,
      ),
    }));
  };

  const handleDeleteStructuredMemory = (memoryId: string) => {
    setState((prev) => ({
      ...prev,
      // Deleting it means "do not keep this about me", so it must not come back after the next sitting.
      rhythmMemoryOff: prev.rhythmMemoryOff || memoryId === RHYTHM_MEMORY_ID,
      // Forgetting "this felt boring" also brings the book back.
      bookSkips: (prev.bookSkips || []).filter((s) => skipMemoryId(s.bookId) !== memoryId),
      structuredMemories: (prev.structuredMemories || []).filter((m) => m.id !== memoryId),
    }));
  };

  // Persisted Synthesized / Derived Insights (grounded in user's reading, highlights & memories)
  const handleAddDerivedInsight = (draft: {
    kind: DerivedInsightKind;
    theme?: string;
    title: string;
    insight: string;
    actionableStep?: string;
    sourceBookIds: string[];
    sourceBookTitles: string[];
  }) => {
    const cleanedTitle = draft.title.trim();
    const cleanedInsight = draft.insight.trim();
    if (!cleanedTitle || !cleanedInsight) return;
    const now = new Date().toISOString();
    const resolvedTheme = resolveInsightTheme(
      { theme: draft.theme, sourceBookIds: draft.sourceBookIds },
      state.books,
      state.collections || [],
    );
    const created: DerivedInsight = {
      id: `dins-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: draft.kind,
      theme: resolvedTheme,
      title: cleanedTitle,
      insight: cleanedInsight,
      actionableStep: draft.actionableStep?.trim() || undefined,
      sourceBookIds: draft.sourceBookIds,
      sourceBookTitles: draft.sourceBookTitles,
      createdBy: 'voice_agent',
      createdAt: now,
      updatedAt: now,
      applied: false,
    };
    setState((prev) => {
      const existing = prev.derivedInsights || [];
      const key = cleanedTitle.toLowerCase().slice(0, 44);
      const deduped = existing.filter((d) => d.title.toLowerCase().slice(0, 44) !== key);
      return {
        ...prev,
        derivedInsights: [created, ...deduped].slice(0, 60),
      };
    });
  };

  const handleToggleDerivedInsightApplied = (insightId: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      derivedInsights: (prev.derivedInsights || []).map((d) =>
        d.id === insightId
          ? {
              ...d,
              applied: !d.applied,
              appliedAt: !d.applied ? now : undefined,
              updatedAt: now,
            }
          : d,
      ),
    }));
  };

  // Phase 3: Living Theme Hygiene (Rename, Merge, Spaced Review, Safe Delete)
  const handleRenameTheme = (oldTheme: string, newTheme: string) => {
    const fromKey = oldTheme.trim().toLowerCase();
    const cleanNew = newTheme.trim().slice(0, 48);
    const toKey = cleanNew.toLowerCase();
    if (!fromKey || !cleanNew || fromKey === toKey) return;
    const now = new Date().toISOString();

    setState((prev) => {
      const prevMap = { ...(prev.livingThemeSyntheses || {}) };
      const existingFrom = prevMap[fromKey];
      const existingTo = prevMap[toKey];
      if (existingFrom) {
        delete prevMap[fromKey];
        prevMap[toKey] = existingTo
          ? {
              ...existingTo,
              theme: cleanNew,
              currentUnderstanding: existingTo.currentUnderstanding || existingFrom.currentUnderstanding,
              evolutionLog: [...existingFrom.evolutionLog, ...existingTo.evolutionLog].slice(0, 12),
              sourceBookIds: Array.from(new Set([...existingFrom.sourceBookIds, ...existingTo.sourceBookIds])).slice(0, 14),
              sourceBookTitles: Array.from(new Set([...existingFrom.sourceBookTitles, ...existingTo.sourceBookTitles])).slice(0, 14),
              updatedAt: now,
            }
          : { ...existingFrom, theme: cleanNew, updatedAt: now };
      }

      const nextInsights = (prev.derivedInsights || []).map((d) => {
        const cur = resolveInsightTheme(d, prev.books, prev.collections || []).toLowerCase();
        return cur === fromKey ? { ...d, theme: cleanNew, updatedAt: now } : d;
      });

      return {
        ...prev,
        livingThemeSyntheses: prevMap,
        derivedInsights: nextInsights,
      };
    });
    enqueueNotice(`Renamed theme to “${cleanNew}”`);
  };

  const handleMergeThemes = (sourceTheme: string, targetTheme: string) => {
    const srcKey = sourceTheme.trim().toLowerCase();
    const cleanTarget = targetTheme.trim().slice(0, 48);
    const dstKey = cleanTarget.toLowerCase();
    if (!srcKey || !cleanTarget || srcKey === dstKey) return;
    const now = new Date().toISOString();

    setState((prev) => {
      const prevMap = { ...(prev.livingThemeSyntheses || {}) };
      const srcSyn = prevMap[srcKey];
      const dstSyn = prevMap[dstKey];
      delete prevMap[srcKey];

      if (srcSyn || dstSyn) {
        const mergedLog = [...(dstSyn?.evolutionLog || []), ...(srcSyn?.evolutionLog || [])];
        const seenEv = new Set<string>();
        const dedupedLog = mergedLog
          .filter((e) => {
            const k = e.summary.toLowerCase().slice(0, 44);
            if (seenEv.has(k)) return false;
            seenEv.add(k);
            return true;
          })
          .slice(0, 12);
        const mergedUnderstanding =
          dstSyn && srcSyn
            ? `${dstSyn.currentUnderstanding} ${srcSyn.currentUnderstanding}`.slice(0, 650)
            : dstSyn?.currentUnderstanding || srcSyn?.currentUnderstanding || '';
        prevMap[dstKey] = {
          theme: dstSyn?.theme || cleanTarget,
          currentUnderstanding: mergedUnderstanding,
          evolutionLog: dedupedLog,
          sourceBookIds: Array.from(
            new Set([...(dstSyn?.sourceBookIds || []), ...(srcSyn?.sourceBookIds || [])]),
          ).slice(0, 14),
          sourceBookTitles: Array.from(
            new Set([...(dstSyn?.sourceBookTitles || []), ...(srcSyn?.sourceBookTitles || [])]),
          ).slice(0, 14),
          lastReviewedAt: dstSyn?.lastReviewedAt || srcSyn?.lastReviewedAt,
          reviewCount: (dstSyn?.reviewCount || 0) + (srcSyn?.reviewCount || 0),
          updatedAt: now,
        };
      }

      const nextInsights = (prev.derivedInsights || []).map((d) => {
        const cur = resolveInsightTheme(d, prev.books, prev.collections || []).toLowerCase();
        return cur === srcKey ? { ...d, theme: dstSyn?.theme || cleanTarget, updatedAt: now } : d;
      });

      return {
        ...prev,
        livingThemeSyntheses: prevMap,
        derivedInsights: nextInsights,
      };
    });
    enqueueNotice(`Merged “${sourceTheme}” into “${cleanTarget}”`, 'All insights & sources preserved');
  };

  const handleReviewTheme = (themeName: string, shiftNote?: string) => {
    const cleanTheme = themeName.trim();
    const key = cleanTheme.toLowerCase();
    if (!key) return;
    const now = new Date().toISOString();

    setState((prev) => {
      const prevMap = { ...(prev.livingThemeSyntheses || {}) };
      const existing = prevMap[key];
      const nextLog = [...(existing?.evolutionLog || [])];
      if (shiftNote && shiftNote.trim()) {
        nextLog.unshift({
          id: `tev-usr-${Date.now()}`,
          relation: 'nuances',
          summary: shiftNote.trim().slice(0, 260),
          createdAt: now,
        });
      }
      prevMap[key] = existing
        ? {
            ...existing,
            evolutionLog: nextLog.slice(0, 12),
            lastReviewedAt: now,
            reviewCount: (existing.reviewCount || 0) + 1,
            updatedAt: now,
          }
        : {
            theme: cleanTheme,
            currentUnderstanding: shiftNote?.trim() || `Active living theme covering your notes in ${cleanTheme}.`,
            evolutionLog: nextLog.slice(0, 12),
            sourceBookIds: [],
            sourceBookTitles: [],
            lastReviewedAt: now,
            reviewCount: 1,
            updatedAt: now,
          };
      return {
        ...prev,
        livingThemeSyntheses: prevMap,
      };
    });
    enqueueNotice(`Reviewed “${cleanTheme}”`, shiftNote ? 'Reflection added to evolution log' : 'Marked fresh in your Memory');
  };

  const handleDeleteTheme = (themeName: string) => {
    const key = themeName.trim().toLowerCase();
    if (!key) return;
    setState((prev) => {
      const prevMap = { ...(prev.livingThemeSyntheses || {}) };
      delete prevMap[key];
      const nextInsights = (prev.derivedInsights || []).filter(
        (d) => resolveInsightTheme(d, prev.books, prev.collections || []).toLowerCase() !== key,
      );
      return {
        ...prev,
        livingThemeSyntheses: prevMap,
        derivedInsights: nextInsights,
      };
    });
    enqueueNotice(`Removed theme “${themeName}”`, 'Your books and raw notes remain untouched');
  };

  const handleCreateBookCheckpoints = (
    bookId: string,
    numCheckpoints: number,
    minutesPerCheckpoint?: number,
  ): number => {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return 0;
    const nextCheckpoints = buildBookCheckpoints(target, numCheckpoints, minutesPerCheckpoint);
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              checkpoints: nextCheckpoints,
              planned: b.progressPct === 0 ? true : b.planned,
            }
          : b,
      ),
    }));
    enqueueNotice(
      `Created ${nextCheckpoints.length} checkpoints for “${target.title}”`,
      'Your original chapters stay intact — reach one milestone at a time',
    );
    return nextCheckpoints.length;
  };

  const handleToggleCheckpoint = (bookId: string, checkpointId: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId || !b.checkpoints) return b;
        const nextCheckpoints = b.checkpoints.map((cp) =>
          cp.id === checkpointId
            ? { ...cp, completed: !cp.completed, completedAt: !cp.completed ? now : undefined }
            : cp,
        );
        const doneCount = nextCheckpoints.filter((cp) => cp.completed).length;
        const computedPct = Math.min(
          99,
          Math.round((doneCount / Math.max(1, nextCheckpoints.length)) * 100),
        );
        const remainingMins = nextCheckpoints
          .filter((cp) => !cp.completed)
          .reduce((s, cp) => s + (cp.minutes || 6), 0);
        return {
          ...b,
          checkpoints: nextCheckpoints,
          progressPct: b.finished ? 100 : Math.max(doneCount === 0 ? 0 : computedPct, b.progressPct < 100 ? computedPct : b.progressPct),
          minutesLeft: b.finished ? 0 : remainingMins,
          lastOpenedAt: now,
        };
      }),
    }));
  };

  const handleClearCheckpoints = (bookId: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === bookId ? { ...b, checkpoints: [] } : b)),
    }));
    enqueueNotice('Checkpoints cleared', 'Your chapters and reading notes remain intact.');
  };

  const handleSplitBookIntoParts = (
    bookId: string,
    numParts: number,
    minutesPerPart?: number,
    mode: 'parts' | 'checkpoints' = 'parts',
  ): number => {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return 0;
    const nextChapters = splitBookIntoSections(target, numParts, minutesPerPart, mode);
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              chapters: nextChapters,
              activeChapterId: nextChapters[0]?.id || b.activeChapterId,
              chapterTitle: nextChapters[0]?.title || b.chapterTitle,
              blocks: nextChapters[0]?.blocks?.length ? nextChapters[0].blocks : b.blocks,
              planned: b.progressPct === 0 ? true : b.planned,
            }
          : b,
      ),
    }));
    enqueueNotice(
      mode === 'checkpoints'
        ? `Created ${nextChapters.length} checkpoints for “${target.title}”`
        : `Split “${target.title}” into ${nextChapters.length} parts`,
      `~${nextChapters[0]?.minutes || minutesPerPart || 6} min per ${mode === 'checkpoints' ? 'checkpoint' : 'part'} — easier to reach small goals`,
    );
    return nextChapters.length;
  };

  const handleRefreshPersonalization = async (opts?: { silent?: boolean }) => {
    if (refreshingPersonalization) return;
    setRefreshingPersonalization(true);
    try {
      const recentUserStatements = (state.voiceChatSessions || [])
        .flatMap((s) => s.turns)
        .filter((t) => t.role === 'user')
        .slice(-12)
        .map((t) => t.text);
      const existingItems = [
        ...(state.structuredMemories || []).map((m) => m.content),
        ...(state.userMemories || []).map((m) => m.content),
      ];
      const res = await refreshPersonalizationMemory({
        books: state.books,
        commitments: state.readingCommitments || [],
        recentChats: recentUserStatements,
        existingItems,
        dailyGoalMinutes: state.goal.dailyGoalMinutes,
        preferredLanguage: state.languagePreferences?.preferredExplanationLanguage || 'en-IN',
      });
      const added = res.memories || [];
      if (added.length > 0) {
        added.forEach((m) => {
          handleAddStructuredMemory({
            category: 'personal',
            profileFacet: m.facet,
            origin: 'observed_activity',
            epistemicStage: 'understood',
            content: m.content,
            confidence: 0.85,
            userConfirmed: false,
          });
        });
        if (!opts?.silent) {
          enqueueNotice(
            `Updated ${added.length} personalization insight${added.length === 1 ? '' : 's'}`,
            'Mempa will use these to prioritize your reading',
          );
        }
      } else if (!opts?.silent) {
        enqueueNotice('Your personalization profile is up to date');
      }
    } catch {
      if (!opts?.silent) {
        enqueueNotice('Could not refresh right now', 'Try again in a moment.');
      }
    } finally {
      setRefreshingPersonalization(false);
    }
  };

  /**
   * Automatically refreshes behavioral personalization patterns in the background
   * on meaningful milestones (finishing a book or repeated missed-session reschedules),
   * rate-limited to at most once every 12 hours so Memory evolves with zero manual clicks.
   */
  const maybeAutoRefreshPersonalization = async (reason: 'book_finished' | 'repeated_reschedule') => {
    try {
      const key = `mempa_auto_personalize_ts_${reason}`;
      const last = Number(localStorage.getItem(key) || '0');
      if (Date.now() - last < 12 * 60 * 60 * 1000) return;
      localStorage.setItem(key, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    await handleRefreshPersonalization({ silent: true });
  };

  const handleDeleteDerivedInsight = (insightId: string) => {
    setState((prev) => ({
      ...prev,
      derivedInsights: (prev.derivedInsights || []).filter((d) => d.id !== insightId),
    }));
  };

  const handleSynthesizeInsights = async (focusTheme?: string) => {
    if (synthesizingInsights) return;
    setSynthesizingInsights(true);
    setSynthesizingTheme(focusTheme || null);
    try {
      const existingThemes = Array.from(
        new Set(
          (state.derivedInsights || [])
            .map((d) => d.theme)
            .filter((t): t is string => Boolean(t && t.trim())),
        ),
      );
      const res = await synthesizeDerivedInsights({
        books: state.books,
        collections: state.collections || [],
        memories: state.structuredMemories || [],
        recalls: state.recalls,
        existingTitles: (state.derivedInsights || []).map((d) => d.title),
        existingThemes,
        focusTheme,
        responseLanguage: state.languagePreferences?.preferredExplanationLanguage || 'en-IN',
      });
      const now = new Date().toISOString();
      const fresh: DerivedInsight[] = (res.insights || []).map((item, idx) => ({
        id: `dins-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        kind: item.kind,
        theme: resolveInsightTheme(
          { theme: focusTheme || item.theme, sourceBookIds: item.sourceBookIds },
          state.books,
          state.collections || [],
        ),
        title: item.title,
        insight: item.insight,
        actionableStep: item.actionableStep,
        sourceBookIds: item.sourceBookIds,
        sourceBookTitles: item.sourceBookTitles,
        createdBy: 'synthesize_button',
        createdAt: now,
        updatedAt: now,
        applied: false,
      }));
      if (fresh.length > 0) {
        setState((prev) => {
          const existing = prev.derivedInsights || [];
          const seen = new Set(existing.map((d) => d.title.toLowerCase().slice(0, 44)));
          const uniqueFresh = fresh.filter((f) => {
            const k = f.title.toLowerCase().slice(0, 44);
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          return {
            ...prev,
            derivedInsights: [...uniqueFresh, ...existing].slice(0, 60),
          };
        });
        enqueueNotice(
          focusTheme
            ? `Deepened “${focusTheme}” (${fresh.length})`
            : `Synthesized ${fresh.length} themed insight${fresh.length === 1 ? '' : 's'}`,
          'Compounded into your Living Themes',
        );
      }
    } catch {
      enqueueNotice('Could not synthesize right now', 'Try again in a moment.');
    } finally {
      setSynthesizingInsights(false);
      setSynthesizingTheme(null);
    }
  };

  // Phase 2: Automatic Incremental Background & On-Demand Living Theme Distillation + Conflict Detection
  const handleDistillTheme = async (opts: {
    triggerBook?: Book | null;
    themeName?: string;
    triggerReason: 'chapter_completed' | 'book_finished' | 'highlights_milestone' | 'manual_evolve';
  }) => {
    const isManual = opts.triggerReason === 'manual_evolve';
    const targetTheme =
      opts.themeName?.trim() ||
      (opts.triggerBook ? resolveBookPrimaryTheme(opts.triggerBook, state.collections || []) : 'Core Ideas');
    const throttleKey = `${opts.triggerBook?.id || targetTheme.toLowerCase()}`;
    const nowMs = Date.now();

    if (!isManual) {
      const lastMs = lastAutoDistillRef.current.get(throttleKey) || 0;
      if (nowMs - lastMs < 45_000) return;
      lastAutoDistillRef.current.set(throttleKey, nowMs);
    } else {
      if (synthesizingInsights) return;
      setSynthesizingInsights(true);
      setSynthesizingTheme(targetTheme);
    }

    try {
      const existingSynMap = state.livingThemeSyntheses || {};
      const existingSynthesis = existingSynMap[targetTheme.toLowerCase()] || null;
      const existingThemes = Array.from(
        new Set([
          ...Object.values(existingSynMap).map((s) => s.theme),
          ...(state.derivedInsights || []).map((d) => d.theme).filter((t): t is string => Boolean(t)),
          ...(state.collections || []).filter((c) => !c.parentId).map((c) => c.name),
        ]),
      );

      const res = await distillLivingTheme({
        triggerBook: opts.triggerBook || null,
        themeName: targetTheme,
        triggerReason: opts.triggerReason,
        books: state.books,
        collections: state.collections || [],
        memories: state.structuredMemories || [],
        recalls: state.recalls,
        existingInsights: state.derivedInsights || [],
        existingSynthesis,
        existingThemes,
        responseLanguage: state.languagePreferences?.preferredExplanationLanguage || 'en-IN',
      });

      const nowIso = new Date().toISOString();
      const resolvedTheme = res.theme || targetTheme;
      const themeKey = resolvedTheme.toLowerCase();

      setState((prev) => {
        const prevMap = prev.livingThemeSyntheses || {};
        const prior = prevMap[themeKey];
        const prevLog = prior?.evolutionLog || [];
        let nextLog = prevLog;

        if (res.evolutionEntry?.summary) {
          const evNorm = res.evolutionEntry.summary.toLowerCase().slice(0, 48);
          const alreadyLogged = prevLog.some((e) => e.summary.toLowerCase().slice(0, 48) === evNorm);
          if (!alreadyLogged) {
            nextLog = [
              {
                id: `tev-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                relation: res.evolutionEntry.relation,
                summary: res.evolutionEntry.summary,
                fromBookId: res.evolutionEntry.fromBookId,
                fromBookTitle: res.evolutionEntry.fromBookTitle,
                toBookId: res.evolutionEntry.toBookId,
                toBookTitle: res.evolutionEntry.toBookTitle,
                createdAt: nowIso,
              },
              ...prevLog,
            ].slice(0, 12);
          }
        }

        const mergedSrcIds = Array.from(
          new Set([...(res.sourceBookIds || []), ...(prior?.sourceBookIds || [])]),
        ).slice(0, 12);
        const bookTitleById = new Map(prev.books.map((b) => [b.id, b.title]));
        const mergedSrcTitles = mergedSrcIds
          .map((id) => bookTitleById.get(id))
          .filter((t): t is string => Boolean(t));

        const updatedSynthesis: LivingThemeSynthesis = {
          theme: resolvedTheme,
          currentUnderstanding: res.currentUnderstanding,
          evolutionLog: nextLog,
          sourceBookIds: mergedSrcIds,
          sourceBookTitles: mergedSrcTitles.length > 0 ? mergedSrcTitles : res.sourceBookTitles || [],
          lastTriggerBookId: opts.triggerBook?.id || prior?.lastTriggerBookId,
          updatedAt: nowIso,
        };

        let nextDerived = prev.derivedInsights || [];
        if (res.newInsight?.title && res.newInsight?.insight) {
          const newKey = res.newInsight.title.toLowerCase().slice(0, 44);
          const dup = nextDerived.some((d) => d.title.toLowerCase().slice(0, 44) === newKey);
          if (!dup) {
            nextDerived = [
              {
                id: `dins-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                kind: res.newInsight.kind,
                theme: resolvedTheme,
                title: res.newInsight.title,
                insight: res.newInsight.insight,
                actionableStep: res.newInsight.actionableStep,
                sourceBookIds: res.newInsight.sourceBookIds,
                sourceBookTitles: res.newInsight.sourceBookTitles,
                createdBy: isManual ? ('synthesize_button' as const) : ('auto_distill' as const),
                createdAt: nowIso,
                updatedAt: nowIso,
                applied: false,
              },
              ...nextDerived,
            ].slice(0, 60);
          }
        }

        return {
          ...prev,
          livingThemeSyntheses: {
            ...prevMap,
            [themeKey]: updatedSynthesis,
          },
          derivedInsights: nextDerived,
        };
      });

      const isTension = res.evolutionEntry?.relation === 'contradicts';
      enqueueNotice(
        isTension ? `Tension spotted in “${resolvedTheme}”` : `Living Theme evolved · ${resolvedTheme}`,
        res.evolutionEntry?.summary?.slice(0, 84) || 'Updated automatically from your reading',
      );
    } catch {
      if (isManual) enqueueNotice('Could not evolve theme right now', 'Try again in a moment.');
    } finally {
      if (isManual) {
        setSynthesizingInsights(false);
        setSynthesizingTheme(null);
      }
    }
  };

  // Backlog Reset handler (Milestone 5: Read Now / Commit to Later / Keep in Background / Archive and Let Go)
  const handleApplyBacklogDecisions = (decisions: Record<string, BacklogDecision>) => {
    const entries = Object.entries(decisions);
    if (entries.length === 0) return;
    const now = new Date().toISOString();
    let archivedCount = 0;
    let plannedCount = 0;

    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        const dec = decisions[b.id];
        if (!dec) return b;
        if (dec === 'read_now') {
          return {
            ...b,
            archived: false,
            planned: false,
            finished: false,
            progressPct: b.progressPct > 0 ? b.progressPct : 1,
            lastOpenedAt: now,
          };
        }
        if (dec === 'commit_later') {
          plannedCount += 1;
          return { ...b, archived: false, planned: true, finished: false };
        }
        if (dec === 'keep_background') {
          return { ...b, archived: false, planned: false };
        }
        // archive_let_go
        archivedCount += 1;
        return { ...b, archived: true, archivedAt: now, planned: false };
      }),
    }));

    enqueueNotice(
      'Backlog reset saved',
      `${entries.length} ${entries.length === 1 ? 'item' : 'items'} triaged${archivedCount > 0 ? ` · ${archivedCount} let go cleanly` : ''}${plannedCount > 0 ? ` · ${plannedCount} planned` : ''}`,
    );
  };

  const currentVoiceSurface: VoiceCompanionSurface =
    activeTab === 'reader'
      ? 'reader'
      : activeTab === 'plan'
        ? 'plan'
      : activeTab === 'library'
        ? 'library'
        : activeTab === 'memory'
          ? 'memory'
          : activeTab === 'talk'
            ? 'talk'
            : 'today';

  const personalizationSnapshot = buildPersonalizationProfile({
    structuredMemories: state.structuredMemories || [],
    userMemories: state.userMemories || [],
    books: state.books,
    readingSessions: state.readingSessions || [],
    commitments: state.readingCommitments || [],
    checkIns: state.accountabilityCheckIns || [],
    dailyLog: state.dailyLog || {},
    goal: state.goal,
    coachPreferences,
    languagePreferences: state.languagePreferences,
  });

  // ---- Reading sessions: the length follows real sittings and what the reader has told Mempa ----
  const guidedSessions = state.guidedSessions || [];
  const statedNotes = personalizationEnabled
    ? getStatedNotes(state.structuredMemories || [], state.userMemories || [])
    : [];
  const planner = state.readingPlanner || NO_PLANNER;
  const callTimes = getCallTimes(state.goal);
  const isCallOn = Boolean(coachPreferences.notificationsEnabled) && coachPreferences.reminderFrequency !== 'off';
  /** One sitting for each reading time */
  const sittingsADay = isCallOn ? callTimes.length : 1;
  const getPlan = (asked: Book, now?: Date): SessionPlan => {
    const book = { ...asked, minutesLeft: minutesLeftNow(asked) };
    const suggested = planNextSession({ sessions: guidedSessions, book, notes: statedNotes, now });
    const hasDate = Boolean(getActiveCommitmentForBook(state.readingCommitments, book.id)?.targetDate);
    if (planner.short?.includes(book.id) && !hasDate && suggested.minutes > SHORT_PART) return { ...suggested, minutes: SHORT_PART, reason: SHORT_PART_REASON };
    if (planner.minutesPerDay === null || suggested.minutes === Math.ceil(book.minutesLeft)) return suggested;
    // A length the reader set in their plan is theirs. Mempa only stops where the book does.
    const each = Math.min(MAX_SESSION, Math.max(MIN_SESSION, Math.round(planner.minutesPerDay / sittingsADay)));
    return { ...suggested, minutes: Math.min(each, Math.max(3, Math.ceil(book.minutesLeft || each))), reason: PLANNED_MINUTES_REASON };
  };

  // ---- What to read: one choice, shared by Today, the daily call and the voice agent ----
  const statedGoals = personalizationEnabled ? getStatedGoals(personalizationSnapshot) : [];
  const unfinishedBooks = state.books.filter((b) => !b.archived && !b.finished);
  const goalFitKey = getGoalFitKey(statedGoals, unfinishedBooks);
  const pickParams = {
      // Once there is something of their own, the sample stops being suggested.
      books: state.books.some((b) => b.id !== DEMO_BOOK_ID && !b.archived && !b.finished) ? state.books.filter((b) => b.id !== DEMO_BOOK_ID) : state.books,
      commitments: state.readingCommitments || [],
      sessions: guidedSessions,
      skips: state.bookSkips || [],
      profile: personalizationEnabled ? personalizationSnapshot : null,
      goalFits: state.goalFits?.key === goalFitKey ? state.goalFits.fits : null,
  };

  // ---- The reading plan: the same ranking, laid out over the days ahead ----
  const usualMinutes = planNextSession({ sessions: guidedSessions, book: null, notes: statedNotes, now: fromKey(dateKey(new Date())) }).minutes;
  const statedLimit = findStatedLimit(statedNotes);
  const learnedMinutes = learnDailyMinutes(guidedSessions, usualMinutes, statedLimit);
  // Learned from single sittings, so a day holds one for each reading time. A limit they stated stays the limit.
  const daySittings = statedLimit === null ? sittingsADay : 1;
  const dayMinutes = { weekday: learnedMinutes.weekday * daySittings, weekend: learnedMinutes.weekend * daySittings };
  const minutesReadToday = getLastSevenDays(state.readingSessions || [], guidedSessions)[6].minutes;
  const syllabus = exam ? examBooks(state.books, exam, DEMO_BOOK_ID) : [];
  const syllabusChapters = examChapters(syllabus, reviews);
  const isExamAhead = Boolean(examDate && examDate > dateKey(new Date()));
  const lastRead: Record<string, string> = {};
  for (const s of guidedSessions) if (s.startedAt > (lastRead[s.bookId] || '')) lastRead[s.bookId] = s.startedAt;
  const planParams = (excludeId?: string) => ({
    exam: exam && isExamAhead ? { bookIds: syllabus.map((b) => b.id), readBy: examDates(exam).readBy } : null,
    lastRead,
    ranked: rankBooks({ ...pickParams, excludeId }),
    commitments: pickParams.commitments,
    settings: planner,
    minutes: dayMinutes,
    minutesReadToday,
    sittings: sittingsADay,
  });
  const getReadingPlan = (excludeId?: string) => buildReadingPlan(planParams(excludeId));
  const readingPlan = getReadingPlan();
  const whyThis = (book: Book) => pickBook({ ...pickParams, books: [book] });
  const savePlanner = (change: (prev: ReadingPlannerSettings) => ReadingPlannerSettings) =>
    setState((prev) => ({ ...prev, readingPlanner: change(prev.readingPlanner || NO_PLANNER) }));
  /** Moves a book to a day. Null keeps it out of the plan until the reader brings it back. */
  const planBook = (bookId: string, date: string | null, canAsk = false) => {
    const times = (planner.putOff?.find((p) => p.bookId === bookId)?.times || 0) + (date && isPuttingOff(readingPlan, bookId, date) ? 1 : 0);
    if (canAsk && date && times >= PUT_OFF_LIMIT) setPutOffBookId(bookId);
    // Choosing a day for a book is a clearer wish than having skipped it earlier.
    if (date && state.bookSkips?.some((s) => s.bookId === bookId)) handleDeleteStructuredMemory(skipMemoryId(bookId));
    savePlanner((prev) => ({
      ...prev,
      startOn: [...prev.startOn.filter((s) => s.bookId !== bookId && s.date >= localDateIso(0)), ...(date ? [{ bookId, date }] : [])],
      later: [...prev.later.filter((id) => id !== bookId), ...(date ? [] : [bookId])],
      top: !date && prev.top === bookId ? null : prev.top,
      extra: prev.extra?.filter((x) => x.bookId !== bookId && x.date >= localDateIso(0)),
      notOn: prev.notOn?.filter((x) => !(x.bookId === bookId && x.date === date) && x.date >= localDateIso(0)),
      // Setting it aside answers the question, so the count starts again.
      putOff: [...(prev.putOff || []).filter((p) => p.bookId !== bookId), ...(date && times ? [{ bookId, times }] : [])],
    }));
  };
  /** Wanting a book again undoes "not now" and an earlier skip. */
  const wantAgain = (bookIds: string[]) =>
    bookIds.filter((id) => state.bookSkips?.some((s) => s.bookId === id)).forEach((id) => handleDeleteStructuredMemory(skipMemoryId(id)));
  const setTopPriority = (bookId: string | null) => {
    if (bookId) wantAgain([bookId]);
    savePlanner((prev) => ({ ...prev, top: bookId, later: prev.later.filter((id) => id !== bookId) }));
  };
  /** What to finish by a date. The days follow from it. Null keeps the books, without a date. */
  const setFinishBy = (bookIds: string[], by: string | null) => {
    if (by) wantAgain(bookIds);
    const now = new Date().toISOString();
    setState((prev) => {
      const list = prev.readingCommitments || [];
      const isActive = (c: ReadingCommitment, id: string) => c.bookId === id && (c.status === 'active' || c.status === 'paused');
      const known = new Set(bookIds.filter((id) => list.some((c) => isActive(c, id))));
      const settings = prev.readingPlanner || NO_PLANNER;
      const added: ReadingCommitment[] = !by
        ? []
        : bookIds
            .filter((id) => !known.has(id))
            .map((bookId) => ({
              id: `commit-${Date.now()}-${bookId}`,
              bookId,
              scopeType: 'whole_item',
              scopeLabel: 'Whole item',
              targetMinutesPerSession: settings.minutesPerDay ?? dayMinutes.weekday,
              cadence: 'daily',
              preferredTimeWindow: '',
              targetDate: by,
              estimatedSessions: 1,
              checkInEnabled: false,
              status: 'active',
              rescheduleCount: 0,
              rescheduleHistory: [],
              createdAt: now,
              updatedAt: now,
            }));
      return {
        ...prev,
        readingCommitments: [
          ...added,
          ...list.map((c) =>
            bookIds.some((id) => isActive(c, id))
              ? { ...c, ...withLoggedTargetMove(c, by, 'modal', now), targetDate: by, status: by ? ('active' as const) : ('cancelled' as const), updatedAt: now }
              : c,
          ),
        ],
        readingPlanner: {
          ...settings,
          later: settings.later.filter((id) => !bookIds.includes(id)),
          // A start day after the finish date would make it impossible.
          startOn: by ? settings.startOn.filter((s) => !bookIds.includes(s.bookId) || s.date <= by) : settings.startOn,
        },
      };
    });
  };
  /** Another book on one day, in place of one or as well. */
  const putOnDay = (bookId: string, date: string, insteadOf: string | null) => {
    wantAgain([bookId]);
    const isLeft = (x: { bookId: string; date: string }, id: string) => x.date >= localDateIso(0) && !(x.bookId === id && x.date === date);
    savePlanner((prev) => ({
      ...prev,
      later: prev.later.filter((id) => id !== bookId),
      ...(insteadOf
        ? {
            startOn: [...prev.startOn.filter((s) => s.bookId !== bookId && isLeft(s, insteadOf)), { bookId, date }],
            extra: prev.extra?.filter((x) => isLeft(x, insteadOf)),
            notOn: [...(prev.notOn || []).filter((x) => isLeft(x, bookId)), { bookId: insteadOf, date }],
          }
        : {
            extra: [...(prev.extra || []).filter((x) => isLeft(x, bookId)), { bookId, date }],
            notOn: prev.notOn?.filter((x) => isLeft(x, bookId)),
          }),
    }));
  };
  const answerPutOff = (bookId: string, answer: PutOffAnswer) => {
    if (answer === 'later') return planBook(bookId, null);
    savePlanner((prev) => ({
      ...prev,
      short: answer === 'shorter' ? [...(prev.short || []).filter((id) => id !== bookId), bookId] : prev.short,
      putOff: (prev.putOff || []).filter((p) => p.bookId !== bookId),
    }));
  };
  /** Today's book is whatever the plan says. Once today is read, or on a day off, it is simply the best fit. */
  const getPick = (excludeId?: string) => {
    const planned = (excludeId ? getReadingPlan(excludeId) : readingPlan).days[0].items[0];
    if (!planned) {
      const top = pickParams.books.find((b) => b.id === planner.top && b.id !== excludeId && !b.archived && !b.finished);
      if (top) return { ...pickBook({ ...pickParams, books: [top] }), reason: TOP_REASON };
      return pickBook({ ...pickParams, books: pickParams.books.filter((b) => !planner.later.includes(b.id)), excludeId });
    }
    const pick = pickBook({ ...pickParams, books: [planned.book] });
    return planned.chosenByReader ? { ...pick, reason: CHOSEN_REASON } : planned.book.id === planner.top ? { ...pick, reason: TOP_REASON } : pick;
  };
  const describeDay = (date: string) =>
    date === localDateIso(0)
      ? t('today', 'aaj')
      : new Intl.DateTimeFormat(localeOf(uiLang), { weekday: 'long', day: 'numeric', month: 'long' }).format(fromKey(date));
  const todayPick = getPick();
  const callBook = todayPick.book;
  const describePick = (pick: ReturnType<typeof getPick>) =>
    pick.book ? `bookId="${pick.book.id}" "${pick.book.title.slice(0, 120)}". ${pick.reason[0]}` : undefined;

  const signedInUserId = authSession.user?.id || null;
  const storedGoalFitKey = state.goalFits?.key;
  const hasGoalsToMatch = Boolean(signedInUserId) && statedGoals.length > 0 && unfinishedBooks.length > 1;
  useEffect(() => {
    if (!hasGoalsToMatch || storedGoalFitKey === goalFitKey || goalMatchTriedRef.current === goalFitKey) return;
    // Wait for a quiet moment, so adding several books costs one request.
    const timer = window.setTimeout(() => {
      goalMatchTriedRef.current = goalFitKey;
      matchGoalsToBooks(statedGoals, unfinishedBooks)
        .then((fits) => {
          if (fits) setState((prev) => ({ ...prev, goalFits: { key: goalFitKey, fits } }));
        })
        .catch(() => {
          // Shared words still work; it tries again after a reload or a change.
        });
    }, 2500);
    return () => window.clearTimeout(timer);
    // The key already covers every goal and book.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasGoalsToMatch, goalFitKey, storedGoalFitKey]);

  const handleSkipBook = (bookId: string, reason: BookSkipReason) => {
    const book = state.books.find((b) => b.id === bookId);
    if (!book) return;
    const now = new Date().toISOString();
    const id = skipMemoryId(bookId);
    setState((prev) => {
      const memories = (prev.structuredMemories || []).filter((m) => m.id !== id);
      const memory: StructuredMemoryItem = {
        id,
        category: 'personal',
        profileFacet: 'pattern',
        origin: 'user_said',
        epistemicStage: 'understood',
        content: reason === 'boring' ? `You found “${book.title}” boring.` : `You found “${book.title}” too hard for now.`,
        confidence: 1,
        userConfirmed: true,
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...prev,
        bookSkips: [{ bookId, reason, at: now }, ...(prev.bookSkips || []).filter((s) => s.bookId !== bookId)],
        // A mood passes, so it is not worth remembering about someone.
        structuredMemories: reason === 'mood' || !personalizationEnabled ? memories : [memory, ...memories],
      };
    });
  };

  const sessionBook = activeSession ? state.books.find((b) => b.id === activeSession.bookId) || null : null;
  const sessionPages = Math.max(0, (sessionBook?.pdfReadPages?.length || 0) - (activeSession?.startPages || 0));

  /** Saves the sitting and updates the one memory about reading rhythm. */
  const recordSession = (session: ActiveSession, seconds: number, pagesRead: number): GuidedSession | null => {
    if (seconds < 60) return null; // opened by mistake; not a failed sitting
    const readMinutes = Math.round((seconds / 60) * 10) / 10;
    const record: GuidedSession = {
      id: session.id,
      bookId: session.bookId,
      localDate: todayKey(new Date(session.startedAt)),
      startedAt: session.startedAt,
      plannedMinutes: session.plannedMinutes,
      readMinutes,
      pagesRead,
      outcome: getSessionOutcome(session.plannedMinutes, readMinutes),
      viaCall: session.viaCall,
    };
    setState((prev) => {
      if ((prev.guidedSessions || []).some((g) => g.id === record.id)) return prev;
      const sessions = [record, ...(prev.guidedSessions || [])].slice(0, 120);
      const memories = prev.structuredMemories || [];
      const known = memories.find((m) => m.id === RHYTHM_MEMORY_ID);
      const content = describeRhythm(sessions);
      // The reader's own correction always wins over what Mempa observes.
      if (!personalizationEnabled || prev.rhythmMemoryOff || known?.userCorrected || !content) {
        return { ...prev, guidedSessions: sessions };
      }
      const now = new Date().toISOString();
      const memory: StructuredMemoryItem = {
        id: RHYTHM_MEMORY_ID,
        category: 'personal',
        profileFacet: 'pattern',
        origin: 'observed_activity',
        epistemicStage: 'understood',
        content,
        confidence: 0.9,
        userConfirmed: known?.userConfirmed || false,
        createdAt: known?.createdAt || now,
        updatedAt: now,
      };
      return {
        ...prev,
        guidedSessions: sessions,
        structuredMemories: [memory, ...memories.filter((m) => m.id !== RHYTHM_MEMORY_ID)],
      };
    });
    return record;
  };

  const endActiveSession = (): GuidedSession | null => {
    if (!activeSession) return null;
    const record = recordSession(activeSession, sessionSecondsRef.current, sessionPages);
    setActiveSession(null);
    sessionSecondsRef.current = 0;
    clearOpenSitting();
    return record;
  };

  /** Opens the book and starts the clock. Always reached through the call, which owns the conversation. */
  const beginSitting = (bookId: string, planned: number | undefined, viaCall: boolean): number => {
    const book = state.books.find((b) => b.id === bookId);
    if (!book) return 0;
    endActiveSession();
    startNewCameraSitting();
    // Choosing it again means the reader changed their mind.
    if (state.bookSkips?.some((s) => s.bookId === bookId)) handleDeleteStructuredMemory(skipMemoryId(bookId));
    const minutes = planned ?? getPlan(book).minutes;
    setActiveSession({
      id: `gs-${Date.now()}`,
      bookId,
      userId: authSession.user?.id || 'local',
      startedAt: new Date().toISOString(),
      plannedMinutes: minutes,
      extraMinutes: 0,
      startPages: book.pdfReadPages?.length || 0,
      viaCall,
    });
    handleOpenBook(bookId, false);
    return minutes;
  };

  /** More time counts from now, even if the reader already ran past the plan. */
  const extendSession = (minutes: number) =>
    setActiveSession((s) =>
      s && {
        ...s,
        extraMinutes: Math.max(s.extraMinutes, Math.ceil(sessionSecondsRef.current / 60) - s.plannedMinutes) + minutes,
      },
    );

  const sessionUserId = authSession.user?.id || null;
  const callNowRef = useRef(call);
  callNowRef.current = call;
  useEffect(() => {
    if (!activeSession) return;
    const keep = () => keepOpenSitting({ session: activeSession, seconds: sessionSecondsRef.current, call: callNowRef.current });
    keep();
    const timer = window.setInterval(keep, 2000);
    window.addEventListener('pagehide', keep);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', keep);
    };
  }, [activeSession]);
  // A refresh carries on where it was. A tab closed mid-read still counts, using the time that was really read.
  useEffect(() => {
    // Before the library is here, it would replace whatever is saved now.
    if (!sessionUserId || !isLibraryReady || activeSession) return;
    const open = takeOpenSitting(sessionUserId);
    if (!open) return;
    const { session, seconds, call: before } = open;
    if (!open.isResumable || !before || !state.books.some((b) => b.id === session.bookId)) {
      recordSession(session, seconds, 0);
      return;
    }
    sessionSecondsRef.current = seconds;
    setActiveSession(session);
    if (before.isTry) setTryOut('on');
    setCall({
      ...before,
      phase: before.phase === 'opening' ? 'opening' : 'reading',
      // Browsers need a tap before a page may speak or listen again.
      voice: false,
      isTesting: false,
      camera: before.camera === 'asking' ? 'off' : before.camera,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionUserId, isLibraryReady]);

  // ---- The daily call ----
  const handleSetDailyCall = (next: { enabled: boolean; times: string[] }) => {
    const before = sittingsADay;
    const after = next.enabled ? next.times.length : 1;
    setState((prev) => {
      const perDay = prev.readingPlanner?.minutesPerDay;
      return {
        ...prev,
        goal: { ...prev.goal, ritualTime: next.times[0], callTimes: next.times },
        // Another reading time means more reading that day, not shorter sittings.
        // With an exam, the hours are for the whole day, however many times Mempa calls.
        ...(perDay && after !== before && !prev.readingPlanner?.exam ? { readingPlanner: { ...prev.readingPlanner!, minutesPerDay: Math.max(MIN_SESSION, Math.round(perDay / before)) * after } } : {}),
      };
    });
    handleSaveCoachPreferences({
      notificationsEnabled: next.enabled,
      ...(next.enabled && coachPreferences.reminderFrequency === 'off' ? { reminderFrequency: 'daily' as const } : {}),
    });
    if (next.enabled) {
      // The call itself needs no permission; this only lets it show over other tabs.
      if (!dailyCall.enabled) void requestNotificationPermission();
      // A time that has already passed today starts tomorrow.
      settleCallsUntil(minuteNow() - 1);
    }
  };
  const dailyCall = {
    enabled: isCallOn,
    times: callTimes,
    minutes: callBook ? getPlan(callBook).minutes : undefined,
    onChange: handleSetDailyCall,
  };
  const lastReadToday =
    [activeSession, ...guidedSessions]
      .flatMap((s) => (s ? [new Date(s.startedAt)] : []))
      .map((d) => `${dateKey(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
      .filter((at) => at.startsWith(localDateIso(0)))
      .sort()
      .pop() || null;
  const phoneDetails: PhoneDetails = {
    times: callTimes,
    lang: uiLang,
    book: callBook ? shortTitle(callBook.title) : '',
    bookId: callBook?.id || '',
    page: (callBook?.pdfStorageKey ? callBook.lastPdfPage : callBook?.currentPage) || 0,
    minutes: dailyCall.minutes || 8,
    // The next seven days, so a day off with something moved to it still gets its call.
    daysOff: readingPlan.days.slice(0, 7).filter((d) => d.isOff).map((d) => d.weekday),
    readOn: lastReadToday,
  };
  const startFromPhone = (bookId?: string) => {
    const book = state.books.find((b) => b.id === bookId) || callBook;
    if (!book || activeSession) return;
    markCalled();
    setRingingBookId(null);
    setWelcomeOpen(false);
    mempaCall.start(book.id, getPlan(book).minutes);
  };
  const phoneCall = usePhoneCall({
    isSignedIn: Boolean(sessionUserId),
    isOn: dailyCall.enabled,
    details: phoneDetails,
    onYes: () => startFromPhone(),
  });
  const minuteNow = () => new Date().getHours() * 60 + new Date().getMinutes();
  const settleCallsUntil = (until: number) => window.localStorage.setItem(CALL_STATE_KEY, JSON.stringify({ date: todayKey(), answered: true, until }));
  /** This call is dealt with, and so is a reading time right after it. Later ones still ring. */
  const markCalled = () => settleCallsUntil(minuteNow() + 30);
  /** One extra call, even if the daily one is off or already done. Zero rings straight away. */
  const scheduleCall = (inMinutes: number) => {
    markCalled();
    window.localStorage.setItem(CALL_ONCE_KEY, String(Date.now() + inMinutes * 60_000));
    setCallCheck((n) => n + 1);
  };
  const [callCheck, setCallCheck] = useState(0);

  const canRing = Boolean(sessionUserId && callBook && !activeSession && !ringingBookId && !welcomeOpen && !guestWork.length && !readyBookId && !putOffBookId && !planBookId && !addBookState.open && !namedBook && (!call || call.phase === 'done' || call.phase === 'chat'));
  const callBookId = callBook?.id;
  const callBookTitle = callBook?.title;
  useEffect(() => {
    if (!canRing || !callBookId) return;
    const check = () => {
      let callState = null;
      try {
        callState = JSON.parse(window.localStorage.getItem(CALL_STATE_KEY) || 'null');
      } catch {
        // Treat unreadable state as "not called yet".
      }
      const isOneOff = isOneOffDue(Number(window.localStorage.getItem(CALL_ONCE_KEY)) || null);
      // Their phone is ringing instead, so this screen waits for the answer.
      if (!isOneOff && phoneCall.hasDaily) return;
      if (!isOneOff && readingPlan.days[0].isOff) return;
      if (!isOneOff && !shouldRing({ coach: coachPreferences, callTimes, sessions: state.guidedSessions || [], callState })) return;
      window.localStorage.removeItem(CALL_ONCE_KEY);
      setRingingBookId(callBookId);
      if (document.visibilityState !== 'visible') {
        sendReadingReminderNotification({ title: 'Mempa is calling', body: callBookTitle || 'Time to read' });
      }
    };
    check();
    const timer = window.setInterval(check, 15_000);
    return () => window.clearInterval(timer);
  }, [canRing, callCheck, callBookId, callBookTitle, callTimes.join(), coachPreferences, state.guidedSessions, phoneCall.hasDaily]);

  useEffect(() => {
    if (readNow === null || !isLibraryReady || !sessionUserId || !callBookId) return;
    setReadNow(null);
    startFromPhone(readNow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readNow, isLibraryReady, sessionUserId, callBookId]);

  useEffect(() => {
    if (!joinRequested || !isLibraryReady || !sessionUserId || !callBookId) return;
    if (canRing) setRingingBookId(callBookId);
    // Already reading together, so there is nothing to join.
    if (canRing || activeSession || call) setJoinRequested(false);
  }, [joinRequested, isLibraryReady, sessionUserId, callBookId, canRing, activeSession, call]);

  // The time agreed on the homepage call. A promise made there should hold here.
  const wishedTime = landingWish?.time;
  useEffect(() => {
    if (!wishedTime || !sessionUserId || !isLibraryReady) return;
    setState((prev) => ({ ...prev, goal: { ...prev.goal, ritualTime: wishedTime } }));
    handleSaveCoachPreferences({ notificationsEnabled: true, reminderFrequency: 'daily' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wishedTime, sessionUserId, isLibraryReady]);

  // Still unanswered after five minutes: one gentle nudge, then it leaves them alone.
  useEffect(() => {
    if (!ringingBookId) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === 'visible') return;
      sendReadingReminderNotification({
        title: t('Mempa is still here', 'Mempa abhi bhi yahin hai'),
        body: t('Even five minutes counts.', 'Paanch minute bhi kaafi hain.'),
        tag: 'mempa-missed-call',
      });
    }, 5 * 60_000);
    return () => window.clearTimeout(timer);
  }, [ringingBookId, uiLang]);

  // ---- The call log ----
  const noteCall = (entry: CallLogEntry) => setState((prev) => ({ ...prev, callLog: logCall(prev.callLog, entry) }));
  const ringIdRef = useRef('');
  const noteRing = (book: Book, outcome: CallLogEntry['outcome']) =>
    noteCall({ id: ringIdRef.current || `ring-${Date.now()}`, at: new Date().toISOString(), where: 'screen', bookId: book.id, title: book.title, outcome });
  const isFirstTry = tryOut === 'ring';
  useEffect(() => {
    ringIdRef.current = ringingBookId ? `ring-${Date.now()}` : '';
    const book = state.books.find((b) => b.id === ringingBookId);
    // Missed until they answer. The demo's first ring counts only once it is answered.
    if (book && isLibraryReady && sessionUserId && !isFirstTry) noteRing(book, 'missed');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringingBookId, isLibraryReady, sessionUserId]);
  const rangCallId = call?.rang ? call.id : '';
  useEffect(() => {
    if (!rangCallId) return;
    return () => setState((prev) => ({ ...prev, callLog: endCall(prev.callLog, new Date().toISOString()) }));
  }, [rangCallId]);
  const lastPhoneCall = phoneCall.status?.saved;
  useEffect(() => {
    const { lastAt, lastStatus, lastReply } = lastPhoneCall || {};
    if (!isLibraryReady || !lastAt || !['connected', 'no_answer', 'busy'].includes(lastStatus || '')) return;
    const id = `phone-${lastAt}`;
    const outcome = lastStatus !== 'connected' ? 'missed' : lastReply === 'yes' || lastReply === 'later' || lastReply === 'no' ? lastReply : 'answered';
    setState((prev) => {
      const known = prev.callLog?.find((c) => c.id === id);
      if (known ? known.outcome === outcome : Boolean(prev.callLogClearedAt && lastAt <= prev.callLogClearedAt)) return prev;
      const book = prev.books.find((b) => b.id === lastPhoneCall?.bookId);
      const title = book?.title || lastPhoneCall?.book || 'Mempa';
      return { ...prev, callLog: logCall(prev.callLog, known ? { ...known, outcome } : { id, at: lastAt, where: 'phone', bookId: book?.id || '', title, outcome }) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastPhoneCall?.lastAt, lastPhoneCall?.lastStatus, lastPhoneCall?.lastReply, isLibraryReady]);

  const isTryDone = Boolean(call?.isTry && call.phase === 'done');
  useEffect(() => {
    if (!isTryDone) return;
    setHasTried(true);
    try {
      window.localStorage.setItem(TRIED_KEY, '1');
    } catch {
      // Private mode: Today offers the call once more.
    }
  }, [isTryDone]);
  const canTry = isSarvamDemoUser && state.books.some((b) => b.id === DEMO_BOOK_ID);
  const hasOwnBooks = state.books.some((b) => !b.archived && b.id !== DEMO_BOOK_ID);
  const hasHadSitting = guidedSessions.length > 0 || (isSarvamDemoUser && hasTried);
  // Someone new sees one next step. The full page comes once they have been through them.
  const todayStep = !hasHadSitting ? 'call' : !hasOwnBooks ? 'own' : !dailyCall.enabled ? 'time' : null;

  const ringingBook = state.books.find((b) => b.id === ringingBookId) || null;
  // Signing in swaps the library, so ring again with a book that is really there.
  useEffect(() => {
    if (!ringingBookId || ringingBook) return;
    setRingingBookId(null);
    setJoinRequested(true);
  }, [ringingBookId, ringingBook]);
  /** What the agent needs to know to sound like it was on the last call too. */
  /** The guided first visit is about one short story. Mempa must not drift to another book. */
  const isTrying = Boolean(call?.isTry && call.phase !== 'done');
  const getCallContext = () => {
    const title = (id: string) => state.books.find((b) => b.id === id)?.title.slice(0, 70) || 'a book';
    const sittings = guidedSessions
      .slice(0, 3)
      .map((g) => `${g.localDate}: "${title(g.bookId)}", ${Math.round(g.readMinutes)} min, ${g.outcome === 'stopped' ? 'stopped early' : 'finished'}`)
      .join('; ');
    const target = activeSession ? activeSession.plannedMinutes + activeSession.extraMinutes : 0;
    const read = Math.floor(sessionSecondsRef.current / 60);
    const now = call && call.phase !== 'chat'
      ? `ON A CALL (${call.rang ? 'you rang them' : 'they started it'}). Part: ${call.phase}. Book: "${title(call.bookId)}".` +
        (isTrying ? ` This is their first visit, trying Mempa with this one short story. Talk only about this story. Never suggest, open or offer to add another book now. If they ask for one, say they can add their own books right after this story.${call.phase === 'opening' ? ' You asked if they are ready to start: help them, then ask that again.' : ''}` : '') +
        (activeSession ? ` Read ${read} of ${target} minutes${read >= target ? ', time is up' : ''}.` : '') +
        (call.phase === 'recall' && call.question
          ? ` You are waiting for their answer to: "${call.question.slice(0, 180)}". They asked for something else first: do it, or explain it in one short sentence, without giving away the answer. End by asking that same question again.`
          : '')
      : 'NOT ON A CALL.';
    return `${now} Daily call: ${dailyCall.enabled ? `on at ${callTimes.join(', ')}` : 'off'}. Phone: ${phoneCall.status?.saved?.daily ? 'rings daily' : phoneCall.status?.canSave && !hasDeclinedCalls() ? 'number needed' : 'not used'}. Last sittings: ${sittings || 'none yet'}.`;
  };

  const pace = exam ? examPace({ exam, books: syllabus, settings: planner, minutes: dayMinutes, minutesReadToday }) : null;
  /** So that Mempa talks about the same exam the reader sees */
  const describeExam = (): string[] => {
    if (!exam || !pace || pace.state === 'over') return [];
    const read = syllabusChapters.filter((c) => c.isRead).length;
    const revise = syllabusChapters.filter((c) => c.state === 'weak' || c.state === 'due').slice(0, 4).map((c) => `"${c.chapter.title.slice(0, 40)}"`);
    return [
      `EXAM: "${exam.name}" on ${exam.date}, ${pace.daysLeft} days left. ${read} of ${syllabusChapters.length} chapters read.` +
        (pace.finishOn ? ` At this pace the reading ends on ${pace.finishOn}.` : pace.state === 'late' ? ' At this pace it will not all be read in time.' : '') +
        (pace.minutesNeeded ? ` ${pace.minutesNeeded} minutes a day would fit.` : '') +
        (revise.length ? ` To revise: ${revise.join(', ')}.` : ''),
    ];
  };
  const formatShort = (day: Date) => new Intl.DateTimeFormat(localeOf(uiLang), { day: 'numeric', month: 'short' }).format(day);
  const examCard = {
    exam,
    pace: pace!,
    chapters: syllabusChapters,
    formatDay: (date: string) => formatShort(fromKey(date)),
    onChange: () => setExamOpen(true),
    onMinutes: (minutesPerDay: number) => savePlanner((prev) => ({ ...prev, minutesPerDay })),
    onAdd: () => setAddBookState({ open: true, mode: 'pdf' as const, targetBookId: 'new' }),
  };
  const openChapters = () => {
    setPlanSpan('chapters');
    setActiveTab('plan');
  };

  const hiddenAgentSignals = computeHiddenAgentSignals({
    books: state.books,
    commitments: state.readingCommitments || [],
    checkIns: state.accountabilityCheckIns || [],
    dailyGoalMinutes: state.goal.dailyGoalMinutes,
  });

  const voiceCompanion = useMempaVoiceCompanion({
    // It cannot offer to open a book it does not know about.
    books: isTrying && call ? state.books.filter((b) => b.id === call.bookId) : state.books,
    collections,
    recalls: state.recalls,
    commitments: state.readingCommitments || [],
    readingSessions: state.readingSessions || [],
    checkIns: state.accountabilityCheckIns || [],
    structuredMemories: state.structuredMemories || [],
    personalizationProfile: {
      priorities: personalizationSnapshot.priorities.map((p) => p.content),
      patterns: [
        ...personalizationSnapshot.observedPatterns.map((o) => `${o.label}: ${o.detail}`),
        ...personalizationSnapshot.patterns.map((p) => p.content),
      ],
      workingStyles: personalizationSnapshot.workingStyles.map((w) => w.content),
    },
    hiddenSignals: hiddenAgentSignals,
    derivedInsights: state.derivedInsights || [],
    livingThemeSyntheses: state.livingThemeSyntheses || {},
    userMemories: state.userMemories || [],
    personalizationEnabled,
    languagePreferences: state.languagePreferences,
    currentSurface: currentVoiceSurface,
    currentActiveBook: activeTab === 'reader' ? activeBook || null : null,
    agentPreferences: {
      dailyGoalMinutes: state.goal.dailyGoalMinutes,
      minutesToday: state.gamification.dailyQuests.minutesLogged,
      daysReadThisWeek,
      skippedToday: weeklyRhythm.skippedToday,
      appTheme,
      nextSession: activeSession
        ? `"A little more" adds ${getExtraStep(activeSession.plannedMinutes)} minutes to this sitting.`
        : callBook ? `${getPlan(callBook).minutes} minutes. ${getPlan(callBook).reason[0]}` : undefined,
      sessionInProgress: Boolean(activeSession),
      getCallContext,
      pageLook: describeLook(state.preferences?.fontSize || 'M', state.preferences?.theme || 'paper', isFull),
      replyInstead: (tools) =>
        !isTrying || !tools.some((x) => NOT_WHILE_TRYING.includes(x))
          ? undefined
          : call?.phase === 'opening'
            ? callLine('You can add your own books right after this short story. Shall we start it?', 'इस छोटी कहानी के बाद आप अपनी किताबें जोड़ सकते हैं। शुरू करें?', call.lang)
            : callLine('You can add your own books right after this short story.', 'इस छोटी कहानी के बाद आप अपनी किताबें जोड़ सकते हैं।', call?.lang || 'en'),
      todayPick: isTrying ? undefined : describePick(todayPick),
      weekPlan: isTrying ? undefined : [...describeExam(), ...readingPlan.days
        .slice(0, 7)
        .map((d) => `${d.date} ${fromKey(d.date).toLocaleDateString('en-IN', { weekday: 'short' })}: ${d.isOff ? 'day off' : d.isDone ? 'done' : d.items.map((x) => `"${x.book.title.slice(0, 50)}" ${x.minutes} min${x.finishes ? ', finishes it' : ''}`).join(' + ') || 'nothing left'}`)]
        .concat(state.books.filter((b) => b.id === planner.top && !b.finished && !b.archived).map((b) => `TOP PRIORITY: "${b.title.slice(0, 50)}" (bookId="${b.id}")`))
        .concat(
          (planner.putOff || [])
            .filter((p) => p.times >= PUT_OFF_LIMIT)
            .flatMap((p) => state.books.filter((b) => b.id === p.bookId && !b.finished).map((b) => `PUT OFF ${p.times} TIMES: "${b.title.slice(0, 50)}" (bookId="${b.id}")`)),
        )
        .join('\n'),
      nextPick: callBook && !isTrying ? describePick(getPick(callBook.id)) : undefined,
    },
    turns: activeVoiceTurns,
    pastSessions: pastVoiceSessionsContext,
    onAppendTurns: handleAppendVoiceTurns,
    onVoiceMinimize: () => undefined,
    onReplySpoken: () => {
      const after = afterReplyRef.current;
      afterReplyRef.current = null;
      after?.();
    },
    conversationRef,
    answerPauseMs: call?.phase === 'recall' ? 2400 : 1600,
    keepMicOpen,
    listenTimeoutMs: call?.phase === 'opening' ? 9_000 : 25_000,
    onExecuteToolCalls: (calls, focusBook, recentUserText, modality) => {
      const allowed = isTrying && call
        ? calls
            .filter((c) => !NOT_WHILE_TRYING.includes(c.tool))
            .map((c) => (c.tool === 'start_reading_session' ? { ...c, args: { ...c.args, bookId: call.bookId } } : c))
        : calls;
      const receipts = executeVoiceAgentTools(allowed, {
        books: state.books,
        collections,
        commitments: state.readingCommitments || [],
        memories: state.structuredMemories || [],
        currentSurface: currentVoiceSurface,
        focusBook,
        recentUserText,
        maxMinutesADay: isExamAhead ? MAX_STUDY_DAY : undefined,
        getPlanDefaults: (book) => {
          const d = computeSmartCommitmentDefaults({
            book,
            profile: personalizationSnapshot,
            readingSessions: state.readingSessions || [],
            commitments: state.readingCommitments || [],
            goal: state.goal,
          });
          return { minutes: d.targetMinutes, timeWindow: d.preferredTimeWindow };
        },
        onSkipBook: (bookId, reason) => {
          const next = getPick(bookId).book;
          handleSkipBook(bookId, reason);
          // Mid-call, the next book opens right away, so "yes" means that one.
          if (call?.bookId === bookId && activeSession && next) mempaCall.switchBook(next.id);
        },
        onPlanReading: (change) => {
          if (change.action === 'minutes') savePlanner((prev) => ({ ...prev, minutesPerDay: change.minutes }));
          else if (change.action === 'days_off') savePlanner((prev) => ({ ...prev, daysOff: change.daysOff }));
          else if (change.action === 'answer') answerPutOff(change.bookId, change.answer);
          else if (change.action === 'top') setTopPriority(change.bookId);
          else if (change.action === 'finish') setFinishBy([change.bookId], groupGoals(planParams(), readingPlan).find((w) => w.span === change.span)!.by);
          else planBook(change.bookId, change.date);
        },
        onAddBook: (title) => {
          // Once Mempa has said so, or the window would cover its words.
          afterReplyRef.current = () => {
            mempaCall.hangUp();
            if (title) setNamedBook(title);
            else setWelcomeOpen(true);
          };
        },
        onStartReadingSession: (bookId, minutes) => mempaCall.startOrExtend(bookId, minutes, modality === 'voice'),
        onScheduleCall: (inMinutes) => {
          // Hang up only after Mempa has said so.
          afterReplyRef.current = () => {
            if (call) mempaCall.hangUp();
            scheduleCall(inMinutes);
          };
        },
        onEndCall: () => {
          afterReplyRef.current = () => mempaCall.hangUp();
        },
        onStartRecall: (bookId) => {
          // After this turn's state has settled, so the question is the next thing said.
          window.setTimeout(() => {
            if (activeSession?.bookId === bookId) mempaCall.finishReading({ always: true });
            else mempaCall.beginRecall(bookId, { voice: modality === 'voice', chapterId: reviews.find((r) => r.isDue && r.book.id === bookId)?.chapter.id });
          }, 0);
        },
        onOpenBook: (bookId, autoListen, jump) => {
          handleOpenBook(bookId, Boolean(autoListen), jump);
          if (jump?.pageNumber) {
            handleJumpToPage(bookId, jump.pageNumber);
          }
        },
        onJumpToPage: (bookId, pageNumber) => handleJumpToPage(bookId, pageNumber),
        onSelectChapter: (bookId, chapterId) => handleSelectChapter(bookId, chapterId),
        onNavigateTab: (tab) => {
          if (tab === 'talk') {
            openMempa();
            return;
          }
          setActiveTab(tab);
        },
        onControlVoiceAgent: (action) => {
          if (action === 'new_session') {
            handleStartNewVoiceSession();
            openMempa();
            enqueueNotice('Started a fresh chat session', 'Mempa still remembers your past sessions');
          } else {
            afterReplyRef.current = () => mempaCall.hangUp();
          }
        },
        onCreateBookCheckpoints: (bookId, numCheckpoints, minutesPerCheckpoint) =>
          handleCreateBookCheckpoints(bookId, numCheckpoints, minutesPerCheckpoint),
        onSplitBookIntoSections: (bookId, numParts, minutesPerPart, mode) =>
          handleSplitBookIntoParts(bookId, numParts, minutesPerPart, mode),
        onSaveCommitment: (bookId, draft) => {
          const existing = getActiveCommitmentForBook(state.readingCommitments, bookId);
          const book = state.books.find((b) => b.id === bookId);
          const estimatedSessions = Math.max(
            1,
            Math.ceil((book?.minutesLeft || 60) / Math.max(5, draft.targetMinutesPerSession)),
          );
          handleSaveCommitment(
            {
              bookId,
              scopeType: 'whole_item',
              scopeLabel: 'Whole item',
              targetMinutesPerSession: draft.targetMinutesPerSession,
              cadence: draft.cadence,
              targetDate: draft.targetDate ?? null,
              preferredTimeWindow: draft.preferredTimeWindow,
              estimatedSessions,
              obstacle: draft.obstacle,
              checkInEnabled: true,
              status: 'active',
            },
            existing?.id,
          );
        },
        onUpdateCommitmentStatus: (commitmentId, status, patch) => {
          const now = new Date().toISOString();
          setState((prev) => ({
            ...prev,
            readingCommitments: (prev.readingCommitments || []).map((c) => {
              if (c.id !== commitmentId) return c;
              const targetMoved = patch?.targetDate !== undefined;
              const movedPatch = targetMoved
                ? withLoggedTargetMove(c, patch?.targetDate ?? null, 'voice', now, true)
                : {};
              return {
                ...c,
                status,
                ...(patch?.targetDate !== undefined ? { targetDate: patch.targetDate } : {}),
                ...(patch?.targetMinutesPerSession !== undefined
                  ? { targetMinutesPerSession: patch.targetMinutesPerSession }
                  : {}),
                ...movedPatch,
                updatedAt: now,
              };
            }),
          }));
        },
        onSetBookStatus: (bookId, status) => {
          if (status === 'archived') handleUpdateBookMeta(bookId, { archived: true, planned: false });
          else if (status === 'finished') handleMarkBookAsRead(bookId);
          else if (status === 'planned')
            handleUpdateBookMeta(bookId, { archived: false, finished: false, planned: true });
          else if (status === 'to_read')
            handleUpdateBookMeta(bookId, { archived: false, finished: false, planned: false, progressPct: 0 });
          else {
            const b = state.books.find((x) => x.id === bookId);
            handleUpdateBookMeta(bookId, {
              archived: false,
              finished: false,
              planned: false,
              progressPct: b && b.progressPct > 0 && b.progressPct < 100 ? b.progressPct : 10,
            });
          }
        },
        onCreateCollection: (name, parentId) => handleCreateCollection(name, parentId ?? null),
        onRenameCollection: handleRenameCollection,
        onAssignBookCollection: (bookId, collectionId, remove) => {
          const book = state.books.find((b) => b.id === bookId);
          if (!book) return;
          const has = getBookCollectionIds(book).includes(collectionId);
          if (remove && has) handleToggleBookCollection(bookId, collectionId);
          else if (!remove && !has) handleToggleBookCollection(bookId, collectionId);
        },
        onSaveNote: (bookId, text, blockId) => {
          const b = state.books.find((x) => x.id === bookId);
          handleAddNote(bookId, blockId || b?.lastBlockId || 'voice-note', text, {
            chapterOrSection: b?.chapterTitle,
            pageNumber: b?.lastPdfPage || b?.currentPage,
          });
        },
        onSaveHighlight: (bookId, text, color = 'amber') => {
          const b = state.books.find((x) => x.id === bookId);
          // Additive highlight — never accidentally remove an already-highlighted passage
          if (b && b.highlights.includes(text)) return;
          handleToggleHighlight(bookId, text, color);
        },
        onRemoveHighlight: (bookId, opts) => {
          const targetBook = state.books.find((x) => x.id === bookId);
          if (!targetBook) return 0;
          const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u0D7F]+/g, ' ').trim();
          const existingHighlights = targetBook.highlights || [];
          const existingPdfHighlights = targetBook.pdfHighlights || [];

          let nextHighlights = [...existingHighlights];
          let nextPdfHighlights = [...existingPdfHighlights];

          if (opts.clearAll && !opts.pageNumber) {
            nextHighlights = [];
            nextPdfHighlights = [];
          } else if (opts.pageNumber && (!opts.quotes || opts.quotes.length === 0)) {
            const pageRe = new RegExp(`(?:-p|page-)${opts.pageNumber}(?:\\.\\d+)?$`, 'i');
            const pageText = norm(
              [...(targetBook.chapters || []).flatMap((c) => c.blocks || []), ...(targetBook.blocks || [])]
                .filter((blk) => pageRe.test(blk.id))
                .map((blk) => blk.text)
                .join(' '),
            );
            const removedPdfTexts = new Set(
              existingPdfHighlights
                .filter((ph) => ph.pageNumber === opts.pageNumber)
                .map((ph) => norm(ph.text)),
            );
            nextPdfHighlights = existingPdfHighlights.filter((ph) => ph.pageNumber !== opts.pageNumber);
            nextHighlights = existingHighlights.filter((h) => {
              const hn = norm(h);
              if (removedPdfTexts.has(hn)) return false;
              if (pageText && hn.length >= 8 && pageText.includes(hn)) return false;
              return true;
            });
          } else if (opts.quotes && opts.quotes.length > 0) {
            const qNorms = opts.quotes.map(norm).filter((q) => q.length >= 3);
            const matchesAny = (candidate: string) => {
              const cn = norm(candidate);
              return qNorms.some((q) => cn.includes(q) || q.includes(cn));
            };
            nextHighlights = existingHighlights.filter((h) => !matchesAny(h));
            nextPdfHighlights = existingPdfHighlights.filter((ph) => !matchesAny(ph.text));
          }

          const removedCount =
            Math.max(
              existingHighlights.length - nextHighlights.length,
              existingPdfHighlights.length - nextPdfHighlights.length,
            );
          setState((prev) => ({
            ...prev,
            books: prev.books.map((b) => {
              if (b.id !== bookId) return b;
              const nextColors = { ...(b.highlightColors || {}) };
              for (const key of Object.keys(nextColors)) {
                if (!nextHighlights.includes(key)) delete nextColors[key];
              }
              return {
                ...b,
                highlights: nextHighlights,
                highlightColors: nextColors,
                pdfHighlights: nextPdfHighlights,
              };
            }),
          }));
          return removedCount;
        },
        onToggleBookmark: (bookId, bookmark) => handleToggleBookmark(bookId, bookmark),
        onAddMemory: handleAddStructuredMemory,
        onAddDerivedInsight: handleAddDerivedInsight,
        onManageMemoryTheme: ({ action, theme, targetTheme, note }) => {
          if (action === 'rename' && targetTheme) {
            handleRenameTheme(theme, targetTheme);
            return `Renamed theme → ${targetTheme}`;
          }
          if (action === 'merge' && targetTheme) {
            handleMergeThemes(theme, targetTheme);
            return `Merged into ${targetTheme}`;
          }
          if (action === 'delete') {
            handleDeleteTheme(theme);
            return `Removed theme ${theme}`;
          }
          handleReviewTheme(theme, note);
          return `Reviewed theme ${theme}`;
        },
        onUpdateMemory: handleUpdateStructuredMemory,
        onDeleteMemory: handleDeleteStructuredMemory,
        onLogReadingProgress: (bookId, patch) => {
          if (patch.minutesRead) handleLogReadingMinutes(patch.minutesRead);
          const b = state.books.find((x) => x.id === bookId);
          const totalP = b?.pdfPageCount || b?.totalPages || 0;
          if (patch.currentPage !== undefined) {
            if (totalP > 0 && patch.currentPage < totalP) {
              handleSetActualProgress(bookId, {
                progressPct: Math.min(99, Math.round((patch.currentPage / totalP) * 100)),
                pageNumber: patch.currentPage,
              });
            } else {
              handleUpdatePhysicalProgress(bookId, patch.currentPage);
            }
          } else if (patch.progressPct !== undefined) {
            if (patch.progressPct >= 100) {
              handleMarkBookAsRead(bookId);
            } else {
              handleSetActualProgress(bookId, { progressPct: patch.progressPct });
            }
          }
        },
        onAdjustReader: ({ textSize, pageColour, listen, fullScreen }) => {
          if (fullScreen !== undefined) setFullScreen(fullScreen);
          const isZoomed = textSize ? zoomOpenPdf(textSize) : false;
          setState((prev) => {
            const now = { theme: 'paper' as const, fontSize: 'M' as const, appTheme: 'daylight' as const, ...prev.preferences };
            return {
              ...prev,
              preferences: { ...now, ...(pageColour ? { theme: pageColour } : {}), ...(textSize && !isZoomed ? { fontSize: nextTextSize(now.fontSize, textSize) } : {}) },
            };
          });
          // Once Mempa has finished its own sentence.
          if (listen) afterReplyRef.current = startListening;
        },
        onUpdatePreferences: (patch) => {
          if (patch.dailyGoalMinutes !== undefined) {
            handleSaveGoal({ dailyGoalMinutes: patch.dailyGoalMinutes });
          }
          if (patch.languageCode) {
            handleSaveLanguagePreferences({
              preferredExplanationLanguage: patch.languageCode,
              preferredAudioLanguage: patch.languageCode,
            });
          }
          if (patch.appTheme) {
            handleUpdatePreferences({ appTheme: patch.appTheme });
          }
          if (patch.skipToday !== undefined && patch.skipToday !== weeklyRhythm.skippedToday) {
            handleToggleSkipToday();
          }
          if (patch.reminderFrequency) {
            handleSaveCoachPreferences({ reminderFrequency: patch.reminderFrequency });
          }
          if (patch.remindersEnabled !== undefined || patch.reminderTime || patch.reminderTimes) {
            handleSetDailyCall({
              enabled: patch.remindersEnabled ?? true,
              times: patch.reminderTimes || (patch.reminderTime ? withTime(dailyCall.enabled ? callTimes : [], patch.reminderTime) : callTimes),
            });
            const phone = phoneCall.status;
            if (patch.remindersEnabled !== false && phone?.canSave && !phone.saved?.daily && !hasDeclinedCalls() && callBook) {
              // A number is safer typed than spoken.
              const bookId = callBook.id;
              afterReplyRef.current = () => {
                if (!activeSession) mempaCall.hangUp();
                setReadyBookId(bookId);
              };
            }
          }
        },
      });
      if (receipts.length > 0) {
        enqueueNotice(receipts[0].label, receipts[0].detail);
      }
      return receipts;
    },
  });

  const mempaCall = useMempaCall({
    call,
    setCall,
    conversationRef,
    hasSession: Boolean(activeSession),
    sessionSeconds: () => sessionSecondsRef.current,
    sessionTargetSeconds: () => (activeSession ? (activeSession.plannedMinutes + activeSession.extraMinutes) * 60 : 0),
    books: state.books,
    recalls: state.recalls,
    sessions: guidedSessions,
    turns: activeVoiceTurns,
    userMemories: personalizationEnabled ? state.userMemories || [] : [],
    languagePreferences: state.languagePreferences,
    dailyCall,
    extraStep: () => getExtraStep(activeSession?.plannedMinutes || 0),
    endSession: endActiveSession,
    extendSession,
    setPlannedMinutes: (minutes) => setActiveSession((s) => s && { ...s, plannedMinutes: minutes, extraMinutes: 0 }),
    beginSitting,
    setDailyCall: handleSetDailyCall,
    scheduleCall,
    onSaveRecall: (session) => {
      handleSaveRecallSession(session, 'chapter_recall');
      triggerBackgroundMemoryAutoLearn(session);
    },
    onMissedRecall: ({ bookId, chapterTitle, question, answer, isSpoken, missed }) =>
      addReview({ bookId, chapterOrSection: chapterTitle, promptQuestion: question, userResponse: answer, inputModality: isSpoken ? 'voice' : 'text', missedNuance: missed, passed: false, intervalAfterDays: 1 }),
    lastReview,
    fitGap: (days) => gapBeforeExam(days, new Date(), examDate),
    onSaveNote: (bookId, question, answer, chapterTitle) =>
      handleAddNote(bookId, 'reflection-journal', `Q: ${question}\n${answer}`, { chapterOrSection: chapterTitle }),
    onSaveQuestions: handleSaveIntelligentQuestions,
    voice: voiceCompanion,
  });
  /** Mempa has one panel. These open it, or join the call already in it. */
  const openMempa = (bookId = '', voice = false) => mempaCall.chat(bookId, voice);
  const talkToMempa = (context: { surface: VoiceCompanionSurface; focusBook: Book | null }) => {
    openMempa(context.focusBook?.id, true);
    void voiceCompanion.startListening(context);
  };
  const { setAudioOutputEnabled } = voiceCompanion;
  const isTypedChat = call?.phase === 'chat' && !call.voice;
  // Someone typing in silence should not be answered out loud.
  useEffect(() => setAudioOutputEnabled(!isTypedChat), [isTypedChat, setAudioOutputEnabled]);
  // A chat left open does not keep the mic on.
  useEffect(() => {
    if (call?.phase !== 'chat' || !voiceCompanion.alwaysOnActive || voiceCompanion.voiceState === 'speaking' || voiceCompanion.voiceState === 'thinking') return;
    const timer = window.setTimeout(() => void voiceCompanion.stopAlwaysOn(), 45_000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call?.phase, voiceCompanion.alwaysOnActive, voiceCompanion.voiceState, voiceCompanion.vadSpeechActive]);
  const callPanelBook = call ? state.books.find((b) => b.id === call.bookId) || null : null;
  const callVoiceContext = {
    surface: currentVoiceSurface,
    focusBook: callPanelBook || (activeTab === 'reader' ? activeBook || null : null),
    selectedPassage: voiceSelectedPassage || undefined,
  };

  // Mempa sometimes speaks first in the reader. Its words need somewhere to appear.
  useEffect(() => {
    if (activeTab === 'reader' && !call && voiceCompanion.voiceState === 'speaking') openMempa(activeBook?.id, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, call, voiceCompanion.voiceState]);

  const handleSignOut = async () => {
    // Nothing from this visit should still be going on when someone comes back.
    mempaCall.hangUp();
    await voiceCompanion.stopAlwaysOn();
    await signOutAuth();
    setAuthSession((prev) => ({ ...prev, authenticated: false, user: null }));
  };

  if (cannotOpen && authSession.authenticated && !isLibraryReady) {
    return (
      <main className="cannot-open" role="alert">
        <h1>{t('Mempa could not open your library', 'Mempa aapki library nahi khol paayi')}</h1>
        <p>{t('It is safe in your account. Check your connection and try again.', 'Woh aapke account mein safe hai. Connection dekh kar phir koshish karo.')}</p>
        <div>
          <button type="button" className="btn btn-primary" onClick={() => setOpenTry((n) => n + 1)}>{t('Try again', 'Phir koshish karo')}</button>
          <button type="button" className="recall-link" onClick={() => void handleSignOut()}>{t('Sign out', 'Sign out')}</button>
        </div>
      </main>
    );
  }

  if (authLoading || (authSession.authenticated && !isLibraryReady)) {
    return (
      <div className="mempa-view-loading" role="status" aria-live="polite" style={{ marginBlockStart: '4rem' }}>
        <span className="mempa-coral-dot" aria-hidden="true" />
        <span>Opening Mempa…</span>
      </div>
    );
  }

  if (!authSession.authenticated) {
    return (
      <LandingPageView
        googleClientId={authSession.googleClientId}
        configured={authSession.configured}
        guestOpen={authSession.guestOpen === true}
        onSignedIn={(user) => {
          askedToTryRef.current = user.provider !== 'google';
          setAuthSession((prev) => ({ ...prev, authenticated: true, user }));
          const wish = takeWish();
          setLandingWish(wish);
        }}
      />
    );
  }

  return (
    <div className="app-shell-v2">
      <a href="#main-content" className="skip-to-main">
        Skip to main content
      </a>
      {activeTab !== 'reader' && (
        <PrimaryNavShell
          activeTab={activeTab}
          languagePreferences={state.languagePreferences}
          dueCount={dueCount}
          appTheme={appTheme}
          authUser={authSession.user}
          onSignOut={() => void handleSignOut()}
          onSelectTab={(tab) => {
            if (tab === 'talk') {
              openMempa();
              return;
            }
            setActiveTab(tab);
          }}
          onChangePreferredLanguage={(code) =>
            setState((prev) => ({
              ...prev,
              languagePreferences: {
                ...(prev.languagePreferences || {
                  preferredExplanationLanguage: 'en-IN',
                  preferredExplanationStyle: 'code-mixed',
                  preferredAudioLanguage: 'en-IN',
                  preferredTtsSpeaker: MEMPA_VOICE,
                }),
                preferredExplanationLanguage: code,
              },
            }))
          }
          onOpenAddBook={(mode) => setAddBookState({ open: true, mode, targetBookId: 'new' })}
          onToggleAppTheme={handleToggleAppTheme}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenQuickTour={() => setWelcomeOpen(true)}
        />
      )}

      <div className="main-area">
        {tryOut === 'on' && call?.isTry && (
          <TryGuide
            key={call.id}
            call={call}
            turns={activeVoiceTurns}
            isBusy={voiceCompanion.voiceState === 'thinking'}
            googleClientId={authSession.googleClientId}
            camera={tryCamera}
            onTestCamera={mempaCall.testCamera}
            onAsk={(question) => void voiceCompanion.sendTextTurn(question, 'text', callVoiceContext)}
            onRemember={mempaCall.next}
            onEnd={mempaCall.endTry}
            onAddOwn={() => {
              mempaCall.hangUp();
              setActiveTab('today');
              setAddBookState({ open: true, mode: 'pdf', targetBookId: 'new' });
            }}
            onSignedIn={(user) => {
              mempaCall.hangUp();
              setAuthSession((prev) => ({ ...prev, authenticated: true, user }));
            }}
            onLeave={() => {
              mempaCall.hangUp();
              setActiveTab('today');
            }}
            onExit={() => void handleSignOut()}
          />
        )}
        {storageWarning && (
          <div
            role="alert"
            style={{
              margin: '0.75rem 1.5rem 0',
              padding: '0.65rem 0.9rem',
              borderRadius: '10px',
              background: '#fbf1d6',
              border: '1px solid #e2c67c',
              color: '#5a3a0e',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <AlertTriangle size={15} /> {storageWarning}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Dismiss storage warning"
              onClick={() => setStorageWarning(null)}
            >
              <X size={14} />
            </button>
          </div>
        )}

        <main id="main-content">
          <Suspense
            fallback={
              <div className="mempa-view-loading" role="status" aria-live="polite">
                <span className="mempa-coral-dot" aria-hidden="true" />
                <span>Preparing your reading space…</span>
              </div>
            }
          >
          {activeTab === 'today' && (
            <TodayView
              userName={authSession.user?.name}
              goal={state.goal}
              coachPreferences={coachPreferences}
              languagePreferences={state.languagePreferences}
              dailyLog={state.dailyLog || {}}
              readingSessions={state.readingSessions || []}
              minutesToday={state.gamification.dailyQuests.minutesLogged}
              recallsToday={state.gamification.dailyQuests.recallsPassed}
              isSampleShelf={Boolean(state.isSampleShelf)}
              books={state.books}
              readingCommitments={state.readingCommitments || []}
              recalls={state.recalls}
              userMemories={personalizationEnabled ? state.userMemories || [] : []}
              personalizationProfile={personalizationEnabled ? personalizationSnapshot : undefined}
              weeklyReflections={state.weeklyReflections || []}
              onSaveWeeklyReflection={handleSaveWeeklyReflection}
              pick={todayPick}
              exam={{ ...examCard, onOpenChapters: openChapters }}
              reviews={reviews}
              onSelfCheck={handleSelfCheck}
              minutesPlanned={isExamAhead ? planner.minutesPerDay : null}
              nextUp={(() => {
                const day = readingPlan.days.slice(1).find((d) => d.items.length > 0);
                return day ? { title: day.items[0].book.title, day: describeDay(day.date), isTomorrow: day === readingPlan.days[1] } : null;
              })()}
              onOpenPlan={() => setActiveTab('plan')}
              lateBook={readingPlan.late[0]?.book || null}
              step={todayStep}
              onRingMe={() => {
                if (canTry && todayStep === 'call') startTry();
                else setRingingBookId(callBook?.id || null);
              }}
              onSkipBook={setSkipBookId}
              getPlan={getPlan}
              guidedSessions={guidedSessions}
              callLog={state.callLog || []}
              conversations={voiceChatSessions}
              onClearCallLog={() => setState((prev) => ({ ...prev, callLog: [], callLogClearedAt: new Date().toISOString() }))}
              onStartSession={(bookId, minutes) => mempaCall.start(bookId, minutes)}
              dailyCall={{ ...dailyCall, phone: phoneCall }}
              onOpenBook={handleOpenBook}
              onSplitBookIntoParts={handleSplitBookIntoParts}
              onOpenLibrary={() => setActiveTab('library')}
              onOpenTalk={() => openMempa()}
              voiceState={voiceCompanion.voiceState}
              alwaysOnActive={voiceCompanion.alwaysOnActive}
              micMuted={voiceCompanion.micMuted}
              voiceError={voiceCompanion.errorMsg}
              canRetryVoice={voiceCompanion.canRetry}
              recentVoiceTurns={activeVoiceTurns.slice(-2)}
              onStartVoice={() =>
                void voiceCompanion.startListening({
                  surface: 'today',
                  focusBook: activeBook || null,
                })
              }
              onStopVoice={(focusBook) =>
                void voiceCompanion.stopListeningAndSend({ surface: 'today', focusBook })
              }
              onSleepVoice={() => void voiceCompanion.stopAlwaysOn()}
              onSendVoiceText={(text, focusBook) =>
                void voiceCompanion.sendTextTurn(text, 'text', { surface: 'today', focusBook })
              }
              onInterruptVoice={() => void voiceCompanion.interrupt()}
              onRetryVoice={() => void voiceCompanion.retryLastTurn()}
              onStartRecall={(b, chapterId) => mempaCall.beginRecall(b.id, { chapterId, voice: true })}
              onSnoozeRecall={handleSnoozeRecall}
              onOpenReviewMore={handleOpenReviewMore}
              onOpenAssistantForBook={handleOpenAssistantForBook}
              onUpdateGoalMinutes={(minutes) => handleSaveGoal({ dailyGoalMinutes: minutes })}
              onToggleSkipToday={handleToggleSkipToday}
              onUpdateCuriosityHook={handleUpdateCuriosityHook}
              onOpenAddBook={(mode = 'pdf') => setAddBookState({ open: true, mode, targetBookId: 'new' })}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenPersonalize={() => setOnboardingModal({ open: true, mode: 'personalize' })}
              onStartBlankShelf={handleStartBlankShelf}
              onDismissSampleBanner={handleDismissSampleBanner}
            />
          )}

          {activeTab === 'plan' && (
            <PlannerView
              exam={exam ? <ExamCard {...examCard} exam={exam} /> : <ExamInvite onOpen={() => setExamOpen(true)} />}
              chapters={
                exam ? (
                  <ChapterList
                    chapters={syllabusChapters}
                    formatDay={formatShort}
                    onOpen={(book, chapterId) => {
                      handleOpenBook(book.id);
                      handleSelectChapter(book.id, chapterId);
                    }}
                    onExplain={(book, chapterId) => mempaCall.beginRecall(book.id, { chapterId, voice: true })}
                    onMark={(bookId, chapterId, isRead) => changeBook(bookId, (b) => markChapter(b, chapterId, isRead))}
                    onSelfCheck={handleSelfCheck}
                    onNameChapters={(bookId, text) => {
                      const book = state.books.find((b) => b.id === bookId);
                      const named = book && withChapterNames(book, text);
                      if (named) changeBook(bookId, (b) => withChapterNames(b, text) || b);
                      return Boolean(named);
                    }}
                    onFindChapters={(book) => void handleFindChapters(book)}
                  />
                ) : null
              }
              span={planSpan}
              onSpan={setPlanSpan}
              maxMinutes={isExamAhead ? MAX_STUDY_DAY : MAX_SESSION * sittingsADay}
              plan={readingPlan}
              weeks={groupGoals(planParams(), readingPlan)}
              books={(() => {
                const best = planParams().ranked;
                const rest = pickParams.books.filter((b) => !b.archived && !b.finished && !best.includes(b));
                return [...best, ...rest].filter((b) => !planner.later.includes(b.id));
              })()}
              minutesThatFit={(ids) => minutesThatFit(planParams(), ids)}
              settings={planner}
              learned={dayMinutes}
              sittings={sittingsADay}
              suggestedDayOff={suggestDayOff(guidedSessions, planner.daysOff)}
              laterBooks={state.books.filter((b) => planner.later.includes(b.id) && !b.archived && !b.finished)}
              whyThis={whyThis}
              onChange={(patch) => savePlanner((prev) => ({ ...prev, ...patch }))}
              onMove={(bookId, date) => planBook(bookId, date, true)}
              onChangeWhy={(from, bookId) => {
                if (from === 'date') return setPlanBookId(bookId);
                setShowKnows(true);
                setActiveTab('memory');
              }}
              onBringBack={(bookId) => savePlanner((prev) => ({ ...prev, later: prev.later.filter((id) => id !== bookId) }))}
              onSetGoal={setFinishBy}
              onSetTop={setTopPriority}
              onPutOnDay={putOnDay}
              onRead={(bookId) => {
                const book = state.books.find((b) => b.id === bookId);
                if (book) mempaCall.start(book.id, getPlan(book).minutes);
              }}
              onAdd={() => setAddBookState({ open: true, mode: 'url', targetBookId: 'new' })}
              onAskMempa={() => openMempa()}
            />
          )}

          {activeTab === 'library' && (
            <BookshelfView
              books={state.books}
              readingCommitments={state.readingCommitments || []}
              recalls={state.recalls}
              assistantThreads={state.assistantThreads || []}
              userMemories={state.userMemories || []}
              personalizationProfile={personalizationEnabled ? personalizationSnapshot : undefined}
              personalizationEnabled={personalizationEnabled}
              collections={collections}
              selectedCollectionId={selectedCollectionId}
              goal={state.goal}
              onOpenCommitment={(book) => setPlanBookId(book.id)}
              onOpenBacklogReset={() => setBacklogResetOpen(true)}
              voiceState={voiceCompanion.voiceState}
              voiceError={voiceCompanion.errorMsg}
              canRetryVoice={voiceCompanion.canRetry}
              onStartVoice={() =>
                void voiceCompanion.startListening({ surface: 'library', focusBook: null })
              }
              onStopVoice={() =>
                void voiceCompanion.stopListeningAndSend({ surface: 'library', focusBook: null })
              }
              onSendVoiceText={(text) =>
                void voiceCompanion.sendTextTurn(text, 'text', { surface: 'library', focusBook: null })
              }
              onInterruptVoice={() => void voiceCompanion.interrupt()}
              onRetryVoice={() => void voiceCompanion.retryLastTurn()}
              onSelectCollection={setSelectedCollectionId}
              onCreateCollection={handleCreateCollection}
              onRenameCollection={handleRenameCollection}
              onMoveCollection={handleMoveCollection}
              onDeleteCollection={handleDeleteCollection}
              onShiftCollection={handleShiftCollection}
              onAddBooksToCollection={handleAddBooksToCollection}
              onOpenTalk={() => talkToMempa({ surface: 'library', focusBook: null })}
              onMoveBookToCollection={handleMoveBookToCollection}
              onToggleBookCollection={handleToggleBookCollection}
              onUpdateBookMeta={handleUpdateBookMeta}
              onUpdateBookTags={handleUpdateBookTags}
              onOpenPersonalize={() => setOnboardingModal({ open: true, mode: 'personalize' })}
              onOpenOrganize={(onlyUnsorted = false) => setOrganizeModal({ open: true, onlyUnsorted })}
              onOpenBook={handleOpenBook}
              onOpenAssistantForBook={handleOpenAssistantForBook}
              onStartRecall={(b) => mempaCall.beginRecall(b.id, { voice: true })}
              onOpenAddBook={(mode = 'physical', targetBookId = 'new') =>
                setAddBookState({ open: true, mode, targetBookId })
              }
              onToggleFinishBook={handleToggleFinishBook}
              onDeleteBook={handleDeleteBook}
            />
          )}

          {activeTab === 'reader' && activeBook && (
            <ReaderView
              book={activeBook}
              allBooks={state.books}
              allRecalls={state.recalls}
              userMemories={state.userMemories || []}
              structuredMemories={state.structuredMemories || []}
              derivedInsights={state.derivedInsights || []}
              livingThemeSyntheses={state.livingThemeSyntheses || {}}
              personalizationEnabled={personalizationEnabled}
              collections={collections}
              bookRecalls={state.recalls.filter((r) => r.bookId === activeBook.id)}
              autoListen={autoListen}
              goal={state.goal}
              preferences={state.preferences || { theme: 'paper', fontSize: 'M' }}
              languagePreferences={
                state.languagePreferences || {
                  preferredExplanationLanguage: 'en-IN',
                  preferredExplanationStyle: 'code-mixed',
                  preferredAudioLanguage: 'en-IN',
                  preferredTtsSpeaker: MEMPA_VOICE,
                }
              }
              onUpdatePreferences={handleUpdatePreferences}
              onChangeVoice={(preferredTtsSpeaker) => handleSaveLanguagePreferences({ preferredTtsSpeaker })}
              onBack={() => setActiveTab(lastDeskTabRef.current)}
              onOpenBook={(id, jump) => handleOpenBook(id, false, jump)}
              jumpTarget={readerJumpTarget}
              onClearJumpTarget={() => setReaderJumpTarget(null)}
              onSaveReadingPosition={handleSaveReadingPosition}
              onSelectChapter={handleSelectChapter}
              onCompleteChapter={handleCompleteChapter}
              onUpdatePdfPage={handleUpdatePdfPage}
              onUpdatePhysicalProgress={handleUpdatePhysicalProgress}
              onAddChapter={(bookId) => setAddBookState({ open: true, mode: 'pdf', targetBookId: bookId })}
              onRefreshWebBook={handleRefreshWebBook}
              onLogReadingMinutes={handleLogReadingMinutes}
              onLogAudioSession={handleLogAudioSession}
              onLogTranslation={handleLogTranslation}
              onToggleHighlight={handleToggleHighlight}
              onAddPdfHighlight={handleAddPdfHighlight}
              onRemovePdfHighlight={handleRemovePdfHighlight}
              onAddNote={handleAddNote}
              onSaveAssistantTakeaway={handleSaveAssistantTakeaway}
              onDeleteNote={handleDeleteNote}
              onDeleteRecall={handleDeleteRecall}
              onUpdateRecallExample={handleUpdateRecallExample}
              onUpdateReadingMode={handleUpdateBookReadingMode}
              onUpdateBookLanguages={handleUpdateBookLanguages}
              onMoveBookToCollection={handleMoveBookToCollection}
              onUpdateBookTags={handleUpdateBookTags}
              onUpdatePageTags={handleUpdatePageTags}
              onSavePronunciationDict={handleSavePronunciationDict}
              onStartRecall={(b) => {
                if (activeSession?.bookId === b.id) mempaCall.finishReading({ always: true });
                else mempaCall.beginRecall(b.id);
              }}
              onDeleteBook={handleDeleteBook}
              activeCommitment={getActiveCommitmentForBook(state.readingCommitments, activeBook.id)}
              onOpenCommitment={(book) => setPlanBookId(book.id)}
              voiceActive={
                (voiceCompanion.alwaysOnActive && !voiceCompanion.micMuted) ||
                voiceCompanion.voiceState !== 'idle'
              }
              voiceState={voiceCompanion.voiceState}
              onSleepVoice={() => {
                void voiceCompanion.stopAlwaysOn();
              }}
              onOpenVoiceCompanion={(passage) => {
                if (passage) setVoiceSelectedPassage(passage);
                if (call) {
                  void voiceCompanion.startListening({ ...callVoiceContext, selectedPassage: passage || undefined });
                  return;
                }
                // The button shows a mic, so one tap is enough to start talking.
                if (passage) openMempa(activeBook.id);
                else talkToMempa({ surface: 'reader', focusBook: activeBook });
              }}
              onToggleBookmark={handleToggleBookmark}
              onDeleteBookmark={handleDeleteBookmark}
              onMarkBookAsRead={handleMarkBookAsRead}
              onSetActualProgress={handleSetActualProgress}
              onSpeakEndOfBookPrompt={(reachedBook) => {
                openMempa(reachedBook.id, true);
                void voiceCompanion.askProactivelyAndListen(
                  `You've reached the last page of ${reachedBook.title}. Should I mark it as read and clear it from Continue Reading, or how much have you actually read so far?`,
                  { surface: 'reader', focusBook: reachedBook },
                );
              }}
              onStartVoiceAnswer={() => {
                talkToMempa({ surface: 'reader', focusBook: activeBook });
              }}
              onToggleCheckpoint={handleToggleCheckpoint}
              onClearCheckpoints={handleClearCheckpoints}
            />
          )}

          {activeTab === 'memory' && (
            <MyMemoryView
              reviews={reviews}
              planner={planner}
              onChangePlanner={savePlanner}
              onOpenPlan={() => setActiveTab('plan')}
              startOpen={showKnows}
              onLeave={() => setShowKnows(false)}
              books={state.books}
              collections={collections}
              recalls={state.recalls}
              goal={state.goal}
              dailyLog={state.dailyLog || {}}
              readingSessions={state.readingSessions || []}
              readingCommitments={state.readingCommitments || []}
              accountabilityCheckIns={state.accountabilityCheckIns || []}
              coachPreferences={coachPreferences}
              languagePreferences={state.languagePreferences}
              userMemories={state.userMemories || []}
              structuredMemories={state.structuredMemories || []}
              derivedInsights={state.derivedInsights || []}
              livingThemeSyntheses={state.livingThemeSyntheses || {}}
              refreshingPersonalization={refreshingPersonalization}
              onRefreshPersonalization={() => void handleRefreshPersonalization()}
              onAskMempaPrioritize={(prompt) => {
                openMempa();
                void voiceCompanion.sendTextTurn(prompt, 'text', {
                  surface: 'memory',
                  focusBook: null,
                });
              }}
              onOpenSettings={() => setSettingsOpen(true)}
              onAddMemory={handleAddStructuredMemory}
              onReuseGoal={handleReuseGoal}
              onUpdateMemory={handleUpdateStructuredMemory}
              onDeleteMemory={handleDeleteStructuredMemory}
              onDeleteUserMemory={handleDeleteUserMemory}
              onOpenBook={(id) => handleOpenBook(id, false)}
              onSayAgain={(b, chapterId) => mempaCall.beginRecall(b.id, { chapterId, voice: true })}
            />
          )}

          </Suspense>
        </main>
      </div>

      {/* Quiet Confirmation Notices (with optional Undo action) */}
      <div className="xp-toast-stack" aria-live="polite">
        {notices.map((n) => (
          <div key={n.id} className="xp-toast">
            <CheckCircle2 size={15} color="#7de0b2" />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{n.title}</div>
              {n.subtitle && (
                <div style={{ fontSize: '0.73rem', color: '#9ee6c2' }}>{n.subtitle}</div>
              )}
            </div>
            {n.actionLabel && n.onAction && (
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  background: 'rgba(255,255,255,0.14)',
                  borderColor: 'rgba(255,255,255,0.28)',
                  color: '#fff',
                  padding: '0.2rem 0.55rem',
                  fontSize: '0.73rem',
                }}
                onClick={() => {
                  n.onAction?.();
                  setNotices((prev) => prev.filter((x) => x.id !== n.id));
                }}
              >
                {n.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>

      <BacklogResetModal
        open={backlogResetOpen}
        books={state.books}
        commitments={state.readingCommitments || []}
        personalizationProfile={personalizationEnabled ? personalizationSnapshot : undefined}
        onClose={() => setBacklogResetOpen(false)}
        onApplyDecisions={handleApplyBacklogDecisions}
        onOpenCommitment={(book) => setPlanBookId(book.id)}
        onOpenTalk={() => openMempa()}
      />

      <ExamDialog
        open={isExamOpen}
        exam={exam}
        minutesPerDay={planner.minutesPerDay}
        books={state.books.filter((b) => !b.archived && b.id !== DEMO_BOOK_ID)}
        formatDay={(date) => formatShort(fromKey(date))}
        onSave={(next, minutesPerDay) => {
          savePlanner((prev) => ({ ...prev, exam: next, minutesPerDay }));
          setExamOpen(false);
        }}
        onRemove={() => {
          // Hours a day were chosen for the exam, so they go with it.
          savePlanner((prev) => ({ ...prev, exam: null, minutesPerDay: null }));
          setExamOpen(false);
        }}
        onClose={() => setExamOpen(false)}
      />

      <BookPlanDialog
        book={state.books.find((b) => b.id === planBookId) || null}
        weeks={planBookId ? groupGoals(planParams(), readingPlan) : []}
        isTop={planner.top === planBookId}
        isLater={Boolean(planBookId && planner.later.includes(planBookId))}
        formatDay={describeDay}
        onSetGoal={(by) => planBookId && setFinishBy([planBookId], by)}
        onSetTop={(isTop) => planBookId && setTopPriority(isTop ? planBookId : null)}
        onNotNow={() => planBookId && planBook(planBookId, null)}
        onOpenPlan={() => {
          setPlanBookId(null);
          setActiveTab('plan');
        }}
        onClose={() => setPlanBookId(null)}
      />

      <AddBookDialog
        open={addBookState.open}
        initialMode={addBookState.mode}
        initialTitle={addBookState.title}
        defaultReadingMode={state.goal.defaultReadingMode || 'remember'}
        collections={collections}
        defaultCollectionId={
          selectedCollectionId !== 'all' && selectedCollectionId !== '__unsorted__'
            ? selectedCollectionId
            : null
        }
        onCreateCollection={handleCreateCollection}
        books={state.books}
        defaultTargetBookId={addBookState.targetBookId}
        onClose={() => setAddBookState((s) => ({ ...s, open: false, title: undefined }))}
        onOpenBook={(bookId) => handleOpenBook(bookId)}
        plannedFor={(bookId) => {
          const day = readingPlan.days.find((d) => d.items.some((x) => x.book.id === bookId));
          return day ? describeDay(day.date) : null;
        }}
        onAddNewBooks={handleAddNewBooks}
        onAppendChapter={handleAppendChapter}
      />

      <SettingsDialog
        open={settingsOpen}
        state={state}
        isGuest={isSarvamDemoUser || !accountId}
        dailyCall={{ ...dailyCall, phone: phoneCall }}
        onClose={() => setSettingsOpen(false)}
        onSetMinutes={(minutesPerDay) => savePlanner((prev) => ({ ...prev, minutesPerDay }))}
        onSetVoice={(preferredTtsSpeaker) => handleSaveLanguagePreferences({ preferredTtsSpeaker })}
        onSetAsking={(isOn) => setState((prev) => ({ ...prev, goal: { ...prev.goal, defaultReadingMode: isOn ? 'remember' : 'leisure' } }))}
        onSetLearning={(isOn) => {
          handleSaveCoachPreferences({ personalizationEnabled: isOn });
          setState((prev) => ({ ...prev, autoLearnMemory: isOn }));
        }}
        onAddUserMemories={handleAddUserMemories}
        onUpdateUserMemory={handleUpdateUserMemory}
        onDeleteUserMemory={handleDeleteUserMemory}
        onImportBackup={(next) => {
          // The copy replaces everything, so what is not in it was removed on purpose.
          setState((prev) => syncStreakAndQuests({ ...next, removedBooks: [...(next.removedBooks || []), ...prev.books.map((b) => ({ id: b.id, at: new Date().toISOString() }))].filter((r) => !next.books.some((b) => b.id === r.id)).slice(-500) }));
          if (next.books[0]) setActiveBookId(next.books[0].id);
        }}
        onDeleteConversations={handleDeleteConversations}
      />

      <CollectionOnboardingDialog
        open={onboardingModal.open}
        mode={onboardingModal.mode}
        initialProfile={state.readerProfile}
        languagePreferences={state.languagePreferences}
        existingCollections={collections}
        isSampleShelf={Boolean(state.isSampleShelf)}
        onClose={handleCloseOnboarding}
        onApply={handleApplyPersonalizedCollections}
      />

      <IncomingCall
        open={Boolean(ringingBook)}
        book={ringingBook}
        isTry={tryOut === 'ring'}
        minutes={tryOut === 'ring' ? TRY_MINUTES : ringingBook ? getPlan(ringingBook).minutes : 0}
        reason={tryOut === 'ring' ? t('In 3 minutes: read a short story, get distracted on purpose, ask a question, and say what you remember.', '3 minute mein: ek chhoti kahani padho, jaan-boojhkar dhyan bhatkao, ek sawaal poochho, aur bolo kya yaad raha.') : t(...todayPick.reason)}
        onAnswer={() => {
          if (!ringingBook) return;
          noteRing(ringingBook, 'yes');
          markCalled();
          setRingingBookId(null);
          if (tryOut === 'ring') {
            markWelcomeSeen();
            setTryOut('on');
            mempaCall.answer(ringingBook.id, TRY_MINUTES);
          } else mempaCall.answer(ringingBook.id);
        }}
        onLater={() => {
          if (ringingBook && !tryOut) noteRing(ringingBook, 'later');
          scheduleCall(SNOOZE_MINUTES);
          setRingingBookId(null);
        }}
        onSkip={() => {
          if (ringingBook && !tryOut) noteRing(ringingBook, 'no');
          if (tryOut) markWelcomeSeen();
          setTryOut(null);
          // Not today, so no more calls until tomorrow.
          settleCallsUntil(1439);
          setRingingBookId(null);
        }}
      />

      <PhoneRinging
        open={phoneCall.isRinging && !activeSession && Boolean(callBook)}
        book={callBook || null}
        minutes={dailyCall.minutes || 8}
        onStart={() => {
          phoneCall.dismissRing();
          startFromPhone();
        }}
        onClose={phoneCall.dismissRing}
      />

      <HowToReadDialog
        title={namedBook}
        onClose={() => setNamedBook(null)}
        onChoose={(copy) => {
          const title = namedBook;
          setNamedBook(null);
          if (!title) return;
          if (copy === 'paper') handleAddNewBooks([createPaperBook(title)], 'Paper book');
          else setAddBookState({ open: true, mode: copy, targetBookId: 'new', title });
        }}
      />

      <ReadyDialog
        book={state.books.find((b) => b.id === readyBookId) || null}
        minutes={state.books.some((b) => b.id === readyBookId) ? getPlan(state.books.find((b) => b.id === readyBookId)!).minutes : 8}
        dailyCall={{ ...dailyCall, phone: phoneCall }}
        onStart={() => {
          const id = readyBookId;
          setReadyBookId(null);
          if (id) mempaCall.start(id);
        }}
        onClose={() => setReadyBookId(null)}
      />

      <PutOffDialog
        book={state.books.find((b) => b.id === putOffBookId) || null}
        onAnswer={(answer) => {
          if (putOffBookId) answerPutOff(putOffBookId, answer);
          setPutOffBookId(null);
        }}
      />

      <NotThisOneDialog
        book={state.books.find((b) => b.id === skipBookId) || null}
        onChoose={(reason) => {
          if (skipBookId) handleSkipBook(skipBookId, reason);
          setSkipBookId(null);
          setActiveTab('today');
        }}
        onClose={() => setSkipBookId(null)}
      />

      <GuestWorkDialog
        titles={guestWork}
        onYes={takeGuestWork}
        onNo={() => {
          if (accountId) refuseGuestWork(accountId);
          setGuestWork([]);
        }}
        onClose={() => setGuestWork([])}
      />

      <WelcomeDialog
        open={welcomeOpen && !guestWork.length}
        books={state.books}
        wishedBook={landingWish?.book}
        onAddWished={(title) => {
          const known = state.books.find((b) => isSameTitle(b.title, title));
          if (known) mempaCall.start(known.id);
          else setNamedBook(title);
        }}
        onClose={() => {
          setWelcomeOpen(false);
          setLandingWish(null);
        }}
        onOpenBook={(id) => mempaCall.start(id)}
        onAddBook={(title) => (title ? setNamedBook(title) : setAddBookState({ open: true, mode: 'pdf', targetBookId: 'new' }))}
        oldBooks={oldBooks}
        onKeepOldBooks={() => {
          if (accountId && claimOldLibrary()) showLibrary(loadMempaState(), accountId);
          setOldBooks(0);
        }}
        onExam={exam ? undefined : () => setExamOpen(true)}
        onTalk={() => {
          openMempa('', true);
          void voiceCompanion.askProactivelyAndListen(
            t('What have you been meaning to read? Tell me its name.', 'आप कब से क्या पढ़ना चाह रहे हैं? बस नाम बता दीजिए।'),
            { surface: 'today', focusBook: null },
          );
        }}
      />

      {call ? (
        <MempaCallPanel
          key={call.id}
          call={call}
          book={callPanelBook}
          session={activeSession}
          secondsRef={sessionSecondsRef}
          isBookOpen={activeTab === 'reader' && activeBookId === call.bookId && call.phase !== 'chat'}
          isShelfEmpty={state.books.length === 0}
          extraStep={getExtraStep(activeSession?.plannedMinutes || 0)}
          turns={activeVoiceTurns}
          voiceState={voiceCompanion.voiceState}
          isMicOn={voiceCompanion.alwaysOnActive && !voiceCompanion.micMuted}
          micLevel={voiceCompanion.micLevel}
          partialText={voiceCompanion.livePartialTranscript}
          errorMsg={voiceCompanion.errorMsg}
          passage={voiceSelectedPassage}
          onClearPassage={() => setVoiceSelectedPassage('')}
          previousWords={
            state.recalls.find((r) => r.bookId === call.bookId && r.promptQuestion !== undefined && r.createdAt < call.openedAt)?.transcript
          }
          nextPlan={callPanelBook ? getPlan(callPanelBook, new Date(Date.now() + 86_400_000)) : null}
          weeklyMinutes={getWeeklyMinutes(state.readingSessions || [], guidedSessions).thisWeek}
          dailyCall={dailyCall}
          isSpeechHeard={voiceCompanion.vadSpeechActive}
          onAway={(isAway) => {
            // The mic never stays on for an empty chair.
            if (!keepMicOpen || call.phase !== 'reading') return;
            if (isAway) void voiceCompanion.stopAlwaysOn();
            else if (!voiceCompanion.alwaysOnActive) void voiceCompanion.resumeListening(callVoiceContext);
          }}
          onTimeUp={mempaCall.timeUp}
          onNudge={mempaCall.nudge}
          onCamera={call.isTry ? setTryCamera : undefined}
          onCameraIntro={mempaCall.introduceCamera}
          onCameraOff={mempaCall.askAboutCamera}
          onCameraChoice={mempaCall.chooseCamera}
          onMic={() => {
            if (voiceCompanion.voiceState === 'speaking' || voiceCompanion.voiceState === 'thinking') void voiceCompanion.interrupt();
            else if (voiceCompanion.alwaysOnActive) {
              setCallMicOff(true);
              void voiceCompanion.stopAlwaysOn();
            } else {
              setCallMicOff(false);
              if (!call.voice) setCall({ ...call, voice: true });
              void voiceCompanion.startListening(callVoiceContext);
            }
          }}
          onSend={(text) => {
            setVoiceSelectedPassage('');
            void voiceCompanion.sendTextTurn(text, 'text', callVoiceContext);
          }}
          onBegin={mempaCall.begin}
          onMore={mempaCall.addTime}
          onNext={mempaCall.next}
          onAnotherQuestion={() =>
            void voiceCompanion.stopAlwaysOn().then(async () => mempaCall.ask((await mempaCall.askAnother()).text))
          }
          onNeverAsk={() => {
            handleUpdateBookReadingMode(call.bookId, 'leisure');
            mempaCall.next();
          }}
          onSwitchBook={() => {
            setSkipBookId(call.bookId);
            mempaCall.hangUp();
          }}
          onReturn={() => handleOpenBook(call.bookId, false)}
          onHangUp={mempaCall.hangUp}
        />
      ) : (
        activeTab !== 'reader' && !(activeTab === 'today' && todayStep === 'call') && (
          <button type="button" className="ask-mempa" onClick={() => talkToMempa({ surface: currentVoiceSurface, focusBook: null })} aria-label={t('Ask Mempa', 'Mempa se poochho')}>
            <Mic size={20} aria-hidden="true" /> <span>{t('Ask Mempa', 'Mempa se poochho')}</span>
          </button>
        )
      )}

      <OrganizeLibraryDialog
        open={organizeModal.open}
        books={state.books}
        collections={collections}
        defaultOnlyUnsorted={organizeModal.onlyUnsorted}
        onClose={() => setOrganizeModal((m) => ({ ...m, open: false }))}
        onApplyOrganization={handleApplyOrganization}
      />
    </div>
  );
}
