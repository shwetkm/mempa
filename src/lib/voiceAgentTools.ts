import type { GoalSpan } from './readingPlan';
import { readReaderChange, type ReaderChange } from './readerLook';
import { LANGUAGES } from './languages';
import { findChapterByNumber, getChapterPages } from './chapterNav';
import type {
  BookSkipReason,
  AppTheme,
  Book,
  CoachPreferences,
  Collection,
  CommitmentCadence,
  DerivedInsightKind,
  HighlightColor,
  NavTab,
  PersonalMemoryFacet,
  ReadingBookmark,
  ReadingCommitment,
  ReadingStatus,
  StructuredMemoryCategory,
  StructuredMemoryItem,
  SupportedLanguageCode,
  VoiceAgentToolCall,
  VoiceAgentToolReceipt,
} from '../types/mempa';
import { areTooClose, tidyTimes } from './callTimes';
import { DAY_SHORT_LABELS, formatCommitmentDate, getActiveCommitmentForBook, localDateIso } from './commitments';
import { MAX_SESSION, MIN_SESSION } from './sessionPlan';
import { getBookActiveChapter } from './gamification';

export type VoiceAgentToolHandlers = {
  books: Book[];
  collections: Collection[];
  commitments: ReadingCommitment[];
  memories: StructuredMemoryItem[];
  currentSurface?: string;
  focusBook: Book | null;
  /** What the reader literally said recently: used to tell their words apart from Mempa's paraphrase */
  recentUserText?: string;
  /** Realistic defaults from the reader's own history */
  getPlanDefaults?: (book: Book) => { minutes: number; timeWindow: string };
  onStartRecall?: (bookId: string) => void;
  /** Someone preparing for an exam may plan far more than one sitting */
  maxMinutesADay?: number;
  onScheduleCall?: (inMinutes: number) => void;
  onAddBook?: (title: string) => void;
  onEndCall?: () => void;
  onPlanReading?: (
    change:
      | { action: 'move'; bookId: string; date: string | null }
      | { action: 'minutes'; minutes: number | null }
      | { action: 'days_off'; daysOff: number[] }
      | { action: 'top'; bookId: string }
      | { action: 'finish'; bookId: string; span: GoalSpan }
      | { action: 'answer'; bookId: string; answer: 'shorter' | 'keep' },
  ) => void;
  onSkipBook?: (bookId: string, reason: BookSkipReason) => void;
  /** Starts a sitting, or adds time to the one in progress. Without minutes, Mempa's own plan is used. */
  onStartReadingSession?: (bookId: string, minutes?: number) => { minutes: number; extended: boolean };
  onOpenBook: (
    bookId: string,
    autoListen?: boolean,
    jump?: { pageNumber?: number; chapterTitle?: string; viewMode?: 'pdf' | 'text' },
  ) => void;
  onJumpToPage?: (bookId: string, pageNumber: number) => void;
  onSelectChapter?: (bookId: string, chapterId: string) => void;
  onNavigateTab: (tab: NavTab) => void;
  onControlVoiceAgent?: (action: 'sleep' | 'mute' | 'minimize' | 'new_session') => void;
  onCreateBookCheckpoints?: (bookId: string, numCheckpoints: number, minutesPerCheckpoint?: number) => number;
  onSplitBookIntoSections?: (
    bookId: string,
    numParts: number,
    minutesPerPart?: number,
    mode?: 'parts' | 'checkpoints',
  ) => number;
  onSaveCommitment: (
    bookId: string,
    draft: {
      targetMinutesPerSession: number;
      cadence: CommitmentCadence;
      targetDate?: string | null;
      preferredTimeWindow: string;
      obstacle?: string;
    },
  ) => void;
  onUpdateCommitmentStatus: (
    commitmentId: string,
    status: ReadingCommitment['status'],
    patch?: Partial<Pick<ReadingCommitment, 'targetDate' | 'targetMinutesPerSession'>>,
  ) => void;
  onSetBookStatus: (bookId: string, status: ReadingStatus) => void;
  onCreateCollection: (name: string, parentId?: string | null) => string;
  onRenameCollection?: (collectionId: string, name: string) => void;
  onAssignBookCollection: (bookId: string, collectionId: string, remove?: boolean) => void;
  onSaveNote: (bookId: string, text: string, blockId?: string) => void;
  onSaveHighlight: (bookId: string, text: string, color?: HighlightColor) => void;
  onRemoveHighlight?: (
    bookId: string,
    opts: { quotes?: string[]; clearAll?: boolean; pageNumber?: number },
  ) => number;
  onToggleBookmark: (bookId: string, bookmark: Omit<ReadingBookmark, 'id' | 'createdAt'>) => void;
  /** `replaces` holds the exact words of goals this one takes the place of */
  onAddMemory: (item: Omit<StructuredMemoryItem, 'id' | 'createdAt' | 'updatedAt'>, replaces?: string[]) => void;
  onAddDerivedInsight?: (draft: {
    kind: DerivedInsightKind;
    theme?: string;
    title: string;
    insight: string;
    actionableStep?: string;
    sourceBookIds: string[];
    sourceBookTitles: string[];
  }) => void;
  onManageMemoryTheme?: (params: {
    action: 'rename' | 'merge' | 'review' | 'delete';
    theme: string;
    targetTheme?: string;
    note?: string;
  }) => string | null;
  onUpdateMemory: (
    memoryId: string,
    patch: Partial<
      Pick<
        StructuredMemoryItem,
        'content' | 'category' | 'userConfirmed' | 'userCorrected' | 'epistemicStage'
      >
    >,
  ) => void;
  onDeleteMemory: (memoryId: string) => void;
  onLogReadingProgress: (
    bookId: string,
    patch: { minutesRead?: number; currentPage?: number; progressPct?: number },
  ) => void;
  onAdjustReader?: (change: ReaderChange) => void;
  onUpdatePreferences: (patch: {
    dailyGoalMinutes?: number;
    languageCode?: SupportedLanguageCode;
    appTheme?: AppTheme;
    skipToday?: boolean;
    reminderFrequency?: CoachPreferences['reminderFrequency'];
    reminderTime?: string;
    /** Every reading time of the day, up to three */
    reminderTimes?: string[];
    remindersEnabled?: boolean;
  }) => void;
};

const DAYS_PER_WEEK: Record<CommitmentCadence, number> = {
  daily: 7,
  weekdays: 5,
  three_per_week: 3,
  weekends: 2,
  custom: 4,
};

