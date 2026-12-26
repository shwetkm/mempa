import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  BookOpen,
  Check,
  History,
  Mic,
  MicOff,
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
  VoiceChatSession,
  VoiceCompanionTurn,
} from '../types/mempa';
import type { CompanionVoiceState } from './MempaCompanionVisuals';
import { MempaPresenceRibbon } from './MempaCompanionVisuals';
import { formatTimestamp } from '../lib/srs';

type TalkToMempaViewProps = {
  books: Book[];
  commitments: ReadingCommitment[];
  turns: VoiceCompanionTurn[];
  sessions?: VoiceChatSession[];
  activeSessionId?: string | null;
  onNewSession?: () => void;
  onSelectSession?: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  structuredMemories?: StructuredMemoryItem[];
  onAddMemory?: (item: Omit<StructuredMemoryItem, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateMemory?: (
    memoryId: string,
    patch: Partial<
      Pick<
        StructuredMemoryItem,
        'content' | 'category' | 'userConfirmed' | 'userCorrected' | 'epistemicStage'
      >
    >,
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

const EXAMPLE_COMMANDS = [
  'What should I read for 15 minutes today?',
  'Split my long article into 3 five-minute parts',
  'Go to the Today page',
  'Remember what we discussed earlier?',
];

export function TalkToMempaView({
  turns,
  sessions = [],
  activeSessionId = null,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  voiceState,
  alwaysOnActive = false,
  micMuted = false,
  micLevel,
  vadSpeechActive = false,
  livePartialTranscript = '',
  errorMsg,
  canRetry,
  audioOutputEnabled,
  onToggleAudioOutput,
  onStartAlwaysOn,
  onToggleMute,
  onStopAlwaysOn,
  onSendText,
  onInterrupt,
  onRetry,
  onClearError,
  onOpenBook,
}: TalkToMempaViewProps) {
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const autoStartedRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Auto-start Always-On only if not already live — and NEVER stop on unmount so navigating
  // to Today / Library / Reader keeps the live voice agent running seamlessly!
  useEffect(() => {
    if (!autoStartedRef.current && !alwaysOnActive && !micMuted) {
      autoStartedRef.current = true;
      onStartAlwaysOn(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length, livePartialTranscript]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    onSendText(text, null);
  };

  const pastSessions = sessions.filter((s) => s.turns.length > 0);
  const isLive = alwaysOnActive && !micMuted;
  const statusLine = !isLive
    ? 'Asleep · Tap mic to wake (or navigate anywhere while live)'
    : voiceState === 'speaking'
      ? 'Speaking · Say “sleep” / “chup” anytime to mute'
      : voiceState === 'thinking'
        ? 'Working on it…'
        : vadSpeechActive
          ? 'Hearing you…'
          : 'Live · Speak naturally — stays active across pages';

  return (
    <div className="page-container talk-simple-shell">
      {/* Compact Forest-Ink Voice Orb Header */}
      <section className="talk-voice-stage" aria-label="Mempa Voice Companion">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            inlineSize: '100%',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <span className="mempa-dot-coral" aria-hidden="true" />
            <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.07em' }}>
              MEMPA · VOICE AGENT
            </span>
          </span>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.38rem', flexWrap: 'wrap' }}>
            {onNewSession && (
              <button
                type="button"
                className="mempa-stage-chip"
                onClick={() => {
                  onNewSession();
                  setHistoryOpen(false);
                }}
                title="Start a fresh chat session (Mempa still remembers past sessions)"
              >
                <Plus size={13} />
                <span>New chat</span>
              </button>
            )}

            {pastSessions.length > 0 && onSelectSession && (
              <button
                type="button"
                className={`mempa-stage-chip ${historyOpen ? 'primary' : ''}`}
                onClick={() => setHistoryOpen((v) => !v)}
                aria-expanded={historyOpen}
                title="Browse previous chat sessions"
              >
                <History size={13} />
                <span>Sessions ({pastSessions.length})</span>
              </button>
            )}

            <button
              type="button"
              className="mempa-stage-chip"
              onClick={onToggleAudioOutput}
              aria-pressed={audioOutputEnabled}
            >
              {audioOutputEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span>{audioOutputEnabled ? 'Sound on' : 'Muted'}</span>
            </button>

            {isLive && (
              <button
                type="button"
                className="mempa-stage-chip"
                onClick={onStopAlwaysOn}
                title="Put Mempa to sleep and release microphone"
              >
                <MicOff size={13} />
                <span>Sleep</span>
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Past Chat Sessions List */}
        {historyOpen && pastSessions.length > 0 && onSelectSession && (
          <div className="voice-sessions-drawer" role="region" aria-label="Chat sessions">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBlockEnd: '0.35rem' }}>
              <span className="font-mono-sm" style={{ color: '#d5fae2', opacity: 0.85 }}>
                RECENT SESSIONS (MEMPA REMEMBERS ACROSS ALL)
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', maxBlockSize: '180px', overflowY: 'auto' }}>
              {pastSessions.map((s) => {
                const isCurrent = s.id === activeSessionId;
                return (
                  <div
                    key={s.id}
                    className={`voice-session-row ${isCurrent ? 'active' : ''}`}
                  >
                    <button
                      type="button"
                      className="voice-session-row-btn"
                      onClick={() => {
                        onSelectSession(s.id);
                        setHistoryOpen(false);
                      }}
                    >
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.title}
                      </span>
                      <span className="font-mono-sm" style={{ opacity: 0.72, flexShrink: 0 }}>
                        {s.turns.length} msgs · {formatTimestamp(s.updatedAt)}
                      </span>
                    </button>
                    {onDeleteSession && (
                      <button
                        type="button"
                        className="floating-voice-icon-btn"
                        style={{ inlineSize: '24px', blockSize: '24px' }}
                        aria-label={`Delete session ${s.title}`}
                        onClick={() => onDeleteSession(s.id)}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.8rem', paddingBlock: '0.35rem' }}>
          <MempaPresenceRibbon state={voiceState} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <button
              type="button"
              className={`talk-main-mic-btn ${isLive ? 'recording' : ''}`}
              aria-label={isLive ? 'Put Mempa to sleep' : 'Wake Mempa and start listening'}
              aria-pressed={isLive}
              onClick={() => (isLive ? onStopAlwaysOn() : onToggleMute(null))}
              style={{
                boxShadow: isLive
                  ? `0 0 0 ${Math.round(6 + micLevel * 18)}px rgba(253, 111, 73, 0.28)`
                  : undefined,
                opacity: isLive ? 1 : 0.78,
              }}
            >
              {isLive ? <Mic size={24} /> : <MicOff size={22} />}
            </button>

            {(voiceState === 'thinking' || voiceState === 'speaking') && (
              <button
                type="button"
                className="mempa-voice-interrupt-btn"
                onClick={onInterrupt}
              >
                <Square size={13} /> Stop
              </button>
            )}
          </div>

          <span className="font-mono-sm" style={{ color: '#d5fae2', textAlign: 'center' }}>
            {statusLine}
          </span>

          {livePartialTranscript && (
            <div className="talk-live-partial">“{livePartialTranscript}…”</div>
          )}
        </div>
      </section>

      {errorMsg && (
        <div className="mempa-error-banner" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <AlertCircle size={15} />
            <span>{errorMsg}</span>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            {canRetry && (
              <button type="button" className="btn btn-soft btn-sm" onClick={onRetry}>
                <RefreshCw size={12} /> Retry
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClearError}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Clean Single-Column Current Session Stream + Live Tool Receipts */}
      <section className="talk-simple-stream" aria-label="Current conversation session">
        {turns.length === 0 ? (
          <div className="talk-empty-welcome">
            <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.45rem', fontWeight: 600 }}>
              Fresh session. Same Mempa memory.
            </h1>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-secondary)', maxInlineSize: '500px', lineHeight: 1.55 }}>
              {pastSessions.length > 0
                ? `Start a fresh chat here — I still remember your ${pastSessions.length} earlier session${pastSessions.length === 1 ? '' : 's'} and stay live even if you navigate to Today, Library, or Reader.`
                : 'Discuss ideas, ask me to split long articles, organize collections, or navigate anywhere — all hands-free.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', justifyContent: 'center', marginBlockStart: '0.5rem' }}>
              {EXAMPLE_COMMANDS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="commitment-chip"
                  onClick={() => onSendText(prompt, null)}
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
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span
                    className="font-mono-sm"
                    style={{
                      color: turn.role === 'mempa' ? 'var(--brand-coral)' : 'var(--brand-forest)',
                      fontWeight: 600,
                    }}
                  >
                    {turn.role === 'mempa' ? 'MEMPA' : 'YOU'}
                  </span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', marginInlineStart: 'auto' }}>
                    {formatTimestamp(turn.createdAt)}
                  </span>
                </div>
                <p style={{ margin: '0.28rem 0 0', fontSize: '0.97rem', lineHeight: 1.6, color: 'var(--ink-primary)', whiteSpace: 'pre-wrap' }}>
                  {turn.text}
                </p>

                {turn.toolActions && turn.toolActions.length > 0 && (
                  <div className="voice-tool-receipts" style={{ marginBlockStart: '0.5rem' }}>
                    {turn.toolActions.map((rcpt) => (
                      <button
                        key={rcpt.id}
                        type="button"
                        className="voice-tool-receipt-chip"
                        onClick={() => {
                          if (rcpt.bookId) onOpenBook(rcpt.bookId);
                        }}
                      >
                        <Check size={12} aria-hidden="true" />
                        <span>{rcpt.label}</span>
                        {rcpt.detail && <span style={{ opacity: 0.75 }}>· {rcpt.detail}</span>}
                      </button>
                    ))}
                  </div>
                )}

                {turn.citations && turn.citations.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBlockStart: '0.45rem' }}>
                    {turn.citations.map((cit, idx) => (
                      <button
                        key={`${turn.id}-cit-${idx}`}
                        type="button"
                        className="btn btn-soft btn-sm"
                        style={{ fontSize: '0.74rem' }}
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
            <div ref={bottomRef} />
          </div>
        )}
      </section>

      {/* Clean Sticky Text Input Bar */}
      <form className="talk-simple-composer" onSubmit={handleSubmit}>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Or type to Mempa (e.g., “Go to the Today page” or “Split this article into 3 parts”)…"
          aria-label="Message Mempa"
        />
        <button
          type="submit"
          className="btn btn-primary"
          style={{ borderRadius: '9999px', paddingInline: '1rem' }}
          disabled={!draft.trim()}
          aria-label="Send"
        >
          <ArrowUp size={16} />
        </button>
      </form>
    </div>
  );
}
