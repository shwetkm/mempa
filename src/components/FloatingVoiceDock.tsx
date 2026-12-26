import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Check,
  History,
  Maximize2,
  Mic,
  MicOff,
  Plus,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  Book,
  NavTab,
  VoiceChatSession,
  VoiceCompanionSurface,
  VoiceCompanionTurn,
} from '../types/mempa';
import { MempaPresenceRibbon, type CompanionVoiceState } from './MempaCompanionVisuals';

type FloatingVoiceDockProps = {
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  surface: VoiceCompanionSurface;
  focusBook: Book | null;
  justAddedBook?: Book | null;
  onClearJustAdded?: () => void;
  turns: VoiceCompanionTurn[];
  sessions?: VoiceChatSession[];
  activeSessionId?: string | null;
  onNewSession?: () => void;
  onSelectSession?: (sessionId: string) => void;
  voiceState: CompanionVoiceState;
  alwaysOnActive: boolean;
  micMuted: boolean;
  micLevel: number;
  vadSpeechActive: boolean;
  livePartialTranscript: string;
  errorMsg: string | null;
  audioOutputEnabled: boolean;
  onToggleAudioOutput: () => void;
  onToggleMute: () => void;
  onSleep?: () => void;
  onInterrupt: () => void;
  onSendText: (text: string) => void;
  onOpenFullTalk: () => void;
  onOpenBook: (bookId: string) => void;
  onNavigateTab: (tab: NavTab) => void;
};

function getContextualPrompts(
  surface: VoiceCompanionSurface,
  focusBook: Book | null,
  justAddedBook: Book | null | undefined,
): string[] {
  if (justAddedBook) {
    return [
      `Commit to 15 minutes a day on ${justAddedBook.title}`,
      `Park ${justAddedBook.title} in Saved for later`,
      `Open ${justAddedBook.title} and let's start reading`,
    ];
  }
  if (surface === 'reader' && focusBook) {
    return [
      'Bookmark this spot',
      'Save a note about what I just read',
      'Explain the main idea here simply',
    ];
  }
  if (surface === 'library') {
    return [
      'Help me pick one thing to read right now',
      'Archive anything I have not touched',
      'Organize my unshelved items into collections',
    ];
  }
  if (surface === 'memory') {
    return [
      'What themes connect my recent notes?',
      'Save a reflection from what I read today',
    ];
  }
  return [
    'What should I read for 15 minutes today?',
    'Today is busy — make my reading plan lighter',
    'Connect my latest reading notes',
  ];
}

