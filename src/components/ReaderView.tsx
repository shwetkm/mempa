import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookMarked,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Headphones,
  Highlighter,
  Languages,
  Lightbulb,
  Link2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Share2,
  Square,
  Tag,
  Trash2,
  Trophy,
  Type,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { OrganicThreadMark } from './BrandMarks';
import { MarginTickRuler } from './MempaCompanionVisuals';
import { formatCommitmentDate } from '../lib/commitments';
import { detectIndicScriptClass, LANG_SHORT_NATIVE } from '../lib/indicTypography';
import type {
  Book,
  Collection,
  DerivedInsight,
  FontSizeKey,
  HighlightColor,
  InlineNote,
  LanguagePreferences,
  LivingThemeSynthesis,
  PdfHighlight,
  ReaderBlock,
  ReaderJumpTarget,
  ReaderPreferences,
  ReaderTheme,
  ReadingBookmark,
  ReadingCommitment,
  ReadingGoal,
  ReadingMode,
  RecallSession,
  StructuredMemoryItem,
  SupportedLanguageCode,
  UserMemory,
} from '../types/mempa';
import {
  createBookPronunciationDict,
  fetchReadingMemorySparks,
  generateBookClubPodcast,
  importWebUrlAsBook,
  synthesizeBulbulSpeech,
  translateParagraphWithSarvam,
  type ReadingMemorySpark,
} from '../lib/sarvamApi';
import { inferSourceType, SOURCE_TYPE_META } from '../lib/coach';
import { flattenCollectionOptions } from '../lib/collections';
import { addTagToList, getPageTagKey, removeTagFromList } from '../lib/tags';
import { buildShareDiscussUrl, formatShareSummaryText } from '../lib/shareDiscuss';
import { getBookActiveChapter } from '../lib/gamification';
import { formatTimestamp } from '../lib/srs';
import { HIGHLIGHT_PALETTE, MathBlock, RichMathText } from './MathText';
import { PdfReaderCanvas } from './PdfReaderCanvas';

type ReaderViewProps = {
  book: Book;
  allBooks: Book[];
  allRecalls: RecallSession[];
  userMemories: UserMemory[];
  structuredMemories?: StructuredMemoryItem[];
  derivedInsights?: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  personalizationEnabled: boolean;
  collections: Collection[];
  bookRecalls: RecallSession[];
  autoListen?: boolean;
  goal: ReadingGoal;
  preferences: ReaderPreferences;
  languagePreferences: LanguagePreferences;
  onUpdatePreferences: (patch: Partial<ReaderPreferences>) => void;
  onBack: () => void;
  onOpenBook?: (bookId: string, jump?: Omit<ReaderJumpTarget, 'bookId'>) => void;
  jumpTarget?: ReaderJumpTarget | null;
  onClearJumpTarget?: () => void;
  onSaveReadingPosition?: (bookId: string, pos: { lastScrollPct?: number; lastBlockId?: string }) => void;
  onSelectChapter: (bookId: string, chapterId: string) => void;
  onCompleteChapter: (bookId: string, chapterId: string) => void;
  onUpdatePdfPage: (bookId: string, pageNumber: number, pageCount: number) => void;
  onUpdatePhysicalProgress: (bookId: string, currentPage: number, totalPages?: number, chapterOrSection?: string) => void;
  onAddChapter: (bookId: string) => void;
  onRefreshWebBook: (
    bookId: string,
    payload: {
      title: string;
      author: string;
      heroImage?: string;
      coverImage?: string;
      blocks: ReaderBlock[];
    },
  ) => void;
  onLogReadingMinutes: (minutes: number, showSummaryToast?: boolean) => void;
  onLogAudioSession: () => void;
  onLogTranslation: () => void;
  onToggleHighlight: (bookId: string, text: string, color?: HighlightColor) => void;
  onAddPdfHighlight: (bookId: string, highlight: PdfHighlight, silent?: boolean) => void;
  onRemovePdfHighlight: (bookId: string, highlightId: string) => void;
  onAddNote: (
    bookId: string,
    blockId: string,
    text: string,
    meta?: { chapterOrSection?: string; pageNumber?: number; userApplicationExample?: string; author?: string },
  ) => void;
  onSaveAssistantTakeaway: (params: {
    bookId: string;
    chapterOrSection: string;
    pageNumber?: number;
    sourceQuote?: string;
    blockId?: string;
    takeawayText: string;
    userNote?: string;
  }) => void;
  onDeleteNote: (bookId: string, noteId: string) => void;
  onDeleteRecall: (recallId: string) => void;
  onUpdateRecallExample: (recallId: string, example: string) => void;
  onUpdateReadingMode: (bookId: string, mode: ReadingMode) => void;
  onUpdateBookLanguages: (
    bookId: string,
    patch: {
      sourceLanguage?: SupportedLanguageCode;
      preferredExplanationLanguage?: SupportedLanguageCode;
      preferredAudioLanguage?: SupportedLanguageCode;
    },
  ) => void;
  onMoveBookToCollection: (bookId: string, collectionId: string | null) => void;
  onUpdateBookTags: (bookId: string, tags: string[]) => void;
  onUpdatePageTags: (bookId: string, pageKey: string, tags: string[]) => void;
  onSavePronunciationDict: (
    bookId: string,
    dictId: string | null,
    pronunciations: Record<string, Record<string, string>>,
  ) => void;
  onStartRecall: (book: Book) => void;
  onDeleteBook: (bookId: string) => void;
  activeCommitment?: ReadingCommitment | null;
  onOpenCommitment?: (book: Book) => void;
  voiceActive?: boolean;
  voiceState?: 'idle' | 'listening' | 'thinking' | 'speaking';
  onSleepVoice?: () => void;
  onOpenVoiceCompanion?: (passage?: string) => void;
  onToggleBookmark?: (bookId: string, bookmark: Omit<ReadingBookmark, 'id' | 'createdAt'>) => void;
  onDeleteBookmark?: (bookId: string, bookmarkId: string) => void;
  onMarkBookAsRead?: (bookId: string) => void;
  onSetActualProgress?: (bookId: string, payload: { progressPct: number; pageNumber?: number }) => void;
  onSpeakEndOfBookPrompt?: (book: Book) => void;
  onStartVoiceAnswer?: () => void;
  onToggleCheckpoint?: (bookId: string, checkpointId: string) => void;
  onClearCheckpoints?: (bookId: string) => void;
};

const SPEAKERS = [
  { id: 'simran_en_customer', label: 'Simran · Warm English', lang: 'en-IN' },
  { id: 'shubh_enhi_ads', label: 'Shubh · Crisp English / Hindi', lang: 'hi-IN' },
  { id: 'kavya_hi_conversational', label: 'Kavya · Natural Hindi', lang: 'hi-IN' },
  { id: 'ishita_hi_devotional', label: 'Ishita · Calm Storyteller (Hindi)', lang: 'hi-IN' },
];

