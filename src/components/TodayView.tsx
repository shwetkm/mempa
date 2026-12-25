import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Flame,
  Globe,
  Headphones,
  Languages,
  Loader2,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  Book,
  CrossBookSpark,
  DailyLogEntry,
  LanguagePreferences,
  ReadingGoal,
  RecallSession,
  SupportedLanguageCode,
  UserMemory,
} from '../types/mempa';
import type { ImportSourceTab } from './AddBookDialog';
import {
  buildMemoryContextSummary,
  evaluateRecallWithPrismAndCompanion,
  generateCuriosityHook,
  pickBestReadWithPrism,
  synthesizeBulbulSpeech,
  synthesizeCrossBookSparks,
  transcribeRecallWithSaaras,
  translateParagraphWithSarvam,
} from '../lib/sarvamApi';
import { buildHeatmapDays, getBookActiveChapter, todayKey } from '../lib/gamification';
import { computePrismSrsSchedule, isBookDueNow } from '../lib/srs';
import { WavVoiceRecorder } from '../lib/audioRecorder';

type TodayViewProps = {
  goal: ReadingGoal;
  dailyLog: Record<string, DailyLogEntry>;
  languagePreferences: LanguagePreferences;
  minutesToday: number;
  capturesToday: number;
  recallsToday: number;
  ritualDoneToday: boolean;
  isSampleShelf: boolean;
  books: Book[];
  recalls: RecallSession[];
  sparks: CrossBookSpark[];
  userMemories?: UserMemory[];
  onOpenBook: (bookId: string, autoListen?: boolean) => void;
  onStartRecall: (book: Book) => void;
  onSaveRecallSession: (session: RecallSession) => void;
  onSaveReflection: (
    bookId: string,
    question: string,
    answer: string,
    meta?: { chapterOrSection?: string; pageNumber?: number },
  ) => void;
  onCompleteDailyRitual: () => void;
  onUpdateSparks: (sparks: CrossBookSpark[]) => void;
  onUpdateCuriosityHook: (bookId: string, hook: string) => void;
  onOpenAddBook: (mode?: ImportSourceTab) => void;
  onOpenSettings: () => void;
  onOpenPersonalize: () => void;
  onSaveLanguagePreferences: (patch: Partial<LanguagePreferences>) => void;
  onStartBlankShelf: () => void;
  onDismissSampleBanner: () => void;
};

const QUICK_LANGUAGES: Array<{ code: SupportedLanguageCode; label: string; speaker: string }> = [
  { code: 'en-IN', label: 'English', speaker: 'simran_en_customer' },
  { code: 'hi-IN', label: 'Hindi / Hinglish', speaker: 'kavya_hi_conversational' },
  { code: 'kn-IN', label: 'Kannada (ಕನ್ನಡ)', speaker: 'simran_en_customer' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)', speaker: 'simran_en_customer' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)', speaker: 'simran_en_customer' },
  { code: 'bn-IN', label: 'Bengali (বাংলা)', speaker: 'simran_en_customer' },
  { code: 'mr-IN', label: 'Marathi (मराठी)', speaker: 'kavya_hi_conversational' },
];

const MOODS = [
  { id: '5 min commute (audio)', short: '5m commute' },
  { id: '10 min quick web article', short: '10m article' },
  { id: '10 min Indian language / Bilingual', short: '10m bilingual' },
  { id: '30 min deep evening focus', short: '30m deep focus' },
];

