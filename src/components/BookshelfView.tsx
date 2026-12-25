import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  Headphones,
  Inbox,
  Info,
  LayoutGrid,
  List,
  Loader2,
  MessageSquareText,
  Mic,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AssistantConversation,
  Book,
  BookMetadata,
  BookshelfLayout,
  Collection,
  ReadingGoal,
  ReadingMode,
  ReadingStatus,
  RecallSession,
  SourceType,
  UserMemory,
} from '../types/mempa';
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
  flattenCollectionOptions,
  getCollectionBreadcrumb,
  getCollectionPathLabel,
  getDescendantCollectionIds,
} from '../lib/collections';
import { addTagToList, collectLibraryTags, getAllTagsForBook, removeTagFromList } from '../lib/tags';
import { rankBooksSemantically } from '../lib/semanticSearch';

type BookshelfViewProps = {
  books: Book[];
  recalls: RecallSession[];
  assistantThreads: AssistantConversation[];
  userMemories?: UserMemory[];
  personalizationEnabled?: boolean;
  collections: Collection[];
  selectedCollectionId: string;
  goal: ReadingGoal;
  onSelectCollection: (collectionId: string) => void;
  onCreateCollection: (
    name: string,
    parentId?: string | null,
    tone?: Book['coverTone'],
    defaultReadingMode?: ReadingMode,
  ) => string;
  onMoveCollection: (collectionId: string, newParentId: string | null) => void;
  onMoveBookToCollection: (bookId: string, collectionId: string | null) => void;
  onToggleBookCollection: (bookId: string, collectionId: string) => void;
  onUpdateBookMeta: (
    bookId: string,
    patch: {
      sourceType?: SourceType;
      bookMetadata?: BookMetadata;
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

const TONE_DOT: Record<Book['coverTone'], string> = {
  forest: '#176B53',
  amber: '#D9822B',
  terracotta: '#D45B43',
  indigo: '#38558C',
  plum: '#894579',
};

const TONE_CYCLE: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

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
  if (status === 'finished') return 'Finished · 100%';
  if (status === 'to_read') return `To read · ${formatTimeRemaining(book.minutesLeft)}`;
  if (book.format === 'physical_book' && book.totalPages) {
    return `p. ${book.currentPage || 0}/${book.totalPages} · ${book.progressPct}%`;
  }
  return `${book.progressPct}% · ${formatTimeRemaining(book.minutesLeft)}`;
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
  recalls,
  assistantThreads,
  userMemories = [],
  personalizationEnabled = true,
  collections,
  selectedCollectionId,
  goal,
  onSelectCollection,
  onCreateCollection,
  onMoveCollection,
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
  const [layout, setLayout] = useState<BookshelfLayout>('cards');
  const [filter, setFilter] = useState<FormatFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [menuTagDraft, setMenuTagDraft] = useState('');
  const [query, setQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [detailBookId, setDetailBookId] = useState<string | null>(null);

  const [addingSubCol, setAddingSubCol] = useState(false);
  const [subColName, setSubColName] = useState('');
  const [subColParentId, setSubColParentId] = useState<string>('');
  const [subColMode, setSubColMode] = useState<ReadingMode>(goal.defaultReadingMode || 'remember');

  // Secondary on-demand Backlog Rescue drawer ("Help me decide what to read next")
  const [rescueOpen, setRescueOpen] = useState(false);
  const [rescueMinutes, setRescueMinutes] = useState<number>(15);
  const [rescueLoading, setRescueLoading] = useState(false);
  const [rescueResult, setRescueResult] = useState<BacklogRescueResult | null>(null);
  const [rescueError, setRescueError] = useState('');

  const validColIds = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const activeBooks = useMemo(() => books.filter((b) => !b.archived), [books]);
  const archivedCount = useMemo(() => books.filter((b) => Boolean(b.archived)).length, [books]);

  const unsortedCount = useMemo(
    () =>
      activeBooks.filter((b) => {
        const ids = getBookCollectionIds(b).filter((cid) => validColIds.has(cid));
        return ids.length === 0;
      }).length,
    [activeBooks, validColIds],
  );

  const collectionOptions = useMemo(
    () => flattenCollectionOptions(collections, activeBooks),
    [collections, activeBooks],
  );
  const libraryTags = useMemo(() => collectLibraryTags(activeBooks, recalls), [activeBooks, recalls]);

  // Duplicate web link / overlapping topic detection for Backlog Rescue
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

  const nestedSubCollections = useMemo(() => {
    if (!activeCollection) return [];
    return collections.filter((c) => c.parentId === activeCollection.id);
  }, [collections, activeCollection]);

  const countItemsInCollection = (colId: string) => {
    const descendants = getDescendantCollectionIds(collections, colId);
    return activeBooks.filter((b) =>
      getBookCollectionIds(b).some((cid) => descendants.has(cid)),
    ).length;
  };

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

      // Type filters: All, Books, Articles, Papers & PDFs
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

      // Status filters: active (non-archived), to_read, reading, finished, archived
      if (statusFilter === 'active' && status === 'archived') return false;
      if (statusFilter !== 'active' && status !== statusFilter) return false;

      const bookRecalls = recalls.filter((r) => r.bookId === book.id);
      const allBookTags = getAllTagsForBook(book, bookRecalls);
      if (selectedTag && !allBookTags.includes(selectedTag)) return false;

      if (!q) return true;

      // Hybrid search: lexical match (title, author, source, topics, tags, highlights, user notes) OR semantic vector match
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

  const blockedParentIds = useMemo(
    () => (activeCollection ? getDescendantCollectionIds(collections, activeCollection.id) : new Set<string>()),
    [collections, activeCollection],
  );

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

  return (
    <div className="page-container">
      {/* Collection Breadcrumb + Secondary Actions (Backlog Rescue & Smart Organize kept secondary) */}
      <div className="surface-card collection-crumb-bar">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <nav aria-label="Collection breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap', fontSize: '0.82rem' }}>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${selectedCollectionId === 'all' ? 'active' : ''}`}
              style={{
                padding: '0.22rem 0.5rem',
                fontWeight: selectedCollectionId === 'all' ? 700 : 500,
                color: selectedCollectionId === 'all' ? 'var(--brand-forest)' : 'var(--ink-secondary)',
              }}
              onClick={() => onSelectCollection('all')}
            >
              All Library ({activeBooks.length})
            </button>

            {selectedCollectionId === '__unsorted__' && (
              <>
                <ChevronRight size={13} color="var(--ink-muted)" />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                  <Inbox size={13} /> Unsorted ({unsortedCount})
                </span>
              </>
            )}

            {breadcrumb.map((crumb, idx) => {
              const isLast = idx === breadcrumb.length - 1;
              return (
                <span key={crumb.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                  <ChevronRight size={13} color="var(--ink-muted)" />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{
                      padding: '0.22rem 0.45rem',
                      fontWeight: isLast ? 700 : 500,
                      color: isLast ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    }}
                    onClick={() => onSelectCollection(crumb.id)}
                  >
                    <span className="book-dot" style={{ background: TONE_DOT[crumb.tone], inlineSize: '7px', blockSize: '7px' }} />
                    {crumb.name}
                  </button>
                </span>
              );
            })}
          </nav>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            {activeBooks.length > 0 && (
              <button
                type="button"
                className={`btn btn-sm ${rescueOpen ? 'btn-primary' : ''}`}
                onClick={() => {
                  if (rescueOpen) setRescueOpen(false);
                  else void handleRunBacklogRescue(rescueMinutes);
                }}
              >
                <Compass size={13} /> Help me decide what to read next
              </button>
            )}
            {activeBooks.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onOpenOrganize(selectedCollectionId === '__unsorted__' || unsortedCount > 0)}
              >
                <Wand2 size={13} /> Smart Organize
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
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
              <FolderPlus size={13} /> {activeCollection ? 'Sub-collection' : 'New Collection'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenPersonalize} title="Personalize library folders">
              <Sparkles size={13} />
            </button>
          </div>
        </div>

        {/* On-Demand Backlog Rescue Drawer (never automatically deletes or archives anything) */}
        {rescueOpen && (
          <div
            style={{
              marginBlockStart: '0.7rem',
              padding: '0.85rem 0.95rem',
              borderRadius: '12px',
              background: 'var(--bg-sage-soft)',
              border: '1px solid rgba(23, 107, 83, 0.22)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.84rem', color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Compass size={14} /> Backlog Rescue
                </strong>
                <span style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>Time available:</span>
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
              <div style={{ fontSize: '0.8rem', color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <Loader2 size={14} className="spin" /> Analyzing relevance, reading time, duplicates, and overlap…
              </div>
            )}

            {rescueError && <div style={{ fontSize: '0.78rem', color: '#992d1f' }}>{rescueError}</div>}

            {!rescueLoading && rescueResult && (
              <>
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-primary)', fontWeight: 500 }}>
                  {rescueResult.summary}
                </div>
                {rescueResult.picks.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.55rem' }}>
                    {rescueResult.picks.map((pick) => {
                      const item = bookById.get(pick.bookId);
                      if (!item) return null;
                      return (
                        <div
                          key={pick.bookId}
                          style={{
                            padding: '0.65rem 0.8rem',
                            borderRadius: '10px',
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border-hairline)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.32rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                            <span className="pill pill-sage" style={{ fontSize: '0.66rem', padding: '0.08rem 0.42rem' }}>
                              {pick.fitTag}
                            </span>
                            <span style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                              {SOURCE_TYPE_META[inferSourceType(item)].shortLabel}
                            </span>
                          </div>
                          <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '0.94rem' }}>{item.title}</strong>
                          <span style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)', lineHeight: 1.42 }}>{pick.reason}</span>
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingTop: '0.45rem', borderBlockStart: '1px solid rgba(23, 107, 83, 0.16)', fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                {overlappingTopicNotes.map((note, idx) => (
                  <div key={idx}>• Topic overlap: {note}</div>
                ))}
                {duplicateWebGroups.map((group) => (
                  <div key={group[0].id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#7a4412' }}>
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
          </div>
        )}

        {activeCollection && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBlockStart: '0.45rem', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
            <span>Nest “{activeCollection.name}” inside:</span>
            <select
              aria-label={`Change parent collection for ${activeCollection.name}`}
              value={activeCollection.parentId && validColIds.has(activeCollection.parentId) ? activeCollection.parentId : ''}
              onChange={(e) => onMoveCollection(activeCollection.id, e.target.value || null)}
              style={{
                padding: '0.2rem 0.48rem',
                borderRadius: '7px',
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-paper)',
                color: 'var(--ink-secondary)',
                fontSize: '0.73rem',
              }}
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

        {(nestedSubCollections.length > 0 || addingSubCol) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBlockStart: '0.55rem' }}>
            {nestedSubCollections.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                {nestedSubCollections.map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    className="collection-chip"
                    onClick={() => onSelectCollection(child.id)}
                  >
                    <span className="book-dot" style={{ background: TONE_DOT[child.tone], inlineSize: '7px', blockSize: '7px' }} />
                    <span>{child.name}</span>
                    <span className="collection-chip-count">{countItemsInCollection(child.id)}</span>
                  </button>
                ))}
              </div>
            )}

            {addingSubCol && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  flexWrap: 'wrap',
                  padding: '0.55rem 0.65rem',
                  borderRadius: '10px',
                  background: 'var(--bg-paper)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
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
                  style={{
                    flex: '1 1 180px',
                    padding: '0.36rem 0.6rem',
                    borderRadius: '8px',
                    border: '1px solid var(--brand-forest)',
                    background: 'var(--bg-card)',
                    fontSize: '0.8rem',
                  }}
                />
                <select
                  aria-label="Nest inside parent collection"
                  value={subColParentId}
                  onChange={(e) => setSubColParentId(e.target.value)}
                  style={{
                    padding: '0.36rem 0.55rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-card)',
                    color: 'var(--ink-primary)',
                    fontSize: '0.78rem',
                    maxInlineSize: '220px',
                  }}
                >
                  <option value="">Top-level collection</option>
                  {collectionOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      Inside: {opt.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateNestedCol}>
                  Create
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAddingSubCol(false)} aria-label="Cancel">
                  <X size={13} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Default Library Controls: Simple Type Filters, Simple Status Filters, Search across title/author/source/topics/notes */}
      <div
        className="surface-card"
        style={{
          padding: '0.7rem 0.9rem',
          marginBlockEnd: '1.1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.65rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          {(
            [
              ['all', 'All'],
              ['books', 'Books'],
              ['articles', 'Articles'],
              ['papers', 'Papers & PDFs'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`btn btn-sm ${filter === id ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <select
            aria-label="Filter by reading status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            style={{
              padding: '0.34rem 0.6rem',
              borderRadius: '9px',
              border: statusFilter !== 'active' ? '1px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
              background: statusFilter !== 'active' ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
              color: statusFilter !== 'active' ? 'var(--brand-forest)' : 'var(--ink-secondary)',
              fontSize: '0.78rem',
              fontWeight: statusFilter !== 'active' ? 600 : 500,
            }}
          >
            <option value="active">Status: All active</option>
            <option value="to_read">To read</option>
            <option value="reading">Reading</option>
            <option value="finished">Finished</option>
            <option value="archived">Archived{archivedCount > 0 ? ` (${archivedCount})` : ''}</option>
          </select>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.38rem',
              padding: '0.32rem 0.65rem',
              borderRadius: '9px',
              border: '1px solid var(--border-hairline)',
              background: 'var(--bg-paper)',
            }}
          >
            <Search size={13} color="#727c76" />
            <input
              type="search"
              placeholder="Search titles, authors, notes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: '0.8rem', inlineSize: '185px' }}
            />
          </label>

          <div
            style={{
              display: 'inline-flex',
              padding: '0.16rem',
              borderRadius: '9px',
              background: 'var(--bg-subtle)',
              gap: '0.12rem',
            }}
            role="group"
            aria-label="Library layout"
          >
            <button type="button" className={`btn btn-sm ${layout === 'cards' ? '' : 'btn-ghost'}`} onClick={() => setLayout('cards')} aria-label="Grid view">
              <LayoutGrid size={13} />
            </button>
            <button type="button" className={`btn btn-sm ${layout === 'list' ? '' : 'btn-ghost'}`} onClick={() => setLayout('list')} aria-label="List view">
              <List size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Lightweight Tag Filter Bar */}
      {libraryTags.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            flexWrap: 'wrap',
            marginBlock: '-0.55rem 1rem',
            paddingInline: '0.15rem',
            fontSize: '0.74rem',
          }}
        >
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

      {/* Library Grid / List */}
      {filtered.length === 0 ? (
        <div className="surface-card" style={{ padding: '2.2rem', textAlign: 'center', color: 'var(--ink-muted)' }}>
          <p style={{ margin: '0 0 0.9rem' }}>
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
      ) : layout === 'cards' ? (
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
                    <h2 className="book-card-title">{book.title}</h2>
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

                  <div className="goal-bar-track">
                    <div className="goal-bar-fill" style={{ width: `${status === 'finished' ? 100 : book.progressPct}%` }} />
                  </div>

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

                    {menuOpen && (
                      <div className="reader-popover reader-popover-right" role="menu" style={{ minInlineSize: '230px' }}>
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
                              style={{ flex: 1, minInlineSize: 0, padding: '0.24rem 0.42rem', borderRadius: '6px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', fontSize: '0.73rem' }}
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
                            style={{ background: '#b93829', color: '#fff', borderColor: '#b93829' }}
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
                            style={{ justifyContent: 'flex-start', color: '#a33223' }}
                            onClick={() => setConfirmDeleteId(book.id)}
                          >
                            <Trash2 size={13} /> Remove Item
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="surface-card queue-list">
          {filtered.map((book) => {
            const st = inferSourceType(book);
            const status = getReadingStatus(book);
            return (
              <div key={book.id} className="queue-row">
                <div style={{ minInlineSize: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.02rem' }}>{book.title}</strong>
                    <span className="pill" style={{ fontSize: '0.67rem', padding: '0.06rem 0.42rem' }}>
                      {SOURCE_TYPE_META[st].shortLabel}
                    </span>
                    <span className="pill pill-sage" style={{ fontSize: '0.67rem', padding: '0.06rem 0.42rem' }}>
                      {getReadingStatusLabel(status)}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginBlockStart: '0.15rem' }}>
                    {book.author} · {getProgressSummary(book)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0, alignItems: 'center', flexWrap: 'wrap' }}>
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

      {/* Item Detail Drawer (notes, highlights, AI conversations & source-aware metadata) */}
      <ItemDetailDrawer
        book={detailBook}
        collections={collections}
        bookRecalls={detailBook ? recalls.filter((r) => r.bookId === detailBook.id) : []}
        relatedThreads={
          detailBook
            ? assistantThreads.filter((t) => t.sourceBookIds.includes(detailBook.id))
            : []
        }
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
