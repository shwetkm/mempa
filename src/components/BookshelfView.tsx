import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Headphones,
  Inbox,
  Info,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  MessageSquareText,
  Mic,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AssistantConversation,
  Book,
  BookMetadata,
  Collection,
  ReadingCommitment,
  ReadingGoal,
  ReadingMode,
  ReadingStatus,
  RecallSession,
  SourceType,
  UserMemory,
} from '../types/mempa';
import { getActiveCommitmentForBook } from '../lib/commitments';
import type { ImportSourceTab } from './AddBookDialog';
import { ItemDetailDrawer } from './ItemDetailDrawer';
import {
  getBookCollectionIds,
  getReadingStatus,
  getReadingStatusLabel,
  inferSourceType,
  SOURCE_TYPE_META,
} from '../lib/coach';
import { buildMemoryContextSummary, runBacklogRescue, type BacklogRescueResult } from '../lib/sarvamApi';
import {
  buildCollectionTree,
  flattenCollectionOptions,
  getCollectionBreadcrumb,
  getCollectionPathLabel,
  getDescendantCollectionIds,
  type CollectionTreeNode,
} from '../lib/collections';
import { addTagToList, collectLibraryTags, getAllTagsForBook, removeTagFromList } from '../lib/tags';
import { rankBooksSemantically } from '../lib/semanticSearch';
import { detectIndicScriptClass, LANG_SHORT_NATIVE } from '../lib/indicTypography';
import { OrganicThreadMark } from './BrandMarks';
import {
  MarginTickRuler,
  MempaCompanionStage,
  type CompanionVoiceState,
} from './MempaCompanionVisuals';

type BookshelfViewProps = {
  books: Book[];
  readingCommitments?: ReadingCommitment[];
  recalls: RecallSession[];
  assistantThreads: AssistantConversation[];
  userMemories?: UserMemory[];
  personalizationEnabled?: boolean;
  collections: Collection[];
  selectedCollectionId: string;
  goal: ReadingGoal;
  onOpenCommitment?: (book: Book) => void;
  onOpenBacklogReset?: () => void;
  voiceState?: CompanionVoiceState;
  voiceError?: string | null;
  canRetryVoice?: boolean;
  onStartVoice?: () => void;
  onStopVoice?: () => void;
  onSendVoiceText?: (text: string) => void;
  onInterruptVoice?: () => void;
  onRetryVoice?: () => void;
  onSelectCollection: (collectionId: string) => void;
  onCreateCollection: (
    name: string,
    parentId?: string | null,
    tone?: Book['coverTone'],
    defaultReadingMode?: ReadingMode,
  ) => string;
  onRenameCollection?: (collectionId: string, newName: string) => void;
  onMoveCollection: (collectionId: string, newParentId: string | null) => void;
  onDeleteCollection?: (collectionId: string) => void;
  onOpenTalk?: () => void;
  onMoveBookToCollection: (bookId: string, collectionId: string | null) => void;
  onToggleBookCollection: (bookId: string, collectionId: string) => void;
  onUpdateBookMeta: (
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
  ) => void;
  onUpdateBookTags: (bookId: string, tags: string[]) => void;
  onOpenPersonalize: () => void;
  onOpenOrganize: (onlyUnsorted?: boolean) => void;
  onOpenBook: (bookId: string, autoListen?: boolean) => void;
  onOpenAssistantForBook: (bookId: string) => void;
  onStartRecall: (book: Book) => void;
  onOpenAddBook: (mode?: ImportSourceTab, targetBookId?: string) => void;
  onToggleFinishBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
};

type FormatFilter = 'all' | 'books' | 'articles' | 'papers';
type StatusFilter = 'active' | ReadingStatus;
type LibraryViewMode = 'curated' | 'cards' | 'list';

const TONE_DOT: Record<Book['coverTone'], string> = {
  forest: '#1B4332',
  amber: '#C49A28',
  terracotta: '#B84A39',
  indigo: '#435399',
  plum: '#7D4A73',
};

const TONE_CYCLE: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

const ROW_ACCENT_COLORS = [
  'var(--brand-coral)',
  'var(--brand-periwinkle)',
  'var(--brand-forest)',
];

function formatTimeRemaining(minutesLeft: number): string {
  if (minutesLeft <= 0) return 'Done';
  if (minutesLeft < 60) return `${minutesLeft}m left`;
  const hrs = Math.floor(minutesLeft / 60);
  const rem = minutesLeft % 60;
  return rem >= 10 ? `${hrs}h ${rem}m left` : `~${hrs}h left`;
}

function getProgressSummary(book: Book): string {
  const status = getReadingStatus(book);
  if (status === 'archived') return 'Archived';
  if (status === 'finished') return 'Finished';
  if (status === 'to_read') return `Saved · ${formatTimeRemaining(book.minutesLeft)}`;
  if (book.format === 'physical_book' && book.totalPages) {
    return `p. ${book.currentPage || 0}/${book.totalPages} · ${book.progressPct}%`;
  }
  return `${book.progressPct}%`;
}

function normalizeUrlForDuplicate(raw: string): string {
  try {
    const u = new URL(raw.trim());
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return raw.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
  }
}

