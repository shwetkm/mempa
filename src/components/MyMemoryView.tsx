import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Mic,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  Book,
  RecallSession,
  StructuredMemoryCategory,
  StructuredMemoryItem,
  StructuredMemoryOrigin,
  UserMemory,
} from '../types/mempa';
import {
  collectUnifiedStructuredMemories,
  EPISTEMIC_STAGE_LABELS,
  MEMORY_CATEGORY_META,
  MEMORY_ORIGIN_LABELS,
} from '../lib/memoryEngine';
import { MempaPresenceRibbon } from './MempaCompanionVisuals';
import { formatTimestamp } from '../lib/srs';

type MyMemoryViewProps = {
  books: Book[];
  recalls: RecallSession[];
  userMemories: UserMemory[];
  structuredMemories: StructuredMemoryItem[];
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
  onOpenBook: (bookId: string) => void;
  onOpenTalk: () => void;
};

const ALL_CATEGORIES: StructuredMemoryCategory[] = [
  'learned',
  'personal',
  'connected',
  'evolving',
  'applied',
];

export function MyMemoryView({
  books,
  recalls,
  userMemories,
  structuredMemories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onOpenBook,
  onOpenTalk,
}: MyMemoryViewProps) {
  const [catFilter, setCatFilter] = useState<'all' | StructuredMemoryCategory>('all');
  const [originFilter, setOriginFilter] = useState<'all' | StructuredMemoryOrigin>('all');
  const [query, setQuery] = useState('');

  // Inline Add Memory composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<StructuredMemoryCategory>('personal');
  const [newContent, setNewContent] = useState('');
  const [newEvidence, setNewEvidence] = useState('');
  const [newBookId, setNewBookId] = useState<string>('');

  // Inline Edit / Correction state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  // Inline "Mark Applied" confirmation (requires user to state how they applied it)
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [appliedNote, setAppliedNote] = useState('');

  const persistedIds = useMemo(
    () => new Set(structuredMemories.map((m) => m.id)),
    [structuredMemories],
  );

  const unified = useMemo(
    () =>
      collectUnifiedStructuredMemories({
        structuredMemories,
        books,
        recalls,
        userMemories,
      }),
    [structuredMemories, books, recalls, userMemories],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<StructuredMemoryCategory, number> = {
      learned: 0,
      personal: 0,
      connected: 0,
      evolving: 0,
      applied: 0,
    };
    for (const m of unified) {
      counts[m.category] = (counts[m.category] || 0) + 1;
    }
    return counts;
  }, [unified]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return unified.filter((m) => {
      if (catFilter !== 'all' && m.category !== catFilter) return false;
      if (originFilter !== 'all' && m.origin !== originFilter) return false;
      if (!q) return true;
      const haystack = `${m.content} ${m.evidenceQuote || ''} ${m.sourceBookTitle || ''} ${m.category}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [unified, catFilter, originFilter, query]);

  const handleCreateMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    const srcBook = books.find((b) => b.id === newBookId);
    onAddMemory({
      category: newCategory,
      origin: 'user_said',
      epistemicStage: newCategory === 'applied' ? 'applied' : newCategory === 'learned' ? 'understood' : 'understood',
      content: newContent.trim(),
      evidenceQuote: newEvidence.trim() || undefined,
      sourceBookId: srcBook?.id,
      sourceBookTitle: srcBook?.title,
      confidence: 1.0,
      userConfirmed: true,
    });
    setNewContent('');
    setNewEvidence('');
    setNewBookId('');
    setComposerOpen(false);
  };

  const handleConfirmApplied = (mem: StructuredMemoryItem) => {
    if (!appliedNote.trim()) return;
    const nextContent = `${mem.content} — Applied in practice: ${appliedNote.trim()}`;
    if (persistedIds.has(mem.id)) {
      onUpdateMemory(mem.id, {
        category: 'applied',
        epistemicStage: 'applied',
        content: nextContent,
        userConfirmed: true,
        userCorrected: true,
      });
    } else {
      onAddMemory({
        category: 'applied',
        origin: 'user_said',
        epistemicStage: 'applied',
        content: nextContent,
        evidenceQuote: mem.evidenceQuote,
        sourceBookId: mem.sourceBookId,
        sourceBookTitle: mem.sourceBookTitle,
        confidence: 1.0,
        userConfirmed: true,
      });
    }
    setApplyingId(null);
    setAppliedNote('');
  };

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.6rem' }}>
      {/* Editorial Page Header (Primary Stitch MyMemory.html) */}
      <section
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBlockEnd: '1.1rem',
          borderBlockEnd: '1px solid var(--border-hairline)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', maxInlineSize: '600px' }}>
          <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
            PERSONAL MEMORY ARCHIVE · EVIDENCE-GROUNDED
          </span>
          <h1 className="today-display-h1" style={{ fontFamily: 'var(--font-serif)', fontWeight: 600 }}>
            My Memory
          </h1>
          <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
            A quiet, verifiable record of what you have learned, reflected on, connected, revised, and applied in real life.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', minInlineSize: '230px' }}>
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
              placeholder="Search ideas, books, reflections…"
              aria-label="Search memories"
              className="commitment-date-input"
              style={{ inlineSize: '100%', paddingInlineStart: '2rem' }}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setComposerOpen((v) => !v)}
          >
            <Plus size={14} /> Add Memory
          </button>
        </div>
      </section>

      {/* Deep Forest-Ink Mempa Memory Reflection Band */}
      <section className="memory-mempa-band" aria-label="What Mempa remembers">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', maxInlineSize: '660px' }}>
          <MempaPresenceRibbon state="speaking" compact />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
            <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.07em' }}>
              MEMPA · WHAT I REMEMBER ({unified.length} VERIFIED ENTRIES)
            </span>
            <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.08rem', lineHeight: 1.42, color: '#fcf9f4' }}>
              {unified.length === 0
                ? '“Your memory archive starts empty and honest. As you read, reflect, or apply ideas, everything appears here with its exact source and timestamp.”'
                : `“You have ${categoryCounts.learned} learned ideas, ${categoryCounts.personal} personal reflections, ${categoryCounts.connected} connections, ${categoryCounts.evolving} evolving shifts, and ${categoryCounts.applied} real-life applications. You can correct or delete any entry anytime.”`}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="mempa-voice-primary-btn"
          style={{ flexShrink: 0 }}
          onClick={onOpenTalk}
        >
          <Mic size={15} /> Reflect with Mempa
        </button>
      </section>

      {/* Inline Add Memory Form */}
      {composerOpen && (
        <form onSubmit={handleCreateMemory} className="surface-card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
              RECORD A NEW MEMORY (ORIGIN: YOU SAID)
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
              {ALL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`commitment-chip ${newCategory === cat ? 'selected' : ''}`}
                  style={{ padding: '0.24rem 0.65rem', fontSize: '0.76rem' }}
                  onClick={() => setNewCategory(cat)}
                >
                  {MEMORY_CATEGORY_META[cat].label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            autoFocus
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder={
              newCategory === 'applied'
                ? 'Describe how you applied an idea in real life…'
                : newCategory === 'evolving'
                  ? 'How has your perspective or understanding changed?'
                  : newCategory === 'connected'
                    ? 'What meaningful relationship do you see between two ideas?'
                    : 'Write the idea, reflection, preference, or obstacle…'
            }
            aria-label="Memory content"
            className="commitment-note-input"
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
            <select
              aria-label="Link source book or article"
              value={newBookId}
              onChange={(e) => setNewBookId(e.target.value)}
              className="commitment-date-input"
            >
              <option value="">No specific source (personal reflection)</option>
              {books.filter((b) => !b.archived).map((b) => (
                <option key={b.id} value={b.id}>
                  Source: {b.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newEvidence}
              onChange={(e) => setNewEvidence(e.target.value)}
              placeholder="Optional source quote or chapter/page reference…"
              className="commitment-date-input"
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setComposerOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={!newContent.trim()}>
              <Check size={14} /> Save to {MEMORY_CATEGORY_META[newCategory].label}
            </button>
          </div>
        </form>
      )}

      {/* Five Memory Categories + Origin Filter Chips */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }} aria-label="Memory filters">
        <div role="tablist" aria-label="Memory categories" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
          <button
            type="button"
            role="tab"
            aria-selected={catFilter === 'all'}
            className={`commitment-chip ${catFilter === 'all' ? 'selected' : ''}`}
            onClick={() => setCatFilter('all')}
          >
            All ({unified.length})
          </button>
          {ALL_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={catFilter === cat}
              className={`commitment-chip ${catFilter === cat ? 'selected' : ''}`}
              onClick={() => setCatFilter(cat)}
              title={MEMORY_CATEGORY_META[cat].description}
            >
              {MEMORY_CATEGORY_META[cat].label} ({categoryCounts[cat]})
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }} aria-label="Filter by origin">
          <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginInlineEnd: '0.2rem' }}>Origin:</span>
          {(
            [
              ['all', 'All origins'],
              ['user_said', 'You said'],
              ['observed_activity', 'Observed reading'],
              ['system_inferred', 'Mempa inferred'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`btn btn-sm ${originFilter === val ? 'btn-soft' : 'btn-ghost'}`}
              style={{ fontSize: '0.76rem' }}
              aria-pressed={originFilter === val}
              onClick={() => setOriginFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Chronological Editorial Memory Timeline (Zero arbitrary graphs) */}
      <section aria-label="Memory timeline" className="memory-timeline-wrap">
        {filtered.length === 0 ? (
          <div className="surface-card" style={{ padding: '1.6rem', textAlign: 'center', color: 'var(--ink-secondary)' }}>
            <p style={{ margin: '0 0 0.75rem', fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--ink-primary)' }}>
              No memories in this view yet.
            </p>
            <p style={{ margin: 0, fontSize: '0.86rem' }}>
              {catFilter !== 'all'
                ? MEMORY_CATEGORY_META[catFilter].description
                : 'Save a reflection while reading, complete a recall, or add a memory directly.'}
            </p>
          </div>
        ) : (
          filtered.map((mem) => {
            const isEditable = persistedIds.has(mem.id);
            const isEditing = editingId === mem.id;
            const isApplying = applyingId === mem.id;

            return (
              <article key={mem.id} className="memory-editorial-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span className="memory-cat-pill">
                      {MEMORY_CATEGORY_META[mem.category].label}
                    </span>
                    <span className={`memory-origin-badge ${mem.origin}`}>
                      {MEMORY_ORIGIN_LABELS[mem.origin]}
                      {mem.userCorrected ? ' · Corrected' : ''}
                    </span>
                    <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                      Stage: {EPISTEMIC_STAGE_LABELS[mem.epistemicStage]}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }} title="Confidence level">
                      {Math.round(mem.confidence * 100)}% conf.
                    </span>
                    <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                      {formatTimestamp(mem.updatedAt || mem.createdAt)}
                    </span>
                  </div>
                </div>

                {isEditing ? (
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      autoFocus
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && editDraft.trim()) {
                          onUpdateMemory(mem.id, { content: editDraft.trim() });
                          setEditingId(null);
                        }
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="commitment-note-input"
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        if (editDraft.trim()) onUpdateMemory(mem.id, { content: editDraft.trim() });
                        setEditingId(null);
                      }}
                    >
                      Save correction
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.14rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
                    {mem.content}
                  </p>
                )}

                {mem.evidenceQuote && (
                  <div className="memory-evidence-box">
                    <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
                      Evidence &amp; Provenance
                    </span>
                    <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                      “{mem.evidenceQuote}”
                    </p>
                  </div>
                )}

                {isApplying && (
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="text"
                      autoFocus
                      value={appliedNote}
                      onChange={(e) => setAppliedNote(e.target.value)}
                      placeholder="How did you apply this idea in real life?"
                      aria-label="Describe how you applied this idea"
                      className="commitment-note-input"
                      style={{ flex: 1, minInlineSize: '220px' }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!appliedNote.trim()}
                      onClick={() => handleConfirmApplied(mem)}
                    >
                      Confirm Applied
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setApplyingId(null)}>
                      Cancel
                    </button>
                  </div>
                )}

                <footer
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    paddingBlockStart: '0.55rem',
                    borderBlockStart: '1px solid var(--border-hairline)',
                  }}
                >
                  <div>
                    {mem.sourceBookId && mem.sourceBookTitle ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '0.15rem 0.4rem', fontSize: '0.78rem' }}
                        onClick={() => onOpenBook(mem.sourceBookId!)}
                      >
                        <BookOpen size={13} /> Source: {mem.sourceBookTitle}
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                        Personal memory
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {mem.category !== 'applied' && !isApplying && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.75rem' }}
                        onClick={() => {
                          setApplyingId(mem.id);
                          setAppliedNote('');
                        }}
                      >
                        <Sparkles size={12} /> I applied this
                      </button>
                    )}

                    {isEditable && !mem.userConfirmed && (
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        style={{ fontSize: '0.75rem' }}
                        onClick={() => onUpdateMemory(mem.id, { userConfirmed: true })}
                      >
                        <CheckCircle2 size={12} /> Confirm
                      </button>
                    )}

                    {isEditable && !isEditing && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.75rem' }}
                        aria-label="Correct memory"
                        onClick={() => {
                          setEditingId(mem.id);
                          setEditDraft(mem.content);
                        }}
                      >
                        <Pencil size={12} /> Correct
                      </button>
                    )}

                    {isEditable && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}
                        aria-label="Delete memory"
                        onClick={() => onDeleteMemory(mem.id)}
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    )}
                  </div>
                </footer>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