const TARGET_LANGUAGES = [
  { code: 'hi-IN', style: 'code-mixed' as const, label: 'Hinglish (Everyday)' },
  { code: 'hi-IN', style: 'modern-colloquial' as const, label: 'Hindi (Simple)' },
  { code: 'hi-IN', style: 'formal' as const, label: 'Hindi (Literary)' },
  { code: 'en-IN', style: 'modern-colloquial' as const, label: 'English (Plain)' },
  { code: 'kn-IN', style: 'modern-colloquial' as const, label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ta-IN', style: 'modern-colloquial' as const, label: 'Tamil (தமிழ்)' },
  { code: 'te-IN', style: 'modern-colloquial' as const, label: 'Telugu (తెలుగు)' },
  { code: 'bn-IN', style: 'modern-colloquial' as const, label: 'Bengali (বাংলা)' },
  { code: 'mr-IN', style: 'modern-colloquial' as const, label: 'Marathi (मराठी)' },
];

type TranslationCache = {
  text: string;
  label: string;
};

type LightboxItem = {
  imageUrl: string;
  caption?: string;
  alt?: string;
};

function isTextSpeakable(block: ReaderBlock): boolean {
  return (
    block.type !== 'image' &&
    block.type !== 'chart' &&
    block.type !== 'code' &&
    block.type !== 'math' &&
    block.type !== 'table' &&
    block.text.trim().length > 0
  );
}

function sameMediaAsset(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const extract = (u: string) => {
    const m = u.match(/substack-post-media\.s3\.amazonaws\.com(?:%2F|\/)public(?:%2F|\/)images(?:%2F|\/)([^?&#"']+)/i);
    return m?.[1] ? decodeURIComponent(m[1]).toLowerCase() : u.split('?')[0].toLowerCase();
  };
  return extract(a) === extract(b);
}

export function ReaderView({
  book,
  allBooks,
  allRecalls,
  userMemories,
  structuredMemories = [],
  derivedInsights = [],
  livingThemeSyntheses = {},
  personalizationEnabled,
  collections,
  bookRecalls,
  autoListen = false,
  goal,
  preferences,
  languagePreferences,
  onUpdatePreferences,
  onBack,
  onOpenBook,
  jumpTarget,
  onClearJumpTarget,
  onSaveReadingPosition,
  onSelectChapter,
  onCompleteChapter,
  onUpdatePdfPage,
  onUpdatePhysicalProgress,
  onAddChapter,
  onRefreshWebBook,
  onLogReadingMinutes,
  onLogAudioSession,
  onLogTranslation,
  onToggleHighlight,
  onAddPdfHighlight,
  onRemovePdfHighlight,
  onAddNote,
  onSaveAssistantTakeaway,
  onDeleteNote,
  onDeleteRecall,
  onUpdateRecallExample,
  onUpdateReadingMode,
  onUpdateBookLanguages,
  onMoveBookToCollection,
  onUpdateBookTags,
  onUpdatePageTags,
  onSavePronunciationDict,
  onStartRecall,
  onDeleteBook,
  activeCommitment = null,
  onOpenCommitment,
  voiceActive = false,
  voiceState = 'idle',
  onSleepVoice,
  onOpenVoiceCompanion,
  onToggleBookmark,
  onDeleteBookmark,
  onMarkBookAsRead,
  onSetActualProgress,
  onSpeakEndOfBookPrompt,
  onStartVoiceAnswer,
  onToggleCheckpoint,
  onClearCheckpoints,
}: ReaderViewProps) {
  const collectionOptions = useMemo(
    () => flattenCollectionOptions(collections, [book]),
    [collections, book],
  );
  const validColIds = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const activeChapter = getBookActiveChapter(book);
  const readingMode: ReadingMode = book.readingMode || 'remember';
  const theme: ReaderTheme = preferences.theme;
  const fontSize: FontSizeKey = preferences.fontSize;
  const [viewMode, setViewMode] = useState<'pdf' | 'text'>(book.pdfStorageKey ? 'pdf' : 'text');
  const [journalTab, setJournalTab] = useState<'all' | 'takeaways' | 'highlights'>('all');
  const [openMenu, setOpenMenu] = useState<'appearance' | 'audio' | 'share' | 'more' | null>(null);
  const [showStudyTools, setShowStudyTools] = useState(false);
  const [discussAuthor, setDiscussAuthor] = useState('You');
  const [shareCopied, setShareCopied] = useState<'link' | 'summary' | null>(null);
  const [selectionBar, setSelectionBar] = useState<{
    blockId: string;
    selectedText: string;
    x: number;
    y: number;
  } | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const [justCompletedChapter, setJustCompletedChapter] = useState(false);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [refreshingWeb, setRefreshingWeb] = useState(false);
  const [addingTagScope, setAddingTagScope] = useState<'book' | 'page' | null>(null);
  const [tagInputDraft, setTagInputDraft] = useState('');

  // Lightweight Post-Session Reflection state ("Anything worth remembering from this session?")
  const [reflectionMode, setReflectionMode] = useState<'idle' | 'highlight' | 'reflect' | 'skipped' | 'saved'>('idle');
  const [quickReflectionDraft, setQuickReflectionDraft] = useState('');
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const restoredForKeyRef = useRef<string>('');
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [saveIdeaOpen, setSaveIdeaOpen] = useState(false);
  const [saveIdeaDraft, setSaveIdeaDraft] = useState('');
  const [bookmarkToast, setBookmarkToast] = useState<string | null>(null);
  const [memorySparks, setMemorySparks] = useState<ReadingMemorySpark[]>([]);
  const [sparkDismissedKey, setSparkDismissedKey] = useState<string>('');

  // Proactive End-of-Book / Last-Page Check-In ("Mark as read, or how much have you actually read?")
  const [scrolledToFinalEnd, setScrolledToFinalEnd] = useState(false);
  const [endPromptDismissedBookId, setEndPromptDismissedBookId] = useState<string | null>(null);
  const [endPromptMode, setEndPromptMode] = useState<'ask' | 'adjust'>('ask');
  const [actualPctDraft, setActualPctDraft] = useState<number>(50);
  const [actualPageDraft, setActualPageDraft] = useState<string>('');
  const spokenEndPromptBookRef = useRef<string | null>(null);

  const isOnFinalChapter = useMemo(() => {
    const chapters = book.chapters || [];
    if (chapters.length <= 1) return true;
    return chapters[chapters.length - 1]?.id === activeChapter.id;
  }, [book.chapters, activeChapter.id]);

  const totalBookPages = book.pdfPageCount || book.totalPages || 0;
  const reachedLastPageOr100 = useMemo(() => {
    if (book.finished) return false;
    const hitPdfEnd = Boolean(
      book.pdfPageCount && book.pdfPageCount >= 1 && (book.lastPdfPage || 1) >= book.pdfPageCount,
    );
    const hitPhysicalEnd = Boolean(
      book.totalPages && book.totalPages >= 1 && (book.currentPage || 0) >= book.totalPages,
    );
    const hitPct100 = book.progressPct >= 100;
    const hitScrollEnd = scrolledToFinalEnd && isOnFinalChapter && viewMode !== 'pdf';
    return hitPdfEnd || hitPhysicalEnd || hitPct100 || hitScrollEnd;
  }, [
    book.finished,
    book.pdfPageCount,
    book.lastPdfPage,
    book.totalPages,
    book.currentPage,
    book.progressPct,
    scrolledToFinalEnd,
    isOnFinalChapter,
    viewMode,
  ]);

  const showEndOfBookPrompt =
    reachedLastPageOr100 && endPromptDismissedBookId !== book.id && Boolean(onMarkBookAsRead);

  // Reset end-of-book state cleanly when switching books
  useEffect(() => {
    setScrolledToFinalEnd(false);
    setEndPromptMode('ask');
    setEndPromptDismissedBookId(null);
    const fallbackPct = book.progressPct > 0 && book.progressPct < 100 ? book.progressPct : 50;
    setActualPctDraft(fallbackPct);
    setActualPageDraft(totalBookPages > 0 ? String(Math.max(1, Math.round((fallbackPct / 100) * totalBookPages))) : '');
  }, [book.id, totalBookPages]);

  // Proactively have Mempa speak aloud and listen for confirmation the moment the user reaches 100% / last page!
  useEffect(() => {
    if (!showEndOfBookPrompt || !onSpeakEndOfBookPrompt) return;
    if (spokenEndPromptBookRef.current === book.id) return;
    spokenEndPromptBookRef.current = book.id;
    onSpeakEndOfBookPrompt(book);
  }, [showEndOfBookPrompt, onSpeakEndOfBookPrompt, book]);

  // Phase 3: Quiet Reading-Time Cross-Book Memory Sparks (zero distraction, 100% grounded)
  useEffect(() => {
    const chapterKey = `${book.id}:${activeChapter.id}`;
    const excerpt = (activeChapter.blocks || [])
      .slice(0, 8)
      .map((b) => b.text)
      .join(' ')
      .slice(0, 1200);
    if (!excerpt && !book.title) {
      setMemorySparks([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetchReadingMemorySparks({
          activeBook: book,
          chapterTitle: activeChapter.title,
          excerpt,
          books: allBooks,
          collections,
          memories: structuredMemories,
          derivedInsights,
          livingThemeSyntheses,
          recalls: allRecalls,
        });
        if (!cancelled) {
          setMemorySparks((res.sparks || []).slice(0, 1));
          if (sparkDismissedKey && sparkDismissedKey !== chapterKey) {
            setSparkDismissedKey('');
          }
        }
      } catch {
        if (!cancelled) setMemorySparks([]);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Only re-fetch when changing books/chapters or when memory insights evolve
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, activeChapter.id, derivedInsights.length, Object.keys(livingThemeSyntheses).length]);

  const pageTagScope = useMemo(
    () =>
      getPageTagKey({
        isPdf: Boolean(book.pdfStorageKey && viewMode === 'pdf'),
        pdfPage: book.lastPdfPage || 1,
        isPhysical: book.format === 'physical_book',
        physicalPage: book.currentPage || 1,
        chapterId: activeChapter?.id,
      }),
    [book.pdfStorageKey, viewMode, book.lastPdfPage, book.format, book.currentPage, activeChapter?.id],
  );
  const bookLevelTags = book.tags || [];
  const currentPageTags = (book.pageTags && book.pageTags[pageTagScope.key]) || [];

  const handleSubmitTag = () => {
    if (!addingTagScope || !tagInputDraft.trim()) {
      setAddingTagScope(null);
      setTagInputDraft('');
      return;
    }
    if (addingTagScope === 'book') {
      onUpdateBookTags(book.id, addTagToList(bookLevelTags, tagInputDraft));
    } else {
      onUpdatePageTags(book.id, pageTagScope.key, addTagToList(currentPageTags, tagInputDraft));
    }
    setTagInputDraft('');
    setAddingTagScope(null);
  };

  const resolveDefaultTranslateIdx = () => {
    const prefLang =
      book.preferredExplanationLanguage ||
      (book.language === 'hi-IN' ? 'en-IN' : languagePreferences.preferredExplanationLanguage);
    const prefStyle = languagePreferences.preferredExplanationStyle || 'code-mixed';
    const exact = TARGET_LANGUAGES.findIndex((t) => t.code === prefLang && t.style === prefStyle);
    if (exact >= 0) return exact;
    const byLang = TARGET_LANGUAGES.findIndex((t) => t.code === prefLang);
    return byLang >= 0 ? byLang : 0;
  };

  const resolveDefaultSpeaker = () => {
    const prefAudio = book.preferredAudioLanguage || (book.language === 'hi-IN' ? 'hi-IN' : languagePreferences.preferredAudioLanguage);
    if (prefAudio === 'hi-IN') return 'kavya_hi_conversational';
    return languagePreferences.preferredTtsSpeaker || 'simran_en_customer';
  };

  const [showAudioDock, setShowAudioDock] = useState(autoListen);
  const [speaker, setSpeaker] = useState(resolveDefaultSpeaker);
  const [pace, setPace] = useState(1.0);
  const [playingBlockId, setPlayingBlockId] = useState<string | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioNotice, setAudioNotice] = useState('');
  const [buildingDict, setBuildingDict] = useState(false);

  const [translateTargetIdx, setTranslateTargetIdx] = useState(resolveDefaultTranslateIdx);
  const [translations, setTranslations] = useState<Record<string, TranslationCache>>({});
  const [translatingBlockId, setTranslatingBlockId] = useState<string | null>(null);

  // Physical book companion controls
  const [physPageDraft, setPhysPageDraft] = useState(String(book.currentPage || 0));
  const [physChapterDraft, setPhysChapterDraft] = useState(book.chapterTitle || '');
  const [physQuoteDraft, setPhysQuoteDraft] = useState('');
  const [editingRecallExId, setEditingRecallExId] = useState<string | null>(null);
  const [recallExDraft, setRecallExDraft] = useState('');

  const [openNotesBlockId, setOpenNotesBlockId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [confirmDeleteBook, setConfirmDeleteBook] = useState(false);

  // Lightbox Zoom Modal (up to 350% like original Mempa!)
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const lightboxRef = useRef<HTMLDialogElement | null>(null);

  const [podcastLoading, setPodcastLoading] = useState(false);
  const [podcastTurns, setPodcastTurns] = useState<
    Array<{ host: 'Aanya' | 'Kabir'; speaker: string; text: string; audioBase64: string | null }>
  >([]);
  const [activePodcastTurn, setActivePodcastTurn] = useState<number | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const stopFlagRef = useRef(false);
  const loggedAudioForBookRef = useRef(false);
  const onLogMinutesRef = useRef(onLogReadingMinutes);
  onLogMinutesRef.current = onLogReadingMinutes;
  const lastActivityAtRef = useRef(Date.now());
  const unflushedMinutesRef = useRef(0);

  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;
    if (lightbox && !dialog.open) {
      setZoomPct(100);
      dialog.showModal();
    } else if (!lightbox && dialog.open) {
      dialog.close();
    }
  }, [lightbox]);

  // Idle-aware active reading timer: pauses after 90s inactivity, batches XP (no per-minute toast spam)
  useEffect(() => {
    const markActive = () => {
      lastActivityAtRef.current = Date.now();
    };
    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('scroll', markActive, { passive: true });
    window.addEventListener('wheel', markActive, { passive: true });

    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const idleMs = Date.now() - lastActivityAtRef.current;
      if (idleMs > 90_000) return;

      setSessionSeconds((prev) => {
        const next = prev + 1;
        if (next > 0 && next % 60 === 0) {
          unflushedMinutesRef.current += 1;
          if (unflushedMinutesRef.current >= 5) {
            onLogMinutesRef.current(unflushedMinutesRef.current, false);
            unflushedMinutesRef.current = 0;
          }
        }
        return next;
      });
    }, 1000);

    return () => {
      window.clearInterval(id);
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('scroll', markActive);
      window.removeEventListener('wheel', markActive);
      if (unflushedMinutesRef.current > 0) {
        onLogMinutesRef.current(unflushedMinutesRef.current, true);
        unflushedMinutesRef.current = 0;
      }
    };
  }, [book.id, activeChapter.id]);

  const speakableBlocks = useMemo(
    () => activeChapter.blocks.filter(isTextSpeakable),
    [activeChapter.blocks],
  );

  const stopAudio = () => {
    stopFlagRef.current = true;
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingBlockId(null);
    setActivePodcastTurn(null);
    setAudioLoading(false);
  };

  useEffect(() => {
    stopAudio();
    setTranslations({});
    setPodcastTurns([]);
    setConfirmDeleteBook(false);
    setViewMode(book.pdfStorageKey ? 'pdf' : 'text');
    setPhysPageDraft(String(book.currentPage || 0));
    setPhysChapterDraft(book.chapterTitle || '');
    loggedAudioForBookRef.current = false;
    setSpeaker(resolveDefaultSpeaker());
    setTranslateTargetIdx(resolveDefaultTranslateIdx());
    if (autoListen) {
      setShowAudioDock(true);
      // Actually start Eyes-Free Audio playback automatically (gracefully informs user if browser blocks autoplay)
      const timer = window.setTimeout(() => {
        void playFromBlockId();
      }, 120);
      return () => {
        window.clearTimeout(timer);
        stopAudio();
      };
    }
    return () => stopAudio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, activeChapter.id]);

  // Deep-link jump handling (from Knowledge Briefs, Assistant source citations, or Mempa Voice Agent)
  useEffect(() => {
    if (!jumpTarget || jumpTarget.bookId !== book.id) return;
    const anchor = (jumpTarget.anchor || '').trim();
    const snippet = (jumpTarget.snippet || '').trim();

    // 0. Switch view mode (Text vs Original PDF) if requested by Mempa Voice Agent
    if (jumpTarget.viewMode) {
      setViewMode(jumpTarget.viewMode);
      if (!jumpTarget.pageNumber && !anchor && !snippet && !jumpTarget.blockId) {
        onClearJumpTarget?.();
        return;
      }
    }

    // 1. PDF page jump if requested or parsed from anchor (e.g. "p. 12" / "Page 12")
    const pageMatch = anchor.match(/(?:p\.|page)\s*(\d+)/i);
    const targetPage = jumpTarget.pageNumber || (pageMatch ? Number(pageMatch[1]) : undefined);
    if (targetPage && book.pdfStorageKey && viewMode === 'pdf') {
      onUpdatePdfPage(book.id, targetPage, Math.max(book.pdfPageCount || targetPage, targetPage));
      onClearJumpTarget?.();
      return;
    }

    // 2. Switch chapter if anchor matches a different chapter in this book
    if (anchor && book.chapters.length > 1) {
      const anchorLower = anchor.toLowerCase();
      const matchedCh = book.chapters.find(
        (c) =>
          c.title.toLowerCase().includes(anchorLower) ||
          anchorLower.includes(c.title.toLowerCase()),
      );
      if (matchedCh && matchedCh.id !== activeChapter.id) {
        onSelectChapter(book.id, matchedCh.id);
        return; // Effect will re-run once activeChapter switches
      }
    }

    // 3. Scroll directly to the cited block in the active chapter & highlight it briefly
    const findBlock = (): ReaderBlock | undefined => {
      if (jumpTarget.blockId) {
        const direct = activeChapter.blocks.find((b) => b.id === jumpTarget.blockId);
        if (direct) return direct;
      }
      const probe = (snippet || anchor).replace(/[“”"…]/g, '').trim().toLowerCase();
      if (probe.length >= 6) {
        const shortProbe = probe.slice(0, 42);
        const bySnippet = activeChapter.blocks.find((b) => b.text.toLowerCase().includes(shortProbe));
        if (bySnippet) return bySnippet;
        const words = probe.split(/\s+/).filter((w) => w.length >= 4).slice(0, 5);
        if (words.length > 0) {
          let best: { blk: ReaderBlock; score: number } | null = null;
          for (const blk of activeChapter.blocks) {
            const txt = blk.text.toLowerCase();
            const score = words.reduce((s, w) => s + (txt.includes(w) ? 1 : 0), 0);
            if (score > 0 && (!best || score > best.score)) best = { blk, score };
          }
          if (best) return best.blk;
        }
      }
      return activeChapter.blocks[0];
    };

    const targetBlock = findBlock();
    if (targetBlock) {
      restoredForKeyRef.current = `${book.id}::${activeChapter.id}`;
      const timer = window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(targetBlock.id)}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setFocusedBlockId(targetBlock.id);
        onClearJumpTarget?.();
      }, 90);
      const clearPulse = window.setTimeout(() => setFocusedBlockId(null), 3800);
      return () => {
        window.clearTimeout(timer);
        window.clearTimeout(clearPulse);
      };
    }
    onClearJumpTarget?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTarget, book.id, activeChapter.id, viewMode]);

  // Restore exact last reading position (block or scroll percentage) when opening a text book/article
  useEffect(() => {
    if (viewMode === 'pdf' || (jumpTarget && jumpTarget.bookId === book.id)) return;
    const key = `${book.id}::${activeChapter.id}`;
    if (restoredForKeyRef.current === key) return;
    restoredForKeyRef.current = key;

    const timer = window.setTimeout(() => {
      if (book.lastBlockId) {
        const el = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(book.lastBlockId)}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'auto', block: 'start' });
          return;
        }
      }
      if ((book.lastScrollPct ?? 0) > 2) {
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (maxScroll > 120) {
          window.scrollTo({ top: Math.round((maxScroll * (book.lastScrollPct || 0)) / 100), behavior: 'auto' });
        }
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [book.id, activeChapter.id, book.lastBlockId, book.lastScrollPct, viewMode, jumpTarget]);

  // Throttled scroll-position persistence so returning to a long essay/chapter restores right where you stopped
  useEffect(() => {
    if (viewMode === 'pdf' || !onSaveReadingPosition) return;
    let debounceTimer: number | null = null;
    const onScroll = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const pct = Math.min(100, Math.max(0, Math.round((window.scrollY / maxScroll) * 100)));
        if (pct >= 96 && isOnFinalChapter && !book.finished) {
          setScrolledToFinalEnd(true);
        }
        const blockEls = Array.from(document.querySelectorAll<HTMLElement>('[data-block-id]'));
        const visibleEl = blockEls.find((el) => el.getBoundingClientRect().top >= 60);
        onSaveReadingPosition(book.id, {
          lastScrollPct: pct,
          lastBlockId: visibleEl?.dataset.blockId,
        });
      }, 900);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (debounceTimer) window.clearTimeout(debounceTimer);
    };
  }, [book.id, viewMode, onSaveReadingPosition, isOnFinalChapter, book.finished]);

  const playBase64OrBrowser = (
    audioBase64: string | null,
    fallbackText: string,
    lang: string,
    rate: number,
  ): Promise<void> =>
    new Promise((resolve) => {
      if (stopFlagRef.current) return resolve();
      if (audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
        audio.playbackRate = Math.min(1.6, Math.max(0.7, rate));
        audioElRef.current = audio;
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => {
          setAudioNotice('Tap Play Chapter to start audio (browser paused autoplay).');
          stopFlagRef.current = true;
          resolve();
        });
        return;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utt = new SpeechSynthesisUtterance(fallbackText);
        utt.lang = lang;
        utt.rate = rate;
        utt.onend = () => resolve();
        utt.onerror = () => resolve();
        window.speechSynthesis.speak(utt);
        return;
      }
      setTimeout(resolve, 1400);
    });

  // Single-audio coordination: stop Reader Listen Aloud immediately whenever Mempa Voice Agent takes over
  useEffect(() => {
    const onAudioClaim = (ev: Event) => {
      const owner = (ev as CustomEvent<{ owner?: string }>).detail?.owner;
      if (owner && owner !== 'reader-listen') {
        stopAudio();
      }
    };
    window.addEventListener('mempa:audio-claim', onAudioClaim);
    return () => window.removeEventListener('mempa:audio-claim', onAudioClaim);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playFromBlockId = async (startBlockId?: string) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('mempa:audio-claim', { detail: { owner: 'reader-listen' } }));
    }
    stopAudio();
    stopFlagRef.current = false;
    setShowAudioDock(true);
    setAudioNotice('');
    if (!loggedAudioForBookRef.current) {
      loggedAudioForBookRef.current = true;
      onLogAudioSession();
    }

    const startIdx = startBlockId
      ? Math.max(0, speakableBlocks.findIndex((b) => b.id === startBlockId))
      : 0;

    const selectedSpeakerObj = SPEAKERS.find((s) => s.id === speaker) || SPEAKERS[0];
    const langCode =
      book.preferredAudioLanguage ||
      languagePreferences.preferredAudioLanguage ||
      (book.language === 'hi-IN' ? 'hi-IN' : selectedSpeakerObj.lang);

    for (let i = startIdx; i < speakableBlocks.length; i += 1) {
      if (stopFlagRef.current) break;
      const blk = speakableBlocks[i];
      setPlayingBlockId(blk.id);
      setAudioLoading(true);
      try {
        let spokenText = blk.text;
        if (langCode !== book.language) {
          try {
            const tr = await translateParagraphWithSarvam({
              input: blk.text,
              sourceLanguageCode: book.language,
              targetLanguageCode: langCode,
              style: langCode === 'hi-IN' ? 'code-mixed' : 'modern-colloquial',
            });
            if (tr.translatedText) spokenText = tr.translatedText;
          } catch {
            // fallback to original text
          }
        }
        const res = await synthesizeBulbulSpeech({
          text: spokenText,
          languageCode: langCode,
          speaker,
          pace,
          dictId: book.pronunciationDictId || null,
        });
        setAudioLoading(false);
        if (stopFlagRef.current) break;
        await playBase64OrBrowser(res.audioBase64, spokenText, langCode, pace);
      } catch (err) {
        setAudioLoading(false);
        setAudioNotice(err instanceof Error ? err.message : 'Audio playback paused.');
        break;
      }
    }
    if (!stopFlagRef.current) setPlayingBlockId(null);
  };

  const handleRefreshWebArticle = async () => {
    if (!book.sourceUrl) return;
    setRefreshingWeb(true);
    try {
      const res = await importWebUrlAsBook(book.sourceUrl);
      onRefreshWebBook(book.id, {
        title: res.title,
        author: res.author,
        heroImage: res.heroImage,
        coverImage: res.coverImage,
        blocks: res.blocks,
      });
    } finally {
      setRefreshingWeb(false);
    }
  };

  const handleBuildPronunciationDict = async () => {
    setBuildingDict(true);
    try {
      const excerpt = speakableBlocks.map((b) => b.text).join(' ').slice(0, 1200);
      const res = await createBookPronunciationDict({ bookTitle: book.title, excerpt });
      onSavePronunciationDict(book.id, res.dictId, res.pronunciations);
    } finally {
      setBuildingDict(false);
    }
  };

  const handleTranslateBlock = async (block: ReaderBlock, overrideText?: string) => {
    const target = TARGET_LANGUAGES[translateTargetIdx] || TARGET_LANGUAGES[0];
    setTranslatingBlockId(block.id);
    try {
      const res = await translateParagraphWithSarvam({
        input: overrideText || block.text,
        sourceLanguageCode: book.language,
        targetLanguageCode: target.code,
        style: target.style,
      });
      setTranslations((prev) => ({
        ...prev,
        [block.id]: { text: res.translatedText, label: target.label },
      }));
      onLogTranslation();
    } finally {
      setTranslatingBlockId(null);
    }
  };

  const handleGeneratePodcast = async () => {
    stopAudio();
    setPodcastLoading(true);
    onLogAudioSession();
    try {
      const res = await generateBookClubPodcast({
        bookTitle: book.title,
        chapterTitle: activeChapter.title,
        excerpt: speakableBlocks.map((b) => b.text).join(' '),
        highlights: book.highlights,
        languageCode: book.language === 'hi-IN' ? 'hi-IN' : 'en-IN',
        dictId: book.pronunciationDictId || null,
      });
      setPodcastTurns(res.turns);
      stopFlagRef.current = false;
      for (let i = 0; i < res.turns.length; i += 1) {
        if (stopFlagRef.current) break;
        setActivePodcastTurn(i);
        await playBase64OrBrowser(
          res.turns[i].audioBase64,
          res.turns[i].text,
          book.language === 'hi-IN' ? 'hi-IN' : 'en-IN',
          1.03,
        );
      }
      if (!stopFlagRef.current) setActivePodcastTurn(null);
    } finally {
      setPodcastLoading(false);
    }
  };

  const handlePostInlineNote = (blockId: string) => {
    const cleaned = noteDraft.trim();
    if (!cleaned) return;
    onAddNote(book.id, blockId, cleaned, {
      author: discussAuthor.trim() || 'You',
      chapterOrSection: activeChapter.title,
    });
    setNoteDraft('');
  };

  // Dynamic floating toolbar on text selection (line/sentence/phrase) or Esc/outside dismiss
  useEffect(() => {
    const onSelectionRelease = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const text = sel.toString().trim();
      if (text.length < 2) return;
      const articleEl = articleRef.current;
      if (!articleEl) return;
      const anchorNode = sel.anchorNode;
      if (!anchorNode || !articleEl.contains(anchorNode)) return;
      const anchorEl =
        anchorNode.nodeType === Node.ELEMENT_NODE
          ? (anchorNode as HTMLElement)
          : anchorNode.parentElement;
      const blockEl = anchorEl?.closest<HTMLElement>('[data-block-id]');
      if (!blockEl) return;
      const blockId = blockEl.dataset.blockId || '';
      if (!blockId) return;
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const clampedX = Math.max(150, Math.min(window.innerWidth - 150, rect.left + rect.width / 2));
      const clampedY = Math.max(68, rect.top - 10);
      setSelectionBar({ blockId, selectedText: text, x: clampedX, y: clampedY });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectionBar(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.reader-selection-popover')) return;
      if (!target?.closest('[data-block-id]')) {
        setSelectionBar(null);
      }
    };
    const onScroll = () => setSelectionBar(null);

    document.addEventListener('mouseup', onSelectionRelease);
    document.addEventListener('keyup', onSelectionRelease);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mouseup', onSelectionRelease);
      document.removeEventListener('keyup', onSelectionRelease);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, []);

  const handleExistingHighlightClick = (blockId: string, phrase: string, rect: DOMRect) => {
    const clampedX = Math.max(170, Math.min(window.innerWidth - 170, rect.left + rect.width / 2));
    const clampedY = Math.max(68, rect.top - 10);
    setSelectionBar({ blockId, selectedText: phrase, x: clampedX, y: clampedY });
  };

  const handleCopyShareLink = async () => {
    const url = buildShareDiscussUrl(book, activeChapter);
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied('link');
      window.setTimeout(() => setShareCopied(null), 2400);
    } catch {
      window.prompt('Copy this Mempa discussion link:', url);
    }
  };

  const handleCopyShareSummary = async () => {
    const url = buildShareDiscussUrl(book, activeChapter);
    const text = formatShareSummaryText(book, activeChapter, url);
    try {
      await navigator.clipboard.writeText(text);
      setShareCopied('summary');
      window.setTimeout(() => setShareCopied(null), 2400);
    } catch {
      window.prompt('Copy excerpt & highlights:', text);
    }
  };

  const getActiveNotesForBlock = (blockId: string): InlineNote[] =>
    book.notes.filter((n) => n.blockId === blockId);

  const bookReflections = book.notes.filter(
    (n) => n.blockId === 'reflection-journal' && !n.deleted,
  );

  const heroCandidate = activeChapter.heroImage || book.coverImage;
  const heroAlreadyInline = activeChapter.blocks.some(
    (b) => (b.type === 'image' || b.type === 'chart') && sameMediaAsset(b.imageUrl, heroCandidate),
  );
  const showHeroBanner = Boolean(heroCandidate && !heroAlreadyInline);

  const mm = String(Math.floor(sessionSeconds / 60)).padStart(2, '0');
  const ss = String(sessionSeconds % 60).padStart(2, '0');
  const currentSpeakIdx = playingBlockId ? speakableBlocks.findIndex((b) => b.id === playingBlockId) : -1;
  const sourceTypeLabel = SOURCE_TYPE_META[inferSourceType(book)].shortLabel;
  const sourceLangNative = LANG_SHORT_NATIVE[book.sourceLanguage || book.language || 'en-IN'] || 'EN';

  const openContextualAssistant = (passage = '') => {
    onOpenVoiceCompanion?.(passage || undefined);
  };

  const bookBookmarks = book.bookmarks || [];
  const currentLocationBookmarked = bookBookmarks.some(
    (bm) =>
      bm.chapterId === activeChapter.id &&
      (book.pdfStorageKey && viewMode === 'pdf'
        ? bm.pageNumber === (book.lastPdfPage || 1)
        : true),
  );

  const handleToggleCurrentBookmark = () => {
    if (!onToggleBookmark) return;
    const scrollPct =
      typeof window !== 'undefined' && document.documentElement.scrollHeight > window.innerHeight
        ? Math.min(
            100,
            Math.max(
              0,
              Math.round(
                (window.scrollY / (document.documentElement.scrollHeight - window.innerHeight)) * 100,
              ),
            ),
          )
        : book.lastScrollPct || 0;
    const firstBlock = activeChapter.blocks.find((b) => b.text && b.text.trim().length > 12);
    onToggleBookmark(book.id, {
      chapterId: activeChapter.id,
      chapterTitle: activeChapter.title,
      blockId: focusedBlockId || firstBlock?.id,
      pageNumber: book.pdfStorageKey && viewMode === 'pdf' ? book.lastPdfPage || 1 : book.currentPage,
      scrollPct,
      excerpt: firstBlock?.text?.slice(0, 120),
    });
    setBookmarkToast(currentLocationBookmarked ? 'Bookmark removed' : 'Position bookmarked');
    window.setTimeout(() => setBookmarkToast(null), 2200);
  };

  const handleSaveQuickIdea = () => {
    const cleaned = saveIdeaDraft.trim();
    if (!cleaned) return;
    onAddNote(book.id, focusedBlockId || 'reflection-journal', cleaned, {
      chapterOrSection: activeChapter.title,
      pageNumber: book.pdfStorageKey && viewMode === 'pdf' ? book.lastPdfPage : book.currentPage,
      author: 'You',
    });
    setSaveIdeaDraft('');
    setSaveIdeaOpen(false);
    setBookmarkToast('Idea saved to My Memory');
    window.setTimeout(() => setBookmarkToast(null), 2200);
  };

  return (
    <div className="page-container" style={{ paddingBlockEnd: '5.75rem' }}>
      {/* Friendly Editorial Reader Header (Primary Stitch Reading.html) */}
      <header className="reader-editorial-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            <ArrowLeft size={15} /> Back
          </button>

          <div className="reader-editorial-title-group">
            <span
              className={detectIndicScriptClass(book.title)}
              style={{
                fontWeight: 600,
                fontSize: '0.96rem',
                color: 'var(--ink-primary)',
                maxInlineSize: '280px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {book.title}
            </span>
            <span className="reader-editorial-chapter-badge">
              {activeChapter.title.length > 26 ? `${activeChapter.title.slice(0, 26)}…` : activeChapter.title} · {sourceLangNative}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          {/* 1-click Listen toggle */}
          <button
            type="button"
            className={`btn btn-sm ${playingBlockId ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              if (playingBlockId) stopAudio();
              else playFromBlockId();
            }}
            title={playingBlockId ? 'Stop reading aloud' : 'Listen aloud'}
          >
            <Headphones size={14} /> {playingBlockId ? 'Stop' : 'Listen'}
          </button>

          {/* Aa Appearance Popover (Theme + Font Size) */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className={`btn btn-sm ${openMenu === 'appearance' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setOpenMenu((m) => (m === 'appearance' ? null : 'appearance'))}
              aria-expanded={openMenu === 'appearance'}
            >
              <Type size={13} /> Aa
            </button>
            {openMenu === 'appearance' && (
              <div className="reader-popover reader-popover-right" role="dialog" aria-label="Appearance settings">
                <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Theme</div>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  {(
                    [
                      ['paper', '#FDFBF7', 'Paper'],
                      ['sepia', '#F4EBD9', 'Sepia'],
                      ['night', '#161816', 'Night'],
                    ] as const
                  ).map(([t, swatch, label]) => (
                    <button
                      key={t}
                      type="button"
                      className={`btn btn-sm ${theme === t ? 'btn-primary' : ''}`}
                      onClick={() => onUpdatePreferences({ theme: t })}
                      style={{ gap: '0.35rem' }}
                    >
                      <span style={{ inlineSize: '12px', blockSize: '12px', borderRadius: '999px', background: swatch, border: '1px solid #b5b0a3' }} />
                      {label}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', marginBlockStart: '0.35rem' }}>Text Size</div>
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  {(['S', 'M', 'L', 'XL'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={`btn btn-sm ${fontSize === sz ? 'btn-primary' : ''}`}
                      onClick={() => onUpdatePreferences({ fontSize: sz })}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {book.pdfStorageKey && (
            <div style={{ display: 'inline-flex', background: 'var(--bg-surface-low)', padding: '0.14rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-hairline)', gap: '0.1rem' }}>
              <button
                type="button"
                className={`today-script-btn ${viewMode === 'pdf' ? 'active' : ''}`}
                onClick={() => setViewMode('pdf')}
              >
                PDF
              </button>
              <button
                type="button"
                className={`today-script-btn ${viewMode === 'text' ? 'active' : ''}`}
                onClick={() => setViewMode('text')}
              >
                Text
              </button>
            </div>
          )}

          {/* Grouped More Menu (all secondary tools tucked cleanly away from reading focus) */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="More book actions"
              onClick={() => {
                setConfirmDeleteBook(false);
                setOpenMenu((m) => (m === 'more' ? null : 'more'));
              }}
            >
              <MoreHorizontal size={16} />
            </button>
            {openMenu === 'more' && (
              <div className="reader-popover reader-popover-right" role="menu">
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', padding: '0.1rem 0.25rem 0.25rem' }}>
                  <Clock size={11} style={{ verticalAlign: '-1px', marginInlineEnd: '0.25rem' }} />
                  {mm}:{ss} this session{book.minutesLeft > 0 ? ` · ${book.minutesLeft}m left` : ''}
                </div>
                {onOpenCommitment && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenCommitment(book);
                    }}
                  >
                    <Calendar size={13} /> {activeCommitment ? `Plan (${activeCommitment.targetMinutesPerSession}m${activeCommitment.targetDate ? ` · ${formatCommitmentDate(activeCommitment.targetDate)}` : ''})` : 'Set reading plan'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setOpenMenu(null);
                    onStartRecall(book);
                  }}
                >
                  <Mic size={13} /> Quick Recall
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ justifyContent: 'flex-start' }}
                  disabled={podcastLoading}
                  onClick={() => {
                    setOpenMenu(null);
                    handleGeneratePodcast();
                  }}
                >
                  <Radio size={13} /> {podcastLoading ? 'Preparing Audio Recap…' : '2-Host Audio Recap'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    handleCopyShareLink();
                  }}
                >
                  {shareCopied === 'link' ? <Check size={13} /> : <Share2 size={13} />}
                  {shareCopied === 'link' ? 'Share link copied!' : 'Copy share link'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setShowStudyTools((v) => !v);
                    setOpenMenu(null);
                  }}
                >
                  <Languages size={13} /> {showStudyTools ? 'Hide tags & bilingual bar' : 'Show tags & bilingual bar'}
                </button>
                <div style={{ borderBlockStart: '1px solid var(--border-hairline)', marginBlock: '0.2rem' }} />
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)' }}>
                  Reading Style for This Book
                </div>
                  {(
                    [
                      ['remember', 'Remember Ideas (Recall)'],
                      ['reflect', 'Light Reflection (Unscored)'],
                      ['leisure', 'Just Enjoy (No Recall)'],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      className={`btn btn-sm ${readingMode === m ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ justifyContent: 'flex-start', fontSize: '0.76rem' }}
                      onClick={() => {
                        onUpdateReadingMode(book.id, m);
                        setOpenMenu(null);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                  <div style={{ borderBlockStart: '1px solid var(--border-hairline)', marginBlock: '0.2rem' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', padding: '0.1rem 0.15rem' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)' }}>
                      Book Languages
                    </span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.3rem' }}>
                      <label style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                        Explain in
                        <select
                          value={book.preferredExplanationLanguage || languagePreferences.preferredExplanationLanguage}
                          onChange={(e) => {
                            const code = e.target.value as SupportedLanguageCode;
                            onUpdateBookLanguages(book.id, { preferredExplanationLanguage: code });
                            const idx = TARGET_LANGUAGES.findIndex((t) => t.code === code);
                            if (idx >= 0) setTranslateTargetIdx(idx);
                          }}
                          style={{ padding: '0.24rem 0.35rem', borderRadius: '6px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', fontSize: '0.73rem' }}
                        >
                          <option value="hi-IN">Hindi</option>
                          <option value="en-IN">English</option>
                          <option value="kn-IN">Kannada</option>
                          <option value="ta-IN">Tamil</option>
                          <option value="te-IN">Telugu</option>
                          <option value="bn-IN">Bengali</option>
                          <option value="mr-IN">Marathi</option>
                        </select>
                      </label>
                      <label style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                        Audio in
                        <select
                          value={book.preferredAudioLanguage || book.language}
                          onChange={(e) => {
                            const code = e.target.value as SupportedLanguageCode;
                            onUpdateBookLanguages(book.id, { preferredAudioLanguage: code });
                            setSpeaker(code === 'hi-IN' || code === 'mr-IN' ? 'kavya_hi_conversational' : 'simran_en_customer');
                          }}
                          style={{ padding: '0.24rem 0.35rem', borderRadius: '6px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', fontSize: '0.73rem' }}
                        >
                          <option value="en-IN">English</option>
                          <option value="hi-IN">Hindi</option>
                          <option value="kn-IN">Kannada</option>
                          <option value="ta-IN">Tamil</option>
                          <option value="te-IN">Telugu</option>
                          <option value="bn-IN">Bengali</option>
                          <option value="mr-IN">Marathi</option>
                        </select>
                      </label>
                    </div>
                  </div>
                  <div style={{ borderBlockStart: '1px solid var(--border-hairline)', marginBlock: '0.2rem' }} />
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', padding: '0.1rem 0.15rem' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)' }}>
                      Collection
                    </span>
                    <select
                      aria-label="Move item to collection"
                      value={book.collectionId && validColIds.has(book.collectionId) ? book.collectionId : ''}
                      onChange={(e) => {
                        onMoveBookToCollection(book.id, e.target.value || null);
                        setOpenMenu(null);
                      }}
                      style={{
                        padding: '0.32rem 0.48rem',
                        borderRadius: '7px',
                        border: '1px solid var(--border-strong)',
                        background: 'var(--bg-paper)',
                        color: 'var(--ink-primary)',
                        fontSize: '0.76rem',
                      }}
                    >
                      <option value="">Unsorted</option>
                      {collectionOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div style={{ borderBlockStart: '1px solid var(--border-hairline)', marginBlock: '0.2rem' }} />
                  {book.sourceUrl && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ justifyContent: 'flex-start' }}
                      disabled={refreshingWeb}
                      onClick={() => {
                        setOpenMenu(null);
                        handleRefreshWebArticle();
                      }}
                    >
                      <RefreshCw size={13} /> {refreshingWeb ? 'Refreshing…' : 'Refresh Web Article'}
                    </button>
                  )}
                  {confirmDeleteBook ? (
                    <div style={{ display: 'flex', gap: '0.3rem' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ background: '#b93829', color: '#fff', borderColor: '#b93829', flex: 1 }}
                        onClick={() => onDeleteBook(book.id)}
                      >
                        Confirm Delete
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDeleteBook(false)}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ justifyContent: 'flex-start', color: 'var(--brand-coral)' }}
                      onClick={() => setConfirmDeleteBook(true)}
                    >
                      <Trash2 size={13} /> Remove Book
                    </button>
                  )}
                </div>
              )}
            </div>
        </div>
      </header>

      {/* Margin-Tick Reading Progress Ruler (Primary Stitch Reading.html) */}
      <div style={{ marginBlockEnd: book.checkpoints && book.checkpoints.length > 0 ? '0.65rem' : '1.15rem' }}>
        <MarginTickRuler
          pct={book.progressPct}
          label={`${book.progressPct}%${book.minutesLeft > 0 ? ` · ~${book.minutesLeft} min left` : ' · Complete'}`}
        />
      </div>

      {/* Non-Destructive Reading Checkpoints (Milestones layered over original chapters/pages) */}
      {book.checkpoints && book.checkpoints.length > 0 && (
        <section className="reader-checkpoints-strip" aria-label="Reading checkpoints">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', letterSpacing: '0.06em' }}>
              CHECKPOINTS · {book.checkpoints.filter((c) => c.completed).length}/{book.checkpoints.length} REACHED
            </span>
            {onClearCheckpoints && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: '0.7rem', padding: '0.1rem 0.4rem', color: 'var(--ink-muted)' }}
                onClick={() => onClearCheckpoints(book.id)}
                title="Remove checkpoints (your chapters and notes stay untouched)"
              >
                Clear
              </button>
            )}
          </div>
          <div className="reader-checkpoints-row">
            {book.checkpoints.map((cp) => {
              const isNext =
                !cp.completed &&
                book.checkpoints!.find((x) => !x.completed)?.id === cp.id;
              return (
                <div
                  key={cp.id}
                  className={`reader-checkpoint-pill ${cp.completed ? 'done' : isNext ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    className="reader-checkpoint-check"
                    aria-label={cp.completed ? `Unmark ${cp.title}` : `Mark ${cp.title} reached`}
                    aria-pressed={cp.completed}
                    onClick={() => onToggleCheckpoint?.(book.id, cp.id)}
                  >
                    {cp.completed ? '✓' : cp.index}
                  </button>
                  <button
                    type="button"
                    className="reader-checkpoint-jump"
                    onClick={() => {
                      if (book.pdfStorageKey && viewMode === 'pdf') {
                        const targetPage =
                          cp.startPage ||
                          Math.max(
                            1,
                            Math.round(
                              (((cp.index > 1 ? book.checkpoints![cp.index - 2]?.targetPct || 0 : 0) / 100) *
                                (book.pdfPageCount || book.totalPages || 1)),
                            ),
                          );
                        onUpdatePdfPage(book.id, targetPage, book.pdfPageCount || cp.endPage || targetPage);
                        if (cp.chapterIds && cp.chapterIds[0]) {
                          onSelectChapter(book.id, cp.chapterIds[0]);
                        }
                      } else if (cp.chapterIds && cp.chapterIds[0]) {
                        onSelectChapter(book.id, cp.chapterIds[0]);
                      } else if (cp.startPage && book.pdfStorageKey) {
                        onUpdatePdfPage(book.id, cp.startPage, book.pdfPageCount || cp.endPage || cp.startPage);
                      } else if (typeof window !== 'undefined') {
                        const prevTargetPct = cp.index > 1 ? book.checkpoints![cp.index - 2]?.targetPct || 0 : 0;
                        const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
                        window.scrollTo({ top: Math.round((prevTargetPct / 100) * maxY), behavior: 'smooth' });
                      }
                    }}
                  >
                    <strong>{cp.title}</strong>
                    <span className="reader-checkpoint-meta">
                      {cp.rangeLabel} · ~{cp.minutes}m
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Phase 3: Quiet Reading-Time Cross-Book Memory Whisper (only when high-confidence link exists) */}
      {memorySparks[0] && sparkDismissedKey !== `${book.id}:${activeChapter.id}` && (
        <aside className="reader-memory-whisper" aria-label="Cross-book memory link">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.45rem', flexWrap: 'wrap', flex: 1, minInlineSize: 0 }}>
            <span className="font-mono-sm" style={{ color: memorySparks[0].relation === 'contradicts' ? 'var(--brand-coral)' : 'var(--brand-forest)', textTransform: 'uppercase', flexShrink: 0 }}>
              {memorySparks[0].relation === 'contradicts' ? '✦ Tension' : '✦ Memory link'} · {memorySparks[0].sourceBookTitle}
            </span>
            <span className="reader-memory-whisper-text">
              “{memorySparks[0].snippet}”
            </span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
            {onOpenBook && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: '0.72rem', padding: '0.14rem 0.42rem' }}
                onClick={() => onOpenBook(memorySparks[0].sourceBookId)}
              >
                Open
              </button>
            )}
            {onOpenVoiceCompanion && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: '0.72rem', padding: '0.14rem 0.42rem', color: 'var(--brand-forest)' }}
                onClick={() =>
                  onOpenVoiceCompanion(
                    `Cross-book link with "${memorySparks[0].sourceBookTitle}": ${memorySparks[0].snippet}`,
                  )
                }
              >
                Discuss
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0.14rem', color: 'var(--ink-muted)' }}
              aria-label="Dismiss memory link"
              onClick={() => setSparkDismissedKey(`${book.id}:${activeChapter.id}`)}
            >
              <X size={12} />
            </button>
          </div>
        </aside>
      )}

      <div className="reader-workspace">
      <div className="reader-shell">

        {/* Physical Book Companion Bar (Page Progress + Camera Page Scan + Quick Quote Anchor) */}
        {book.format === 'physical_book' && (
          <section
            className="surface-card"
            style={{
              padding: '0.95rem 1.15rem',
              background: 'var(--bg-paper)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <BookMarked size={13} /> Physical Book Companion
                  {book.bookMetadata?.shelfLocation ? ` · ${book.bookMetadata.shelfLocation}` : ''}
                </div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.04rem', fontWeight: 600 }}>
                  Page {book.currentPage || 0} of {book.totalPages || 300} ({book.progressPct}%)
                  {book.bookMetadata?.publisher ? ` · ${book.bookMetadata.publisher}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const nextP = Math.min(book.totalPages || 300, (book.currentPage || 0) + 10);
                    setPhysPageDraft(String(nextP));
                    onUpdatePhysicalProgress(book.id, nextP, book.totalPages, physChapterDraft);
                  }}
                >
                  +10 pages
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onAddChapter(book.id)}>
                  <Plus size={13} /> Scan Physical Page
                </button>
              </div>
            </div>

            <div className="goal-bar-track" style={{ blockSize: '7px' }}>
              <div className="goal-bar-fill" style={{ width: `${book.progressPct}%` }} />
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.76rem', fontWeight: 600 }}>
                Page
                <input
                  type="number"
                  min={0}
                  max={book.totalPages || 5000}
                  value={physPageDraft}
                  onChange={(e) => setPhysPageDraft(e.target.value)}
                  style={{ inlineSize: '72px', padding: '0.32rem 0.45rem', borderRadius: '7px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                />
              </label>
              <input
                type="text"
                placeholder="Current chapter or section…"
                value={physChapterDraft}
                onChange={(e) => setPhysChapterDraft(e.target.value)}
                style={{ flex: '1 1 180px', padding: '0.34rem 0.58rem', borderRadius: '7px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onUpdatePhysicalProgress(
                    book.id,
                    Number(physPageDraft) || 0,
                    book.totalPages,
                    physChapterDraft,
                  )
                }
              >
                Update Progress
              </button>
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder={`Save a quote or note from page ${physPageDraft || book.currentPage || 1}…`}
                value={physQuoteDraft}
                onChange={(e) => setPhysQuoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && physQuoteDraft.trim()) {
                    onToggleHighlight(book.id, physQuoteDraft.trim());
                    onAddNote(book.id, 'reflection-journal', physQuoteDraft.trim(), {
                      chapterOrSection: physChapterDraft || book.chapterTitle,
                      pageNumber: Number(physPageDraft) || book.currentPage || undefined,
                    });
                    setPhysQuoteDraft('');
                  }
                }}
                style={{ flex: 1, minInlineSize: '210px', padding: '0.4rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
              />
              <button
                type="button"
                className="btn btn-amber btn-sm"
                disabled={!physQuoteDraft.trim()}
                onClick={() => {
                  onToggleHighlight(book.id, physQuoteDraft.trim());
                  onAddNote(book.id, 'reflection-journal', physQuoteDraft.trim(), {
                    chapterOrSection: physChapterDraft || book.chapterTitle,
                    pageNumber: Number(physPageDraft) || book.currentPage || undefined,
                  });
                  setPhysQuoteDraft('');
                }}
              >
                <Highlighter size={12} /> Save Quote (p. {physPageDraft || book.currentPage || 1})
              </button>
            </div>
          </section>
        )}

        {/* Multi-Chapter Switcher Bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', paddingInline: '0.15rem' }}>
          {book.chapters.map((ch, i) => (
            <button
              key={ch.id}
              type="button"
              className={`btn btn-sm ${ch.id === activeChapter.id ? 'btn-primary' : ''}`}
              onClick={() => onSelectChapter(book.id, ch.id)}
            >
              {ch.completed ? '✓ ' : `${i + 1}. `}
              {ch.title.length > 34 ? `${ch.title.slice(0, 34)}…` : ch.title}
            </button>
          ))}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAddChapter(book.id)}>
            <Plus size={13} /> Add Chapter
          </button>
          {book.sourceUrl && (
            <a
              href={book.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm"
              style={{ marginInlineStart: 'auto', textDecoration: 'none' }}
            >
              Original <ExternalLink size={12} />
            </a>
          )}
        </div>

        {/* Book / Article-Level & Page / Section-Level Tags Bar (hidden by default for distraction-free reading) */}
        {showStudyTools && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
            padding: '0.45rem 0.75rem',
            borderRadius: '11px',
            background: 'var(--bg-paper)',
            border: '1px solid var(--border-hairline)',
            fontSize: '0.74rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
              <Tag size={12} /> {book.sourceKind === 'web-article' ? 'Article:' : 'Book:'}
            </span>
            {bookLevelTags.map((t) => (
              <span key={`bt-${t}`} className="pill pill-sage" style={{ fontSize: '0.7rem', padding: '0.1rem 0.45rem', gap: '0.22rem' }}>
                #{t}
                <button
                  type="button"
                  aria-label={`Remove book tag ${t}`}
                  onClick={() => onUpdateBookTags(book.id, removeTagFromList(bookLevelTags, t))}
                  style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', display: 'inline-flex' }}
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            {addingTagScope === 'book' ? (
              <input
                type="text"
                autoFocus
                placeholder="tag name…"
                value={tagInputDraft}
                onChange={(e) => setTagInputDraft(e.target.value)}
                onBlur={handleSubmitTag}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleSubmitTag();
                  }
                  if (e.key === 'Escape') {
                    setAddingTagScope(null);
                    setTagInputDraft('');
                  }
                }}
                style={{
                  inlineSize: '125px',
                  padding: '0.16rem 0.45rem',
                  borderRadius: '7px',
                  border: '1px solid var(--brand-forest)',
                  background: 'var(--bg-card)',
                  fontSize: '0.73rem',
                }}
              />
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '0.12rem 0.42rem', fontSize: '0.7rem', color: 'var(--brand-forest)' }}
                onClick={() => {
                  setAddingTagScope('book');
                  setTagInputDraft('');
                }}
              >
                + Tag {book.sourceKind === 'web-article' ? 'article' : 'book'}
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>
              {pageTagScope.label}:
            </span>
            {currentPageTags.map((t) => (
              <span key={`pt-${t}`} className="pill pill-amber" style={{ fontSize: '0.7rem', padding: '0.1rem 0.45rem', gap: '0.22rem' }}>
                #{t}
                <button
                  type="button"
                  aria-label={`Remove page tag ${t}`}
                  onClick={() => onUpdatePageTags(book.id, pageTagScope.key, removeTagFromList(currentPageTags, t))}
                  style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', display: 'inline-flex' }}
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            {addingTagScope === 'page' ? (
              <input
                type="text"
                autoFocus
                placeholder="page tag…"
                value={tagInputDraft}
                onChange={(e) => setTagInputDraft(e.target.value)}
                onBlur={handleSubmitTag}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleSubmitTag();
                  }
                  if (e.key === 'Escape') {
                    setAddingTagScope(null);
                    setTagInputDraft('');
                  }
                }}
                style={{
                  inlineSize: '125px',
                  padding: '0.16rem 0.45rem',
                  borderRadius: '7px',
                  border: '1px solid var(--brand-amber)',
                  background: 'var(--bg-card)',
                  fontSize: '0.73rem',
                }}
              />
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '0.12rem 0.42rem', fontSize: '0.7rem', color: '#824b17' }}
                onClick={() => {
                  setAddingTagScope('page');
                  setTagInputDraft('');
                }}
              >
                + Tag {pageTagScope.label.toLowerCase()}
              </button>
            )}
          </div>
        </div>
        )}

        {/* Follow-Along Audio Dock */}
        {showAudioDock && (
          <div className="audio-dock">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              {playingBlockId ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#42b883', borderColor: '#42b883', color: '#0f1f18' }}
                  onClick={stopAudio}
                >
                  <Square size={12} /> Stop
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#42b883', borderColor: '#42b883', color: '#0f1f18' }}
                  onClick={() => playFromBlockId()}
                >
                  <Play size={12} /> Play Chapter
                </button>
              )}

              <select aria-label="Narrator voice" value={speaker} onChange={(e) => setSpeaker(e.target.value)}>
                {SPEAKERS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>

              <select aria-label="Playback speed" value={pace} onChange={(e) => setPace(Number(e.target.value))}>
                <option value={0.85}>0.85x</option>
                <option value={1.0}>1.0x</option>
                <option value={1.15}>1.15x</option>
                <option value={1.3}>1.3x</option>
              </select>

              <button
                type="button"
                className="btn btn-sm"
                style={{ background: '#263931', borderColor: '#3a5449', color: '#d7ebe1' }}
                onClick={handleBuildPronunciationDict}
                disabled={buildingDict}
              >
                <BookMarked size={12} />{' '}
                {buildingDict
                  ? 'Tuning Names…'
                  : book.pronunciationDictId
                    ? 'Name Pronunciation Active ✓'
                    : 'Smart Name Pronunciation'}
              </button>
            </div>

            <div style={{ fontSize: '0.75rem', color: '#a8c6b7', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Volume2 size={13} />
              {audioLoading
                ? 'Starting audio…'
                : currentSpeakIdx >= 0
                  ? `Reading section ${currentSpeakIdx + 1} of ${speakableBlocks.length}`
                  : 'Ready — synced narration'}
            </div>

            {audioNotice && <div style={{ inlineSize: '100%', fontSize: '0.73rem', color: '#f3ca78' }}>{audioNotice}</div>}
          </div>
        )}

        {/* 2-Host Audio Recap Drawer */}
        {podcastTurns.length > 0 && (
          <section
            className="surface-card"
            style={{
              padding: '1rem 1.15rem',
              background: '#f2f7f4',
              borderColor: 'rgba(35, 93, 70, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.86rem', color: 'var(--brand-forest)' }}>
                <Radio size={15} /> Book Club Audio Recap (Aanya &amp; Kabir)
              </div>
              {activePodcastTurn !== null && (
                <button type="button" className="btn btn-sm" onClick={stopAudio}>
                  <Pause size={12} /> Stop Audio
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {podcastTurns.map((turn, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '0.55rem 0.75rem',
                    borderRadius: '10px',
                    background: activePodcastTurn === idx ? '#ffffff' : 'rgba(255,255,255,0.55)',
                    border: activePodcastTurn === idx ? '1.5px solid #235D46' : '1px solid var(--border-hairline)',
                    fontSize: '0.84rem',
                    lineHeight: 1.5,
                  }}
                >
                  <strong style={{ color: turn.host === 'Aanya' ? '#235D46' : '#9a541a', marginInlineEnd: '0.45rem' }}>
                    {turn.host}:
                  </strong>
                  {turn.text}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Bilingual Lens Selector (toggled via More menu so default reading stays uncluttered) */}
        {showStudyTools && !(book.pdfStorageKey && viewMode === 'pdf') && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
              paddingInline: '0.25rem',
              fontSize: '0.78rem',
              color: 'var(--ink-secondary)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Languages size={14} color="#235D46" />
              <strong>Bilingual Lens:</strong> Read any paragraph in your preferred language
            </span>
            <select
              aria-label="Preferred language"
              value={translateTargetIdx}
              onChange={(e) => setTranslateTargetIdx(Number(e.target.value))}
              style={{
                padding: '0.3rem 0.6rem',
                borderRadius: '8px',
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-card)',
                fontSize: '0.78rem',
              }}
            >
              {TARGET_LANGUAGES.map((t, idx) => (
                <option key={t.label} value={idx}>{t.label}</option>
              ))}
            </select>
          </div>
        )}

        {/* Direct Rendered PDF View (with Text Selection, Pinned Highlights, Page Notes & Closing Recall Ritual) */}
        {book.pdfStorageKey && viewMode === 'pdf' ? (
          <>
            <PdfReaderCanvas
              book={book}
              theme={theme}
              targetLangLabel={(TARGET_LANGUAGES[translateTargetIdx] || TARGET_LANGUAGES[0]).label}
              onPageChange={(pageNum, total) => onUpdatePdfPage(book.id, pageNum, total)}
              onAddPdfHighlight={onAddPdfHighlight}
              onRemovePdfHighlight={onRemovePdfHighlight}
              onAddNote={onAddNote}
              onDeleteNote={onDeleteNote}
              onTranslateSelection={async (selectedText) => {
                const target = TARGET_LANGUAGES[translateTargetIdx] || TARGET_LANGUAGES[0];
                const res = await translateParagraphWithSarvam({
                  input: selectedText,
                  sourceLanguageCode: book.language,
                  targetLanguageCode: target.code,
                  style: target.style,
                });
                onLogTranslation();
                return res.translatedText;
              }}
              onSpeakSelection={async (selectedText) => {
                stopAudio();
                stopFlagRef.current = false;
                if (!loggedAudioForBookRef.current) {
                  loggedAudioForBookRef.current = true;
                  onLogAudioSession();
                }
                const selectedSpeakerObj = SPEAKERS.find((s) => s.id === speaker) || SPEAKERS[0];
                const langCode = book.language === 'hi-IN' ? 'hi-IN' : selectedSpeakerObj.lang;
                const res = await synthesizeBulbulSpeech({
                  text: selectedText,
                  languageCode: langCode,
                  speaker,
                  pace,
                  dictId: book.pronunciationDictId || null,
                });
                await playBase64OrBrowser(res.audioBase64, selectedText, langCode, pace);
              }}
              onDiscussSelection={(selectedText) => {
                openContextualAssistant(selectedText);
              }}
              onToggleCheckpoint={onToggleCheckpoint}
            />

            {/* PDF Lightweight Post-Session Reflection (skipping always allowed) */}
            {reflectionMode !== 'skipped' && (
              <div className="reader-closing-ritual" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.7rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      <OrganicThreadMark state="connected" size="sm" /> Optional Reflection · Page {book.lastPdfPage || 1}{book.pdfPageCount ? ` of ${book.pdfPageCount}` : ''}
                    </div>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.04rem', fontWeight: 600, marginBlockStart: '0.14rem' }}>
                      Anything worth remembering from this session?
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-sm" onClick={() => setReflectionMode('reflect')}>
                      Write reflection
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onStartRecall(book)}>
                      <Mic size={13} /> Explain an idea
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReflectionMode('skipped')}>
                      Skip
                    </button>
                  </div>
                </div>
                {reflectionMode === 'reflect' && (
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      autoFocus
                      placeholder="Jot one thought or takeaway from these pages…"
                      value={quickReflectionDraft}
                      onChange={(e) => setQuickReflectionDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && quickReflectionDraft.trim()) {
                          onAddNote(book.id, 'reflection-journal', quickReflectionDraft.trim(), {
                            chapterOrSection: activeChapter.title,
                            pageNumber: book.lastPdfPage || 1,
                          });
                          setQuickReflectionDraft('');
                          setReflectionMode('saved');
                        }
                      }}
                      style={{ flex: 1, minInlineSize: '200px', padding: '0.44rem 0.65rem', borderRadius: '8px', border: '1px solid var(--brand-forest)', background: 'var(--bg-card)', fontSize: '0.84rem' }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!quickReflectionDraft.trim()}
                      onClick={() => {
                        onAddNote(book.id, 'reflection-journal', quickReflectionDraft.trim(), {
                          chapterOrSection: activeChapter.title,
                          pageNumber: book.lastPdfPage || 1,
                        });
                        setQuickReflectionDraft('');
                        setReflectionMode('saved');
                      }}
                    >
                      Save
                    </button>
                  </div>
                )}
                {reflectionMode === 'saved' && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
                    ✓ Saved to your notes for this source.
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
        /* Main Reading Surface */
        <article
          ref={articleRef}
          className="reader-paper"
          data-reader-theme={theme}
          data-font-size={fontSize}
        >

          {/* Dynamic Floating Selection Toolbar (appears ONLY on text selection or clicking an existing highlight) */}
          {selectionBar && (() => {
            const selBlock = activeChapter.blocks.find((b) => b.id === selectionBar.blockId);
            if (!selBlock || !selectionBar.selectedText) return null;
            const targetText = selectionBar.selectedText;
            const selHighlighted = book.highlights.includes(targetText);
            const activeColor: HighlightColor | null = selHighlighted
              ? book.highlightColors?.[targetText] || 'amber'
              : null;
            const selNoteCount = getActiveNotesForBlock(selBlock.id).filter((n) => !n.deleted).length;
            return (
              <div
                className="reader-selection-popover"
                style={{ left: `${selectionBar.x}px`, top: `${selectionBar.y}px` }}
                role="toolbar"
                aria-label="Selection actions"
                onMouseDown={(e) => e.preventDefault()}
              >
                {/* 4 Color-Tagged Highlight Swatches */}
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.28rem',
                    paddingInline: '0.35rem 0.45rem',
                    borderInlineEnd: '1px solid rgba(255,255,255,0.16)',
                  }}
                >
                  <Highlighter size={12} color="#b7d4c6" />
                  {(['amber', 'sage', 'rose', 'sky'] as HighlightColor[]).map((color) => {
                    const pal = HIGHLIGHT_PALETTE[color];
                    const isActiveColor = activeColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        title={isActiveColor ? `Remove ${pal.label} highlight` : `Highlight · ${pal.label}`}
                        aria-label={isActiveColor ? `Remove ${pal.label} highlight` : `Highlight in ${pal.label}`}
                        onClick={() => {
                          onToggleHighlight(book.id, targetText, color);
                          setSelectionBar(null);
                          window.getSelection()?.removeAllRanges();
                        }}
                        style={{
                          inlineSize: '18px',
                          blockSize: '18px',
                          borderRadius: '999px',
                          background: pal.dot,
                          border: isActiveColor ? '2px solid #ffffff' : '1.5px solid rgba(255,255,255,0.28)',
                          boxShadow: isActiveColor ? '0 0 0 2px #172720 inset' : 'none',
                          cursor: 'pointer',
                          padding: 0,
                          flexShrink: 0,
                        }}
                      />
                    );
                  })}
                  {selHighlighted && (
                    <button
                      type="button"
                      className="reader-selection-btn"
                      style={{ padding: '0.18rem 0.4rem', fontSize: '0.69rem', color: '#f3b4a9' }}
                      onClick={() => {
                        onToggleHighlight(book.id, targetText);
                        setSelectionBar(null);
                        window.getSelection()?.removeAllRanges();
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  className="reader-selection-btn"
                  style={{ color: '#9cf2cb' }}
                  onClick={() => {
                    openContextualAssistant(selectionBar.selectedText);
                    setSelectionBar(null);
                    window.getSelection()?.removeAllRanges();
                  }}
                >
                  <Mic size={13} /> Ask Mempa
                </button>
                <button
                  type="button"
                  className="reader-selection-btn"
                  disabled={translatingBlockId === selBlock.id}
                  onClick={() => {
                    handleTranslateBlock(selBlock, selectionBar.selectedText || undefined);
                    setSelectionBar(null);
                    window.getSelection()?.removeAllRanges();
                  }}
                >
                  <Languages size={12} /> {translatingBlockId === selBlock.id ? 'Translating…' : 'Explain / Translate'}
                </button>
                <button
                  type="button"
                  className="reader-selection-btn"
                  onClick={() => {
                    playFromBlockId(selBlock.id);
                    setSelectionBar(null);
                    window.getSelection()?.removeAllRanges();
                  }}
                >
                  <Volume2 size={12} /> Listen here
                </button>
                <button
                  type="button"
                  className="reader-selection-btn"
                  onClick={() => {
                    if (selectionBar.selectedText && !noteDraft) {
                      setNoteDraft(`“${selectionBar.selectedText.slice(0, 120)}” — `);
                    }
                    setOpenNotesBlockId(selBlock.id);
                    setSelectionBar(null);
                    window.getSelection()?.removeAllRanges();
                  }}
                >
                  <MessageSquare size={12} /> Note{selNoteCount > 0 ? ` (${selNoteCount})` : ''}
                </button>
              </div>
            );
          })()}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="pill pill-sage">{sourceTypeLabel}</span>
            <span className="pill">{book.category}</span>
            <span className="pill">{book.languageLabel}</span>
            {activeChapter.completed && <span className="pill pill-amber">✓ Section Complete</span>}
          </div>

          <h1 className="reader-book-title">{book.title}</h1>
          <div className="reader-byline">
            {book.author} · {activeChapter.title} · {book.highlights.length} highlight{book.highlights.length === 1 ? '' : 's'}
          </div>

          {/* Hero Cover Image (if distinct from inline figures) */}
          {showHeroBanner && heroCandidate && (
            <figure className="reader-figure" style={{ marginBlockEnd: '1.5rem' }}>
              <button
                type="button"
                className="reader-figure-btn"
                onClick={() => setLightbox({ imageUrl: heroCandidate, caption: book.title })}
                aria-label="Zoom article cover image"
              >
                <img src={heroCandidate} alt={book.title} loading="lazy" />
                <span className="reader-zoom-chip">
                  <Maximize2 size={12} /> Zoom
                </span>
              </button>
            </figure>
          )}

          {(activeChapter.scannedImageUrl || book.scannedImageUrl) && (
            <details style={{ marginBlockEnd: '1.25rem', fontSize: '0.82rem', color: 'var(--reader-muted)' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                View original scanned book page
              </summary>
              <img
                src={activeChapter.scannedImageUrl || book.scannedImageUrl}
                alt={`Scanned page of ${book.title}`}
                style={{
                  inlineSize: '100%',
                  maxInlineSize: '540px',
                  borderRadius: '12px',
                  marginBlockStart: '0.65rem',
                  border: '1px solid var(--reader-border)',
                  cursor: 'zoom-in',
                }}
                onClick={() =>
                  setLightbox({
                    imageUrl: (activeChapter.scannedImageUrl || book.scannedImageUrl)!,
                    caption: `Scanned page from ${book.title}`,
                  })
                }
              />
            </details>
          )}

          {activeChapter.blocks.map((block) => {
            const isHighlighted = book.highlights.includes(block.text);
            const isSpeaking = playingBlockId === block.id;
            const blockNotes = getActiveNotesForBlock(block.id);
            const activeNoteCount = blockNotes.filter((n) => !n.deleted).length;
            const translation = translations[block.id];
            const notesOpen = openNotesBlockId === block.id || blockNotes.length > 0;
            const isVisual = block.type === 'image' || block.type === 'chart';

            const isSelectedBlock = selectionBar?.blockId === block.id;
            const isJumpFocused = focusedBlockId === block.id;
            return (
              <div
                key={block.id}
                data-block-id={block.id}
                className={`reader-block-wrap ${isSpeaking ? 'is-speaking' : ''} ${isSelectedBlock ? 'is-selected-block' : ''} ${isJumpFocused ? 'is-jump-focused' : ''} ${translation || notesOpen ? 'has-panel' : ''}`}
              >
                {block.type === 'heading' ? (
                  <h2 className="block-heading">
                    <RichMathText
                      text={block.text}
                      highlights={book.highlights}
                      highlightColors={book.highlightColors}
                      onClickHighlight={(phrase, rect) => handleExistingHighlightClick(block.id, phrase, rect)}
                    />
                  </h2>
                ) : isVisual ? (
                  <figure className="reader-figure">
                    {block.embedUrl ? (
                      <iframe
                        src={block.embedUrl}
                        title={block.caption || block.alt || 'Interactive figure'}
                        className="reader-chart-iframe"
                        loading="lazy"
                      />
                    ) : block.imageUrl ? (
                      <button
                        type="button"
                        className="reader-figure-btn"
                        onClick={() =>
                          setLightbox({
                            imageUrl: block.imageUrl!,
                            caption: block.caption || block.alt,
                            alt: block.alt,
                          })
                        }
                        aria-label={`Zoom ${block.caption || block.alt || 'figure'}`}
                      >
                        <img
                          src={block.imageUrl}
                          alt={block.alt || block.caption || 'Article figure'}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        <span className="reader-zoom-chip">
                          <Maximize2 size={12} /> Zoom
                        </span>
                      </button>
                    ) : null}
                    {block.caption && <figcaption className="reader-figcaption">{block.caption}</figcaption>}
                  </figure>
                ) : block.type === 'math' ? (
                  <MathBlock latex={block.latex} fallback={block.text} />
                ) : block.type === 'table' ? (
                  <div className="reader-table-wrap">
                    <table className="reader-table">
                      {block.tableHeaders && block.tableHeaders.length > 0 && (
                        <thead>
                          <tr>
                            {block.tableHeaders.map((h, hi) => (
                              <th key={hi}>
                                <RichMathText text={h} />
                              </th>
                            ))}
                          </tr>
                        </thead>
                      )}
                      <tbody>
                        {(block.tableRows || []).map((row, ri) => (
                          <tr key={ri}>
                            {row.map((cell, ci) => (
                              <td key={ci}>
                                <RichMathText text={cell} />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : block.type === 'code' ? (
                  <pre className="reader-code-block">
                    <code>{block.text}</code>
                  </pre>
                ) : block.type === 'quote' ? (
                  <blockquote className={`block-quote ${isHighlighted ? 'is-highlighted' : ''}`}>
                    <RichMathText
                      text={block.text}
                      highlights={book.highlights}
                      highlightColors={book.highlightColors}
                      onClickHighlight={(phrase, rect) => handleExistingHighlightClick(block.id, phrase, rect)}
                    />
                  </blockquote>
                ) : block.type === 'list-item' ? (
                  <div className={`block-list-item ${isHighlighted ? 'is-highlighted' : ''}`}>
                    <span className="block-bullet" aria-hidden="true">•</span>
                    <span>
                      <RichMathText
                        text={block.text}
                        highlights={book.highlights}
                        highlightColors={book.highlightColors}
                        onClickHighlight={(phrase, rect) => handleExistingHighlightClick(block.id, phrase, rect)}
                      />
                    </span>
                  </div>
                ) : (
                  <p className={`block-paragraph ${isHighlighted ? 'is-highlighted' : ''}`}>
                    <RichMathText
                      text={block.text}
                      highlights={book.highlights}
                      highlightColors={book.highlightColors}
                      onClickHighlight={(phrase, rect) => handleExistingHighlightClick(block.id, phrase, rect)}
                    />
                  </p>
                )}

                {/* Quiet comment pill shown ONLY on paragraphs that already have comments */}
                {block.type !== 'heading' && activeNoteCount > 0 && openNotesBlockId !== block.id && (
                  <button
                    type="button"
                    className="discuss-margin-pill"
                    onClick={() => setOpenNotesBlockId(block.id)}
                  >
                    <MessageSquare size={11} />
                    {activeNoteCount} comment{activeNoteCount === 1 ? '' : 's'}
                  </button>
                )}

                {translation && (
                  <div className="bilingual-drawer">
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#235D46', marginBlockEnd: '0.25rem' }}>
                      {translation.label}
                    </div>
                    <div>{translation.text}</div>
                  </div>
                )}

                {notesOpen && block.type !== 'heading' && (
                  <div className="inline-notes-drawer">
                    {blockNotes.map((note) => (
                      <div key={note.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem', fontSize: '0.84rem' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.73rem', color: 'var(--reader-muted)' }}>
                            <strong>{note.author}</strong>
                            {note.source === 'handwritten-margin' && (
                              <span className="pill pill-amber" style={{ padding: '0.05rem 0.4rem', fontSize: '0.66rem' }}>Pencil Margin</span>
                            )}
                            <span>· {formatTimestamp(note.createdAt)}</span>
                          </div>
                          {note.deleted ? (
                            <div style={{ fontStyle: 'italic', color: 'var(--reader-muted)', marginBlockStart: '0.18rem' }}>Comment deleted</div>
                          ) : (
                            <div style={{ marginBlockStart: '0.18rem', lineHeight: 1.48 }}>{note.text}</div>
                          )}
                        </div>

                        {!note.deleted && (
                          confirmDeleteNoteId === note.id ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ background: '#b93829', color: '#fff', borderColor: '#b93829', padding: '0.18rem 0.5rem', fontSize: '0.7rem' }}
                              onClick={() => {
                                onDeleteNote(book.id, note.id);
                                setConfirmDeleteNoteId(null);
                                if (openNotesBlockId === block.id) {
                                  setOpenNotesBlockId(null);
                                  setNoteDraft('');
                                }
                              }}
                            >
                              Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              aria-label="Delete note"
                              style={{ padding: '0.2rem' }}
                              onClick={() => setConfirmDeleteNoteId(note.id)}
                            >
                              <Trash2 size={12} />
                            </button>
                          )
                        )}
                      </div>
                    ))}

                    {openNotesBlockId === block.id && (
                      <div style={{ display: 'flex', gap: '0.4rem', marginBlockStart: '0.25rem' }}>
                        <input
                          type="text"
                          placeholder="Add an inline note or question…"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') handlePostInlineNote(block.id); }}
                          style={{
                            flex: 1,
                            padding: '0.42rem 0.65rem',
                            borderRadius: '8px',
                            border: '1px solid var(--reader-border)',
                            background: 'var(--reader-bg)',
                            color: 'var(--reader-ink)',
                            fontSize: '0.82rem',
                          }}
                        />
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handlePostInlineNote(block.id)}>
                          Post
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          aria-label="Close comment box"
                          style={{ padding: '0.25rem' }}
                          onClick={() => {
                            setOpenNotesBlockId(null);
                            setNoteDraft('');
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Chapter Completion + Lightweight Optional Post-Session Reflection (Skipping always allowed) */}
          <div
            className={`reader-closing-ritual ${justCompletedChapter ? 'is-highlighted' : ''}`}
            style={{ marginBlockStart: '2rem', flexDirection: 'column', alignItems: 'stretch', gap: '0.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#235D46' }}>
                  <OrganicThreadMark state="connected" size="sm" /> Post-Session Reflection · Optional
                </div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', fontWeight: 600, marginBlockStart: '0.18rem' }}>
                  Anything worth remembering from this session?
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--reader-muted)', marginBlockStart: '0.12rem' }}>
                  Save a highlight, write a short reflection, explain an idea, or simply skip — your reading session counts either way.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onCompleteChapter(book.id, activeChapter.id);
                  setJustCompletedChapter(true);
                }}
                disabled={activeChapter.completed}
              >
                {activeChapter.completed ? (
                  <>
                    <Trophy size={14} /> Section Done
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} /> Mark Section Done
                  </>
                )}
              </button>
            </div>

            {reflectionMode !== 'skipped' ? (
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${reflectionMode === 'highlight' ? 'btn-primary' : ''}`}
                  onClick={() => setReflectionMode(reflectionMode === 'highlight' ? 'idle' : 'highlight')}
                >
                  <Highlighter size={13} /> Save a highlight
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${reflectionMode === 'reflect' ? 'btn-primary' : ''}`}
                  onClick={() => setReflectionMode(reflectionMode === 'reflect' ? 'idle' : 'reflect')}
                >
                  <MessageSquare size={13} /> Write a short reflection
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onStartRecall(book)}
                >
                  <Mic size={13} /> Explain an idea
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => openContextualAssistant()}
                >
                  <Mic size={13} /> Discuss with Mempa
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ marginInlineStart: 'auto' }}
                  onClick={() => setReflectionMode('skipped')}
                >
                  Skip
                </button>
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: 'var(--reader-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Skipped reflection — reading session logged cleanly.</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReflectionMode('idle')}>
                  Undo
                </button>
              </div>
            )}

            {(reflectionMode === 'highlight' || reflectionMode === 'reflect') && (
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  autoFocus
                  placeholder={
                    reflectionMode === 'highlight'
                      ? 'Paste or type a passage worth keeping…'
                      : 'Write a quick reflection in your own words…'
                  }
                  value={quickReflectionDraft}
                  onChange={(e) => setQuickReflectionDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && quickReflectionDraft.trim()) {
                      if (reflectionMode === 'highlight') {
                        onToggleHighlight(book.id, quickReflectionDraft.trim(), 'amber');
                      } else {
                        onAddNote(book.id, 'reflection-journal', quickReflectionDraft.trim(), {
                          chapterOrSection: activeChapter.title,
                          pageNumber: book.currentPage || book.lastPdfPage,
                        });
                      }
                      setQuickReflectionDraft('');
                      setReflectionMode('saved');
                    }
                  }}
                  style={{
                    flex: 1,
                    minInlineSize: '210px',
                    padding: '0.46rem 0.68rem',
                    borderRadius: '8px',
                    border: '1px solid var(--brand-forest)',
                    background: 'var(--reader-bg)',
                    color: 'var(--reader-ink)',
                    fontSize: '0.84rem',
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!quickReflectionDraft.trim()}
                  onClick={() => {
                    if (reflectionMode === 'highlight') {
                      onToggleHighlight(book.id, quickReflectionDraft.trim(), 'amber');
                    } else {
                      onAddNote(book.id, 'reflection-journal', quickReflectionDraft.trim(), {
                        chapterOrSection: activeChapter.title,
                        pageNumber: book.currentPage || book.lastPdfPage,
                      });
                    }
                    setQuickReflectionDraft('');
                    setReflectionMode('saved');
                  }}
                >
                  Save
                </button>
              </div>
            )}

            {reflectionMode === 'saved' && (
              <div style={{ fontSize: '0.78rem', color: '#235D46', fontWeight: 600 }}>
                ✓ Saved to this source’s notes &amp; highlights.
              </div>
            )}
          </div>
        </article>
        )}

        {/* Unified Book Notes & Takeaways Timeline (Highlights + Reflections + Recall Replies in ONE place) */}
        {(bookRecalls.length > 0 || bookReflections.length > 0 || book.highlights.length > 0) && (
          <section className="surface-card" style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div>
                <div className="section-kicker">Book Notes &amp; Takeaways</div>
                <h2 className="section-title" style={{ fontSize: '1.1rem' }}>
                  Everything You Kept from This Book
                </h2>
              </div>

              <div style={{ display: 'inline-flex', background: 'var(--bg-subtle)', padding: '0.16rem', borderRadius: '9px', gap: '0.12rem' }}>
                {(
                  [
                    ['all', `All (${bookRecalls.length + bookReflections.length + book.highlights.length})`],
                    ['takeaways', `Recalls & Reflections (${bookRecalls.length + bookReflections.length})`],
                    ['highlights', `Highlights (${book.highlights.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-sm ${journalTab === id ? '' : 'btn-ghost'}`}
                    style={{ fontSize: '0.73rem', padding: '0.22rem 0.55rem' }}
                    onClick={() => setJournalTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {/* Recall Takeaways */}
              {(journalTab === 'all' || journalTab === 'takeaways') &&
                bookRecalls.map((rec) => (
                  <div
                    key={rec.id}
                    style={{
                      padding: '0.85rem 1rem',
                      borderRadius: '11px',
                      background: 'var(--bg-sage-soft)',
                      border: '1px solid rgba(35, 93, 70, 0.2)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <span className="pill pill-sage" style={{ fontSize: '0.7rem' }}>
                          Recall · {rec.retentionPct}%
                        </span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                          {formatTimestamp(rec.createdAt)} · Next check-in: {rec.nextReviewLabel}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label="Delete recall takeaway"
                        style={{ padding: '0.2rem' }}
                        onClick={() => onDeleteRecall(rec.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                      <span>{rec.chapterOrSection || rec.chapterTitle}</span>
                      {rec.pageNumber !== undefined && rec.pageNumber > 0 && (
                        <span className="pill" style={{ fontSize: '0.65rem', padding: '0.04rem 0.36rem' }}>p. {rec.pageNumber}</span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#173f2f', lineHeight: 1.48 }}>
                      “{rec.memoryCrystal}”
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', lineHeight: 1.48 }}>
                      <strong>Your answer:</strong> {rec.transcript}
                    </div>
                    {editingRecallExId === rec.id ? (
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          autoFocus
                          placeholder="Personal application example…"
                          value={recallExDraft}
                          onChange={(e) => setRecallExDraft(e.target.value)}
                          style={{ flex: 1, padding: '0.32rem 0.55rem', borderRadius: '7px', border: '1px solid var(--brand-forest)', background: 'var(--bg-card)', fontSize: '0.78rem' }}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            onUpdateRecallExample(rec.id, recallExDraft);
                            setEditingRecallExId(null);
                          }}
                        >
                          Save
                        </button>
                      </div>
                    ) : rec.userApplicationExample ? (
                      <div style={{ fontSize: '0.8rem', color: '#4b2d0c', background: 'var(--bg-amber-soft)', padding: '0.42rem 0.65rem', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                        <span><strong>My application:</strong> {rec.userApplicationExample}</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.08rem 0.3rem', fontSize: '0.68rem' }}
                          onClick={() => {
                            setEditingRecallExId(rec.id);
                            setRecallExDraft(rec.userApplicationExample || '');
                          }}
                        >
                          Edit
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ alignSelf: 'flex-start', padding: '0.1rem 0.35rem', fontSize: '0.72rem', color: 'var(--brand-forest)' }}
                        onClick={() => {
                          setEditingRecallExId(rec.id);
                          setRecallExDraft('');
                        }}
                      >
                        + Add personal application example
                      </button>
                    )}
                    {rec.companionReply && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', lineHeight: 1.48 }}>
                        <strong>Feedback:</strong> {rec.companionReply}
                      </div>
                    )}
                  </div>
                ))}

              {/* Reflections */}
              {(journalTab === 'all' || journalTab === 'takeaways') &&
                [...bookReflections].reverse().map((refNote) => {
                  const [firstLine, ...restLines] = refNote.text.split('\n');
                  const hasPrompt = firstLine.startsWith('Q: ') && restLines.length > 0;
                  const promptLine = hasPrompt ? firstLine.replace(/^Q:\s*/, '') : null;
                  const answerBody = hasPrompt ? restLines.join('\n') : refNote.text;
                  return (
                    <div
                      key={refNote.id}
                      style={{
                        padding: '0.8rem 0.95rem',
                        borderRadius: '11px',
                        background: 'var(--bg-paper)',
                        border: '1px solid var(--border-hairline)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '0.65rem',
                      }}
                    >
                      <div style={{ flex: 1, minInlineSize: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBlockEnd: '0.25rem' }}>
                          <span className="pill" style={{ fontSize: '0.68rem' }}>Reflection</span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>{formatTimestamp(refNote.createdAt)}</span>
                        </div>
                        {promptLine && (
                          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--brand-forest)', marginBlockEnd: '0.22rem' }}>
                            {promptLine}
                          </div>
                        )}
                        <div style={{ fontSize: '0.88rem', lineHeight: 1.52, color: 'var(--ink-primary)' }}>
                          {answerBody}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label="Delete reflection"
                        style={{ padding: '0.2rem' }}
                        onClick={() => onDeleteNote(book.id, refNote.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}

              {/* Highlights */}
              {(journalTab === 'all' || journalTab === 'highlights') &&
                book.highlights.map((hl, idx) => (
                  <div
                    key={`hl-${idx}`}
                    style={{
                      padding: '0.7rem 0.9rem',
                      borderRadius: '10px',
                      background: 'var(--bg-amber-soft)',
                      border: '1px solid #ebd498',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.6rem',
                      fontSize: '0.85rem',
                      color: '#4b2d0c',
                    }}
                  >
                    <span style={{ flex: 1, lineHeight: 1.5 }}>
                      <Highlighter size={12} style={{ display: 'inline', verticalAlign: '-1px', marginInlineEnd: '0.35rem' }} />
                      “{hl}”
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Remove highlight"
                      style={{ padding: '0.15rem' }}
                      onClick={() => onToggleHighlight(book.id, hl)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
            </div>
          </section>
        )}
      </div>
      </div>

      {/* Native <dialog> 350% Figure Zoom Lightbox */}
      <dialog
        ref={lightboxRef}
        className="mempa-dialog lightbox-dialog"
        aria-label="Zoomed article figure"
        onClose={() => setLightbox(null)}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        {lightbox && (
          <>
            <div className="dialog-header" style={{ padding: '0.75rem 1.1rem' }}>
              <div style={{ fontSize: '0.86rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {lightbox.caption || lightbox.alt || 'Figure Preview'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <button type="button" className="btn btn-sm" onClick={() => setZoomPct((z) => Math.max(100, z - 50))} aria-label="Zoom out">
                  <ZoomOut size={14} />
                </button>
                <span className="pill pill-mono">{zoomPct}%</span>
                <button type="button" className="btn btn-sm" onClick={() => setZoomPct((z) => Math.min(350, z + 50))} aria-label="Zoom in">
                  <ZoomIn size={14} />
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLightbox(null)} aria-label="Close figure viewer">
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="lightbox-stage">
              <img
                src={lightbox.imageUrl}
                alt={lightbox.alt || lightbox.caption || 'Zoomed figure'}
                referrerPolicy="no-referrer"
                style={{ width: `${zoomPct}%`, maxWidth: zoomPct === 100 ? '100%' : 'none', height: 'auto', borderRadius: '8px' }}
              />
            </div>
          </>
        )}
      </dialog>

      {/* Inline Save Idea Composer Drawer (Primary Stitch Reading.html) */}
      {saveIdeaOpen && (
        <div className="reader-floating-drawer" role="region" aria-label="Save idea to My Memory">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
              Save an idea · {activeChapter.title}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Close save idea drawer" onClick={() => setSaveIdeaOpen(false)}>
              <X size={14} />
            </button>
          </div>
          <textarea
            rows={2}
            autoFocus
            value={saveIdeaDraft}
            onChange={(e) => setSaveIdeaDraft(e.target.value)}
            placeholder="What stood out here? Save a personal reflection or key idea…"
            style={{
              inlineSize: '100%',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
              padding: '0.55rem 0.75rem',
              fontFamily: 'inherit',
              fontSize: '0.9rem',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSaveIdeaOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!saveIdeaDraft.trim()}
              onClick={handleSaveQuickIdea}
            >
              Save to Memory
            </button>
          </div>
        </div>
      )}

      {/* Bookmarks Jump Drawer */}
      {bookmarksOpen && (
        <div className="reader-floating-drawer" role="region" aria-label="Saved bookmarks">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', textTransform: 'uppercase' }}>
              Bookmarks ({bookBookmarks.length})
            </span>
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Close bookmarks" onClick={() => setBookmarksOpen(false)}>
              <X size={14} />
            </button>
          </div>
          {bookBookmarks.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              No bookmarks in this item yet. Click Bookmark to mark your current spot.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxBlockSize: '210px', overflowY: 'auto' }}>
              {bookBookmarks.map((bm) => (
                <div
                  key={bm.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.45rem 0.6rem',
                    borderRadius: '8px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ flex: 1, justifyContent: 'flex-start', textAlign: 'left', padding: 0 }}
                    onClick={() => {
                      if (bm.chapterId) onSelectChapter(book.id, bm.chapterId);
                      if (bm.pageNumber && book.pdfStorageKey) {
                        onUpdatePdfPage(book.id, bm.pageNumber, book.pdfPageCount || bm.pageNumber);
                      } else if (typeof bm.scrollPct === 'number' && typeof window !== 'undefined') {
                        const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
                        window.scrollTo({ top: Math.round((bm.scrollPct / 100) * maxY), behavior: 'smooth' });
                      }
                      setBookmarksOpen(false);
                    }}
                  >
                    <Bookmark size={13} style={{ color: 'var(--brand-coral)', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {bm.chapterTitle || 'Saved spot'}
                      {bm.pageNumber ? ` · p. ${bm.pageNumber}` : typeof bm.scrollPct === 'number' ? ` · ${bm.scrollPct}%` : ''}
                    </span>
                  </button>
                  {onDeleteBookmark && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Remove bookmark"
                      style={{ padding: '0.15rem' }}
                      onClick={() => onDeleteBookmark(book.id, bm.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Proactive End-of-Book / Last-Page Check-In */}
      {showEndOfBookPrompt && (
        <aside
          className="reader-end-checkin-card"
          role="dialog"
          aria-label="Reached the end of this read"
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.6rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                {voiceState === 'speaking'
                  ? 'MEMPA IS ASKING · LAST PAGE (100%)'
                  : voiceState === 'listening'
                    ? 'MEMPA IS LISTENING · SAY “YES” OR HOW MUCH YOU READ'
                    : 'REACHED THE LAST PAGE · 100%'}
              </span>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.08rem', color: 'var(--ink-primary)', lineHeight: 1.3 }}>
                Finished reading “{book.title}”?
              </strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
                {endPromptMode === 'ask'
                  ? 'Mark it as read so it clears from Continue Reading — or let Mempa know how much you’ve actually read.'
                  : 'Set how far you’ve genuinely read so Continue Reading picks up at the right spot.'}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Dismiss end-of-book check-in"
              style={{ padding: '0.18rem' }}
              onClick={() => setEndPromptDismissedBookId(book.id)}
            >
              <X size={14} />
            </button>
          </div>

          {endPromptMode === 'ask' ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onMarkBookAsRead?.(book.id);
                  setEndPromptDismissedBookId(book.id);
                }}
              >
                <CheckCircle2 size={14} /> Yes, mark as read
              </button>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => setEndPromptMode('adjust')}
              >
                Not yet — set how far I’ve read
              </button>
              {onStartVoiceAnswer && voiceState !== 'listening' && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--brand-coral)' }}
                  onClick={onStartVoiceAnswer}
                >
                  <Volume2 size={13} /> Answer by voice
                </button>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {[10, 25, 50, 75, 90].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`btn btn-sm ${actualPctDraft === preset ? 'btn-primary' : 'btn-soft'}`}
                    style={{ fontSize: '0.75rem', padding: '0.2rem 0.55rem' }}
                    onClick={() => {
                      setActualPctDraft(preset);
                      if (totalBookPages > 0) {
                        setActualPageDraft(String(Math.max(1, Math.min(totalBookPages - 1, Math.round((preset / 100) * totalBookPages)))));
                      }
                    }}
                  >
                    {preset}%
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minInlineSize: '180px', fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                  <input
                    type="range"
                    min={0}
                    max={99}
                    value={actualPctDraft}
                    aria-label="Actual percentage read"
                    style={{ flex: 1, accentColor: 'var(--brand-forest)' }}
                    onChange={(e) => {
                      const nextPct = Math.min(99, Math.max(0, Number(e.target.value) || 0));
                      setActualPctDraft(nextPct);
                      if (totalBookPages > 0) {
                        setActualPageDraft(String(Math.max(0, Math.min(totalBookPages - 1, Math.round((nextPct / 100) * totalBookPages)))));
                      }
                    }}
                  />
                  <strong className="font-mono-sm" style={{ color: 'var(--ink-primary)', minInlineSize: '36px' }}>
                    {actualPctDraft}%
                  </strong>
                </label>

                {totalBookPages > 0 && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                    <span>Page</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, totalBookPages - 1)}
                      value={actualPageDraft}
                      aria-label="Actual page read"
                      style={{
                        inlineSize: '64px',
                        padding: '0.25rem 0.45rem',
                        borderRadius: '7px',
                        border: '1px solid var(--border-strong)',
                        background: 'var(--bg-surface)',
                        color: 'var(--ink-primary)',
                        fontSize: '0.82rem',
                      }}
                      onChange={(e) => {
                        setActualPageDraft(e.target.value);
                        const num = Number(e.target.value);
                        if (!Number.isNaN(num) && totalBookPages > 0) {
                          const clamped = Math.max(0, Math.min(totalBookPages - 1, Math.round(num)));
                          setActualPctDraft(Math.min(99, Math.round((clamped / totalBookPages) * 100)));
                        }
                      }}
                    />
                    <span>of {totalBookPages}</span>
                  </label>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const parsedPage =
                      totalBookPages > 0 && actualPageDraft.trim() !== ''
                        ? Math.max(0, Math.min(totalBookPages - 1, Math.round(Number(actualPageDraft) || 0)))
                        : undefined;
                    onSetActualProgress?.(book.id, {
                      progressPct: Math.min(99, Math.max(0, actualPctDraft)),
                      pageNumber: parsedPage,
                    });
                    setScrolledToFinalEnd(false);
                    setEndPromptDismissedBookId(book.id);
                    setEndPromptMode('ask');
                  }}
                >
                  Save actual progress
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEndPromptMode('ask')}
                >
                  Back
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Minimal Unobtrusive Bottom Reader Bar (Primary Stitch Reading.html) */}
      <div className="reader-bottom-pill-wrap">
        {bookmarkToast && (
          <div className="reader-bottom-toast" role="status">
            {bookmarkToast}
          </div>
        )}
        <div role="toolbar" aria-label="Reading actions" className="reader-bottom-pill">
          <button
            type="button"
            aria-pressed={currentLocationBookmarked}
            className={`reader-pill-btn ${currentLocationBookmarked ? 'active' : ''}`}
            onClick={handleToggleCurrentBookmark}
          >
            <Bookmark size={15} fill={currentLocationBookmarked ? 'currentColor' : 'none'} />
            <span>{currentLocationBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
          </button>

          {bookBookmarks.length > 0 && (
            <button
              type="button"
              className={`reader-pill-btn ${bookmarksOpen ? 'active' : ''}`}
              aria-label={`View ${bookBookmarks.length} bookmarks`}
              onClick={() => {
                setSaveIdeaOpen(false);
                setBookmarksOpen((v) => !v);
              }}
            >
              <span className="font-mono-sm">{bookBookmarks.length}</span>
            </button>
          )}

          <button
            type="button"
            className={`reader-pill-btn ${saveIdeaOpen ? 'active' : ''}`}
            onClick={() => {
              setBookmarksOpen(false);
              setSaveIdeaOpen((v) => !v);
            }}
          >
            <Lightbulb size={15} />
            <span>Save idea</span>
          </button>

          <span className="reader-pill-divider" aria-hidden="true" />

          <button
            type="button"
            className={`reader-pill-talk-btn ${voiceActive ? 'is-live' : ''}`}
            onClick={() => {
              onOpenVoiceCompanion?.();
            }}
          >
            {voiceActive && <span className="mempa-dot-coral" aria-hidden="true" />}
            <Mic size={14} />
            <span>{voiceActive ? 'Mempa · Live' : 'Mempa'}</span>
          </button>

          {voiceActive && onSleepVoice && (
            <button
              type="button"
              className="reader-pill-btn"
              onClick={onSleepVoice}
              title="Put Mempa to sleep and mute mic"
              aria-label="Put Mempa to sleep"
            >
              <MicOff size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
