import type { ReactNode } from 'react';
import { AlertCircle, ArrowUp, Mic, RefreshCw, Square } from 'lucide-react';

export type CompanionVoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

/**
 * Primary Stitch Brand Mark (projects/2305054258099708549):
 * Editorial bookmark frame in deep forest ink (#032517) with coral accent dot (#E05A36).
 */
export function MempaBookmarkLogo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="22" height="22" rx="4" stroke="var(--brand-forest)" strokeWidth="1.75" />
      <path d="M9.5 8.5H18.5V20.5L14 17.2L9.5 20.5V8.5Z" fill="var(--brand-forest)" />
      <circle cx="19.5" cy="8.5" r="3" fill="var(--coral-accent)" />
    </svg>
  );
}

/**
 * Signature Mempa Spoken-Ribbon Waveform + Subtle Listening Facial Feature.
 * Reveals minimalist blinking mint-ivory eyes (#D5FAE2) and calm coral smile (#FD6F49)
 * when listening; dual intertwined organic curves when idle/thinking/speaking.
 */
export function MempaPresenceRibbon({
  state = 'speaking',
  compact = false,
}: {
  state?: CompanionVoiceState;
  compact?: boolean;
}) {
  const isListening = state === 'listening';
  return (
    <svg
      viewBox="0 0 120 40"
      className={`mempa-presence ${compact ? 'mempa-presence-sm' : ''}`}
      data-listening={isListening ? 'true' : 'false'}
      data-voice-state={state}
      aria-hidden="true"
    >
      <g className="mempa-ribbon-layer mempa-wave">
        <path
          d="M4 20 C 20 6, 40 34, 60 20 C 80 6, 100 34, 116 20"
          fill="none"
          stroke="#FD6F49"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M4 20 C 24 32, 44 8, 66 20 C 88 32, 104 10, 116 20"
          fill="none"
          stroke="#D5FAE2"
          strokeWidth="1.25"
          strokeOpacity="0.72"
          strokeLinecap="round"
        />
      </g>
      <g className="mempa-face-layer">
        <path
          d="M25 14 Q21 20 25 26"
          fill="none"
          stroke="#FD6F49"
          strokeWidth="1.4"
          strokeOpacity="0.58"
          strokeLinecap="round"
        />
        <path
          d="M95 14 Q99 20 95 26"
          fill="none"
          stroke="#FD6F49"
          strokeWidth="1.4"
          strokeOpacity="0.58"
          strokeLinecap="round"
        />
        <g className="mempa-eyes">
          <path d="M38 14 Q45 10 52 14" fill="none" stroke="#D5FAE2" strokeWidth="1.65" strokeLinecap="round" />
          <circle cx="45" cy="18.5" r="2.2" fill="#D5FAE2" />
          <path d="M68 14 Q75 10 82 14" fill="none" stroke="#D5FAE2" strokeWidth="1.65" strokeLinecap="round" />
          <circle cx="75" cy="18.5" r="2.2" fill="#D5FAE2" />
        </g>
        <path
          d="M52 27.5 Q60 32.5 68 27.5"
          fill="none"
          stroke="#FD6F49"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/**
 * Margin-Tick Reading Progress Ruler (Primary Stitch signature):
 * Book-edge SVG tick scale with an #E05A36 coral bookmark needle instead of generic horizontal bars.
 */
export function MarginTickRuler({
  pct,
  label,
  compact = false,
}: {
  pct: number;
  label?: string;
  compact?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const ticks = compact ? 15 : 21;
  const needleX = 4 + (clamped / 100) * 192;

  return (
    <div className="margin-tick-ruler" role="progressbar" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100} aria-label={label || `Reading progress ${clamped}%`}>
      <svg viewBox="0 0 200 18" preserveAspectRatio="none" className="margin-tick-svg" aria-hidden="true">
        <line x1="4" y1="11" x2="196" y2="11" stroke="var(--border-hairline)" strokeWidth="1.2" />
        <line x1="4" y1="11" x2={needleX} y2="11" stroke="var(--coral-accent)" strokeWidth="2" />
        {Array.from({ length: ticks }).map((_, idx) => {
          const x = 4 + (idx / (ticks - 1)) * 192;
          const isMajor = idx % 5 === 0;
          const filled = x <= needleX + 0.5;
          return (
            <line
              key={idx}
              x1={x}
              y1={isMajor ? 5 : 8}
              x2={x}
              y2={14}
              stroke={filled ? 'var(--coral-accent)' : 'var(--border-strong)'}
              strokeWidth={isMajor ? '1.35' : '0.9'}
              opacity={filled ? 0.92 : 0.65}
            />
          );
        })}
        <polygon
          points={`${needleX - 3.5},2 ${needleX + 3.5},2 ${needleX},8.5`}
          fill="var(--coral-accent)"
        />
      </svg>
      {label && <span className="margin-tick-label">{label}</span>}
    </div>
  );
}

/**
 * Deep Forest-Ink (#032517) Mempa Voice Companion Stage.
 * Consistently anchors Mempa across Today, Library, and Talk to Mempa.
 */
export function MempaCompanionStage({
  kicker = 'MEMPA · WITH YOU TODAY',
  quote,
  rememberedMeta,
  voiceState = 'speaking',
  onVoiceStateChange,
  transcriptLines,
  quickActions,
  draft,
  onDraftChange,
  onSubmitDraft,
  onStartSpeak,
  onInterrupt,
  errorMsg,
  canRetry,
  onRetry,
  placeholder = 'Or reply in text — English, हिन्दी, ಕನ್ನಡ, தமிழ்…',
}: {
  kicker?: string;
  quote: string;
  rememberedMeta?: string;
  voiceState?: CompanionVoiceState;
  onVoiceStateChange?: (state: CompanionVoiceState) => void;
  transcriptLines?: Array<{ speaker: 'YOU' | 'MEMPA'; text: string }>;
  quickActions?: ReactNode;
  draft?: string;
  onDraftChange?: (val: string) => void;
  onSubmitDraft?: () => void;
  onStartSpeak?: () => void;
  onInterrupt?: () => void;
  errorMsg?: string | null;
  canRetry?: boolean;
  onRetry?: () => void;
  placeholder?: string;
}) {
  const isListening = voiceState === 'listening';

  return (
    <section className="mempa-companion-stage" aria-label={kicker}>
      <div className="mempa-companion-left">
        <div className="mempa-companion-top-row">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className="mempa-coral-dot" aria-hidden="true" />
            <span className="mempa-companion-kicker">{kicker}</span>
          </div>

          <div className="mempa-state-pills" role="group" aria-label="Mempa voice state">
            {(['listening', 'thinking', 'speaking'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`mempa-state-pill ${voiceState === st ? 'active' : ''}`}
                onClick={() => onVoiceStateChange?.(st)}
              >
                {st[0].toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="mempa-companion-quote-row">
          <MempaPresenceRibbon state={voiceState} />
          <blockquote className="mempa-companion-quote">“{quote}”</blockquote>
        </div>

        {rememberedMeta && <p className="mempa-companion-meta">{rememberedMeta}</p>}

        {quickActions && <div className="mempa-companion-chips">{quickActions}</div>}
      </div>

      <div className="mempa-companion-right">
        {transcriptLines && transcriptLines.length > 0 && (
          <div className="mempa-transcript-preview">
            {transcriptLines.map((line, i) => (
              <div key={i} className="mempa-transcript-line">
                <span className={line.speaker === 'MEMPA' ? 'mempa-speaker-coral' : 'mempa-speaker-mint'}>
                  {line.speaker} ·
                </span>
                <span>{line.text}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mempa-voice-controls">
          <button
            type="button"
            className="mempa-voice-primary-btn"
            aria-pressed={isListening}
            onClick={onStartSpeak}
          >
            <Mic size={16} aria-hidden="true" />
            <span>{isListening ? 'Listening… Tap to finish' : 'Speak with Mempa'}</span>
          </button>

          {onInterrupt && (
            <button
              type="button"
              className="mempa-voice-interrupt-btn"
              onClick={onInterrupt}
              title="Stop or interrupt Mempa"
            >
              <Square size={13} aria-hidden="true" />
              <span>Interrupt</span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="talk-error-banner" role="alert">
            <AlertCircle size={14} style={{ flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{errorMsg}</span>
            {canRetry && onRetry && (
              <button type="button" className="btn btn-sm" style={{ background: '#fcf9f4', color: '#032517' }} onClick={onRetry}>
                <RefreshCw size={12} /> Retry
              </button>
            )}
          </div>
        )}

        {onSubmitDraft && onDraftChange && (
          <form
            className="mempa-text-fallback"
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitDraft();
            }}
          >
            <input
              type="text"
              value={draft || ''}
              onChange={(e) => onDraftChange(e.target.value)}
              placeholder={placeholder}
              aria-label="Reply to Mempa in text"
            />
            <button type="submit" disabled={!draft?.trim()} aria-label="Send message to Mempa">
              <ArrowUp size={15} />
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
