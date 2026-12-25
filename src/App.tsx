import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Menu, Plus, X } from 'lucide-react';
import type {
  AppTheme,
  Book,
  BookChapter,
  Collection,
  CrossBookSpark,
  GamificationState,
  HighlightColor,
  InlineNote,
  IntelligentQuestion,
  KnowledgeGraphState,
  LanguagePreferences,
  MempaReadState,
  NavTab,
  PdfHighlight,
  ReaderPreferences,
  ReaderProfile,
  ReadingGoal,
  ReadingMode,
  RecallSession,
  ReviewEvent,
  ReviewSchedule,
  ReviewSurface,
  SupportedLanguageCode,
  UserMemory,
} from './types/mempa';
import { extractUserMemories, type DesignedCollectionGroup } from './lib/sarvamApi';
import { createBlankState, loadMempaState, resetMempaState, saveMempaState } from './lib/storage';
import { deletePdfBinary } from './lib/pdfStore';
import { getCollectionPathLabel, getDescendantCollectionIds } from './lib/collections';
import { decodeSharedReadParam } from './lib/shareDiscuss';
import {
  applyStreakQualification,
  syncStreakAndQuests,
  todayKey,
} from './lib/gamification';
import { isBookDueNow, RECALL_PASS_THRESHOLD } from './lib/srs';
import { Sidebar } from './components/Sidebar';
import { TodayView } from './components/TodayView';
import { BookshelfView } from './components/BookshelfView';
import { ReaderView } from './components/ReaderView';
import { MemoryView } from './components/MemoryView';
import { VoiceRecallDialog } from './components/VoiceRecallDialog';
import { AddBookDialog, type ImportSourceTab } from './components/AddBookDialog';
import { GoalSettingsDialog } from './components/GoalSettingsDialog';
import { CollectionOnboardingDialog } from './components/CollectionOnboardingDialog';
import { OrganizeLibraryDialog } from './components/OrganizeLibraryDialog';

type CalmNotice = {
  id: string;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
};

