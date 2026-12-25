import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderPlus,
  Globe,
  Inbox,
  Library,
  Menu,
  MessageSquareText,
  Moon,
  Plus,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppTheme,
  Book,
  Collection,
  LanguagePreferences,
  NavTab,
  ReadingMode,
} from '../types/mempa';
import type { ImportSourceTab } from './AddBookDialog';
import { getBookCollectionIds } from '../lib/coach';
import {
  buildCollectionTree,
  flattenCollectionOptions,
  type CollectionTreeNode,
} from '../lib/collections';
import { deriveImplicitMultilingualContext } from '../lib/indicTypography';
import { OrganicThreadMark, ThoughtTrailLogo } from './BrandMarks';

type EditorialLeftNavProps = {
  activeTab: NavTab;
  selectedCollectionId: string;
  collections: Collection[];
  books: Book[];
  activeBook?: Book | null;
  languagePreferences?: LanguagePreferences;
  dueCount: number;
  appTheme: AppTheme;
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
  onOpenAddBook: (mode: ImportSourceTab) => void;
  onToggleAppTheme: () => void;
  onOpenSettings: () => void;
};

const TONE_DOT: Record<Book['coverTone'], string> = {
  forest: '#1B4332',
  amber: '#C49A28',
  terracotta: '#B84A39',
  indigo: '#435399',
  plum: '#7D4A73',
};

const TONE_CYCLE: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

const NAV_ITEMS: Array<{
  id: Exclude<NavTab, 'reader'>;
  label: string;
  icon: typeof CalendarDays;
}> = [
  { id: 'today', label: 'Today', icon: CalendarDays },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'assistant', label: 'Assistant', icon: MessageSquareText },
];

