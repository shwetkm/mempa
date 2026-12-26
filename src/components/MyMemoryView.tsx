import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  GitBranch,
  GitMerge,
  Layers,
  Loader2,
  Mic,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  Book,
  Collection,
  DerivedInsight,
  DerivedInsightKind,
  LivingThemeSynthesis,
  RecallSession,
  StructuredMemoryCategory,
  StructuredMemoryItem,
  ThemeEvolutionRelation,
  UserMemory,
} from '../types/mempa';
import {
  collectUnifiedStructuredMemories,
  MEMORY_CATEGORY_META,
} from '../lib/memoryEngine';
import {
  buildLivingThemes,
  exportMemoryAsMarkdown,
  pickThemeDueForReview,
} from '../lib/memoryThemes';
import {
  fetchPaginatedMemoryFeed,
  searchMemorySemantically,
  type SemanticMemoryHit,
} from '../lib/sarvamApi';
import { formatTimestamp } from '../lib/srs';

type MyMemoryViewProps = {
  books: Book[];
  collections: Collection[];
  recalls: RecallSession[];
  userMemories: UserMemory[];
  structuredMemories: StructuredMemoryItem[];
  derivedInsights: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  synthesizingInsights: boolean;
  synthesizingTheme?: string | null;
  onSynthesizeInsights: (focusTheme?: string) => void;
  onEvolveTheme?: (themeName: string) => void;
  onRenameTheme?: (oldTheme: string, newTheme: string) => void;
  onMergeThemes?: (sourceTheme: string, targetTheme: string) => void;
  onReviewTheme?: (themeName: string, shiftNote?: string) => void;
  onDeleteTheme?: (themeName: string) => void;
  onToggleInsightApplied: (insightId: string) => void;
  onDeleteInsight: (insightId: string) => void;
  onDiscussInsight: (insight: DerivedInsight) => void;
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
  onOpenTalk?: () => void;
};

const CORE_CATEGORIES: StructuredMemoryCategory[] = [
  'learned',
  'personal',
  'connected',
  'evolving',
  'applied',
];

const INSIGHT_KIND_META: Record<DerivedInsightKind, { label: string; tone: string }> = {
  connection: { label: 'Connection', tone: 'forest' },
  playbook: { label: 'Playbook', tone: 'coral' },
  pattern: { label: 'Pattern', tone: 'amber' },
  question: { label: 'Open question', tone: 'ink' },
};

const HIT_KIND_LABELS: Record<SemanticMemoryHit['kind'], string> = {
  insight: 'Insight',
  memory: 'Memory',
  takeaway: 'Takeaway',
  highlight: 'Highlight',
  note: 'Note',
  book: 'Source',
};

const EVOLUTION_RELATION_META: Record<ThemeEvolutionRelation, { label: string; tone: string }> = {
  contradicts: { label: 'Tension', tone: 'coral' },
  nuances: { label: 'Nuance', tone: 'amber' },
  reinforces: { label: 'Reinforces', tone: 'forest' },
  extends: { label: 'Extends', tone: 'ink' },
};

const RAW_ARCHIVE_PAGE_SIZE = 6;

