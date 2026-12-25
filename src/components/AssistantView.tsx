import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookHeart,
  BookOpen,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Globe,
  Highlighter,
  Layers,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Mic,
  Network,
  Play,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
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
  AssistantConversation,
  AssistantMessage,
  AssistantScope,
  Book,
  DailyLogEntry,
  HighlightColor,
  KnowledgeBrief,
  KnowledgeGraphState,
  LanguagePreferences,
  ReaderJumpTarget,
  ReadingSessionRecord,
  RecallSession,
  ReviewEvent,
  ReviewSchedule,
  SupportedLanguageCode,
  UserMemory,
} from '../types/mempa';
import {
  computeHonestImpactMetrics,
  inferSourceType,
  SOURCE_TYPE_META,
} from '../lib/coach';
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
  discussWithAssistant,
  gradeSingleRecallWithPrism,
  synthesizeBulbulSpeech,
  transcribeRecallWithSaaras,
} from '../lib/sarvamApi';
import { WavVoiceRecorder } from '../lib/audioRecorder';
import { HIGHLIGHT_PALETTE } from './MathText';
import { KnowledgeBriefPanel } from './KnowledgeBriefPanel';
import { IdeaConstellation } from './IdeaConstellation';

export type AssistantSubTab = 'chat' | 'synthesis' | 'ideas' | 'connections';

