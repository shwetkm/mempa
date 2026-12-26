import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  Clock,
  FileText,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Book,
  CommitmentCadence,
  CommitmentScopeType,
  ReadingCommitment,
} from '../types/mempa';
import {
  computeCommitmentPlan,
  formatCommitmentDate,
  localDateIso,
  shiftTargetDate,
} from '../lib/commitments';
import { inferSourceType, SOURCE_TYPE_META } from '../lib/coach';
import {
  MempaBookmarkLogo,
  MempaPresenceRibbon,
  type CompanionVoiceState,
} from './MempaCompanionVisuals';
import { parseAccountabilityVoiceIntent } from '../hooks/useMempaVoiceCompanion';
import type { SmartCommitmentDefaults } from '../lib/personalizationMemory';

type CommitmentPlannerModalProps = {
  open: boolean;
  book: Book | null;
  existingCommitment: ReadingCommitment | null;
  justAdded?: boolean;
  defaultMinutes?: number;
  smartDefaults?: SmartCommitmentDefaults | null;
  onSplitBookIntoParts?: (bookId: string, numParts: number, minutesPerPart: number) => void;
  voiceState?: CompanionVoiceState;
  voiceError?: string | null;
  onStartVoiceAnswer?: (onResolved?: (transcript: string, reply: string | null) => void) => void;
  onStopVoiceAnswer?: () => Promise<{ transcript: string | null; reply: string | null }>;
  onSendAccountabilityText?: (text: string) => Promise<string | null>;
  onSpeakAccountabilityPrompt?: (text: string) => void;
  onInterruptVoice?: () => void;
  onClose: () => void;
  onSaveCommitment: (
    payload: Omit<ReadingCommitment, 'id' | 'createdAt' | 'updatedAt' | 'rescheduleCount'>,
    existingId?: string,
  ) => void;
  onTogglePause?: (commitmentId: string) => void;
  onReschedule?: (commitmentId: string, newTargetDate: string) => void;
  onCancelCommitment?: (commitmentId: string) => void;
  onSaveToWaiting?: (bookId: string) => void;
};

const OBSTACLE_PRESETS = [
  'Late work evenings',
  'Too many tabs open',
  'Dense technical sections',
  'Low energy at night',
];

const TIME_WINDOWS = ['Morning (8:00 AM)', 'Afternoon', 'Evening (8:30 PM)', 'Before bed'];

function nextSundayIso(): string {
  const now = new Date();
  const day = now.getDay();
  const delta = day === 0 ? 7 : 7 - day;
  return localDateIso(delta);
}

