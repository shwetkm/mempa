import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Edit3,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  Save,
  Scale,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Book,
  KnowledgeBrief,
  ReaderJumpTarget,
  RecallSession,
  UserMemory,
} from '../types/mempa';
import { generateKnowledgeBrief } from '../lib/sarvamApi';
import { inferSourceType, SOURCE_TYPE_META } from '../lib/coach';
import { formatTimestamp } from '../lib/srs';

type KnowledgeBriefPanelProps = {
  books: Book[];
  recalls: RecallSession[];
  userMemories: UserMemory[];
  personalizationEnabled: boolean;
  briefs: KnowledgeBrief[];
  initialQuestion?: string;
  initialSourceIds?: string[];
  onSaveBrief: (brief: KnowledgeBrief) => void;
  onUpdateBrief: (briefId: string, patch: Partial<KnowledgeBrief>) => void;
  onDeleteBrief: (briefId: string) => void;
  onOpenBook: (bookId: string, jump?: Omit<ReaderJumpTarget, 'bookId'>) => void;
  onDiscussBrief: (brief: KnowledgeBrief) => void;
};

const SUGGESTED_SYNTHESIS_QUESTIONS = [
  'How do my sources compare on making better decisions under uncertainty?',
  'What recurring principles across my reading help knowledge compound over time?',
  'Where do my books and articles disagree on intuition versus structured analysis?',
];