export default function App() {
  const [state, setState] = useState<MempaReadState>(() => loadMempaState());
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [activeBookId, setActiveBookId] = useState<string>(() => {
    const initial = loadMempaState();
    const recent = [...initial.books].sort(
      (a, b) => Date.parse(b.lastOpenedAt || '') - Date.parse(a.lastOpenedAt || ''),
    )[0];
    return recent?.id || initial.books[0]?.id || 'book-kahneman';
  });
  const [autoListen, setAutoListen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const [recallBookId, setRecallBookId] = useState<string | null>(null);
  const recallBook = state.books.find((b) => b.id === recallBookId) || null;
  const [addBookState, setAddBookState] = useState<{
    open: boolean;
    mode: ImportSourceTab;
    targetBookId: string;
  }>({ open: false, mode: 'pdf', targetBookId: 'new' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [onboardingModal, setOnboardingModal] = useState<{
    open: boolean;
    mode: 'onboarding' | 'personalize';
  }>(() => {
    const initial = loadMempaState();
    return {
      open: Boolean(initial.readerProfile && !initial.readerProfile.onboardingCompleted),
      mode: 'onboarding',
    };
  });
  const [organizeModal, setOrganizeModal] = useState<{
    open: boolean;
    onlyUnsorted: boolean;
  }>({ open: false, onlyUnsorted: false });
  const [notices, setNotices] = useState<CalmNotice[]>([]);
  const queuedNoticesRef = useRef<Array<Omit<CalmNotice, 'id'>>>([]);

  useEffect(() => {
    const res = saveMempaState(state);
    if (res.warning) {
      setStorageWarning(res.warning);
    }
  }, [state]);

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

  // Keep due dates and local-day streak synced while open or on focus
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
    const prevQualified = prev.goal.lastQualifiedDate === todayKey();
    const qualifiedGoal = applyStreakQualification(
      mergedGoalBase,
      nextGam.dailyQuests.minutesLogged,
      nextGam.dailyQuests.recallsPassed,
    );
    const justSecuredStreak = !prevQualified && qualifiedGoal.lastQualifiedDate === todayKey();

    if (opts.noticeTitle) {
      enqueueNotice(opts.noticeTitle, opts.noticeSubtitle);
    }
    if (justSecuredStreak) {
      enqueueNotice(`${qualifiedGoal.streakDays}-day streak kept!`, '5 min reading or 1 recall done today');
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
  const dueCount = state.books.filter((b) => isBookDueNow(b)).length;

  const handleOpenBook = (bookId: string, listen = false) => {
    const openedAt = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === bookId ? { ...b, lastOpenedAt: openedAt } : b)),
    }));
    setActiveBookId(bookId);
    setAutoListen(listen);
    setActiveTab('reader');
    setMobileMenuOpen(false);
  };

  const handleSelectChapter = (bookId: string, chapterId: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const ch = b.chapters.find((c) => c.id === chapterId);
        if (!ch) return b;
        return { ...b, activeChapterId: ch.id, chapterTitle: ch.title, blocks: ch.blocks };
      }),
    }));
  };

  const handleUpdatePdfPage = (bookId: string, pageNumber: number, pageCount: number) => {
    if (pageCount < 1) return;
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== bookId) return b;
        const pct = Math.min(100, Math.round((pageNumber / pageCount) * 100));
        const nextProgress = Math.max(b.progressPct, pct);
        const readyForFirstRecall =
          (b.readingMode || 'remember') === 'remember' &&
          b.retentionPct === null &&
          !b.dueAt &&
          nextProgress >= 25
            ? true
            : b.dueForRecall;
        return {
          ...b,
          lastPdfPage: pageNumber,
          pdfPageCount: pageCount,
          progressPct: nextProgress,
          dueForRecall: readyForFirstRecall,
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

      return applyHabitProgress(prev, {
        noticeTitle: bookJustFinished ? `Finished “${targetBook.title}”` : 'Chapter completed',
        noticeSubtitle: bookJustFinished ? 'Added to your yearly book goal' : undefined,
        books: nextBooks,
        goalPatch: bookJustFinished
          ? { booksFinished: prev.goal.booksFinished + 1, minutesToday: prev.goal.minutesToday + 2 }
          : { minutesToday: prev.goal.minutesToday + 2 },
        gamPatch: (g) => ({
          ...g,
          dailyQuests: { ...g.dailyQuests, minutesLogged: g.dailyQuests.minutesLogged + 2 },
        }),
      });
    });
  };

  const handleToggleFinishBook = (bookId: string) => {
    setState((prev) => {
      const target = prev.books.find((b) => b.id === bookId);
      if (!target) return prev;
      const markingFinished = !target.finished;

      const nextBooks = prev.books.map((b) =>
        b.id === bookId
          ? {
              ...b,
              finished: markingFinished,
              progressPct: markingFinished ? 100 : Math.min(90, b.progressPct),
              dueForRecall:
                markingFinished && (b.readingMode || 'remember') === 'remember' && b.retentionPct === null
                  ? true
                  : b.dueForRecall,
              chapters: b.chapters.map((c) => ({ ...c, completed: markingFinished ? true : c.completed })),
            }
          : b,
      );

      if (markingFinished) {
        enqueueNotice(`Finished “${target.title}”`, 'Yearly book goal updated');
      }

      return {
        ...prev,
        books: nextBooks,
        goal: {
          ...prev.goal,
          booksFinished: markingFinished
            ? prev.goal.booksFinished + 1
            : Math.max(0, prev.goal.booksFinished - 1),
        },
      };
    });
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
      parentCol ? `Created “${parentCol.name} / ${cleaned}”` : `Created collection “${cleaned}”`,
    );
    return id;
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

  const handleDeleteCollection = (collectionId: string) => {
    const toRemove = getDescendantCollectionIds(collections, collectionId);
    const victim = collections.find((c) => c.id === collectionId);
    setState((prev) => ({
      ...prev,
      collections: (prev.collections || []).filter((c) => !toRemove.has(c.id)),
      // Keep items safe — move them to Unsorted instead of deleting books/articles!
      books: prev.books.map((b) =>
        b.collectionId && toRemove.has(b.collectionId) ? { ...b, collectionId: null } : b,
      ),
    }));
    if (toRemove.has(selectedCollectionId)) {
      setSelectedCollectionId('all');
    }
    if (victim) enqueueNotice(`Removed collection “${victim.name}”`, 'Items moved to Unsorted');
  };

  const handleMoveBookToCollection = (bookId: string, collectionId: string | null) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === bookId ? { ...b, collectionId } : b)),
    }));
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
      const nextBooks = prev.books.map((b) =>
        b.collectionId && !validIds.has(b.collectionId) ? { ...b, collectionId: null } : b,
      );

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
        preferredTtsSpeaker: prev.languagePreferences?.preferredTtsSpeaker || 'simran_en_customer',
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
      setActiveTab('bookshelf');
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
        books: prev.books.map((b) =>
          moveMap.has(b.id) ? { ...b, collectionId: moveMap.get(b.id)! } : b,
        ),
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
    if (recallBookId === bookId) setRecallBookId(null);
    if (activeBookId === bookId) {
      setActiveBookId(remaining[0]?.id || '');
      if (activeTab === 'reader') setActiveTab('bookshelf');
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

  const handleLogReadingMinutes = (minutes: number, showSummary = false) => {
    if (minutes <= 0) return;
    setState((prev) =>
      applyHabitProgress(prev, {
        noticeTitle: showSummary ? `${minutes} min reading logged` : undefined,
        goalPatch: { minutesToday: prev.goal.minutesToday + minutes },
        gamPatch: (g) => ({
          ...g,
          dailyQuests: {
            ...g.dailyQuests,
            minutesLogged: g.dailyQuests.minutesLogged + minutes,
          },
        }),
      }),
    );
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
            return { ...b, retentionPct: latestEv ? latestEv.retentionPct : null };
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

  const handleToggleAutoLearnMemory = (enabled: boolean) => {
    setState((prev) => ({ ...prev, autoLearnMemory: enabled }));
    enqueueNotice(enabled ? 'Auto-Learn Memory enabled' : 'Auto-Learn Memory paused');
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
    if (state.autoLearnMemory === false) return;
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
            res.memories.map((m) => ({ ...m, autoLearned: true })),
            true,
          );
        }
      })
      .catch(() => {
        // silent background auto-learn failure
      });
  };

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
      const newlyFinished = reachedEnd && !target.finished;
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
              finished: reachedEnd ? true : b.finished,
              lastOpenedAt: new Date().toISOString(),
            }
          : b,
      );

      if (loggedMin > 0) {
        return applyHabitProgress(prev, {
          noticeTitle: newlyFinished
            ? `Finished “${target.title}”!`
            : `Updated to page ${clampedPage} of ${resolvedTotal}`,
          books: nextBooks,
          goalPatch: {
            minutesToday: prev.goal.minutesToday + loggedMin,
            booksFinished: newlyFinished ? prev.goal.booksFinished + 1 : prev.goal.booksFinished,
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
        preferredExplanationLanguage: prev.languagePreferences?.preferredExplanationLanguage || 'hi-IN',
        preferredExplanationStyle: prev.languagePreferences?.preferredExplanationStyle || 'code-mixed',
        preferredAudioLanguage: prev.languagePreferences?.preferredAudioLanguage || 'en-IN',
        preferredTtsSpeaker: prev.languagePreferences?.preferredTtsSpeaker || 'simran_en_customer',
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
      const dueAt = new Date(Date.now() + session.nextReviewDays * 24 * 60 * 60 * 1000).toISOString();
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
          dueAt,
          dueForRecall: false,
          chapters: b.chapters.map((ch) =>
            ch.title === session.chapterTitle && passed ? { ...ch, mastered: true } : ch,
          ),
        };
      });

      const nextRecalls = [session, ...prev.recalls];
      const nextState = applyHabitProgress(prev, {
        noticeTitle: `Takeaway saved · ${session.retentionPct}% recall`,
        noticeSubtitle: `Next review: ${session.nextReviewLabel}`,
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
    const stamped = incoming.map((b, idx) => (idx === 0 ? { ...b, lastOpenedAt: openedAt } : b));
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
    setActiveTab(stamped.length === 1 ? 'reader' : 'bookshelf');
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

  const handleUpdateSparks = (sparks: CrossBookSpark[]) => {
    setState((prev) => ({ ...prev, sparks }));
  };

  const handleUpdateCuriosityHook = (bookId: string, hook: string) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => (b.id === bookId ? { ...b, curiosityHook: hook } : b)),
    }));
  };

  const handleSaveGoal = (goalPatch: Partial<ReadingGoal>) => {
    setState((prev) => ({ ...prev, goal: { ...prev.goal, ...goalPatch } }));
    enqueueNotice('Habit settings saved');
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

  const handleCompleteDailyRitual = () => {
    const today = todayKey();
    setState((prev) => {
      const prevLog = prev.dailyLog || {};
      const nextLog = {
        ...prevLog,
        [today]: {
          ...(prevLog[today] || { minutes: 0, recalls: 0 }),
          ritualDone: true,
        },
      };
      return {
        ...applyHabitProgress(prev, {
          noticeTitle: 'Daily Ritual Complete!',
          noticeSubtitle: 'Your reading rings are glowing — ready to dive into your chapter.',
          goalPatch: { minutesToday: prev.goal.minutesToday + 2 },
          gamPatch: (g) => ({
            ...g,
            dailyQuests: { ...g.dailyQuests, minutesLogged: g.dailyQuests.minutesLogged + 2 },
          }),
        }),
        dailyLog: nextLog,
      };
    });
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

  const handleResetStarter = () => {
    const fresh = resetMempaState();
    setState(fresh);
    setActiveBookId(fresh.books[0]?.id || '');
    setActiveTab('today');
    setStorageWarning(null);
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

  const selectedCollectionPath =
    selectedCollectionId === 'all'
      ? ''
      : selectedCollectionId === '__unsorted__'
        ? 'Unsorted'
        : getCollectionPathLabel(collections, selectedCollectionId);

  const topTitle =
    activeTab === 'today'
      ? 'Today'
      : activeTab === 'bookshelf'
        ? selectedCollectionPath || 'Library'
        : activeTab === 'memory'
          ? 'Memory'
          : activeBook?.title || 'Reader';

  const topSubtitle =
    activeTab === 'today'
      ? 'Read a little every day, keep what matters'
      : activeTab === 'bookshelf'
        ? 'Books, PDFs, scanned pages & web articles'
        : activeTab === 'memory'
          ? 'Your constellation, takeaways, and timed practice'
          : activeBook?.author || '';

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        activeBookId={activeBookId}
        selectedCollectionId={selectedCollectionId}
        collections={collections}
        books={state.books}
        recalls={state.recalls}
        goal={state.goal}
        dueCount={dueCount}
        appTheme={appTheme}
        mobileOpen={mobileMenuOpen}
        onSelectTab={(tab) => {
          if (tab === 'bookshelf') setSelectedCollectionId('all');
          setActiveTab(tab);
          setMobileMenuOpen(false);
        }}
        onSelectCollection={(colId) => {
          setSelectedCollectionId(colId);
          setActiveTab('bookshelf');
          setMobileMenuOpen(false);
        }}
        onCreateCollection={handleCreateCollection}
        onDeleteCollection={handleDeleteCollection}
        onOpenPersonalize={() => {
          setMobileMenuOpen(false);
          setOnboardingModal({ open: true, mode: 'personalize' });
        }}
        onOpenBook={(id) => handleOpenBook(id, false)}
        onDeleteBook={handleDeleteBook}
        onToggleAppTheme={handleToggleAppTheme}
        onOpenSettings={() => {
          setMobileMenuOpen(false);
          setSettingsOpen(true);
        }}
      />

      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 42 }}
        />
      )}

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost btn-sm mobile-menu-btn"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
            >
              <Menu size={18} />
            </button>
            <div>
              <div className="topbar-title">{topTitle}</div>
              {topSubtitle && <div className="topbar-sub">{topSubtitle}</div>}
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setAddBookState({ open: true, mode: 'pdf', targetBookId: 'new' })}
            >
              <Plus size={14} /> Add
            </button>
          </div>
        </header>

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

        <main>
          {activeTab === 'today' && (
            <TodayView
              goal={state.goal}
              dailyLog={state.dailyLog || {}}
              languagePreferences={
                state.languagePreferences || {
                  preferredExplanationLanguage: 'hi-IN',
                  preferredExplanationStyle: 'code-mixed',
                  preferredAudioLanguage: 'en-IN',
                  preferredTtsSpeaker: 'simran_en_customer',
                }
              }
              minutesToday={state.gamification.dailyQuests.minutesLogged}
              capturesToday={state.gamification.dailyQuests.capturesLogged}
              recallsToday={state.gamification.dailyQuests.recallsPassed}
              ritualDoneToday={Boolean((state.dailyLog || {})[todayKey()]?.ritualDone)}
              isSampleShelf={Boolean(state.isSampleShelf)}
              books={state.books}
              recalls={state.recalls}
              sparks={state.sparks}
              userMemories={state.userMemories || []}
              onOpenBook={handleOpenBook}
              onStartRecall={(b) => setRecallBookId(b.id)}
              onSaveRecallSession={(session) => {
                handleSaveRecallSession(session, 'daily_ritual');
                triggerBackgroundMemoryAutoLearn(session);
              }}
              onSaveReflection={(bookId, question, answer, meta) => {
                handleAddNote(bookId, 'reflection-journal', `Q: ${question}\n${answer}`, meta);
                enqueueNotice('Reflection saved to Book Notes');
              }}
              onCompleteDailyRitual={handleCompleteDailyRitual}
              onUpdateSparks={handleUpdateSparks}
              onUpdateCuriosityHook={handleUpdateCuriosityHook}
              onOpenAddBook={(mode = 'pdf') => setAddBookState({ open: true, mode, targetBookId: 'new' })}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenPersonalize={() => setOnboardingModal({ open: true, mode: 'personalize' })}
              onSaveLanguagePreferences={handleSaveLanguagePreferences}
              onStartBlankShelf={handleStartBlankShelf}
              onDismissSampleBanner={handleDismissSampleBanner}
            />
          )}

          {activeTab === 'bookshelf' && (
            <BookshelfView
              books={state.books}
              recalls={state.recalls}
              userMemories={state.userMemories || []}
              collections={collections}
              selectedCollectionId={selectedCollectionId}
              goal={state.goal}
              dailyLog={state.dailyLog || {}}
              recallsToday={state.gamification.dailyQuests.recallsPassed}
              onSelectCollection={setSelectedCollectionId}
              onCreateCollection={handleCreateCollection}
              onMoveCollection={handleMoveCollection}
              onMoveBookToCollection={handleMoveBookToCollection}
              onUpdateBookTags={handleUpdateBookTags}
              onOpenPersonalize={() => setOnboardingModal({ open: true, mode: 'personalize' })}
              onOpenOrganize={(onlyUnsorted = false) => setOrganizeModal({ open: true, onlyUnsorted })}
              onOpenBook={handleOpenBook}
              onReviewTakeaways={(book) => {
                setActiveBookId(book.id);
                setActiveTab('memory');
              }}
              onStartRecall={(b) => setRecallBookId(b.id)}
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
              collections={collections}
              bookRecalls={state.recalls.filter((r) => r.bookId === activeBook.id)}
              autoListen={autoListen}
              goal={state.goal}
              preferences={state.preferences || { theme: 'paper', fontSize: 'M' }}
              languagePreferences={
                state.languagePreferences || {
                  preferredExplanationLanguage: 'hi-IN',
                  preferredExplanationStyle: 'code-mixed',
                  preferredAudioLanguage: 'en-IN',
                  preferredTtsSpeaker: 'simran_en_customer',
                }
              }
              onUpdatePreferences={handleUpdatePreferences}
              onBack={() => setActiveTab('bookshelf')}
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
              onDeleteNote={handleDeleteNote}
              onDeleteRecall={handleDeleteRecall}
              onUpdateRecallExample={handleUpdateRecallExample}
              onUpdateReadingMode={handleUpdateBookReadingMode}
              onUpdateBookLanguages={handleUpdateBookLanguages}
              onMoveBookToCollection={handleMoveBookToCollection}
              onUpdateBookTags={handleUpdateBookTags}
              onUpdatePageTags={handleUpdatePageTags}
              onSavePronunciationDict={handleSavePronunciationDict}
              onStartRecall={(b) => setRecallBookId(b.id)}
              onDeleteBook={handleDeleteBook}
            />
          )}

          {activeTab === 'memory' && (
            <MemoryView
              books={state.books}
              recalls={state.recalls}
              reviewEvents={state.reviewEvents || []}
              reviewSchedules={state.reviewSchedules || []}
              sparks={state.sparks}
              goal={state.goal}
              languagePreferences={
                state.languagePreferences || {
                  preferredExplanationLanguage: 'hi-IN',
                  preferredExplanationStyle: 'code-mixed',
                  preferredAudioLanguage: 'en-IN',
                  preferredTtsSpeaker: 'simran_en_customer',
                }
              }
              userMemories={state.userMemories || []}
              autoLearnMemory={state.autoLearnMemory !== false}
              onToggleAutoLearnMemory={handleToggleAutoLearnMemory}
              onAddUserMemories={handleAddUserMemories}
              onUpdateUserMemory={handleUpdateUserMemory}
              onDeleteUserMemory={handleDeleteUserMemory}
              knowledgeGraph={state.knowledgeGraph || { customNodes: [], edges: [], nodePositions: {} }}
              onUpdateKnowledgeGraph={handleUpdateKnowledgeGraph}
              bestBlitzCombo={state.gamification.bestBlitzCombo}
              onStartRecall={(b) => setRecallBookId(b.id)}
              onOpenBook={(id) => handleOpenBook(id, false)}
              onDeleteRecall={handleDeleteRecall}
              onUpdateRecallExample={handleUpdateRecallExample}
              onUpdateRecallTags={handleUpdateRecallTags}
              onDeleteNote={handleDeleteNote}
              onCompleteBlitzTurn={handleCompleteBlitzTurn}
            />
          )}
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

      <VoiceRecallDialog
        book={recallBook}
        userMemories={state.userMemories || []}
        languagePreferences={
          state.languagePreferences || {
            preferredExplanationLanguage: 'hi-IN',
            preferredExplanationStyle: 'code-mixed',
            preferredAudioLanguage: 'en-IN',
            preferredTtsSpeaker: 'simran_en_customer',
          }
        }
        onClose={() => setRecallBookId(null)}
        onSaveSession={(session) => {
          handleSaveRecallSession(session, 'chapter_recall');
          triggerBackgroundMemoryAutoLearn(session);
        }}
        onSaveReflection={(bookId, question, answer, meta) => {
          handleAddNote(bookId, 'reflection-journal', `Q: ${question}\n${answer}`, meta);
          enqueueNotice('Reflection saved to Book Notes');
        }}
        onUpdateRecallExample={handleUpdateRecallExample}
        onSaveQuestions={handleSaveIntelligentQuestions}
        onChangeReadingMode={handleUpdateBookReadingMode}
      />

      <AddBookDialog
        open={addBookState.open}
        initialMode={addBookState.mode}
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
        onClose={() => setAddBookState((s) => ({ ...s, open: false }))}
        onAddNewBooks={handleAddNewBooks}
        onAppendChapter={handleAppendChapter}
      />

      <GoalSettingsDialog
        open={settingsOpen}
        state={state}
        onClose={() => setSettingsOpen(false)}
        onSaveGoal={handleSaveGoal}
        onSaveLanguagePreferences={handleSaveLanguagePreferences}
        onImportBackup={(next) => {
          setState(syncStreakAndQuests(next));
          if (next.books[0]) setActiveBookId(next.books[0].id);
        }}
        onResetStarter={handleResetStarter}
        onLaunchConnector={(mode) => setAddBookState({ open: true, mode, targetBookId: 'new' })}
        onOpenPersonalize={() => setOnboardingModal({ open: true, mode: 'personalize' })}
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
