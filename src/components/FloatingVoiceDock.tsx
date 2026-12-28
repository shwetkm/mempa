import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  History,
  Mic,
  MicOff,
  Plus,
  Quote,
  Square,
  Trash2,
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
import { formatTimestamp } from '../lib/srs';
import { useT } from '../lib/uiText';

type MempaAgentBarProps = {
  /** 'workspace' = bottom-center unified command bar (Today / Library / Memory). 'reader' = quiet on-demand side sheet only when opened from Reader pill. */
  mode: 'workspace' | 'reader';
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  surface: VoiceCompanionSurface;
  focusBook: Book | null;
  justAddedBook?: Book | null;
  onClearJustAdded?: () => void;
  selectedPassage?: string;
  onClearSelectedPassage?: () => void;
  turns: VoiceCompanionTurn[];
  sessions?: VoiceChatSession[];
  activeSessionId?: string | null;
  onNewSession?: () => void;
  onSelectSession?: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  voiceState: CompanionVoiceState;
  alwaysOnActive: boolean;
  micMuted: boolean;
  micLevel: number;
  vadSpeechActive: boolean;
  livePartialTranscript: string;
  errorMsg: string | null;
  audioOutputEnabled: boolean;
  onToggleAudioOutput: () => void;
  handsFree: boolean;
  onToggleHandsFree: () => void;
  onToggleMute: () => void;
  onSleep: () => void;
  onInterrupt: () => void;
  onSendText: (text: string, passage?: string) => void;
  onOpenBook: (bookId: string) => void;
  onNavigateTab: (tab: NavTab) => void;
};

type T = (en: string, hinglish: string) => string;

/** Three things to say, never more. */
function getContextualPrompts(
  surface: VoiceCompanionSurface,
  focusBook: Book | null,
  justAddedBook: Book | null | undefined,
  t: T,
): string[] {
  if (justAddedBook) {
    return [
      t(`Open ${justAddedBook.title}`, `${justAddedBook.title} kholo`),
      t(`Make an easy plan for ${justAddedBook.title}`, `${justAddedBook.title} ka aasaan plan banao`),
    ];
  }
  if (surface === 'reader' && focusBook) {
    return [
      t('Explain this simply', 'Yeh simple bhasha mein samjhao'),
      t('Highlight the main ideas here', 'Yahan ki main baatein highlight karo'),
      t('I am done for today, test me', 'Aaj ke liye ho gaya, mujhse poochho'),
    ];
  }
  if (surface === 'library') {
    return [
      t('Pick something I can read in 10 minutes', 'Kuch batao jo 10 minute mein padh sakun'),
      t('Which books should I let go of?', 'Kaunsi books hata deni chahiye?'),
    ];
  }
  if (surface === 'memory') {
    return [
      t('Test me on something I read', 'Jo padha hai, usse kuch poochho'),
      t('What makes me stop reading?', 'Meri padhai kyun ruk jaati hai?'),
    ];
  }
  return [
    t('What should I read today?', 'Aaj kya padhun?'),
    t('I only have 10 minutes', 'Mere paas sirf 10 minute hain'),
    t('Test me on something I read', 'Jo padha hai, usse kuch poochho'),
  ];
}

function getBarPlaceholder(t: T, isLive: boolean, voiceState: CompanionVoiceState): string {
  if (voiceState === 'thinking') return t('One moment…', 'Ek second…');
  if (voiceState === 'speaking') return t('Mempa is speaking', 'Mempa bol rahi hai');
  if (isLive) return t('Go ahead, Mempa is listening', 'Boliye, Mempa sun rahi hai');
  return t('Or type: “What should I read today?”', 'Ya type karo: “Aaj kya padhun?”');
}

function getContextSubtitle(focusBook: Book | null, justAddedBook?: Book | null): string {
  return justAddedBook?.title || focusBook?.title || '';
}

