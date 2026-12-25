import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  Brain,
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
  LayoutGrid,
  List,
  Loader2,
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
  Book,
  BookshelfLayout,
  Collection,
  DailyLogEntry,
  ReadingGoal,
  ReadingMode,
  RecallSession,
  SupportedLanguageCode,
  UserMemory,
} from '../types/mempa';
import type { ImportSourceTab } from './AddBookDialog';
import { isBookDueNow } from '../lib/srs';
import { buildHeatmapDays } from '../lib/gamification';
import { buildMemoryContextSummary, runBacklogRescue, type BacklogRescueResult } from '../lib/sarvamApi';
import {
  flattenCollectionOptions,
  getCollectionBreadcrumb,
  getCollectionPathLabel,
  getDescendantCollectionIds,
} from '../lib/collections';
import { addTagToList, collectLibraryTags, getAllTagsForBook, removeTagFromList } from '../lib/tags';

type BookshelfViewProps = {
  books: Book[];
  recalls: RecallSession[];
  userMemories?: UserMemory[];
  collections: Collection[];
  selectedCollectionId: string;
  goal: ReadingGoal;
  dailyLog: Record<string, DailyLogEntry>;
  recallsToday: number;
  onSelectCollection: (collectionId: string) => void;
  onCreateCollection: (
    name: string,
    parentId?: string | null,
    tone?: Book['coverTone'],
    defaultReadingMode?: ReadingMode,
  ) => string;
  onMoveCollection: (collectionId: string, newParentId: string | null) => void;
  onMoveBookToCollection: (bookId: string, collectionId: string | null) => void;
  onUpdateBookTags: (bookId: string, tags: string[]) => void;
  onOpenPersonalize: () => void;
  onOpenOrganize: (onlyUnsorted?: boolean) => void;
  onOpenBook: (bookId: string, autoListen?: boolean) => void;
  onReviewTakeaways: (book: Book) => void;
  onStartRecall: (book: Book) => void;
  onOpenAddBook: (mode?: ImportSourceTab, targetBookId?: string) => void;
  onToggleFinishBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
};

type FormatFilter = 'all' | 'books' | 'articles' | 'papers';
type StatusFilter = 'all' | 'reading' | 'due' | 'finished';

const TONE_DOT: Record<Book['coverTone'], string> = {
  forest: '#176B53',
  amber: '#D9822B',
  terracotta: '#D45B43',
  indigo: '#38558C',
  plum: '#894579',
};

const TONE_CYCLE: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

const LANG_SHORT: Record<SupportedLanguageCode, string> = {
  'en-IN': 'English',
  'hi-IN': 'Hindi',
  'kn-IN': 'Kannada',
  'ta-IN': 'Tamil',
  'te-IN': 'Telugu',
  'bn-IN': 'Bengali',
  'mr-IN': 'Marathi',
};

function getFormatBadge(book: Book): string {
  if (book.format === 'physical_book') return 'Physical';
  if (book.format === 'web_article' || book.sourceKind === 'web-article') return 'Web Article';
  if (book.format === 'pdf' || book.pdfStorageKey) return 'PDF';
  if (book.format === 'scanned_page' || book.sourceKind === 'scanned-page') return 'Scanned';
  if (book.format === 'epub' || book.languageLabel.toLowerCase().includes('epub')) return 'EPUB';
  if (book.format === 'kindle' || book.languageLabel.toLowerCase().includes('kindle')) return 'Kindle';
  return 'Book';
}

function getLanguageBadge(book: Book): string {
  const code = book.sourceLanguage || book.language;
  return LANG_SHORT[code] || 'English';
}

function formatTimeRemaining(minutesLeft: number): string {
  if (minutesLeft <= 0) return 'Done';
  if (minutesLeft < 60) return `${minutesLeft}m left`;
  const hrs = Math.floor(minutesLeft / 60);
  const rem = minutesLeft % 60;
  return rem >= 10 ? `${hrs}h ${rem}m left` : `~${hrs}h left`;
}

function getProgressTimeLabel(book: Book): string {
  if (book.finished) return '100% · Finished';
  if (book.format === 'physical_book' && book.totalPages) {
    return `p. ${book.currentPage || 0}/${book.totalPages} · ${formatTimeRemaining(book.minutesLeft)}`;
  }
  return `${book.progressPct}% · ${formatTimeRemaining(book.minutesLeft)}`;
}