export function TodayView({
  goal,
  dailyLog,
  languagePreferences,
  minutesToday,
  capturesToday,
  recallsToday,
  ritualDoneToday,
  isSampleShelf,
  books,
  recalls,
  sparks,
  userMemories = [],
  onOpenBook,
  onStartRecall,
  onSaveRecallSession,
  onSaveReflection,
  onCompleteDailyRitual,
  onUpdateSparks,
  onUpdateCuriosityHook,
  onOpenAddBook,
  onOpenSettings,
  onOpenPersonalize,
  onSaveLanguagePreferences,
  onStartBlankShelf,
  onDismissSampleBanner,
}: TodayViewProps) {
  const startFreshDialogRef = useRef<HTMLDialogElement | null>(null);
  const startFreshTitleId = useId();
  const [confirmStartFresh, setConfirmStartFresh] = useState(false);

  // Mood picker state
  const [showMoodPicker, setShowMoodPicker] = useState(false);
  const [selectedMood, setSelectedMood] = useState<string>('');
  const [matchPick, setMatchPick] = useState<{
    bookId: string;
    confidence: number;
    useAudioProb: number;
  } | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [loadingSparks, setLoadingSparks] = useState(false);
  const [refreshingHook, setRefreshingHook] = useState(false);

  // Interactive 3-Card Daily Ritual Deck state
  const [ritualStep, setRitualStep] = useState<0 | 1 | 2 | 3>(ritualDoneToday ? 3 : 0);
  const [catchUpLoading, setCatchUpLoading] = useState(false);
  const [playingCatchUp, setPlayingCatchUp] = useState(false);
  const [catchUpError, setCatchUpError] = useState('');
  const catchUpAudioRef = useRef<HTMLAudioElement | null>(null);

  // Card 2 Active 30-45s Voice/Text Recall state
  const [cardAnswer, setCardAnswer] = useState('');
  const [cardUsedVoice, setCardUsedVoice] = useState(false);
  const [cardRecording, setCardRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const [cardBusy, setCardBusy] = useState(false);
  const [cardError, setCardError] = useState('');
  const [cardResult, setCardResult] = useState<{
    summary: string;
    understood?: string;
    missedNuance?: string;
    practicalPrompt?: string;
    score?: number;
    takeaway?: string;
  } | null>(null);
  const recorderRef = useRef<WavVoiceRecorder | null>(null);

  // Sync Start Fresh confirmation <dialog>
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
    const onDown = (e: PointerEvent) => { pressedOutside = isOutside(e); };
    const onUp = (e: PointerEvent) => { if (pressedOutside && isOutside(e)) dialog.close(); };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Elapsed timer while recording 30-45s recall
  useEffect(() => {
    if (!cardRecording) {
      setRecordElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setRecordElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [cardRecording]);

  const continueBook =
    [...books]
      .filter((b) => !b.finished)
      .sort((a, b) => Date.parse(b.lastOpenedAt || '') - Date.parse(a.lastOpenedAt || ''))[0] ||
    books[0];

  const dueBooks = books.filter((b) => isBookDueNow(b));
  const hasRecallBooks = books.some((b) => (b.readingMode || 'remember') === 'remember');
  const questionBook =
    dueBooks[0] ||
    books.find((b) => (b.readingMode || 'remember') !== 'leisure') ||
    continueBook;

  // Avoid duplicating the exact same book in both Card 2 and Spaced Review Queue when other due items exist
  const queuedReviewBooks =
    dueBooks.length > 1 && questionBook
      ? dueBooks.filter((b) => b.id !== questionBook.id)
      : dueBooks.length === 1 && questionBook && dueBooks[0].id === questionBook.id
        ? []
        : dueBooks;

  const questionPrompt = questionBook
    ? questionBook.intelligentQuestions?.[0]?.question ||
      questionBook.recallQuestions?.[0] ||
      `Explain the core idea from “${questionBook.chapterTitle}” in your own words.`
    : '';

  // Triple Reading Rings calculations (never penalize Just Enjoy-only libraries for zero recalls)
  const readPct = Math.min(100, Math.round((minutesToday / Math.max(5, goal.dailyGoalMinutes)) * 100));
  const capturePct = Math.min(100, capturesToday > 0 ? 100 : 0);
  const rememberClosed = hasRecallBooks
    ? recallsToday > 0 || ritualDoneToday
    : minutesToday >= 5 || ritualDoneToday || capturesToday > 0;
  const rememberPct = rememberClosed ? 100 : 0;
  const streakSecuredToday =
    goal.lastQualifiedDate === todayKey() || minutesToday >= 5 || recallsToday >= 1;

  const ringStroke = (r: number, pct: number) => {
    const c = 2 * Math.PI * r;
    const clamped = Math.max(4, pct);
    return { dasharray: c, dashoffset: c * (1 - clamped / 100) };
  };

  // Last 7 days for the Week Strip
  const last7Days = buildHeatmapDays(dailyLog, minutesToday, recallsToday, 7);

  // Spoiler-free context setup for Card 1 (Recall-Before-Reveal: never spoils the takeaway!)
  const catchUpText = continueBook
    ? continueBook.format === 'physical_book' && continueBook.totalPages
      ? `You left off around page ${continueBook.currentPage || 0} of ${continueBook.totalPages} in “${continueBook.title}” by ${continueBook.author} (${continueBook.chapterTitle}). Before peeking at your notes, pause for 10 seconds to recall the core idea from those pages.`
      : continueBook.pdfStorageKey && continueBook.pdfPageCount
        ? `You left off on page ${continueBook.lastPdfPage || 1} of ${continueBook.pdfPageCount} in “${continueBook.title}”. Before checking your highlights, try recalling the key argument in your own words on the next card.`
        : continueBook.sourceKind === 'web-article'
          ? `You are reading the saved article “${continueBook.title}” (${continueBook.progressPct}% read). Take a moment to recall the author's main thesis before reopening your notes.`
          : `You are ${continueBook.progressPct}% through “${continueBook.title}” by ${continueBook.author}, currently at ${continueBook.chapterTitle}. Before peeking at your highlights, test what you remember on the next card.`
    : '';

  const stopCatchUpAudio = () => {
    if (catchUpAudioRef.current) {
      catchUpAudioRef.current.pause();
      catchUpAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingCatchUp(false);
    setCatchUpLoading(false);
  };

  const handlePlayCatchUp = async () => {
    if (!continueBook || !catchUpText) return;
    if (playingCatchUp || catchUpLoading) {
      stopCatchUpAudio();
      return;
    }
    setCatchUpError('');
    setCatchUpLoading(true);
    try {
      const langCode =
        languagePreferences.preferredAudioLanguage ||
        continueBook.preferredAudioLanguage ||
        'en-IN';
      const langMeta = QUICK_LANGUAGES.find((l) => l.code === langCode) || QUICK_LANGUAGES[0];
      const speaker = langMeta.speaker || languagePreferences.preferredTtsSpeaker || 'simran_en_customer';

      let spokenScript = catchUpText;
      if (langCode !== 'en-IN') {
        try {
          const tr = await translateParagraphWithSarvam({
            input: catchUpText,
            sourceLanguageCode: 'en-IN',
            targetLanguageCode: langCode,
            style: langCode === 'hi-IN' ? 'code-mixed' : 'modern-colloquial',
          });
          if (tr.translatedText) spokenScript = tr.translatedText;
        } catch {
          // continue with English script if translation fails
        }
      }

      const res = await synthesizeBulbulSpeech({
        text: spokenScript,
        languageCode: langCode,
        speaker,
        pace: 1.02,
        dictId: continueBook.pronunciationDictId || null,
      });
      setCatchUpLoading(false);
      setPlayingCatchUp(true);
      if (res.audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${res.audioBase64}`);
        catchUpAudioRef.current = audio;
        audio.onended = () => setPlayingCatchUp(false);
        audio.onerror = () => {
          setPlayingCatchUp(false);
          setCatchUpError('Could not play audio clip — check device volume or try again.');
        };
        await audio.play();
      } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utt = new SpeechSynthesisUtterance(spokenScript);
        utt.lang = langCode;
        utt.onend = () => setPlayingCatchUp(false);
        utt.onerror = () => {
          setPlayingCatchUp(false);
          setCatchUpError('Browser voice playback was interrupted.');
        };
        window.speechSynthesis.speak(utt);
      } else {
        setPlayingCatchUp(false);
        setCatchUpError('Audio playback is unavailable in this browser.');
      }
    } catch (err) {
      setCatchUpLoading(false);
      setPlayingCatchUp(false);
      setCatchUpError(
        err instanceof Error ? err.message : 'Voice catch-up is temporarily unavailable. You can read the context above.',
      );
    }
  };

  const handleCardMic = async () => {
    if (!questionBook) return;
    setCardError('');
    if (!cardRecording) {
      try {
        const rec = new WavVoiceRecorder();
        recorderRef.current = rec;
        await rec.start();
        setCardRecording(true);
      } catch (err) {
        setCardError(
          err instanceof Error
            ? `${err.message} You can type your explanation directly.`
            : 'Microphone unavailable — type your explanation below.',
        );
      }
      return;
    }
    setCardRecording(false);
    setCardBusy(true);
    try {
      const wav = await recorderRef.current!.stop();
      const stt = await transcribeRecallWithSaaras({
        audioBase64: wav.base64,
        mimeType: wav.mimeType,
        languageCode: 'auto',
        mode: 'codemix',
        keyterms: questionBook.keyterms,
        bookTitle: questionBook.title,
      });
      setCardAnswer(stt.transcript);
      setCardUsedVoice(true);
    } catch (err) {
      setCardError(err instanceof Error ? err.message : 'Could not transcribe voice — try typing below.');
    } finally {
      setCardBusy(false);
    }
  };

  const handleSubmitCardAnswer = async () => {
    if (!questionBook || !cardAnswer.trim()) return;
    setCardError('');
    const activePage = questionBook.currentPage || questionBook.lastPdfPage;
    if (questionBook.readingMode === 'reflect' || questionBook.readingMode === 'leisure') {
      onSaveReflection(questionBook.id, questionPrompt, cardAnswer.trim(), {
        chapterOrSection: questionBook.chapterTitle,
        pageNumber: activePage,
      });
      setCardResult({ summary: 'Saved quietly to your Book Notes (unscored reflection).' });
      setCardUsedVoice(false);
      return;
    }

    setCardBusy(true);
    try {
      const ch = getBookActiveChapter(questionBook);
      const explainLang =
        languagePreferences.preferredExplanationLanguage ||
        questionBook.preferredExplanationLanguage ||
        questionBook.language;
      const audioLang =
        languagePreferences.preferredAudioLanguage ||
        questionBook.preferredAudioLanguage ||
        explainLang;
      const langMeta = QUICK_LANGUAGES.find((l) => l.code === audioLang) || QUICK_LANGUAGES[0];

      const res = await evaluateRecallWithPrismAndCompanion({
        bookTitle: questionBook.title,
        chapterTitle: ch.title,
        sourcePassage: ch.blocks.map((b) => b.text).join('\n'),
        highlights: questionBook.highlights,
        userRecall: `Question: ${questionPrompt}\nAnswer: ${cardAnswer.trim()}`,
        preferredLanguage: explainLang,
        audioLanguage: audioLang,
        memoryContext: buildMemoryContextSummary(userMemories),
        speakReply: false,
        speaker: langMeta.speaker || languagePreferences.preferredTtsSpeaker || 'simran_en_customer',
      });
      const srs = computePrismSrsSchedule(res.prism.answers, questionBook.nextReviewDays);
      onSaveRecallSession({
        id: `rec-${Date.now()}`,
        bookId: questionBook.id,
        bookTitle: questionBook.title,
        chapterTitle: ch.title,
        chapterOrSection: ch.title,
        pageNumber: activePage,
        promptQuestion: questionPrompt,
        transcript: cardAnswer.trim(),
        detectedLanguage: 'auto',
        inputModality: cardUsedVoice ? 'voice' : 'text',
        prismLatencyMs: res.prism.latencyMs,
        prismAnswers: res.prism.answers,
        retentionPct: srs.retentionPct,
        nextReviewDays: srs.nextReviewDays,
        nextReviewLabel: srs.nextReviewLabel,
        understood: res.companion.understood,
        missedNuance: res.companion.missedNuance,
        companionReply: res.companion.reply,
        followUpQuestion: res.companion.followUpQuestion,
        memoryCrystal: res.companion.memoryCrystal,
        createdAt: new Date().toISOString(),
        mode: res.mode,
      });
      setCardResult({
        score: srs.retentionPct,
        summary: srs.plainSummary,
        understood: res.companion.understood,
        missedNuance: res.companion.missedNuance,
        practicalPrompt: res.companion.followUpQuestion,
        takeaway: res.companion.memoryCrystal,
      });
      setCardUsedVoice(false);
    } catch (err) {
      setCardError(err instanceof Error ? err.message : 'Could not evaluate your recall right now. Try again.');
    } finally {
      setCardBusy(false);
    }
  };

  const handleMoodMatch = async (mood: string) => {
    setSelectedMood(mood);
    setLoadingMatch(true);
    try {
      const res = await pickBestReadWithPrism(mood, books);
      const bookId = res.answers.best_book?.choice || books[0]?.id || '';
      setMatchPick({
        bookId,
        confidence: Math.round((res.answers.best_book?.confidence ?? 0.74) * 100),
        useAudioProb: Math.round((res.answers.should_use_audio?.noul ?? 0.5) * 100),
      });
    } finally {
      setLoadingMatch(false);
    }
  };

  const handleRefreshSparks = async () => {
    setLoadingSparks(true);
    try {
      const res = await synthesizeCrossBookSparks(books);
      if (res.sparks.length > 0) onUpdateSparks(res.sparks);
    } finally {
      setLoadingSparks(false);
    }
  };

  const handleRefreshHeroHook = async () => {
    if (!continueBook) return;
    setRefreshingHook(true);
    try {
      const res = await generateCuriosityHook(continueBook, buildMemoryContextSummary(userMemories));
      if (res.hook) onUpdateCuriosityHook(continueBook.id, res.hook);
    } finally {
      setRefreshingHook(false);
    }
  };

  const recommendedBook = matchPick ? books.find((b) => b.id === matchPick.bookId) : null;
  const resumeLocation = continueBook
    ? continueBook.format === 'physical_book' && continueBook.totalPages
      ? `Page ${continueBook.currentPage || 0} of ${continueBook.totalPages} (Physical)`
      : continueBook.pdfStorageKey && continueBook.pdfPageCount
        ? `Page ${continueBook.lastPdfPage || 1} of ${continueBook.pdfPageCount}`
        : continueBook.chapterTitle
    : '';

  const finishForecast = continueBook
    ? continueBook.minutesLeft <= goal.dailyGoalMinutes
      ? `~${Math.max(3, continueBook.minutesLeft)} min left`
      : `~${Math.ceil(continueBook.minutesLeft / Math.max(5, goal.dailyGoalMinutes))} days left`
    : '';

  const ritualDisplay = (() => {
    const t = goal.ritualTime || '21:00';
    const [hStr, mStr] = t.split(':');
    const h = Number(hStr) || 21;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${h12}:${mStr || '00'} ${ampm}`;
  })();

  const outerRing = ringStroke(36, readPct);
  const midRing = ringStroke(26, capturePct);
  const innerRing = ringStroke(16, rememberPct);

  return (
    <div className="page-container">
      {isSampleShelf && (
        <div className="sample-banner">
          <span>
            <strong>Sample reading studio</strong> — try the 3-Card Daily Ritual live, or add your own book.
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('pdf')}>
              <Plus size={12} /> Add My Book
            </button>
            <button type="button" className="btn btn-sm" onClick={onOpenPersonalize}>
              <Sparkles size={12} /> Personalize Library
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

      {/* 1. Triple SVG Reading Rings + 7-Day Flame Strip */}
      <section className="surface-card rings-strip-card">
        <div className="rings-cluster">
          <svg width="88" height="88" viewBox="0 0 88 88" aria-label="Daily reading rings: Read, Capture, Remember">
            {/* Tracks */}
            <circle cx="44" cy="44" r="36" fill="none" stroke="var(--bg-subtle)" strokeWidth="7" />
            <circle cx="44" cy="44" r="26" fill="none" stroke="var(--bg-subtle)" strokeWidth="7" />
            <circle cx="44" cy="44" r="16" fill="none" stroke="var(--bg-subtle)" strokeWidth="7" />
            {/* Read Ring — Botanical Emerald */}
            <circle
              cx="44"
              cy="44"
              r="36"
              fill="none"
              stroke="var(--brand-forest)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={outerRing.dasharray}
              strokeDashoffset={outerRing.dashoffset}
              transform="rotate(-90 44 44)"
              style={{ transition: 'stroke-dashoffset 400ms ease' }}
            />
            {/* Capture Ring — Marigold Saffron */}
            <circle
              cx="44"
              cy="44"
              r="26"
              fill="none"
              stroke="var(--brand-amber)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={midRing.dasharray}
              strokeDashoffset={midRing.dashoffset}
              transform="rotate(-90 44 44)"
              style={{ transition: 'stroke-dashoffset 400ms ease' }}
            />
            {/* Remember Ring — Terracotta Coral */}
            <circle
              cx="44"
              cy="44"
              r="16"
              fill="none"
              stroke="var(--brand-terracotta)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={innerRing.dasharray}
              strokeDashoffset={innerRing.dashoffset}
              transform="rotate(-90 44 44)"
              style={{ transition: 'stroke-dashoffset 400ms ease' }}
            />
          </svg>

          <div className="ring-legend">
            <div style={{ fontFamily: 'var(--font-serif)', fontWeight: 700, fontSize: '1rem', color: 'var(--ink-primary)', marginBlockEnd: '0.1rem' }}>
              Today’s Reading Rings
            </div>
            <div className="ring-legend-row">
              <span className="ring-dot" style={{ background: 'var(--brand-forest)' }} />
              <span><strong>Read</strong> {Math.floor(minutesToday)}/{goal.dailyGoalMinutes} min</span>
            </div>
            <div className="ring-legend-row">
              <span className="ring-dot" style={{ background: 'var(--brand-amber)' }} />
              <span><strong>Capture</strong> {capturesToday > 0 ? 'Closed ✓' : '1 highlight or note'}</span>
            </div>
            <div className="ring-legend-row">
              <span className="ring-dot" style={{ background: 'var(--brand-terracotta)' }} />
              <span>
                <strong>{hasRecallBooks ? 'Remember' : 'Enjoy'}</strong>{' '}
                {rememberClosed
                  ? 'Closed ✓'
                  : hasRecallBooks
                    ? '1 recall or ritual card'
                    : 'Relaxed mode · 5m read'}
              </span>
            </div>
          </div>
        </div>

        {/* 7-Day Duolingo-Style Momentum Strip */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.55rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className={`pill ${streakSecuredToday ? 'pill-coral' : 'pill-amber'}`}>
              <Flame size={12} /> {goal.streakDays}-day streak {streakSecuredToday ? '· Safe today' : '· 5m to keep'}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onOpenSettings}
              style={{ fontSize: '0.74rem', padding: '0.22rem 0.5rem' }}
            >
              <CalendarClock size={12} /> {ritualDisplay}
            </button>
          </div>

          <div className="week-strip" role="img" aria-label="Last 7 days reading consistency">
            {last7Days.map((day) => {
              const shortWeekday = day.label.slice(0, 3);
              const isFull = day.recalls >= 1 || day.minutes >= 10;
              const isRead = day.minutes >= 1;
              return (
                <div key={day.dateKey} className="week-day-pill" title={`${day.label}: ${day.minutes}m read${day.recalls ? `, ${day.recalls} recall` : ''}`}>
                  <div
                    className={`week-day-circle ${isFull ? 'done-full' : isRead ? 'done-read' : ''} ${day.isToday ? 'is-today' : ''}`}
                  >
                    {isFull ? <Flame size={13} /> : isRead ? <Check size={13} /> : null}
                  </div>
                  <span style={{ color: day.isToday ? 'var(--brand-terracotta)' : undefined }}>
                    {day.isToday ? 'Today' : shortWeekday}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Studio Split Stage: Continue Reading (Midnight) + 3-Card Daily Ritual Deck */}
      <div className="studio-split-grid">
        {/* Left: Midnight Continue Reading Stage */}
        <section className="hero-banner today-hero-single" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          {continueBook ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.95rem' }}>
                <button
                  type="button"
                  aria-label={`Continue ${continueBook.title}`}
                  onClick={() => onOpenBook(continueBook.id, false)}
                  className={`hero-book-thumb cover-${continueBook.coverTone}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                    ...(continueBook.coverImage
                      ? {
                          backgroundImage: `url("${continueBook.coverImage}")`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : {}),
                  }}
                >
                  {!continueBook.coverImage && (() => {
                    const pct = Math.max(0, Math.min(100, continueBook.finished ? 100 : continueBook.progressPct));
                    const r = 18;
                    const circ = 2 * Math.PI * r;
                    const dashOffset = circ * (1 - pct / 100);
                    const HeroIcon =
                      continueBook.sourceKind === 'web-article' || continueBook.format === 'web_article'
                        ? Globe
                        : continueBook.format === 'physical_book'
                          ? BookMarked
                          : continueBook.format === 'pdf' || continueBook.pdfStorageKey || continueBook.sourceKind === 'scanned-page'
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
                  })()}
                </button>

                <div style={{ minInlineSize: 0, flex: 1 }}>
                  <div className="hero-eyebrow" style={{ marginBlockEnd: '0.2rem', color: '#8be6be' }}>
                    <BookOpen size={12} /> Continue Reading · {continueBook.progressPct}% {finishForecast ? `· ${finishForecast}` : ''}
                  </div>
                  <h1 className="hero-heading" style={{ marginBottom: '0.2rem', fontSize: 'clamp(1.5rem, 2.4vw, 2rem)' }}>
                    {continueBook.title}
                  </h1>
                  <div style={{ fontSize: '0.84rem', color: 'rgba(246,243,235,0.82)' }}>
                    {continueBook.author} · <strong>{resumeLocation}</strong>
                  </div>
                </div>
              </div>

              <div className="hero-curiosity-box">
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#f5bc62', fontWeight: 700, marginBlockEnd: '0.22rem' }}>
                    Up Next · Curiosity Pull
                  </div>
                  <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: '0.96rem', lineHeight: 1.46, color: '#faf7f0' }}>
                    “{continueBook.curiosityHook}”
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  title="Write a fresh curiosity question"
                  aria-label="Refresh curiosity question"
                  onClick={handleRefreshHeroHook}
                  disabled={refreshingHook}
                  style={{ color: '#c4e4d4', padding: '0.28rem', flexShrink: 0 }}
                >
                  <RefreshCw size={13} className={refreshingHook ? 'spin-icon' : ''} />
                </button>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#faf7f0', color: '#14332a', borderColor: '#faf7f0', padding: '0.5rem 1rem', fontSize: '0.84rem' }}
                  onClick={() => onOpenBook(continueBook.id, false)}
                >
                  <BookOpen size={14} /> Continue Reading
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.24)', color: '#fff' }}
                  onClick={() => onOpenBook(continueBook.id, true)}
                >
                  <Headphones size={13} /> Eyes-Free Audio
                </button>
                {books.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: '#f5bc62', fontSize: '0.76rem', marginInlineStart: 'auto' }}
                    onClick={() => setShowMoodPicker((v) => !v)}
                  >
                    <Sparkles size={12} /> Switch by mood {showMoodPicker ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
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
                      <span style={{ fontSize: '0.8rem', color: '#dff2e8', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {loadingMatch
                          ? 'Matching your books & articles…'
                          : recommendedBook
                            ? (
                              <>
                                Best fit:
                                {recommendedBook.sourceKind === 'web-article' && <Globe size={12} color="#f5bc62" />}
                                <strong>{recommendedBook.title}</strong> ({matchPick?.confidence}%)
                              </>
                            )
                            : null}
                      </span>
                      {recommendedBook && !loadingMatch && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ background: '#faf7f0', color: '#14332a', borderColor: '#faf7f0', padding: '0.25rem 0.65rem' }}
                          onClick={() => onOpenBook(recommendedBook.id, Boolean(matchPick && matchPick.useAudioProb >= 65))}
                        >
                          Open
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h1 className="hero-heading">Start your daily reading ritual.</h1>
              <p className="hero-copy">
                Add your first PDF, Kindle export, EPUB, or scanned book page.
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#faf7f0', color: '#14332a', borderColor: '#faf7f0', padding: '0.5rem 1rem' }}
                  onClick={() => onOpenAddBook('pdf')}
                >
                  <Plus size={14} /> Add Your First Book
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right: Finite 3-Card Daily Reading Ritual Deck (Readwise-inspired) */}
        <section className={`ritual-deck-card ${ritualStep === 3 ? 'completed' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div>
              <div className="section-kicker" style={{ color: 'var(--brand-terracotta)' }}>
                2-Minute Daily Ritual · Recall Before Reveal
              </div>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.12rem', fontWeight: 700, marginBlockStart: '0.1rem' }}>
                {ritualStep === 0 && '1 · 20-Second Context Catch-Up'}
                {ritualStep === 1 && (questionBook?.readingMode === 'reflect' || questionBook?.readingMode === 'leisure' ? '2 · Quick Reflection' : '2 · 30–45s Active Recall')}
                {ritualStep === 2 && '3 · Cross-Book Spark'}
                {ritualStep === 3 && 'Daily Ritual Complete!'}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.7rem', color: 'var(--ink-muted)' }} title="Explanation & Audio Language">
                <Languages size={12} color="var(--brand-forest)" />
                <select
                  aria-label="Explanation and audio language"
                  value={languagePreferences.preferredExplanationLanguage || 'en-IN'}
                  onChange={(e) => {
                    const code = e.target.value as SupportedLanguageCode;
                    const meta = QUICK_LANGUAGES.find((l) => l.code === code) || QUICK_LANGUAGES[0];
                    onSaveLanguagePreferences({
                      preferredExplanationLanguage: code,
                      preferredAudioLanguage: code,
                      preferredTtsSpeaker: meta.speaker,
                    });
                  }}
                  style={{
                    padding: '0.18rem 0.38rem',
                    borderRadius: '7px',
                    border: '1px solid var(--border-hairline)',
                    background: 'var(--bg-paper)',
                    color: 'var(--ink-primary)',
                    fontSize: '0.72rem',
                  }}
                >
                  {QUICK_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
              </label>

              <div className="ritual-progress-dots" aria-label={`Ritual step ${Math.min(3, ritualStep + 1)} of 3`}>
                {[0, 1, 2].map((i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Jump to ritual card ${i + 1}`}
                    onClick={() => {
                      stopCatchUpAudio();
                      setRitualStep(i as 0 | 1 | 2);
                    }}
                    style={{ padding: '0.35rem 0', background: 'transparent', border: 'none' }}
                  >
                    <div
                      className={`ritual-step-bar ${ritualStep > i ? 'done' : ritualStep === i ? 'active' : ''}`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* CARD 1: Spoiler-Free Context Catch-Up */}
          {ritualStep === 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: 1, justifyContent: 'space-between' }}>
              <div style={{ padding: '0.9rem 1rem', borderRadius: '12px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)', fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--ink-primary)' }}>
                {catchUpText || 'Add a book or web article to hear your 20-second spoiler-free context catch-up before reading.'}
              </div>

              {catchUpError && (
                <div style={{ padding: '0.48rem 0.72rem', borderRadius: '8px', background: '#fcebe8', color: '#992d1f', fontSize: '0.76rem' }}>
                  {catchUpError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                {continueBook && (
                  <button type="button" className="btn btn-amber btn-sm" onClick={handlePlayCatchUp} disabled={catchUpLoading}>
                    {catchUpLoading ? (
                      <><Loader2 size={13} className="spin" /> Preparing voice…</>
                    ) : playingCatchUp ? (
                      <><Square size={12} /> Stop Voice</>
                    ) : (
                      <><Volume2 size={13} /> Play 20s Voice Catch-Up</>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginInlineStart: 'auto' }}
                  onClick={() => {
                    stopCatchUpAudio();
                    setRitualStep(1);
                  }}
                >
                  Recall Before Peeking <ArrowRight size={13} />
                </button>
              </div>
            </div>
          )}

          {/* CARD 2: Active 30-45s Voice or Text Recall */}
          {ritualStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', flex: 1, justifyContent: 'space-between' }}>
              <div style={{ padding: '0.85rem 1rem', borderRadius: '12px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', marginBlockEnd: '0.25rem' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--brand-forest)' }}>
                    {questionBook?.title || 'Your Shelf'}
                  </span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                    Explain in your own words before peeking
                  </span>
                </div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.96rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
                  {questionPrompt || 'Open a book to unlock intelligent chapter questions.'}
                </div>
              </div>

              {questionBook && (
                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${cardRecording ? 'btn-coral voice-orb-active' : 'btn-amber'}`}
                    onClick={handleCardMic}
                    disabled={cardBusy}
                    aria-label={cardRecording ? 'Stop recording' : 'Speak 30-45s recall'}
                  >
                    {cardRecording ? (
                      <><Square size={12} /> 00:{String(recordElapsedSec).padStart(2, '0')}</>
                    ) : (
                      <Mic size={14} />
                    )}
                  </button>
                  <input
                    type="text"
                    placeholder="Speak (30–45s) or type in English, Hindi, Kannada, Tamil…"
                    value={cardAnswer}
                    onChange={(e) => setCardAnswer(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !cardBusy && cardAnswer.trim()) handleSubmitCardAnswer(); }}
                    style={{
                      flex: 1,
                      padding: '0.46rem 0.7rem',
                      borderRadius: '9px',
                      border: '1px solid var(--border-strong)',
                      background: 'var(--bg-paper)',
                      fontSize: '0.82rem',
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={cardBusy || !cardAnswer.trim()}
                    onClick={handleSubmitCardAnswer}
                  >
                    {cardBusy ? <Loader2 size={13} className="spin" /> : 'Check'}
                  </button>
                </div>
              )}

              {cardError && (
                <div style={{ padding: '0.48rem 0.72rem', borderRadius: '8px', background: '#fcebe8', color: '#992d1f', fontSize: '0.76rem' }}>
                  {cardError}
                </div>
              )}

              {cardResult && (
                <div style={{ padding: '0.7rem 0.85rem', borderRadius: '10px', background: 'var(--bg-sage-soft)', fontSize: '0.78rem', color: 'var(--ink-primary)', lineHeight: 1.48, display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                  {cardResult.score !== undefined && (
                    <div style={{ fontWeight: 700, color: 'var(--brand-forest)' }}>
                      {cardResult.score}% recall · logged to your review history
                    </div>
                  )}
                  {cardResult.understood ? (
                    <>
                      <div><strong style={{ color: 'var(--brand-forest)' }}>Understood:</strong> {cardResult.understood}</div>
                      {cardResult.missedNuance && (
                        <div><strong style={{ color: 'var(--brand-amber)' }}>Missed / Nuance to Add:</strong> {cardResult.missedNuance}</div>
                      )}
                      {cardResult.practicalPrompt && (
                        <div><strong style={{ color: 'var(--ink-secondary)' }}>One Practical Prompt:</strong> {cardResult.practicalPrompt}</div>
                      )}
                    </>
                  ) : (
                    <div>{cardResult.summary}</div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                {questionBook && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onStartRecall(questionBook)} style={{ fontSize: '0.74rem' }}>
                    More questions…
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginInlineStart: 'auto' }}
                  onClick={() => setRitualStep(2)}
                >
                  {cardResult ? 'Next Card' : 'Skip for Now'} <ArrowRight size={13} />
                </button>
              </div>
            </div>
          )}

          {/* CARD 3: Cross-Book Spark + Complete Ritual */}
          {ritualStep === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: 1, justifyContent: 'space-between' }}>
              {sparks[0] ? (
                <div style={{ padding: '0.88rem 1rem', borderRadius: '12px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <span className={`pill ${sparks[0].type === 'tension' ? 'pill-coral' : 'pill-sage'}`} style={{ alignSelf: 'flex-start', fontSize: '0.68rem' }}>
                    {sparks[0].books.join(' × ')}
                  </span>
                  <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '0.98rem' }}>{sparks[0].headline}</strong>
                  <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
                    {sparks[0].insight}
                  </p>
                </div>
              ) : (
                <div style={{ padding: '0.9rem', borderRadius: '12px', background: 'var(--bg-paper)', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                  Add 2+ books to see unexpected ideas collide across your library.
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleRefreshSparks} disabled={loadingSparks}>
                  <RefreshCw size={12} className={loadingSparks ? 'spin-icon' : ''} /> Fresh link
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    onCompleteDailyRitual();
                    setRitualStep(3);
                  }}
                >
                  <CheckCircle2 size={14} /> Complete Ritual
                </button>
              </div>
            </div>
          )}

          {/* CELEBRATION STATE */}
          {ritualStep === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', flex: 1, justifyContent: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div style={{ inlineSize: '42px', blockSize: '42px', borderRadius: '999px', background: 'linear-gradient(135deg, #176b53, #35b586)', color: '#fff', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                  <CheckCircle2 size={22} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--brand-forest)' }}>
                    Your mind is warmed up for today!
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                    Remember ring closed. Spend 5 calm minutes in your book to close the day.
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {continueBook && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenBook(continueBook.id, false)}>
                    <Play size={12} /> Read {continueBook.title.slice(0, 24)}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setCardResult(null);
                    setCardAnswer('');
                    setRitualStep(0);
                  }}
                >
                  Replay Deck
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Due Check-Ins (de-duplicated against Card 2 when other items exist) */}
      {queuedReviewBooks.length > 0 && (
        <section style={{ marginBlockStart: '1.35rem' }}>
          <div className="section-head" style={{ marginBlockStart: 0 }}>
            <div>
              <div className="section-kicker">Spaced Review Queue</div>
              <h2 className="section-title">Due for a 30-second check-in</h2>
            </div>
            <span className="pill pill-coral">{queuedReviewBooks.length} due</span>
          </div>
          <div className="surface-card queue-list">
            {queuedReviewBooks.map((book) => (
              <div key={book.id} className="queue-row">
                <div style={{ minInlineSize: 0 }}>
                  <strong style={{ fontSize: '0.94rem' }}>{book.title}</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginBlockStart: '0.12rem' }}>
                    {book.chapterTitle}
                    {book.retentionPct !== null ? ` · Last check-in ${book.retentionPct}%` : ''}
                  </div>
                </div>
                <button type="button" className="btn btn-amber btn-sm" onClick={() => onStartRecall(book)}>
                  <Mic size={13} /> Start 30s Recall
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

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
            This clears the sample books, sample takeaways, and starter streak so you can start completely fresh with your own books, PDFs, and web articles. You can restore the sample shelf anytime from Settings.
          </p>
        </div>
        <div className="dialog-footer">
          <button
            type="button"
            className="btn"
            autoFocus
            onClick={() => setConfirmStartFresh(false)}
          >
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
