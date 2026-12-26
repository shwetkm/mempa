import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Mic,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { Book, ReadingCommitment } from '../types/mempa';
import { getReadingStatus, inferSourceType, SOURCE_TYPE_META } from '../lib/coach';
import {
  suggestBacklogTriage,
  type PersonalizationProfile,
} from '../lib/personalizationMemory';
import { MempaBookmarkLogo, MempaPresenceRibbon } from './MempaCompanionVisuals';

export type BacklogDecision = 'read_now' | 'commit_later' | 'keep_background' | 'archive_let_go';

type BacklogResetModalProps = {
  open: boolean;
  books: Book[];
  commitments: ReadingCommitment[];
  personalizationProfile?: PersonalizationProfile;
  onClose: () => void;
  onApplyDecisions: (decisions: Record<string, BacklogDecision>) => void;
  onOpenCommitment: (book: Book) => void;
  onOpenTalk: () => void;
};

const GROUP_SIZE = 4;

export function BacklogResetModal({
  open,
  books,
  commitments,
  personalizationProfile,
  onClose,
  onApplyDecisions,
  onOpenCommitment,
  onOpenTalk,
}: BacklogResetModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [groupIdx, setGroupIdx] = useState(0);
  const [decisions, setDecisions] = useState<Record<string, BacklogDecision>>({});
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
      setGroupIdx(0);
      setDecisions({});
      setSavedBanner(false);
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  // Reviewable backlog: active non-finished items (Waiting, Planned, Reading Now)
  const backlogItems = useMemo(
    () =>
      books.filter((b) => {
        const st = getReadingStatus(b);
        return st === 'to_read' || st === 'planned' || st === 'reading';
      }),
    [books],
  );

  // Memory-powered triage suggestions (Priority match vs. High drop-off risk vs. Safe to park)
  const suggestions = useMemo(() => {
    if (!personalizationProfile || backlogItems.length === 0) return {};
    return suggestBacklogTriage({
      books: backlogItems,
      commitments,
      profile: personalizationProfile,
    });
  }, [backlogItems, commitments, personalizationProfile]);

  const hasSuggestions = Object.keys(suggestions).length > 0;
  const priorityMatchCount = useMemo(
    () => Object.values(suggestions).filter((s) => s.tone === 'priority').length,
    [suggestions],
  );

  const handleApplySuggestedAll = () => {
    const next: Record<string, BacklogDecision> = {};
    for (const [bookId, s] of Object.entries(suggestions)) {
      next[bookId] = s.decision;
    }
    setDecisions(next);
  };

  const groups = useMemo(() => {
    const out: Book[][] = [];
    for (let i = 0; i < backlogItems.length; i += GROUP_SIZE) {
      out.push(backlogItems.slice(i, i + GROUP_SIZE));
    }
    return out;
  }, [backlogItems]);

  const stats = useMemo(() => {
    const activeCommits = commitments.filter((c) => c.status === 'active').length;
    const waiting = books.filter((b) => getReadingStatus(b) === 'to_read').length;
    const completed = books.filter((b) => getReadingStatus(b) === 'finished').length;
    return {
      total: backlogItems.length,
      activeCommits,
      waiting,
      completed,
    };
  }, [books, backlogItems.length, commitments]);

  const decisionCounts = useMemo(() => {
    const c = { read_now: 0, commit_later: 0, keep_background: 0, archive_let_go: 0 };
    for (const d of Object.values(decisions)) c[d] += 1;
    return c;
  }, [decisions]);

  const reviewedCount = Object.keys(decisions).length;
  const clarityPct = backlogItems.length > 0 ? Math.round((reviewedCount / backlogItems.length) * 100) : 100;

  if (!open) {
    return <dialog ref={dialogRef} className="mempa-dialog backlog-reset-dialog" onCancel={onClose} />;
  }

  const activeGroup = groups[groupIdx] || [];

  const choose = (bookId: string, decision: BacklogDecision) => {
    setDecisions((prev) => ({ ...prev, [bookId]: decision }));
  };

  const handleSaveAndFinish = () => {
    if (reviewedCount > 0) {
      onApplyDecisions(decisions);
    }
    setSavedBanner(true);
    window.setTimeout(() => {
      onClose();
    }, 350);
  };

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog backlog-reset-dialog"
      aria-labelledby="backlog-reset-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      {/* Focused Task Header */}
      <div className="dialog-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          <MempaBookmarkLogo size={22} />
          <div>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block' }}>
              READING BACKLOG RESET
            </span>
            <h2 id="backlog-reset-title" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.25rem', fontWeight: 600 }}>
              You don’t have to read everything you’ve ever saved.
            </h2>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" aria-label="Close backlog reset" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
        {/* Mempa Gentle Companion Cue */}
        <div className="commitment-mempa-stage" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flex: 1, minInlineSize: '240px' }}>
            <MempaPresenceRibbon state="speaking" compact />
            <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.04rem', lineHeight: 1.4, color: '#fcf9f4' }}>
              {personalizationProfile && personalizationProfile.priorities.length > 0
                ? `“I matched your backlog against your current priorities (${priorityMatchCount} clear fit${priorityMatchCount === 1 ? '' : 's'}). Review my suggestions or tweak any item freely — letting go protects your focus.”`
                : '“Let’s look at just four at a time. Keep what still sparks curiosity, and archive the rest kindly — anything you let go is a gift to your focus.”'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            {hasSuggestions && (
              <button
                type="button"
                className="mempa-voice-interrupt-btn"
                style={{ padding: '0.42rem 0.85rem', fontSize: '0.78rem', background: 'rgba(255,255,255,0.14)', color: '#fcf9f4' }}
                onClick={handleApplySuggestedAll}
              >
                <Sparkles size={13} /> Pre-fill Mempa’s picks
              </button>
            )}
            <button
              type="button"
              className="mempa-voice-primary-btn"
              style={{ padding: '0.42rem 0.85rem', fontSize: '0.78rem' }}
              onClick={() => {
                onClose();
                onOpenTalk();
              }}
            >
              <Mic size={14} /> Talk through this list
            </button>
          </div>
        </div>

        {/* Backlog Snapshot & Clarity Bar */}
        <section className="commitment-summary-card" aria-label="Backlog clarity overview">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.6rem' }}>
            <div>
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', display: 'block' }}>Active backlog</span>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem' }}>{stats.total}</strong>
            </div>
            <div>
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', display: 'block' }}>Commitments</span>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--brand-forest)' }}>{stats.activeCommits}</strong>
            </div>
            <div>
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', display: 'block' }}>Waiting</span>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--brand-coral)' }}>{stats.waiting}</strong>
            </div>
            <div>
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', display: 'block' }}>Completed</span>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem' }}>{stats.completed}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingBlockStart: '0.55rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.8rem' }}>
              <span>
                Backlog clarity: <strong>{reviewedCount} of {backlogItems.length}</strong> reviewed
              </span>
              <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                {decisionCounts.read_now} read now · {decisionCounts.commit_later} later · {decisionCounts.keep_background} background · {decisionCounts.archive_let_go} let go
              </span>
            </div>
            <div style={{ inlineSize: '100%', blockSize: '6px', borderRadius: '9999px', background: 'var(--border-hairline)', overflow: 'hidden' }}>
              <div style={{ inlineSize: `${clarityPct}%`, blockSize: '100%', background: 'var(--brand-forest)', transition: 'inline-size 180ms ease' }} />
            </div>
          </div>
        </section>

        {savedBanner && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 0.85rem', borderRadius: '8px', background: 'rgba(3, 37, 23, 0.08)', color: 'var(--brand-forest)', fontSize: '0.86rem' }}>
            <CheckCircle2 size={16} /> Your reading space feels lighter — decisions saved.
          </div>
        )}

        {/* Group Selector Tabs (4 items per group) */}
        {groups.length > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }} role="tablist" aria-label="Backlog groups">
              {groups.map((grp, idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={groupIdx === idx}
                  className={`commitment-chip ${groupIdx === idx ? 'selected' : ''}`}
                  style={{ padding: '0.28rem 0.72rem', fontSize: '0.78rem' }}
                  onClick={() => setGroupIdx(idx)}
                >
                  Group {idx + 1} ({grp.length})
                </button>
              ))}
            </div>
            <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>4 ITEMS PER GROUP</span>
          </div>
        )}

        {/* Review Items */}
        {backlogItems.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-secondary)', textAlign: 'center', paddingBlock: '1rem' }}>
            Your active backlog is already clear!
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {activeGroup.map((book) => {
              const chosen = decisions[book.id];
              const stMeta = SOURCE_TYPE_META[inferSourceType(book)];
              const sug = suggestions[book.id];
              return (
                <article key={book.id} className="backlog-item-card" data-decision={chosen || ''}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem', minInlineSize: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                          {stMeta.shortLabel.toUpperCase()} · {book.author} · {book.progressPct}% read
                        </span>
                        {sug && (
                          <span className="backlog-memory-pill" data-tone={sug.tone}>
                            {sug.badge}
                          </span>
                        )}
                      </div>
                      <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.14rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
                        {book.title}
                      </h3>
                      {sug && (
                        <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', lineHeight: 1.4 }}>
                          {sug.reason}
                        </span>
                      )}
                    </div>
                    {chosen && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}
                        onClick={() => {
                          setDecisions((prev) => {
                            const next = { ...prev };
                            delete next[book.id];
                            return next;
                          });
                        }}
                      >
                        <RotateCcw size={11} /> Undo
                      </button>
                    )}
                  </div>

                  {/* Exact 4 Backlog Reset Choices */}
                  <div className="commitment-chip-row" role="group" aria-label={`Backlog decision for ${book.title}`}>
                    <button
                      type="button"
                      className={`commitment-chip ${chosen === 'read_now' ? 'selected' : ''}`}
                      onClick={() => choose(book.id, 'read_now')}
                    >
                      <BookOpen size={12} style={{ marginInlineEnd: '0.3rem', verticalAlign: '-1px' }} />
                      Read Now
                    </button>
                    <button
                      type="button"
                      className={`commitment-chip ${chosen === 'commit_later' ? 'selected' : ''}`}
                      onClick={() => choose(book.id, 'commit_later')}
                    >
                      <Calendar size={12} style={{ marginInlineEnd: '0.3rem', verticalAlign: '-1px' }} />
                      Commit to Later
                    </button>
                    <button
                      type="button"
                      className={`commitment-chip ${chosen === 'keep_background' ? 'selected' : ''}`}
                      onClick={() => choose(book.id, 'keep_background')}
                    >
                      <Clock size={12} style={{ marginInlineEnd: '0.3rem', verticalAlign: '-1px' }} />
                      Keep in Background
                    </button>
                    <button
                      type="button"
                      className={`commitment-chip ${chosen === 'archive_let_go' ? 'selected' : ''}`}
                      style={
                        chosen === 'archive_let_go'
                          ? { background: 'var(--brand-coral)', borderColor: 'var(--brand-coral)', color: '#fff' }
                          : undefined
                      }
                      onClick={() => choose(book.id, 'archive_let_go')}
                    >
                      <Archive size={12} style={{ marginInlineEnd: '0.3rem', verticalAlign: '-1px' }} />
                      Archive and Let Go
                    </button>
                  </div>

                  {chosen === 'commit_later' && (
                    <div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.75rem', color: 'var(--brand-coral)', padding: '0.15rem 0.35rem' }}
                        onClick={() => {
                          onApplyDecisions(decisions);
                          onClose();
                          onOpenCommitment(book);
                        }}
                      >
                        Pick a target date for “{book.title}” →
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="dialog-footer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
          {reviewedCount === 0
            ? 'Pick any decisions above — no pressure to review everything at once.'
            : `${reviewedCount} ${reviewedCount === 1 ? 'decision' : 'decisions'} ready to save`}
        </span>
        <div style={{ display: 'flex', gap: '0.45rem' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSaveAndFinish}>
            <Check size={15} /> Save &amp; Finish
          </button>
        </div>
      </div>
    </dialog>
  );
}