export function CommitmentPlannerModal({
  open,
  book,
  existingCommitment,
  justAdded = false,
  defaultMinutes = 15,
  smartDefaults = null,
  onSplitBookIntoParts,
  voiceState = 'idle',
  voiceError = null,
  onStartVoiceAnswer,
  onStopVoiceAnswer,
  onSendAccountabilityText,
  onSpeakAccountabilityPrompt,
  onInterruptVoice,
  onClose,
  onSaveCommitment,
  onTogglePause,
  onReschedule,
  onCancelCommitment,
  onSaveToWaiting,
}: CommitmentPlannerModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const hydratedKeyRef = useRef<string | null>(null);
  const promptedBookIdRef = useRef<string | null>(null);

  const [scopeType, setScopeType] = useState<CommitmentScopeType>('whole_item');
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);
  const [targetMinutes, setTargetMinutes] = useState<number>(defaultMinutes);
  const [cadence, setCadence] = useState<CommitmentCadence>('three_per_week');
  const [preferredTimeWindow, setPreferredTimeWindow] = useState<string>('Evening (8:30 PM)');
  const [targetDate, setTargetDate] = useState<string | null>(nextSundayIso());
  const [obstacle, setObstacle] = useState<string>('Late work evenings');
  const [obstacleNote, setObstacleNote] = useState<string>('');
  const [checkInEnabled, setCheckInEnabled] = useState<boolean>(true);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState('');
  const [voiceReplyLog, setVoiceReplyLog] = useState<Array<{ speaker: 'YOU' | 'MEMPA'; text: string }>>([]);
  const [didSplitHere, setDidSplitHere] = useState(false);

  // Sync dialog open/close
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  // Hydrate fields once per (open, book.id, existingCommitment?.id) session so re-renders never wipe edits
  useEffect(() => {
    if (!open || !book) {
      hydratedKeyRef.current = null;
      promptedBookIdRef.current = null;
      return;
    }
    const sessionKey = `${book.id}:${existingCommitment?.id || 'new'}:${justAdded ? '1' : '0'}`;
    if (hydratedKeyRef.current === sessionKey) return;
    hydratedKeyRef.current = sessionKey;

    setConfirmCancel(false);
    setVoiceDraft('');
    setVoiceReplyLog([]);
    setDidSplitHere(false);
    if (existingCommitment) {
      setScopeType(existingCommitment.scopeType);
      setSelectedChapterIds(existingCommitment.targetChapterIds || []);
      setTargetMinutes(existingCommitment.targetMinutesPerSession || defaultMinutes);
      setCadence(existingCommitment.cadence);
      setPreferredTimeWindow(existingCommitment.preferredTimeWindow || 'Evening (8:30 PM)');
      setTargetDate(existingCommitment.targetDate);
      setObstacle(existingCommitment.obstacle || 'Late work evenings');
      setObstacleNote(existingCommitment.obstacleNote || '');
      setCheckInEnabled(existingCommitment.checkInEnabled);
    } else {
      setScopeType(smartDefaults?.scopeType || 'whole_item');
      const incomplete = (book.chapters || []).filter((c) => !c.completed);
      setSelectedChapterIds(incomplete.slice(0, 2).map((c) => c.id));
      setTargetMinutes(smartDefaults?.targetMinutes || defaultMinutes || 15);
      setCadence(smartDefaults?.cadence || 'three_per_week');
      setPreferredTimeWindow(smartDefaults?.preferredTimeWindow || 'Evening (8:30 PM)');
      setTargetDate(nextSundayIso());
      setObstacle(smartDefaults?.obstacle || 'Late work evenings');
      setObstacleNote('');
      setCheckInEnabled(true);
    }

    // Automatically ask accountability questions aloud when a book/article was just added
    if (justAdded && onSpeakAccountabilityPrompt && promptedBookIdRef.current !== book.id) {
      promptedBookIdRef.current = book.id;
      const openingPrompt =
        smartDefaults?.spokenOpeningPrompt ||
        `Another interesting read! Let's make sure ${book.title} doesn't just sit in your reading list. How much of it do you want to take on right now, and when would feel natural to finish?`;
      onSpeakAccountabilityPrompt(openingPrompt);
    }
  }, [open, book, existingCommitment, defaultMinutes, smartDefaults, justAdded, onSpeakAccountabilityPrompt]);

  const applySpokenOrTypedIntent = (userText: string) => {
    const patch = parseAccountabilityVoiceIntent(userText);
    if (patch.targetMinutesPerSession) setTargetMinutes(patch.targetMinutesPerSession);
    if (patch.cadence) setCadence(patch.cadence);
    if (patch.targetDate !== undefined) setTargetDate(patch.targetDate);
    if (patch.preferredTimeWindow) setPreferredTimeWindow(patch.preferredTimeWindow);
    if (patch.obstacle) setObstacle(patch.obstacle);
  };

  const handleVoiceButton = async () => {
    if (voiceState === 'listening' && onStopVoiceAnswer) {
      const res = await onStopVoiceAnswer();
      if (res.transcript) {
        applySpokenOrTypedIntent(res.transcript);
        setVoiceReplyLog((prev) => [
          ...prev,
          { speaker: 'YOU', text: res.transcript! },
          ...(res.reply ? [{ speaker: 'MEMPA' as const, text: res.reply }] : []),
        ]);
      }
    } else if ((voiceState === 'thinking' || voiceState === 'speaking') && onInterruptVoice) {
      onInterruptVoice();
    } else if (onStartVoiceAnswer) {
      onStartVoiceAnswer((transcript, reply) => {
        applySpokenOrTypedIntent(transcript);
        setVoiceReplyLog((prev) => [
          ...prev,
          { speaker: 'YOU', text: transcript },
          ...(reply ? [{ speaker: 'MEMPA' as const, text: reply }] : []),
        ]);
      });
    }
  };

  const handleAccountabilityTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = voiceDraft.trim();
    if (!cleaned) return;
    setVoiceDraft('');
    applySpokenOrTypedIntent(cleaned);
    setVoiceReplyLog((prev) => [...prev, { speaker: 'YOU', text: cleaned }]);
    if (onSendAccountabilityText) {
      const reply = await onSendAccountabilityText(cleaned);
      if (reply) {
        setVoiceReplyLog((prev) => [...prev, { speaker: 'MEMPA', text: reply }]);
      }
    }
  };

  const plan = useMemo(() => {
    if (!book) return null;
    return computeCommitmentPlan({
      book,
      scopeType,
      targetChapterIds: selectedChapterIds,
      targetMinutesPerSession: targetMinutes,
      cadence,
      preferredTimeWindow,
      targetDate,
    });
  }, [book, scopeType, selectedChapterIds, targetMinutes, cadence, preferredTimeWindow, targetDate]);

  if (!open || !book || !plan) {
    return <dialog ref={dialogRef} className="mempa-dialog commitment-planner-dialog" onCancel={onClose} />;
  }

  const stMeta = SOURCE_TYPE_META[inferSourceType(book)];
  const scopeLabel =
    scopeType === 'whole_item'
      ? `Whole ${stMeta.shortLabel.toLowerCase()} (${book.totalPages ? `${book.totalPages} pages` : `${book.chapters.length} sections`})`
      : scopeType === 'selected_sections'
        ? selectedChapterIds.length > 0
          ? `${selectedChapterIds.length} selected ${selectedChapterIds.length === 1 ? 'section' : 'sections'}`
          : 'Selected sections'
        : `Read for ${targetMinutes} minutes`;

  const toggleChapter = (id: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleConfirm = () => {
    onSaveCommitment(
      {
        bookId: book.id,
        scopeType,
        scopeLabel,
        targetChapterIds: scopeType === 'selected_sections' ? selectedChapterIds : undefined,
        targetMinutesPerSession: targetMinutes,
        cadence,
        preferredTimeWindow,
        targetDate,
        estimatedSessions: plan.estimatedSessions,
        obstacle,
        obstacleNote: obstacleNote.trim() || undefined,
        checkInEnabled,
        status: existingCommitment?.status === 'paused' ? 'paused' : 'active',
        pausedUntil: existingCommitment?.pausedUntil || null,
      },
      existingCommitment?.id,
    );
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog commitment-planner-dialog"
      aria-labelledby="commitment-modal-title"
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
              {justAdded
                ? 'JUST ADDED TO YOUR LIBRARY · ACCOUNTABILITY CHECK-IN'
                : existingCommitment
                  ? 'MANAGE READING COMMITMENT'
                  : 'NEW READING COMMITMENT'}
            </span>
            <h2 id="commitment-modal-title" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.25rem', fontWeight: 600 }}>
              {justAdded ? 'Let’s make a realistic plan for this read' : 'Plan a realistic pace together'}
            </h2>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" aria-label="Close commitment planner" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* 1. Selected Content Card */}
        <article className="commitment-item-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minInlineSize: 0 }}>
            <span className="font-mono-sm" style={{ color: 'var(--ink-secondary)' }}>
              {stMeta.label} · {book.author}
              {book.totalPages ? ` · ${book.totalPages} pages` : ` · ${book.chapters.length} sections`}
            </span>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.22rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
              {book.title}
            </h3>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              Estimated remaining reading time: ~{plan.estimatedMinutes} minutes ({book.progressPct}% complete)
            </p>
          </div>
          <span style={{ color: 'var(--brand-forest)', flexShrink: 0 }} aria-hidden="true">
            {book.pdfStorageKey ? <FileText size={22} /> : <BookOpen size={22} />}
          </span>
        </article>

        {/* 2. Forest-Ink Mempa Planning Stage (with Live Voice Accountability) */}
        <div className="commitment-mempa-stage">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <span className="mempa-dot-coral" aria-hidden="true" />
              <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.07em' }}>
                MEMPA · {justAdded ? 'ASKING ACCOUNTABILITY QUESTIONS' : 'PLANNING TOGETHER'}
              </span>
            </div>
            <span className="font-mono-sm" style={{ color: voiceState === 'listening' ? '#fd6f49' : '#d5fae2' }}>
              {voiceState === 'listening'
                ? 'LISTENING…'
                : voiceState === 'thinking'
                  ? 'THINKING…'
                  : voiceState === 'speaking'
                    ? 'SPEAKING'
                    : existingCommitment
                      ? `STATUS: ${existingCommitment.status.toUpperCase()}`
                      : 'VOICE OR TAP BELOW'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
            <MempaPresenceRibbon state={voiceState === 'idle' ? 'speaking' : voiceState} compact />
            <blockquote style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.08rem', lineHeight: 1.4, color: '#fcf9f4' }}>
              {justAdded
                ? `“${smartDefaults?.spokenOpeningPrompt || `Another interesting read! Let’s make sure “${book.title}” doesn’t become another thing sitting in your list. How much do you want to take on, and what pace feels realistic?`}”`
                : existingCommitment
                  ? '“Life shifts — let’s adjust the pace or pause cleanly without any guilt.”'
                  : '“Let’s make sure this doesn’t become another thing sitting in your list. Pick a pace that actually fits your week.”'}
            </blockquote>
          </div>

          {voiceReplyLog.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', padding: '0.55rem 0.7rem', borderRadius: '8px', background: 'rgba(255,255,255,0.08)', fontSize: '0.82rem' }}>
              {voiceReplyLog.slice(-4).map((entry, idx) => (
                <div key={idx} style={{ color: entry.speaker === 'YOU' ? '#d5fae2' : '#fcf9f4' }}>
                  <strong className="font-mono-sm" style={{ color: entry.speaker === 'YOU' ? '#fd6f49' : '#d5fae2', marginInlineEnd: '0.4rem' }}>
                    {entry.speaker} ·
                  </strong>
                  {entry.text}
                </div>
              ))}
            </div>
          )}

          {voiceError && (
            <div className="talk-error-banner" role="alert">
              <AlertCircle size={14} style={{ flexShrink: 0 }} />
              <span>{voiceError}</span>
            </div>
          )}

          {(onStartVoiceAnswer || onSendAccountabilityText) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {onStartVoiceAnswer && (
                  <button
                    type="button"
                    className="mempa-voice-primary-btn"
                    style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem' }}
                    aria-pressed={voiceState === 'listening'}
                    onClick={() => void handleVoiceButton()}
                  >
                    {voiceState === 'listening' ? <Square size={14} /> : <Mic size={14} />}
                    <span>
                      {voiceState === 'listening'
                        ? 'Finish speaking'
                        : 'Answer Mempa by voice'}
                    </span>
                  </button>
                )}
                {(voiceState === 'listening' || voiceState === 'thinking' || voiceState === 'speaking') && onInterruptVoice && (
                  <button type="button" className="mempa-voice-interrupt-btn" onClick={onInterruptVoice}>
                    <Square size={12} /> Interrupt
                  </button>
                )}
              </div>

              {onSendAccountabilityText && (
                <form onSubmit={(e) => void handleAccountabilityTextSubmit(e)} className="mempa-text-fallback">
                  <input
                    type="text"
                    value={voiceDraft}
                    onChange={(e) => setVoiceDraft(e.target.value)}
                    placeholder="Or answer in text (e.g. “20 min on weekdays by next week, late work evenings”)…"
                    aria-label="Answer Mempa's accountability questions"
                  />
                  <button type="submit" disabled={!voiceDraft.trim() || voiceState === 'thinking'} aria-label="Send accountability answer">
                    <ArrowUp size={14} />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Memory-informed smart suggestion banner (priority alignment + drop-off protection) */}
        {!existingCommitment && smartDefaults?.memoryHint && (
          <div className="commitment-memory-hint" role="note">
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', flex: 1, minInlineSize: 0 }}>
              <Sparkles size={14} style={{ color: 'var(--brand-forest)', flexShrink: 0, marginBlockStart: '2px' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', letterSpacing: '0.06em' }}>
                  TAILORED FROM YOUR MEMORY
                </span>
                <span style={{ fontSize: '0.84rem', color: 'var(--ink-primary)', lineHeight: 1.45 }}>
                  {smartDefaults.memoryHint}
                </span>
              </div>
            </div>
            {smartDefaults.shouldOfferSplit && onSplitBookIntoParts && !didSplitHere && (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                style={{ flexShrink: 0 }}
                onClick={() => {
                  onSplitBookIntoParts(
                    book.id,
                    smartDefaults.recommendedParts,
                    smartDefaults.minutesPerPart,
                  );
                  setDidSplitHere(true);
                  setTargetMinutes(Math.max(10, smartDefaults.minutesPerPart));
                }}
              >
                <Scissors size={13} /> Split into {smartDefaults.recommendedParts} parts now
              </button>
            )}
            {didSplitHere && (
              <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', flexShrink: 0 }}>
                ✓ Split into {smartDefaults.recommendedParts} parts
              </span>
            )}
          </div>
        )}

        {/* Quick Pause / Reschedule strip when editing an existing commitment */}
        {existingCommitment && (
          <div className="commitment-manage-bar">
            <span className="font-mono-sm" style={{ color: 'var(--ink-secondary)' }}>QUICK ADJUST:</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {onTogglePause && (
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => {
                    onTogglePause(existingCommitment.id);
                    onClose();
                  }}
                >
                  {existingCommitment.status === 'paused' ? (
                    <>
                      <Play size={13} /> Resume commitment
                    </>
                  ) : (
                    <>
                      <Pause size={13} /> Pause commitment
                    </>
                  )}
                </button>
              )}
              {onReschedule && (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const next = shiftTargetDate(targetDate, 2);
                      setTargetDate(next);
                      onReschedule(existingCommitment.id, next);
                    }}
                  >
                    <RotateCcw size={13} /> Move +2 days
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const next = shiftTargetDate(targetDate, 7);
                      setTargetDate(next);
                      onReschedule(existingCommitment.id, next);
                    }}
                  >
                    <Calendar size={13} /> Move +1 week
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Turn 1: Scope */}
        <section className="commitment-turn active">
          <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>1 · SCOPE</span>
          <p className="commitment-question">“How much of this do you actually want to take on right now?”</p>
          <div className="commitment-chip-row">
            <button
              type="button"
              className={`commitment-chip ${scopeType === 'whole_item' ? 'selected' : ''}`}
              onClick={() => setScopeType('whole_item')}
            >
              Finish the whole {stMeta.shortLabel.toLowerCase()}
            </button>
            {book.chapters.length > 1 && (
              <button
                type="button"
                className={`commitment-chip ${scopeType === 'selected_sections' ? 'selected' : ''}`}
                onClick={() => setScopeType('selected_sections')}
              >
                Selected sections only
              </button>
            )}
            <button
              type="button"
              className={`commitment-chip ${scopeType === 'time_boxed' ? 'selected' : ''}`}
              onClick={() => setScopeType('time_boxed')}
            >
              Read for {targetMinutes} minutes
            </button>
          </div>
          {scopeType === 'selected_sections' && book.chapters.length > 0 && (
            <div className="commitment-section-picker">
              {book.chapters.map((ch) => {
                const checked = selectedChapterIds.includes(ch.id);
                return (
                  <label key={ch.id} className={`commitment-section-item ${checked ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleChapter(ch.id)}
                    />
                    <span>{ch.title}</span>
                    <span className="font-mono-sm" style={{ marginInlineStart: 'auto', color: 'var(--ink-muted)' }}>
                      ~{ch.minutes || 8}m
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </section>

        {/* Turn 2: Target Finish Date */}
        <section className="commitment-turn">
          <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>2 · TARGET COMPLETION</span>
          <p className="commitment-question">“When would feel natural to wrap it up without rushing?”</p>
          <div className="commitment-chip-row">
            <button
              type="button"
              className={`commitment-chip ${targetDate === nextSundayIso() ? 'selected' : ''}`}
              onClick={() => setTargetDate(nextSundayIso())}
            >
              By Sunday ({formatCommitmentDate(nextSundayIso())})
            </button>
            <button
              type="button"
              className={`commitment-chip ${targetDate === localDateIso(7) ? 'selected' : ''}`}
              onClick={() => setTargetDate(localDateIso(7))}
            >
              In 1 week ({formatCommitmentDate(localDateIso(7))})
            </button>
            <button
              type="button"
              className={`commitment-chip ${targetDate === localDateIso(14) ? 'selected' : ''}`}
              onClick={() => setTargetDate(localDateIso(14))}
            >
              In 2 weeks
            </button>
            <button
              type="button"
              className={`commitment-chip ${targetDate === null ? 'selected' : ''}`}
              onClick={() => setTargetDate(null)}
            >
              No fixed date
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBlockStart: '0.35rem', flexWrap: 'wrap' }}>
            <label htmlFor="commitment-target-date" style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              Or pick an exact date:
            </label>
            <input
              id="commitment-target-date"
              type="date"
              value={targetDate || ''}
              min={localDateIso(0)}
              onChange={(e) => setTargetDate(e.target.value || null)}
              className="commitment-date-input"
            />
          </div>
        </section>

        {/* Turn 3: Realistic Schedule & Duration */}
        <section className="commitment-turn">
          <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>3 · REALISTIC SCHEDULE</span>
          <p className="commitment-question">“Which rhythm and session length actually fit your week?”</p>
          <div className="commitment-chip-row">
            {(
              [
                ['three_per_week', '3× per week'],
                ['weekdays', 'Weekdays'],
                ['daily', 'Daily'],
                ['weekends', 'Weekends'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`commitment-chip ${cadence === val ? 'selected' : ''}`}
                onClick={() => setCadence(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', marginBlockStart: '0.45rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              <Clock size={14} style={{ color: 'var(--ink-secondary)' }} />
              <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>Session length:</span>
              {[10, 15, 20, 30, 45].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${targetMinutes === m ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ fontSize: '0.75rem', padding: '0.18rem 0.5rem' }}
                  onClick={() => setTargetMinutes(m)}
                >
                  {m}m
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>Best time:</span>
              <select
                aria-label="Preferred reading time window"
                value={preferredTimeWindow}
                onChange={(e) => setPreferredTimeWindow(e.target.value)}
                className="commitment-date-input"
              >
                {TIME_WINDOWS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Turn 4: Likely Obstacles & Opt-In Check-in */}
        <section className="commitment-turn">
          <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>4 · OBSTACLES & CHECK-INS</span>
          <p className="commitment-question">“What usually gets in the way when you plan to read?”</p>
          <div className="commitment-chip-row">
            {OBSTACLE_PRESETS.map((item) => (
              <button
                key={item}
                type="button"
                className={`commitment-chip ${obstacle === item ? 'selected' : ''}`}
                onClick={() => setObstacle(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder="Optional note on what helps you stay consistent…"
            value={obstacleNote}
            onChange={(e) => setObstacleNote(e.target.value)}
            className="commitment-note-input"
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', color: 'var(--ink-secondary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={checkInEnabled}
              onChange={(e) => setCheckInEnabled(e.target.checked)}
            />
            <span>Offer a gentle check-in if I miss a planned session (pausable anytime)</span>
          </label>
        </section>

        {/* 5. Proposed Reading Plan Summary */}
        <section className="commitment-summary-card" aria-label="Proposed reading plan">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.15rem', fontWeight: 600 }}>
              Your proposed reading plan
            </h3>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', fontWeight: 600 }}>
              {plan.estimatedSessions} {plan.estimatedSessions === 1 ? 'SESSION' : 'SESSIONS'}
            </span>
          </div>

          <dl className="commitment-plan-dl">
            <div>
              <dt>Scope</dt>
              <dd>{scopeLabel}</dd>
            </div>
            <div>
              <dt>Target finish</dt>
              <dd>{formatCommitmentDate(targetDate)}</dd>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <dt>Schedule</dt>
              <dd>{plan.scheduleSummary}</dd>
            </div>
          </dl>

          {!plan.isRealistic && plan.gentleWarning && (
            <div className="commitment-pace-warning" role="status">
              <AlertCircle size={15} style={{ flexShrink: 0, marginBlockStart: '2px' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <span>{plan.gentleWarning}</span>
                <div>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    style={{ fontSize: '0.75rem' }}
                    onClick={() => setTargetDate(plan.projectedDate)}
                  >
                    Use calmer date ({formatCommitmentDate(plan.projectedDate)})
                  </button>
                </div>
              </div>
            </div>
          )}

          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
            Gentle safeguard for <strong style={{ color: 'var(--ink-primary)' }}>{obstacle}</strong>: if your planned window gets busy, Mempa will check in kindly and offer a 5-minute start or move it to tomorrow.
          </p>
        </section>
      </div>

      {/* Footer Actions */}
      <div className="dialog-footer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={handleConfirm}>
            <Check size={15} /> {existingCommitment ? 'Update reading plan' : 'Confirm reading plan'}
          </button>
          {!existingCommitment && onSaveToWaiting && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                onSaveToWaiting(book.id);
                onClose();
              }}
            >
              Save to Waiting instead
            </button>
          )}
        </div>

        {existingCommitment && onCancelCommitment && (
          confirmCancel ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'var(--brand-coral)', color: '#fff', borderColor: 'var(--brand-coral)' }}
                onClick={() => {
                  onCancelCommitment(existingCommitment.id);
                  onClose();
                }}
              >
                Confirm cancel
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmCancel(false)}>
                Keep
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ color: 'var(--ink-muted)' }}
              onClick={() => setConfirmCancel(true)}
            >
              <Trash2 size={13} /> Cancel commitment
            </button>
          )
        )}
      </div>
    </dialog>
  );
}
