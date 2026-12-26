import type {
  AppTheme,
  Book,
  CoachPreferences,
  Collection,
  CommitmentCadence,
  NavTab,
  ReadingBookmark,
  ReadingCommitment,
  ReadingStatus,
  StructuredMemoryCategory,
  StructuredMemoryItem,
  SupportedLanguageCode,
  VoiceAgentToolCall,
  VoiceAgentToolReceipt,
} from '../types/mempa';
import { formatCommitmentDate, getActiveCommitmentForBook } from './commitments';

export type VoiceAgentToolHandlers = {
  books: Book[];
  collections: Collection[];
  commitments: ReadingCommitment[];
  memories: StructuredMemoryItem[];
  currentSurface?: string;
  focusBook: Book | null;
  onOpenBook: (bookId: string, autoListen?: boolean) => void;
  onNavigateTab: (tab: NavTab) => void;
  onControlVoiceAgent?: (action: 'sleep' | 'mute' | 'minimize') => void;
  onSplitBookIntoSections?: (bookId: string, numParts: number, minutesPerPart?: number) => number;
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
  onAssignBookCollection: (bookId: string, collectionId: string, remove?: boolean) => void;
  onSaveNote: (bookId: string, text: string) => void;
  onSaveHighlight: (bookId: string, text: string) => void;
  onToggleBookmark: (bookId: string, bookmark: Omit<ReadingBookmark, 'id' | 'createdAt'>) => void;
  onAddMemory: (item: Omit<StructuredMemoryItem, 'id' | 'createdAt' | 'updatedAt'>) => void;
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
  onUpdatePreferences: (patch: {
    dailyGoalMinutes?: number;
    languageCode?: SupportedLanguageCode;
    appTheme?: AppTheme;
    skipToday?: boolean;
    reminderFrequency?: CoachPreferences['reminderFrequency'];
  }) => void;
};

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

const VALID_LANGS = new Set<SupportedLanguageCode>([
  'en-IN',
  'hi-IN',
  'kn-IN',
  'ta-IN',
  'te-IN',
  'bn-IN',
  'mr-IN',
]);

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

/**
 * Executes real structured tool calls returned by the Mempa Voice Agent
 * against live app state and returns transparent, human-readable receipts.
 */