export function KnowledgeBriefPanel({
  books,
  recalls,
  userMemories,
  personalizationEnabled,
  briefs,
  initialQuestion = '',
  initialSourceIds,
  onSaveBrief,
  onUpdateBrief,
  onDeleteBrief,
  onOpenBook,
  onDiscussBrief,
}: KnowledgeBriefPanelProps) {
  const activeBooks = useMemo(() => books.filter((b) => !b.archived), [books]);
  const [selectedBriefId, setSelectedBriefId] = useState<string | null>(briefs[0]?.id || null);
  const [creatingNew, setCreatingNew] = useState(briefs.length === 0 || Boolean(initialQuestion));
  const [question, setQuestion] = useState(initialQuestion);
  const [scope, setScope] = useState<'selected' | 'library'>('selected');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialSourceIds && initialSourceIds.length > 0) return initialSourceIds;
    return activeBooks.slice(0, Math.min(3, activeBooks.length)).map((b) => b.id);
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Inline editing state
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editOverview, setEditOverview] = useState('');
  const [editThemes, setEditThemes] = useState('');
  const [editAgreements, setEditAgreements] = useState('');
  const [editDisagreements, setEditDisagreements] = useState('');
  const [editUserNotes, setEditUserNotes] = useState('');
  const [editGaps, setEditGaps] = useState('');

  const activeBrief = useMemo(
    () => briefs.find((b) => b.id === selectedBriefId) || briefs[0] || null,
    [briefs, selectedBriefId],
  );

  const toggleSource = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleGenerate = async (regenerateTarget?: KnowledgeBrief) => {
    const q = (regenerateTarget ? regenerateTarget.question : question).trim();
    if (!q) {
      setError('Enter a question or topic to synthesize.');
      return;
    }
    const targetScope = regenerateTarget ? regenerateTarget.scope : scope;
    const chosenBooks =
      targetScope === 'library'
        ? activeBooks
        : activeBooks.filter((b) =>
            (regenerateTarget ? selectedIds.length > 0 ? selectedIds : regenerateTarget.sourceBookIds : selectedIds).includes(b.id),
          );

    if (chosenBooks.length === 0) {
      setError('Select at least one source from your library to build a Knowledge Brief.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const res = await generateKnowledgeBrief({
        question: q,
        scope: targetScope,
        books: chosenBooks,
        recalls,
        userMemories: personalizationEnabled ? userMemories : [],
        existingBrief: regenerateTarget || null,
      });

      const nowIso = new Date().toISOString();
      if (regenerateTarget) {
        onUpdateBrief(regenerateTarget.id, {
          ...res.brief,
          sourceBookIds: chosenBooks.map((b) => b.id),
          updatedAt: nowIso,
        });
        setSelectedBriefId(regenerateTarget.id);
      } else {
        const created: KnowledgeBrief = {
          id: `brief-${Date.now()}`,
          question: q,
          scope: targetScope,
          sourceBookIds: chosenBooks.map((b) => b.id),
          ...res.brief,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        onSaveBrief(created);
        setSelectedBriefId(created.id);
        setCreatingNew(false);
        setQuestion('');
      }
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build Knowledge Brief right now.');
    } finally {
      setBusy(false);
    }
  };

  const startEditing = (brief: KnowledgeBrief) => {
    setEditTitle(brief.title);
    setEditOverview(brief.overview);
    setEditThemes(brief.keyThemes.join('\n'));
    setEditAgreements(brief.agreements.join('\n'));
    setEditDisagreements(brief.disagreements.join('\n'));
    setEditUserNotes(brief.userNotesSection.join('\n'));
    setEditGaps(brief.knowledgeGaps.join('\n'));
    setEditing(true);
  };

  const saveEdits = () => {
    if (!activeBrief) return;
    const splitLines = (raw: string) =>
      raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    onUpdateBrief(activeBrief.id, {
      title: editTitle.trim() || activeBrief.title,
      overview: editOverview.trim(),
      keyThemes: splitLines(editThemes),
      agreements: splitLines(editAgreements),
      disagreements: splitLines(editDisagreements),
      userNotesSection: splitLines(editUserNotes),
      knowledgeGaps: splitLines(editGaps),
      updatedAt: new Date().toISOString(),
    });
    setEditing(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Top Bar: Saved Briefs Switcher + New Brief Button */}
      <div className="surface-card" style={{ padding: '0.9rem 1.1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <Layers size={13} /> Knowledge Briefs ({briefs.length})
          </span>
          {briefs.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`btn btn-sm ${!creatingNew && activeBrief?.id === b.id ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.76rem' }}
              onClick={() => {
                setSelectedBriefId(b.id);
                setCreatingNew(false);
                setEditing(false);
              }}
            >
              {b.title.length > 34 ? `${b.title.slice(0, 34)}…` : b.title}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`btn btn-sm ${creatingNew ? '' : 'btn-primary'}`}
          onClick={() => {
            setCreatingNew((v) => !v);
            setEditing(false);
            setError('');
          }}
        >
          {creatingNew && activeBrief ? <><X size={13} /> Back to Brief</> : <><Plus size={13} /> New Knowledge Brief</>}
        </button>
      </div>

      {/* CREATE NEW BRIEF BUILDER */}
      {(creatingNew || !activeBrief) && (
        <section className="surface-card" style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div>
            <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
              Knowledge Synthesis · Signature Capability
            </div>
            <h2 style={{ margin: '0.12rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.2rem', fontWeight: 700 }}>
              Synthesize an Editable Knowledge Brief
            </h2>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
              Select the books, articles, or papers you want to bring together. mempa clusters themes, preserves disagreements without flattening nuance, and keeps your own notes cleanly separated from published claims.
            </p>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.78rem', fontWeight: 600 }}>
            Question or topic to synthesize
            <input
              type="text"
              placeholder="e.g., How should I balance deliberate analysis with reversible experiments?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy) void handleGenerate();
              }}
              style={{ padding: '0.56rem 0.78rem', borderRadius: '10px', border: '1px solid var(--border-strong)', background: 'var(--bg-paper)', fontSize: '0.88rem' }}
            />
          </label>

          {/* Quick starter questions */}
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {SUGGESTED_SYNTHESIS_QUESTIONS.map((sq) => (
              <button
                key={sq}
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: '0.72rem', border: '1px solid var(--border-hairline)', borderRadius: '999px' }}
                onClick={() => setQuestion(sq)}
              >
                {sq}
              </button>
            ))}
          </div>

          {/* Scope selector: Selected sources first (default) or Whole library */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>Sources to include</span>
              <div style={{ display: 'inline-flex', background: 'var(--bg-subtle)', padding: '0.16rem', borderRadius: '9px', gap: '0.12rem' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${scope === 'selected' ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ fontSize: '0.73rem', padding: '0.2rem 0.55rem' }}
                  onClick={() => setScope('selected')}
                >
                  Selected sources ({selectedIds.length})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${scope === 'library' ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ fontSize: '0.73rem', padding: '0.2rem 0.55rem' }}
                  onClick={() => setScope('library')}
                >
                  Relevant across library ({activeBooks.length})
                </button>
              </div>
            </div>

            {scope === 'selected' && (
              activeBooks.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                  Add books, articles, or PDFs to your Library first to synthesize them.
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {activeBooks.map((b) => {
                    const checked = selectedIds.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={checked}
                        className={`btn btn-sm ${checked ? 'btn-primary' : ''}`}
                        style={{ fontSize: '0.76rem' }}
                        onClick={() => toggleSource(b.id)}
                      >
                        {checked ? <Check size={12} /> : <Plus size={12} />}
                        <span>{b.title}</span>
                        <span style={{ opacity: 0.72, fontSize: '0.68rem' }}>
                          ({SOURCE_TYPE_META[inferSourceType(b)].shortLabel})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )
            )}
          </div>

          {error && (
            <div style={{ padding: '0.5rem 0.75rem', borderRadius: '8px', background: '#fcebe8', color: '#992d1f', fontSize: '0.8rem' }}>
              {error}
            </div>
          )}

          <div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !question.trim() || activeBooks.length === 0}
              onClick={() => void handleGenerate()}
            >
              {busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              {busy ? 'Synthesizing Knowledge Brief…' : 'Build Knowledge Brief'}
            </button>
          </div>
        </section>
      )}

      {/* ACTIVE KNOWLEDGE BRIEF VIEW / EDITOR */}
      {!creatingNew && activeBrief && (
        <article className="surface-card" style={{ padding: '1.3rem 1.4rem', display: 'flex', flexDirection: 'column', gap: '1.05rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ flex: 1, minInlineSize: '220px' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--brand-forest)' }}>
                Knowledge Brief · {activeBrief.sourceBookIds.length} source{activeBrief.sourceBookIds.length === 1 ? '' : 's'} · Updated {formatTimestamp(activeBrief.updatedAt)}
              </div>
              <h2 style={{ margin: '0.18rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.38rem', fontWeight: 700 }}>
                {activeBrief.title}
              </h2>
              <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginBlockStart: '0.18rem' }}>
                Question: “{activeBrief.question}”
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.38rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={() => onDiscussBrief(activeBrief)}>
                <MessageSquareText size={13} /> Discuss
              </button>
              {editing ? (
                <>
                  <button type="button" className="btn btn-primary btn-sm" onClick={saveEdits}>
                    <Save size={13} /> Save Edits
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => startEditing(activeBrief)}>
                    <Edit3 size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => void handleGenerate(activeBrief)}
                    title="Regenerate or extend this brief with latest notes and sources"
                  >
                    <RefreshCw size={13} className={busy ? 'spin-icon' : ''} /> Regenerate
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: '#a33223' }}
                    aria-label="Delete Knowledge Brief"
                    onClick={() => {
                      onDeleteBrief(activeBrief.id);
                      setSelectedBriefId(null);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          </div>

          {editing ? (
            /* INLINE BRIEF EDITOR */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.76rem', fontWeight: 600 }}>
                Title
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  style={{ padding: '0.45rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-paper)' }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.76rem', fontWeight: 600 }}>
                Overview &amp; Scope
                <textarea rows={3} value={editOverview} onChange={(e) => setEditOverview(e.target.value)} style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-paper)' }} />
              </label>
              {(
                [
                  ['Key Themes & Recurring Ideas (one per line)', editThemes, setEditThemes],
                  ['Where Sources Agree & Why (one per line)', editAgreements, setEditAgreements],
                  ['Where Sources Disagree — Competing Assumptions (one per line)', editDisagreements, setEditDisagreements],
                  ['Your Own Notes & Reflections (one per line)', editUserNotes, setEditUserNotes],
                  ['Knowledge Gaps & Open Questions (one per line)', editGaps, setEditGaps],
                ] as const
              ).map(([label, val, setter]) => (
                <label key={label} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.76rem', fontWeight: 600 }}>
                  {label}
                  <textarea
                    rows={3}
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', fontSize: '0.84rem', lineHeight: 1.5 }}
                  />
                </label>
              ))}
            </div>
          ) : (
            /* STRUCTURED 7-SECTION KNOWLEDGE BRIEF */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
              {/* 1. Overview & Scope */}
              <div style={{ padding: '0.85rem 1rem', borderRadius: '11px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                <div className="kb-section-label">1 · Overview &amp; Scope (AI Synthesis)</div>
                <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem', lineHeight: 1.6, color: 'var(--ink-primary)' }}>
                  {activeBrief.overview}
                </p>
              </div>

              {/* 2. Key Themes */}
              {activeBrief.keyThemes.length > 0 && (
                <div>
                  <div className="kb-section-label">2 · Key Themes &amp; Recurring Ideas</div>
                  <ul className="kb-list">
                    {activeBrief.keyThemes.map((t, idx) => (
                      <li key={idx}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 3 & 4. Agreements vs Disagreements (Preserved Contradictions — Non-Negotiable!) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.8rem' }}>
                <div style={{ padding: '0.9rem 1rem', borderRadius: '11px', background: 'var(--bg-sage-soft)', border: '1px solid rgba(23, 107, 83, 0.2)' }}>
                  <div className="kb-section-label" style={{ color: 'var(--brand-forest)' }}>
                    <Check size={12} /> 3 · Where Sources Agree &amp; Why
                  </div>
                  <ul className="kb-list">
                    {activeBrief.agreements.map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ padding: '0.9rem 1rem', borderRadius: '11px', background: 'var(--bg-coral-soft)', border: '1px solid rgba(212, 91, 67, 0.24)' }}>
                  <div className="kb-section-label" style={{ color: '#9a3624' }}>
                    <Scale size={12} /> 4 · Where Sources Disagree (Contradictions Preserved)
                  </div>
                  <ul className="kb-list">
                    {activeBrief.disagreements.map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* 5. User's Own Notes & Reflections (Clearly separated from published claims) */}
              <div style={{ padding: '0.9rem 1rem', borderRadius: '11px', background: 'var(--bg-amber-soft)', border: '1px solid rgba(217, 130, 43, 0.28)' }}>
                <div className="kb-section-label" style={{ color: '#7a4412' }}>
                  <FileText size={12} /> 5 · Your Own Notes &amp; Reflections (Separated from Published Claims)
                </div>
                <ul className="kb-list">
                  {activeBrief.userNotesSection.map((n, idx) => (
                    <li key={idx}>{n}</li>
                  ))}
                </ul>
              </div>

              {/* 6. Knowledge Gaps & Open Questions */}
              {activeBrief.knowledgeGaps.length > 0 && (
                <div style={{ padding: '0.85rem 1rem', borderRadius: '11px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                  <div className="kb-section-label">
                    <HelpCircle size={12} /> 6 · Knowledge Gaps &amp; Questions Worth Investigating Next
                  </div>
                  <ul className="kb-list">
                    {activeBrief.knowledgeGaps.map((g, idx) => (
                      <li key={idx}>{g}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 7. Source List with Deep Links */}
              <div>
                <div className="kb-section-label" style={{ marginBlockEnd: '0.45rem' }}>
                  <BookOpen size={12} /> 7 · Source Attribution &amp; Deep Links
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '0.55rem' }}>
                  {activeBrief.sourceLinks.map((src, idx) => (
                    <button
                      key={`${src.bookId}-${idx}`}
                      type="button"
                      onClick={() => onOpenBook(src.bookId, { anchor: src.anchor, snippet: src.snippet })}
                      style={{
                        textAlign: 'left',
                        padding: '0.7rem 0.82rem',
                        borderRadius: '10px',
                        background: 'var(--bg-paper)',
                        border: '1px solid var(--border-hairline)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.22rem',
                      }}
                    >
                      <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '0.9rem', color: 'var(--brand-forest)' }}>
                        {src.title}
                      </strong>
                      {src.anchor && <span style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>{src.anchor}</span>}
                      {src.snippet && (
                        <span style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)', lineHeight: 1.4 }}>
                          “{src.snippet}”
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <AlertTriangle size={12} /> Published source claims, your own notes, and AI synthesis are separated above. Click <strong>Edit</strong> anytime to correct or extend this brief.
              </div>
            </div>
          )}
        </article>
      )}
    </div>
  );
}