/** Says plainly when a plan cannot finish the book by the chosen date. */
export function describePlanFit(
  book: Pick<Book, 'title' | 'minutesLeft'>,
  minutes: number,
  cadence: CommitmentCadence,
  targetDate: string | null,
  today: Date = new Date(),
): string {
  if (!targetDate) return book.title;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const days = Math.max(1, Math.round((new Date(`${targetDate}T00:00:00`).getTime() - start) / 86_400_000) + 1);
  const readingDays = Math.max(1, Math.round((days * DAYS_PER_WEEK[cadence]) / 7));
  if (minutes * readingDays >= (book.minutesLeft || 0)) {
    return `${book.title} · by ${formatCommitmentDate(targetDate)}`;
  }
  const weeks = Math.max(1, Math.ceil(book.minutesLeft / minutes / DAYS_PER_WEEK[cadence]));
  return `${book.title} has about ${book.minutesLeft} min left. At this pace it takes about ${weeks} week${weeks === 1 ? '' : 's'}, not by ${formatCommitmentDate(targetDate)}`;
}

const normWords = (s: string) =>
  s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/** True only when the text really appears in what the reader said. */
export function isReadersOwnWords(text: string, recentUserText = ''): boolean {
  const needle = normWords(text);
  return needle.length >= 6 && normWords(recentUserText).includes(needle);
}

const VALID_CADENCES = new Set<CommitmentCadence>([
  'daily',
  'weekdays',
  'three_per_week',
  'weekends',
  'custom',
]);

const VALID_CATEGORIES = new Set<StructuredMemoryCategory>([
  'learned',
  'personal',
  'connected',
  'evolving',
  'applied',
]);

const VALID_LANGS = new Set<SupportedLanguageCode>(LANGUAGES.map((l) => l.code));

function resolveBook(
  books: Book[],
  focusBook: Book | null,
  rawId?: unknown,
  rawTitle?: unknown,
): Book | null {
  if (typeof rawId === 'string' && rawId.trim()) {
    const exact = books.find((b) => b.id === rawId.trim());
    if (exact) return exact;
    const byIdLower = rawId.trim().toLowerCase();
    const fuzzyFromId = books.find((b) => b.title.toLowerCase().includes(byIdLower));
    if (fuzzyFromId) return fuzzyFromId;
  }
  if (typeof rawTitle === 'string' && rawTitle.trim()) {
    const q = rawTitle.trim().toLowerCase();
    const exactTitle = books.find((b) => b.title.toLowerCase() === q);
    if (exactTitle) return exactTitle;
    const partial = books.find((b) => b.title.toLowerCase().includes(q) || q.includes(b.title.toLowerCase()));
    if (partial) return partial;
  }
  return focusBook;
}

function findCollectionByName(collections: Collection[], name: string): Collection | null {
  const q = name.trim().toLowerCase();
  if (!q) return null;
  return (
    collections.find((c) => c.name.trim().toLowerCase() === q) ||
    collections.find((c) => c.name.trim().toLowerCase().includes(q)) ||
    null
  );
}

/** Lets the open page bring a line marked by voice into view, and the call panel step out of its way. */
export const HIGHLIGHT_EVENT = 'mempa:highlighted';
function showHighlight(text: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HIGHLIGHT_EVENT, { detail: text }));
}

const VALID_HIGHLIGHT_COLORS = new Set<HighlightColor>(['amber', 'sage', 'rose', 'sky']);
const VALID_INSIGHT_KINDS = new Set<DerivedInsightKind>([
  'pattern',
  'playbook',
  'question',
  'connection',
]);
const ROBOTIC_META_NOTE_RE =
  /^\s*(user\s+(requested|asked|wanted)|highlighted|important\s+lines?|key\s+lines?|marked\s+(as\s+)?important|auto[- ]?highlight|mempa\s+highlighted)/i;

/**
 * Matches a candidate highlight string to an EXACT verbatim substring/sentence inside the book's blocks
 * so ReaderView's inline <RichMathText> marks light up directly on the page!
 */
function snapQuoteToBookText(
  book: Book,
  candidate: string,
  preferredChapterIndex?: number,
): { exactText: string; blockId?: string } {
  const cleaned = candidate.replace(/^[“"']+|[”"']+$/g, '').trim();
  if (!cleaned) return { exactText: '' };

  const activeCh = getBookActiveChapter(book);
  const preferredCh =
    typeof preferredChapterIndex === 'number' &&
    preferredChapterIndex >= 1 &&
    book.chapters &&
    book.chapters[Math.round(preferredChapterIndex) - 1]
      ? book.chapters[Math.round(preferredChapterIndex) - 1]
      : null;
  const activePdfPage = book.pdfStorageKey ? book.lastPdfPage || book.currentPage : undefined;
  const currentPdfPageBlocks = activePdfPage
    ? [
        ...(book.chapters || []).flatMap((c) => c.blocks || []),
        ...(book.blocks || []),
      ].filter((b) => new RegExp(`(?:-p|page-)${activePdfPage}(?:\\.\\d+)?$`, 'i').test(b.id))
    : [];
  const allBlocks = [
    ...currentPdfPageBlocks,
    ...(preferredCh?.blocks || []),
    ...(activeCh?.blocks || []),
    ...(book.chapters || [])
      .filter((c) => c.id !== activeCh?.id && c.id !== preferredCh?.id)
      .flatMap((c) => c.blocks || []),
    ...(book.blocks || []),
  ];
  const seen = new Set<string>();
  const uniqueBlocks = allBlocks.filter((b) => {
    if (!b?.text || seen.has(b.id)) return false;
    seen.add(b.id);
    return true;
  });

  // 1. Exact case-insensitive substring match -> preserve exact original casing from block.text
  const lowerCand = cleaned.toLowerCase();
  for (const blk of uniqueBlocks) {
    const idx = blk.text.toLowerCase().indexOf(lowerCand);
    if (idx !== -1) {
      return {
        exactText: blk.text.slice(idx, idx + cleaned.length),
        blockId: blk.id,
      };
    }
  }

  // 2. Fuzzy sentence-level match against real sentences in the article
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3),
    );
  const candTokens = tokenize(cleaned);
  let bestScore = 0;
  let bestSentence = '';
  let bestBlockId: string | undefined;

  if (candTokens.size > 0) {
    for (const blk of uniqueBlocks) {
      if (blk.type === 'image' || blk.type === 'chart') continue;
      const sentences = blk.text
        .split(/(?<=[.!?।])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 18);
      const pool = sentences.length > 0 ? sentences : [blk.text.trim()];
      for (const sent of pool) {
        const sentTokens = tokenize(sent);
        if (sentTokens.size === 0) continue;
        let overlap = 0;
        for (const t of candTokens) {
          if (sentTokens.has(t)) overlap += 1;
        }
        const score = overlap / Math.max(2, Math.min(candTokens.size, sentTokens.size));
        if (score > bestScore) {
          bestScore = score;
          bestSentence = sent;
          bestBlockId = blk.id;
        }
      }
    }
  }

  if (bestScore >= 0.32 && bestSentence) {
    return { exactText: bestSentence, blockId: bestBlockId };
  }

  // 3. Fallback: pick the most substantive lead paragraph sentence of active chapter if candidate was generic
  const leadBlock = uniqueBlocks.find((b) => b.type === 'paragraph' && b.text.trim().length >= 45);
  if (leadBlock && cleaned.length < 35) {
    const firstSent = leadBlock.text.split(/(?<=[.!?।])\s+/)[0]?.trim() || leadBlock.text.trim();
    return { exactText: firstSent, blockId: leadBlock.id };
  }

  return { exactText: cleaned, blockId: bestBlockId };
}