export function BookshelfView({
  books,
  readingCommitments = [],
  recalls,
  assistantThreads,
  userMemories = [],
  personalizationEnabled = true,
  collections,
  selectedCollectionId,
  goal,
  onOpenCommitment,
  onOpenBacklogReset,
  voiceState,
  voiceError,
  canRetryVoice,
  onStartVoice,
  onStopVoice,
  onSendVoiceText,
  onInterruptVoice,
  onRetryVoice,
  onSelectCollection,
  onCreateCollection,
  onRenameCollection,
  onMoveCollection,
  onDeleteCollection,
  onOpenTalk,
  onToggleBookCollection,
  onUpdateBookMeta,
  onUpdateBookTags,
  onOpenPersonalize,
  onOpenOrganize,
  onOpenBook,
  onOpenAssistantForBook,
  onStartRecall,
  onOpenAddBook,
  onToggleFinishBook,
  onDeleteBook,
}: BookshelfViewProps) {
  const [viewMode, setViewMode] = useState<LibraryViewMode>('curated');
  const [filter, setFilter] = useState<FormatFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [menuTagDraft, setMenuTagDraft] = useState('');
  const [query, setQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteColId, setConfirmDeleteColId] = useState<string | null>(null);
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renameColDraft, setRenameColDraft] = useState('');
  const [detailBookId, setDetailBookId] = useState<string | null>(null);
  const [libVoiceState, setLibVoiceState] = useState<CompanionVoiceState>('speaking');
  const [libCompanionDraft, setLibCompanionDraft] = useState('');

  // Nested Collections Folder Rail (always visible on desktop)
  const [collapsedColIds, setCollapsedColIds] = useState<Set<string>>(() => new Set());
  const [addingSubCol, setAddingSubCol] = useState(false);
  const [subColName, setSubColName] = useState('');
  const [subColParentId, setSubColParentId] = useState<string>('');
  const [subColMode, setSubColMode] = useState<ReadingMode>(goal.defaultReadingMode || 'remember');

  // Secondary on-demand Backlog Rescue drawer
  const [rescueOpen, setRescueOpen] = useState(false);
  const [rescueMinutes, setRescueMinutes] = useState<number>(15);
  const [rescueLoading, setRescueLoading] = useState(false);
  const [rescueResult, setRescueResult] = useState<BacklogRescueResult | null>(null);
  const [rescueError, setRescueError] = useState('');

  const validColIds = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const activeBooks = useMemo(() => books.filter((b) => !b.archived), [books]);
  const archivedCount = useMemo(() => books.filter((b) => Boolean(b.archived)).length, [books]);

  const statusCounts = useMemo(() => {
    let reading = 0;
    let planned = 0;
    let waiting = 0;
    let finished = 0;
    for (const b of activeBooks) {
      const s = getReadingStatus(b);
      if (s === 'reading') reading += 1;
      else if (s === 'planned') planned += 1;
      else if (s === 'finished') finished += 1;
      else waiting += 1;
    }
    return { reading, planned, waiting, finished };
  }, [activeBooks]);

  const handleSetBookStatus = (book: Book, nextStatus: ReadingStatus) => {
    if (nextStatus === 'archived') {
      onUpdateBookMeta(book.id, { archived: true, planned: false });
    } else if (nextStatus === 'finished') {
      onUpdateBookMeta(book.id, { archived: false, finished: true, planned: false, progressPct: 100 });
    } else if (nextStatus === 'planned') {
      onUpdateBookMeta(book.id, { archived: false, finished: false, planned: true, progressPct: 0, currentPage: 0 });
    } else if (nextStatus === 'to_read') {
      onUpdateBookMeta(book.id, { archived: false, finished: false, planned: false, progressPct: 0, currentPage: 0 });
    } else {
      onUpdateBookMeta(book.id, {
        archived: false,
        finished: false,
        planned: false,
        progressPct: book.progressPct > 0 && book.progressPct < 100 ? book.progressPct : 10,
      });
    }
  };

  const distinctLanguages = useMemo(() => {
    const langs = new Set<string>();
    for (const b of activeBooks) {
      const code = b.sourceLanguage || b.language || 'en-IN';
      langs.add(LANG_SHORT_NATIVE[code] || 'EN');
    }
    return [...langs];
  }, [activeBooks]);

  const unsortedCount = useMemo(
    () =>
      activeBooks.filter((b) => {
        const ids = getBookCollectionIds(b).filter((cid) => validColIds.has(cid));
        return ids.length === 0;
      }).length,
    [activeBooks, validColIds],
  );

  const collectionTree = useMemo(
    () => buildCollectionTree(collections, activeBooks),
    [collections, activeBooks],
  );

  const collectionOptions = useMemo(
    () => flattenCollectionOptions(collections, activeBooks),
    [collections, activeBooks],
  );
  const libraryTags = useMemo(() => collectLibraryTags(activeBooks, recalls), [activeBooks, recalls]);

  const duplicateWebGroups = useMemo(() => {
    const byUrl = new Map<string, Book[]>();
    for (const b of activeBooks) {
      if (!b.sourceUrl) continue;
      const key = normalizeUrlForDuplicate(b.sourceUrl);
      if (key.length < 6) continue;
      const arr = byUrl.get(key) || [];
      arr.push(b);
      byUrl.set(key, arr);
    }
    return [...byUrl.values()].filter((group) => group.length > 1);
  }, [activeBooks]);

  const overlappingTopicNotes = useMemo(() => {
    const byCategory = new Map<string, Book[]>();
    for (const b of activeBooks.filter((x) => !x.finished)) {
      const cat = (b.category || '').trim();
      if (!cat) continue;
      const arr = byCategory.get(cat) || [];
      arr.push(b);
      byCategory.set(cat, arr);
    }
    return [...byCategory.entries()]
      .filter(([, list]) => list.length >= 2)
      .slice(0, 2)
      .map(([cat, list]) => `${list.length} unread/in-progress items overlap in “${cat}”`);
  }, [activeBooks]);

  const activeCollection = useMemo(
    () =>
      selectedCollectionId !== 'all' && selectedCollectionId !== '__unsorted__'
        ? collections.find((c) => c.id === selectedCollectionId) || null
        : null,
    [collections, selectedCollectionId],
  );

  const breadcrumb = useMemo(
    () => (activeCollection ? getCollectionBreadcrumb(collections, activeCollection.id) : []),
    [collections, activeCollection],
  );

  const collectionFilteredBooks = useMemo(() => {
    if (selectedCollectionId === 'all') return books;
    if (selectedCollectionId === '__unsorted__') {
      return books.filter((b) => {
        const ids = getBookCollectionIds(b).filter((cid) => validColIds.has(cid));
        return ids.length === 0;
      });
    }
    const allowed = getDescendantCollectionIds(collections, selectedCollectionId);
    return books.filter((b) => getBookCollectionIds(b).some((cid) => allowed.has(cid)));
  }, [books, collections, selectedCollectionId, validColIds]);

  const semanticScores = useMemo(
    () => (query.trim().length >= 3 ? rankBooksSemantically(query, collectionFilteredBooks, recalls, 0.16) : new Map<string, number>()),
    [query, collectionFilteredBooks, recalls],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = collectionFilteredBooks.filter((book) => {
      const st = inferSourceType(book);
      const status = getReadingStatus(book);

      const isArticle = st === 'article_essay';
      const isPaperOrPdf =
        st === 'research_paper' ||
        st === 'textbook_pdf' ||
        book.format === 'pdf' ||
        Boolean(book.pdfStorageKey) ||
        book.format === 'scanned_page';
      const isBook = !isArticle && !isPaperOrPdf;

      if (filter === 'books' && !isBook) return false;
      if (filter === 'articles' && !isArticle) return false;
      if (filter === 'papers' && !isPaperOrPdf) return false;

      if (statusFilter === 'active' && status === 'archived') return false;
      if (statusFilter !== 'active' && status !== statusFilter) return false;

      const bookRecalls = recalls.filter((r) => r.bookId === book.id);
      const allBookTags = getAllTagsForBook(book, bookRecalls);
      if (selectedTag && !allBookTags.includes(selectedTag)) return false;

      if (!q) return true;

      const colPaths = getBookCollectionIds(book)
        .map((cid) => getCollectionPathLabel(collections, cid))
        .join(' ');
      const notesText = book.notes
        .filter((n) => !n.deleted)
        .map((n) => n.text)
        .join(' ');
      const highlightsText = book.highlights.join(' ');
      const takeawaysText = bookRecalls.map((r) => `${r.memoryCrystal} ${r.transcript}`).join(' ');
      const haystack = `${book.title} ${book.author} ${book.sourceUrl || ''} ${book.category} ${book.chapterTitle} ${colPaths} ${SOURCE_TYPE_META[st].label} ${allBookTags.join(' ')} ${notesText} ${highlightsText} ${takeawaysText}`.toLowerCase();
      return haystack.includes(q) || semanticScores.has(book.id);
    });
    if (!q) return matched;
    return [...matched].sort((a, b) => (semanticScores.get(b.id) || 0) - (semanticScores.get(a.id) || 0));
  }, [collectionFilteredBooks, collections, filter, statusFilter, query, recalls, selectedTag, semanticScores]);

  // Curated Cluster split: top 3 active/recent items in the featured cluster, rest in hairline 2-col editorial list
  const curatedSplit = useMemo(() => {
    const featured = filtered.slice(0, Math.min(3, filtered.length));
    const rest = filtered.slice(featured.length);
    const featuredLangs = [
      ...new Set(
        featured.map((b) => LANG_SHORT_NATIVE[b.sourceLanguage || b.language || 'en-IN'] || 'EN'),
      ),
    ];
    const restLangs = [
      ...new Set(
        rest.map((b) => LANG_SHORT_NATIVE[b.sourceLanguage || b.language || 'en-IN'] || 'EN'),
      ),
    ];
    const clusterTitle = activeCollection
      ? activeCollection.name
      : featured[0]?.category || 'Active Reading Cluster';
    const bridgeCopy =
      featured.length >= 2
        ? `Your notes and chapters across ${featured[0].title} and ${featured[1].title} share recurring ideas — open Assistant to trace the thread across languages.`
        : featured[0]
          ? `${featured[0].title} is ready for deeper reading, multilingual explanations, or a quick recall check.`
          : '';
    return { featured, rest, featuredLangs, restLangs, clusterTitle, bridgeCopy };
  }, [filtered, activeCollection]);

  const blockedParentIds = useMemo(
    () => (activeCollection ? getDescendantCollectionIds(collections, activeCollection.id) : new Set<string>()),
    [collections, activeCollection],
  );

  const toggleColExpand = (colId: string) => {
    setCollapsedColIds((prev) => {
      const next = new Set(prev);
      if (next.has(colId)) next.delete(colId);
      else next.add(colId);
      return next;
    });
  };

  const handleCreateNestedCol = () => {
    const cleaned = subColName.trim();
    if (!cleaned) return;
    const tone = TONE_CYCLE[collections.length % TONE_CYCLE.length];
    const parentId = subColParentId || null;
    const createdId = onCreateCollection(cleaned, parentId, tone, subColMode);
    setSubColName('');
    setAddingSubCol(false);
    if (createdId) onSelectCollection(createdId);
  };

  const handleRunBacklogRescue = async (mins = rescueMinutes) => {
    setRescueMinutes(mins);
    setRescueOpen(true);
    setRescueLoading(true);
    setRescueError('');
    try {
      const pool = collectionFilteredBooks.filter((b) => !b.archived);
      const res = await runBacklogRescue({
        books: pool.length > 0 ? pool : activeBooks,
        availableMinutes: mins,
        dailyGoalMinutes: goal.dailyGoalMinutes,
        targetBooks: goal.targetBooks,
        memoryContext: personalizationEnabled ? buildMemoryContextSummary(userMemories) : '',
      });
      setRescueResult(res);
    } catch (err) {
      setRescueError(err instanceof Error ? err.message : 'Could not analyze your library right now.');
    } finally {
      setRescueLoading(false);
    }
  };

  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const detailBook = detailBookId ? bookById.get(detailBookId) || null : null;

  const renderItemActionMenu = (book: Book) => {
    const colIds = getBookCollectionIds(book).filter((cid) => validColIds.has(cid));
    const currentStatus = getReadingStatus(book);
    return (
      <div className="reader-popover reader-popover-right" role="menu" style={{ minInlineSize: '238px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0.15rem 0.25rem' }}>
          <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
            Reading State
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.2rem' }}>
            {(
              [
                ['reading', 'Reading Now'],
                ['planned', 'Planned'],
                ['to_read', 'Waiting'],
                ['finished', 'Completed'],
              ] as const
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${currentStatus === st ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontSize: '0.69rem', padding: '0.14rem 0.42rem' }}
                onClick={() => {
                  handleSetBookStatus(book, st);
                  setOpenMenuId(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ borderBlockStart: '1px solid var(--border-hairline)', marginBlock: '0.15rem' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0.15rem 0.25rem' }}>
          <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
            Collections (multi-select)
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem', maxBlockSize: '125px', overflowY: 'auto' }}>
            {collectionOptions.map((opt) => {
              const active = colIds.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ justifyContent: 'flex-start', fontSize: '0.73rem', padding: '0.2rem 0.45rem' }}
                  onClick={() => onToggleBookCollection(book.id, opt.id)}
                >
                  {active ? '✓ ' : '+ '}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0.15rem 0.25rem' }}>
          <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
            Tags
          </span>
          {(book.tags || []).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.22rem' }}>
              {(book.tags || []).map((t) => (
                <span key={t} className="pill pill-sage" style={{ fontSize: '0.65rem', padding: '0.06rem 0.35rem', gap: '0.18rem' }}>
                  #{t}
                  <button
                    type="button"
                    aria-label={`Remove tag ${t}`}
                    onClick={() => onUpdateBookTags(book.id, removeTagFromList(book.tags, t))}
                    style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', display: 'inline-flex' }}
                  >
                    <X size={9} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: '0.25rem' }}>
            <input
              type="text"
              placeholder="Add #tag…"
              value={menuTagDraft}
              onChange={(e) => setMenuTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && menuTagDraft.trim()) {
                  e.preventDefault();
                  onUpdateBookTags(book.id, addTagToList(book.tags, menuTagDraft));
                  setMenuTagDraft('');
                }
              }}
              style={{ flex: 1, minInlineSize: 0, padding: '0.24rem 0.42rem', borderRadius: '6px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', color: 'var(--ink-primary)', fontSize: '0.73rem' }}
            />
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '0.2rem 0.45rem', fontSize: '0.7rem' }}
              onClick={() => {
                if (!menuTagDraft.trim()) return;
                onUpdateBookTags(book.id, addTagToList(book.tags, menuTagDraft));
                setMenuTagDraft('');
              }}
            >
              Add
            </button>
          </div>
        </div>

        <div style={{ borderBlockStart: '1px solid var(--border-hairline)', marginBlock: '0.15rem' }} />

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ justifyContent: 'flex-start' }}
          onClick={() => {
            setOpenMenuId(null);
            setDetailBookId(book.id);
          }}
        >
          <Info size={13} /> Details &amp; Notes
        </button>
        {onOpenCommitment && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ justifyContent: 'flex-start', color: 'var(--brand-coral)' }}
            onClick={() => {
              setOpenMenuId(null);
              onOpenCommitment(book);
            }}
          >
            <Clock size={13} /> {getActiveCommitmentForBook(readingCommitments, book.id) ? 'Manage commitment' : 'Commit to finish'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ justifyContent: 'flex-start' }}
          onClick={() => {
            setOpenMenuId(null);
            onOpenAssistantForBook(book.id);
          }}
        >
          <MessageSquareText size={13} /> Discuss in Assistant
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ justifyContent: 'flex-start' }}
          onClick={() => {
            setOpenMenuId(null);
            onOpenBook(book.id, true);
          }}
        >
          <Headphones size={13} /> Listen Aloud
        </button>
        {book.readingMode !== 'leisure' && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              setOpenMenuId(null);
              onStartRecall(book);
            }}
          >
            <Mic size={13} /> Quick Recall
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ justifyContent: 'flex-start' }}
          onClick={() => {
            setOpenMenuId(null);
            onToggleFinishBook(book.id);
          }}
        >
          <CheckCircle2 size={13} /> {book.finished ? 'Mark Reading' : 'Mark Finished'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ justifyContent: 'flex-start' }}
          onClick={() => {
            setOpenMenuId(null);
            onUpdateBookMeta(book.id, { archived: !book.archived });
          }}
        >
          {book.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
          {book.archived ? 'Unarchive' : 'Archive'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ justifyContent: 'flex-start' }}
          onClick={() => {
            setOpenMenuId(null);
            onOpenAddBook('pdf', book.id);
          }}
        >
          <Plus size={13} /> {book.format === 'physical_book' ? 'Scan Page Into Book' : 'Add Chapter'}
        </button>

        <div style={{ borderBlockStart: '1px solid var(--border-hairline)', marginBlock: '0.15rem' }} />

        {confirmDeleteId === book.id ? (
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'var(--brand-coral)', color: '#fff', borderColor: 'var(--brand-coral)' }}
            onClick={() => {
              onDeleteBook(book.id);
              setOpenMenuId(null);
              setConfirmDeleteId(null);
            }}
          >
            Confirm Remove
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ justifyContent: 'flex-start', color: 'var(--brand-coral)' }}
            onClick={() => setConfirmDeleteId(book.id)}
          >
            <Trash2 size={13} /> Remove Item
          </button>
        )}
      </div>
    );
  };

  const renderCollectionTreeNode = (node: CollectionTreeNode) => {
    const { collection, depth, totalCount, children } = node;
    const isActive = selectedCollectionId === collection.id;
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedColIds.has(collection.id);
    const isRenaming = renamingColId === collection.id;

    return (
      <div key={collection.id}>
        <div
          className="rail-col-row"
          style={{ paddingInlineStart: `${depth * 13}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              className="rail-tree-caret"
              aria-label={isCollapsed ? `Expand ${collection.name}` : `Collapse ${collection.name}`}
              onClick={() => toggleColExpand(collection.id)}
            >
              {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            </button>
          ) : (
            <span style={{ inlineSize: '16px', flexShrink: 0 }} />
          )}

          {isRenaming ? (
            <input
              type="text"
              autoFocus
              value={renameColDraft}
              onChange={(e) => setRenameColDraft(e.target.value)}
              onBlur={() => {
                if (renameColDraft.trim() && onRenameCollection) {
                  onRenameCollection(collection.id, renameColDraft.trim());
                }
                setRenamingColId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && renameColDraft.trim() && onRenameCollection) {
                  onRenameCollection(collection.id, renameColDraft.trim());
                  setRenamingColId(null);
                }
                if (e.key === 'Escape') setRenamingColId(null);
              }}
              aria-label={`Rename ${collection.name}`}
              className="rail-creator-input"
              style={{ flex: 1, minInlineSize: 0 }}
            />
          ) : (
            <button
              type="button"
              className={`rail-col-btn ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectCollection(collection.id)}
            >
              <span className="rail-col-dot" style={{ background: TONE_DOT[collection.tone] }} aria-hidden="true" />
              <span className="rail-col-name">{collection.name}</span>
              <span className="rail-col-count">{totalCount}</span>
            </button>
          )}

          {!isRenaming && (
            confirmDeleteColId === collection.id ? (
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'var(--brand-coral)', color: '#fff', borderColor: 'var(--brand-coral)', padding: '0.12rem 0.36rem', fontSize: '0.66rem', flexShrink: 0 }}
                onClick={() => {
                  onDeleteCollection?.(collection.id);
                  setConfirmDeleteColId(null);
                }}
              >
                Remove
              </button>
            ) : (
              <div className="rail-col-hover-actions">
                {onRenameCollection && (
                  <button
                    type="button"
                    className="rail-col-mini-btn"
                    title={`Rename ${collection.name}`}
                    aria-label={`Rename ${collection.name}`}
                    onClick={() => {
                      setRenamingColId(collection.id);
                      setRenameColDraft(collection.name);
                    }}
                  >
                    <Pencil size={11} />
                  </button>
                )}
                <button
                  type="button"
                  className="rail-col-mini-btn"
                  title={`Add sub-collection inside ${collection.name}`}
                  aria-label={`Add sub-collection inside ${collection.name}`}
                  onClick={() => {
                    setSubColParentId(collection.id);
                    setSubColName('');
                    setAddingSubCol(true);
                  }}
                >
                  <Plus size={11} />
                </button>
                {onDeleteCollection && (
                  <button
                    type="button"
                    className="rail-col-mini-btn"
                    title={`Remove ${collection.name}`}
                    aria-label={`Remove ${collection.name}`}
                    onClick={() => setConfirmDeleteColId(collection.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            )
          )}
        </div>
        {hasChildren && !isCollapsed && children.map((child) => renderCollectionTreeNode(child))}
      </div>
    );
  };

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBlockEnd: '5rem' }}>
      {/* Editorial Masthead + 4-State Reading Overview + Add Content (Primary Stitch Library.html) */}
      <section className="library-masthead" style={{ paddingBlockEnd: '1.15rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', maxInlineSize: '560px' }}>
          <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
            PERSONAL COLLECTION · {distinctLanguages.length} {distinctLanguages.length === 1 ? 'LANGUAGE' : 'LANGUAGES'}
          </span>
          <h1 className="today-display-h1" style={{ fontFamily: 'var(--font-serif)', fontWeight: 600 }}>
            Your Reading Library
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
            Everything you have saved — organized by collections and what you are committed to finish.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.85rem' }}>
          <div className="library-status-overview" aria-label="Reading status overview">
            <div className="library-status-stat">
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Reading Now</span>
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', fontWeight: 600 }}>{statusCounts.reading}</span>
            </div>
            <span className="library-status-divider" aria-hidden="true" />
            <div className="library-status-stat">
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Planned</span>
              <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', fontWeight: 600 }}>{statusCounts.planned}</span>
            </div>
            <span className="library-status-divider" aria-hidden="true" />
            <div className="library-status-stat">
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Waiting</span>
              <span className="font-mono-sm" style={{ color: 'var(--ink-primary)', fontWeight: 600 }}>{statusCounts.waiting}</span>
            </div>
            <span className="library-status-divider" aria-hidden="true" />
            <div className="library-status-stat">
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Completed</span>
              <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>{statusCounts.finished}</span>
            </div>
          </div>

          <button type="button" className="btn btn-primary" onClick={() => onOpenAddBook('physical')}>
            <Plus size={15} /> Add Content
          </button>
        </div>
      </section>

      {/* Deep Forest-Ink Mempa Library Companion Band (Primary Stitch Library.html) */}
      <MempaCompanionStage
        kicker="MEMPA · LIBRARY COMPANION"
        quote={
          unsortedCount > 0
            ? `You have ${unsortedCount} uncategorised ${unsortedCount === 1 ? 'item' : 'items'} in your shelf. Want me to help group them into collections or pick one quiet read?`
            : `Your library has ${statusCounts.reading} in progress and ${statusCounts.waiting} waiting. Less collecting, more reading — want help choosing what deserves focus next?`
        }
        rememberedMeta={`${collections.length} COLLECTIONS · ${activeBooks.length} ACTIVE ITEMS · ${archivedCount} ARCHIVED`}
        voiceState={voiceState && voiceState !== 'idle' ? voiceState : libVoiceState}
        onVoiceStateChange={setLibVoiceState}
        errorMsg={voiceError}
        canRetry={canRetryVoice}
        onRetry={onRetryVoice}
        quickActions={
          <>
            {unsortedCount > 0 && (
              <button
                type="button"
                className="mempa-stage-chip primary"
                onClick={() => onOpenOrganize(true)}
              >
                <Wand2 size={13} /> Sort Uncategorised ({unsortedCount})
              </button>
            )}
            <button
              type="button"
              className="mempa-stage-chip"
              onClick={() => (onOpenBacklogReset ? onOpenBacklogReset() : void handleRunBacklogRescue(rescueMinutes))}
            >
              <Compass size={13} /> Backlog Reset
            </button>
            {onOpenTalk && (
              <button type="button" className="mempa-stage-chip" onClick={onOpenTalk}>
                Talk to Mempa
              </button>
            )}
          </>
        }
        draft={libCompanionDraft}
        onDraftChange={setLibCompanionDraft}
        onSubmitDraft={() => {
          const text = libCompanionDraft.trim();
          if (!text) return;
          setLibCompanionDraft('');
          if (onSendVoiceText) {
            onSendVoiceText(text);
          } else {
            setQuery(text);
          }
        }}
        onStartSpeak={() => {
          if (voiceState === 'listening' && onStopVoice) {
            onStopVoice();
          } else if ((voiceState === 'thinking' || voiceState === 'speaking') && onInterruptVoice) {
            onInterruptVoice();
          } else if (onStartVoice) {
            onStartVoice();
          } else {
            setLibVoiceState((s) => (s === 'listening' ? 'thinking' : 'listening'));
          }
        }}
        onInterrupt={() => {
          if (onInterruptVoice) onInterruptVoice();
          setLibVoiceState('idle');
        }}
        placeholder="Ask Mempa to find or organize something in your library…"
      />

      {/* 2-Column Workspace: Always-Visible Nested Collections Sidebar (Left) + Main Reading Shelf (Right) */}
      <div className="library-v2-workspace">
        {/* LEFT: ALWAYS-VISIBLE NESTED COLLECTIONS SIDEBAR */}
        <aside className="library-collections-sidebar" aria-label="Nested collections">
          <div className="rail-section-header">
            <span className="rail-section-label">Collections</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.15rem' }}>
              <button
                type="button"
                className="rail-col-mini-btn"
                title="Add collection"
                aria-label="Add collection"
                onClick={() => {
                  setAddingSubCol((v) => {
                    const next = !v;
                    if (next) {
                      setSubColName('');
                      setSubColParentId(activeCollection ? activeCollection.id : '');
                      setSubColMode(activeCollection?.defaultReadingMode || goal.defaultReadingMode || 'remember');
                    }
                    return next;
                  });
                }}
              >
                <FolderPlus size={14} />
              </button>
              <button
                type="button"
                className="rail-col-mini-btn"
                title="Personalize collections"
                aria-label="Personalize collections"
                onClick={onOpenPersonalize}
              >
                <OrganicThreadMark state="connected" size="sm" />
              </button>
            </div>
          </div>

          {addingSubCol && (
            <div className="rail-creator-box">
              <input
                type="text"
                autoFocus
                placeholder="Collection name…"
                value={subColName}
                onChange={(e) => setSubColName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateNestedCol();
                  if (e.key === 'Escape') setAddingSubCol(false);
                }}
                className="rail-creator-input"
              />
              <select
                aria-label="Nest inside parent collection"
                value={subColParentId}
                onChange={(e) => setSubColParentId(e.target.value)}
                className="rail-creator-select"
              >
                <option value="">Top-level collection</option>
                {collectionOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    Inside: {opt.label}
                  </option>
                ))}
              </select>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.3rem' }}>
                <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: '0.72rem', padding: '0.16rem 0.45rem' }} onClick={() => setAddingSubCol(false)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary btn-sm" style={{ fontSize: '0.72rem', padding: '0.16rem 0.52rem' }} disabled={!subColName.trim()} onClick={handleCreateNestedCol}>
                  Create
                </button>
              </div>
            </div>
          )}

          <div className="rail-collections-list">
            <button
              type="button"
              className={`rail-col-btn ${selectedCollectionId === 'all' ? 'active' : ''}`}
              onClick={() => onSelectCollection('all')}
            >
              <FolderOpen size={13} aria-hidden="true" style={{ opacity: 0.72 }} />
              <span className="rail-col-name">All saved reading</span>
              <span className="rail-col-count">{activeBooks.length}</span>
            </button>

            <button
              type="button"
              className={`rail-col-btn ${selectedCollectionId === '__unsorted__' ? 'active' : ''}`}
              onClick={() => onSelectCollection('__unsorted__')}
            >
              <Inbox size={13} aria-hidden="true" style={{ opacity: 0.72 }} />
              <span className="rail-col-name">Uncategorised</span>
              <span className="rail-col-count">{unsortedCount}</span>
            </button>

            {collectionTree.map((node) => renderCollectionTreeNode(node))}
          </div>

          {activeCollection && (
            <div style={{ borderBlockStart: '1px solid var(--border-hairline)', paddingBlockStart: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                Move “{activeCollection.name}” under:
              </span>
              <select
                aria-label={`Change parent collection for ${activeCollection.name}`}
                value={activeCollection.parentId && validColIds.has(activeCollection.parentId) ? activeCollection.parentId : ''}
                onChange={(e) => onMoveCollection(activeCollection.id, e.target.value || null)}
                className="rail-creator-select"
              >
                <option value="">Top-level</option>
                {collectionOptions
                  .filter((opt) => !blockedParentIds.has(opt.id))
                  .map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </aside>

        {/* RIGHT: MAIN SHELF — Breadcrumbs + Separate Reading States + Format Filters + Search + Items */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem', minInlineSize: 0 }}>
          {/* Collection Breadcrumb + Multilingual Search */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
            <nav aria-label="Collection breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', flexWrap: 'wrap', fontSize: '0.84rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '0.18rem 0.45rem', fontWeight: selectedCollectionId === 'all' ? 700 : 500, color: selectedCollectionId === 'all' ? 'var(--brand-forest)' : 'var(--ink-secondary)' }}
                onClick={() => onSelectCollection('all')}
              >
                Library
              </button>
              {selectedCollectionId === '__unsorted__' && (
                <>
                  <ChevronRight size={13} color="var(--ink-muted)" />
                  <span style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>Uncategorised</span>
                </>
              )}
              {breadcrumb.map((crumb) => (
                <span key={crumb.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                  <ChevronRight size={13} color="var(--ink-muted)" />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '0.18rem 0.4rem', fontWeight: 600, color: 'var(--ink-primary)' }}
                    onClick={() => onSelectCollection(crumb.id)}
                  >
                    <span className="rail-col-dot" style={{ background: TONE_DOT[crumb.tone] }} />
                    {crumb.name}
                  </button>
                </span>
              ))}
            </nav>

            <div className="library-search-box" style={{ flex: '0 1 290px' }}>
              <Search size={15} className="library-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="library-search-input"
                placeholder="Search titles, authors, notes…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search library titles, authors, topics, and notes"
              />
            </div>
          </div>

          {/* Reading Status Filter Strip (Strictly Separate from Collections!) */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem' }} role="group" aria-label="Filter by reading status">
            {(
              [
                ['active', `All active (${activeBooks.length})`],
                ['reading', `Reading Now (${statusCounts.reading})`],
                ['planned', `Planned (${statusCounts.planned})`],
                ['to_read', `Waiting (${statusCounts.waiting})`],
                ['finished', `Completed (${statusCounts.finished})`],
                ['archived', `Archived (${archivedCount})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={statusFilter === id}
                className={`btn btn-sm ${statusFilter === id ? 'btn-primary' : ''}`}
                style={{ fontSize: '0.76rem', borderRadius: '999px', padding: '0.24rem 0.72rem' }}
                onClick={() => setStatusFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Underline Format Tabs + Secondary Actions & View Switcher */}
          <div className="library-controls-bar">
            <div className="underline-tabs" role="tablist" aria-label="Filter by format">
              {(
                [
                  ['all', 'All works'],
                  ['books', 'Books'],
                  ['articles', 'Articles'],
                  ['papers', 'Papers & PDFs'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={filter === id}
                  className={`underline-tab ${filter === id ? 'active' : ''}`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', paddingBlockEnd: '0.45rem' }}>
              {activeBooks.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onOpenOrganize(selectedCollectionId === '__unsorted__' || unsortedCount > 0)}
                >
                  <Wand2 size={13} /> Smart Organize
                </button>
              )}

              <div
                style={{
                  display: 'inline-flex',
                  padding: '0.15rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-low)',
                  border: '1px solid var(--border-hairline)',
                  gap: '0.1rem',
                }}
                role="group"
                aria-label="Library view mode"
              >
                <button
                  type="button"
                  className={`today-script-btn ${viewMode === 'curated' ? 'active' : ''}`}
                  onClick={() => setViewMode('curated')}
                  title="Curated cluster view"
                  aria-label="Curated cluster view"
                >
                  <Layers size={13} />
                </button>
                <button
                  type="button"
                  className={`today-script-btn ${viewMode === 'cards' ? 'active' : ''}`}
                  onClick={() => setViewMode('cards')}
                  title="Card grid view"
                  aria-label="Card grid view"
                >
                  <LayoutGrid size={13} />
                </button>
                <button
                  type="button"
                  className={`today-script-btn ${viewMode === 'list' ? 'active' : ''}`}
                  onClick={() => setViewMode('list')}
                  title="Compact list view"
                  aria-label="Compact list view"
                >
                  <List size={13} />
                </button>
              </div>
            </div>
          </div>

      {/* On-Demand Backlog Rescue Drawer */}
      {rescueOpen && (
        <section
          className="ai-moment-periwinkle"
          aria-label="Backlog rescue recommendations"
          style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <OrganicThreadMark state={rescueLoading ? 'thinking' : 'connected'} size="sm" />
              <strong style={{ fontSize: '0.84rem', color: 'var(--brand-periwinkle)' }}>
                Decide what to read next
              </strong>
              <span style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)' }}>Time available:</span>
              {[5, 15, 30].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${rescueMinutes === m ? 'btn-primary' : ''}`}
                  style={{ padding: '0.14rem 0.48rem', fontSize: '0.72rem' }}
                  onClick={() => void handleRunBacklogRescue(m)}
                >
                  {m === 30 ? '30m+' : `${m}m`}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRescueOpen(false)} aria-label="Close Backlog Rescue">
              <X size={14} />
            </button>
          </div>

          {rescueLoading && (
            <div style={{ fontSize: '0.82rem', color: 'var(--brand-periwinkle)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Loader2 size={14} className="spin" /> Reviewing reading time, overlap, and relevance…
            </div>
          )}

          {rescueError && <div style={{ fontSize: '0.78rem', color: 'var(--brand-coral)' }}>{rescueError}</div>}

          {!rescueLoading && rescueResult && (
            <>
              <div style={{ fontSize: '0.84rem', color: 'var(--ink-primary)', fontWeight: 500 }}>
                {rescueResult.summary}
              </div>
              {rescueResult.picks.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
                  {rescueResult.picks.map((pick) => {
                    const item = bookById.get(pick.bookId);
                    if (!item) return null;
                    return (
                      <div
                        key={pick.bookId}
                        style={{
                          padding: '0.75rem 0.9rem',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border-hairline)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.35rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                          <span className="pill pill-sage" style={{ fontSize: '0.66rem', padding: '0.08rem 0.42rem' }}>
                            {pick.fitTag}
                          </span>
                          <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                            {SOURCE_TYPE_META[inferSourceType(item)].shortLabel}
                          </span>
                        </div>
                        <strong className={detectIndicScriptClass(item.title)} style={{ fontSize: '0.94rem', color: 'var(--ink-primary)' }}>
                          {item.title}
                        </strong>
                        <span style={{ fontSize: '0.77rem', color: 'var(--ink-secondary)', lineHeight: 1.45 }}>{pick.reason}</span>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ alignSelf: 'flex-start', marginBlockStart: '0.15rem' }}
                          onClick={() => onOpenBook(item.id)}
                        >
                          <BookOpen size={12} /> Open Now
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {(duplicateWebGroups.length > 0 || overlappingTopicNotes.length > 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingTop: '0.45rem', borderBlockStart: '1px solid var(--border-hairline)', fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
              {overlappingTopicNotes.map((note, idx) => (
                <div key={idx}>• Topic overlap: {note}</div>
              ))}
              {duplicateWebGroups.map((group) => (
                <div key={group[0].id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: 'var(--brand-coral)' }}>
                    <AlertTriangle size={12} /> Duplicate link saved: <strong>{group[0].title}</strong> ({group.length} copies) — review before removing
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ fontSize: '0.7rem', padding: '0.16rem 0.48rem' }}
                    onClick={() => setDetailBookId(group[group.length - 1].id)}
                  >
                    Inspect Copy
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Lightweight Topic Tag Filter Bar */}
      {libraryTags.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginBlockStart: '-0.6rem', fontSize: '0.74rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
            <Tag size={12} /> Topics:
          </span>
          {selectedTag && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0.14rem 0.45rem', fontSize: '0.71rem', borderRadius: '999px' }}
              onClick={() => setSelectedTag(null)}
            >
              Clear <X size={11} />
            </button>
          )}
          {libraryTags.slice(0, 10).map(({ tag, count }) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                style={{
                  padding: '0.14rem 0.5rem',
                  fontSize: '0.71rem',
                  borderRadius: '999px',
                  border: active ? '1px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
                }}
                onClick={() => setSelectedTag(active ? null : tag)}
              >
                #{tag} <span style={{ opacity: 0.7 }}>{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* MAIN CONTENT: Empty State | Curated Editorial View (default) | Grid View | List View */}
      {filtered.length === 0 ? (
        <div className="library-cluster-card" style={{ textAlign: 'center', alignItems: 'center', padding: '2.5rem' }}>
          <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: '0.92rem' }}>
            {statusFilter === 'archived'
              ? 'No archived items.'
              : activeCollection
                ? `No items in “${activeCollection.name}” match these filters.`
                : 'No items match your current filter.'}
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('physical')}>
              <Plus size={14} /> Add a Book
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onOpenAddBook('url')}>
              <Globe size={13} /> Paste a Link
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onOpenAddBook('pdf')}>
              <FileText size={13} /> Upload a File
            </button>
          </div>
        </div>
      ) : viewMode === 'curated' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          {/* Cluster 1: Featured Thematic Cluster (warm surface-low + staggered covers + SomethingConnects margin) */}
          <section className="library-cluster-card">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <span className="ai-dot ai-dot-coral" style={{ inlineSize: '11px', blockSize: '11px' }} aria-hidden="true" />
                <h2 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
                  {curatedSplit.clusterTitle}
                </h2>
              </div>
              <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                {curatedSplit.featuredLangs.join(' · ')}
              </span>
            </div>

            <div className="library-cluster-grid">
              <div className="library-staggered-covers">
                {curatedSplit.featured.map((book, idx) => {
                  const langNative = LANG_SHORT_NATIVE[book.sourceLanguage || book.language || 'en-IN'] || 'EN';
                  const langScriptClass = detectIndicScriptClass(langNative);
                  const titleScriptClass = detectIndicScriptClass(book.title);
                  const menuOpen = openMenuId === book.id;
                  return (
                    <div
                      key={book.id}
                      className={`library-cover-item ${idx === 1 ? 'stagger-mid' : ''}`}
                    >
                      <button
                        type="button"
                        className={`library-cover-btn cover-${book.coverTone}`}
                        onClick={() => onOpenBook(book.id)}
                        aria-label={`Open ${book.title}`}
                      >
                        {book.coverImage ? (
                          <img src={book.coverImage} alt={book.title} />
                        ) : (
                          <div className="today-tactile-cover-plate">
                            <span style={{ fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.08em', opacity: 0.82, fontWeight: 600 }}>
                              {SOURCE_TYPE_META[inferSourceType(book)].shortLabel}
                            </span>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                              <span
                                className={titleScriptClass}
                                style={{
                                  fontFamily: 'var(--font-serif)',
                                  fontSize: '0.86rem',
                                  lineHeight: 1.25,
                                  fontWeight: 500,
                                  display: '-webkit-box',
                                  WebkitLineClamp: 3,
                                  WebkitBoxOrient: 'vertical',
                                  overflow: 'hidden',
                                }}
                              >
                                {book.title}
                              </span>
                              <span style={{ fontSize: '0.64rem', opacity: 0.78 }}>{book.author}</span>
                            </div>
                          </div>
                        )}
                      </button>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.12rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.25rem' }}>
                          <span className={langScriptClass || 'font-mono-sm'} style={{ color: 'var(--brand-forest)', fontWeight: 500, fontSize: '0.72rem' }}>
                            {langNative}
                          </span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.1rem 0.22rem' }}
                            aria-label={`More actions for ${book.title}`}
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setOpenMenuId(menuOpen ? null : book.id);
                            }}
                          >
                            <MoreHorizontal size={14} />
                          </button>
                        </div>

                        <button
                          type="button"
                          className={titleScriptClass}
                          onClick={() => onOpenBook(book.id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            textAlign: 'left',
                            fontSize: '0.92rem',
                            fontWeight: 600,
                            color: 'var(--ink-primary)',
                            lineHeight: 1.32,
                          }}
                        >
                          {book.title}
                        </button>

                        <span style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                          {book.author} · {getProgressSummary(book)}
                        </span>
                      </div>

                      {menuOpen && renderItemActionMenu(book)}
                    </div>
                  );
                })}
              </div>

              <div className="library-cluster-aside">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <OrganicThreadMark state="connected" size="sm" />
                  <span style={{ fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--brand-periwinkle)' }}>
                    Something connects
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.56, color: 'var(--ink-primary)' }}>
                  {curatedSplit.bridgeCopy}
                </p>
                {curatedSplit.featured[0] && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ alignSelf: 'flex-start', padding: 0, color: 'var(--brand-periwinkle)', fontWeight: 600, fontSize: '0.82rem' }}
                    onClick={() => onOpenAssistantForBook(curatedSplit.featured[0].id)}
                  >
                    Explore this thread in Assistant <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Cluster 2: Hairline-Divided 2-Column Editorial List (remaining shelf items) */}
          {curatedSplit.rest.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                  <span
                    style={{
                      inlineSize: '11px',
                      blockSize: '11px',
                      borderRadius: '999px',
                      background: 'var(--brand-butter)',
                      border: '1px solid var(--ink-butter)',
                      display: 'inline-block',
                    }}
                    aria-hidden="true"
                  />
                  <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
                    Collected Works, Essays &amp; Papers
                  </h2>
                </div>
                <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                  {curatedSplit.restLangs.join(' · ')}
                </span>
              </div>

              <div className="library-editorial-columns">
                {[0, 1].map((colIdx) => {
                  const mid = Math.ceil(curatedSplit.rest.length / 2);
                  const colBooks = colIdx === 0 ? curatedSplit.rest.slice(0, mid) : curatedSplit.rest.slice(mid);
                  if (colBooks.length === 0) return null;
                  return (
                    <div key={colIdx} className="library-editorial-col">
                      {colBooks.map((book, rowIdx) => {
                        const st = inferSourceType(book);
                        const langNative = LANG_SHORT_NATIVE[book.sourceLanguage || book.language || 'en-IN'] || 'EN';
                        const langScriptClass = detectIndicScriptClass(langNative);
                        const titleScriptClass = detectIndicScriptClass(book.title);
                        const noteCount = book.notes.filter((n) => !n.deleted).length + book.highlights.length;
                        const accentColor = ROW_ACCENT_COLORS[(colIdx * 3 + rowIdx) % ROW_ACCENT_COLORS.length];
                        const menuOpen = openMenuId === book.id;

                        return (
                          <div key={book.id} className="library-editorial-row">
                            <button
                              type="button"
                              className="library-editorial-row-main"
                              onClick={() => onOpenBook(book.id)}
                            >
                              <span
                                className={langScriptClass || 'font-mono-sm'}
                                style={{ color: accentColor, fontSize: '0.74rem', fontWeight: 600 }}
                              >
                                {langNative} · {SOURCE_TYPE_META[st].shortLabel}
                              </span>
                              <span
                                className={titleScriptClass}
                                style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--ink-primary)', lineHeight: 1.35 }}
                              >
                                {book.title}
                              </span>
                              <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                                {book.author}
                                {book.category ? ` · ${book.category}` : ''}
                              </span>
                            </button>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                              <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                                {book.finished
                                  ? 'Finished'
                                  : noteCount > 0 && book.progressPct === 0
                                    ? `${noteCount} notes`
                                    : getProgressSummary(book)}
                              </span>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '0.2rem' }}
                                aria-label={`Details for ${book.title}`}
                                onClick={() => setDetailBookId(book.id)}
                              >
                                <Info size={14} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '0.2rem' }}
                                aria-label={`More actions for ${book.title}`}
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  setOpenMenuId(menuOpen ? null : book.id);
                                }}
                              >
                                <MoreHorizontal size={15} />
                              </button>
                            </div>

                            {menuOpen && renderItemActionMenu(book)}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      ) : viewMode === 'cards' ? (
        <div className="book-grid-cards">
          {filtered.map((book) => {
            const menuOpen = openMenuId === book.id;
            const st = inferSourceType(book);
            const status = getReadingStatus(book);
            const colIds = getBookCollectionIds(book).filter((cid) => validColIds.has(cid));
            const primaryColPath = colIds[0] ? getCollectionPathLabel(collections, colIds[0]) : '';

            return (
              <article key={book.id} className="surface-card book-card" style={{ overflow: 'visible' }}>
                <button
                  type="button"
                  className={`book-cover cover-${book.coverTone}`}
                  onClick={() => onOpenBook(book.id)}
                  aria-label={`Open ${book.title}`}
                  style={{
                    border: 'none',
                    inlineSize: '100%',
                    textAlign: 'left',
                    borderStartStartRadius: 'var(--radius-md)',
                    borderStartEndRadius: 'var(--radius-md)',
                    ...(book.coverImage
                      ? {
                          backgroundImage: `linear-gradient(180deg, rgba(16,24,20,0.45) 0%, rgba(16,24,20,0.12) 55%, rgba(16,24,20,0.68) 100%), url("${book.coverImage}")`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : {}),
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', inlineSize: '100%', flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.67rem', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, opacity: 0.94 }}>
                      {st === 'article_essay' && <Globe size={11} />}
                      {st === 'physical_book' && <BookMarked size={11} />}
                      {(st === 'research_paper' || st === 'textbook_pdf') && <FileText size={11} />}
                      {SOURCE_TYPE_META[st].shortLabel}
                    </span>
                    <span style={{ fontSize: '0.65rem', padding: '0.12rem 0.48rem', borderRadius: '999px', background: 'rgba(255,255,255,0.2)', color: '#fff', fontWeight: 600 }}>
                      {getReadingStatusLabel(status)}
                    </span>
                  </div>
                  {!book.coverImage && <div className="book-cover-quote">“{book.coverQuote}”</div>}
                </button>

                <div className="book-card-body">
                  <div>
                    <h2 className={`book-card-title ${detectIndicScriptClass(book.title)}`}>{book.title}</h2>
                    <div className="book-card-meta">{book.author}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginBlockStart: '0.38rem', fontSize: '0.73rem', color: 'var(--ink-secondary)' }}>
                      <Clock size={11} color="var(--ink-muted)" />
                      <span>{getProgressSummary(book)}</span>
                    </div>
                    {primaryColPath && (
                      <button
                        type="button"
                        className="book-col-tag"
                        onClick={() => onSelectCollection(colIds[0])}
                        title="View collection"
                      >
                        <Folder size={10} />
                        <span>
                          {primaryColPath}
                          {colIds.length > 1 ? ` +${colIds.length - 1}` : ''}
                        </span>
                      </button>
                    )}
                  </div>

                  <MarginTickRuler pct={status === 'finished' ? 100 : book.progressPct} compact />

                  <div className="book-card-actions" style={{ position: 'relative' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => onOpenBook(book.id)}
                    >
                      <BookOpen size={13} /> {status === 'reading' ? 'Continue' : status === 'finished' ? 'Revisit' : 'Read'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Details and notes for ${book.title}`}
                      onClick={() => setDetailBookId(book.id)}
                    >
                      <Info size={13} /> Details
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`More actions for ${book.title}`}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setOpenMenuId(menuOpen ? null : book.id);
                      }}
                    >
                      <MoreHorizontal size={16} />
                    </button>
                    {menuOpen && renderItemActionMenu(book)}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="library-editorial-col">
          {filtered.map((book) => {
            const st = inferSourceType(book);
            const status = getReadingStatus(book);
            const langNative = LANG_SHORT_NATIVE[book.sourceLanguage || book.language || 'en-IN'] || 'EN';
            return (
              <div key={book.id} className="library-editorial-row">
                <button type="button" className="library-editorial-row-main" onClick={() => onOpenBook(book.id)}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <strong className={detectIndicScriptClass(book.title)} style={{ fontSize: '0.98rem', color: 'var(--ink-primary)' }}>
                      {book.title}
                    </strong>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>{langNative}</span>
                    <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>· {SOURCE_TYPE_META[st].shortLabel}</span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                    {book.author} · {getReadingStatusLabel(status)} · {getProgressSummary(book)}
                  </div>
                </button>
                <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0, alignItems: 'center' }}>
                  <button type="button" className="btn btn-sm" onClick={() => setDetailBookId(book.id)}>
                    Details
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenBook(book.id)}>
                    {status === 'reading' ? 'Continue' : 'Open'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Close right column & 2-col Library workspace */}
        </div>
      </div>

      {/* Item Detail Drawer */}
      <ItemDetailDrawer
        book={detailBook}
        collections={collections}
        bookRecalls={detailBook ? recalls.filter((r) => r.bookId === detailBook.id) : []}
        relatedThreads={
          detailBook
            ? assistantThreads.filter((t) => t.sourceBookIds.includes(detailBook.id))
            : []
        }
        activeCommitment={detailBook ? getActiveCommitmentForBook(readingCommitments, detailBook.id) : null}
        onOpenCommitment={onOpenCommitment}
        onClose={() => setDetailBookId(null)}
        onOpenReader={(id) => onOpenBook(id, false)}
        onOpenAssistant={(id) => onOpenAssistantForBook(id)}
        onUpdateBookMeta={onUpdateBookMeta}
        onToggleBookCollection={onToggleBookCollection}
        onUpdateBookTags={onUpdateBookTags}
        onDeleteBook={onDeleteBook}
      />
    </div>
  );
}