export function FloatingVoiceDock({
  open,
  onToggleOpen,
  surface,
  focusBook,
  justAddedBook,
  onClearJustAdded,
  turns,
  sessions = [],
  activeSessionId = null,
  onNewSession,
  onSelectSession,
  voiceState,
  alwaysOnActive,
  micMuted,
  micLevel,
  vadSpeechActive,
  livePartialTranscript,
  errorMsg,
  audioOutputEnabled,
  onToggleAudioOutput,
  onToggleMute,
  onSleep,
  onInterrupt,
  onSendText,
  onOpenFullTalk,
  onOpenBook,
  onNavigateTab,
}: FloatingVoiceDockProps) {
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isLive = alwaysOnActive && !micMuted;
  const recentTurns = turns.slice(-8);
  const pastSessions = sessions.filter((s) => s.turns.length > 0);
  const prompts = getContextualPrompts(surface, focusBook, justAddedBook);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, recentTurns.length, livePartialTranscript]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    onClearJustAdded?.();
    onSendText(text);
  };

  if (!open) {
    return (
      <div className="floating-voice-pill-wrap" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
        <button
          type="button"
          className={`floating-voice-pill ${isLive ? 'live' : ''}`}
          onClick={() => onToggleOpen(true)}
          aria-label="Open Mempa voice companion"
        >
          <span
            className="mempa-dot-coral"
            style={{
              boxShadow: isLive
                ? `0 0 0 ${Math.round(3 + micLevel * 8)}px rgba(253, 111, 73, 0.35)`
                : undefined,
            }}
            aria-hidden="true"
          />
          {isLive || voiceState === 'speaking' || voiceState === 'thinking' ? (
            <MempaPresenceRibbon state={voiceState === 'idle' ? 'listening' : voiceState} compact />
          ) : (
            <Mic size={15} aria-hidden="true" />
          )}
          <span style={{ maxInlineSize: '185px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {livePartialTranscript
              ? `“${livePartialTranscript}…”`
              : voiceState === 'speaking'
                ? 'Mempa speaking…'
                : voiceState === 'thinking'
                  ? 'Thinking…'
                  : isLive
                    ? 'Mempa live · Listening'
                    : 'Ask Mempa'}
          </span>
        </button>

        {(isLive || voiceState === 'speaking' || voiceState === 'thinking') && (
          <button
            type="button"
            className="floating-voice-sleep-btn"
            onClick={() => (onSleep ? onSleep() : onToggleMute())}
            aria-label="Put Mempa to sleep and mute mic"
            title="Put Mempa to sleep (or say 'sleep' / 'chup')"
          >
            <MicOff size={14} aria-hidden="true" />
            <span>Sleep</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <aside className="floating-voice-sheet" aria-label="Mempa Voice Companion">
      {/* Forest-ink Header Bar */}
      <div className="floating-voice-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minInlineSize: 0 }}>
          <span className="mempa-dot-coral" aria-hidden="true" />
          <div style={{ display: 'flex', flexDirection: 'column', minInlineSize: 0 }}>
            <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.07em' }}>
              MEMPA
            </span>
            <span
              style={{
                fontSize: '0.74rem',
                color: 'rgba(252, 249, 244, 0.78)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {justAddedBook
                ? `Added · ${justAddedBook.title}`
                : focusBook
                  ? focusBook.title
                  : 'Your reading desk'}
            </span>
          </div>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
          {onNewSession && (
            <button
              type="button"
              className="floating-voice-icon-btn"
              onClick={() => {
                onNewSession();
                setHistoryOpen(false);
              }}
              title="New chat session (Mempa still remembers earlier chats)"
              aria-label="New chat session"
            >
              <Plus size={14} />
            </button>
          )}
          {pastSessions.length > 0 && onSelectSession && (
            <button
              type="button"
              className="floating-voice-icon-btn"
              onClick={() => setHistoryOpen((v) => !v)}
              title="Past chat sessions"
              aria-label="Past chat sessions"
            >
              <History size={14} />
            </button>
          )}
          <button
            type="button"
            className="floating-voice-icon-btn"
            onClick={onToggleAudioOutput}
            title={audioOutputEnabled ? 'Mute voice replies' : 'Unmute voice replies'}
            aria-label={audioOutputEnabled ? 'Mute voice replies' : 'Unmute voice replies'}
          >
            {audioOutputEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
          <button
            type="button"
            className="floating-voice-icon-btn"
            onClick={() => {
              onToggleOpen(false);
              onOpenFullTalk();
            }}
            title="Expand full Talk studio"
            aria-label="Expand full Talk studio"
          >
            <Maximize2 size={14} />
          </button>
          <button
            type="button"
            className="floating-voice-icon-btn"
            onClick={() => {
              onClearJustAdded?.();
              onToggleOpen(false);
            }}
            title="Minimize Mempa"
            aria-label="Minimize Mempa"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Live Voice Control Strip */}
      <div className="floating-voice-stage">
        <button
          type="button"
          className={`floating-voice-mic ${isLive ? 'live' : ''}`}
          onClick={onToggleMute}
          aria-label={isLive ? 'Mute microphone' : 'Start talking to Mempa'}
          style={{
            boxShadow: isLive
              ? `0 0 0 ${Math.round(4 + micLevel * 12)}px rgba(253, 111, 73, 0.3)`
              : undefined,
          }}
        >
          {isLive ? <Mic size={18} /> : <MicOff size={17} />}
        </button>

        <div style={{ flex: 1, minInlineSize: 0, display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
          <MempaPresenceRibbon state={voiceState} compact />
          <span style={{ fontSize: '0.73rem', color: '#d5fae2' }}>
            {!isLive
              ? 'Asleep · Tap mic to wake (or say “sleep” / “chup” anytime)'
              : voiceState === 'speaking'
                ? 'Speaking · tap stop or say “sleep” to mute'
                : voiceState === 'thinking'
                  ? 'Working on it…'
                  : vadSpeechActive
                    ? 'Hearing you…'
                    : 'Listening · say “sleep” or “chup” anytime to mute'}
          </span>
        </div>

        {(voiceState === 'speaking' || voiceState === 'thinking') && (
          <button
            type="button"
            className="floating-voice-icon-btn"
            onClick={onInterrupt}
            aria-label="Stop Mempa"
            title="Stop"
          >
            <Square size={13} />
          </button>
        )}
      </div>

      {/* Scrollable Transcript + Tool Receipts */}
      <div ref={scrollRef} className="floating-voice-body">
        {historyOpen && pastSessions.length > 0 && onSelectSession && (
          <div className="floating-voice-history-panel">
            <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>
              PAST SESSIONS (MEMPA REMEMBERS ALL)
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxBlockSize: '130px', overflowY: 'auto' }}>
              {pastSessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`floating-voice-session-item ${s.id === activeSessionId ? 'active' : ''}`}
                  onClick={() => {
                    onSelectSession(s.id);
                    setHistoryOpen(false);
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
                  <span className="font-mono-sm" style={{ opacity: 0.7 }}>{s.turns.length}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {justAddedBook && (
          <div className="floating-voice-bubble mempa">
            <p style={{ margin: 0 }}>
              Added <strong>{justAddedBook.title}</strong>. Want to start reading now, set a light
              daily plan, or keep it in Saved?
            </p>
          </div>
        )}

        {recentTurns.length === 0 && !justAddedBook ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
              Ask me anything about your reading — or ask me to organize collections, reschedule
              plans, save notes, or change settings for you.
            </p>
          </div>
        ) : (
          recentTurns.map((t) => (
            <div key={t.id} className={`floating-voice-bubble ${t.role}`}>
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{t.text}</p>
              {t.toolActions && t.toolActions.length > 0 && (
                <div className="voice-tool-receipts">
                  {t.toolActions.map((rcpt) => (
                    <button
                      key={rcpt.id}
                      type="button"
                      className="voice-tool-receipt-chip"
                      onClick={() => {
                        if (rcpt.bookId) onOpenBook(rcpt.bookId);
                        else if (rcpt.tab) onNavigateTab(rcpt.tab);
                      }}
                    >
                      <Check size={11} aria-hidden="true" />
                      <span>{rcpt.label}</span>
                    </button>
                  ))}
                </div>
              )}
              {t.citations && t.citations.length > 0 && !t.toolActions?.length && (
                <div className="voice-tool-receipts">
                  {t.citations.slice(0, 2).map((c, idx) => (
                    <button
                      key={`${t.id}-c-${idx}`}
                      type="button"
                      className="voice-citation-chip"
                      onClick={() => onOpenBook(c.bookId)}
                    >
                      <BookOpen size={11} aria-hidden="true" />
                      <span>{c.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}

        {livePartialTranscript && (
          <div className="floating-voice-bubble user" style={{ opacity: 0.75 }}>
            <p style={{ margin: 0 }}>{livePartialTranscript}…</p>
          </div>
        )}

        {errorMsg && (
          <div style={{ fontSize: '0.78rem', color: 'var(--brand-coral)', padding: '0.35rem 0.5rem' }}>
            {errorMsg}
          </div>
        )}

        {/* Quick 1-Tap Suggestion Chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', paddingBlockStart: '0.25rem' }}>
          {prompts.map((p) => (
            <button
              key={p}
              type="button"
              className="floating-voice-prompt-chip"
              onClick={() => {
                onClearJustAdded?.();
                onSendText(p);
              }}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Clean Text Input Fallback */}
      <form className="floating-voice-composer" onSubmit={handleSubmit}>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Or type to Mempa…"
          aria-label="Message Mempa"
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          style={{ borderRadius: '9999px', padding: '0.38rem 0.55rem' }}
          disabled={!draft.trim()}
          aria-label="Send message"
        >
          <ArrowUp size={14} />
        </button>
      </form>
    </aside>
  );
}