export function EditorialLeftNav({
  activeTab,
  selectedCollectionId,
  collections,
  books,
  activeBook,
  languagePreferences,
  dueCount,
  appTheme,
  onSelectTab,
  onSelectCollection,
  onCreateCollection,
  onDeleteCollection,
  onOpenPersonalize,
  onOpenAddBook,
  onToggleAppTheme,
  onOpenSettings,
}: EditorialLeftNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [addChooserOpen, setAddChooserOpen] = useState(false);
  const addChooserRef = useRef<HTMLDivElement | null>(null);

  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteColId, setConfirmDeleteColId] = useState<string | null>(null);
  const [showCreator, setShowCreator] = useState(false);
  const [creatorParentId, setCreatorParentId] = useState<string>('');
  const [newColName, setNewColName] = useState('');

  useEffect(() => {
    if (!addChooserOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (addChooserRef.current && !addChooserRef.current.contains(e.target as Node)) {
        setAddChooserOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddChooserOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [addChooserOpen]);

  const activeBooks = useMemo(() => books.filter((b) => !b.archived), [books]);
  const tree = useMemo(
    () => buildCollectionTree(collections, activeBooks),
    [collections, activeBooks],
  );
  const flatOptions = useMemo(
    () => flattenCollectionOptions(collections, activeBooks),
    [collections, activeBooks],
  );
  const validColIds = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const unsortedCount = useMemo(
    () =>
      activeBooks.filter((b) => {
        const ids = getBookCollectionIds(b).filter((cid) => validColIds.has(cid));
        return ids.length === 0;
      }).length,
    [activeBooks, validColIds],
  );

  const langCtx = deriveImplicitMultilingualContext({
    languagePreferences,
    books,
    activeBook,
  });

  const toggleExpand = (colId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(colId)) next.delete(colId);
      else next.add(colId);
      return next;
    });
  };

  const handleSelectNav = (tab: NavTab) => {
    if (tab === 'library') onSelectCollection('all');
    onSelectTab(tab);
    setMobileOpen(false);
  };

  const handleSelectFolder = (colId: string) => {
    onSelectCollection(colId);
    onSelectTab('library');
    setMobileOpen(false);
  };

  const handleCreateFolder = () => {
    const cleaned = newColName.trim();
    if (!cleaned) return;
    const parentId = creatorParentId || null;
    const tone = TONE_CYCLE[collections.length % TONE_CYCLE.length];
    const createdId = onCreateCollection(cleaned, parentId, tone);
    if (parentId) {
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
    setNewColName('');
    setCreatorParentId('');
    setShowCreator(false);
    if (createdId) handleSelectFolder(createdId);
  };

  const renderTreeNode = (node: CollectionTreeNode) => {
    const { collection, depth, totalCount, children } = node;
    const isActive = activeTab === 'library' && selectedCollectionId === collection.id;
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedIds.has(collection.id);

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
              onClick={() => toggleExpand(collection.id)}
            >
              {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            </button>
          ) : (
            <span style={{ inlineSize: '16px', flexShrink: 0 }} />
          )}

          <button
            type="button"
            className={`rail-col-btn ${isActive ? 'active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => handleSelectFolder(collection.id)}
          >
            <span
              className="rail-col-dot"
              style={{ background: TONE_DOT[collection.tone] }}
              aria-hidden="true"
            />
            <span className="rail-col-name">{collection.name}</span>
            {totalCount > 0 && <span className="rail-col-count">{totalCount}</span>}
          </button>

          {confirmDeleteColId === collection.id ? (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                background: 'var(--brand-coral)',
                color: '#fff',
                borderColor: 'var(--brand-coral)',
                padding: '0.12rem 0.36rem',
                fontSize: '0.66rem',
                flexShrink: 0,
              }}
              onClick={() => {
                onDeleteCollection(collection.id);
                setConfirmDeleteColId(null);
              }}
            >
              Remove
            </button>
          ) : (
            <div className="rail-col-hover-actions">
              <button
                type="button"
                className="rail-col-mini-btn"
                title={`Add sub-collection inside ${collection.name}`}
                aria-label={`Add sub-collection inside ${collection.name}`}
                onClick={() => {
                  setCreatorParentId(collection.id);
                  setNewColName('');
                  setShowCreator(true);
                }}
              >
                <Plus size={11} />
              </button>
              <button
                type="button"
                className="rail-col-mini-btn"
                title={`Remove ${collection.name}`}
                aria-label={`Remove ${collection.name}`}
                onClick={() => setConfirmDeleteColId(collection.id)}
              >
                <Trash2 size={11} />
              </button>
            </div>
          )}
        </div>

        {hasChildren && !isCollapsed && children.map((child) => renderTreeNode(child))}
      </div>
    );
  };

  return (
    <>
      {/* Mobile Compact Top Bar (visible <= 960px) */}
      <div className="editorial-mobile-bar">
        <button
          type="button"
          className="editorial-icon-btn"
          aria-label="Open navigation and collections"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen(true)}
        >
          <Menu size={18} />
        </button>

        <button
          type="button"
          className="editorial-brand-btn"
          onClick={() => handleSelectNav('today')}
          aria-label="mempa home"
        >
          <ThoughtTrailLogo width={24} height={20} />
          <span className="editorial-brand-name" style={{ fontSize: '1.12rem' }}>mempa</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginInlineStart: 'auto' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onOpenAddBook('physical')}
          >
            <Plus size={14} /> Add
          </button>
          <button
            type="button"
            className="editorial-icon-btn"
            onClick={onToggleAppTheme}
            aria-label={appTheme === 'daylight' ? 'Switch to Candlelight dark theme' : 'Switch to Daylight theme'}
          >
            {appTheme === 'daylight' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </div>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="editorial-rail-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Editorial Navigation Rail with Always-Visible Collections */}
      <aside className={`editorial-left-rail ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Primary navigation and collections">
        {/* Brand Lockup + Add Chooser */}
        <div className="rail-header">
          <button
            type="button"
            className="editorial-brand-btn"
            onClick={() => handleSelectNav('today')}
            aria-label="mempa home"
          >
            <ThoughtTrailLogo />
            <span className="editorial-brand-name">mempa</span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
            <div ref={addChooserRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                aria-expanded={addChooserOpen}
                aria-haspopup="menu"
                onClick={() => setAddChooserOpen((v) => !v)}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add</span>
              </button>

              {addChooserOpen && (
                <div
                  className="add-chooser-popover"
                  role="menu"
                  aria-label="Add content options"
                  style={{ insetInlineStart: 0, insetInlineEnd: 'auto' }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="add-chooser-item"
                    onClick={() => {
                      setAddChooserOpen(false);
                      setMobileOpen(false);
                      onOpenAddBook('physical');
                    }}
                  >
                    <BookMarked size={15} color="var(--brand-forest)" aria-hidden="true" />
                    <div>
                      <div className="add-chooser-title">Add a book</div>
                      <div className="add-chooser-desc">Physical book, Kindle notes, or EPUB</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="add-chooser-item"
                    onClick={() => {
                      setAddChooserOpen(false);
                      setMobileOpen(false);
                      onOpenAddBook('url');
                    }}
                  >
                    <Globe size={15} color="var(--brand-forest)" aria-hidden="true" />
                    <div>
                      <div className="add-chooser-title">Paste a link</div>
                      <div className="add-chooser-desc">Web article, newsletter, or essay URL</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="add-chooser-item"
                    onClick={() => {
                      setAddChooserOpen(false);
                      setMobileOpen(false);
                      onOpenAddBook('pdf');
                    }}
                  >
                    <FileText size={15} color="var(--brand-forest)" aria-hidden="true" />
                    <div>
                      <div className="add-chooser-title">Upload a file</div>
                      <div className="add-chooser-desc">PDF, research paper, scanned page, or text</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="editorial-icon-btn rail-mobile-close"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Primary 3-Destination Navigation */}
        <nav className="rail-primary-nav" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isCurrent =
              activeTab === item.id &&
              (item.id !== 'library' || selectedCollectionId === 'all');
            return (
              <button
                key={item.id}
                type="button"
                className={`rail-nav-btn ${isCurrent ? 'active' : ''}`}
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => handleSelectNav(item.id)}
              >
                <Icon size={16} aria-hidden="true" />
                <span style={{ flex: 1, textAlign: 'left' }}>{item.label}</span>
                {isCurrent && <span className="editorial-nav-dot" aria-hidden="true" />}
                {item.id === 'assistant' && dueCount > 0 && !isCurrent && (
                  <span className="editorial-nav-due" title={`${dueCount} ready to revisit`}>
                    {dueCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Always-Visible Collections Tree */}
        <div className="rail-collections-section">
          <div className="rail-section-header">
            <span className="rail-section-label">Collections</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.15rem' }}>
              <button
                type="button"
                className="rail-col-mini-btn"
                title="New collection"
                aria-label="New collection"
                onClick={() => {
                  setCreatorParentId('');
                  setNewColName('');
                  setShowCreator((v) => !v);
                }}
              >
                <FolderPlus size={13} />
              </button>
              <button
                type="button"
                className="rail-col-mini-btn"
                title="Personalize collections"
                aria-label="Personalize collections"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenPersonalize();
                }}
              >
                <OrganicThreadMark state="connected" size="sm" />
              </button>
            </div>
          </div>

          {showCreator && (
            <div className="rail-creator-box">
              <input
                type="text"
                autoFocus
                placeholder="Collection name…"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateFolder();
                  if (e.key === 'Escape') setShowCreator(false);
                }}
                className="rail-creator-input"
              />
              <select
                aria-label="Parent collection"
                value={creatorParentId}
                onChange={(e) => setCreatorParentId(e.target.value)}
                className="rail-creator-select"
              >
                <option value="">Top-level collection</option>
                {flatOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    Inside: {opt.label}
                  </option>
                ))}
              </select>
              <div style={{ display: 'flex', gap: '0.3rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: '0.72rem', padding: '0.18rem 0.45rem' }}
                  onClick={() => setShowCreator(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ fontSize: '0.72rem', padding: '0.18rem 0.55rem' }}
                  disabled={!newColName.trim()}
                  onClick={handleCreateFolder}
                >
                  Create
                </button>
              </div>
            </div>
          )}

          <div className="rail-collections-list">
            <button
              type="button"
              className={`rail-col-btn ${activeTab === 'library' && selectedCollectionId === 'all' ? 'active' : ''}`}
              onClick={() => handleSelectFolder('all')}
            >
              <Library size={13} aria-hidden="true" style={{ opacity: 0.72 }} />
              <span className="rail-col-name">All Library</span>
              <span className="rail-col-count">{activeBooks.length}</span>
            </button>

            <button
              type="button"
              className={`rail-col-btn ${activeTab === 'library' && selectedCollectionId === '__unsorted__' ? 'active' : ''}`}
              onClick={() => handleSelectFolder('__unsorted__')}
            >
              <Inbox size={13} aria-hidden="true" style={{ opacity: 0.72 }} />
              <span className="rail-col-name">Unsorted</span>
              {unsortedCount > 0 && <span className="rail-col-count">{unsortedCount}</span>}
            </button>

            {tree.map((node) => renderTreeNode(node))}
          </div>
        </div>

        {/* Footer: Implicit Multilingual Chip + Theme & Settings */}
        <div className="rail-footer">
          <button
            type="button"
            className="rail-lang-chip"
            onClick={() => {
              setMobileOpen(false);
              onOpenSettings();
            }}
            title="Derived from your reading & explanation language preferences — click to adjust"
          >
            {langCtx.summaryText}
          </button>

          <div className="rail-footer-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ flex: 1, justifyContent: 'flex-start', fontSize: '0.78rem' }}
              onClick={onToggleAppTheme}
              aria-label={appTheme === 'daylight' ? 'Switch to Candlelight dark theme' : 'Switch to Daylight theme'}
            >
              {appTheme === 'daylight' ? <Moon size={14} /> : <Sun size={14} />}
              <span>{appTheme === 'daylight' ? 'Candlelight' : 'Daylight'}</span>
            </button>
            <button
              type="button"
              className="editorial-icon-btn"
              onClick={() => {
                setMobileOpen(false);
                onOpenSettings();
              }}
              aria-label="Settings and Memory"
              title="Settings & Memory"
            >
              <Settings size={15} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
