import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Mic,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  Book,
  RecallSession,
  StructuredMemoryCategory,
  StructuredMemoryItem,
  UserMemory,
} from '../types/mempa';
import {
  collectUnifiedStructuredMemories,
  MEMORY_CATEGORY_META,
} from '../lib/memoryEngine';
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

const CORE_CATEGORIES: StructuredMemoryCategory[] = [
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
  const [query, setQuery] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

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

  const counts = useMemo(() => {
    const out: Record<StructuredMemoryCategory, number> = {
      learned: 0,
      personal: 0,
      connected: 0,
      evolving: 0,
      applied: 0,
    };
    for (const m of unified) out[m.category] = (out[m.category] || 0) + 1;
    return out;
  }, [unified]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return unified.filter((m) => {
      if (catFilter !== 'all' && m.category !== catFilter) return false;
      if (!q) return true;
      return `${m.content} ${m.sourceBookTitle || ''} ${m.category}`.toLowerCase().includes(q);
    });
  }, [unified, catFilter, query]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickNote.trim();
    if (!cleaned) return;
    onAddMemory({
      category: 'personal',
      origin: 'user_said',
      epistemicStage: 'understood',
      content: cleaned,
      evidenceQuote: cleaned,
      confidence: 1.0,
      userConfirmed: true,
    });
    setQuickNote('');
  };

  return (
    <div className="page-container memory-simple-shell">
      {/* Clean Editorial Header */}
      <section style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="today-display-h1" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 600 }}>
            Memory
          </h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.92rem', color: 'var(--ink-secondary)' }}>
            Notes, ideas, and reflections you’ve kept — everything links back to its source.
          </p>
        </div>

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
              placeholder="Search memory…"
              aria-label="Search memory"
              className="commitment-date-input"
              style={{ paddingInlineStart: '2rem', inlineSize: '210px' }}
            />
          </div>
          <button type="button" className="btn btn-soft btn-sm" onClick={onOpenTalk}>
            <Mic size={13} /> Reflect by voice
          </button>
        </div>
      </section>

      {/* Lightweight 1-line Quick Capture */}
      <form onSubmit={handleQuickAdd} className="memory-quick-capture">
        <input
          type="text"
          value={quickNote}
          onChange={(e) => setQuickNote(e.target.value)}
          placeholder="Jot down a thought to keep — or just tell Mempa by voice…"
          aria-label="Quick memory note"
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!quickNote.trim()}>
          <Plus size={14} /> Save
        </button>
      </form>

      {/* Clean Category Filter Strip */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }} role="tablist" aria-label="Memory categories">
        <button
          type="button"
          role="tab"
          aria-selected={catFilter === 'all'}
          className={`commitment-chip ${catFilter === 'all' ? 'selected' : ''}`}
          onClick={() => setCatFilter('all')}
        >
          All · {unified.length}
        </button>
        {CORE_CATEGORIES.filter((c) => c !== 'evolving' || counts.evolving > 0).map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={catFilter === cat}
            className={`commitment-chip ${catFilter === cat ? 'selected' : ''}`}
            onClick={() => setCatFilter(cat)}
          >
            {MEMORY_CATEGORY_META[cat].label} · {counts[cat]}
          </button>
        ))}
      </div>

      {/* Crisp Memory List */}
      {filtered.length === 0 ? (
        <div className="surface-card" style={{ padding: '2.25rem 1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.55rem' }}>
          <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem' }}>
            Your memory is clear and honest
          </strong>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)', maxInlineSize: '420px', lineHeight: 1.5 }}>
            Highlight passages while reading, jot a quick note above, or tell Mempa something worth
            remembering — it will appear right here with its source.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filtered.map((mem) => {
            const isPersisted = persistedIds.has(mem.id);
            const isEditing = editingId === mem.id;
            return (
              <article key={mem.id} className="memory-simple-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
                    {MEMORY_CATEGORY_META[mem.category].label}
                    {mem.userCorrected ? ' · edited' : ''}
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                      {formatTimestamp(mem.updatedAt || mem.createdAt)}
                    </span>
                    {isPersisted && !isEditing && (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.15rem' }}
                          aria-label="Edit memory"
                          onClick={() => {
                            setEditingId(mem.id);
                            setEditDraft(mem.content);
                          }}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.15rem' }}
                          aria-label="Delete memory"
                          onClick={() => onDeleteMemory(mem.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="text"
                      autoFocus
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && editDraft.trim()) {
                          onUpdateMemory(mem.id, { content: editDraft.trim(), userCorrected: true });
                          setEditingId(null);
                        }
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="commitment-date-input"
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      aria-label="Save edit"
                      onClick={() => {
                        if (editDraft.trim()) {
                          onUpdateMemory(mem.id, { content: editDraft.trim(), userCorrected: true });
                        }
                        setEditingId(null);
                      }}
                    >
                      <Check size={13} />
                    </button>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.08rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
                    {mem.content}
                  </p>
                )}

                {mem.sourceBookId && mem.sourceBookTitle && (
                  <div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '0.1rem 0.35rem', fontSize: '0.76rem', color: 'var(--brand-forest)' }}
                      onClick={() => onOpenBook(mem.sourceBookId!)}
                    >
                      <BookOpen size={12} /> {mem.sourceBookTitle}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