export function MyMemoryView({
  books,
  collections,
  recalls,
  userMemories,
  structuredMemories,
  derivedInsights,
  livingThemeSyntheses = {},
  synthesizingInsights,
  synthesizingTheme = null,
  onSynthesizeInsights,
  onEvolveTheme,
  onRenameTheme,
  onMergeThemes,
  onReviewTheme,
  onDeleteTheme,
  onToggleInsightApplied,
  onDeleteInsight,
  onDiscussInsight,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onOpenBook,
}: MyMemoryViewProps) {
  const [selectedTheme, setSelectedTheme] = useState<string>('all');
  const [collapsedThemes, setCollapsedThemes] = useState<Set<string>>(() => new Set());
  const [catFilter, setCatFilter] = useState<'all' | StructuredMemoryCategory>('all');
  const [query, setQuery] = useState('');
  const [semanticHits, setSemanticHits] = useState<SemanticMemoryHit[]>([]);
  const [semanticEngine, setSemanticEngine] = useState<string>('');
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [rawArchiveExpanded, setRawArchiveExpanded] = useState(true);
  const [visibleRawCount, setVisibleRawCount] = useState(RAW_ARCHIVE_PAGE_SIZE);
  const [serverExtraItems, setServerExtraItems] = useState<StructuredMemoryItem[]>([]);
  const [serverNextOffset, setServerNextOffset] = useState<number | null>(null);
  const [serverHasMore, setServerHasMore] = useState(false);
  const [loadingMoreServer, setLoadingMoreServer] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState<string | null>(null);
  const [renamingTheme, setRenamingTheme] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteTheme, setConfirmDeleteTheme] = useState<string | null>(null);
  const [quickNote, setQuickNote] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const persistedIds = useMemo(
    () => new Set(structuredMemories.map((m) => m.id)),
    [structuredMemories],
  );

  const unified = useMemo(() => {
    const base = collectUnifiedStructuredMemories({
      structuredMemories,
      books,
      recalls,
      userMemories,
    });
    if (serverExtraItems.length === 0) return base;
    const seen = new Set(base.map((m) => m.id));
    return [...base, ...serverExtraItems.filter((m) => !seen.has(m.id))];
  }, [structuredMemories, books, recalls, userMemories, serverExtraItems]);

  // Phase 3: Probe server-side Neon paginated feed once per category (graceful no-op on local preview)
  useEffect(() => {
    let cancelled = false;
    void fetchPaginatedMemoryFeed({
      category: catFilter,
      limit: RAW_ARCHIVE_PAGE_SIZE,
      offset: 0,
    })
      .then((res) => {
        if (cancelled || res.source !== 'neon') return;
        setServerHasMore(Boolean(res.hasMore));
        setServerNextOffset(res.nextOffset);
        if (Array.isArray(res.items) && res.items.length > 0) {
          setServerExtraItems(res.items);
        }
      })
      .catch(() => {
        // Silent fallback to local pagination
      });
    return () => {
      cancelled = true;
    };
  }, [catFilter]);

  // Layer 1: Living Themes (auto-evolved syntheses + compounded insights)
  const livingThemes = useMemo(
    () => buildLivingThemes({ derivedInsights, livingThemeSyntheses, books, collections }),
    [derivedInsights, livingThemeSyntheses, books, collections],
  );

  const dueReviewTheme = useMemo(
    () => pickThemeDueForReview(livingThemes),
    [livingThemes],
  );

  const visibleThemes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return livingThemes
      .filter((t) => selectedTheme === 'all' || t.theme === selectedTheme)
      .map((t) => {
        if (!q) return t;
        const synMatches = Boolean(
          t.synthesis &&
            `${t.theme} ${t.synthesis.currentUnderstanding} ${t.synthesis.evolutionLog.map((e) => e.summary).join(' ')}`
              .toLowerCase()
              .includes(q),
        );
        const matched = t.insights.filter((ins) =>
          `${t.theme} ${ins.title} ${ins.insight} ${ins.actionableStep || ''} ${ins.sourceBookTitles.join(' ')}`
            .toLowerCase()
            .includes(q),
        );
        return { ...t, insights: matched, _synMatches: synMatches };
      })
      .filter((t) => t.insights.length > 0 || ('_synMatches' in t && t._synMatches) || (!q && Boolean(t.synthesis)));
  }, [livingThemes, selectedTheme, query]);

  // Live debounced hybrid semantic search across the ENTIRE library
  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 3) {
      setSemanticHits([]);
      setSemanticEngine('');
      setSemanticLoading(false);
      return;
    }
    let cancelled = false;
    setSemanticLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchMemorySemantically({
          query: clean,
          books,
          collections,
          memories: structuredMemories,
          derivedInsights,
          livingThemeSyntheses,
          recalls,
          limit: 8,
        });
        if (!cancelled) {
          setSemanticHits(res.hits || []);
          setSemanticEngine(res.engine || 'local-hybrid');
        }
      } catch {
        if (!cancelled) setSemanticHits([]);
      } finally {
        if (!cancelled) setSemanticLoading(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, books, collections, structuredMemories, derivedInsights, livingThemeSyntheses, recalls]);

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

  const filteredRaw = useMemo(() => {
    const q = query.trim().toLowerCase();
    return unified.filter((m) => {
      if (catFilter !== 'all' && m.category !== catFilter) return false;
      if (!q) return true;
      return `${m.content} ${m.sourceBookTitle || ''} ${m.category}`.toLowerCase().includes(q);
    });
  }, [unified, catFilter, query]);

  // Reset pagination whenever filter or query changes
  useEffect(() => {
    setVisibleRawCount(RAW_ARCHIVE_PAGE_SIZE);
  }, [catFilter, query]);

  const pagedRaw = filteredRaw.slice(0, visibleRawCount);
  const remainingRaw = Math.max(0, filteredRaw.length - pagedRaw.length);

  const toggleThemeCollapse = (themeName: string) => {
    setCollapsedThemes((prev) => {
      const next = new Set(prev);
      if (next.has(themeName)) next.delete(themeName);
      else next.add(themeName);
      return next;
    });
  };

  const handleExportMarkdown = () => {
    const md = exportMemoryAsMarkdown({ themes: livingThemes, memories: unified });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mempa-living-memory-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLoadMoreRaw = async () => {
    setVisibleRawCount((c) => c + RAW_ARCHIVE_PAGE_SIZE);
    if (serverHasMore && serverNextOffset !== null && !loadingMoreServer) {
      setLoadingMoreServer(true);
      try {
        const res = await fetchPaginatedMemoryFeed({
          category: catFilter,
          limit: RAW_ARCHIVE_PAGE_SIZE,
          offset: serverNextOffset,
        });
        if (res.source === 'neon') {
          setServerHasMore(Boolean(res.hasMore));
          setServerNextOffset(res.nextOffset);
          if (Array.isArray(res.items) && res.items.length > 0) {
            setServerExtraItems((prev) => {
              const seen = new Set(prev.map((x) => x.id));
              return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
            });
          }
        }
      } finally {
        setLoadingMoreServer(false);
      }
    }
  };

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
      {/* Clean Editorial Header + Full-Library Semantic Search */}
      <section style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="today-display-h1" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 600 }}>
            Memory
          </h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.92rem', color: 'var(--ink-secondary)' }}>
            Living themes, synthesized playbooks, and searchable highlights across all {books.filter((b) => !b.archived).length} reads.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                insetInlineStart: '0.72rem',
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
              placeholder="Semantic search across all reads…"
              aria-label="Semantic search memory"
              className="commitment-date-input"
              style={{ paddingInlineStart: '2rem', inlineSize: '250px' }}
            />
          </div>
          {(livingThemes.length > 0 || unified.length > 0) && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleExportMarkdown}
              title="Download all Living Themes, evolution logs & notes as portable Markdown"
            >
              <Download size={13} /> Export .md
            </button>
          )}
        </div>
      </section>

      {/* Phase 3: Calm Spaced Theme Check-In (at most ONE theme due for a 30-second refresh) */}
      {dueReviewTheme && !query.trim() && onReviewTheme && (
        <section className="memory-checkin-card" aria-label="Concept check-in">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', flex: 1, minInlineSize: 0 }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
              CONCEPT CHECK-IN · {dueReviewTheme.theme.toUpperCase()}
            </span>
            <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '0.98rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
              {dueReviewTheme.synthesis?.currentUnderstanding ||
                dueReviewTheme.insights[0]?.insight ||
                `Revisit your ideas in ${dueReviewTheme.theme}.`}
            </p>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onReviewTheme(dueReviewTheme.theme)}
            >
              <CheckCircle2 size={13} /> Still true
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() =>
                onDiscussInsight({
                  id: `rev-${dueReviewTheme.theme}`,
                  kind: 'pattern',
                  theme: dueReviewTheme.theme,
                  title: `Check-in on ${dueReviewTheme.theme}`,
                  insight:
                    dueReviewTheme.synthesis?.currentUnderstanding ||
                    dueReviewTheme.insights[0]?.insight ||
                    `Let's review how my thinking in ${dueReviewTheme.theme} has evolved.`,
                  sourceBookIds: dueReviewTheme.sourceBooks.map((b) => b.id),
                  sourceBookTitles: dueReviewTheme.sourceBooks.map((b) => b.title),
                  createdBy: 'synthesize_button',
                  createdAt: dueReviewTheme.latestAt,
                  updatedAt: dueReviewTheme.latestAt,
                })
              }
            >
              <Mic size={12} /> Reflect
            </button>
          </div>
        </section>
      )}

      {/* Live Semantic Retrieval Results Panel (appears when searching 3+ chars) */}
      {query.trim().length >= 3 && (
        <section className="memory-semantic-panel" aria-label="Semantic memory matches">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', letterSpacing: '0.07em' }}>
              SEMANTIC MATCHES · {semanticLoading ? 'SEARCHING…' : `${semanticHits.length} FOUND`}
            </span>
            {semanticEngine && !semanticLoading && (
              <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontSize: '0.68rem' }}>
                {semanticEngine === 'pgvector+hybrid' ? 'pgvector · hybrid' : '768d semantic · full library'}
              </span>
            )}
          </div>

          {semanticLoading ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              <Loader2 size={14} className="spin" /> Searching across your library, highlights &amp; insights…
            </div>
          ) : semanticHits.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              No strong semantic matches for “{query.trim()}” yet. Try another concept or ask Mempa below.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {semanticHits.slice(0, 6).map((hit) => (
                <article key={hit.id} className="memory-semantic-hit">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
                      {HIT_KIND_LABELS[hit.kind] || hit.kind}
                      {hit.theme ? ` · ${hit.theme}` : ''}
                    </span>
                    <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontSize: '0.68rem' }}>
                      {Math.round(hit.similarity * 100)}% match
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
                    {hit.text}
                  </p>
                  {hit.sourceBookId && hit.sourceBookTitle && (
                    <div>
                      <button
                        type="button"
                        className="voice-citation-chip"
                        onClick={() => onOpenBook(hit.sourceBookId!)}
                      >
                        <BookOpen size={11} /> {hit.sourceBookTitle}
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Layer 1 — Theme-Grouped Living Memory (Always Bounded & Calm) */}
      <section className="memory-insights-section" aria-label="Living Themes and Synthesized Insights">
        <div className="memory-insights-header">
          <div style={{ flex: '1 1 280px', minInlineSize: 0 }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', letterSpacing: '0.08em' }}>
              LIVING THEMES {livingThemes.length > 0 ? `· ${livingThemes.length}` : ''}
            </span>
            <p style={{ margin: '0.18rem 0 0', fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              Insights compound into durable themes instead of an endless feed — linked back to every source read.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ flexShrink: 0 }}
            disabled={synthesizingInsights}
            onClick={() => onSynthesizeInsights(selectedTheme !== 'all' ? selectedTheme : undefined)}
          >
            {synthesizingInsights && !synthesizingTheme ? (
              <>
                <Loader2 size={13} className="spin" /> Synthesizing…
              </>
            ) : (
              <>
                <Sparkles size={13} />{' '}
                {selectedTheme !== 'all' ? `Deepen ${selectedTheme}` : 'Synthesize from my reading'}
              </>
            )}
          </button>
        </div>

        {/* Theme Filter Strip (shows when 2+ Living Themes exist) */}
        {livingThemes.length >= 2 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }} role="tablist" aria-label="Living Themes">
            <button
              type="button"
              role="tab"
              aria-selected={selectedTheme === 'all'}
              className={`commitment-chip ${selectedTheme === 'all' ? 'selected' : ''}`}
              onClick={() => setSelectedTheme('all')}
            >
              All themes · {derivedInsights.length}
            </button>
            {livingThemes.map((t) => (
              <button
                key={t.theme}
                type="button"
                role="tab"
                aria-selected={selectedTheme === t.theme}
                className={`commitment-chip ${selectedTheme === t.theme ? 'selected' : ''}`}
                onClick={() => setSelectedTheme(t.theme)}
              >
                {t.theme} · {t.insights.length}
              </button>
            ))}
          </div>
        )}

        {livingThemes.length === 0 ? (
          <div className="memory-insights-empty">
            <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', color: 'var(--ink-primary)' }}>
              Go beyond raw notes
            </strong>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)', maxInlineSize: '540px', lineHeight: 1.5 }}>
              Tap <strong>Synthesize from my reading</strong> above — or ask Mempa below to derive a
              connection or playbook from your highlights. Insights automatically group into durable Living Themes linked to your sources.
            </p>
          </div>
        ) : visibleThemes.length === 0 ? (
          <div className="memory-insights-empty">
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              No Living Themes match “{query.trim()}” directly — check the semantic matches above.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {visibleThemes.map((group) => {
              const isCollapsed = selectedTheme === 'all' && collapsedThemes.has(group.theme);
              const isDeepeningThis = synthesizingInsights && synthesizingTheme === group.theme;
              return (
                <div key={group.theme} className="memory-theme-group">
                  <div className="memory-theme-head">
                    <button
                      type="button"
                      className="memory-theme-toggle"
                      onClick={() => toggleThemeCollapse(group.theme)}
                      aria-expanded={!isCollapsed}
                    >
                      {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                      <Layers size={14} style={{ color: 'var(--brand-forest)', flexShrink: 0 }} />
                      <span className="memory-theme-name">{group.theme}</span>
                      <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                        {group.sourceBooks.length} {group.sourceBooks.length === 1 ? 'read' : 'reads'} · {group.insights.length} {group.insights.length === 1 ? 'insight' : 'insights'}
                        {group.appliedCount > 0 ? ` · ${group.appliedCount} applied` : ''}
                      </span>
                    </button>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.73rem', color: 'var(--brand-forest)', flexShrink: 0 }}
                        disabled={synthesizingInsights}
                        onClick={() =>
                          onEvolveTheme ? onEvolveTheme(group.theme) : onSynthesizeInsights(group.theme)
                        }
                      >
                        {isDeepeningThis ? (
                          <>
                            <Loader2 size={12} className="spin" /> Evolving…
                          </>
                        ) : (
                          <>
                            <GitBranch size={12} /> Evolve theme
                          </>
                        )}
                      </button>

                      {/* Theme Hygiene Menu (Rename, Merge into another Theme, Review, Safe Remove) */}
                      {(onRenameTheme || onMergeThemes || onDeleteTheme) && (
                        <div style={{ position: 'relative' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.22rem' }}
                            aria-label={`Manage theme ${group.theme}`}
                            aria-expanded={themeMenuOpen === group.theme}
                            onClick={() => {
                              setConfirmDeleteTheme(null);
                              setRenamingTheme(null);
                              setThemeMenuOpen(themeMenuOpen === group.theme ? null : group.theme);
                            }}
                          >
                            <MoreHorizontal size={14} />
                          </button>

                          {themeMenuOpen === group.theme && (
                            <div className="reader-popover reader-popover-right" role="menu" style={{ minInlineSize: '220px' }}>
                              {renamingTheme === group.theme && onRenameTheme ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    if (renameDraft.trim()) {
                                      onRenameTheme(group.theme, renameDraft.trim());
                                      if (selectedTheme === group.theme) setSelectedTheme(renameDraft.trim());
                                    }
                                    setRenamingTheme(null);
                                    setThemeMenuOpen(null);
                                  }}
                                  style={{ display: 'flex', gap: '0.3rem', padding: '0.2rem' }}
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={renameDraft}
                                    onChange={(e) => setRenameDraft(e.target.value)}
                                    className="commitment-date-input"
                                    style={{ flex: 1, minInlineSize: 0, fontSize: '0.78rem', padding: '0.25rem 0.45rem' }}
                                    aria-label="New theme name"
                                  />
                                  <button type="submit" className="btn btn-primary btn-sm" style={{ padding: '0.2rem 0.45rem' }}>
                                    <Check size={12} />
                                  </button>
                                </form>
                              ) : (
                                onRenameTheme && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ justifyContent: 'flex-start' }}
                                    onClick={() => {
                                      setRenamingTheme(group.theme);
                                      setRenameDraft(group.theme);
                                    }}
                                  >
                                    <Pencil size={12} /> Rename theme
                                  </button>
                                )
                              )}

                              {onMergeThemes && livingThemes.length >= 2 && (
                                <div style={{ borderBlockStart: '1px solid var(--border-hairline)', borderBlockEnd: '1px solid var(--border-hairline)', padding: '0.3rem 0.25rem', marginBlock: '0.2rem' }}>
                                  <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: '0.25rem', marginBlockEnd: '0.25rem' }}>
                                    <GitMerge size={11} /> Merge into
                                  </span>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', maxBlockSize: '110px', overflowY: 'auto' }}>
                                    {livingThemes
                                      .filter((other) => other.theme !== group.theme)
                                      .map((other) => (
                                        <button
                                          key={other.theme}
                                          type="button"
                                          className="btn btn-ghost btn-sm"
                                          style={{ justifyContent: 'flex-start', fontSize: '0.75rem', padding: '0.18rem 0.35rem' }}
                                          onClick={() => {
                                            onMergeThemes(group.theme, other.theme);
                                            if (selectedTheme === group.theme) setSelectedTheme(other.theme);
                                            setThemeMenuOpen(null);
                                          }}
                                        >
                                          → {other.theme}
                                        </button>
                                      ))}
                                  </div>
                                </div>
                              )}

                              {onReviewTheme && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ justifyContent: 'flex-start' }}
                                  onClick={() => {
                                    onReviewTheme(group.theme);
                                    setThemeMenuOpen(null);
                                  }}
                                >
                                  <CheckCircle2 size={12} /> Mark reviewed
                                </button>
                              )}

                              {onDeleteTheme &&
                                (confirmDeleteTheme === group.theme ? (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ background: 'var(--brand-coral)', color: '#fff', borderColor: 'var(--brand-coral)' }}
                                    onClick={() => {
                                      onDeleteTheme(group.theme);
                                      if (selectedTheme === group.theme) setSelectedTheme('all');
                                      setConfirmDeleteTheme(null);
                                      setThemeMenuOpen(null);
                                    }}
                                  >
                                    Confirm remove theme
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ justifyContent: 'flex-start', color: 'var(--brand-coral)' }}
                                    onClick={() => setConfirmDeleteTheme(group.theme)}
                                  >
                                    <Trash2 size={12} /> Remove theme
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {!isCollapsed && (
                    <>
                      {/* Phase 2: Living Synthesis + Conflict / Evolution Detection */}
                      {group.synthesis && (
                        <div className="memory-theme-synthesis">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                            <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', letterSpacing: '0.07em' }}>
                              CURRENT UNDERSTANDING
                            </span>
                            <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontSize: '0.68rem' }}>
                              Updated {formatTimestamp(group.synthesis.updatedAt)}
                            </span>
                          </div>
                          <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.02rem', lineHeight: 1.54, color: 'var(--ink-primary)' }}>
                            {group.synthesis.currentUnderstanding}
                          </p>

                          {group.synthesis.evolutionLog && group.synthesis.evolutionLog.length > 0 && (
                            <div className="memory-evolution-list" aria-label="How your view evolved">
                              <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', letterSpacing: '0.07em' }}>
                                HOW YOUR VIEW EVOLVED
                              </span>
                              {group.synthesis.evolutionLog.slice(0, 4).map((ev) => {
                                const rel = EVOLUTION_RELATION_META[ev.relation] || EVOLUTION_RELATION_META.extends;
                                return (
                                  <div key={ev.id} className="memory-evolution-item">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                      <span className={`memory-insight-kind tone-${rel.tone}`}>
                                        {rel.label}
                                      </span>
                                      {ev.fromBookId && ev.fromBookTitle && (
                                        <button
                                          type="button"
                                          className="voice-citation-chip"
                                          onClick={() => onOpenBook(ev.fromBookId!)}
                                        >
                                          {ev.fromBookTitle}
                                        </button>
                                      )}
                                      {ev.fromBookTitle && ev.toBookTitle && (
                                        <ArrowRight size={11} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
                                      )}
                                      {ev.toBookId && ev.toBookTitle && (
                                        <button
                                          type="button"
                                          className="voice-citation-chip"
                                          onClick={() => onOpenBook(ev.toBookId!)}
                                        >
                                          {ev.toBookTitle}
                                        </button>
                                      )}
                                    </div>
                                    <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.48, color: 'var(--ink-secondary)' }}>
                                      {ev.summary}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {group.insights.length > 0 && (
                        <div className="memory-insights-grid">
                      {group.insights.map((ins) => {
                        const meta = INSIGHT_KIND_META[ins.kind] || INSIGHT_KIND_META.pattern;
                        return (
                          <article
                            key={ins.id}
                            className={`memory-insight-card ${ins.applied ? 'is-applied' : ''}`}
                            data-tone={meta.tone}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                              <span className={`memory-insight-kind tone-${meta.tone}`}>
                                {meta.label}
                              </span>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                                  {formatTimestamp(ins.createdAt)}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ padding: '0.15rem' }}
                                  aria-label={`Delete insight ${ins.title}`}
                                  onClick={() => onDeleteInsight(ins.id)}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>

                            <h2 className="memory-insight-title">{ins.title}</h2>
                            <p className="memory-insight-body">{ins.insight}</p>

                            {ins.actionableStep && (
                              <div className="memory-insight-step">
                                <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>NEXT STEP</span>
                                <span>{ins.actionableStep}</span>
                              </div>
                            )}

                            <div className="memory-insight-foot">
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                                {Array.from(new Set(ins.sourceBookIds)).map((bid) => {
                                  const origIdx = ins.sourceBookIds.indexOf(bid);
                                  const title =
                                    (origIdx >= 0 ? ins.sourceBookTitles[origIdx] : '') ||
                                    books.find((b) => b.id === bid)?.title;
                                  if (!title) return null;
                                  return (
                                    <button
                                      key={`${ins.id}-${bid}`}
                                      type="button"
                                      className="voice-citation-chip"
                                      onClick={() => onOpenBook(bid)}
                                    >
                                      <BookOpen size={11} /> {title}
                                    </button>
                                  );
                                })}
                              </div>

                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className={`memory-insight-apply-btn ${ins.applied ? 'is-applied' : ''}`}
                                  onClick={() => onToggleInsightApplied(ins.id)}
                                >
                                  <CheckCircle2 size={12} /> {ins.applied ? 'Applied' : 'Mark applied'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-soft btn-sm"
                                  style={{ fontSize: '0.73rem', padding: '0.24rem 0.62rem' }}
                                  onClick={() => onDiscussInsight(ins)}
                                >
                                  <Mic size={11} /> Discuss
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Layer 2 — Collapsible & Paginated Raw Notes & Highlights Archive */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }} aria-label="Saved notes and highlights">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <button
            type="button"
            className="memory-archive-toggle"
            aria-expanded={rawArchiveExpanded}
            onClick={() => setRawArchiveExpanded((v) => !v)}
          >
            {rawArchiveExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', letterSpacing: '0.08em' }}>
              SAVED NOTES &amp; HIGHLIGHTS · {unified.length}
            </span>
          </button>
          <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontSize: '0.7rem' }}>
            {rawArchiveExpanded ? `Showing ${pagedRaw.length} of ${filteredRaw.length}` : 'Collapsed'}
          </span>
        </div>

        {/* Lightweight 1-line Quick Capture */}
        <form onSubmit={handleQuickAdd} className="memory-quick-capture">
          <input
            type="text"
            value={quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
            placeholder="Jot down a thought to keep — or tell Mempa below…"
            aria-label="Quick memory note"
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!quickNote.trim()}>
            <Plus size={14} /> Save
          </button>
        </form>

        {rawArchiveExpanded && (
          <>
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

            {/* Paginated Memory List */}
            {pagedRaw.length === 0 ? (
              <div className="surface-card" style={{ padding: '2rem 1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem' }}>
                  No raw notes match this filter
                </strong>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)', maxInlineSize: '420px', lineHeight: 1.5 }}>
                  Highlight passages while reading, jot a quick note above, or tell Mempa something worth remembering.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                {pagedRaw.map((mem) => {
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
                        <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.05rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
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

                {(remainingRaw > 0 || serverHasMore) && (
                  <div style={{ display: 'flex', justifyContent: 'center', paddingBlockStart: '0.25rem' }}>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      disabled={loadingMoreServer}
                      onClick={() => void handleLoadMoreRaw()}
                    >
                      {loadingMoreServer ? (
                        <>
                          <Loader2 size={12} className="spin" /> Loading…
                        </>
                      ) : remainingRaw > 0 ? (
                        `Show more (${remainingRaw} remaining)`
                      ) : (
                        'Load older from cloud'
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