type AssistantViewProps = {
  books: Book[];
  recalls: RecallSession[];
  reviewEvents: ReviewEvent[];
  reviewSchedules: ReviewSchedule[];
  dailyLog?: Record<string, DailyLogEntry>;
  readingSessions?: ReadingSessionRecord[];
  daysReadThisWeek: number;
  languagePreferences: LanguagePreferences;
  userMemories: UserMemory[];
  personalizationEnabled: boolean;
  knowledgeBriefs: KnowledgeBrief[];
  assistantThreads: AssistantConversation[];
  knowledgeGraph: KnowledgeGraphState;
  bestBlitzCombo: number;
  initialSubTab?: AssistantSubTab;
  initialFocusBookId?: string | null;
  onClearInitialFocus?: () => void;
  onStartRecall: (book: Book) => void;
  onOpenBook: (bookId: string, jump?: Omit<ReaderJumpTarget, 'bookId'>) => void;
  onSaveThread: (thread: AssistantConversation) => void;
  onDeleteThread: (threadId: string) => void;
  onSaveBrief: (brief: KnowledgeBrief) => void;
  onUpdateBrief: (briefId: string, patch: Partial<KnowledgeBrief>) => void;
  onDeleteBrief: (briefId: string) => void;
  onSaveAssistantNote: (bookId: string, text: string) => void;
  onSaveAssistantTakeaway: (params: {
    bookId: string;
    chapterOrSection: string;
    pageNumber?: number;
    sourceQuote?: string;
    takeawayText: string;
    userNote?: string;
  }) => void;
  onDeleteRecall: (recallId: string) => void;
  onUpdateRecallExample: (recallId: string, example: string) => void;
  onToggleRecallApplied: (recallId: string) => void;
  onUpdateRecallTags: (recallId: string, tags: string[]) => void;
  onDeleteNote: (bookId: string, noteId: string) => void;
  onUpdateKnowledgeGraph: (updater: (prev: KnowledgeGraphState) => KnowledgeGraphState) => void;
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

type KnowledgeFilter = 'all' | 'models' | 'examples' | 'highlights' | 'reflections';

const ASSISTANT_LANGUAGES: Array<{ code: SupportedLanguageCode; label: string; speaker: string }> = [
  { code: 'en-IN', label: 'English', speaker: 'simran_en_customer' },
  { code: 'hi-IN', label: 'Hindi / Hinglish', speaker: 'kavya_hi_conversational' },
  { code: 'kn-IN', label: 'Kannada', speaker: 'simran_en_customer' },
  { code: 'ta-IN', label: 'Tamil', speaker: 'simran_en_customer' },
  { code: 'te-IN', label: 'Telugu', speaker: 'simran_en_customer' },
  { code: 'bn-IN', label: 'Bengali', speaker: 'simran_en_customer' },
  { code: 'mr-IN', label: 'Marathi', speaker: 'kavya_hi_conversational' },
];

const CAPABILITY_STARTERS = [
  {
    capability: 'Discuss',
    prompt: 'Challenge the author’s main argument and highlight any hidden assumptions.',
    mode: 'chat' as const,
  },
  {
    capability: 'Remember',
    prompt: 'What have I learned and noted so far across my reading?',
    mode: 'chat' as const,
  },
  {
    capability: 'Connect',
    prompt: 'How do the ideas I’ve read connect to each other and to my goals?',
    mode: 'chat' as const,
  },
  {
    capability: 'Synthesize',
    prompt: 'Bring together my notes and key points into a structured Knowledge Brief.',
    mode: 'synthesis' as const,
  },
];

const BLITZ_DURATION_SEC = 60;

export function AssistantView({
  books,
  recalls,
  reviewEvents,
  reviewSchedules,
  dailyLog,
  readingSessions,
  daysReadThisWeek,
  languagePreferences,
  userMemories,
  personalizationEnabled,
  knowledgeBriefs,
  assistantThreads,
  knowledgeGraph,
  bestBlitzCombo,
  initialSubTab = 'chat',
  initialFocusBookId = null,
  onClearInitialFocus,
  onStartRecall,
  onOpenBook,
  onSaveThread,
  onDeleteThread,
  onSaveBrief,
  onUpdateBrief,
  onDeleteBrief,
  onSaveAssistantNote,
  onSaveAssistantTakeaway,
  onDeleteRecall,
  onUpdateRecallExample,
  onToggleRecallApplied,
  onUpdateRecallTags,
  onDeleteNote,
  onUpdateKnowledgeGraph,
  onCompleteBlitzTurn,
}: AssistantViewProps) {
  const activeBooks = useMemo(() => books.filter((b) => !b.archived), [books]);

  const [subTab, setSubTab] = useState<AssistantSubTab>(initialSubTab);
  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [knowledgeFilter, setKnowledgeFilter] = useState<KnowledgeFilter>('all');

  // Unified Conversation Surface state
  const [activeThreadId, setActiveThreadId] = useState<string | null>(assistantThreads[0]?.id || null);
  const [chatScope, setChatScope] = useState<AssistantScope>(initialFocusBookId ? 'selected' : 'library');
  const [attachedBookIds, setAttachedBookIds] = useState<string[]>(
    initialFocusBookId ? [initialFocusBookId] : [],
  );
  const [chatLang, setChatLang] = useState<SupportedLanguageCode>(
    languagePreferences.preferredExplanationLanguage || 'en-IN',
  );
  const [allowExternal, setAllowExternal] = useState(false);
  const [allowSpoilers, setAllowSpoilers] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatRecording, setChatRecording] = useState(false);
  const [chatError, setChatError] = useState('');
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [briefSeedQuestion, setBriefSeedQuestion] = useState('');
  const [briefSeedIds, setBriefSeedIds] = useState<string[] | undefined>(undefined);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceRecRef = useRef<WavVoiceRecorder | null>(null);

  // Ideas & Recall editing + optional 60s Blitz
  const [editingExampleId, setEditingExampleId] = useState<string | null>(null);
  const [exampleDraft, setExampleDraft] = useState('');
  const [taggingRecallId, setTaggingRecallId] = useState<string | null>(null);
  const [recallTagDraft, setRecallTagDraft] = useState('');

  const [showBlitz, setShowBlitz] = useState(false);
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

  // Sync external navigation triggers (e.g., "Review more" from Today or "Discuss" from Library)
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (!initialFocusBookId) return;
    setChatScope('selected');
    setAttachedBookIds([initialFocusBookId]);
    setSubTab('chat');
    setActiveThreadId(null);
    onClearInitialFocus?.();
  }, [initialFocusBookId, onClearInitialFocus]);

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
      audioRef.current?.pause();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  const activeThread = useMemo(
    () => assistantThreads.find((t) => t.id === activeThreadId) || null,
    [assistantThreads, activeThreadId],
  );

  const attachedBooks = useMemo(
    () => activeBooks.filter((b) => attachedBookIds.includes(b.id)),
    [activeBooks, attachedBookIds],
  );

  const hasFictionAttached = useMemo(
    () => attachedBooks.some((b) => inferSourceType(b) === 'fiction'),
    [attachedBooks],
  );

  const hasPhysicalOnlyAttached = useMemo(
    () => attachedBooks.length > 0 && attachedBooks.every((b) => inferSourceType(b) === 'physical_book'),
    [attachedBooks],
  );

  const recallEligibleBooks = useMemo(
    () => activeBooks.filter((b) => (b.readingMode || 'remember') === 'remember'),
    [activeBooks],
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
    for (const ev of reviewEvents) map.set(ev.bookId, (map.get(ev.bookId) || 0) + 1);
    return map;
  }, [reviewEvents]);

  const impact = useMemo(
    () =>
      computeHonestImpactMetrics({
        books: activeBooks,
        reviewEvents,
        daysReadThisWeek,
        dailyLog,
        readingSessions,
      }),
    [activeBooks, reviewEvents, daysReadThisWeek, dailyLog, readingSessions],
  );

  const ideasKept = getIdeasKeptCount(recalls, books);

  const promotedHighlights = useMemo(() => {
    const items: Array<{ id: string; bookId: string; bookTitle: string; text: string; color: HighlightColor }> = [];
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

  const blitzDeck = useMemo(() => {
    const ordered = [...dueBooks, ...recallEligibleBooks.filter((b) => !isBookDueNow(b))];
    return ordered.map((book) => ({
      book,
      question:
        book.intelligentQuestions?.[0]?.question ||
        book.recallQuestions?.[0] ||
        `In one crisp sentence, what is the core idea of “${book.title}”?`,
    }));
  }, [dueBooks, recallEligibleBooks]);

  const currentBlitzCard = blitzDeck[blitzIdx] || null;

  // --- Unified Assistant Chat Handlers ---
  const toggleAttachedBook = (id: string) => {
    setAttachedBookIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (next.length > 0) setChatScope('selected');
      else setChatScope('library');
      return next;
    });
  };

  const stopAudio = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setPlayingMsgId(null);
  };

  const handlePlayMessage = async (msg: AssistantMessage) => {
    if (playingMsgId === msg.id) {
      stopAudio();
      return;
    }
    stopAudio();
    setPlayingMsgId(msg.id);
    const meta = ASSISTANT_LANGUAGES.find((l) => l.code === chatLang) || ASSISTANT_LANGUAGES[0];
    try {
      const tts = await synthesizeBulbulSpeech({
        text: msg.content.slice(0, 750),
        languageCode: chatLang,
        speaker: meta.speaker,
        pace: 1.0,
      });
      if (tts.audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${tts.audioBase64}`);
        audioRef.current = audio;
        audio.onended = () => setPlayingMsgId(null);
        audio.onerror = () => setPlayingMsgId(null);
        await audio.play();
        return;
      }
    } catch {
      // fall through to browser speech
    }
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(msg.content);
      u.lang = chatLang;
      u.onend = () => setPlayingMsgId(null);
      u.onerror = () => setPlayingMsgId(null);
      window.speechSynthesis.speak(u);
    } else {
      setPlayingMsgId(null);
    }
  };

  const handleSendChat = async (promptOverride?: string, spoilerOverride?: boolean) => {
    const text = (promptOverride ?? chatDraft).trim();
    if (!text || chatBusy) return;
    setChatError('');

    const effectiveScope: AssistantScope =
      chatScope === 'selected' && attachedBooks.length > 0
        ? attachedBooks.length === 1
          ? 'source'
          : 'selected'
        : 'library';

    const scopeBooks =
      effectiveScope === 'library' ? activeBooks : attachedBooks;

    const nowIso = new Date().toISOString();
    const userMsg: AssistantMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: nowIso,
      scope: effectiveScope,
      sourceBookIds: scopeBooks.map((b) => b.id),
    };

    const existingMessages = activeThread?.messages || [];
    const threadId = activeThread?.id || `thread-${Date.now()}`;
    const baseThread: AssistantConversation = activeThread
      ? {
          ...activeThread,
          scope: effectiveScope,
          sourceBookIds: scopeBooks.map((b) => b.id),
          messages: [...existingMessages, userMsg],
          updatedAt: nowIso,
        }
      : {
          id: threadId,
          title: text.length > 52 ? `${text.slice(0, 49)}…` : text,
          scope: effectiveScope,
          sourceBookIds: scopeBooks.map((b) => b.id),
          messages: [userMsg],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    onSaveThread(baseThread);
    setActiveThreadId(threadId);
    if (!promptOverride) setChatDraft('');
    setChatBusy(true);

    try {
      const res = await discussWithAssistant({
        message: text,
        history: baseThread.messages.slice(-6),
        scope: effectiveScope,
        activeBook: effectiveScope === 'source' ? scopeBooks[0] : null,
        libraryBooks: scopeBooks,
        recalls,
        userMemories: personalizationEnabled ? userMemories : [],
        allowExternal,
        allowSpoilers: spoilerOverride ?? allowSpoilers,
        responseLanguage: chatLang,
      });

      const assistantMsg: AssistantMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        createdAt: new Date().toISOString(),
        scope: effectiveScope,
        sourceBookIds: scopeBooks.map((b) => b.id),
        sourceGrounding: res.sourceGrounding,
        userNotesReferenced: res.userNotesReferenced,
        analysisNote: res.analysisNote,
        externalKnowledgeUsed: res.externalKnowledgeUsed,
        externalSources: res.externalSources,
        externalCitations: res.externalCitations,
        uncertaintyNote: res.uncertaintyNote,
        suggestedTakeaway: res.suggestedTakeaway,
        spoilerWarning: res.spoilerWarning,
        savedAs: null,
      };

      onSaveThread({
        ...baseThread,
        messages: [...baseThread.messages, assistantMsg],
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Assistant could not respond right now.');
    } finally {
      setChatBusy(false);
    }
  };

  const markMessageSaved = (msgId: string, kind: 'note' | 'takeaway' | 'brief') => {
    if (!activeThread) return;
    onSaveThread({
      ...activeThread,
      messages: activeThread.messages.map((m) => (m.id === msgId ? { ...m, savedAs: kind } : m)),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleChatVoice = async () => {
    if (chatRecording) {
      setChatRecording(false);
      setChatBusy(true);
      try {
        const rec = voiceRecRef.current;
        if (!rec) return;
        const recorded = await rec.stop();
        const stt = await transcribeRecallWithSaaras({
          audioBase64: recorded.base64,
          mimeType: recorded.mimeType,
          languageCode: 'auto',
          mode: 'codemix',
          keyterms: activeBooks.flatMap((b) => b.keyterms || []).slice(0, 15),
          bookTitle: 'mempa Assistant',
        });
        if (stt.transcript?.trim()) {
          setChatDraft((prev) => (prev ? `${prev} ${stt.transcript.trim()}` : stt.transcript.trim()));
        }
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Could not transcribe voice.');
      } finally {
        setChatBusy(false);
      }
      return;
    }

    setChatError('');
    try {
      const rec = new WavVoiceRecorder();
      await rec.start();
      voiceRecRef.current = rec;
      setChatRecording(true);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Microphone unavailable — type your question instead.');
    }
  };

  // --- 60s Practice Blitz Handlers ---
  const handleStartBlitz = () => {
    if (blitzDeck.length === 0) return;
    setShowBlitz(true);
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
    if (!currentBlitzCard) return;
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
          languageCode: 'auto',
          mode: 'codemix',
          keyterms: currentBlitzCard.book.keyterms,
          bookTitle: currentBlitzCard.book.title,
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
    if (!currentBlitzCard || !blitzInput.trim() || blitzBusy) return;
    setBlitzBusy(true);
    setBlitzError('');
    try {
      const res = await gradeSingleRecallWithPrism({
        bookTitle: currentBlitzCard.book.title,
        sourcePassage: currentBlitzCard.book.blocks.map((b) => b.text).join('\n'),
        highlights: currentBlitzCard.book.highlights,
        userRecall: `Question: ${currentBlitzCard.question}\nAnswer: ${blitzInput.trim()}`,
      });
      const srs = computePrismSrsSchedule(res.answers, currentBlitzCard.book.nextReviewDays);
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
        bookId: currentBlitzCard.book.id,
        promptQuestion: currentBlitzCard.question,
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
        updateSchedule: isBookDueNow(currentBlitzCard.book) || currentBlitzCard.book.retentionPct === null,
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

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      {/* Unified Assistant Sub-Navigation (Chat is default; Constellation is optional) */}
      <section className="surface-card" style={{ padding: '0.85rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.65rem' }}>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'chat' ? 'btn-primary' : ''}`}
            onClick={() => setSubTab('chat')}
          >
            <MessageSquareText size={13} /> Discuss &amp; Ask
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'synthesis' ? 'btn-primary' : ''}`}
            onClick={() => setSubTab('synthesis')}
          >
            <Layers size={13} /> Knowledge Briefs{knowledgeBriefs.length > 0 ? ` (${knowledgeBriefs.length})` : ''}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'ideas' ? 'btn-primary' : ''}`}
            onClick={() => setSubTab('ideas')}
          >
            <Lightbulb size={13} /> Ideas &amp; Recall{dueBooks.length > 0 ? ` (${dueBooks.length} due)` : ''}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'connections' ? 'btn-primary' : ''}`}
            onClick={() => setSubTab('connections')}
          >
            <Network size={13} /> Connections
          </button>
        </div>

        <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
          {ideasKept} {ideasKept === 1 ? 'idea' : 'ideas'} kept · {knowledgeBriefs.length} {knowledgeBriefs.length === 1 ? 'brief' : 'briefs'}
        </span>
      </section>

      {/* TAB 1: UNIFIED CONVERSATION SURFACE (Discuss, Remember, Connect, Synthesize) */}
      {subTab === 'chat' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {/* Source Scope & Thread Strip */}
          <section className="surface-card" style={{ padding: '0.95rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', background: 'var(--bg-subtle)', padding: '0.16rem', borderRadius: '9px', gap: '0.12rem' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${chatScope === 'library' ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ fontSize: '0.76rem', padding: '0.24rem 0.6rem' }}
                    onClick={() => {
                      setChatScope('library');
                      setAttachedBookIds([]);
                    }}
                  >
                    <Globe size={12} /> My library ({activeBooks.length})
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${chatScope !== 'library' ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ fontSize: '0.76rem', padding: '0.24rem 0.6rem' }}
                    onClick={() => {
                      setChatScope('selected');
                      if (attachedBookIds.length === 0 && activeBooks[0]) {
                        setAttachedBookIds([activeBooks[0].id]);
                      }
                    }}
                  >
                    <BookOpen size={12} /> Selected source{attachedBookIds.length === 1 ? '' : 's'} ({attachedBookIds.length})
                  </button>
                </div>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', color: 'var(--ink-secondary)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={allowExternal} onChange={(e) => setAllowExternal(e.target.checked)} />
                  Allow external research (cited separately)
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <select
                  aria-label="Response language"
                  value={chatLang}
                  onChange={(e) => setChatLang(e.target.value as SupportedLanguageCode)}
                  style={{ padding: '0.28rem 0.5rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', fontSize: '0.75rem' }}
                >
                  {ASSISTANT_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
                {activeThread && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setActiveThreadId(null);
                      setChatError('');
                    }}
                  >
                    <Plus size={12} /> New Chat
                  </button>
                )}
              </div>
            </div>

            {/* Source Picker Chips when bounded discussion is active */}
            {chatScope !== 'library' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', paddingTop: '0.45rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
                {activeBooks.map((b) => {
                  const selected = attachedBookIds.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={selected}
                      className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                      style={{ fontSize: '0.74rem', padding: '0.2rem 0.55rem' }}
                      onClick={() => toggleAttachedBook(b.id)}
                    >
                      {selected ? '✓ ' : '+ '}
                      {b.title}
                    </button>
                  );
                })}
              </div>
            )}

            {hasFictionAttached && (
              <div className="cap-guard-banner cap-guard-amber" style={{ borderRadius: '9px' }}>
                <ShieldAlert size={13} />
                <span style={{ flex: 1 }}>
                  {allowSpoilers ? 'Fiction spoilers enabled.' : 'Fiction spoiler guard active (respecting your current reading position).'}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0.1rem 0.35rem', fontSize: '0.7rem', textDecoration: 'underline' }}
                  onClick={() => setAllowSpoilers((v) => !v)}
                >
                  {allowSpoilers ? 'Re-enable guard' : 'Allow spoilers'}
                </button>
              </div>
            )}

            {hasPhysicalOnlyAttached && (
              <div className="cap-guard-banner cap-guard-sage" style={{ borderRadius: '9px' }}>
                <span>
                  Physical book scope: answers stay grounded in your entered notes, highlights, and scanned pages — mempa never pretends to read unseen pages.
                </span>
              </div>
            )}

            {/* Recent conversations strip */}
            {assistantThreads.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', fontSize: '0.73rem' }}>
                <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>Recent:</span>
                {assistantThreads.slice(0, 5).map((th) => (
                  <div key={th.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.15rem' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${activeThread?.id === th.id ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ padding: '0.14rem 0.48rem', fontSize: '0.72rem' }}
                      onClick={() => setActiveThreadId(th.id)}
                    >
                      {th.title.length > 28 ? `${th.title.slice(0, 28)}…` : th.title}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Delete conversation ${th.title}`}
                      style={{ padding: '0.12rem', color: 'var(--ink-muted)' }}
                      onClick={() => {
                        onDeleteThread(th.id);
                        if (activeThreadId === th.id) setActiveThreadId(null);
                      }}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Main Conversation Surface */}
          <section className="surface-card" style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem', minBlockSize: '360px' }}>
            {!activeThread || activeThread.messages.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', flex: 1, justifyContent: 'center', paddingBlock: '0.5rem' }}>
                <div>
                  <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
                    Personal Knowledge Assistant
                  </div>
                  <h2 style={{ margin: '0.15rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.3rem', fontWeight: 700 }}>
                    Discuss, retrieve, connect, or synthesize what you read.
                  </h2>
                  <p style={{ margin: '0.28rem 0 0', fontSize: '0.84rem', color: 'var(--ink-secondary)', maxInlineSize: '64ch', lineHeight: 1.55 }}>
                    Every answer separates what your sources say, what you’ve previously noted, and what the assistant infers. Nothing in chat is automatically saved to memory unless you approve and save it.
                  </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
                  {CAPABILITY_STARTERS.map((item) => (
                    <button
                      key={item.capability}
                      type="button"
                      className="cap-starter-card"
                      onClick={() => {
                        if (item.mode === 'synthesis') {
                          setBriefSeedQuestion(item.prompt);
                          setBriefSeedIds(attachedBookIds.length > 0 ? attachedBookIds : undefined);
                          setSubTab('synthesis');
                        } else {
                          void handleSendChat(item.prompt);
                        }
                      }}
                    >
                      <span className="pill pill-sage" style={{ alignSelf: 'flex-start', fontSize: '0.67rem' }}>
                        {item.capability}
                      </span>
                      <span style={{ fontSize: '0.83rem', color: 'var(--ink-primary)', lineHeight: 1.45 }}>
                        {item.prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', flex: 1 }}>
                {activeThread.messages.map((msg) => {
                  const primarySourceId =
                    msg.sourceGrounding?.[0]?.bookId ||
                    msg.sourceBookIds?.[0] ||
                    attachedBookIds[0] ||
                    activeBooks[0]?.id;
                  const primarySourceBook = activeBooks.find((b) => b.id === primarySourceId);

                  return (
                    <div key={msg.id} className={`cap-msg cap-msg-${msg.role}`} style={{ maxInlineSize: msg.role === 'user' ? '82%' : '100%' }}>
                      <div style={{ fontSize: '0.88rem', lineHeight: 1.58, whiteSpace: 'pre-wrap' }}>
                        {msg.content}
                      </div>

                      {msg.role === 'assistant' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBlockStart: '0.55rem' }}>
                          {msg.spoilerWarning && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ alignSelf: 'flex-start', borderColor: 'var(--brand-amber)', color: '#7a4412' }}
                              onClick={() => {
                                setAllowSpoilers(true);
                                const lastUser = [...activeThread.messages].reverse().find((m) => m.role === 'user');
                                if (lastUser) void handleSendChat(lastUser.content, true);
                              }}
                            >
                              Allow spoilers &amp; answer anyway
                            </button>
                          )}

                          {msg.sourceGrounding && msg.sourceGrounding.length > 0 && (
                            <div className="cap-attr-box">
                              <span className="cap-attr-label">Published source grounding</span>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBlockStart: '0.25rem' }}>
                                {msg.sourceGrounding.map((g, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    className="book-col-tag"
                                    style={{ marginBlockStart: 0 }}
                                    title={g.quote || g.location}
                                    onClick={() => onOpenBook(g.bookId, { anchor: g.location, snippet: g.quote })}
                                  >
                                    <BookOpen size={11} />
                                    <span>
                                      {g.title}
                                      {g.location ? ` · ${g.location}` : ''}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {msg.userNotesReferenced && msg.userNotesReferenced.length > 0 && (
                            <div className="cap-attr-box">
                              <span className="cap-attr-label">Your own notes &amp; takeaways referenced</span>
                              {msg.userNotesReferenced.map((n, i) => (
                                <div key={i} style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginBlockStart: '0.16rem' }}>
                                  • {n}
                                </div>
                              ))}
                            </div>
                          )}

                          {msg.analysisNote && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                              <strong>Assistant analysis:</strong> {msg.analysisNote}
                            </div>
                          )}

                          {msg.externalKnowledgeUsed && (
                            <div style={{ fontSize: '0.74rem', color: '#7a4412', background: 'var(--bg-amber-soft)', padding: '0.45rem 0.65rem', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                              <div style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: '0.65rem' }}>
                                External Web Sources (Outside Your Library)
                              </div>
                              {msg.externalCitations && msg.externalCitations.length > 0 ? (
                                msg.externalCitations.map((c, idx) => (
                                  <div key={`${c.url}-${idx}`} style={{ lineHeight: 1.4 }}>
                                    <a
                                      href={c.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ color: 'inherit', fontWeight: 600, textDecoration: 'underline' }}
                                    >
                                      {c.title}
                                    </a>{' '}
                                    <span style={{ opacity: 0.75 }}>({c.provider})</span>
                                    {c.snippet && (
                                      <div style={{ fontSize: '0.71rem', opacity: 0.88 }}>{c.snippet}</div>
                                    )}
                                  </div>
                                ))
                              ) : (
                                <span>
                                  Disclosed external knowledge used outside your library
                                  {msg.externalSources && msg.externalSources.length > 0
                                    ? `: ${msg.externalSources.join(', ')}`
                                    : ''}.
                                </span>
                              )}
                            </div>
                          )}

                          {msg.uncertaintyNote && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                              <AlertTriangle size={12} /> {msg.uncertaintyNote}
                            </div>
                          )}

                          {/* Explicit Save + Optional Listen */}
                          <div style={{ display: 'flex', gap: '0.38rem', flexWrap: 'wrap', alignItems: 'center', paddingTop: '0.3rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '0.16rem 0.45rem', fontSize: '0.72rem' }}
                              onClick={() => void handlePlayMessage(msg)}
                            >
                              <Volume2 size={12} /> {playingMsgId === msg.id ? 'Stop' : 'Listen'}
                            </button>

                            {msg.savedAs ? (
                              <span className="pill pill-sage" style={{ fontSize: '0.7rem' }}>
                                <Check size={10} /> Saved as {msg.savedAs}
                              </span>
                            ) : (
                              <>
                                {primarySourceBook && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      style={{ padding: '0.16rem 0.45rem', fontSize: '0.72rem' }}
                                      onClick={() => {
                                        onSaveAssistantNote(primarySourceBook.id, msg.content);
                                        markMessageSaved(msg.id, 'note');
                                      }}
                                    >
                                      <MessageSquarePlus size={12} /> Save as note
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      style={{ padding: '0.16rem 0.45rem', fontSize: '0.72rem', color: 'var(--brand-forest)' }}
                                      onClick={() => {
                                        onSaveAssistantTakeaway({
                                          bookId: primarySourceBook.id,
                                          chapterOrSection: primarySourceBook.chapterTitle,
                                          pageNumber: primarySourceBook.currentPage || primarySourceBook.lastPdfPage,
                                          takeawayText: msg.suggestedTakeaway || msg.content.slice(0, 220),
                                          userNote: msg.content,
                                        });
                                        markMessageSaved(msg.id, 'takeaway');
                                      }}
                                    >
                                      <BookmarkPlus size={12} /> Save as takeaway
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ padding: '0.16rem 0.45rem', fontSize: '0.72rem' }}
                                  onClick={() => {
                                    const lastUser = [...activeThread.messages].reverse().find((m) => m.role === 'user');
                                    setBriefSeedQuestion(lastUser?.content || activeThread.title);
                                    setBriefSeedIds(msg.sourceGrounding?.map((g) => g.bookId) || attachedBookIds);
                                    markMessageSaved(msg.id, 'brief');
                                    setSubTab('synthesis');
                                  }}
                                >
                                  <Layers size={12} /> Turn into Knowledge Brief
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {chatBusy && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: 'var(--brand-forest)' }}>
                    <Loader2 size={15} className="spin" /> Thinking with your sources…
                  </div>
                )}
              </div>
            )}

            {chatError && (
              <div style={{ padding: '0.5rem 0.75rem', borderRadius: '8px', background: '#fcebe8', color: '#992d1f', fontSize: '0.8rem' }}>
                {chatError}
              </div>
            )}

            {/* Chat Composer */}
            <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', paddingTop: '0.65rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
              <button
                type="button"
                className={`btn btn-sm ${chatRecording ? 'btn-amber' : ''}`}
                onClick={handleToggleChatVoice}
                disabled={chatBusy}
                title="Optional voice input"
              >
                {chatRecording ? <Square size={12} /> : <Mic size={13} />}
                {chatRecording ? 'Stop' : 'Speak'}
              </button>
              <input
                type="text"
                aria-label="Message mempa Assistant"
                placeholder={
                  chatScope === 'library'
                    ? 'Ask across your library, notes, and takeaways…'
                    : `Discuss ${attachedBooks.length} selected source${attachedBooks.length === 1 ? '' : 's'}…`
                }
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendChat();
                  }
                }}
                style={{
                  flex: 1,
                  minInlineSize: 0,
                  padding: '0.52rem 0.78rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg-paper)',
                  fontSize: '0.88rem',
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={chatBusy || !chatDraft.trim()}
                onClick={() => void handleSendChat()}
              >
                <Send size={13} /> Send
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: EDITABLE KNOWLEDGE BRIEF SYNTHESIS */}
      {subTab === 'synthesis' && (
        <KnowledgeBriefPanel
          books={books}
          recalls={recalls}
          userMemories={userMemories}
          personalizationEnabled={personalizationEnabled}
          briefs={knowledgeBriefs}
          initialQuestion={briefSeedQuestion}
          initialSourceIds={briefSeedIds}
          onSaveBrief={onSaveBrief}
          onUpdateBrief={onUpdateBrief}
          onDeleteBrief={onDeleteBrief}
          onOpenBook={onOpenBook}
          onDiscussBrief={(brief) => {
            setChatScope('selected');
            setAttachedBookIds(brief.sourceBookIds);
            setSubTab('chat');
            setActiveThreadId(null);
            setChatDraft(`Let’s discuss my Knowledge Brief “${brief.title}” — specifically the disagreements and open questions.`);
          }}
        />
      )}

      {/* TAB 3: IDEAS, HONEST RETENTION IMPACT & RECALL PRACTICE */}
      {subTab === 'ideas' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {/* Honest Evidence-Based Impact Summary (1 / 7 / 30 days + Weekly Retained Learners — NEVER fabricated) */}
          <section className="surface-card" style={{ padding: '1.05rem 1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
                  Retention &amp; Understanding · Real Attempts Only
                </div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.14rem', fontWeight: 700, marginBlockStart: '0.1rem' }}>
                  {impact.totalReviews > 0
                    ? `${impact.overallAvgRetentionPct}% avg recall across ${impact.totalReviews} real ${impact.totalReviews === 1 ? 'attempt' : 'attempts'}`
                    : 'No recall attempts recorded yet'}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {impact.weeklyRetainedQualified && (
                  <span className="pill pill-sage">
                    <CheckCircle2 size={12} /> Weekly Retained ({impact.weeklyRetainedCount} recalled ≥7d)
                  </span>
                )}
                {dueBooks.length > 0 && (
                  <span className="pill pill-amber">
                    <Clock size={12} /> {dueBooks.length} due
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => (showBlitz ? setShowBlitz(false) : handleStartBlitz())}
                  disabled={blitzDeck.length === 0}
                >
                  <Zap size={13} /> {showBlitz ? 'Hide 60s Practice' : '60s Recall Practice'}
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.55rem' }}>
              {impact.buckets.map((b) => (
                <div key={b.label} style={{ padding: '0.62rem 0.78rem', borderRadius: '10px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                    Recall after {b.label}
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--ink-primary)', marginBlockStart: '0.12rem' }}>
                    {b.passRatePct !== null ? `${b.passRatePct}% passed` : '—'}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>
                    {b.sampleSize > 0 ? `n = ${b.sampleSize} · avg ${b.avgRetentionPct}%` : 'No attempts yet'}
                  </div>
                </div>
              ))}
              <div style={{ padding: '0.62rem 0.78rem', borderRadius: '10px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                  Saved → Started
                </div>
                <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--ink-primary)', marginBlockStart: '0.12rem' }}>
                  {impact.savedToStartPct !== null ? `${impact.savedToStartPct}%` : '—'}
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>
                  {impact.startedCount} started of {impact.totalActiveBooks} active
                </div>
              </div>
              <div style={{ padding: '0.62rem 0.78rem', borderRadius: '10px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                  Started → Finished
                </div>
                <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--ink-primary)', marginBlockStart: '0.12rem' }}>
                  {impact.startedToCompletedPct !== null ? `${impact.startedToCompletedPct}%` : '—'}
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>
                  {impact.completedCount} finished of {impact.startedCount} started
                </div>
              </div>
              <div style={{ padding: '0.62rem 0.78rem', borderRadius: '10px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                  Multi-Week Habit
                </div>
                <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--ink-primary)', marginBlockStart: '0.12rem' }}>
                  {impact.activeWeeksLast4} of 4 wks
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>
                  Active reading weeks recently
                </div>
              </div>
            </div>

            {/* Due review list lives here (NOT cluttering Today!) */}
            {dueBooks.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', paddingTop: '0.55rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                  Due for Spaced Recall ({dueBooks.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {dueBooks.map((b) => (
                    <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', padding: '0.55rem 0.75rem', borderRadius: '9px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                      <div style={{ minInlineSize: 0 }}>
                        <strong style={{ fontSize: '0.88rem' }}>{b.title}</strong>
                        <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                          {b.chapterTitle}
                          {b.retentionPct !== null ? ` · Last recall ${b.retentionPct}%` : ''}
                        </div>
                      </div>
                      <button type="button" className="btn btn-amber btn-sm" onClick={() => onStartRecall(b)}>
                        <Lightbulb size={13} /> Recall Now
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Optional 60s Timed Practice Panel */}
          {showBlitz && (
            <section className="prism-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#7de0b2' }}>
                    <Zap size={12} style={{ display: 'inline', verticalAlign: '-1px' }} /> 60-Second Recall Practice
                  </div>
                  <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.16rem', marginBlockStart: '0.18rem' }}>
                    {blitzActive && currentBlitzCard
                      ? `${currentBlitzCard.book.title} (${blitzIdx + 1}/${blitzDeck.length})`
                      : roundFinished
                        ? 'Round Complete'
                        : `${blitzDeck.length} source${blitzDeck.length === 1 ? '' : 's'} ready`}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span className="pill" style={{ background: '#263930', borderColor: '#3a594a', color: '#8be6b9', fontFamily: 'var(--font-mono)' }}>
                    <Timer size={13} /> 00:{String(secondsLeft).padStart(2, '0')}
                  </span>
                  {(blitzCombo > 0 || bestBlitzCombo > 0) && (
                    <span className="pill" style={{ background: '#263930', borderColor: '#3a594a', color: '#f6d27d' }}>
                      <Flame size={13} /> {blitzCombo}×
                    </span>
                  )}
                </div>
              </div>

              {roundFinished ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', padding: '0.75rem', borderRadius: '10px', background: 'rgba(255,255,255,0.06)' }}>
                  <div style={{ fontWeight: 700, color: '#f5ce79' }}>
                    {blitzPassedCount} of {blitzAnsweredCount} recalled · Review history updated.
                  </div>
                  <button type="button" className="btn btn-sm" style={{ background: '#f5ce79', borderColor: '#f5ce79', color: '#2b1e08' }} onClick={handleStartBlitz}>
                    <RotateCcw size={13} /> Practice Again
                  </button>
                </div>
              ) : blitzActive && currentBlitzCard ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                  <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.04rem', color: '#faf7f0' }}>
                    {currentBlitzCard.question}
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button type="button" className={`btn btn-sm ${blitzRecording ? 'btn-coral' : 'btn-amber'}`} onClick={handleToggleBlitzVoice} disabled={blitzBusy}>
                      {blitzRecording ? <Square size={12} /> : <Mic size={13} />}
                    </button>
                    <input
                      type="text"
                      placeholder="Explain in your own words before revealing…"
                      value={blitzInput}
                      onChange={(e) => setBlitzInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && !blitzBusy) void handleGradeBlitzAnswer(); }}
                      style={{ flex: 1, minInlineSize: '200px', padding: '0.48rem 0.7rem', borderRadius: '8px', border: '1px solid #3a594a', background: '#111b17', color: '#f3f7f5', fontSize: '0.85rem' }}
                    />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleGradeBlitzAnswer()} disabled={blitzBusy || !blitzInput.trim()}>
                      {blitzBusy ? 'Checking…' : 'Check'}
                    </button>
                  </div>
                  {blitzError && <div style={{ color: '#ffb3a7', fontSize: '0.78rem' }}>{blitzError}</div>}
                  {blitzFeedback && (
                    <div style={{ padding: '0.68rem 0.85rem', borderRadius: '9px', background: 'rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div style={{ fontSize: '0.82rem', color: '#e6f5ee' }}>
                        {blitzFeedback.passed ? <CheckCircle2 size={14} color="#63e2a6" style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: '0.35rem' }} /> : <XCircle size={14} color="#f5a596" style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: '0.35rem' }} />}
                        <strong>{blitzFeedback.retentionPct}%</strong> — {blitzFeedback.plainSummary} (Next: {blitzFeedback.nextReviewLabel})
                      </div>
                      <button type="button" className="btn btn-sm" style={{ background: '#f5ce79', borderColor: '#f5ce79', color: '#2b1e08' }} onClick={handleNextBlitzCard}>
                        Next →
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start', background: '#f5ce79', borderColor: '#f5ce79', color: '#2b1e08' }} onClick={handleStartBlitz}>
                  <Play size={13} /> Begin 60s Round
                </button>
              )}
            </section>
          )}

          {/* Knowledge Bank (Source-Linked Takeaways, Personal Examples, Highlights, Reflections) */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.14rem', fontWeight: 700, marginInlineEnd: '0.4rem' }}>
                  Saved Knowledge
                </span>
                {(
                  [
                    ['all', 'All'],
                    ['models', `Takeaways (${recalls.length})`],
                    ['examples', 'My Applications'],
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
                aria-label="Filter knowledge by source"
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                style={{ padding: '0.32rem 0.58rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.78rem' }}
              >
                <option value="all">All sources</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>{b.title}</option>
                ))}
              </select>
            </div>

            {(knowledgeFilter === 'highlights' || (knowledgeFilter === 'all' && promotedHighlights.length > 0)) && (
              <div className="surface-card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Highlighter size={12} /> Highlights ({promotedHighlights.length})
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '0.55rem' }}>
                  {promotedHighlights.slice(0, knowledgeFilter === 'highlights' ? 40 : 6).map((hl) => {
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
                          gap: '0.28rem',
                        }}
                      >
                        <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.86rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
                          “{hl.text}”
                        </div>
                        <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>{hl.bookTitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(knowledgeFilter === 'all' || knowledgeFilter === 'models' || knowledgeFilter === 'examples') &&
              filteredRecalls.map((rec) => {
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
                  <article key={rec.id} className="surface-card" style={{ padding: '1.05rem 1.2rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <Lightbulb size={14} color="var(--brand-forest)" />
                        <button
                          type="button"
                          onClick={() => onOpenBook(rec.bookId)}
                          style={{ background: 'transparent', border: 'none', padding: 0, fontFamily: 'var(--font-serif)', fontSize: '1.02rem', fontWeight: 700, color: 'var(--ink-primary)' }}
                        >
                          {rec.bookTitle}
                        </button>
                        {rec.retentionPct > 0 && (
                          <span className={`pill ${rec.retentionPct >= RECALL_PASS_THRESHOLD ? 'pill-sage' : 'pill-amber'}`}>
                            {srs.masteryLabel} · {rec.retentionPct}%
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>{formatTimestamp(rec.createdAt)}</span>
                        <button type="button" className="btn btn-ghost btn-sm" aria-label="Delete takeaway" style={{ padding: '0.2rem' }} onClick={() => onDeleteRecall(rec.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.73rem' }}>
                      <button type="button" className="book-col-tag" style={{ marginBlockStart: 0 }} onClick={() => onOpenBook(rec.bookId)}>
                        <BookOpen size={11} />
                        <span>{sourceAnchor}</span>
                      </button>
                      <span style={{ color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Clock size={11} /> Next review: <strong>{formatDueLabel(sched?.dueAt)}</strong> · {attempts} {attempts === 1 ? 'attempt' : 'attempts'}
                      </span>
                    </div>

                    <div style={{ padding: '0.68rem 0.9rem', borderRadius: '10px', background: 'var(--bg-sage-soft)', color: '#184432', fontSize: '0.89rem', fontWeight: 500 }}>
                      “{rec.memoryCrystal}”
                    </div>

                    {rec.transcript && (
                      <div style={{ fontSize: '0.83rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                        <strong>Your explanation:</strong> {rec.transcript}
                      </div>
                    )}

                    {/* Tags + User-Confirmed Real-World Application */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                        {(rec.tags || []).map((t) => (
                          <span key={t} className="pill" style={{ fontSize: '0.68rem', padding: '0.08rem 0.4rem', gap: '0.2rem' }}>
                            #{t}
                            <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onUpdateRecallTags(rec.id, removeTagFromList(rec.tags, t))} style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', display: 'inline-flex' }}>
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
                            }}
                            style={{ inlineSize: '110px', padding: '0.14rem 0.4rem', borderRadius: '7px', border: '1px solid var(--brand-forest)', background: 'var(--bg-card)', fontSize: '0.71rem' }}
                          />
                        ) : (
                          <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.08rem 0.35rem', fontSize: '0.68rem', color: 'var(--ink-muted)' }} onClick={() => { setTaggingRecallId(rec.id); setRecallTagDraft(''); }}>
                            <Tag size={10} /> + Tag
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        className={`btn btn-sm ${rec.appliedConfirmed ? 'btn-primary' : 'btn-ghost'}`}
                        style={{ fontSize: '0.72rem', padding: '0.16rem 0.5rem' }}
                        onClick={() => onToggleRecallApplied(rec.id)}
                      >
                        <CheckCircle2 size={12} /> {rec.appliedConfirmed ? 'Applied in real life ✓' : 'Mark applied'}
                      </button>
                    </div>

                    {editingExampleId === rec.id ? (
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          autoFocus
                          placeholder="How did you apply this idea in a project, decision, or conversation?"
                          value={exampleDraft}
                          onChange={(e) => setExampleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onUpdateRecallExample(rec.id, exampleDraft);
                              setEditingExampleId(null);
                            }
                          }}
                          style={{ flex: 1, minInlineSize: '210px', padding: '0.4rem 0.62rem', borderRadius: '8px', border: '1px solid var(--brand-forest)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                        />
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => { onUpdateRecallExample(rec.id, exampleDraft); setEditingExampleId(null); }}>
                          Save
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingExampleId(null)}>
                          Cancel
                        </button>
                      </div>
                    ) : rec.userApplicationExample ? (
                      <div style={{ padding: '0.5rem 0.75rem', borderRadius: '9px', background: 'var(--bg-amber-soft)', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                        <span><strong>My application:</strong> {rec.userApplicationExample}</span>
                        <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.08rem 0.3rem', fontSize: '0.7rem' }} onClick={() => { setEditingExampleId(rec.id); setExampleDraft(rec.userApplicationExample || ''); }}>
                          Edit
                        </button>
                      </div>
                    ) : (
                      <div>
                        <button type="button" className="btn btn-sm" style={{ fontSize: '0.74rem', borderStyle: 'dashed', color: 'var(--brand-forest)' }} onClick={() => { setEditingExampleId(rec.id); setExampleDraft(''); }}>
                          + Add my real-world application
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}

            {(knowledgeFilter === 'all' || knowledgeFilter === 'reflections') &&
              filteredReflections.map((item) => {
                const [firstLine, ...restLines] = item.text.split('\n');
                const hasPrompt = firstLine.startsWith('Q: ') && restLines.length > 0;
                const promptLine = hasPrompt ? firstLine.replace(/^Q:\s*/, '') : null;
                const answerBody = hasPrompt ? restLines.join('\n') : item.text;
                return (
                  <article key={item.id} className="surface-card" style={{ padding: '0.95rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <BookHeart size={14} color="#824b17" />
                        <button type="button" onClick={() => onOpenBook(item.bookId)} style={{ background: 'transparent', border: 'none', padding: 0, fontFamily: 'var(--font-serif)', fontSize: '0.98rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                          {item.bookTitle}
                        </button>
                        <span className="pill">Reflection</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>{formatTimestamp(item.createdAt)}</span>
                        <button type="button" className="btn btn-ghost btn-sm" aria-label="Delete reflection" style={{ padding: '0.2rem' }} onClick={() => onDeleteNote(item.bookId, item.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    {promptLine && <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--brand-forest)' }}>{promptLine}</div>}
                    <div style={{ fontSize: '0.85rem', lineHeight: 1.5 }}>{answerBody}</div>
                  </article>
                );
              })}
          </section>
        </div>
      )}

      {/* TAB 4: OPTIONAL LIVING IDEA CONSTELLATION (Connections View) */}
      {subTab === 'connections' && (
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
      )}
    </div>
  );
}