function getModeLabel(mode?: ReadingMode): string {
  if (mode === 'leisure') return 'Just Enjoy';
  if (mode === 'reflect') return 'Reflect';
  return 'Remember';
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
  userMemories = [],
  collections,
  selectedCollectionId,
  goal,
  dailyLog,
  recallsToday,
  onSelectCollection,
  onCreateCollection,
  onMoveCollection,
  onMoveBookToCollection,
  onUpdateBookTags,
  onOpenPersonalize,
  onOpenOrganize,
  onOpenBook,
  onReviewTakeaways,
  onStartRecall,
  onOpenAddBook,
  onToggleFinishBook,
  onDeleteBook,
}: BookshelfViewProps) {
  const [layout, setLayout] = useState<BookshelfLayout>('cards');
  const [filter, setFilter] = useState<FormatFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [menuTagDraft, setMenuTagDraft] = useState('');
  const [query, setQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [addingSubCol, setAddingSubCol] = useState(false);
  const [subColName, setSubColName] = useState('');
  const [subColParentId, setSubColParentId] = useState<string>('');
  const [subColMode, setSubColMode] = useState<ReadingMode>(goal.defaultReadingMode || 'remember');

  // Backlog Rescue ("What should I read next?")
  const [rescueMinutes, setRescueMinutes] = useState<number>(15);
  const [rescueLoading, setRescueLoading] = useState(false);
  const [rescueResult, setRescueResult] = useState<BacklogRescueResult | null>(null);
  const [rescueError, setRescueError] = useState('');

  const validColIds = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const unsortedCount = useMemo(
    () => books.filter((b) => !b.collectionId || !validColIds.has(b.collectionId)).length,
    [books, validColIds],
  );
  const collectionOptions = useMemo(
    () => flattenCollectionOptions(collections, books),
    [collections, books],
  );
  const libraryTags = useMemo(() => collectLibraryTags(books, recalls), [books, recalls]);

  // Ideas kept per book (recalls + reflection notes)
  const ideasCountByBook = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of recalls) {
      map.set(r.bookId, (map.get(r.bookId) || 0) + 1);
    }
    for (const b of books) {
      const refl = b.notes.filter((n) => n.blockId === 'reflection-journal' && !n.deleted).length;
      if (refl > 0) map.set(b.id, (map.get(b.id) || 0) + refl);
    }
    return map;
  }, [books, recalls]);

  // Duplicate / similar web URL detector
  const duplicateWebGroups = useMemo(() => {
    const byUrl = new Map<string, Book[]>();
    for (const b of books) {
      if (!b.sourceUrl) continue;
      const key = normalizeUrlForDuplicate(b.sourceUrl);
      if (key.length < 6) continue;
      const arr = byUrl.get(key) || [];
      arr.push(b);
      byUrl.set(key, arr);
    }
    return [...byUrl.values()].filter((group) => group.length > 1);
  }, [books]);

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

  // Only show nested sub-collection chips when drilled inside a parent collection (never duplicate top-level sidebar)
  const nestedSubCollections = useMemo(() => {
    if (!activeCollection) return [];
    return collections.filter((c) => c.parentId === activeCollection.id);
  }, [collections, activeCollection]);

  const countItemsInCollection = (colId: string) => {
    const descendants = getDescendantCollectionIds(collections, colId);
    return books.filter((b) => b.collectionId && descendants.has(b.collectionId)).length;
  };

  const collectionFilteredBooks = useMemo(() => {
    if (selectedCollectionId === 'all') return books;
    if (selectedCollectionId === '__unsorted__') {
      return books.filter((b) => !b.collectionId || !validColIds.has(b.collectionId));
    }
    const allowed = getDescendantCollectionIds(collections, selectedCollectionId);
    return books.filter((b) => b.collectionId && allowed.has(b.collectionId));
  }, [books, collections, selectedCollectionId, validColIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return collectionFilteredBooks.filter((book) => {
      const isWeb = book.sourceKind === 'web-article' || book.format === 'web_article';
      const isPaperOrPdf =
        book.format === 'pdf' ||
        Boolean(book.pdfStorageKey) ||
        book.format === 'scanned_page' ||
        book.sourceKind === 'scanned-page';
      if (filter === 'books' && (isWeb || isPaperOrPdf)) return false;
      if (filter === 'articles' && !isWeb) return false;
      if (filter === 'papers' && !isPaperOrPdf) return false;
      if (statusFilter === 'reading' && book.finished) return false;
      if (statusFilter === 'due' && !isBookDueNow(book)) return false;
      if (statusFilter === 'finished' && !book.finished) return false;
      const bookRecalls = recalls.filter((r) => r.bookId === book.id);
      const allBookTags = getAllTagsForBook(book, bookRecalls);
      if (selectedTag && !allBookTags.includes(selectedTag)) return false;
      if (!q) return true;
      const colPath = getCollectionPathLabel(collections, book.collectionId);
      return `${book.title} ${book.author} ${book.category} ${book.chapterTitle} ${colPath} ${getFormatBadge(book)} ${getLanguageBadge(book)} ${allBookTags.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [collectionFilteredBooks, collections, filter, statusFilter, query, recalls, selectedTag]);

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
    setRescueLoading(true);
    setRescueError('');
    try {
      const pool = collectionFilteredBooks.length > 0 ? collectionFilteredBooks : books;
      const res = await runBacklogRescue({
        books: pool,
        availableMinutes: mins,
        dailyGoalMinutes: goal.dailyGoalMinutes,
        targetBooks: goal.targetBooks,
        memoryContext: buildMemoryContextSummary(userMemories),
      });
      setRescueResult(res);
    } catch (err) {
      setRescueError(err instanceof Error ? err.message : 'Could not rank your backlog right now.');
    } finally {
      setRescueLoading(false);
    }
  };

  const goalPct = Math.min(100, Math.round((goal.booksFinished / Math.max(1, goal.targetBooks)) * 100));
  const heatmap28 = buildHeatmapDays(dailyLog, goal.minutesToday, recallsToday, 28);
  const activeDays28 = heatmap28.filter((d) => d.minutes > 0 || d.recalls > 0).length;
  const totalMinutes28 = heatmap28.reduce((sum, d) => sum + d.minutes, 0);
  const avgDailyMins28 = totalMinutes28 / 28;
  const actualPaceYr = Math.round((avgDailyMins28 * 365) / 270);
  const targetPaceYr = Math.max(1, Math.round((goal.dailyGoalMinutes * 365) / 270));
  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  return (
    <div className="page-container">
      {/* Reading Identity & Yearly Pace Ribbon */}
      <div
        className="surface-card"
        style={{
          padding: '0.85rem 1.1rem',
          marginBlockEnd: '0.9rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap', flex: 1, minInlineSize: '220px' }}>
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--brand-forest)' }}>
              Reading Identity
            </div>
            <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', fontWeight: 600 }}>
              {goal.booksFinished} of {goal.targetBooks} books finished ·{' '}
              {totalMinutes28 > 0
                ? `~${actualPaceYr}/yr actual pace (${totalMinutes28}m last 28d)`
                : `Goal target: ~${targetPaceYr}/yr`}
            </div>
          </div>
          <div style={{ flex: 1, minInlineSize: '120px', maxInlineSize: '220px' }}>
            <div className="goal-bar-track" style={{ blockSize: '7px' }}>
              <div
                className="goal-bar-fill"
                style={{
                  width: `${Math.max(4, goalPct)}%`,
                  background: 'linear-gradient(90deg, var(--brand-forest), var(--brand-amber))',
                }}
              />
            </div>
          </div>
        </div>
        <span className="pill pill-sage">{activeDays28} active days this month</span>
      </div>

      {/* Collection Breadcrumb + Backlog Rescue ("What should I read next?") */}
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
              All Reads ({books.length})
            </button>

            {selectedCollectionId === '__unsorted__' && (
              <>
                <ChevronRight size={13} color="var(--ink-muted)" />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                  <Inbox size={13} /> Unsorted ({collectionFilteredBooks.length})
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
            {books.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onOpenOrganize(selectedCollectionId === '__unsorted__' || unsortedCount > 0)}
                title="Automatically file unsorted items or reorganize your library with a preview"
              >
                <Wand2 size={13} color="var(--brand-forest)" />{' '}
                {unsortedCount > 0 ? `Organize (${unsortedCount} unsorted)` : 'Smart Organize'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onOpenPersonalize}
              title="Customize collections, formats, and reading languages"
            >
              <Sparkles size={13} color="var(--brand-amber)" /> Personalize
            </button>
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
              <FolderPlus size={13} /> {activeCollection ? 'New Sub-collection' : 'New Collection'}
            </button>
          </div>
        </div>

        {/* Compact Backlog Rescue Strip (replaces duplicate top-level collection pills) */}
        {!activeCollection && books.length > 0 && (
          <div
            style={{
              marginBlockStart: '0.6rem',
              paddingTop: '0.6rem',
              borderBlockStart: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Compass size={14} /> Backlog Rescue
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                  Time available:
                </span>
                {[5, 15, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn btn-sm ${rescueMinutes === m ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ padding: '0.16rem 0.5rem', fontSize: '0.72rem' }}
                    onClick={() => setRescueMinutes(m)}
                  >
                    {m === 30 ? '30m+' : `${m}m`}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                {duplicateWebGroups.length > 0 && (
                  <span className="pill pill-amber" style={{ fontSize: '0.7rem' }}>
                    <AlertTriangle size={11} /> {duplicateWebGroups.length} duplicate link{duplicateWebGroups.length === 1 ? '' : 's'}
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ borderColor: 'var(--brand-forest)', color: 'var(--brand-forest)' }}
                  onClick={() => handleRunBacklogRescue(rescueMinutes)}
                  disabled={rescueLoading}
                >
                  {rescueLoading ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                  {rescueLoading ? 'Ranking unread items…' : 'What should I read next?'}
                </button>
              </div>
            </div>

            {rescueError && (
              <div style={{ fontSize: '0.78rem', color: '#992d1f' }}>{rescueError}</div>
            )}

            {rescueResult && (
              <div
                style={{
                  padding: '0.7rem 0.85rem',
                  borderRadius: '10px',
                  background: 'var(--bg-sage-soft)',
                  border: '1px solid rgba(23, 107, 83, 0.2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--brand-forest)' }}>
                    {rescueResult.summary}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '0.12rem 0.35rem' }}
                    onClick={() => setRescueResult(null)}
                    aria-label="Close recommendations"
                  >
                    <X size={13} />
                  </button>
                </div>
                {rescueResult.picks.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.5rem' }}>
                    {rescueResult.picks.map((pick) => {
                      const item = bookById.get(pick.bookId);
                      if (!item) return null;
                      return (
                        <div
                          key={pick.bookId}
                          style={{
                            padding: '0.62rem 0.78rem',
                            borderRadius: '9px',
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
                            <span style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>{getFormatBadge(item)}</span>
                          </div>
                          <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '0.92rem' }}>{item.title}</strong>
                          <span style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)', lineHeight: 1.4 }}>{pick.reason}</span>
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
              </div>
            )}

            {duplicateWebGroups.length > 0 && (
              <div
                style={{
                  padding: '0.55rem 0.78rem',
                  borderRadius: '9px',
                  background: 'var(--bg-amber-soft)',
                  fontSize: '0.77rem',
                  color: '#6f3e12',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                {duplicateWebGroups.map((group) => (
                  <div key={group[0].id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span>
                      Duplicate saved link: <strong>{group[0].title}</strong> ({group.length} copies)
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.7rem', padding: '0.16rem 0.5rem' }}
                      onClick={() => onDeleteBook(group[group.length - 1].id)}
                    >
                      <Trash2 size={11} /> Remove Extra Copy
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
                  placeholder="Collection or sub-collection name…"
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
                    maxInlineSize: '230px',
                  }}
                >
                  <option value="">Top-level collection</option>
                  {collectionOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      Inside: {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Default reading style for this collection"
                  value={subColMode}
                  onChange={(e) => setSubColMode(e.target.value as ReadingMode)}
                  style={{
                    padding: '0.36rem 0.5rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-hairline)',
                    background: 'var(--bg-card)',
                    color: 'var(--ink-secondary)',
                    fontSize: '0.76rem',
                  }}
                >
                  <option value="remember">Remember Ideas</option>
                  <option value="reflect">Light Reflection</option>
                  <option value="leisure">Just Enjoy</option>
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

      {/* Expanded Filter + Search + Layout Strip */}
      <div
        className="surface-card"
        style={{
          padding: '0.65rem 0.85rem',
          marginBlockEnd: '1.25rem',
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
              ['articles', 'Web Articles'],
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
              border: statusFilter !== 'all' ? '1px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
              background: statusFilter !== 'all' ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
              color: statusFilter !== 'all' ? 'var(--brand-forest)' : 'var(--ink-secondary)',
              fontSize: '0.78rem',
              fontWeight: statusFilter !== 'all' ? 600 : 500,
            }}
          >
            <option value="all">Status: All</option>
            <option value="reading">Status: Reading</option>
            <option value="due">Status: Due for Recall</option>
            <option value="finished">Status: Finished</option>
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
              placeholder="Search books, articles…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: '0.8rem', inlineSize: '165px' }}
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
            aria-label="Bookshelf layout"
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

      {/* Tag Filter Bar (matches both book/article-level and page/section-level tags) */}
      {libraryTags.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            flexWrap: 'wrap',
            marginBlock: '-0.7rem 1rem',
            paddingInline: '0.15rem',
            fontSize: '0.74rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
            <Tag size={12} /> Tags:
          </span>
          {selectedTag && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0.14rem 0.45rem', fontSize: '0.71rem', borderRadius: '999px' }}
              onClick={() => setSelectedTag(null)}
            >
              All tags <X size={11} />
            </button>
          )}
          {libraryTags.slice(0, 12).map(({ tag, count }) => {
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

      {filtered.length === 0 ? (
        <div className="surface-card" style={{ padding: '2.2rem', textAlign: 'center', color: 'var(--ink-muted)' }}>
          <p style={{ margin: '0 0 0.9rem' }}>
            {activeCollection
              ? `No reads in “${activeCollection.name}” yet.`
              : selectedCollectionId === '__unsorted__'
                ? 'Everything is neatly organized into collections!'
                : 'No books or articles match your current filter.'}
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => onOpenAddBook('physical')}>
              <Plus size={15} /> Add Physical Book
            </button>
            <button type="button" className="btn" onClick={() => onOpenAddBook('url')}>
              <Globe size={14} /> Save Web Article
            </button>
          </div>
        </div>
      ) : layout === 'cards' ? (
        <div className="book-grid-cards">
          {filtered.map((book) => {
            const menuOpen = openMenuId === book.id;
            const colPath = getCollectionPathLabel(collections, book.collectionId);
            const fmtBadge = getFormatBadge(book);
            const langBadge = getLanguageBadge(book);
            const ideasKept = ideasCountByBook.get(book.id) || 0;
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
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700, opacity: 0.94 }}>
                      {fmtBadge === 'Web Article' && <Globe size={11} />}
                      {fmtBadge === 'Physical' && <BookMarked size={11} />}
                      {(fmtBadge === 'PDF' || fmtBadge === 'Scanned') && <FileText size={11} />}
                      {fmtBadge}
                      <span style={{ opacity: 0.65 }}>·</span>
                      {langBadge}
                    </span>
                    {isBookDueNow(book) && (
                      <span style={{ fontSize: '0.66rem', padding: '0.14rem 0.48rem', borderRadius: '999px', background: '#f6d27d', color: '#2b1e08', fontWeight: 700 }}>
                        Check-in due
                      </span>
                    )}
                  </div>
                  {!book.coverImage && <div className="book-cover-quote">“{book.coverQuote}”</div>}
                </button>

                <div className="book-card-body">
                  <div>
                    <h2 className="book-card-title">{book.title}</h2>
                    <div className="book-card-meta">{book.author}</div>

                    {/* Standardized Card Metadata Strip */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginBlockStart: '0.4rem', fontSize: '0.71rem', color: 'var(--ink-secondary)' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}>
                        <Clock size={11} color="var(--ink-muted)" /> {getProgressTimeLabel(book)}
                      </span>
                      <span style={{ color: 'var(--border-strong)' }}>·</span>
                      <span style={{ fontWeight: 600, color: book.readingMode === 'leisure' ? 'var(--ink-muted)' : 'var(--brand-forest)' }}>
                        {getModeLabel(book.readingMode)}
                        {ideasKept > 0 ? ` · ${ideasKept} ${ideasKept === 1 ? 'idea' : 'ideas'} kept` : ''}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="book-col-tag"
                      onClick={() =>
                        onSelectCollection(
                          book.collectionId && validColIds.has(book.collectionId)
                            ? book.collectionId
                            : '__unsorted__',
                        )
                      }
                      title="View collection"
                    >
                      <Folder size={10} />
                      <span>{colPath || 'Unsorted'}</span>
                    </button>

                    {/* Book & Page Tags Preview */}
                    {(() => {
                      const tagsForCard = getAllTagsForBook(
                        book,
                        recalls.filter((r) => r.bookId === book.id),
                      );
                      if (tagsForCard.length === 0) return null;
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.28rem', flexWrap: 'wrap', marginBlockStart: '0.35rem' }}>
                          {tagsForCard.slice(0, 3).map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setSelectedTag(selectedTag === t ? null : t)}
                              style={{
                                padding: '0.06rem 0.4rem',
                                borderRadius: '999px',
                                border: '1px solid var(--border-hairline)',
                                background: selectedTag === t ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
                                color: selectedTag === t ? 'var(--brand-forest)' : 'var(--ink-secondary)',
                                fontSize: '0.66rem',
                                fontWeight: 500,
                                cursor: 'pointer',
                              }}
                            >
                              #{t}
                            </button>
                          ))}
                          {tagsForCard.length > 3 && (
                            <span style={{ fontSize: '0.65rem', color: 'var(--ink-muted)' }}>
                              +{tagsForCard.length - 3}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="goal-bar-track">
                    <div className="goal-bar-fill" style={{ width: `${book.finished ? 100 : book.progressPct}%` }} />
                  </div>

                  <div className="book-card-actions" style={{ position: 'relative' }}>
                    {book.finished ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => onReviewTakeaways(book)}
                      >
                        <Brain size={13} /> Review Takeaways
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => onOpenBook(book.id)}
                      >
                        <BookOpen size={13} /> {book.progressPct > 0 ? 'Continue' : 'Read'}
                      </button>
                    )}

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
                      <div className="reader-popover reader-popover-right" role="menu" style={{ minInlineSize: '215px' }}>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', padding: '0.15rem 0.25rem' }}>
                          <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                            Collection
                          </span>
                          <select
                            aria-label={`Move ${book.title} to collection`}
                            value={book.collectionId && validColIds.has(book.collectionId) ? book.collectionId : ''}
                            onChange={(e) => {
                              onMoveBookToCollection(book.id, e.target.value || null);
                              setOpenMenuId(null);
                            }}
                            style={{
                              padding: '0.32rem 0.45rem',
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
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0.15rem 0.25rem' }}>
                          <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                            Book Tags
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
                                    style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', display: 'inline-flex' }}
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
                              style={{
                                flex: 1,
                                minInlineSize: 0,
                                padding: '0.25rem 0.42rem',
                                borderRadius: '6px',
                                border: '1px solid var(--border-hairline)',
                                background: 'var(--bg-paper)',
                                fontSize: '0.73rem',
                              }}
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
                        {book.finished && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ justifyContent: 'flex-start' }}
                            onClick={() => {
                              setOpenMenuId(null);
                              onOpenBook(book.id);
                            }}
                          >
                            <BookOpen size={13} /> Open in Reader
                          </button>
                        )}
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
                            {book.readingMode === 'reflect' ? <Sparkles size={13} /> : <Mic size={13} />}
                            {book.readingMode === 'reflect' ? 'Reflect' : 'Quick Recall'}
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
            const fmtBadge = getFormatBadge(book);
            const langBadge = getLanguageBadge(book);
            const ideasKept = ideasCountByBook.get(book.id) || 0;
            return (
              <div key={book.id} className="queue-row">
                <div style={{ minInlineSize: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    {fmtBadge === 'Web Article' && <Globe size={13} color="var(--brand-amber)" />}
                    {fmtBadge === 'Physical' && <BookMarked size={13} color="var(--brand-forest)" />}
                    <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.02rem' }}>{book.title}</strong>
                    <span className="pill" style={{ fontSize: '0.67rem', padding: '0.06rem 0.42rem' }}>
                      {fmtBadge} · {langBadge}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginBlockStart: '0.15rem' }}>
                    {book.author} · {getProgressTimeLabel(book)} · {getModeLabel(book.readingMode)}
                    {ideasKept > 0 ? ` · ${ideasKept} ${ideasKept === 1 ? 'idea' : 'ideas'} kept` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', flexShrink: 0, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    aria-label={`Collection for ${book.title}`}
                    value={book.collectionId && validColIds.has(book.collectionId) ? book.collectionId : ''}
                    onChange={(e) => onMoveBookToCollection(book.id, e.target.value || null)}
                    style={{
                      padding: '0.28rem 0.5rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border-hairline)',
                      background: 'var(--bg-paper)',
                      color: 'var(--ink-secondary)',
                      fontSize: '0.74rem',
                      maxInlineSize: '175px',
                    }}
                  >
                    <option value="">Unsorted</option>
                    {collectionOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {book.finished ? (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onReviewTakeaways(book)}>
                      <Brain size={12} /> Review Takeaways
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenBook(book.id)}>
                      {book.progressPct > 0 ? 'Continue' : 'Read'}
                    </button>
                  )}
                  {confirmDeleteId === book.id ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ background: '#b93829', color: '#fff', borderColor: '#b93829' }}
                      onClick={() => {
                        onDeleteBook(book.id);
                        setConfirmDeleteId(null);
                      }}
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Remove ${book.title}`}
                      onClick={() => setConfirmDeleteId(book.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
