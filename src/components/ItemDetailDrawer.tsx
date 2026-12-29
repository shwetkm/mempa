import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useT } from '../lib/uiText';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Calendar,
  ExternalLink,
  Folder,
  Highlighter,
  Lightbulb,
  MessageSquare,
  MessageSquareText,
  Save,
  ShieldAlert,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AssistantConversation,
  Book,
  BookMetadata,
  Collection,
  ReadingCommitment,
  ReadingStatus,
  RecallSession,
  SourceType,
} from '../types/mempa';
import {
  getBookCollectionIds,
  getReadingStatus,
  inferSourceType,
  SOURCE_TYPE_META,
} from '../lib/coach';
import { flattenCollectionOptions } from '../lib/collections';
import { addTagToList, removeTagFromList } from '../lib/tags';
import { formatTimestamp } from '../lib/srs';

type ItemDetailDrawerProps = {
  book: Book | null;
  collections: Collection[];
  bookRecalls: RecallSession[];
  relatedThreads: AssistantConversation[];
  onClose: () => void;
  onOpenReader: (bookId: string) => void;
  onOpenAssistant: (bookId: string) => void;
  activeCommitment?: ReadingCommitment | null;
  onOpenCommitment?: (book: Book) => void;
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
  onToggleBookCollection: (bookId: string, collectionId: string) => void;
  onUpdateBookTags: (bookId: string, tags: string[]) => void;
  onDeleteBook: (bookId: string) => void;
};

const ALL_SOURCE_TYPES: SourceType[] = [
  'book_nonfiction',
  'fiction',
  'research_paper',
  'article_essay',
  'textbook_pdf',
  'physical_book',
];