export function executeVoiceAgentTools(
  toolCalls: VoiceAgentToolCall[],
  h: VoiceAgentToolHandlers,
): VoiceAgentToolReceipt[] {
  const receipts: VoiceAgentToolReceipt[] = [];
  // Track collections created mid-batch so a second tool call can reuse them immediately
  const runtimeCollections = [...h.collections];

  for (let i = 0; i < toolCalls.length; i += 1) {
    const call = toolCalls[i];
    const args = call.args || {};
    const receiptId = `rcpt-${Date.now()}-${i}`;

    switch (call.tool) {
      case 'open_book': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        // Never redundantly re-open a book that is already open in Reader, and NEVER auto-start Listen mode (prevents double audio!)
        if (h.currentSurface === 'reader' && h.focusBook?.id === book.id) {
          break;
        }
        h.onOpenBook(book.id, false);
        receipts.push({
          id: receiptId,
          tool: 'open_book',
          label: `Opened “${book.title}”`,
          detail: 'In Reader',
          bookId: book.id,
        });
        break;
      }

      case 'control_voice_agent': {
        const rawAction = String(args.action || 'sleep').toLowerCase();
        const action: 'sleep' | 'mute' | 'minimize' =
          rawAction === 'minimize' ? 'minimize' : rawAction === 'mute' ? 'mute' : 'sleep';
        h.onControlVoiceAgent?.(action);
        receipts.push({
          id: receiptId,
          tool: 'control_voice_agent',
          label:
            action === 'minimize'
              ? 'Minimized Mempa'
              : action === 'mute'
                ? 'Microphone muted'
                : 'Mempa is asleep',
        });
        break;
      }

      case 'split_into_sections': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book || !h.onSplitBookIntoSections) break;
        const numParts = Math.max(2, Math.min(10, Math.round(Number(args.numParts) || 3)));
        const minutesPerPart =
          typeof args.minutesPerPart === 'number' && args.minutesPerPart >= 3
            ? Math.min(60, Math.round(args.minutesPerPart))
            : undefined;
        const createdCount = h.onSplitBookIntoSections(book.id, numParts, minutesPerPart);
        if (args.createCommitment !== false) {
          h.onSaveCommitment(book.id, {
            targetMinutesPerSession: minutesPerPart || Math.max(5, Math.round((book.minutesLeft || 15) / createdCount)),
            cadence: 'daily',
            targetDate: null,
            preferredTimeWindow:
              typeof args.preferredTimeWindow === 'string' && args.preferredTimeWindow.trim()
                ? args.preferredTimeWindow.trim()
                : 'Evening (8:30 PM)',
          });
        }
        receipts.push({
          id: receiptId,
          tool: 'split_into_sections',
          label: `Split into ${createdCount} parts${minutesPerPart ? ` (~${minutesPerPart}m each)` : ''}`,
          detail: book.title,
          bookId: book.id,
        });
        break;
      }

      case 'navigate_to': {
        const rawTab = String(args.tab || '').toLowerCase();
        const validTab: NavTab | null =
          rawTab === 'today' || rawTab === 'library' || rawTab === 'memory' || rawTab === 'talk'
            ? rawTab
            : null;
        if (!validTab) break;
        h.onNavigateTab(validTab);
        const tabLabels: Record<string, string> = {
          today: 'Today',
          library: 'Library',
          memory: 'My Memory',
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
        const mins = Math.max(5, Math.min(60, Number(args.targetMinutesPerSession) || 15));
        const rawCadence = args.cadence === 'flexible' ? 'custom' : args.cadence;
        const cadence: CommitmentCadence = VALID_CADENCES.has(rawCadence as CommitmentCadence)
          ? (rawCadence as CommitmentCadence)
          : 'daily';
        const targetDate =
          typeof args.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.targetDate)
            ? args.targetDate
            : null;
        const preferredTimeWindow =
          typeof args.preferredTimeWindow === 'string' && args.preferredTimeWindow.trim()
            ? args.preferredTimeWindow.trim()
            : 'Evening (8:30 PM)';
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
          label: `Plan set · ${mins}m (${cadence.replace(/_/g, ' ')})`,
          detail: targetDate ? `${book.title} · by ${formatCommitmentDate(targetDate)}` : book.title,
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
            const mins = Math.max(5, Math.min(60, Number(args.targetMinutesPerSession) || 15));
            const targetDate =
              typeof args.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.targetDate)
                ? args.targetDate
                : null;
            h.onSaveCommitment(book.id, {
              targetMinutesPerSession: mins,
              cadence: 'daily',
              targetDate,
              preferredTimeWindow: 'Evening (8:30 PM)',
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
        if (typeof args.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.targetDate)) {
          patch.targetDate = args.targetDate;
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
            label: `Created collection “${col.name}”`,
            tab: 'library',
          });
        }
        break;
      }

      case 'save_note_or_highlight': {
        const book = resolveBook(h.books, h.focusBook, args.bookId, args.title);
        if (!book) break;
        const kind = String(args.kind || 'note');
        const text = String(args.text || args.quote || '').trim();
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
        } else if (kind === 'highlight' && text) {
          h.onSaveHighlight(book.id, text);
          receipts.push({
            id: receiptId,
            tool: 'save_note_or_highlight',
            label: 'Saved highlight',
            detail: text.slice(0, 64),
            bookId: book.id,
          });
        } else if (text) {
          h.onSaveNote(book.id, text);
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

      case 'save_memory': {
        const content = String(args.content || '').trim();
        if (!content) break;
        const category: StructuredMemoryCategory = VALID_CATEGORIES.has(
          args.category as StructuredMemoryCategory,
        )
          ? (args.category as StructuredMemoryCategory)
          : 'personal';
        const srcBook = args.sourceBookId ? resolveBook(h.books, null, args.sourceBookId) : h.focusBook;
        h.onAddMemory({
          category,
          origin: 'user_said',
          epistemicStage: category === 'applied' ? 'applied' : 'understood',
          content,
          evidenceQuote: typeof args.evidenceQuote === 'string' ? args.evidenceQuote : content,
          sourceBookId: srcBook?.id,
          sourceBookTitle: srcBook?.title,
          confidence: 1.0,
          userConfirmed: true,
        });
        receipts.push({
          id: receiptId,
          tool: 'save_memory',
          label: `Saved to My Memory (${category})`,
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
          patch.dailyGoalMinutes = Math.min(120, Math.round(args.dailyGoalMinutes));
          labels.push(`${patch.dailyGoalMinutes}m daily goal`);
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
