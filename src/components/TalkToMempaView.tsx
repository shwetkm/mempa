import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  Mic,
  MicOff,
  Pencil,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  Book,
  ReadingCommitment,
  StructuredMemoryItem,
  SupportedLanguageCode,
  VoiceCompanionTurn,
} from '../types/mempa';
import { MEMORY_ORIGIN_LABELS } from '../lib/memoryEngine';
import type { CompanionVoiceState } from './MempaCompanionVisuals';
import { MempaPresenceRibbon } from './MempaCompanionVisuals';
import { formatCommitmentDate } from '../lib/commitments';
import { getReadingStatus } from '../lib/coach';
import { formatTimestamp } from '../lib/srs';

type TalkToMempaViewProps = {
  books: Book[];
  commitments: ReadingCommitment[];
  turns: VoiceCompanionTurn[];
  structuredMemories?: StructuredMemoryItem[];
  onAddMemory?: (item: Omit<StructuredMemoryItem, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateMemory?: (
    memoryId: string,
    patch: Partial<Pick<StructuredMemoryItem, 'content' | 'category' | 'userConfirmed' | 'userCorrected' | 'epistemicStage'>>,
  ) => void;
  onDeleteMemory?: (memoryId: string) => void;
  voiceState: CompanionVoiceState;
  alwaysOnActive?: boolean;
  micMuted?: boolean;
  micLevel: number;
  vadSpeechActive?: boolean;
  livePartialTranscript?: string;
  sttTransport?: 'sarvam-ws' | 'adaptive-vad-rest';
  errorMsg: string | null;
  canRetry: boolean;
  audioOutputEnabled: boolean;
  languageCode: SupportedLanguageCode;
  onToggleAudioOutput: () => void;
  onStartAlwaysOn: (focusBook: Book | null) => void;
  onToggleMute: (focusBook: Book | null) => void;
  onStopAlwaysOn: () => void;
  onSendText: (text: string, focusBook: Book | null) => void;
  onInterrupt: () => void;
  onRetry: () => void;
  onClearError: () => void;
  onClearHistory: () => void;
  onOpenBook: (bookId: string) => void;
  onOpenCommitment: (book: Book) => void;
};

const QUICK_CONVERSATION_PROMPTS = [
  'Help me decide what to read for 15 minutes today.',
  'Review my active reading commitments and check if my pace is realistic.',
  'Connect the ideas from what I have been reading this week.',
  'I missed reading yesterday — help me adjust without guilt.',
];

export function TalkToMempaView({
  books,
  commitments,
  turns,
  structuredMemories = [],
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  voiceState,
  alwaysOnActive = false,
  micMuted = false,
  micLevel,
  vadSpeechActive = false,
  livePartialTranscript = '',
  sttTransport = 'sarvam-ws',
  errorMsg,
  canRetry,
  audioOutputEnabled,
  languageCode,
  onToggleAudioOutput,
  onStartAlwaysOn,
  onToggleMute,
  onStopAlwaysOn,
  onSendText,
  onInterrupt,
  onRetry,
  onClearError,
  onClearHistory,
  onOpenBook,
  onOpenCommitment,
}: TalkToMempaViewProps) {
  const activeBooks = useMemo(
    () => books.filter((b) => !b.archived && getReadingStatus(b) !== 'finished'),
    [books],
  );
  const [focusBookId, setFocusBookId] = useState<string>('all');
  const [draft, setDraft] = useState('');
  const [newMemDraft, setNewMemDraft] = useState('');
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemDraft, setEditingMemDraft] = useState('');

  const focusBook = useMemo(
    () => (focusBookId === 'all' ? null : books.find((b) => b.id === focusBookId) || null),
    [books, focusBookId],
  );

  const activeCommitments = useMemo(
    () => commitments.filter((c) => c.status === 'active' || c.status === 'paused'),
    [commitments],
  );

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const autoStartedRef = useRef(false);

  // Auto-start Always-On voice when user enters Talk to Mempa (and release mic cleanly on leave)
  useEffect(() => {
    if (!autoStartedRef.current) {
      autoStartedRef.current = true;
      onStartAlwaysOn(focusBook);
    }
    return () => {
      onStopAlwaysOn();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMicToggle = () => {
    onToggleMute(focusBook);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    onSendText(text, focusBook);
  };

  const isLive = alwaysOnActive && !micMuted;
  const statusLine = !isLive
    ? micMuted
      ? 'Microphone muted · Tap mic to resume Always-On listening'
      : 'Tap mic once to start Always-On voice (interrupt anytime by speaking)'
    : voiceState === 'speaking'
      ? 'Mempa is speaking · Just start talking anytime to interrupt'
      : voiceState === 'thinking'
        ? 'Thinking… you can speak anytime to interrupt'
        : vadSpeechActive
          ? 'Hearing you… pause naturally when done'
          : 'Always-On · Just speak naturally — no need to press anything';

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
      {/* Editorial Header (Primary Stitch AskMempa.html) */}
      <section
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBlockEnd: '1rem',
          borderBlockEnd: '1px solid var(--border-hairline)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxInlineSize: '640px' }}>
          <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
            VOICE-FIRST READING COMPANION · PERSISTENT MEMORY
          </span>
          <h1 className="today-display-h1" style={{ fontFamily: 'var(--font-serif)', fontWeight: 600 }}>
            Talk through what you’re reading
          </h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            className="font-mono-sm"
            style={{
              padding: '0.3rem 0.65rem',
              borderRadius: '9999px',
              background: 'var(--bg-surface-low)',
              border: '1px solid var(--border-hairline)',
              color: 'var(--ink-secondary)',
            }}
            title="Active Voice Activity Detection transport"
          >
            {isLive ? 'Always-On' : 'Muted'} · {sttTransport === 'sarvam-ws' ? 'Sarvam WS VAD' : 'Adaptive VAD'} · {languageCode}
          </span>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={onToggleAudioOutput}
            aria-pressed={audioOutputEnabled}
            title={audioOutputEnabled ? 'Mute spoken replies' : 'Enable spoken replies (Bulbul TTS)'}
          >
            {audioOutputEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span>{audioOutputEnabled ? 'Voice replies on' : 'Voice replies muted'}</span>
          </button>
        </div>
      </section>

      {/* Two-Column Asymmetric Layout (7 cols Voice & Transcript | 5 cols Context & Commitments) */}
      <div className="talk-v2-grid">
        {/* Left: Forest-Ink Voice Stage + Persistent Transcript + Text Fallback */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minInlineSize: 0 }}>
          {/* Signature Forest-Ink Mempa Voice Stage */}
          <section className="talk-voice-stage" aria-label="Mempa Voice Stage">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', inlineSize: '100%', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <span className="mempa-dot-coral" aria-hidden="true" />
                <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.07em' }}>
                  MEMPA · VOICE COMPANION
                </span>
              </div>

              <div className="mempa-state-pills" role="status" aria-label="Voice companion state">
                <span className={`mempa-state-pill ${voiceState === 'listening' ? 'active' : ''}`}>Listening</span>
                <span className={`mempa-state-pill ${voiceState === 'thinking' ? 'active' : ''}`}>Thinking</span>
                <span className={`mempa-state-pill ${voiceState === 'speaking' ? 'active' : ''}`}>Speaking</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem', paddingBlock: '0.5rem' }}>
              <MempaPresenceRibbon state={voiceState} />

              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <button
                  type="button"
                  className={`talk-main-mic-btn ${isLive ? 'recording' : ''}`}
                  aria-label={isLive ? 'Mute always-on microphone' : 'Unmute and enable always-on microphone'}
                  aria-pressed={isLive}
                  onClick={handleMicToggle}
                  style={{
                    boxShadow:
                      isLive
                        ? `0 0 0 ${Math.round(6 + micLevel * 20)}px rgba(253, 111, 73, 0.28)`
                        : undefined,
                    opacity: isLive ? 1 : 0.72,
                  }}
                >
                  {isLive ? <Mic size={26} /> : <MicOff size={24} />}
                </button>

                {(voiceState === 'thinking' || voiceState === 'speaking') && (
                  <button
                    type="button"
                    className="mempa-voice-interrupt-btn"
                    onClick={onInterrupt}
                  >
                    <Square size={13} /> Stop speaking
                  </button>
                )}
              </div>

              <p style={{ margin: 0, fontSize: '0.9rem', color: '#fcf9f4', textAlign: 'center' }}>
                {statusLine}
              </p>

              {livePartialTranscript && (
                <p
                  style={{
                    margin: 0,
                    padding: '0.45rem 0.85rem',
                    borderRadius: '8px',
                    background: 'rgba(213, 250, 226, 0.12)',
                    color: '#d5fae2',
                    fontSize: '0.88rem',
                    fontStyle: 'italic',
                    maxInlineSize: '540px',
                    textAlign: 'center',
                  }}
                >
                  “{livePartialTranscript}”
                </p>
              )}
            </div>

            {errorMsg && (
              <div className="talk-error-banner" role="alert">
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span style={{ flex: 1 }}>{errorMsg}</span>
                {canRetry && (
                  <button type="button" className="btn btn-sm" style={{ background: '#fcf9f4', color: '#032517' }} onClick={onRetry}>
                    <RefreshCw size={12} /> Retry
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#d5fae2' }} onClick={onClearError}>
                  Dismiss
                </button>
              </div>
            )}

            {/* Text Fallback Composer */}
            <form onSubmit={handleSubmit} className="mempa-text-fallback" style={{ inlineSize: '100%' }}>
              <label htmlFor="talk-mempa-input" className="sr-only">
                Type a message to Mempa
              </label>
              <input
                id="talk-mempa-input"
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  focusBook
                    ? `Ask or reflect on “${focusBook.title}”…`
                    : 'Or type naturally — English, हिन्दी, ಕನ್ನಡ, தமிழ்…'
                }
              />
              <button type="submit" aria-label="Send message to Mempa" disabled={!draft.trim() || voiceState === 'thinking'}>
                <ArrowUp size={15} />
              </button>
            </form>
          </section>

          {/* Visible Persistent Conversation Transcript */}
          <section className="surface-card" style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }} aria-label="Conversation transcript">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBlockEnd: '0.65rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
              <span className="font-mono-sm" style={{ color: 'var(--ink-secondary)' }}>
                PERSISTENT TRANSCRIPT · {turns.length} {turns.length === 1 ? 'TURN' : 'TURNS'}
              </span>
              {turns.length > 0 && (
                <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }} onClick={onClearHistory}>
                  <Trash2 size={12} /> Clear transcript
                </button>
              )}
            </div>

            {turns.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingBlock: '0.5rem' }}>
                <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.08rem', color: 'var(--ink-primary)', lineHeight: 1.5 }}>
                  “Whenever you’re ready, we can talk through what you’re reading, revisit an idea you saved, or gently adjust your reading plan.”
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  {QUICK_CONVERSATION_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="commitment-chip"
                      onClick={() => onSendText(prompt, focusBook)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {turns.map((turn) => (
                  <article
                    key={turn.id}
                    className={`talk-transcript-turn ${turn.role === 'user' ? 'user-turn' : 'mempa-turn'}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span
                        className="font-mono-sm"
                        style={{
                          color: turn.role === 'mempa' ? 'var(--brand-coral)' : 'var(--brand-forest)',
                          fontWeight: 600,
                        }}
                      >
                        {turn.role === 'mempa' ? 'MEMPA' : `YOU · ${turn.modality.toUpperCase()}`}
                      </span>
                      {turn.bookTitle && (
                        <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                          · {turn.bookTitle}
                        </span>
                      )}
                      <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', marginInlineStart: 'auto' }}>
                        {formatTimestamp(turn.createdAt)}
                      </span>
                    </div>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.96rem', lineHeight: 1.6, color: 'var(--ink-primary)', whiteSpace: 'pre-wrap' }}>
                      {turn.text}
                    </p>
                    {turn.citations && turn.citations.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBlockStart: '0.45rem' }}>
                        {turn.citations.map((cit, idx) => (
                          <button
                            key={`${turn.id}-cit-${idx}`}
                            type="button"
                            className="btn btn-soft btn-sm"
                            style={{ fontSize: '0.73rem' }}
                            onClick={() => onOpenBook(cit.bookId)}
                          >
                            <BookOpen size={12} /> {cit.title}
                            {cit.location ? ` · ${cit.location}` : ''}
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: Context & Active Commitments Sidebar */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }} aria-label="Reading context">
          {/* Focus Context Picker */}
          <section className="surface-card" style={{ padding: '1rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
              CONVERSATION CONTEXT
            </span>
            <label htmlFor="talk-context-select" style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              Focus Mempa on a specific item or your whole library:
            </label>
            <select
              id="talk-context-select"
              value={focusBookId}
              onChange={(e) => setFocusBookId(e.target.value)}
              className="commitment-date-input"
              style={{ inlineSize: '100%' }}
            >
              <option value="all">Whole Library &amp; Commitments</option>
              {activeBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.progressPct}%)
                </option>
              ))}
            </select>
          </section>

          {/* Active Commitments Card */}
          <section className="surface-card" style={{ padding: '1rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', textTransform: 'uppercase' }}>
                YOUR COMMITMENTS ({activeCommitments.length})
              </span>
            </div>
            {activeCommitments.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                No active commitments yet. Add a book or pick one from Library when you want Mempa to help you stay consistent.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {activeCommitments.map((c) => {
                  const b = bookMap.get(c.bookId);
                  if (!b) return null;
                  return (
                    <div
                      key={c.id}
                      style={{
                        padding: '0.7rem 0.8rem',
                        borderRadius: '10px',
                        background: 'var(--bg-surface-low)',
                        border: '1px solid var(--border-hairline)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                        <strong style={{ fontSize: '0.88rem', color: 'var(--ink-primary)' }}>{b.title}</strong>
                        <span className="font-mono-sm" style={{ color: c.status === 'paused' ? 'var(--ink-muted)' : 'var(--brand-coral)' }}>
                          {c.status === 'paused' ? 'PAUSED' : `${c.targetMinutesPerSession}m`}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                        {formatCommitmentDate(c.targetDate)} · {b.progressPct}% read
                      </span>
                      <div style={{ display: 'flex', gap: '0.4rem', marginBlockStart: '0.15rem' }}>
                        <button type="button" className="btn btn-soft btn-sm" style={{ fontSize: '0.74rem' }} onClick={() => onOpenBook(b.id)}>
                          <BookOpen size={12} /> Read
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: '0.74rem' }} onClick={() => onOpenCommitment(b)}>
                          <Calendar size={12} /> Adjust
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Persistent Memory Verification & Correction Card (Milestone 4) */}
          <section className="surface-card" style={{ padding: '1rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }} aria-label="What Mempa remembers">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
                WHAT MEMPA REMEMBERS ({structuredMemories.length})
              </span>
            </div>

            {onAddMemory && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newMemDraft.trim()) return;
                  onAddMemory({
                    category: 'personal',
                    origin: 'user_said',
                    epistemicStage: 'understood',
                    content: newMemDraft.trim(),
                    evidenceQuote: newMemDraft.trim(),
                    sourceBookId: focusBook?.id,
                    sourceBookTitle: focusBook?.title,
                    confidence: 1.0,
                    userConfirmed: true,
                  });
                  setNewMemDraft('');
                }}
                style={{ display: 'flex', gap: '0.35rem' }}
              >
                <input
                  type="text"
                  value={newMemDraft}
                  onChange={(e) => setNewMemDraft(e.target.value)}
                  placeholder="Tell Mempa a preference or obstacle…"
                  aria-label="Add persistent memory"
                  className="commitment-date-input"
                  style={{ flex: 1, minInlineSize: 0 }}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={!newMemDraft.trim()} aria-label="Save memory">
                  <Plus size={13} />
                </button>
              </form>
            )}

            {structuredMemories.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                Mempa never fabricates memories. Add a reading preference, obstacle, or reflection above and you can correct or delete it anytime.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {structuredMemories.slice(0, 6).map((mem) => (
                  <div
                    key={mem.id}
                    style={{
                      padding: '0.6rem 0.72rem',
                      borderRadius: '9px',
                      background: 'var(--bg-surface-low)',
                      border: '1px solid var(--border-hairline)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.3rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem' }}>
                      <span className={`memory-origin-badge ${mem.origin}`}>
                        {MEMORY_ORIGIN_LABELS[mem.origin]}
                        {mem.userCorrected ? ' · Corrected' : ''}
                      </span>
                      <div style={{ display: 'inline-flex', gap: '0.2rem' }}>
                        {onUpdateMemory && editingMemId !== mem.id && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.15rem' }}
                            aria-label={`Correct memory`}
                            title="Correct memory"
                            onClick={() => {
                              setEditingMemId(mem.id);
                              setEditingMemDraft(mem.content);
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                        )}
                        {onDeleteMemory && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.15rem' }}
                            aria-label="Delete memory"
                            title="Delete memory"
                            onClick={() => onDeleteMemory(mem.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    {editingMemId === mem.id ? (
                      <div style={{ display: 'flex', gap: '0.3rem' }}>
                        <input
                          type="text"
                          autoFocus
                          value={editingMemDraft}
                          onChange={(e) => setEditingMemDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && editingMemDraft.trim()) {
                              onUpdateMemory?.(mem.id, { content: editingMemDraft.trim() });
                              setEditingMemId(null);
                            }
                            if (e.key === 'Escape') setEditingMemId(null);
                          }}
                          className="commitment-date-input"
                          style={{ flex: 1, minInlineSize: 0 }}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          aria-label="Save memory correction"
                          onClick={() => {
                            if (editingMemDraft.trim()) {
                              onUpdateMemory?.(mem.id, { content: editingMemDraft.trim() });
                            }
                            setEditingMemId(null);
                          }}
                        >
                          <Check size={12} />
                        </button>
                      </div>
                    ) : (
                      <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-primary)', lineHeight: 1.45 }}>
                        {mem.content}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