export function ItemDetailDrawer({
  book,
  collections,
  bookRecalls,
  relatedThreads,
  onClose,
  onOpenReader,
  onOpenAssistant,
  activeCommitment = null,
  onOpenCommitment,
  onUpdateBookMeta,
  onToggleBookCollection,
  onUpdateBookTags,
  onDeleteBook,
}: ItemDetailDrawerProps) {
  const t = useT();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const [sectionTab, setSectionTab] = useState<'overview' | 'notes' | 'discussions'>('overview');
  const [sourceType, setSourceType] = useState<SourceType>('book_nonfiction');
  const [metaDraft, setMetaDraft] = useState<BookMetadata>({});
  const [tagDraft, setTagDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const flatCollections = useMemo(
    () => flattenCollectionOptions(collections, book ? [book] : []),
    [collections, book],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (book && !dialog.open) {
      setSourceType(inferSourceType(book));
      setMetaDraft({ ...(book.bookMetadata || {}) });
      setSectionTab('overview');
      setTagDraft('');
      setConfirmDelete(false);
      setSavedNotice(false);
      dialog.showModal();
    } else if (!book && dialog.open) {
      dialog.close();
    }
  }, [book?.id]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (!book) {
    return <dialog ref={dialogRef} className="mempa-dialog" />;
  }

  const status = getReadingStatus(book);
  const assignedColIds = new Set(getBookCollectionIds(book));
  const activeNotes = book.notes.filter((n) => !n.deleted);

  const handleStatusChange = (nextStatus: ReadingStatus) => {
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

  const handleSaveMetadata = () => {
    onUpdateBookMeta(book.id, {
      sourceType,
      bookMetadata: metaDraft,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog"
      style={{ inlineSize: 'min(760px, calc(100dvw - 1.5rem))' }}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <div style={{ minInlineSize: 0 }}>
          <div className="section-kicker">
            {SOURCE_TYPE_META[sourceType].label} · {book.progressPct}% complete
          </div>
          <h1 id={titleId} className="dialog-title" style={{ marginBlockStart: '0.12rem' }}>
            {book.title}
          </h1>
          <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginBlockStart: '0.15rem' }}>
            {book.author}
            {book.sourceUrl && (
              <>
                {' · '}
                <a href={book.sourceUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                  Original source <ExternalLink size={11} />
                </a>
              </>
            )}
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close item details">
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Primary Actions + Underline Detail Tabs (Stitch Direction A) */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
          <div className="underline-tabs" role="tablist" aria-label="Item detail sections" style={{ borderBlockEnd: 'none' }}>
            {(
              [
                ['overview', 'Source & Metadata'],
                ['notes', `Notes & Ideas (${book.highlights.length + activeNotes.length + bookRecalls.length})`],
                ['discussions', `AI Discussions (${relatedThreads.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={sectionTab === id}
                className={`underline-tab ${sectionTab === id ? 'active' : ''}`}
                onClick={() => setSectionTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', paddingBlockEnd: '0.45rem' }}>
            {onOpenCommitment && !book.finished && (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => {
                  onClose();
                  onOpenCommitment(book);
                }}
              >
                <Calendar size={13} /> {activeCommitment ? t('Change your plan', 'Plan badlo') : t('Add to your plan', 'Plan mein daalo')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onClose();
                onOpenAssistant(book.id);
              }}
            >
              <MessageSquareText size={13} /> Discuss
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                onClose();
                onOpenReader(book.id);
              }}
            >
              <BookOpen size={13} /> Open Reader
            </button>
          </div>
        </div>

        {/* TAB 1: SOURCE MODEL & COLLECTIONS */}
        {sectionTab === 'overview' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {/* Status & Source Type */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.7rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', fontSize: '0.76rem', fontWeight: 600 }}>
                Source Type (guides AI behavior)
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as SourceType)}
                  style={{ padding: '0.46rem 0.6rem', borderRadius: '9px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.82rem' }}
                >
                  {ALL_SOURCE_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {SOURCE_TYPE_META[st].label}
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--ink-muted)' }}>
                  {SOURCE_TYPE_META[sourceType].aiFocus}
                </span>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', fontSize: '0.76rem', fontWeight: 600 }}>
                Reading Status
                <select
                  value={status}
                  onChange={(e) => handleStatusChange(e.target.value as ReadingStatus)}
                  style={{ padding: '0.46rem 0.6rem', borderRadius: '9px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.82rem' }}
                >
                  <option value="reading">Reading Now</option>
                  <option value="planned">Planned</option>
                  <option value="to_read">Waiting</option>
                  <option value="finished">Completed</option>
                  <option value="archived">Archived</option>
                </select>
                <span style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--ink-muted)' }}>
                  Position: {book.format === 'physical_book' && book.totalPages ? `Page ${book.currentPage || 0} of ${book.totalPages}` : `${book.progressPct}% · ${book.chapterTitle}`}
                </span>
              </label>
            </div>

            {/* Source-Type-Specific Structured Metadata */}
            <div className="surface-card" style={{ padding: '0.9rem 1rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <strong style={{ fontSize: '0.82rem', color: 'var(--brand-forest)' }}>
                  {SOURCE_TYPE_META[sourceType].label} Details
                </strong>
                {savedNotice && <span className="pill pill-sage" style={{ fontSize: '0.68rem' }}>Saved</span>}
              </div>

              {sourceType === 'research_paper' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                    Research Question / Core Claim
                    <textarea
                      rows={2}
                      placeholder="What question does this paper investigate?"
                      value={metaDraft.researchQuestion || ''}
                      onChange={(e) => setMetaDraft((m) => ({ ...m, researchQuestion: e.target.value }))}
                      style={{ padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                    />
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.5rem' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                      Methodology
                      <input
                        type="text"
                        placeholder="e.g., Randomized trial, benchmark, heuristic"
                        value={metaDraft.methodology || ''}
                        onChange={(e) => setMetaDraft((m) => ({ ...m, methodology: e.target.value }))}
                        style={{ padding: '0.42rem 0.58rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                      Sample / Dataset
                      <input
                        type="text"
                        placeholder="e.g., 1,200 participants / MMLU"
                        value={metaDraft.datasetOrSample || ''}
                        onChange={(e) => setMetaDraft((m) => ({ ...m, datasetOrSample: e.target.value }))}
                        style={{ padding: '0.42rem 0.58rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                      />
                    </label>
                  </div>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                    Key Results / Findings
                    <textarea
                      rows={2}
                      placeholder="Main empirical results, effect sizes, or core outcomes"
                      value={metaDraft.results || ''}
                      onChange={(e) => setMetaDraft((m) => ({ ...m, results: e.target.value }))}
                      style={{ padding: '0.42rem 0.58rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                    Known Limitations
                    <input
                      type="text"
                      placeholder="Key caveats, sample bias, or open questions"
                      value={metaDraft.limitations || ''}
                      onChange={(e) => setMetaDraft((m) => ({ ...m, limitations: e.target.value }))}
                      style={{ padding: '0.42rem 0.58rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                    Key References / Related Papers
                    <input
                      type="text"
                      placeholder="Foundational citations or follow-up papers to read next"
                      value={metaDraft.references || ''}
                      onChange={(e) => setMetaDraft((m) => ({ ...m, references: e.target.value }))}
                      style={{ padding: '0.42rem 0.58rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                    />
                  </label>
                </div>
              )}

              {sourceType === 'fiction' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div style={{ padding: '0.55rem 0.72rem', borderRadius: '8px', background: 'var(--bg-amber-soft)', color: '#6b3e10', fontSize: '0.76rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <ShieldAlert size={14} />
                    <span>Spoiler boundary active: Assistant will not reveal plot events past your current reading position without asking first.</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.5rem' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                      Spoiler Boundary Position
                      <input
                        type="text"
                        placeholder={`e.g., Up to ${book.chapterTitle}`}
                        value={metaDraft.spoilerBoundaryLabel || ''}
                        onChange={(e) => setMetaDraft((m) => ({ ...m, spoilerBoundaryLabel: e.target.value }))}
                        style={{ padding: '0.42rem 0.58rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                      Characters / Places / Themes (comma-separated)
                      <input
                        type="text"
                        placeholder="e.g., Elizabeth, Pemberley, pride"
                        value={(metaDraft.charactersOrEntities || []).join(', ')}
                        onChange={(e) =>
                          setMetaDraft((m) => ({
                            ...m,
                            charactersOrEntities: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }))
                        }
                        style={{ padding: '0.42rem 0.58rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {sourceType === 'physical_book' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div style={{ padding: '0.55rem 0.72rem', borderRadius: '8px', background: 'var(--bg-sage-soft)', color: '#174434', fontSize: '0.76rem' }}>
                    Because mempa does not hold the full unseen text of a physical book, Assistant responses are grounded strictly in your notes, highlights, and scanned pages.
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.5rem' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                      Publisher
                      <input
                        type="text"
                        value={metaDraft.publisher || ''}
                        onChange={(e) => setMetaDraft((m) => ({ ...m, publisher: e.target.value }))}
                        style={{ padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                      Edition / ISBN
                      <input
                        type="text"
                        value={metaDraft.isbn || metaDraft.edition || ''}
                        onChange={(e) => setMetaDraft((m) => ({ ...m, isbn: e.target.value }))}
                        style={{ padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                      Shelf Location
                      <input
                        type="text"
                        value={metaDraft.shelfLocation || ''}
                        onChange={(e) => setMetaDraft((m) => ({ ...m, shelfLocation: e.target.value }))}
                        style={{ padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {(sourceType === 'book_nonfiction' || sourceType === 'article_essay' || sourceType === 'textbook_pdf') && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                    Publisher / Publication
                    <input
                      type="text"
                      placeholder="Publisher, journal, or site"
                      value={metaDraft.publisher || ''}
                      onChange={(e) => setMetaDraft((m) => ({ ...m, publisher: e.target.value }))}
                      style={{ padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', fontWeight: 600 }}>
                    Edition / Publication Date
                    <input
                      type="text"
                      placeholder="e.g., 2024 or 2nd Edition"
                      value={metaDraft.publicationDate || metaDraft.edition || ''}
                      onChange={(e) => setMetaDraft((m) => ({ ...m, publicationDate: e.target.value }))}
                      style={{ padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                    />
                  </label>
                </div>
              )}

              <div>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveMetadata}>
                  <Save size={13} /> Save Source Metadata
                </button>
              </div>
            </div>

            {/* Multi-Collection Membership (lightweight folders without duplicating items) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Folder size={13} /> Collections (can belong to multiple folders)
              </div>
              {flatCollections.length === 0 ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>No collections created yet.</div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {flatCollections.map((opt) => {
                    const checked = assignedColIds.has(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={checked}
                        className={`btn btn-sm ${checked ? 'btn-primary' : ''}`}
                        style={{ fontSize: '0.74rem', padding: '0.22rem 0.6rem' }}
                        onClick={() => onToggleBookCollection(book.id, opt.id)}
                      >
                        {checked ? '✓ ' : '+ '}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tags */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Tag size={13} /> Tags
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                {(book.tags || []).map((t) => (
                  <span key={t} className="pill pill-sage" style={{ fontSize: '0.72rem', gap: '0.22rem' }}>
                    #{t}
                    <button
                      type="button"
                      aria-label={`Remove tag ${t}`}
                      onClick={() => onUpdateBookTags(book.id, removeTagFromList(book.tags, t))}
                      style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', display: 'inline-flex' }}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  placeholder="Add #tag and press Enter…"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ',') && tagDraft.trim()) {
                      e.preventDefault();
                      onUpdateBookTags(book.id, addTagToList(book.tags, tagDraft));
                      setTagDraft('');
                    }
                  }}
                  style={{ padding: '0.3rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', fontSize: '0.78rem', inlineSize: '185px' }}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: NOTES, HIGHLIGHTS & SAVED TAKEAWAYS */}
        {sectionTab === 'notes' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {bookRecalls.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Lightbulb size={12} /> Saved Takeaways ({bookRecalls.length})
                </div>
                {bookRecalls.map((rec) => (
                  <div key={rec.id} style={{ padding: '0.72rem 0.88rem', borderRadius: '10px', background: 'var(--bg-sage-soft)', fontSize: '0.84rem', lineHeight: 1.48 }}>
                    <div style={{ fontWeight: 600, color: '#173f2f' }}>“{rec.memoryCrystal}”</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginBlockStart: '0.2rem' }}>
                      {rec.chapterOrSection || rec.chapterTitle}
                      {rec.pageNumber ? ` · p. ${rec.pageNumber}` : ''} · {formatTimestamp(rec.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {book.highlights.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Highlighter size={12} /> Highlights ({book.highlights.length})
                </div>
                {book.highlights.map((hl, idx) => (
                  <div key={idx} style={{ padding: '0.62rem 0.8rem', borderRadius: '9px', background: 'var(--bg-amber-soft)', fontSize: '0.83rem', lineHeight: 1.48, color: '#4b2d0c' }}>
                    “{hl}”
                  </div>
                ))}
              </div>
            )}

            {activeNotes.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <MessageSquare size={12} /> Personal Notes ({activeNotes.length})
                </div>
                {activeNotes.map((n) => (
                  <div key={n.id} style={{ padding: '0.65rem 0.82rem', borderRadius: '9px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)', fontSize: '0.83rem', lineHeight: 1.48 }}>
                    <div>{n.text}</div>
                    <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)', marginBlockStart: '0.2rem' }}>
                      {n.chapterOrSection || 'Reader note'}{n.pageNumber ? ` · p. ${n.pageNumber}` : ''} · {formatTimestamp(n.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {bookRecalls.length === 0 && book.highlights.length === 0 && activeNotes.length === 0 && (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--ink-muted)', fontSize: '0.85rem', background: 'var(--bg-paper)', borderRadius: '10px' }}>
                No highlights, notes, or takeaways captured for this source yet. Open it in the Reader whenever you want to read or take a quick note.
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AI DISCUSSIONS LINKED TO THIS SOURCE */}
        {sectionTab === 'discussions' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {relatedThreads.length === 0 ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--ink-muted)', fontSize: '0.85rem', background: 'var(--bg-paper)', borderRadius: '10px' }}>
                No Assistant conversations linked to “{book.title}” yet.
                <div style={{ marginBlockStart: '0.65rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      onClose();
                      onOpenAssistant(book.id);
                    }}
                  >
                    <MessageSquareText size={13} /> Start a Grounded Discussion
                  </button>
                </div>
              </div>
            ) : (
              relatedThreads.map((thread) => (
                <div key={thread.id} style={{ padding: '0.75rem 0.9rem', borderRadius: '10px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem' }}>
                  <div style={{ minInlineSize: 0 }}>
                    <strong style={{ fontSize: '0.88rem' }}>{thread.title}</strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                      {thread.messages.length} messages · updated {formatTimestamp(thread.updatedAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      onClose();
                      onOpenAssistant(book.id);
                    }}
                  >
                    Open
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="dialog-footer" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onUpdateBookMeta(book.id, { archived: !book.archived })}
          >
            {book.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
            {book.archived ? 'Restore from Archive' : 'Archive'}
          </button>

          {confirmDelete ? (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#b93829', borderColor: '#b93829', color: '#fff' }}
              onClick={() => {
                onDeleteBook(book.id);
                onClose();
              }}
            >
              Confirm Permanent Delete
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ color: '#a33223' }}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={13} /> Delete
            </button>
          )}
        </div>

        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}
