import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  FolderPlus,
  Globe,
  Loader2,
  Wand2,
  X,
} from 'lucide-react';
import { OrganicThreadMark } from './BrandMarks';
import type { Book, Collection } from '../types/mempa';
import { flattenCollectionOptions, getCollectionPathLabel } from '../lib/collections';
import {
  organizeLibraryCollections,
  type LibraryOrganizeProposal,
} from '../lib/sarvamApi';

type OrganizeLibraryDialogProps = {
  open: boolean;
  books: Book[];
  collections: Collection[];
  defaultOnlyUnsorted?: boolean;
  onClose: () => void;
  onApplyOrganization: (payload: {
    newCollections: Array<{
      tempId: string;
      name: string;
      parentRef: string | null;
      tone: Book['coverTone'];
    }>;
    assignments: Array<{
      bookId: string;
      targetRef: string;
    }>;
  }) => void;
};

const TONE_DOT: Record<Book['coverTone'], string> = {
  forest: '#176B53',
  amber: '#D9822B',
  terracotta: '#D45B43',
  indigo: '#38558C',
  plum: '#894579',
};

export function OrganizeLibraryDialog({
  open,
  books,
  collections,
  defaultOnlyUnsorted = false,
  onClose,
  onApplyOrganization,
}: OrganizeLibraryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const validColIds = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const unsortedCount = useMemo(
    () => books.filter((b) => !b.collectionId || !validColIds.has(b.collectionId)).length,
    [books, validColIds],
  );
  const flatCols = useMemo(
    () => flattenCollectionOptions(collections, books),
    [collections, books],
  );
  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const [onlyUnsorted, setOnlyUnsorted] = useState(defaultOnlyUnsorted && unsortedCount > 0);
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [proposal, setProposal] = useState<LibraryOrganizeProposal | null>(null);
  const [checkedNewIds, setCheckedNewIds] = useState<Set<string>>(() => new Set());
  const [checkedBookIds, setCheckedBookIds] = useState<Set<string>>(() => new Set());

  const runOrganize = async (unsortedFlag: boolean, customInstruction: string) => {
    setBusy(true);
    setError('');
    try {
      const colPayload = collections.map((c) => ({
        id: c.id,
        name: c.name,
        parentId: c.parentId || null,
        path: flatCols.find((o) => o.id === c.id)?.label || c.name,
      }));
      const res = await organizeLibraryCollections({
        books,
        collections: colPayload,
        onlyUnsorted: unsortedFlag,
        instruction: customInstruction,
      });
      setProposal(res);
      setCheckedNewIds(new Set(res.newCollections.map((c) => c.tempId)));
      setCheckedBookIds(new Set(res.assignments.map((a) => a.bookId)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze your library right now.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const startUnsorted = defaultOnlyUnsorted && unsortedCount > 0;
      setOnlyUnsorted(startUnsorted);
      setInstruction('');
      setProposal(null);
      setError('');
      dialog.showModal();
      void runOrganize(startUnsorted, '');
    } else if (!open && dialog.open) {
      dialog.close();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Safari fallback for closedby="any"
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

  const toggleNewCol = (tempId: string) => {
    setCheckedNewIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const toggleAssign = (bookId: string) => {
    setCheckedBookIds((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) next.delete(bookId);
      else next.add(bookId);
      return next;
    });
  };

  const selectedNewCols = useMemo(
    () => (proposal?.newCollections || []).filter((c) => checkedNewIds.has(c.tempId)),
    [proposal, checkedNewIds],
  );
  const selectedNewIdSet = useMemo(() => new Set(selectedNewCols.map((c) => c.tempId)), [selectedNewCols]);

  const selectedAssignments = useMemo(
    () =>
      (proposal?.assignments || []).filter(
        (a) =>
          checkedBookIds.has(a.bookId) &&
          (validColIds.has(a.targetRef) || selectedNewIdSet.has(a.targetRef)),
      ),
    [proposal, checkedBookIds, validColIds, selectedNewIdSet],
  );

  const totalSelected = selectedNewCols.length + selectedAssignments.length;

  const parentLabelFor = (parentRef: string | null) => {
    if (!parentRef) return 'Top-level';
    const existing = flatCols.find((c) => c.id === parentRef);
    if (existing) return `Inside ${existing.label}`;
    const proposed = proposal?.newCollections.find((c) => c.tempId === parentRef);
    if (proposed) return `Inside ${proposed.name}`;
    return 'Top-level';
  };

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <div>
          <div className="section-kicker">Organize Anytime · Books, PDFs &amp; Articles</div>
          <h1 id={titleId} className="dialog-title">
            Smart Organize Library
          </h1>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close smart organize">
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body">
        {/* Controls: Scope + Custom natural-language instruction */}
        <div
          className="surface-card"
          style={{
            padding: '0.85rem 0.95rem',
            background: 'var(--bg-paper)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            {unsortedCount > 0 && (
              <button
                type="button"
                className={`btn btn-sm ${onlyUnsorted ? 'btn-primary' : ''}`}
                onClick={() => setOnlyUnsorted(true)}
              >
                Unsorted only ({unsortedCount})
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm ${!onlyUnsorted ? 'btn-primary' : ''}`}
              onClick={() => setOnlyUnsorted(false)}
            >
              Entire library ({books.length})
            </button>
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Optional instruction (e.g., “Group all AI articles under a nested folder” or “Split into Deep Work & Leisure”)…"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy) void runOrganize(onlyUnsorted, instruction);
              }}
              style={{
                flex: 1,
                minInlineSize: '210px',
                padding: '0.5rem 0.72rem',
                borderRadius: '9px',
                border: '1px solid var(--border-strong)',
                background: 'var(--bg-card)',
                fontSize: '0.82rem',
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => runOrganize(onlyUnsorted, instruction)}
            >
              {busy ? (
                <>
                  <Loader2 size={13} className="spin" /> Thinking…
                </>
              ) : (
                <>
                  <Wand2 size={13} /> Refresh Plan
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div style={{ padding: '0.65rem 0.85rem', borderRadius: '10px', background: '#fcebe8', color: '#992d1f', fontSize: '0.82rem' }}>
            {error}
          </div>
        )}

        {busy && !proposal && (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--ink-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.55rem' }}>
            <Loader2 size={22} className="spin" color="var(--brand-forest)" />
            <span style={{ fontSize: '0.86rem' }}>Reviewing your reads and nested collections…</span>
          </div>
        )}

        {proposal && (
          <>
            <div
              className="surface-card"
              style={{
                padding: '0.72rem 0.95rem',
                background: 'var(--bg-sage-soft)',
                borderColor: 'rgba(23, 107, 83, 0.2)',
                fontSize: '0.83rem',
                color: 'var(--brand-forest)',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
              }}
            >
              <OrganicThreadMark state="connected" size="sm" /> {proposal.summary}
            </div>

            {proposal.newCollections.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                  New Collections to Create ({selectedNewCols.length}/{proposal.newCollections.length})
                </div>
                {proposal.newCollections.map((col) => (
                  <label
                    key={col.tempId}
                    className="surface-card"
                    style={{
                      padding: '0.58rem 0.8rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.55rem',
                      cursor: 'pointer',
                      background: checkedNewIds.has(col.tempId) ? 'var(--bg-card)' : 'var(--bg-paper)',
                      opacity: checkedNewIds.has(col.tempId) ? 1 : 0.65,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checkedNewIds.has(col.tempId)}
                      onChange={() => toggleNewCol(col.tempId)}
                    />
                    <FolderPlus size={14} color={TONE_DOT[col.tone]} />
                    <strong style={{ fontSize: '0.84rem' }}>{col.name}</strong>
                    <span className="pill" style={{ fontSize: '0.68rem', marginInlineStart: 'auto' }}>
                      {parentLabelFor(col.parentRef)}
                    </span>
                  </label>
                ))}
              </div>
            )}

            {proposal.assignments.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                  Suggested Moves ({selectedAssignments.length}/{proposal.assignments.length})
                </div>
                {proposal.assignments.map((assign) => {
                  const book = bookById.get(assign.bookId);
                  if (!book) return null;
                  const fromLabel = getCollectionPathLabel(collections, book.collectionId) || 'Unsorted';
                  const checked = checkedBookIds.has(assign.bookId);
                  return (
                    <label
                      key={assign.bookId}
                      className="surface-card"
                      style={{
                        padding: '0.62rem 0.82rem',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.55rem',
                        cursor: 'pointer',
                        background: checked ? 'var(--bg-card)' : 'var(--bg-paper)',
                        opacity: checked ? 1 : 0.65,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAssign(assign.bookId)}
                        style={{ marginBlockStart: '0.22rem' }}
                      />
                      <div style={{ flex: 1, minInlineSize: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.85rem', fontWeight: 600 }}>
                          {book.sourceKind === 'web-article' && <Globe size={12} color="var(--brand-amber)" />}
                          <span>{book.title}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginBlockStart: '0.22rem', fontSize: '0.74rem' }}>
                          <span style={{ color: 'var(--ink-muted)' }}>{fromLabel}</span>
                          <ArrowRight size={11} color="var(--ink-muted)" />
                          <span style={{ color: 'var(--brand-forest)', fontWeight: 700 }}>{assign.targetPath}</span>
                        </div>
                        {assign.reason && (
                          <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)', marginBlockStart: '0.15rem' }}>
                            {assign.reason}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            ) : (
              proposal.newCollections.length === 0 && (
                <div style={{ padding: '1.2rem', textAlign: 'center', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                  Everything in this scope is already neatly placed. Try adding a custom instruction above (e.g., “Split into sub-collections”) to reorganize further!
                </div>
              )
            )}
          </>
        )}
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || totalSelected === 0}
          onClick={() => {
            onApplyOrganization({
              newCollections: selectedNewCols,
              assignments: selectedAssignments.map((a) => ({
                bookId: a.bookId,
                targetRef: a.targetRef,
              })),
            });
            onClose();
          }}
        >
          <Check size={14} /> Apply Selected ({totalSelected})
        </button>
      </div>
    </dialog>
  );
}
