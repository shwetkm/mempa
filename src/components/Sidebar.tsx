import { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Globe,
  Inbox,
  Library,
  Lightbulb,
  MessageSquareText,
  Moon,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { AppTheme, Book, Collection, NavTab, ReadingGoal, ReadingMode, RecallSession } from '../types/mempa';
import { getBookCollectionIds } from '../lib/coach';
import { getIdeasKeptCount } from '../lib/gamification';
import { buildCollectionTree, flattenCollectionOptions, type CollectionTreeNode } from '../lib/collections';

type SidebarProps = {
  activeTab: NavTab;
  activeBookId: string;
  selectedCollectionId: string;
  collections: Collection[];
  books: Book[];
  recalls: RecallSession[];
  goal: ReadingGoal;
  daysReadThisWeek: number;
  dueCount: number;
  appTheme: AppTheme;
  mobileOpen: boolean;
  onSelectTab: (tab: NavTab) => void;
  onSelectCollection: (collectionId: string) => void;
  onCreateCollection: (
    name: string,
    parentId?: string | null,
    tone?: Book['coverTone'],
    defaultReadingMode?: ReadingMode,
  ) => string;
  onDeleteCollection: (collectionId: string) => void;
  onOpenPersonalize: () => void;
  onOpenBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onToggleAppTheme: () => void;
  onOpenSettings: () => void;
};

const TONE_DOT: Record<Book['coverTone'], string> = {
  forest: '#176B53',
  amber: '#D9822B',
  terracotta: '#D45B43',
  indigo: '#38558C',
  plum: '#894579',
};

const TONE_CYCLE: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

export function Sidebar({
  activeTab,
  activeBookId,
  selectedCollectionId,
  collections,
  books,
  recalls,
  goal,
  daysReadThisWeek,
  dueCount,
  appTheme,
  mobileOpen,
  onSelectTab,
  onSelectCollection,
  onCreateCollection,
  onDeleteCollection,
  onOpenPersonalize,
  onOpenBook,
  onDeleteBook,
  onToggleAppTheme,
  onOpenSettings,
}: SidebarProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteColId, setConfirmDeleteColId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [addingUnderParentId, setAddingUnderParentId] = useState<string | null | undefined>(undefined);
  const [showTopCreator, setShowTopCreator] = useState(false);
  const [topCreatorParentId, setTopCreatorParentId] = useState<string>('');
  const [newColName, setNewColName] = useState('');

  const goalPct = Math.min(100, Math.round((goal.booksFinished / Math.max(1, goal.targetBooks)) * 100));
  const ideasKept = getIdeasKeptCount(recalls, books);

  const activeBooks = useMemo(() => books.filter((b) => !b.archived), [books]);
  const tree = useMemo(() => buildCollectionTree(collections, activeBooks), [collections, activeBooks]);
  const flatOptions = useMemo(() => flattenCollectionOptions(collections, activeBooks), [collections, activeBooks]);
  const validColIds = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const unsortedCount = useMemo(
    () =>
      activeBooks.filter((b) => {
        const ids = getBookCollectionIds(b).filter((cid) => validColIds.has(cid));
        return ids.length === 0;
      }).length,
    [activeBooks, validColIds],
  );

  // Recent 4 opened active reads for 1-click resume
  const recentReads = useMemo(
    () =>
      [...activeBooks]
        .sort((a, b) => Date.parse(b.lastOpenedAt || '') - Date.parse(a.lastOpenedAt || ''))
        .slice(0, 4),
    [activeBooks],
  );

  const toggleExpand = (colId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(colId)) next.delete(colId);
      else next.add(colId);
      return next;
    });
  };

  const handleSubmitNewCol = (explicitParentId?: string | null) => {
    const cleaned = newColName.trim();
    if (!cleaned) return;
    const parentId =
      explicitParentId !== undefined ? explicitParentId : addingUnderParentId ?? null;
    const tone = TONE_CYCLE[collections.length % TONE_CYCLE.length];
    const newId = onCreateCollection(cleaned, parentId, tone);
    if (parentId) {
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
    setNewColName('');
    setAddingUnderParentId(undefined);
    setShowTopCreator(false);
    if (newId) onSelectCollection(newId);
  };

  const renderTreeNode = (node: CollectionTreeNode) => {
    const { collection, depth, totalCount, children } = node;
    const isActive = activeTab === 'library' && selectedCollectionId === collection.id;
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedIds.has(collection.id);

    return (
      <div key={collection.id}>
        <div
          className="sidebar-book-row"
          style={{ paddingInlineStart: `${depth * 14}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              className="sidebar-tree-caret"
              aria-label={isCollapsed ? `Expand ${collection.name}` : `Collapse ${collection.name}`}
              onClick={() => toggleExpand(collection.id)}
            >
              {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            </button>
          ) : (
            <span style={{ inlineSize: '16px', flexShrink: 0 }} />
          )}

          <button
            type="button"
            className={`sidebar-book-btn ${isActive ? 'active' : ''}`}
            onClick={() => onSelectCollection(collection.id)}
            style={{ paddingInlineStart: '0.35rem' }}
          >
            <span className="book-dot" style={{ background: TONE_DOT[collection.tone] }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
              {collection.name}
            </span>
            {totalCount > 0 && (
              <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>{totalCount}</span>
            )}
          </button>

          {confirmDeleteColId === collection.id ? (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#b93829', color: '#fff', borderColor: '#b93829', padding: '0.14rem 0.36rem', fontSize: '0.66rem', flexShrink: 0 }}
              onClick={() => {
                onDeleteCollection(collection.id);
                setConfirmDeleteColId(null);
              }}
            >
              Remove
            </button>
          ) : (
            <div className="sidebar-col-actions">
              <button
                type="button"
                className="sidebar-col-add"
                title={`Create nested sub-collection inside ${collection.name}`}
                aria-label={`Add sub-collection inside ${collection.name}`}
                onClick={() => {
                  setShowTopCreator(false);
                  setAddingUnderParentId(addingUnderParentId === collection.id ? undefined : collection.id);
                  setNewColName('');
                }}
              >
                <FolderPlus size={12} />
              </button>
              <button
                type="button"
                className="sidebar-book-del"
                title={`Remove ${collection.name}`}
                aria-label={`Remove ${collection.name}`}
                onClick={() => setConfirmDeleteColId(collection.id)}
              >
                <Trash2 size={11} />
              </button>
            </div>
          )}
        </div>

        {/* Inline Sub-Collection Input right under parent */}
        {addingUnderParentId === collection.id && (
          <div style={{ display: 'flex', gap: '0.25rem', padding: '0.3rem 0.2rem 0.3rem', paddingInlineStart: `${(depth + 1) * 14 + 16}px` }}>
            <input
              type="text"
              autoFocus
              placeholder={`Sub-collection in ${collection.name}…`}
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmitNewCol();
                if (e.key === 'Escape') setAddingUnderParentId(undefined);
              }}
              style={{
                flex: 1,
                minInlineSize: 0,
                padding: '0.3rem 0.5rem',
                borderRadius: '7px',
                border: '1px solid var(--brand-forest)',
                background: 'var(--bg-card)',
                fontSize: '0.76rem',
              }}
            />
            <button type="button" className="btn btn-primary btn-sm" style={{ padding: '0.2rem 0.45rem', fontSize: '0.7rem' }} onClick={() => handleSubmitNewCol()}>
              Add
            </button>
            <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.18rem' }} onClick={() => setAddingUnderParentId(undefined)} aria-label="Cancel">
              <X size={12} />
            </button>
          </div>
        )}

        {hasChildren && !isCollapsed && children.map(renderTreeNode)}
      </div>
    );
  };

  return (
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Primary">
      <div className="brand-row">
        <div className="brand-lockup">
          <div className="brand-mark">m</div>
          <span className="brand-name">
            mempa<span className="brand-dot">.</span>
          </span>
        </div>
      </div>

      {/* Calm Reading Rhythm Card (supportive intention, never a punitive streak contract) */}
      <button
        type="button"
        className="goal-widget"
        onClick={onOpenSettings}
        style={{ textAlign: 'left', inlineSize: '100%' }}
        title="Edit reading rhythm, personal context & settings"
      >
        <div className="goal-widget-top">
          <span className="pill pill-sage">
            <CalendarDays size={12} /> {daysReadThisWeek} of 7 days this week
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
            {goal.dailyGoalMinutes}m goal
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', fontWeight: 600 }}>
          <span>
            {goal.booksFinished}/{goal.targetBooks} finished
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: 'var(--brand-forest)' }}>
            <Lightbulb size={12} /> {ideasKept} ideas kept
          </span>
        </div>

        <div className="goal-bar-track" aria-label="Yearly reading goal progress">
          <div className="goal-bar-fill" style={{ width: `${goalPct}%` }} />
        </div>
      </button>

      <div className="nav-section-label">Destinations</div>
      <nav className="nav-list" aria-label="Primary">
        <button
          type="button"
          className={`nav-btn ${activeTab === 'today' ? 'active' : ''}`}
          aria-current={activeTab === 'today' ? 'page' : undefined}
          onClick={() => onSelectTab('today')}
        >
          <Sun size={16} />
          <span>Today</span>
          {dueCount > 0 && <span className="nav-count">1 due</span>}
        </button>

        <button
          type="button"
          className={`nav-btn ${activeTab === 'library' && selectedCollectionId === 'all' ? 'active' : ''}`}
          aria-current={activeTab === 'library' && selectedCollectionId === 'all' ? 'page' : undefined}
          onClick={() => onSelectTab('library')}
        >
          <Library size={16} />
          <span>Library</span>
          <span className="nav-count">{activeBooks.length}</span>
        </button>

        <button
          type="button"
          className={`nav-btn ${activeTab === 'assistant' ? 'active' : ''}`}
          aria-current={activeTab === 'assistant' ? 'page' : undefined}
          onClick={() => onSelectTab('assistant')}
        >
          <MessageSquareText size={16} />
          <span>Assistant</span>
        </button>
      </nav>

      {/* Nested Collections Tree (like original Mempa!) */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingInlineEnd: '0.2rem' }}>
        <div className="nav-section-label">Collections</div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.1rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: '0.18rem 0.32rem', fontSize: '0.7rem', color: 'var(--brand-forest)' }}
            title="Design nested collections from your reading interests"
            aria-label="Personalize collections"
            onClick={onOpenPersonalize}
          >
            <Sparkles size={12} />
          </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0.18rem 0.32rem', fontSize: '0.7rem' }}
              title="New collection or nested sub-collection"
              aria-label="New collection or nested sub-collection"
              onClick={() => {
                setAddingUnderParentId(undefined);
                setShowTopCreator((v) => {
                  const next = !v;
                  if (next) {
                    const activeValid =
                      selectedCollectionId !== 'all' &&
                      selectedCollectionId !== '__unsorted__' &&
                      validColIds.has(selectedCollectionId);
                    setTopCreatorParentId(activeValid ? selectedCollectionId : '');
                    setNewColName('');
                  }
                  return next;
                });
              }}
            >
              <Plus size={13} />
            </button>
          </div>
        </div>

      {showTopCreator && (
        <div className="sidebar-new-col-card">
          <input
            type="text"
            autoFocus
            placeholder="Collection name…"
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSubmitNewCol(topCreatorParentId || null);
              if (e.key === 'Escape') setShowTopCreator(false);
            }}
            style={{
              inlineSize: '100%',
              padding: '0.34rem 0.52rem',
              borderRadius: '7px',
              border: '1px solid var(--brand-forest)',
              background: 'var(--bg-card)',
              fontSize: '0.78rem',
            }}
          />
          <select
            aria-label="Parent collection"
            value={topCreatorParentId}
            onChange={(e) => setTopCreatorParentId(e.target.value)}
            style={{
              inlineSize: '100%',
              padding: '0.3rem 0.45rem',
              borderRadius: '7px',
              border: '1px solid var(--border-hairline)',
              background: 'var(--bg-paper)',
              color: 'var(--ink-secondary)',
              fontSize: '0.73rem',
            }}
          >
            <option value="">Place at: Top-level</option>
            {flatOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Nest inside: {opt.label}
              </option>
            ))}
          </select>
          <div style={{ display: 'flex', gap: '0.3rem', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0.2rem 0.45rem', fontSize: '0.7rem' }}
              onClick={() => setShowTopCreator(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ padding: '0.2rem 0.55rem', fontSize: '0.72rem' }}
              onClick={() => handleSubmitNewCol(topCreatorParentId || null)}
            >
              Create
            </button>
          </div>
        </div>
      )}

      <div className="nav-list">
        {tree.map(renderTreeNode)}

        {unsortedCount > 0 && (
          <div className="sidebar-book-row">
            <span style={{ inlineSize: '16px', flexShrink: 0 }} />
            <button
              type="button"
              className={`sidebar-book-btn ${activeTab === 'library' && selectedCollectionId === '__unsorted__' ? 'active' : ''}`}
              onClick={() => onSelectCollection('__unsorted__')}
              style={{ paddingInlineStart: '0.35rem' }}
            >
              <Inbox size={12} color="var(--ink-muted)" />
              <span style={{ flex: 1 }}>Unsorted</span>
              <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>{unsortedCount}</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact Recent Reads (Books, PDFs & Articles) */}
      {recentReads.length > 0 && (
        <>
          <div className="nav-section-label">Recent Reads</div>
          <div className="nav-list">
            {recentReads.map((book) => (
              <div key={book.id} className="sidebar-book-row">
                <button
                  type="button"
                  className={`sidebar-book-btn ${activeTab === 'reader' && activeBookId === book.id ? 'active' : ''}`}
                  onClick={() => onOpenBook(book.id)}
                >
                  {book.sourceKind === 'web-article' ? (
                    <Globe size={11} color="var(--brand-amber)" style={{ flexShrink: 0 }} />
                  ) : (
                    <span className="book-dot" style={{ background: TONE_DOT[book.coverTone] }} />
                  )}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                    {book.finished ? '✓ ' : ''}
                    {book.title}
                  </span>
                </button>
                {confirmDeleteId === book.id ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#b93829', color: '#fff', borderColor: '#b93829', padding: '0.16rem 0.4rem', fontSize: '0.68rem', flexShrink: 0 }}
                    onClick={() => {
                      onDeleteBook(book.id);
                      setConfirmDeleteId(null);
                    }}
                  >
                    Delete
                  </button>
                ) : (
                  <button
                    type="button"
                    className="sidebar-book-del"
                    title={`Remove ${book.title}`}
                    aria-label={`Remove ${book.title}`}
                    onClick={() => setConfirmDeleteId(book.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="sidebar-footer">
        <button
          type="button"
          className="btn btn-sm"
          onClick={onToggleAppTheme}
          style={{ justifyContent: 'flex-start' }}
          title="Switch between Daylight Editorial and Candlelight Night"
        >
          {appTheme === 'daylight' ? (
            <>
              <Moon size={13} color="#d9822b" /> Candlelight Night
            </>
          ) : (
            <>
              <Sun size={13} color="#f0b154" /> Sunlit Daylight
            </>
          )}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onOpenSettings}
          style={{ justifyContent: 'flex-start' }}
        >
          <Settings size={13} /> Settings &amp; Memory
        </button>
      </div>
    </aside>
  );
}
