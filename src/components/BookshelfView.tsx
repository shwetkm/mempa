import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Inbox,
  Layers,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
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
import { PlanPicker, type PickRequest } from './PlanPicker';
import { ShelvesDialog } from './ShelvesDialog';
import { formatCommitmentDate, getActiveCommitmentForBook } from '../lib/commitments';
import type { ImportSourceTab } from './AddBookDialog';
import {
  getBookCollectionIds,
  getReadingStatus,
  inferSourceType,
  SOURCE_TYPE_META,
} from '../lib/coach';
import {
  buildCollectionTree,
  flattenCollectionOptions,
  getDescendantCollectionIds,
  type CollectionTreeNode,
} from '../lib/collections';
import { detectIndicScriptClass } from '../lib/indicTypography';
import {
  assessBookWithPersonalization,
  type PersonalizationProfile,
} from '../lib/personalizationMemory';
import { useT } from '../lib/uiText';
import { MarginTickRuler, type CompanionVoiceState } from './MempaCompanionVisuals';

type BookshelfViewProps = {
  books: Book[];
  readingCommitments?: ReadingCommitment[];
  recalls: RecallSession[];
  assistantThreads: AssistantConversation[];
  userMemories?: UserMemory[];
  personalizationProfile?: PersonalizationProfile;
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
  onRenameCollection: (collectionId: string, newName: string) => void;
  onMoveCollection: (collectionId: string, newParentId: string | null) => void;
  onDeleteCollection: (collectionId: string) => void;
  onShiftCollection: (collectionId: string, by: -1 | 1) => void;
  onAddBooksToCollection: (bookIds: string[], collectionId: string) => void;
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

type SimpleStatusFilter = 'all' | 'reading' | 'saved' | 'done' | 'archived';

const TONE_DOT: Record<Book['coverTone'], string> = {
  forest: '#1B4332',
  amber: '#C49A28',
  terracotta: '#B84A39',
  indigo: '#435399',
  plum: '#7D4A73',
};

const TONE_CYCLE: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

export function BookshelfView({
  books,
  readingCommitments = [],
  personalizationProfile,
  collections,
  selectedCollectionId,
  onOpenCommitment,
  onOpenBacklogReset,
  onSelectCollection,
  onCreateCollection,
  onRenameCollection,
  onMoveCollection,
  onDeleteCollection,
  onShiftCollection,
  onAddBooksToCollection,
  onToggleBookCollection,
  onUpdateBookMeta,
  onOpenBook,
  onOpenAddBook,
  onToggleFinishBook,
  onDeleteBook,
}: BookshelfViewProps) {
  const t = useT();
  const [statusFilter, setStatusFilter] = useState<SimpleStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [collapsedColIds, setCollapsedColIds] = useState<Set<string>>(() => new Set());
  const [isEditingShelves, setIsEditingShelves] = useState(false);
  const [request, setRequest] = useState<PickRequest | null>(null);

  const validColIds = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const activeBooks = useMemo(() => books.filter((b) => !b.archived), [books]);
  const archivedCount = useMemo(() => books.filter((b) => Boolean(b.archived)).length, [books]);

  /** What is on the chosen shelf, and on the shelves inside it. */
  const shelfBooks = useMemo(() => {
    if (selectedCollectionId === 'all') return activeBooks;
    const allowed = getDescendantCollectionIds(collections, selectedCollectionId);
    return activeBooks.filter((b) => {
      const ids = getBookCollectionIds(b);
      return selectedCollectionId === '__unsorted__' ? !ids.some((id) => validColIds.has(id)) : ids.some((id) => allowed.has(id));
    });
  }, [activeBooks, collections, selectedCollectionId, validColIds]);

  const counts = useMemo(() => {
    let reading = 0;
    let saved = 0;
    let done = 0;
    for (const b of shelfBooks) {
      const s = getReadingStatus(b);
      if (s === 'reading') reading += 1;
      else if (s === 'finished') done += 1;
      else saved += 1;
    }
    return { reading, saved, done };
  }, [shelfBooks]);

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

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const basePool = statusFilter === 'archived' ? books.filter((b) => b.archived) : activeBooks;

    return basePool.filter((b) => {
      // Collection filter
      if (selectedCollectionId === '__unsorted__') {
        const ids = getBookCollectionIds(b).filter((cid) => validColIds.has(cid));
        if (ids.length > 0) return false;
      } else if (selectedCollectionId !== 'all') {
        const allowed = getDescendantCollectionIds(collections, selectedCollectionId);
        const ids = getBookCollectionIds(b);
        if (!ids.some((cid) => allowed.has(cid))) return false;
      }

      // Simple status filter
      if (statusFilter !== 'all' && statusFilter !== 'archived') {
        const s = getReadingStatus(b);
        if (statusFilter === 'reading' && s !== 'reading') return false;
        if (statusFilter === 'saved' && s !== 'to_read' && s !== 'planned') return false;
        if (statusFilter === 'done' && s !== 'finished') return false;
      }

      if (!q) return true;
      return `${b.title} ${b.author} ${b.category || ''}`.toLowerCase().includes(q);
    });
  }, [activeBooks, books, collections, query, selectedCollectionId, statusFilter, validColIds]);

  const toggleColExpand = (id: string) => {
    setCollapsedColIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addShelf = (name: string, insideOf: string | null) => onCreateCollection(name, insideOf, TONE_CYCLE[collections.length % TONE_CYCLE.length]);
  const shelf = collections.find((c) => c.id === selectedCollectionId);
  const pickForShelf = (into: Collection) =>
    setRequest({
      title: t(`Add to “${into.name}”`, `“${into.name}” mein daalo`),
      action: t('Add to this shelf', 'Is shelf mein daalo'),
      isMany: true,
      hide: activeBooks.filter((b) => getBookCollectionIds(b).includes(into.id)).map((b) => b.id),
      onPick: (ids) => {
        setRequest(null);
        onAddBooksToCollection(ids, into.id);
      },
    });

  const renderTreeNode = (node: CollectionTreeNode) => {
    const { collection, depth, totalCount, children } = node;
    const isActive = selectedCollectionId === collection.id;
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedColIds.has(collection.id);

    return (
      <div key={collection.id}>
        <div className="rail-col-row" style={{ paddingInlineStart: `${depth * 13}px` }}>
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
            <span style={{ inlineSize: '14px', flexShrink: 0 }} />
          )}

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
        </div>

        {hasChildren && !isCollapsed && (
          <div>{children.map((ch) => renderTreeNode(ch))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="page-container">
      <div className="library-v2-layout">
        {/* Left Collections Rail (Clean & Always Visible on Desktop) */}
        <aside className="library-collections-rail" aria-label="Collections">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBlockEnd: '0.45rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', letterSpacing: '0.07em' }}>
              {t('Shelves', 'Shelves')}
            </span>
            <button type="button" className="recall-link shelf-edit" onClick={() => setIsEditingShelves(true)}>
              <Pencil size={14} aria-hidden="true" /> {t('Edit', 'Badlo')}
            </button>
          </div>

          <button
            type="button"
            className={`rail-col-btn ${selectedCollectionId === 'all' ? 'active' : ''}`}
            onClick={() => onSelectCollection('all')}
          >
            <Layers size={13} aria-hidden="true" />
            <span className="rail-col-name">{t('All books', 'Sab books')}</span>
            <span className="rail-col-count">{activeBooks.length}</span>
          </button>

          {unsortedCount > 0 && (
            <button
              type="button"
              className={`rail-col-btn ${selectedCollectionId === '__unsorted__' ? 'active' : ''}`}
              onClick={() => onSelectCollection('__unsorted__')}
            >
              <Inbox size={13} aria-hidden="true" />
              <span className="rail-col-name">{t('No shelf', 'Bina shelf')}</span>
              <span className="rail-col-count">{unsortedCount}</span>
            </button>
          )}

          <div style={{ marginBlockStart: '0.45rem', display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
            {collectionTree.map((node) => renderTreeNode(node))}
          </div>

          <p style={{ margin: '0.85rem 0 0', fontSize: '0.74rem', color: 'var(--ink-muted)', lineHeight: 1.45 }}>
            {t('You can also ask Mempa to sort your books.', 'Mempa se bhi books lagwa sakte ho.')}
          </p>
        </aside>

        {/* Right Main Shelf */}
        <div style={{ flex: 1, minInlineSize: 0, display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {/* Clean Header Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <h1 className="today-display-h1" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 600 }}>
              {t('My books', 'Meri books')}
            </h1>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    insetInlineStart: '0.7rem',
                    insetBlockStart: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('Find a book', 'Book dhoondho')}
                  aria-label="Search library"
                  className="commitment-date-input"
                  style={{ paddingInlineStart: '2rem', inlineSize: '200px' }}
                />
              </div>

              {onOpenBacklogReset && activeBooks.filter((b) => !['reading', 'finished'].includes(getReadingStatus(b))).length >= 4 && (
                <button type="button" className="btn btn-soft btn-sm" onClick={onOpenBacklogReset}>
                  {t('Clear the pile', 'Dher saaf karo')}
                </button>
              )}

              <button type="button" className="btn btn-primary btn-sm shelf-add" onClick={() => onOpenAddBook('url')}>
                <Plus size={14} /> {t('Add', 'Daalo')}
              </button>
            </div>
          </div>

          {shelf && (
            <div className="shelf-bar">
              <h2>{shelf.name}</h2>
              <button type="button" className="btn btn-sm" onClick={() => pickForShelf(shelf)}>
                <Plus size={15} aria-hidden="true" /> {t('Put books here', 'Yahan books rakho')}
              </button>
            </div>
          )}

          {/* Mobile Collection Pills (only shown on small viewports where rail hides) */}
          <div className="library-mobile-col-strip" aria-label="Collections filter">
            <button
              type="button"
              className={`commitment-chip ${selectedCollectionId === 'all' ? 'selected' : ''}`}
              onClick={() => onSelectCollection('all')}
            >
              {t('All shelves', 'Sab shelves')}
            </button>
            {collectionOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`commitment-chip ${selectedCollectionId === opt.id ? 'selected' : ''}`}
                onClick={() => onSelectCollection(opt.id)}
              >
                {opt.label.trim()}
              </button>
            ))}
            <button type="button" className="commitment-chip" onClick={() => setIsEditingShelves(true)}>
              <Pencil size={14} aria-hidden="true" /> {t('Edit shelves', 'Shelves badlo')}
            </button>
          </div>

          {/* 3 Clean Status Pills (+ quiet Archived link if any) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }} role="tablist" aria-label="Reading state">
              {(
                [
                  ['all', `${t('All', 'Sab')} ${shelfBooks.length}`],
                  ['reading', `${t('Reading', 'Padh rahe')} ${counts.reading}`],
                  ['saved', `${t('Not started', 'Shuru nahi')} ${counts.saved}`],
                  ['done', `${t('Finished', 'Poori')} ${counts.done}`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === key}
                  className={`commitment-chip ${statusFilter === key ? 'selected' : ''}`}
                  onClick={() => setStatusFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {archivedCount > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{
                  fontSize: '0.76rem',
                  color: statusFilter === 'archived' ? 'var(--brand-coral)' : 'var(--ink-muted)',
                }}
                onClick={() => setStatusFilter(statusFilter === 'archived' ? 'all' : 'archived')}
              >
                <Archive size={13} /> Archived ({archivedCount})
              </button>
            )}
          </div>

          {/* Clean Editorial Book Grid */}
          {filteredBooks.length === 0 ? (
            <div className="surface-card" style={{ padding: '2.25rem 1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem' }}>
              <BookOpen size={24} style={{ color: 'var(--ink-muted)' }} />
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem' }}>
                Nothing here yet
              </strong>
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)', maxInlineSize: '360px' }}>
                {t('Add a link, a PDF or a paper book.', 'Link, PDF ya kaagaz wali book daalo.')}
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAddBook('url')}>
                <Plus size={14} /> Add something to read
              </button>
            </div>
          ) : (
            <div className="library-simple-grid">
              {filteredBooks.map((book) => {
                const commitment = getActiveCommitmentForBook(readingCommitments, book.id);
                const bookCols = getBookCollectionIds(book);
                const status = getReadingStatus(book);
                const isMenuOpen = openMenuId === book.id;
                const priorityMatch =
                  status !== 'finished' && !book.archived && personalizationProfile && personalizationProfile.priorities.length > 0
                    ? assessBookWithPersonalization(book, personalizationProfile).matchedPriority
                    : null;

                return (
                  <article key={book.id} className="library-simple-card">
                    <div
                      role="button"
                      tabIndex={0}
                      className="library-simple-card-main"
                      onClick={() => onOpenBook(book.id, false)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenBook(book.id, false);
                        }
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <span className="font-mono-sm" style={{ color: commitment ? 'var(--brand-coral)' : 'var(--ink-muted)', textTransform: 'uppercase' }}>
                          {commitment
                            ? (commitment.targetDate ? t(`by ${formatCommitmentDate(commitment.targetDate)}`, `${formatCommitmentDate(commitment.targetDate)} tak`) : t('In your plan', 'Plan mein'))
                            : SOURCE_TYPE_META[inferSourceType(book)].shortLabel}
                        </span>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {priorityMatch && (
                            <span
                              className="library-priority-pill"
                              title={priorityMatch}
                            >
                              {t('For your goal', 'Aapke goal ke liye')}
                            </span>
                          )}
                          <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                            {status === 'finished' ? t('Finished', 'Poori') : book.progressPct > 0 ? `${book.progressPct}%` : t('Not started', 'Shuru nahi')}
                          </span>
                        </div>
                      </div>

                      <h3
                        className={detectIndicScriptClass(book.title)}
                        style={{
                          margin: '0.2rem 0 0',
                          fontFamily: 'var(--font-serif)',
                          fontSize: '1.12rem',
                          fontWeight: 600,
                          lineHeight: 1.3,
                          color: 'var(--ink-primary)',
                        }}
                      >
                        {book.title}
                      </h3>

                      <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                        {book.author}
                      </span>

                      <div style={{ marginBlockStart: 'auto', paddingBlockStart: '0.45rem' }}>
                        <MarginTickRuler pct={book.progressPct} />
                      </div>
                    </div>

                    {/* Minimal Card Footer: Open + 4-Item Overflow Menu */}
                    <div className="library-simple-card-foot">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '0.15rem 0.35rem', color: 'var(--brand-forest)', fontWeight: 600, fontSize: '0.78rem' }}
                        onClick={() => onOpenBook(book.id, false)}
                      >
                        {book.progressPct > 0 && !book.finished ? t('Continue', 'Aage padho') : t('Read', 'Padho')}
                      </button>

                      <div style={{ position: 'relative' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.2rem' }}
                          aria-label={`More options for ${book.title}`}
                          aria-expanded={isMenuOpen}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setOpenMenuId(isMenuOpen ? null : book.id);
                          }}
                        >
                          <MoreHorizontal size={15} />
                        </button>

                        {isMenuOpen && (
                          <div className="reader-popover reader-popover-right" role="menu" style={{ minInlineSize: '205px' }}>
                            {onOpenCommitment && !book.finished && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: 'flex-start', color: 'var(--brand-coral)' }}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onOpenCommitment(book);
                                }}
                              >
                                <Calendar size={13} /> {commitment ? t('Change your plan', 'Plan badlo') : t('Add to your plan', 'Plan mein daalo')}
                              </button>
                            )}

                            {collectionOptions.length > 0 && (
                              <div style={{ padding: '0.25rem 0.3rem', borderBlockStart: '1px solid var(--border-hairline)', borderBlockEnd: '1px solid var(--border-hairline)', marginBlock: '0.2rem' }}>
                                <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', display: 'block', marginBlockEnd: '0.25rem' }}>
                                  {t('Shelves', 'Shelves')}
                                </span>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', maxBlockSize: '120px', overflowY: 'auto' }}>
                                  {collectionOptions.map((opt) => {
                                    const active = bookCols.includes(opt.id);
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        className={`btn btn-sm ${active ? 'btn-soft' : 'btn-ghost'}`}
                                        style={{ justifyContent: 'flex-start', fontSize: '0.75rem', padding: '0.18rem 0.4rem' }}
                                        onClick={() => onToggleBookCollection(book.id, opt.id)}
                                      >
                                        {active ? '✓ ' : '+ '}{opt.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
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
                              <CheckCircle2 size={13} /> {book.finished ? 'Not finished yet' : 'I finished it'}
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
                              {book.archived ? 'Restore' : 'Archive'}
                            </button>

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
                                Confirm remove
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: 'flex-start', color: 'var(--brand-coral)' }}
                                onClick={() => setConfirmDeleteId(book.id)}
                              >
                                <Trash2 size={13} /> Remove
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
          )}
        </div>
      </div>
      <ShelvesDialog
        isOpen={isEditingShelves}
        onClose={() => setIsEditingShelves(false)}
        shelves={collections}
        books={activeBooks}
        onCreate={addShelf}
        onRename={onRenameCollection}
        onPutInside={onMoveCollection}
        onShift={onShiftCollection}
        onDelete={onDeleteCollection}
      />
      <PlanPicker
        request={request}
        books={activeBooks}
        onAddNew={() => {
          setRequest(null);
          onOpenAddBook('url');
        }}
        onClose={() => setRequest(null)}
      />
    </div>
  );
}