export function FloatingVoiceDock({
  mode,
  open,
  onToggleOpen,
  surface,
  focusBook,
  justAddedBook,
  onClearJustAdded,
  selectedPassage = '',
  onClearSelectedPassage,
  turns,
  sessions = [],
  activeSessionId = null,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  voiceState,
  alwaysOnActive,
  micMuted,
  micLevel,
  vadSpeechActive,
  livePartialTranscript,
  errorMsg,
  audioOutputEnabled,
  onToggleAudioOutput,
  handsFree,
  onToggleHandsFree,
  onToggleMute,
  onSleep,
  onInterrupt,
  onSendText,
  onOpenBook,
  onNavigateTab,
}: MempaAgentBarProps) {
  const t = useT();
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isLive = alwaysOnActive && !micMuted;
  const recentTurns = turns.slice(-12);
  const pastSessions = sessions.filter((s) => s.turns.length > 0);
  const prompts = getContextualPrompts(surface, focusBook, justAddedBook, t);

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
    if (!open) onToggleOpen(true);
    const passage = selectedPassage.trim();
    if (passage) onClearSelectedPassage?.();
    onSendText(text, passage || undefined);
  };

  const handlePrimaryMicClick = () => {
    if (voiceState === 'speaking' || voiceState === 'thinking') {
      onInterrupt();
      return;
    }
    if (isLive) {
      onSleep();
      return;
    }
    if (!open) onToggleOpen(true);
    onToggleMute();
  };

  // READER-CENTRIC MODE: When closed, render ZERO floating chrome so the page is 100% pure reading!
  if (mode === 'reader' && !open) {
    return null;
  }

  const transcriptBody = (
    <div ref={scrollRef} className="floating-voice-body">
      {historyOpen && pastSessions.length > 0 && onSelectSession && (
        <div className="floating-voice-history-panel">
          <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>
            {t('Earlier chats', 'Pehle ki baatein')}
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxBlockSize: '140px', overflowY: 'auto' }}>
            {pastSessions.map((s) => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <button
                  type="button"
                  className={`floating-voice-session-item ${s.id === activeSessionId ? 'active' : ''}`}
                  style={{ flex: 1, minInlineSize: 0 }}
                  onClick={() => {
                    onSelectSession(s.id);
                    setHistoryOpen(false);
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.title}
                  </span>
                  <span className="font-mono-sm" style={{ opacity: 0.65, flexShrink: 0 }}>
                    {formatTimestamp(s.updatedAt)}
                  </span>
                </button>
                {onDeleteSession && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '0.18rem', color: 'var(--ink-muted)' }}
                    aria-label={`Delete session ${s.title}`}
                    onClick={() => onDeleteSession(s.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedPassage && (
        <div className="mempa-passage-chip">
          <Quote size={12} style={{ flexShrink: 0, marginBlockStart: '0.15rem', color: 'var(--brand-forest)' }} />
          <span style={{ flex: 1, minInlineSize: 0 }}>
            “{selectedPassage.length > 140 ? `${selectedPassage.slice(0, 140)}…` : selectedPassage}”
          </span>
          {onClearSelectedPassage && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0.1rem' }}
              aria-label="Clear selected passage"
              onClick={onClearSelectedPassage}
            >
              <X size={12} />
            </button>
          )}
        </div>
      )}

      {justAddedBook && (
        <div className="floating-voice-bubble mempa">
          <p style={{ margin: 0 }}>
            <strong>{justAddedBook.title}</strong> {t('is on your shelf. Shall we start?', 'shelf par aa gayi. Shuru karein?')}
          </p>
        </div>
      )}

      {recentTurns.length === 0 && !justAddedBook ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
            {t('Ask in any language. Try one of these:', 'Kisi bhi bhasha mein poochho. Jaise:')}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
            {prompts.map((p) => (
              <button
                key={p}
                type="button"
                className="floating-voice-prompt-chip"
                onClick={() => {
                  onClearJustAdded?.();
                  onSendText(p, selectedPassage || undefined);
                  if (selectedPassage) onClearSelectedPassage?.();
                }}
              >
                {p}
              </button>
            ))}
          </div>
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
        <div className="floating-voice-bubble user" style={{ opacity: 0.78 }}>
          <p style={{ margin: 0 }}>{livePartialTranscript}…</p>
        </div>
      )}

      {errorMsg && (
        <div style={{ fontSize: '0.78rem', color: 'var(--brand-coral)', padding: '0.35rem 0.5rem' }}>
          {errorMsg}
        </div>
      )}
      <label className="dock-handsfree">
        <input type="checkbox" checked={handsFree} onChange={onToggleHandsFree} />
        {t('Keep listening after each reply', 'Har jawab ke baad sunte raho')}
      </label>
    </div>
  );

  // READER MODE: Quiet on-demand side drawer anchored cleanly off the reading column
  if (mode === 'reader') {
    return (
      <aside className="mempa-reader-sheet" aria-label="Mempa Reading Companion">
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
                {getContextSubtitle(focusBook, justAddedBook)}
              </span>
            </div>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}>
            {onNewSession && (
              <button
                type="button"
                className="floating-voice-icon-btn"
                onClick={() => {
                  onNewSession();
                  setHistoryOpen(false);
                }}
                title="New chat session"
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
                title="Past sessions"
                aria-label="Past sessions"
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
                onClearJustAdded?.();
                onToggleOpen(false);
              }}
              title="Back to reading"
              aria-label="Close Mempa panel"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="floating-voice-stage">
          <button
            type="button"
            className={`floating-voice-mic ${isLive ? 'live' : ''}`}
            onClick={handlePrimaryMicClick}
            
            aria-label={isLive ? 'Turn the mic off' : 'Talk to Mempa'}
            style={{
              boxShadow: isLive
                ? `0 0 0 ${Math.round(4 + micLevel * 12)}px rgba(253, 111, 73, 0.3)`
                : undefined,
            }}
          >
            {voiceState === 'speaking' || voiceState === 'thinking' ? (
              <Square size={14} />
            ) : isLive ? (
              <Mic size={17} />
            ) : (
              <MicOff size={16} />
            )}
          </button>

          <div style={{ flex: 1, minInlineSize: 0, display: 'flex', flexDirection: 'column', gap: '0.12rem' }}>
            <MempaPresenceRibbon state={voiceState} compact />
            <span style={{ fontSize: '0.73rem', color: '#d5fae2' }}>
              {voiceState === 'speaking'
                ? t('Tap to stop Mempa', 'Rokne ke liye tap karo')
                : voiceState === 'thinking'
                  ? t('One moment…', 'Ek second…')
                  : !isLive
                    ? t('Tap the mic and speak', 'Mic dabao aur bolo')
                    : vadSpeechActive
                      ? t('Listening…', 'Sun rahi hoon…')
                      : t('Go ahead, Mempa is listening', 'Boliye, Mempa sun rahi hai')}
            </span>
          </div>

          {isLive && (
            <button
              type="button"
              className="mempa-stage-chip"
              style={{ fontSize: '0.72rem', padding: '0.2rem 0.55rem' }}
              onClick={onSleep}
            >
              <MicOff size={11} /> {t('Stop', 'Band')}
            </button>
          )}
        </div>

        {transcriptBody}

        <form className="floating-voice-composer" onSubmit={handleSubmit}>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={selectedPassage ? 'Ask about this passage…' : 'Ask, highlight, or note…'}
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

  // Reading starts from Today, so out here Mempa is one small button until someone needs it.
  if (!open && !isLive && voiceState === 'idle') {
    return (
      <button type="button" className="ask-mempa" onClick={handlePrimaryMicClick} aria-label={t('Ask Mempa', 'Mempa se poochho')}>
        <Mic size={20} aria-hidden="true" /> <span>{t('Ask Mempa', 'Mempa se poochho')}</span>
      </button>
    );
  }

  // WORKSPACE AGENT-CENTRIC MODE: ONE persistent bottom-center Command Bar + upward Drawer
  return (
    <div className="mempa-agent-dock-wrap" aria-label="Mempa Agent">
      {open && (
        <section className="mempa-agent-drawer" aria-label="Mempa conversation">
          <div className="floating-voice-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minInlineSize: 0 }}>
              <span className="mempa-dot-coral" aria-hidden="true" />
              <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.07em' }}>
                MEMPA
              </span>
              <span
                style={{
                  fontSize: '0.76rem',
                  color: 'rgba(252, 249, 244, 0.72)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {getContextSubtitle(focusBook, justAddedBook)}
              </span>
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
                  onClearJustAdded?.();
                  onToggleOpen(false);
                }}
                title="Collapse conversation"
                aria-label="Collapse conversation"
              >
                <ChevronDown size={15} />
              </button>
            </div>
          </div>

          {transcriptBody}
        </section>
      )}

      {/* Single Persistent Bottom-Center Command & Voice Bar */}
      <form data-tour="voice-bar" className={`mempa-agent-bar ${isLive ? 'is-live' : ''}`} onSubmit={handleSubmit}>
        <button
          type="button"
          className={`mempa-agent-mic-cta ${isLive ? 'live' : ''} ${voiceState === 'speaking' || voiceState === 'thinking' ? 'busy' : ''}`}
          onClick={handlePrimaryMicClick}
          aria-label={
            voiceState === 'speaking' || voiceState === 'thinking'
              ? 'Stop Mempa'
              : isLive
                ? 'Turn the mic off'
                : 'Talk to Mempa'
          }
          
          style={{
            boxShadow: isLive
              ? `0 0 0 ${Math.round(4 + micLevel * 12)}px rgba(253, 111, 73, 0.36)`
              : undefined,
          }}
        >
          <span className="mempa-agent-mic-icon" aria-hidden="true">
            {voiceState === 'speaking' || voiceState === 'thinking' ? (
              <Square size={13} />
            ) : (
              <Mic size={16} />
            )}
          </span>
          <span className="mempa-agent-mic-label">
            {voiceState === 'speaking'
              ? t('Stop', 'Roko')
              : voiceState === 'thinking'
                ? t('Thinking…', 'Soch rahi hoon…')
                : isLive
                  ? t('Listening', 'Sun rahi hoon')
                  : t('Talk to Mempa', 'Mempa se bolo')}
          </span>
        </button>

        {(isLive || voiceState === 'speaking' || voiceState === 'thinking') && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
            <MempaPresenceRibbon state={voiceState === 'idle' ? 'listening' : voiceState} compact />
            <button
              type="button"
              className="mempa-agent-sleep-chip"
              onClick={onSleep}
              aria-label="Turn the mic off"
            >
              <MicOff size={12} />
              <span>{t('Mic off', 'Mic band')}</span>
            </button>
          </div>
        )}

        <div className="mempa-agent-input-wrap">
          {livePartialTranscript ? (
            <span className="mempa-agent-live-text">“{livePartialTranscript}…”</span>
          ) : (
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => {
                if (recentTurns.length > 0 && !open) {
                  // Let the user type cleanly without forcefully covering the view unless they expand or submit
                }
              }}
              placeholder={getBarPlaceholder(t, isLive, voiceState)}
              aria-label="Ask Mempa"
            />
          )}
        </div>

        {draft.trim() ? (
          <button
            type="submit"
            className="mempa-agent-send-btn"
            aria-label="Send to Mempa"
          >
            <ArrowUp size={15} />
          </button>
        ) : (
          <button
            type="button"
            className="mempa-agent-expand-btn"
            onClick={() => onToggleOpen(!open)}
            aria-expanded={open}
            aria-label={open ? 'Collapse Mempa conversation' : 'Open Mempa conversation'}
            title={open ? 'Collapse conversation' : 'Open conversation & history'}
          >
            <span className="mempa-agent-expand-label">{open ? t('Hide', 'Chhupao') : t('Chat', 'Chat')}</span>
                        {open ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        )}
      </form>
    </div>
  );
}
