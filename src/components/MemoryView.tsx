import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookHeart,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  Highlighter,
  Lightbulb,
  Loader2,
  Mic,
  Network,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Tag,
  Timer,
  Trash2,
  Volume2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  Book,
  CrossBookSpark,
  HighlightColor,
  KnowledgeGraphState,
  LanguagePreferences,
  ReadingGoal,
  RecallSession,
  ReviewEvent,
  ReviewSchedule,
  SupportedLanguageCode,
  UserMemory,
  UserMemoryCategory,
} from '../types/mempa';
import {
  computePrismSrsSchedule,
  formatDueLabel,
  formatTimestamp,
  isBookDueNow,
  RECALL_PASS_THRESHOLD,
} from '../lib/srs';
import { getIdeasKeptCount } from '../lib/gamification';
import { addTagToList, removeTagFromList } from '../lib/tags';
import {
  askMyMemory,
  capturePersonalMemory,
  extractUserMemories,
  gradeSingleRecallWithPrism,
  synthesizeBulbulSpeech,
  transcribeRecallWithSaaras,
  type AskMemoryResponse,
} from '../lib/sarvamApi';
import { WavVoiceRecorder } from '../lib/audioRecorder';
import { HIGHLIGHT_PALETTE } from './MathText';
import { IdeaConstellation } from './IdeaConstellation';

type MemoryViewProps = {
  books: Book[];
  recalls: RecallSession[];
  reviewEvents: ReviewEvent[];
  reviewSchedules: ReviewSchedule[];
  sparks: CrossBookSpark[];
  goal: ReadingGoal;
  languagePreferences: LanguagePreferences;
  userMemories: UserMemory[];
  autoLearnMemory: boolean;
  onToggleAutoLearnMemory: (enabled: boolean) => void;
  onAddUserMemories: (
    incoming: Array<Omit<UserMemory, 'id' | 'createdAt' | 'updatedAt'>>,
    showToast?: boolean,
  ) => void;
  onUpdateUserMemory: (memoryId: string, patch: Partial<UserMemory>) => void;
  onDeleteUserMemory: (memoryId: string) => void;
  knowledgeGraph: KnowledgeGraphState;
  onUpdateKnowledgeGraph: (updater: (prev: KnowledgeGraphState) => KnowledgeGraphState) => void;
  bestBlitzCombo: number;
  onStartRecall: (book: Book) => void;
  onOpenBook: (bookId: string) => void;
  onDeleteRecall: (recallId: string) => void;
  onUpdateRecallExample: (recallId: string, example: string) => void;
  onUpdateRecallTags: (recallId: string, tags: string[]) => void;
  onDeleteNote: (bookId: string, noteId: string) => void;
  onCompleteBlitzTurn: (params: {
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
  }) => void;
};

type MemoryTab = 'hub' | 'starmap' | 'blitz';
type KnowledgeFilter = 'all' | 'models' | 'examples' | 'highlights' | 'reflections';

const CATEGORY_META: Record<
  UserMemoryCategory,
  { label: string; short: string; pillClass: string }
> = {
  goal: { label: 'Goal & Context', short: 'Goals', pillClass: 'pill-sage' },
  taste: { label: 'Reading Taste', short: 'Taste', pillClass: 'pill-amber' },
  style: { label: 'Style & Rhythm', short: 'Style', pillClass: 'pill' },
  fact: { label: 'Kept Fact', short: 'Facts', pillClass: 'pill-sage' },
  tension: { label: 'Belief Tension', short: 'Tensions', pillClass: 'pill-amber' },
};

const ASK_LANGUAGES: Array<{ code: SupportedLanguageCode; label: string; speaker: string }> = [
  { code: 'en-IN', label: 'English', speaker: 'simran_en_customer' },
  { code: 'hi-IN', label: 'Hindi / Hinglish', speaker: 'kavya_hi_conversational' },
  { code: 'kn-IN', label: 'Kannada', speaker: 'simran_en_customer' },
  { code: 'ta-IN', label: 'Tamil', speaker: 'simran_en_customer' },
  { code: 'te-IN', label: 'Telugu', speaker: 'simran_en_customer' },
  { code: 'bn-IN', label: 'Bengali', speaker: 'simran_en_customer' },
  { code: 'mr-IN', label: 'Marathi', speaker: 'kavya_hi_conversational' },
];

type BlitzDeckItem = {
  book: Book;
  question: string;
};

const BLITZ_DURATION_SEC = 60;