/**
 * Executes real structured tool calls returned by the Mempa Voice Agent
 * against live app state and returns transparent, human-readable receipts.
 */
/** Mempa names the day and the calendar here works out its date: a model gets that sum wrong too often. */
export function resolvePlanDay(value: unknown): string | null {
  const said = String(value ?? '').trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(said)) return said >= localDateIso(0) ? said : null;
  if (said === 'today') return localDateIso(0);
  if (said === 'tomorrow') return localDateIso(1);
  const weekday = said.length >= 3 ? WEEKDAYS.indexOf(said.slice(0, 3)) : -1;
  if (weekday === -1) return null;
  // "Saturday", said on a Saturday, means the next one.
  return localDateIso((weekday - new Date().getDay() + 7) % 7 || 7);
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** A finish date. When they named a weekday, the date is nudged to the nearest one that really is that day. */
export function resolveTargetDate(args: Record<string, unknown>): string | null {
  const date = String(args.targetDate ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const weekday = WEEKDAYS.indexOf(String(args.targetDay ?? '').slice(0, 3).toLowerCase());
  if (weekday === -1) return date;
  const day = new Date(`${date}T12:00:00`);
  const off = (weekday - day.getDay() + 10) % 7 - 3;
  day.setDate(day.getDate() + off);
  const fixed = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  return fixed >= localDateIso(0) ? fixed : date;
}

export function executeVoiceAgentTools(
  toolCalls: VoiceAgentToolCall[],
  h: VoiceAgentToolHandlers,
): VoiceAgentToolReceipt[] {
  const receipts: VoiceAgentToolReceipt[] = [];
  // Track collections created mid-batch so a second tool call can reuse them immediately
  const runtimeCollections = [...h.collections];
  const hasExplicitCommitmentCall = toolCalls.some((tc) => tc.tool === 'set_reading_commitment');
  // Only one thing can be on screen. If Mempa was asked to go somewhere, a stray open_book must not undo it.
  const goesToScreen = toolCalls.some(
    (tc) =>
      (tc.tool === 'navigate_to' && ['today', 'plan', 'library', 'memory'].includes(String(tc.args?.tab || ''))) ||
      tc.tool === 'start_recall' ||
      tc.tool === 'start_reading_session' ||
      tc.tool === 'skip_book' ||
      tc.tool === 'schedule_call' ||
      tc.tool === 'end_call',
  );
  const planDefaults = (book: Book) =>
    h.getPlanDefaults?.(book) || { minutes: 10, timeWindow: 'Evening (8:30 PM)' };

  for (let i = 0; i < toolCalls.length; i += 1) {
    const call = toolCalls[i];
    const args = call.args || {};
    const receiptId = `rcpt-${Date.now()}-${i}`;

    if (goesToScreen && call.tool === 'open_book') continue;

    switch (call.tool) {
      case 'start_reading_session': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book || !h.onStartReadingSession) break;
        const asked = Number(args.minutes);
        const minutes = asked >= 1 ? Math.min(60, Math.round(asked)) : undefined;
        const started = h.onStartReadingSession(book.id, minutes);
        receipts.push({
          id: receiptId,
          tool: 'start_reading_session',
          label: started.extended ? `${started.minutes} more minutes` : `Reading for ${started.minutes} minutes`,
          detail: book.title,
          bookId: book.id,
        });
        break;
      }

      case 'schedule_call': {
        if (!h.onScheduleCall) break;
        const inMinutes = Math.min(12 * 60, Math.max(0, Math.round(Number(args.inMinutes) || 0)));
        h.onScheduleCall(inMinutes);
        receipts.push({
          id: receiptId,
          tool: 'schedule_call',
          label: inMinutes ? `Calling in ${inMinutes} minutes` : 'Calling now',
        });
        break;
      }

      case 'add_book': {
        const title = String(args.title || '').trim().slice(0, 160);
        if (!h.onAddBook) break;
        h.onAddBook(title);
        receipts.push({ id: receiptId, tool: 'add_book', label: 'Adding a book', detail: title || undefined });
        break;
      }

      case 'end_call': {
        h.onEndCall?.();
        receipts.push({ id: receiptId, tool: 'end_call', label: 'Call ended' });
        break;
      }

      case 'plan_reading': {
        if (!h.onPlanReading) break;
        const action = String(args.action || 'move');
        if (action === 'minutes') {
          const asked = Number(args.minutes);
          const minutes = asked >= 1 ? Math.min(h.maxMinutesADay || MAX_SESSION, Math.max(MIN_SESSION, Math.round(asked))) : null;
          h.onPlanReading({ action: 'minutes', minutes });
          receipts.push({ id: receiptId, tool: 'plan_reading', label: minutes ? `Plan: ${minutes} minutes a day` : 'Mempa chooses the minutes', tab: 'plan' });
          break;
        }
        if (action === 'days_off') {
          if (!Array.isArray(args.daysOff)) break;
          const daysOff = [...new Set(args.daysOff.map((d) => WEEKDAYS.indexOf(String(d).slice(0, 3).toLowerCase())))].filter((d) => d >= 0);
          if (daysOff.length > 6) break;
          h.onPlanReading({ action: 'days_off', daysOff });
          receipts.push({ id: receiptId, tool: 'plan_reading', label: daysOff.length ? `Days off: ${daysOff.map((d) => DAY_SHORT_LABELS[d]).join(', ')}` : 'No days off', tab: 'plan' });
          break;
        }
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        if (action === 'finish') {
          const span = ({ this_week: 'this', next_week: 'next', month: 'month' } as Record<string, GoalSpan>)[String(args.by)];
          if (!span) break;
          h.onPlanReading({ action: 'finish', bookId: book.id, span });
          receipts.push({ id: receiptId, tool: 'plan_reading', label: { this: 'To finish this week', next: 'To finish next week', month: 'To finish within a month' }[span], detail: book.title, bookId: book.id, tab: 'plan' });
          break;
        }
        if (action === 'top') {
          h.onPlanReading({ action: 'top', bookId: book.id });
          receipts.push({ id: receiptId, tool: 'plan_reading', label: 'Your top priority', detail: book.title, bookId: book.id, tab: 'plan' });
          break;
        }
        if (action === 'shorter' || action === 'keep') {
          h.onPlanReading({ action: 'answer', bookId: book.id, answer: action });
          receipts.push({ id: receiptId, tool: 'plan_reading', label: action === 'shorter' ? 'Short parts from now on' : 'Kept in your plan', detail: book.title, bookId: book.id, tab: 'plan' });
          break;
        }
        const date = resolvePlanDay(args.day ?? args.date);
        // Without a real day, only a clear "not now" may take it out of the plan.
        if (!date && action !== 'later') break;
        h.onPlanReading({ action: 'move', bookId: book.id, date: action === 'later' ? null : date });
        receipts.push({ id: receiptId, tool: 'plan_reading', label: action === 'later' ? 'Kept out of your plan' : `Moved to ${formatCommitmentDate(date)}`, detail: book.title, bookId: book.id, tab: 'plan' });
        break;
      }

      case 'skip_book': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book || !h.onSkipBook) break;
        const reason: BookSkipReason = args.reason === 'boring' || args.reason === 'hard' ? args.reason : 'mood';
        h.onSkipBook(book.id, reason);
        receipts.push({ id: receiptId, tool: 'skip_book', label: 'Set aside for now', detail: book.title, bookId: book.id });
        break;
      }

      case 'start_recall': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book || !h.onStartRecall) break;
        h.onStartRecall(book.id);
        receipts.push({
          id: receiptId,
          tool: 'start_recall',
          label: 'Your turn to explain it',
          detail: book.title,
          tab: 'memory',
        });
        break;
      }

      case 'open_book': {
        // Require an explicit bookId/title unless we are already in Reader (for page/chapter/viewMode jumps)
        const hasExplicitTarget =
          (typeof args.bookId === 'string' && args.bookId.trim().length > 0) ||
          (typeof args.title === 'string' && args.title.trim().length > 0);
        if (!hasExplicitTarget && h.currentSurface !== 'reader') break;
        const book = resolveBook(h.books, h.currentSurface === 'reader' ? h.focusBook : null, args.bookId, args.title);
        if (!book) break;

        // Optional specific page jump (e.g. "Go to page 75" -> pageNumber: 75 or page: 75)
        const rawPage =
          typeof args.pageNumber === 'number'
            ? args.pageNumber
            : typeof args.page === 'number'
              ? args.page
              : typeof args.pageNumber === 'string' && /^\d+$/.test(args.pageNumber.trim())
                ? Number(args.pageNumber.trim())
                : typeof args.page === 'string' && /^\d+$/.test(args.page.trim())
                  ? Number(args.page.trim())
                  : null;
        const maxPages = book.pdfPageCount || book.totalPages || 0;
        let targetPage =
          rawPage !== null && Number.isFinite(rawPage) && rawPage >= 1
            ? maxPages > 0
              ? Math.min(maxPages, Math.round(rawPage))
              : Math.round(rawPage)
            : null;

        // Optional chapter / part jump (e.g. "Open Part 2" -> chapterIndex: 2 or chapterTitle: "Part 2")
        let switchedChapterLabel = '';
        if (h.onSelectChapter && book.chapters && book.chapters.length > 0) {
          let targetCh = null;
          const chapterNumber = Number(args.chapterNumber ?? args.chapterIndex);
          if (chapterNumber >= 1) {
            targetCh = findChapterByNumber(book.chapters, Math.round(chapterNumber));
            if (!targetCh) {
              receipts.push({
                id: receiptId,
                tool: 'open_book',
                label: `No Chapter ${Math.round(chapterNumber)} in this book`,
                detail: book.title,
                bookId: book.id,
              });
              break;
            }
            // The chapter wins over a guessed page outside it.
            const pages = getChapterPages(targetCh);
            if (pages && (targetPage === null || targetPage < pages.start || targetPage > pages.end)) {
              targetPage = pages.start;
            }
          } else if (typeof args.chapterTitle === 'string' && args.chapterTitle.trim()) {
            const q = args.chapterTitle.trim().toLowerCase();
            targetCh = book.chapters.find((c) => c.title.toLowerCase().includes(q)) || null;
          } else if (targetPage !== null && book.chapters.length > 1) {
            // Also sync matching chapter if blocks carry page IDs like sw-p75 or pdf-p75
            const pageBlockMatch = book.chapters.find((c) =>
              (c.blocks || []).some((blk) => new RegExp(`(?:-p|page-)${targetPage}(?:\\.\\d+)?$`, 'i').test(blk.id)),
            );
            if (pageBlockMatch) targetCh = pageBlockMatch;
          }
          if (targetCh && targetCh.id !== book.activeChapterId) {
            h.onSelectChapter(book.id, targetCh.id);
            switchedChapterLabel = targetCh.title;
          }
        }

        const rawViewMode = typeof args.viewMode === 'string' ? args.viewMode.trim().toLowerCase() : '';
        const targetViewMode: 'pdf' | 'text' | undefined =
          rawViewMode === 'text' ? 'text' : rawViewMode === 'pdf' ? 'pdf' : undefined;

        if (targetPage !== null && h.onJumpToPage) {
          h.onJumpToPage(book.id, targetPage);
        }

        // Already open in Reader -> emit crisp receipt for viewMode, page, or chapter jump
        if (h.currentSurface === 'reader' && h.focusBook?.id === book.id) {
          if (targetViewMode) {
            h.onOpenBook(book.id, false, {
              ...(targetPage !== null ? { pageNumber: targetPage } : {}),
              viewMode: targetViewMode,
            });
            receipts.push({
              id: receiptId,
              tool: 'open_book',
              label: `Switched to ${targetViewMode === 'text' ? 'Text' : 'Original PDF'} mode`,
              detail: book.title,
              bookId: book.id,
            });
          } else if (targetPage !== null) {
            receipts.push({
              id: receiptId,
              tool: 'open_book',
              label: switchedChapterLabel ? `Opened ${switchedChapterLabel}` : `Jumped to Page ${targetPage}`,
              detail: switchedChapterLabel ? `Page ${targetPage}` : book.title,
              bookId: book.id,
            });
          } else if (switchedChapterLabel) {
            receipts.push({
              id: receiptId,
              tool: 'open_book',
              label: `Switched to ${switchedChapterLabel}`,
              detail: book.title,
              bookId: book.id,
            });
          }
          break;
        }
        h.onOpenBook(
          book.id,
          false,
          targetPage !== null || targetViewMode
            ? {
                ...(targetPage !== null ? { pageNumber: targetPage } : {}),
                ...(targetViewMode ? { viewMode: targetViewMode } : {}),
              }
            : undefined,
        );
        receipts.push({
          id: receiptId,
          tool: 'open_book',
          label: targetViewMode
            ? `Opened “${book.title}” in ${targetViewMode === 'text' ? 'Text' : 'PDF'} mode`
            : targetPage !== null
              ? `Opened “${book.title}” · Page ${targetPage}`
              : switchedChapterLabel
                ? `Opened ${switchedChapterLabel}`
                : `Opened “${book.title}”`,
          detail: switchedChapterLabel ? book.title : targetPage !== null ? `Page ${targetPage}` : 'In Reader',
          bookId: book.id,
        });
        break;
      }

      case 'adjust_reader': {
        const change = readReaderChange(args);
        if (!h.onAdjustReader || !Object.keys(change).length) break;
        h.onAdjustReader(change);
        const labels = [
          change.textSize && (change.textSize === 'bigger' ? 'Bigger text' : change.textSize === 'smaller' ? 'Smaller text' : `Text size ${change.textSize}`),
          change.pageColour && { paper: 'Paper page', sepia: 'Sepia page', night: 'Night page' }[change.pageColour],
          change.listen && 'Reading aloud',
          change.fullScreen !== undefined && (change.fullScreen ? 'Full screen' : 'Full screen off'),
        ].filter(Boolean);
        receipts.push({ id: receiptId, tool: 'adjust_reader', label: labels.join(' · ') });
        break;
      }

      case 'control_voice_agent': {
        const rawAction = String(args.action || 'sleep').toLowerCase();
        const action: 'sleep' | 'mute' | 'minimize' | 'new_session' =
          rawAction === 'new_session' || rawAction === 'new_chat'
            ? 'new_session'
            : rawAction === 'minimize'
              ? 'minimize'
              : rawAction === 'mute'
                ? 'mute'
                : 'sleep';
        h.onControlVoiceAgent?.(action);
        receipts.push({
          id: receiptId,
          tool: 'control_voice_agent',
          label:
            action === 'new_session'
              ? 'Started new chat session'
              : action === 'minimize'
                ? 'Minimized Mempa'
                : action === 'mute'
                  ? 'Microphone muted'
                  : 'Mempa is asleep',
        });
        break;
      }

      case 'split_into_sections': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        const numParts = Math.max(2, Math.min(10, Math.round(Number(args.numParts) || 3)));
        const minutesPerPart =
          typeof args.minutesPerPart === 'number' && args.minutesPerPart >= 3
            ? Math.min(60, Math.round(args.minutesPerPart))
            : undefined;
        const requestedCheckpoints =
          String(args.mode || args.style || '').toLowerCase() === 'checkpoints';
        const hasExistingChapters = (book.chapters || []).length >= 2;

        // ALWAYS use non-destructive checkpoints when mode="checkpoints" OR when the book already has real chapters!
        // Never overwrite or erase existing Chapter 1 / Chapter 2 structure!
        if ((requestedCheckpoints || hasExistingChapters) && h.onCreateBookCheckpoints) {
          const createdCount = h.onCreateBookCheckpoints(book.id, numParts, minutesPerPart);
          if (args.createCommitment !== false && !hasExplicitCommitmentCall) {
            h.onSaveCommitment(book.id, {
              targetMinutesPerSession:
                minutesPerPart || Math.max(5, Math.round((book.minutesLeft || 15) / Math.max(1, createdCount))),
              cadence: 'daily',
              targetDate: null,
              preferredTimeWindow:
                typeof args.preferredTimeWindow === 'string' && args.preferredTimeWindow.trim()
                  ? args.preferredTimeWindow.trim()
                  : planDefaults(book).timeWindow,
            });
          }
          if (args.openInReader !== false && !(h.currentSurface === 'reader' && h.focusBook?.id === book.id)) {
            h.onOpenBook(book.id, false);
          }
          receipts.push({
            id: receiptId,
            tool: 'split_into_sections',
            label: `Created ${createdCount} small parts${minutesPerPart ? ` (about ${minutesPerPart} min each)` : ''}`,
            detail: `${book.title} (chapters kept intact)`,
            bookId: book.id,
          });
          break;
        }

        if (!h.onSplitBookIntoSections) break;
        const alreadySplit =
          book.chapters.length === numParts &&
          book.chapters[0]?.title.startsWith('Part 1');
        const createdCount = alreadySplit
          ? book.chapters.length
          : h.onSplitBookIntoSections(book.id, numParts, minutesPerPart, 'parts');
        if (args.createCommitment !== false && !hasExplicitCommitmentCall) {
          h.onSaveCommitment(book.id, {
            targetMinutesPerSession:
              minutesPerPart || Math.max(5, Math.round((book.minutesLeft || 15) / createdCount)),
            cadence: 'daily',
            targetDate: null,
            preferredTimeWindow:
              typeof args.preferredTimeWindow === 'string' && args.preferredTimeWindow.trim()
                ? args.preferredTimeWindow.trim()
                : planDefaults(book).timeWindow,
          });
        }
        if (args.openInReader !== false && !(h.currentSurface === 'reader' && h.focusBook?.id === book.id)) {
          h.onOpenBook(book.id, false);
        }
        receipts.push({
          id: receiptId,
          tool: 'split_into_sections',
          label: `Split into ${createdCount} parts${minutesPerPart ? ` (about ${minutesPerPart} min each)` : ''}`,
          detail: book.title,
          bookId: book.id,
        });
        break;
      }

      case 'navigate_to': {
        const rawTab = String(args.tab || '').toLowerCase();
        const validTab: NavTab | null =
          rawTab === 'today' || rawTab === 'plan' || rawTab === 'library' || rawTab === 'memory' || rawTab === 'talk'
            ? rawTab
            : null;
        if (!validTab || validTab === h.currentSurface) break;
        h.onNavigateTab(validTab);
        const tabLabels: Record<string, string> = {
          today: 'Today',
          plan: 'Your reading plan',
          library: 'My books',
          memory: 'What I remember',
          talk: 'Talk to Mempa',
        };
        receipts.push({
          id: receiptId,
          tool: 'navigate_to',
          label: `Opened ${tabLabels[validTab] || validTab}`,
          tab: validTab,
        });
        break;
      }

      case 'set_reading_commitment': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        const mins = Math.max(5, Math.min(60, Number(args.targetMinutesPerSession) || planDefaults(book).minutes));
        const rawCadence = args.cadence === 'flexible' ? 'custom' : args.cadence;
        const cadence: CommitmentCadence = VALID_CADENCES.has(rawCadence as CommitmentCadence)
          ? (rawCadence as CommitmentCadence)
          : 'daily';
        const targetDate =
          resolveTargetDate(args);
        const preferredTimeWindow =
          typeof args.preferredTimeWindow === 'string' && args.preferredTimeWindow.trim()
            ? args.preferredTimeWindow.trim()
            : planDefaults(book).timeWindow;
        const obstacle = typeof args.obstacle === 'string' ? args.obstacle.trim() : undefined;

        h.onSaveCommitment(book.id, {
          targetMinutesPerSession: mins,
          cadence,
          targetDate,
          preferredTimeWindow,
          obstacle,
        });
        receipts.push({
          id: receiptId,
          tool: 'set_reading_commitment',
          label: `Plan set: ${mins} min, ${cadence.replace(/_/g, ' ')}`,
          detail: describePlanFit(book, mins, cadence, targetDate),
          bookId: book.id,
        });
        break;
      }

      case 'adjust_commitment': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        const existing = getActiveCommitmentForBook(h.commitments, book.id);
        const action = String(args.action || 'reschedule');
        if (!existing) {
          // If no existing commitment and user asked to reschedule/ease, create a gentle one
          if (action === 'reschedule' || action === 'resume') {
            const mins = Math.max(5, Math.min(60, Number(args.targetMinutesPerSession) || planDefaults(book).minutes));
            const targetDate =
              resolveTargetDate(args);
            h.onSaveCommitment(book.id, {
              targetMinutesPerSession: mins,
              cadence: 'daily',
              targetDate,
              preferredTimeWindow: planDefaults(book).timeWindow,
            });
            receipts.push({
              id: receiptId,
              tool: 'adjust_commitment',
              label: `Plan adjusted · ${mins}m`,
              detail: book.title,
              bookId: book.id,
            });
          }
          break;
        }

        const nextStatus: ReadingCommitment['status'] =
          action === 'pause'
            ? 'paused'
            : action === 'complete'
              ? 'completed'
              : action === 'cancel'
                ? 'cancelled'
                : 'active';
        const patch: Partial<Pick<ReadingCommitment, 'targetDate' | 'targetMinutesPerSession'>> = {};
        const newTarget = resolveTargetDate(args);
        if (newTarget) {
          patch.targetDate = newTarget;
        } else if (args.targetDate === null) {
          patch.targetDate = null;
        }
        if (typeof args.targetMinutesPerSession === 'number' && args.targetMinutesPerSession >= 5) {
          patch.targetMinutesPerSession = Math.min(60, Math.round(args.targetMinutesPerSession));
        }

        h.onUpdateCommitmentStatus(existing.id, nextStatus, patch);
        const label =
          action === 'pause'
            ? `Paused plan · ${book.title}`
            : action === 'complete'
              ? `Completed plan · ${book.title}`
              : action === 'cancel'
                ? `Removed plan · ${book.title}`
                : `Adjusted plan · ${book.title}`;
        receipts.push({
          id: receiptId,
          tool: 'adjust_commitment',
          label,
          detail: patch.targetDate ? `Target ${formatCommitmentDate(patch.targetDate)}` : undefined,
          bookId: book.id,
        });
        break;
      }

      case 'update_book_status': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        const raw = String(args.status || '').toLowerCase();
        const mapped: ReadingStatus | null =
          raw === 'reading'
            ? 'reading'
            : raw === 'planned'
              ? 'planned'
              : raw === 'waiting' || raw === 'to_read'
                ? 'to_read'
                : raw === 'finished' || raw === 'completed'
                  ? 'finished'
                  : raw === 'archived'
                    ? 'archived'
                    : null;
        if (!mapped) break;
        h.onSetBookStatus(book.id, mapped);
        const labels: Record<ReadingStatus, string> = {
          reading: 'Moved to Reading',
          planned: 'Planned for later',
          to_read: 'Parked in Saved',
          finished: 'Marked finished',
          archived: 'Archived cleanly',
        };
        receipts.push({
          id: receiptId,
          tool: 'update_book_status',
          label: labels[mapped],
          detail: book.title,
          bookId: book.id,
        });
        break;
      }

      case 'organize_collection': {
        const colName = String(args.collectionName || '').trim();
        if (!colName) break;
        const action = String(args.action || 'create_and_assign');
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        let col = findCollectionByName(runtimeCollections, colName);
        if (action === 'rename') {
          const newName = String(args.newName || '').trim().slice(0, 60);
          const isTaken = runtimeCollections.some((c) => c.id !== col?.id && c.name.trim().toLowerCase() === newName.toLowerCase());
          if (!col || !newName || isTaken || !h.onRenameCollection) break;
          h.onRenameCollection(col.id, newName);
          receipts.push({ id: receiptId, tool: 'organize_collection', label: `Shelf renamed to “${newName}”`, detail: col.name, tab: 'library' });
          break;
        }

        if (!col && action !== 'remove') {
          let parentId: string | null = null;
          if (typeof args.parentCollectionName === 'string' && args.parentCollectionName.trim()) {
            let parent = findCollectionByName(runtimeCollections, args.parentCollectionName);
            if (!parent) {
              const newParentId = h.onCreateCollection(args.parentCollectionName.trim(), null);
              parent = { id: newParentId, name: args.parentCollectionName.trim(), parentId: null, tone: 'forest' };
              runtimeCollections.push(parent);
            }
            parentId = parent.id;
          }
          const newId = h.onCreateCollection(colName, parentId);
          col = { id: newId, name: colName, parentId, tone: 'forest' };
          runtimeCollections.push(col);
        }

        if (col && book) {
          h.onAssignBookCollection(book.id, col.id, action === 'remove');
          receipts.push({
            id: receiptId,
            tool: 'organize_collection',
            label: action === 'remove' ? `Removed from ${col.name}` : `Filed in ${col.name}`,
            detail: book.title,
            bookId: book.id,
          });
        } else if (col) {
          receipts.push({
            id: receiptId,
            tool: 'organize_collection',
            label: `Added the shelf “${col.name}”`,
            tab: 'library',
          });
        }
        break;
      }

      case 'save_note_or_highlight': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        const kind = String(args.kind || 'note').toLowerCase();
        const rawAction = String(args.action || '').toLowerCase();
        const text = String(args.text || args.quote || '').trim();
        const rawQuotes = Array.isArray(args.quotes)
          ? args.quotes.map((q) => String(q || '').trim()).filter(Boolean)
          : [];
        const color: HighlightColor = VALID_HIGHLIGHT_COLORS.has(args.color as HighlightColor)
          ? (args.color as HighlightColor)
          : 'amber';

        if (
          kind === 'remove_highlight' ||
          kind === 'clear_highlights' ||
          kind === 'delete_highlight' ||
          rawAction === 'remove' ||
          rawAction === 'delete' ||
          rawAction === 'clear' ||
          rawAction === 'clear_all'
        ) {
          if (h.onRemoveHighlight) {
            const pageNum =
              typeof args.pageNumber === 'number' && args.pageNumber >= 1
                ? Math.round(args.pageNumber)
                : undefined;
            const clearAll =
              Boolean(args.clearAll) ||
              kind === 'clear_highlights' ||
              rawAction === 'clear_all' ||
              (rawQuotes.length === 0 && !text && !pageNum);
            const quotesToRemove = rawQuotes.length > 0 ? rawQuotes : text ? [text] : undefined;
            const removed = h.onRemoveHighlight(book.id, {
              quotes: quotesToRemove,
              clearAll,
              pageNumber: pageNum,
            });
            receipts.push({
              id: receiptId,
              tool: 'save_note_or_highlight',
              label:
                removed > 0
                  ? `Removed ${removed} highlight${removed === 1 ? '' : 's'}`
                  : 'Cleared highlights',
              detail: pageNum ? `${book.title} · Page ${pageNum}` : book.title,
              bookId: book.id,
            });
          }
          break;
        }

        if (kind === 'bookmark') {
          h.onToggleBookmark(book.id, {
            label: text && text !== 'Voice bookmark' ? text.slice(0, 70) : book.chapterTitle || `${book.progressPct}% mark`,
            blockId: book.lastBlockId,
            pageNumber: book.lastPdfPage || book.currentPage,
            chapterTitle: book.chapterTitle,
            scrollPct: book.lastScrollPct ?? book.progressPct,
            excerpt: typeof args.quote === 'string' ? args.quote.slice(0, 140) : undefined,
          });
          receipts.push({
            id: receiptId,
            tool: 'save_note_or_highlight',
            label: 'Bookmarked your place',
            detail: book.title,
            bookId: book.id,
          });
        } else if (kind === 'highlight' || rawQuotes.length > 0) {
          const candidates = rawQuotes.length > 0 ? rawQuotes.slice(0, 8) : text ? [text] : [];
          const preferredChapterIndex =
            Number(args.chapterNumber ?? args.chapterIndex) >= 1
              ? book.chapters.indexOf(
                  findChapterByNumber(book.chapters, Number(args.chapterNumber ?? args.chapterIndex))!,
                ) + 1 || undefined
              : undefined;
          let highlightedCount = 0;
          let firstBlockId: string | undefined;
          let firstExcerpt = '';
          for (const cand of candidates) {
            const snapped = snapQuoteToBookText(book, cand, preferredChapterIndex);
            if (!snapped.exactText) continue;
            h.onSaveHighlight(book.id, snapped.exactText, color);
            highlightedCount += 1;
            if (!firstBlockId && snapped.blockId) firstBlockId = snapped.blockId;
            if (!firstExcerpt) firstExcerpt = snapped.exactText;
          }
          // Attach a companion note ONLY when it is a genuine user-requested note (never robotic machine logs)
          if (
            typeof args.note === 'string' &&
            args.note.trim() &&
            !ROBOTIC_META_NOTE_RE.test(args.note.trim())
          ) {
            h.onSaveNote(book.id, args.note.trim(), firstBlockId);
          }
          // Scroll smoothly to the highlighted passage if currently rendered in Reader
          if (firstBlockId && typeof document !== 'undefined') {
            window.setTimeout(() => {
              const el = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(firstBlockId!)}"]`);
              el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 140);
          }
          if (highlightedCount > 0) {
            showHighlight(firstExcerpt);
            receipts.push({
              id: receiptId,
              tool: 'save_note_or_highlight',
              label:
                highlightedCount > 1
                  ? `Highlighted ${highlightedCount} passages inline`
                  : 'Highlighted inline in article',
              detail: firstExcerpt.slice(0, 62),
              bookId: book.id,
            });
          }
        } else if (text) {
          if (ROBOTIC_META_NOTE_RE.test(text)) break;
          const snapped = typeof args.quote === 'string' && args.quote.trim()
            ? snapQuoteToBookText(book, args.quote)
            : { exactText: '', blockId: undefined };
          h.onSaveNote(book.id, text, snapped.blockId);
          receipts.push({
            id: receiptId,
            tool: 'save_note_or_highlight',
            label: 'Saved note',
            detail: `${book.title} · ${text.slice(0, 52)}`,
            bookId: book.id,
          });
        }
        break;
      }

      case 'save_derived_insight': {
        if (!h.onAddDerivedInsight) break;
        const title = String(args.title || '').trim().slice(0, 120);
        const insight = String(args.insight || '').trim().slice(0, 500);
        if (!title || !insight) break;
        const rawKind = String(args.kind || 'connection').toLowerCase() as DerivedInsightKind;
        const kind: DerivedInsightKind = VALID_INSIGHT_KINDS.has(rawKind) ? rawKind : 'connection';
        const rawIds = Array.isArray(args.sourceBookIds) ? args.sourceBookIds : [];
        const matchedBooks: Book[] = [];
        for (const rid of rawIds) {
          const found = resolveBook(h.books, null, rid, rid);
          if (found && !matchedBooks.some((b) => b.id === found.id)) {
            matchedBooks.push(found);
          }
        }
        if (matchedBooks.length === 0 && h.focusBook) {
          matchedBooks.push(h.focusBook);
        }
        const actionableStep =
          typeof args.actionableStep === 'string' && args.actionableStep.trim()
            ? args.actionableStep.trim().slice(0, 340)
            : undefined;
        const theme =
          typeof args.theme === 'string' && args.theme.trim()
            ? args.theme.trim().slice(0, 48)
            : undefined;
        h.onAddDerivedInsight({
          kind,
          theme,
          title,
          insight,
          actionableStep,
          sourceBookIds: matchedBooks.map((b) => b.id),
          sourceBookTitles: matchedBooks.map((b) => b.title),
        });
        receipts.push({
          id: receiptId,
          tool: 'save_derived_insight',
          label: 'Stored insight in Memory',
          detail: title.slice(0, 62),
          tab: 'memory',
        });
        break;
      }

      case 'manage_memory_theme': {
        if (!h.onManageMemoryTheme) break;
        const rawAct = String(args.action || 'review').toLowerCase();
        const action: 'rename' | 'merge' | 'review' | 'delete' =
          rawAct === 'rename' || rawAct === 'merge' || rawAct === 'delete' ? rawAct : 'review';
        const theme = String(args.theme || '').trim().slice(0, 48);
        const targetTheme =
          typeof args.targetTheme === 'string' && args.targetTheme.trim()
            ? args.targetTheme.trim().slice(0, 48)
            : undefined;
        const note =
          typeof args.note === 'string' && args.note.trim() ? args.note.trim().slice(0, 260) : undefined;
        if (!theme) break;
        if ((action === 'rename' || action === 'merge') && !targetTheme) break;
        const summaryLabel = h.onManageMemoryTheme({ action, theme, targetTheme, note });
        if (summaryLabel) {
          receipts.push({
            id: receiptId,
            tool: 'manage_memory_theme',
            label: summaryLabel,
            tab: 'memory',
          });
        }
        break;
      }

      case 'save_memory': {
        const content = String(args.content || '').trim();
        if (!content) break;
        const category: StructuredMemoryCategory = VALID_CATEGORIES.has(
          args.category as StructuredMemoryCategory,
        )
          ? (args.category as StructuredMemoryCategory)
          : 'personal';
        const rawFacet = String(args.facet || '').toLowerCase();
        const profileFacet: PersonalMemoryFacet | undefined =
          rawFacet === 'priority' || rawFacet === 'pattern' || rawFacet === 'working_style'
            ? (rawFacet as PersonalMemoryFacet)
            : undefined;
        const srcBook = args.sourceBookId ? resolveBook(h.books, null, args.sourceBookId) : h.focusBook;
        const quote = typeof args.evidenceQuote === 'string' ? args.evidenceQuote.trim() : '';
        const said = [content, quote].some((x) => isReadersOwnWords(x, h.recentUserText));
        h.onAddMemory({
          category,
          profileFacet,
          origin: said ? 'user_said' : 'system_inferred',
          epistemicStage: category === 'applied' ? 'applied' : 'understood',
          content,
          evidenceQuote: isReadersOwnWords(quote, h.recentUserText) ? quote : undefined,
          sourceBookId: srcBook?.id,
          sourceBookTitle: srcBook?.title,
          confidence: said ? 1.0 : 0.7,
          userConfirmed: said,
        }, said && profileFacet === 'priority' && Array.isArray(args.replaces) ? args.replaces.map(String) : []);
        const facetLabel =
          profileFacet === 'priority'
            ? 'Saved as your goal'
            : profileFacet === 'pattern'
              ? 'Saved reading pattern'
              : profileFacet === 'working_style'
                ? 'Saved preference'
                : 'Saved to memory';
        receipts.push({
          id: receiptId,
          tool: 'save_memory',
          label: facetLabel,
          detail: content.slice(0, 64),
          tab: 'memory',
        });
        break;
      }

      case 'update_or_delete_memory': {
        const memId = String(args.memoryId || '').trim();
        const mem = h.memories.find((m) => m.id === memId);
        if (!mem) break;
        const action = String(args.action || 'update');
        if (action === 'delete') {
          h.onDeleteMemory(mem.id);
          receipts.push({
            id: receiptId,
            tool: 'update_or_delete_memory',
            label: 'Removed from My Memory',
            detail: mem.content.slice(0, 52),
            tab: 'memory',
          });
        } else if (action === 'mark_applied') {
          const note = String(args.appliedNote || args.newContent || '').trim();
          h.onUpdateMemory(mem.id, {
            category: 'applied',
            epistemicStage: 'applied',
            content: note ? `${mem.content} — Applied: ${note}` : mem.content,
            userConfirmed: true,
            userCorrected: true,
          });
          receipts.push({
            id: receiptId,
            tool: 'update_or_delete_memory',
            label: 'Marked as Applied',
            detail: mem.content.slice(0, 52),
            tab: 'memory',
          });
        } else if (typeof args.newContent === 'string' && args.newContent.trim()) {
          h.onUpdateMemory(mem.id, {
            content: args.newContent.trim(),
            userConfirmed: true,
            userCorrected: true,
          });
          receipts.push({
            id: receiptId,
            tool: 'update_or_delete_memory',
            label: 'Updated memory',
            detail: args.newContent.trim().slice(0, 52),
            tab: 'memory',
          });
        }
        break;
      }

      case 'log_reading_progress': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        const minutesRead = typeof args.minutesRead === 'number' && args.minutesRead > 0 ? Math.min(240, Math.round(args.minutesRead)) : undefined;
        const currentPage = typeof args.currentPage === 'number' && args.currentPage >= 0 ? Math.round(args.currentPage) : undefined;
        const progressPct = typeof args.progressPct === 'number' && args.progressPct >= 0 ? Math.min(100, Math.round(args.progressPct)) : undefined;
        h.onLogReadingProgress(book.id, { minutesRead, currentPage, progressPct });
        const parts = [
          minutesRead ? `${minutesRead} min` : '',
          currentPage !== undefined ? `p. ${currentPage}` : '',
          progressPct !== undefined ? `${progressPct}%` : '',
        ].filter(Boolean);
        receipts.push({
          id: receiptId,
          tool: 'log_reading_progress',
          label: `Logged progress · ${parts.join(' · ') || 'updated'}`,
          detail: book.title,
          bookId: book.id,
        });
        break;
      }

      case 'update_preferences': {
        const patch: Parameters<VoiceAgentToolHandlers['onUpdatePreferences']>[0] = {};
        const labels: string[] = [];
        if (typeof args.dailyGoalMinutes === 'number' && args.dailyGoalMinutes >= 5) {
          patch.dailyGoalMinutes = Math.min(h.maxMinutesADay || 120, Math.round(args.dailyGoalMinutes));
          labels.push(`${patch.dailyGoalMinutes}m daily goal`);
          // Whichever way Mempa files it, minutes a day also shape the plan.
          h.onPlanReading?.({ action: 'minutes', minutes: Math.min(h.maxMinutesADay || MAX_SESSION, Math.max(MIN_SESSION, patch.dailyGoalMinutes)) });
        }
        if (typeof args.languageCode === 'string' && VALID_LANGS.has(args.languageCode as SupportedLanguageCode)) {
          patch.languageCode = args.languageCode as SupportedLanguageCode;
          labels.push(`Language ${args.languageCode}`);
        }
        if (args.appTheme === 'daylight' || args.appTheme === 'night' || args.appTheme === 'candlelight') {
          patch.appTheme = args.appTheme === 'daylight' ? 'daylight' : 'candlelight';
          labels.push(patch.appTheme === 'candlelight' ? 'Dark theme' : 'Light paper theme');
        }
        if (typeof args.skipToday === 'boolean') {
          patch.skipToday = args.skipToday;
          labels.push(args.skipToday ? 'Rest day set' : 'Resumed today');
        }
        if (
          args.reminderFrequency === 'daily' ||
          args.reminderFrequency === 'weekdays' ||
          args.reminderFrequency === 'weekly' ||
          args.reminderFrequency === 'off'
        ) {
          patch.reminderFrequency = args.reminderFrequency;
          labels.push(`Check-ins: ${args.reminderFrequency}`);
        }
        const times = Array.isArray(args.reminderTimes) ? tidyTimes(args.reminderTimes) : [];
        if (times.length > 0 && !areTooClose(times)) {
          patch.reminderTimes = times;
          labels.push(`Reading times ${times.join(', ')}`);
        } else if (typeof args.reminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(args.reminderTime)) {
          patch.reminderTime = args.reminderTime;
          labels.push(`Reading time ${args.reminderTime}`);
        }
        if (typeof args.remindersEnabled === 'boolean') {
          patch.remindersEnabled = args.remindersEnabled;
          labels.push(args.remindersEnabled ? 'Daily reading call on' : 'Daily reading call off');
        }
        if (labels.length > 0) {
          h.onUpdatePreferences(patch);
          receipts.push({
            id: receiptId,
            tool: 'update_preferences',
            label: labels.join(' · '),
          });
        }
        break;
      }

      case 'triage_backlog': {
        const decisions = Array.isArray(args.decisions) ? args.decisions : [];
        let applied = 0;
        for (const d of decisions) {
          if (!d || typeof d !== 'object') continue;
          const item = d as { bookId?: unknown; action?: unknown };
          const book = resolveBook(h.books, null, item.bookId);
          if (!book) continue;
          const act = String(item.action || '');
          if (act === 'read_now') {
            h.onSetBookStatus(book.id, 'reading');
            applied += 1;
          } else if (act === 'plan_later') {
            h.onSetBookStatus(book.id, 'planned');
            applied += 1;
          } else if (act === 'waiting') {
            h.onSetBookStatus(book.id, 'to_read');
            applied += 1;
          } else if (act === 'archive') {
            h.onSetBookStatus(book.id, 'archived');
            applied += 1;
          }
        }
        if (applied > 0) {
          receipts.push({
            id: receiptId,
            tool: 'triage_backlog',
            label: `Tidied ${applied} item${applied === 1 ? '' : 's'}`,
            tab: 'library',
          });
        }
        break;
      }
    }
  }

  return receipts;
}