export function MemoryView({
  books,
  recalls,
  reviewEvents,
  reviewSchedules,
  goal,
  languagePreferences,
  userMemories,
  autoLearnMemory,
  onToggleAutoLearnMemory,
  onAddUserMemories,
  onUpdateUserMemory,
  onDeleteUserMemory,
  knowledgeGraph,
  onUpdateKnowledgeGraph,
  bestBlitzCombo,
  onStartRecall,
  onOpenBook,
  onDeleteRecall,
  onUpdateRecallExample,
  onUpdateRecallTags,
  onDeleteNote,
  onCompleteBlitzTurn,
}: MemoryViewProps) {
  const [subTab, setSubTab] = useState<MemoryTab>('hub');
  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [memCatFilter, setMemCatFilter] = useState<UserMemoryCategory | 'all'>('all');
  const [knowledgeFilter, setKnowledgeFilter] = useState<KnowledgeFilter>('all');

  // Personal Memory actions
  const [syncingMemories, setSyncingMemories] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const [capturingOpen, setCapturingOpen] = useState(false);
  const [captureDraft, setCaptureDraft] = useState('');
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureRecording, setCaptureRecording] = useState(false);
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState('');

  // Ask My Memory (Voice + Text + Audio Readback)
  const [askQuery, setAskQuery] = useState('');
  const [askLang, setAskLang] = useState<SupportedLanguageCode>(
    languagePreferences.preferredExplanationLanguage || 'en-IN',
  );
  const [askBusy, setAskBusy] = useState(false);
  const [askRecording, setAskRecording] = useState(false);
  const [askError, setAskError] = useState('');
  const [askResult, setAskResult] = useState<AskMemoryResponse | null>(null);
  const [askAudioPlaying, setAskAudioPlaying] = useState(false);
  const askAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceRecRef = useRef<WavVoiceRecorder | null>(null);

  // Knowledge Bank inline editing
  const [editingExampleId, setEditingExampleId] = useState<string | null>(null);
  const [exampleDraft, setExampleDraft] = useState('');
  const [taggingRecallId, setTaggingRecallId] = useState<string | null>(null);
  const [recallTagDraft, setRecallTagDraft] = useState('');

  // 60-Second Recall Blitz Arena state
  const [blitzActive, setBlitzActive] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(BLITZ_DURATION_SEC);
  const [blitzIdx, setBlitzIdx] = useState(0);
  const [blitzCombo, setBlitzCombo] = useState(0);
  const [blitzAnsweredCount, setBlitzAnsweredCount] = useState(0);
  const [blitzPassedCount, setBlitzPassedCount] = useState(0);
  const [blitzInput, setBlitzInput] = useState('');
  const [blitzUsedVoice, setBlitzUsedVoice] = useState(false);
  const [blitzRecording, setBlitzRecording] = useState(false);
  const [blitzBusy, setBlitzBusy] = useState(false);
  const [blitzError, setBlitzError] = useState('');
  const [blitzFeedback, setBlitzFeedback] = useState<{
    retentionPct: number;
    passed: boolean;
    plainSummary: string;
    nextReviewLabel: string;
  } | null>(null);
  const [roundFinished, setRoundFinished] = useState(false);
  const blitzRecorderRef = useRef<WavVoiceRecorder | null>(null);

  useEffect(() => {
    if (!blitzActive) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setBlitzActive(false);
          setRoundFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [blitzActive]);

  useEffect(() => {
    return () => {
      askAudioRef.current?.pause();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  const recallEligibleBooks = useMemo(
    () => books.filter((b) => (b.readingMode || 'remember') === 'remember'),
    [books],
  );
  const dueBooks = useMemo(
    () => recallEligibleBooks.filter((b) => isBookDueNow(b)),
    [recallEligibleBooks],
  );

  const scheduleByBook = useMemo(() => {
    const map = new Map<string, ReviewSchedule>();
    for (const s of reviewSchedules) map.set(s.bookId, s);
    return map;
  }, [reviewSchedules]);

  const eventCountByBook = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of reviewEvents) {
      map.set(ev.bookId, (map.get(ev.bookId) || 0) + 1);
    }
    return map;
  }, [reviewEvents]);

  // Evidence-based avg recall strictly from real reviewEvents
  const reviewSampleSize = reviewEvents.length;
  const avgRetention =
    reviewSampleSize > 0
      ? Math.round(reviewEvents.reduce((sum, ev) => sum + ev.retentionPct, 0) / reviewSampleSize)
      : null;
  const ideasKept = getIdeasKeptCount(recalls, books);

  const sortedMemories = useMemo(() => {
    const list =
      memCatFilter === 'all'
        ? userMemories
        : userMemories.filter((m) => m.category === memCatFilter);
    return [...list].sort(
      (a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0),
    );
  }, [userMemories, memCatFilter]);

  const promotedHighlights = useMemo(() => {
    const items: Array<{
      id: string;
      bookId: string;
      bookTitle: string;
      text: string;
      color: HighlightColor;
    }> = [];
    for (const b of books) {
      if (selectedBookId !== 'all' && b.id !== selectedBookId) continue;
      for (let i = 0; i < b.highlights.length; i += 1) {
        const text = b.highlights[i];
        items.push({
          id: `hl-${b.id}-${i}`,
          bookId: b.id,
          bookTitle: b.title,
          text,
          color: b.highlightColors?.[text] || 'amber',
        });
      }
    }
    return items;
  }, [books, selectedBookId]);

  const reflectionNotes = useMemo(
    () =>
      books.flatMap((b) =>
        b.notes
          .filter((n) => n.blockId === 'reflection-journal' && !n.deleted)
          .map((n) => ({
            id: n.id,
            bookId: b.id,
            bookTitle: b.title,
            text: n.text,
            chapterOrSection: n.chapterOrSection,
            pageNumber: n.pageNumber,
            createdAt: n.createdAt,
          })),
      ),
    [books],
  );

  const filteredRecalls = useMemo(() => {
    let list = selectedBookId === 'all' ? recalls : recalls.filter((r) => r.bookId === selectedBookId);
    if (knowledgeFilter === 'examples') {
      list = list.filter((r) => Boolean(r.userApplicationExample?.trim()));
    }
    return list;
  }, [recalls, selectedBookId, knowledgeFilter]);

  const filteredReflections = useMemo(
    () =>
      selectedBookId === 'all'
        ? reflectionNotes
        : reflectionNotes.filter((r) => r.bookId === selectedBookId),
    [reflectionNotes, selectedBookId],
  );

  const blitzDeck: BlitzDeckItem[] = useMemo(() => {
    const ordered = [
      ...dueBooks,
      ...recallEligibleBooks.filter((b) => !isBookDueNow(b)),
    ];
    return ordered.map((book) => ({
      book,
      question:
        book.intelligentQuestions?.[0]?.question ||
        book.recallQuestions?.[0] ||
        `In one crisp sentence, what is the core idea of “${book.title}”?`,
    }));
  }, [dueBooks, recallEligibleBooks]);

  const currentCard = blitzDeck[blitzIdx] || null;

  // --- Ask My Memory Handlers ---
  const stopAskAudio = () => {
    askAudioRef.current?.pause();
    askAudioRef.current = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setAskAudioPlaying(false);
  };

  const handleAskMemory = async (overrideQ?: string) => {
    const q = (overrideQ ?? askQuery).trim();
    if (!q || askBusy) return;
    stopAskAudio();
    setAskBusy(true);
    setAskError('');
    try {
      const res = await askMyMemory({
        question: q,
        responseLanguage: askLang,
        books,
        recalls,
        userMemories,
      });
      setAskResult(res);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Could not search your memory right now.');
    } finally {
      setAskBusy(false);
    }
  };

  const handleToggleAskVoice = async () => {
    if (askRecording) {
      setAskRecording(false);
      setAskBusy(true);
      try {
        const rec = voiceRecRef.current;
        if (!rec) return;
        const recorded = await rec.stop();
        const stt = await transcribeRecallWithSaaras({
          audioBase64: recorded.base64,
          mimeType: recorded.mimeType,
          languageCode: 'unknown',
          mode: 'codemix',
          keyterms: books.flatMap((b) => b.keyterms || []).slice(0, 15),
          bookTitle: 'Personal Memory',
        });
        if (stt.transcript?.trim()) {
          setAskQuery(stt.transcript.trim());
          setAskBusy(false);
          void handleAskMemory(stt.transcript.trim());
          return;
        }
      } catch (err) {
        setAskError(err instanceof Error ? err.message : 'Could not transcribe voice.');
      } finally {
        setAskBusy(false);
      }
      return;
    }

    setAskError('');
    try {
      const rec = new WavVoiceRecorder();
      await rec.start();
      voiceRecRef.current = rec;
      setAskRecording(true);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Microphone unavailable — type your question instead.');
    }
  };

  const handlePlayAskAnswer = async () => {
    if (!askResult?.answer) return;
    if (askAudioPlaying) {
      stopAskAudio();
      return;
    }
    setAskAudioPlaying(true);
    const meta = ASK_LANGUAGES.find((l) => l.code === askLang) || ASK_LANGUAGES[0];
    try {
      const tts = await synthesizeBulbulSpeech({
        text: askResult.answer,
        languageCode: askLang,
        speaker: meta.speaker,
        pace: 1.0,
      });
      if (tts.audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${tts.audioBase64}`);
        askAudioRef.current = audio;
        audio.onended = () => setAskAudioPlaying(false);
        audio.onerror = () => setAskAudioPlaying(false);
        await audio.play();
        return;
      }
    } catch {
      // fall through to browser speech
    }
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(askResult.answer);
      u.lang = askLang;
      u.onend = () => setAskAudioPlaying(false);
      u.onerror = () => setAskAudioPlaying(false);
      window.speechSynthesis.speak(u);
    } else {
      setAskAudioPlaying(false);
    }
  };

  // --- Auto-Learn & Quick Voice/Text Memory Capture Handlers ---
  const handleSyncMemoriesNow = async () => {
    setSyncingMemories(true);
    setSyncNotice('');
    try {
      const res = await extractUserMemories({
        books,
        recalls,
        existingMemories: userMemories,
        goal,
        languagePreferences,
      });
      if (res.memories.length > 0) {
        onAddUserMemories(
          res.memories.map((m) => ({ ...m, autoLearned: true })),
          true,
        );
        setSyncNotice(`Auto-learned ${res.memories.length} new personal memor${res.memories.length === 1 ? 'y' : 'ies'}.`);
      } else {
        setSyncNotice('Your Personal Memory is already up to date with your latest reading.');
      }
    } catch {
      setSyncNotice('Could not refresh memories right now — try again in a moment.');
    } finally {
      setSyncingMemories(false);
    }
  };

  const handleCaptureSubmit = async (overrideText?: string) => {
    const thought = (overrideText ?? captureDraft).trim();
    if (!thought || captureBusy) return;
    setCaptureBusy(true);
    try {
      const res = await capturePersonalMemory({ thought, books });
      onAddUserMemories([{ ...res.memory, pinned: true, autoLearned: false }], true);
      setCaptureDraft('');
      setCapturingOpen(false);
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleToggleCaptureVoice = async () => {
    if (captureRecording) {
      setCaptureRecording(false);
      setCaptureBusy(true);
      try {
        const rec = voiceRecRef.current;
        if (!rec) return;
        const recorded = await rec.stop();
        const stt = await transcribeRecallWithSaaras({
          audioBase64: recorded.base64,
          mimeType: recorded.mimeType,
          languageCode: 'unknown',
          mode: 'codemix',
          keyterms: books.flatMap((b) => b.keyterms || []).slice(0, 15),
          bookTitle: 'Voice Memory',
        });
        if (stt.transcript?.trim()) {
          setCaptureDraft(stt.transcript.trim());
        }
      } finally {
        setCaptureBusy(false);
      }
      return;
    }

    try {
      const rec = new WavVoiceRecorder();
      await rec.start();
      voiceRecRef.current = rec;
      setCaptureRecording(true);
    } catch {
      // mic denied
    }
  };

  // --- 60s Practice Blitz Handlers ---
  const handleStartBlitz = () => {
    if (blitzDeck.length === 0) return;
    setSubTab('blitz');
    setBlitzActive(true);
    setRoundFinished(false);
    setSecondsLeft(BLITZ_DURATION_SEC);
    setBlitzIdx(0);
    setBlitzCombo(0);
    setBlitzAnsweredCount(0);
    setBlitzPassedCount(0);
    setBlitzInput('');
    setBlitzUsedVoice(false);
    setBlitzFeedback(null);
    setBlitzError('');
  };

  const handleToggleBlitzVoice = async () => {
    if (!currentCard) return;
    if (blitzRecording) {
      setBlitzRecording(false);
      setBlitzBusy(true);
      try {
        const rec = blitzRecorderRef.current;
        if (!rec) return;
        const recorded = await rec.stop();
        const stt = await transcribeRecallWithSaaras({
          audioBase64: recorded.base64,
          mimeType: recorded.mimeType,
          languageCode: 'unknown',
          mode: 'codemix',
          keyterms: currentCard.book.keyterms,
          bookTitle: currentCard.book.title,
        });
        setBlitzInput((prev) => (prev ? `${prev} ${stt.transcript}` : stt.transcript));
        setBlitzUsedVoice(true);
      } catch (err) {
        setBlitzError(err instanceof Error ? err.message : 'Could not transcribe audio.');
      } finally {
        setBlitzBusy(false);
      }
      return;
    }

    setBlitzError('');
    try {
      const rec = new WavVoiceRecorder();
      await rec.start();
      blitzRecorderRef.current = rec;
      setBlitzRecording(true);
    } catch (err) {
      setBlitzError(err instanceof Error ? err.message : 'Mic unavailable — type your 1-sentence recall below.');
    }
  };

  const handleGradeBlitzAnswer = async () => {
    if (!currentCard || !blitzInput.trim() || blitzBusy) return;
    setBlitzBusy(true);
    setBlitzError('');
    try {
      const res = await gradeSingleRecallWithPrism({
        bookTitle: currentCard.book.title,
        sourcePassage: currentCard.book.blocks.map((b) => b.text).join('\n'),
        highlights: currentCard.book.highlights,
        userRecall: `Question: ${currentCard.question}\nAnswer: ${blitzInput.trim()}`,
      });
      const srs = computePrismSrsSchedule(res.answers, currentCard.book.nextReviewDays);
      const passed = srs.retentionPct >= RECALL_PASS_THRESHOLD;
      const nextCombo = passed ? blitzCombo + 1 : 0;

      setBlitzCombo(nextCombo);
      setBlitzAnsweredCount((c) => c + 1);
      if (passed) setBlitzPassedCount((c) => c + 1);

      setBlitzFeedback({
        retentionPct: srs.retentionPct,
        passed,
        plainSummary: srs.plainSummary,
        nextReviewLabel: srs.nextReviewLabel,
      });

      onCompleteBlitzTurn({
        bookId: currentCard.book.id,
        promptQuestion: currentCard.question,
        userResponse: blitzInput.trim(),
        inputModality: blitzUsedVoice ? 'voice' : 'text',
        coreIdeaProb: res.answers.core_idea_grasped?.noul,
        masteryScore: res.answers.mastery_level?.score,
        memoryGap: res.answers.memory_gap?.choice,
        modelLatencyMs: res.latencyMs,
        retentionPct: srs.retentionPct,
        nextReviewDays: srs.nextReviewDays,
        combo: nextCombo,
        passed,
        updateSchedule: isBookDueNow(currentCard.book) || currentCard.book.retentionPct === null,
      });
      setBlitzUsedVoice(false);
    } catch (err) {
      setBlitzError(err instanceof Error ? err.message : 'Could not evaluate answer right now.');
    } finally {
      setBlitzBusy(false);
    }
  };

  const handleNextBlitzCard = () => {
    setBlitzFeedback(null);
    setBlitzInput('');
    setBlitzUsedVoice(false);
    if (blitzIdx + 1 < blitzDeck.length) {
      setBlitzIdx((i) => i + 1);
    } else {
      setBlitzActive(false);
      setRoundFinished(true);
    }
  };

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* 1. Memory Overview + Daily Recall Strip + Ask My Memory */}
      <section
        className="surface-card"
        style={{
          padding: '1.15rem 1.3rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--brand-forest)' }}>
              Personal Memory &amp; Second Brain
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.55rem', flexWrap: 'wrap' }}>
              <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.24rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                {userMemories.length} personal memor{userMemories.length === 1 ? 'y' : 'ies'} · {ideasKept} {ideasKept === 1 ? 'idea' : 'ideas'} kept
              </span>
              <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                {avgRetention !== null
                  ? `· ${avgRetention}% avg recall · ${reviewSampleSize} ${reviewSampleSize === 1 ? 'review' : 'reviews'}`
                  : '· No reviews yet'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {dueBooks.length > 0 ? (
              <span className="pill pill-amber">
                <Clock size={12} /> {dueBooks.length} due today
              </span>
            ) : (
              <span className="pill pill-sage">
                <CheckCircle2 size={12} /> All reviews caught up
              </span>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleStartBlitz}
              disabled={blitzDeck.length === 0}
            >
              <Zap size={13} /> Start 60s Practice
            </button>
          </div>
        </div>

        {/* Ask My Memory Bar (Voice + Text, Cross-Lingual, Grounded strictly in your shelf) */}
        <div
          style={{
            padding: '0.72rem 0.85rem',
            borderRadius: '12px',
            background: 'var(--bg-paper)',
            border: '1px solid var(--border-hairline)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <Search size={15} color="var(--brand-forest)" />
            <input
              type="text"
              placeholder="Ask your memory anything you've read (e.g., “What have I read about decision biases or leverage?”)…"
              value={askQuery}
              onChange={(e) => setAskQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAskMemory();
              }}
              style={{
                flex: '1 1 260px',
                border: 'none',
                background: 'transparent',
                outline: 'none',
                fontSize: '0.86rem',
                color: 'var(--ink-primary)',
              }}
            />
            <select
              aria-label="Answer language"
              value={askLang}
              onChange={(e) => setAskLang(e.target.value as SupportedLanguageCode)}
              style={{
                padding: '0.28rem 0.5rem',
                borderRadius: '8px',
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-card)',
                fontSize: '0.75rem',
                color: 'var(--ink-secondary)',
              }}
            >
              {ASK_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
            <button
              type="button"
              className={`btn btn-sm ${askRecording ? 'btn-amber' : ''}`}
              onClick={handleToggleAskVoice}
              disabled={askBusy}
              title="Ask by voice in English, Hindi, Kannada, Tamil, or Hinglish"
            >
              {askRecording ? <Square size={12} /> : <Mic size={13} />}
              {askRecording ? 'Stop' : 'Speak'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleAskMemory()}
              disabled={askBusy || !askQuery.trim()}
            >
              {askBusy ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
              {askBusy ? 'Recalling…' : 'Ask Memory'}
            </button>
          </div>

          {askError && <div style={{ fontSize: '0.78rem', color: '#992d1f' }}>{askError}</div>}

          {askResult && (
            <div
              style={{
                padding: '0.8rem 0.95rem',
                borderRadius: '10px',
                background: askResult.notFound ? 'var(--bg-subtle)' : 'var(--bg-sage-soft)',
                border: '1px solid rgba(23, 107, 83, 0.2)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem' }}>
                <div style={{ fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--ink-primary)' }}>
                  {askResult.answer}
                </div>
                <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                    onClick={handlePlayAskAnswer}
                  >
                    <Volume2 size={12} /> {askAudioPlaying ? 'Stop' : 'Listen'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '0.2rem' }}
                    aria-label="Clear memory answer"
                    onClick={() => {
                      stopAskAudio();
                      setAskResult(null);
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              {askResult.citations.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {askResult.citations.map((c) => (
                    <button
                      key={c.bookId}
                      type="button"
                      className="book-col-tag"
                      style={{ marginBlockStart: 0 }}
                      onClick={() => onOpenBook(c.bookId)}
                      title={c.snippet}
                    >
                      <BookOpen size={11} />
                      <span>{c.title}</span>
                    </button>
                  ))}
                </div>
              )}

              {askResult.followUpPrompt && (
                <div style={{ fontSize: '0.77rem', color: 'var(--brand-forest)', fontWeight: 500 }}>
                  Next step: {askResult.followUpPrompt}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3 Clean Primary Tabs */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${subTab === 'hub' ? 'btn-primary' : ''}`}
              onClick={() => setSubTab('hub')}
            >
              <Brain size={13} /> Memory Hub
            </button>
            <button
              type="button"
              className={`btn btn-sm ${subTab === 'starmap' ? 'btn-primary' : ''}`}
              onClick={() => setSubTab('starmap')}
            >
              <Network size={13} /> Star Map
            </button>
            <button
              type="button"
              className={`btn btn-sm ${subTab === 'blitz' ? 'btn-primary' : ''}`}
              onClick={() => setSubTab('blitz')}
            >
              <Zap size={13} /> 60s Practice
            </button>
          </div>
          {subTab === 'hub' && (
            <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
              Your personal memory automatically personalizes Today, Reader &amp; Backlog Rescue
            </span>
          )}
        </div>
      </section>

      {/* TAB 1: UNIFIED AI-NATIVE MEMORY HUB */}
      {subTab === 'hub' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Section A: What Mempa Knows About You (Auto-Learned Personal Memory) */}
          <section className="surface-card" style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
                  Personal Profile &amp; Preferences
                </div>
                <h2 style={{ margin: '0.12rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.18rem', fontWeight: 700 }}>
                  What Mempa Knows About You
                </h2>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${autoLearnMemory ? '' : 'btn-ghost'}`}
                  style={{
                    fontSize: '0.74rem',
                    borderColor: autoLearnMemory ? 'var(--brand-forest)' : undefined,
                    color: autoLearnMemory ? 'var(--brand-forest)' : 'var(--ink-muted)',
                  }}
                  onClick={() => onToggleAutoLearnMemory(!autoLearnMemory)}
                  title="Automatically learn durable preferences & goals as you read and reflect"
                >
                  <Sparkles size={12} /> Auto-Learn: {autoLearnMemory ? 'On' : 'Paused'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleSyncMemoriesNow}
                  disabled={syncingMemories}
                >
                  {syncingMemories ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
                  {syncingMemories ? 'Learning…' : 'Sync Memory'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setCapturingOpen((v) => !v)}
                >
                  <Plus size={13} /> Speak / Add Memory
                </button>
              </div>
            </div>

            {syncNotice && (
              <div style={{ fontSize: '0.78rem', color: 'var(--brand-forest)', background: 'var(--bg-sage-soft)', padding: '0.45rem 0.72rem', borderRadius: '8px' }}>
                {syncNotice}
              </div>
            )}

            {/* Quick Voice / Text Personal Memory Capture Drawer */}
            {capturingOpen && (
              <div
                style={{
                  padding: '0.8rem 0.95rem',
                  borderRadius: '11px',
                  background: 'var(--bg-paper)',
                  border: '1px solid var(--brand-forest)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--brand-forest)' }}>
                  Share a goal, preference, life rule, or thought (speak in English, Hindi, Kannada, Tamil, or type):
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    autoFocus
                    placeholder="e.g., “I'm building an AI product and want practical mental models over theory”"
                    value={captureDraft}
                    onChange={(e) => setCaptureDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleCaptureSubmit();
                    }}
                    style={{
                      flex: '1 1 240px',
                      padding: '0.46rem 0.7rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border-strong)',
                      background: 'var(--bg-card)',
                      fontSize: '0.84rem',
                    }}
                  />
                  <button
                    type="button"
                    className={`btn btn-sm ${captureRecording ? 'btn-amber' : ''}`}
                    onClick={handleToggleCaptureVoice}
                    disabled={captureBusy}
                  >
                    {captureRecording ? <Square size={12} /> : <Mic size={13} />}
                    {captureRecording ? 'Stop Mic' : 'Voice'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleCaptureSubmit()}
                    disabled={captureBusy || !captureDraft.trim()}
                  >
                    {captureBusy ? 'Saving…' : 'Remember This'}
                  </button>
                </div>
              </div>
            )}

            {/* Memory Category Filter Chips */}
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${memCatFilter === 'all' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setMemCatFilter('all')}
              >
                All ({userMemories.length})
              </button>
              {(Object.keys(CATEGORY_META) as UserMemoryCategory[]).map((cat) => {
                const count = userMemories.filter((m) => m.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    className={`btn btn-sm ${memCatFilter === cat ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setMemCatFilter(cat)}
                  >
                    {CATEGORY_META[cat].short}{count > 0 ? ` (${count})` : ''}
                  </button>
                );
              })}
            </div>

            {sortedMemories.length === 0 ? (
              <div style={{ padding: '1.2rem', borderRadius: '10px', background: 'var(--bg-paper)', textAlign: 'center', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                No personal memories in this category yet. Click <strong>Sync Memory</strong> to auto-learn from your reading, or add one manually!
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '0.75rem' }}>
                {sortedMemories.map((mem) => {
                  const meta = CATEGORY_META[mem.category] || CATEGORY_META.fact;
                  const sourceBook = mem.sourceBookId ? bookMap.get(mem.sourceBookId) : null;
                  const isEditing = editingMemId === mem.id;
                  return (
                    <article
                      key={mem.id}
                      style={{
                        padding: '0.88rem 0.98rem',
                        borderRadius: '12px',
                        background: mem.pinned ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
                        border: mem.pinned
                          ? '1px solid rgba(23, 107, 83, 0.34)'
                          : '1px solid var(--border-hairline)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.45rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                        <span className={`pill ${meta.pillClass}`} style={{ fontSize: '0.67rem', padding: '0.08rem 0.45rem' }}>
                          {meta.label}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.18rem' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.18rem', color: mem.pinned ? 'var(--brand-forest)' : 'var(--ink-muted)' }}
                            title={mem.pinned ? 'Unpin memory' : 'Pin memory (prioritized for AI personalization)'}
                            aria-label={mem.pinned ? 'Unpin memory' : 'Pin memory'}
                            onClick={() => onUpdateUserMemory(mem.id, { pinned: !mem.pinned })}
                          >
                            <Pin size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.18rem', color: 'var(--ink-muted)' }}
                            title="Edit memory"
                            aria-label="Edit memory"
                            onClick={() => {
                              setEditingMemId(mem.id);
                              setEditingMemText(mem.content);
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.18rem', color: '#a33223' }}
                            title="Forget this memory"
                            aria-label="Forget memory"
                            onClick={() => onDeleteUserMemory(mem.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {isEditing ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <textarea
                            rows={2}
                            autoFocus
                            value={editingMemText}
                            onChange={(e) => setEditingMemText(e.target.value)}
                            style={{
                              inlineSize: '100%',
                              padding: '0.42rem 0.55rem',
                              borderRadius: '8px',
                              border: '1px solid var(--brand-forest)',
                              background: 'var(--bg-card)',
                              fontSize: '0.82rem',
                            }}
                          />
                          <div style={{ display: 'flex', gap: '0.3rem' }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                if (editingMemText.trim()) {
                                  onUpdateUserMemory(mem.id, { content: editingMemText.trim() });
                                }
                                setEditingMemId(null);
                              }}
                            >
                              <Check size={12} /> Save
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingMemId(null)}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.86rem', lineHeight: 1.48, color: 'var(--ink-primary)', fontWeight: 500 }}>
                          {mem.content}
                        </div>
                      )}

                      <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginBlockStart: 'auto', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                        <span>{mem.evidence}</span>
                        {sourceBook && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.05rem 0.35rem', fontSize: '0.69rem', color: 'var(--brand-forest)' }}
                            onClick={() => onOpenBook(sourceBook.id)}
                          >
                            Open →
                          </button>
                        )}
                      </div>

                      {(mem.tags || []).length > 0 && (
                        <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                          {(mem.tags || []).map((t) => (
                            <span key={t} style={{ fontSize: '0.67rem', color: 'var(--brand-forest)', opacity: 0.85 }}>
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section B: Knowledge Bank (Facts, Mental Models, Applications & Color Highlights) */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.14rem', fontWeight: 700, marginInlineEnd: '0.4rem' }}>
                  Knowledge Bank
                </span>
                {(
                  [
                    ['all', 'All'],
                    ['models', `Mental Models (${recalls.length})`],
                    ['examples', 'My Examples'],
                    ['highlights', `Highlights (${promotedHighlights.length})`],
                    ['reflections', `Reflections (${filteredReflections.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-sm ${knowledgeFilter === id ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setKnowledgeFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter knowledge by book"
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                style={{
                  padding: '0.32rem 0.58rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-hairline)',
                  background: 'var(--bg-card)',
                  fontSize: '0.78rem',
                }}
              >
                <option value="all">All books &amp; articles</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>{b.title}</option>
                ))}
              </select>
            </div>

            {/* Color-Tagged Highlights Section (when viewing All or Highlights) */}
            {(knowledgeFilter === 'highlights' || (knowledgeFilter === 'all' && promotedHighlights.length > 0)) && (
              <div className="surface-card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Highlighter size={12} /> Color-Tagged Highlights ({promotedHighlights.length})
                </div>
                {promotedHighlights.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                    Select any line inside Reader to highlight in Amber, Sage, Rose, or Sky.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.55rem' }}>
                    {promotedHighlights
                      .slice(0, knowledgeFilter === 'highlights' ? 40 : 6)
                      .map((hl) => {
                        const pal = HIGHLIGHT_PALETTE[hl.color] || HIGHLIGHT_PALETTE.amber;
                        return (
                          <button
                            key={hl.id}
                            type="button"
                            onClick={() => onOpenBook(hl.bookId)}
                            style={{
                              textAlign: 'left',
                              padding: '0.7rem 0.85rem',
                              borderRadius: '10px',
                              background: 'var(--bg-paper)',
                              border: '1px solid var(--border-hairline)',
                              borderInlineStart: `3.5px solid ${pal.dot}`,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.3rem',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.86rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
                              “{hl.text}”
                            </div>
                            <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <span>{hl.bookTitle}</span>
                              <span style={{ color: pal.ink, background: pal.bg, padding: '0.04rem 0.36rem', borderRadius: '999px', fontSize: '0.64rem', fontWeight: 600 }}>
                                {pal.label.split(' ')[0]}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {/* Structured Recall Takeaways / Mental Models */}
            {(knowledgeFilter === 'all' || knowledgeFilter === 'models' || knowledgeFilter === 'examples') && (
              filteredRecalls.length === 0 ? (
                knowledgeFilter !== 'all' && (
                  <div className="surface-card" style={{ padding: '1.6rem', textAlign: 'center', color: 'var(--ink-muted)', fontSize: '0.86rem' }}>
                    {knowledgeFilter === 'examples'
                      ? 'No personal examples saved yet. Click “+ Add My Example / Application” on any takeaway.'
                      : 'No recall takeaways yet. Complete a 30-second recall after reading to build your Knowledge Bank!'}
                  </div>
                )
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  {filteredRecalls.map((rec) => {
                    const srs = computePrismSrsSchedule(rec.prismAnswers);
                    const sched = scheduleByBook.get(rec.bookId);
                    const attempts = eventCountByBook.get(rec.bookId) || 1;
                    const sourceAnchor = [
                      rec.chapterOrSection || rec.chapterTitle,
                      rec.pageNumber && rec.pageNumber > 0 ? `p. ${rec.pageNumber}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <article key={rec.id} className="surface-card" style={{ padding: '1.1rem 1.2rem', display: 'flex', flexDirection: 'column', gap: '0.58rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <Lightbulb size={14} color="var(--brand-forest)" />
                            <button
                              type="button"
                              onClick={() => onOpenBook(rec.bookId)}
                              style={{ background: 'transparent', border: 'none', padding: 0, fontFamily: 'var(--font-serif)', fontSize: '1.04rem', fontWeight: 700, color: 'var(--ink-primary)' }}
                            >
                              {rec.bookTitle}
                            </button>
                            <span className={`pill ${rec.retentionPct >= RECALL_PASS_THRESHOLD ? 'pill-sage' : 'pill-amber'}`}>
                              {srs.masteryLabel} · {rec.retentionPct}%
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>{formatTimestamp(rec.createdAt)}</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              aria-label="Delete takeaway"
                              style={{ padding: '0.2rem' }}
                              onClick={() => onDeleteRecall(rec.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.73rem' }}>
                          <button
                            type="button"
                            className="book-col-tag"
                            style={{ marginBlockStart: 0 }}
                            onClick={() => onOpenBook(rec.bookId)}
                            title="Open source in Reader"
                          >
                            <BookOpen size={11} />
                            <span>{sourceAnchor}</span>
                          </button>
                          <span style={{ color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            <Clock size={11} /> Next review: <strong>{formatDueLabel(sched?.dueAt)}</strong> · {attempts} {attempts === 1 ? 'attempt' : 'attempts'}
                          </span>
                        </div>

                        {/* Takeaway Tags */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'wrap' }}>
                          {(rec.tags || []).map((t) => (
                            <span key={t} className="pill" style={{ fontSize: '0.68rem', padding: '0.08rem 0.42rem', gap: '0.2rem' }}>
                              #{t}
                              <button
                                type="button"
                                aria-label={`Remove tag ${t}`}
                                onClick={() => onUpdateRecallTags(rec.id, removeTagFromList(rec.tags, t))}
                                style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', display: 'inline-flex' }}
                              >
                                <X size={10} />
                              </button>
                            </span>
                          ))}
                          {taggingRecallId === rec.id ? (
                            <input
                              type="text"
                              autoFocus
                              placeholder="Add #tag…"
                              value={recallTagDraft}
                              onChange={(e) => setRecallTagDraft(e.target.value)}
                              onBlur={() => {
                                if (recallTagDraft.trim()) onUpdateRecallTags(rec.id, addTagToList(rec.tags, recallTagDraft));
                                setTaggingRecallId(null);
                                setRecallTagDraft('');
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ',') {
                                  e.preventDefault();
                                  if (recallTagDraft.trim()) onUpdateRecallTags(rec.id, addTagToList(rec.tags, recallTagDraft));
                                  setTaggingRecallId(null);
                                  setRecallTagDraft('');
                                }
                                if (e.key === 'Escape') {
                                  setTaggingRecallId(null);
                                  setRecallTagDraft('');
                                }
                              }}
                              style={{ inlineSize: '115px', padding: '0.14rem 0.42rem', borderRadius: '7px', border: '1px solid var(--brand-forest)', background: 'var(--bg-card)', fontSize: '0.71rem' }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '0.08rem 0.38rem', fontSize: '0.68rem', color: 'var(--ink-muted)' }}
                              onClick={() => {
                                setTaggingRecallId(rec.id);
                                setRecallTagDraft('');
                              }}
                            >
                              <Tag size={10} /> + Tag
                            </button>
                          )}
                        </div>

                        <div style={{ padding: '0.68rem 0.9rem', borderRadius: '10px', background: 'var(--bg-sage-soft)', color: '#184432', fontSize: '0.89rem', fontWeight: 500 }}>
                          “{rec.memoryCrystal}”
                        </div>

                        <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                          <strong>Your explanation:</strong> {rec.transcript}
                        </div>

                        {(rec.understood || rec.missedNuance || rec.companionReply) && (
                          <div style={{ padding: '0.6rem 0.85rem', borderRadius: '9px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)', fontSize: '0.8rem', color: 'var(--ink-secondary)', lineHeight: 1.48, display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            {rec.understood && <div><strong style={{ color: 'var(--brand-forest)' }}>Understood:</strong> {rec.understood}</div>}
                            {rec.missedNuance && <div><strong style={{ color: 'var(--brand-amber)' }}>Missed / Nuance to Add:</strong> {rec.missedNuance}</div>}
                            {!rec.understood && rec.companionReply && <div><strong>Coaching feedback:</strong> {rec.companionReply}</div>}
                          </div>
                        )}

                        {editingExampleId === rec.id ? (
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <input
                              type="text"
                              autoFocus
                              placeholder="Respond with your own real-life example or decision…"
                              value={exampleDraft}
                              onChange={(e) => setExampleDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  onUpdateRecallExample(rec.id, exampleDraft);
                                  setEditingExampleId(null);
                                }
                              }}
                              style={{ flex: 1, minInlineSize: '220px', padding: '0.42rem 0.65rem', borderRadius: '8px', border: '1px solid var(--brand-forest)', background: 'var(--bg-card)', fontSize: '0.81rem' }}
                            />
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                onUpdateRecallExample(rec.id, exampleDraft);
                                setEditingExampleId(null);
                              }}
                            >
                              Save
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingExampleId(null)}>
                              Cancel
                            </button>
                          </div>
                        ) : rec.userApplicationExample ? (
                          <div style={{ padding: '0.52rem 0.78rem', borderRadius: '9px', background: 'var(--bg-amber-soft)', fontSize: '0.81rem', color: 'var(--ink-primary)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                            <span><strong>My example / application:</strong> {rec.userApplicationExample}</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '0.1rem 0.35rem', fontSize: '0.7rem' }}
                              onClick={() => {
                                setEditingExampleId(rec.id);
                                setExampleDraft(rec.userApplicationExample || '');
                              }}
                            >
                              Edit
                            </button>
                          </div>
                        ) : (
                          <div>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ fontSize: '0.75rem', borderStyle: 'dashed', color: 'var(--brand-forest)' }}
                              onClick={() => {
                                setEditingExampleId(rec.id);
                                setExampleDraft('');
                              }}
                            >
                              + Add My Example / Application
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )
            )}

            {/* Reflections */}
            {(knowledgeFilter === 'all' || knowledgeFilter === 'reflections') && filteredReflections.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {filteredReflections.map((item) => {
                  const [firstLine, ...restLines] = item.text.split('\n');
                  const hasPrompt = firstLine.startsWith('Q: ') && restLines.length > 0;
                  const promptLine = hasPrompt ? firstLine.replace(/^Q:\s*/, '') : null;
                  const answerBody = hasPrompt ? restLines.join('\n') : item.text;
                  return (
                    <article key={item.id} className="surface-card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <BookHeart size={14} color="#824b17" />
                          <button
                            type="button"
                            onClick={() => onOpenBook(item.bookId)}
                            style={{ background: 'transparent', border: 'none', padding: 0, fontFamily: 'var(--font-serif)', fontSize: '1rem', fontWeight: 700, color: 'var(--ink-primary)' }}
                          >
                            {item.bookTitle}
                          </button>
                          <span className="pill">Reflection</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>{formatTimestamp(item.createdAt)}</span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label="Delete reflection"
                            style={{ padding: '0.2rem' }}
                            onClick={() => onDeleteNote(item.bookId, item.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      {promptLine && <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--brand-forest)' }}>{promptLine}</div>}
                      <div style={{ fontSize: '0.86rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>{answerBody}</div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : subTab === 'starmap' ? (
        /* TAB 2: FULL COSMIC STAR MAP CONSTELLATION */
        <IdeaConstellation
          books={books}
          recalls={recalls}
          reviewEvents={reviewEvents}
          graph={knowledgeGraph}
          selectedBookFilterId={selectedBookId}
          onSelectBookFilter={setSelectedBookId}
          onOpenBook={onOpenBook}
          onStartRecall={onStartRecall}
          onUpdateGraph={onUpdateKnowledgeGraph}
        />
      ) : (
        /* TAB 3: FOCUSED 60-SECOND RECALL BLITZ ARENA */
        <section className="prism-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#7de0b2' }}>
                <Zap size={12} style={{ display: 'inline', verticalAlign: '-1px' }} /> 60-Second Recall Practice
              </div>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', marginBlockStart: '0.2rem' }}>
                {blitzActive && currentCard
                  ? `${currentCard.book.title} (${blitzIdx + 1}/${blitzDeck.length})`
                  : roundFinished
                    ? 'Round Complete'
                    : `${blitzDeck.length} book${blitzDeck.length === 1 ? '' : 's'} ready for timed practice`}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span
                className="pill"
                style={{
                  background: secondsLeft <= 10 && blitzActive ? '#5a211b' : '#263930',
                  borderColor: secondsLeft <= 10 && blitzActive ? '#c64b3b' : '#3a594a',
                  color: secondsLeft <= 10 && blitzActive ? '#ffb3a7' : '#8be6b9',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <Timer size={13} /> 00:{String(secondsLeft).padStart(2, '0')}
              </span>
              {(blitzCombo > 0 || bestBlitzCombo > 0) && (
                <span className="pill" style={{ background: '#263930', borderColor: '#3a594a', color: '#f6d27d' }}>
                  <Flame size={13} /> Combo: {blitzCombo}×{bestBlitzCombo > 0 ? ` (Best ${bestBlitzCombo}×)` : ''}
                </span>
              )}
            </div>
          </div>

          {blitzActive && (
            <div style={{ blockSize: '4px', borderRadius: '999px', background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
              <div
                style={{
                  blockSize: '100%',
                  width: `${Math.round((secondsLeft / BLITZ_DURATION_SEC) * 100)}%`,
                  background: secondsLeft <= 10 ? '#e06453' : '#63e2a6',
                  transition: 'width 900ms linear',
                }}
              />
            </div>
          )}

          {blitzDeck.length === 0 ? (
            <div style={{ fontSize: '0.88rem', color: '#b4c9be' }}>
              Start reading a book set to “Remember Key Ideas” to unlock 60-second recall practice.
            </div>
          ) : !blitzActive && !roundFinished ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ fontSize: '0.88rem', color: '#cde2d7', maxInlineSize: '58ch', lineHeight: 1.5 }}>
                Speak or type crisp 1-sentence answers before the clock runs out. Every attempt logs into your review history and updates your schedule.
              </div>
              <button
                type="button"
                className="btn"
                style={{ background: '#f5ce79', borderColor: '#f5ce79', color: '#2b1e08' }}
                onClick={handleStartBlitz}
              >
                <Play size={14} /> Start 60-Second Round
              </button>
            </div>
          ) : roundFinished ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', padding: '0.75rem', borderRadius: '10px', background: 'rgba(255,255,255,0.06)' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1rem', color: '#f5ce79' }}>
                  {blitzPassedCount} of {blitzAnsweredCount} recalled · Best combo {Math.max(blitzCombo, bestBlitzCombo)}×
                </div>
                <div style={{ fontSize: '0.8rem', color: '#b9d4c6', marginBlockStart: '0.2rem' }}>
                  Spaced-review schedules and recall average updated automatically.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: '#f5ce79', borderColor: '#f5ce79', color: '#2b1e08' }}
                onClick={handleStartBlitz}
              >
                <RotateCcw size={13} /> Play Again
              </button>
            </div>
          ) : currentCard ? (
            <>
              <div style={{ padding: '0.85rem 1rem', borderRadius: '11px', background: 'rgba(255,255,255,0.07)', fontFamily: 'var(--font-serif)', fontSize: '1.05rem', lineHeight: 1.48 }}>
                {currentCard.question}
              </div>

              <textarea
                rows={2}
                placeholder="Speak or type your 1-sentence recall…"
                value={blitzInput}
                onChange={(e) => setBlitzInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !blitzFeedback) {
                    e.preventDefault();
                    void handleGradeBlitzAnswer();
                  }
                }}
                style={{
                  inlineSize: '100%',
                  padding: '0.7rem 0.85rem',
                  borderRadius: '10px',
                  border: '1px solid rgba(255,255,255,0.18)',
                  background: 'rgba(10, 18, 14, 0.55)',
                  color: '#f2f7f4',
                  fontSize: '0.88rem',
                }}
              />

              {blitzError && <div style={{ fontSize: '0.78rem', color: '#ffb3a7' }}>{blitzError}</div>}

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    background: blitzRecording ? '#c64b3b' : '#263a31',
                    borderColor: blitzRecording ? '#e06453' : '#3a594a',
                    color: '#fff',
                  }}
                  onClick={handleToggleBlitzVoice}
                  disabled={blitzBusy}
                >
                  {blitzRecording ? <Square size={12} /> : <Mic size={13} />}
                  {blitzRecording ? 'Stop Mic' : 'Speak Answer'}
                </button>

                {!blitzFeedback ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#42b883', borderColor: '#42b883', color: '#0f1f18' }}
                    onClick={handleGradeBlitzAnswer}
                    disabled={blitzBusy || !blitzInput.trim()}
                  >
                    {blitzBusy ? 'Checking…' : 'Check Answer'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#f5ce79', borderColor: '#f5ce79', color: '#2b1e08' }}
                    onClick={handleNextBlitzCard}
                  >
                    {blitzIdx + 1 >= blitzDeck.length ? 'Finish Round →' : 'Next Question →'}
                  </button>
                )}
              </div>

              {blitzFeedback && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0.7rem 0.9rem',
                    borderRadius: '10px',
                    background: blitzFeedback.passed ? 'rgba(66, 184, 131, 0.16)' : 'rgba(226, 132, 76, 0.16)',
                    border: `1px solid ${blitzFeedback.passed ? 'rgba(125,224,178,0.35)' : 'rgba(242,174,108,0.35)'}`,
                    fontSize: '0.82rem',
                  }}
                >
                  {blitzFeedback.passed ? <CheckCircle2 size={15} color="#7de0b2" /> : <XCircle size={15} color="#f2ae6c" />}
                  <span>
                    <strong>{blitzFeedback.passed ? 'Passed' : 'Needs review'} ({blitzFeedback.retentionPct}%)</strong> — {blitzFeedback.plainSummary}
                  </span>
                </div>
              )}
            </>
          ) : null}
        </section>
      )}

      {/* 3. Review Schedule by Book (always below Memory Hub & Star Map) */}
      {subTab !== 'blitz' && recallEligibleBooks.length > 0 && (
        <details className="surface-card" style={{ padding: '0.95rem 1.2rem' }} open={recallEligibleBooks.length <= 4}>
          <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.88rem', color: 'var(--ink-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Compass size={14} color="var(--brand-forest)" />
            Review Schedule by Book ({recallEligibleBooks.length} {recallEligibleBooks.length === 1 ? 'book' : 'books'} · {reviewEvents.length} logged review{reviewEvents.length === 1 ? '' : 's'})
          </summary>
          <div className="queue-list" style={{ marginBlockStart: '0.65rem' }}>
            {recallEligibleBooks.map((book) => {
              const sched = scheduleByBook.get(book.id);
              const bookEvents = reviewEvents.filter((e) => e.bookId === book.id);
              return (
                <div key={book.id} className="queue-row" style={{ paddingInline: 0 }}>
                  <div>
                    <strong style={{ fontSize: '0.92rem' }}>{book.title}</strong>
                    <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginBlockStart: '0.14rem' }}>
                      <Clock size={11} /> {formatDueLabel(sched?.dueAt || book.dueAt)}
                      {sched
                        ? ` · ${sched.reviewCount} review${sched.reviewCount === 1 ? '' : 's'} · ${sched.intervalDays}d interval`
                        : bookEvents.length > 0
                          ? ` · ${bookEvents.length} review${bookEvents.length === 1 ? '' : 's'}`
                          : ' · Not tested yet'}
                      {book.retentionPct !== null ? ` · Last recall ${book.retentionPct}%` : ''}
                    </div>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => onStartRecall(book)}>
                    <Mic size={12} /> Check-In
                  </button>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
}
