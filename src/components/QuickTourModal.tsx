import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Flag,
  Layers,
  Mic,
  Send,
  X,
} from 'lucide-react';
import type { NavTab } from '../types/mempa';

type QuickTourModalProps = {
  open: boolean;
  onClose: () => void;
  activeTab: NavTab;
  voiceDockOpen: boolean;
  voiceActive: boolean;
  voiceTurnsCount: number;
  activeBookCheckpointsCount: number;
  activeBookHighlightsCount: number;
  onNavigateTab: (tab: NavTab) => void;
  onOpenSamplePdf: () => void;
  onOpenBilingualBook: () => void;
  onOpenBacklogReset: () => void;
  onStartVoice: () => void;
  onSendQuickPrompt: (prompt: string) => void;
};

type TourStep = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  tip: string;
  icon: typeof Compass;
  targetSelector?: string;
  targetLabel?: string;
  ctaLabel?: string;
  tryPrompt?: string;
  tryPromptHint?: string;
};

const STEPS: TourStep[] = [
  {
    id: 'why-mempa',
    eyebrow: '1 of 5 · Why Mempa',
    title: 'Built to help you read more & remember more',
    body: 'Most tools make it easy to hoard links and PDFs — then leave you with a guilt pile. Mempa turns your reading list into a calm daily rhythm where ideas actually stick.',
    tip: 'Go at your own pace — click Next whenever you’re ready.',
    icon: Compass,
    targetSelector: '[data-tour="nav-today"]',
    targetLabel: 'Today desk',
  },
  {
    id: 'read-more-backlog',
    eyebrow: '2 of 5 · How You Read More',
    title: 'Clear clutter with guilt-free Backlog Grooming',
    body: 'Mempa learns your priorities and when you finish vs. drop off — helping you archive off-priority clutter and keep your daily sessions light and reachable.',
    tip: 'Missed a day? Mempa adjusts gently instead of nagging you with overdue badges.',
    icon: Layers,
    targetSelector: '[data-tour="voice-bar"]',
    targetLabel: 'Talk to Mempa',
    tryPrompt: 'Mempa, mere priorities ke hisaab se backlog groom karo',
    tryPromptHint: 'Try saying in Hinglish (or tap):',
    ctaLabel: 'Open Backlog Reset',
  },
  {
    id: 'read-more-checkpoints',
    eyebrow: '3 of 5 · Conquer Long PDFs',
    title: 'Break 200-page PDFs into Checkpoints',
    body: 'Long books kill momentum. Mempa layers non-destructive Checkpoints over your original PDF pages — with a live milestone rail and start/end banners so big reads feel light.',
    tip: 'Original chapters and notes stay untouched; large PDFs index smoothly in the background.',
    icon: Flag,
    targetSelector: '[data-tour="nav-library"]',
    targetLabel: 'Library',
    ctaLabel: 'Open Screenwise (220-page PDF)',
  },
  {
    id: 'remember-more',
    eyebrow: '4 of 5 · How You Remember More',
    title: 'My Memory & Living Themes across books',
    body: 'Highlights fade when trapped in silos. Every highlight, note, and 30-second voice recall compounds into My Memory — linking ideas across books into Living Themes.',
    tip: 'My Memory also drives Mempa’s recommendations, backlog grooming, and coaching.',
    icon: Brain,
    targetSelector: '[data-tour="nav-memory"]',
    targetLabel: 'Memory',
    ctaLabel: 'Explore My Memory',
  },
  {
    id: 'features-to-use',
    eyebrow: '5 of 5 · Features to Use Daily',
    title: 'Hands-free voice, PDF highlights & 7 Indian languages',
    body: 'Use the bottom Mempa bar in English or Hinglish to jump to any page, highlight key lines right on a PDF, or translate & discuss classics like Chanakya Neeti.',
    tip: 'Want quiet while reading? Just say “go to sleep” or “so jao” anytime to mute the mic.',
    icon: Mic,
    targetSelector: '[data-tour="voice-bar"]',
    targetLabel: 'Voice & Chat Bar',
    tryPrompt: 'Screenwise ka page 75 kholo aur important lines highlight kar do',
    tryPromptHint: 'Try saying in Hinglish (or tap):',
    ctaLabel: 'Try Chanakya Neeti (Hindi)',
  },
];

type SpotlightRect = { top: number; left: number; width: number; height: number };

export function QuickTourModal({
  open,
  onClose,
  activeTab,
  voiceDockOpen,
  voiceActive,
  voiceTurnsCount,
  activeBookCheckpointsCount,
  activeBookHighlightsCount,
  onNavigateTab,
  onOpenSamplePdf,
  onOpenBilingualBook,
  onOpenBacklogReset,
  onSendQuickPrompt,
}: QuickTourModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);

  const baselineTurnsRef = useRef(voiceTurnsCount);
  const baselineCheckpointsRef = useRef(activeBookCheckpointsCount);
  const baselineHighlightsRef = useRef(activeBookHighlightsCount);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
      setCollapsed(false);
      setCompletedIds([]);
      baselineTurnsRef.current = voiceTurnsCount;
      baselineCheckpointsRef.current = activeBookCheckpointsCount;
      baselineHighlightsRef.current = activeBookHighlightsCount;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    baselineTurnsRef.current = voiceTurnsCount;
    baselineCheckpointsRef.current = activeBookCheckpointsCount;
    baselineHighlightsRef.current = activeBookHighlightsCount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex]);

  useEffect(() => {
    if (!open || collapsed) {
      setSpotlightRect(null);
      return;
    }
    const selector = STEPS[stepIndex]?.targetSelector;
    if (!selector) {
      setSpotlightRect(null);
      return;
    }

    const measure = () => {
      const el = document.querySelector(selector) as HTMLElement | null;
      if (!el) {
        setSpotlightRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setSpotlightRect(null);
        return;
      }
      setSpotlightRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };

    measure();
    const timer = window.setInterval(measure, 500);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, collapsed, stepIndex, activeTab, voiceDockOpen]);

  useEffect(() => {
    if (!open) return;
    const current = STEPS[stepIndex];
    if (!current || completedIds.includes(current.id)) return;

    const markDone = () =>
      setCompletedIds((prev) => (prev.includes(current.id) ? prev : [...prev, current.id]));

    if (
      current.id === 'read-more-backlog' &&
      (voiceDockOpen || voiceActive || voiceTurnsCount > baselineTurnsRef.current)
    ) {
      markDone();
    } else if (
      current.id === 'read-more-checkpoints' &&
      (activeTab === 'reader' || activeBookCheckpointsCount > baselineCheckpointsRef.current)
    ) {
      markDone();
    } else if (current.id === 'remember-more' && activeTab === 'memory') {
      markDone();
    } else if (
      current.id === 'features-to-use' &&
      (voiceTurnsCount > baselineTurnsRef.current ||
        activeBookHighlightsCount > baselineHighlightsRef.current)
    ) {
      markDone();
    }
  }, [
    open,
    stepIndex,
    completedIds,
    activeTab,
    voiceDockOpen,
    voiceActive,
    voiceTurnsCount,
    activeBookCheckpointsCount,
    activeBookHighlightsCount,
  ]);

  if (!open) return null;

  const step = STEPS[stepIndex] || STEPS[0];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === STEPS.length - 1;
  const stepCompleted = completedIds.includes(step.id);

  if (collapsed) {
    return (
      <div
        style={{
          position: 'fixed',
          top: '68px',
          right: '18px',
          zIndex: 1150,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.45rem',
          padding: '0.38rem 0.72rem',
          borderRadius: '999px',
          background: 'var(--surface-card, #ffffff)',
          color: 'var(--ink-primary)',
          border: '1px solid var(--border-subtle)',
          boxShadow: '0 6px 20px rgba(15, 23, 20, 0.12)',
          fontSize: '0.78rem',
          fontWeight: 600,
        }}
      >
        <Compass size={13} style={{ color: 'var(--brand-forest)' }} />
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          style={{
            background: 'none',
            border: 'none',
            color: 'inherit',
            font: 'inherit',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            padding: 0,
          }}
        >
          <span>Tour · {stepIndex + 1}/{STEPS.length}</span>
          <ChevronDown size={13} />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Quick Tour"
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--ink-muted)',
            cursor: 'pointer',
            padding: '0.08rem',
            display: 'inline-flex',
          }}
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  const handleCta = () => {
    if (step.id === 'read-more-backlog') onOpenBacklogReset();
    else if (step.id === 'read-more-checkpoints') onOpenSamplePdf();
    else if (step.id === 'remember-more') onNavigateTab('memory');
    else if (step.id === 'features-to-use') onOpenBilingualBook();
  };

  return (
    <>
      {/* Gentle, calm spotlight highlight over the target control (non-blocking) */}
      {spotlightRect && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: `${Math.max(4, spotlightRect.top - 5)}px`,
            left: `${Math.max(4, spotlightRect.left - 5)}px`,
            width: `${spotlightRect.width + 10}px`,
            height: `${spotlightRect.height + 10}px`,
            borderRadius: '12px',
            border: '2px solid var(--brand-forest, #176b53)',
            boxShadow: '0 0 0 4px rgba(23, 107, 83, 0.16)',
            pointerEvents: 'none',
            zIndex: 1140,
            transition: 'all 0.25s ease',
          }}
        >
          {step.targetLabel && (
            <span
              style={{
                position: 'absolute',
                top: spotlightRect.top > 40 ? '-24px' : `${spotlightRect.height + 12}px`,
                left: '50%',
                transform: 'translateX(-50%)',
                whiteSpace: 'nowrap',
                padding: '0.14rem 0.52rem',
                borderRadius: '999px',
                background: 'var(--brand-forest, #176b53)',
                color: '#fff',
                fontSize: '0.68rem',
                fontWeight: 600,
                letterSpacing: '0.02em',
                boxShadow: '0 3px 10px rgba(0,0,0,0.14)',
              }}
            >
              {step.targetLabel}
            </span>
          )}
        </div>
      )}

      <aside
        role="region"
        aria-label="Mempa Quick Tour"
        className="surface-card"
        style={{
          position: 'fixed',
          top: '68px',
          right: '18px',
          width: 'min(348px, calc(100vw - 24px))',
          zIndex: 1150,
          padding: '0.95rem 1.05rem',
          borderRadius: '16px',
          border: '1px solid var(--border-subtle)',
          boxShadow: '0 14px 38px rgba(15, 23, 20, 0.14)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        {/* Subtle header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span
            className="font-mono-sm"
            style={{
              color: 'var(--brand-forest)',
              fontWeight: 600,
              letterSpacing: '0.05em',
              fontSize: '0.7rem',
            }}
          >
            {step.eyebrow}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.12rem' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setCollapsed(true)}
              aria-label="Minimize Quick Tour"
              title="Minimize"
              style={{ padding: '0.18rem', color: 'var(--ink-muted)' }}
            >
              <ChevronUp size={14} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClose}
              aria-label="Close Quick Tour"
              title="Close"
              style={{ padding: '0.18rem', color: 'var(--ink-muted)' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Calm thin progress bars */}
        <div style={{ display: 'flex', gap: '0.28rem' }}>
          {STEPS.map((s, idx) => {
            const done = completedIds.includes(s.id) || idx < stepIndex;
            const current = idx === stepIndex;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Step ${idx + 1}: ${s.title}`}
                style={{
                  flex: 1,
                  height: '4px',
                  borderRadius: '999px',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  background: current || done ? 'var(--brand-forest)' : 'var(--border-subtle)',
                  opacity: current ? 1 : done ? 0.5 : 0.45,
                  transition: 'opacity 0.2s ease',
                }}
              />
            );
          })}
        </div>

        {/* Step body */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '9px',
              background: 'rgba(23, 107, 83, 0.1)',
              color: 'var(--brand-forest)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginTop: '0.1rem',
            }}
          >
            <Icon size={16} />
          </div>
          <div style={{ flex: 1, minInlineSize: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '0.94rem', color: 'var(--ink-primary)', lineHeight: 1.25 }}>
                {step.title}
              </strong>
              {stepCompleted && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.2rem',
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    padding: '0.1rem 0.42rem',
                    borderRadius: '999px',
                    background: 'rgba(23, 107, 83, 0.12)',
                    color: 'var(--brand-forest)',
                  }}
                >
                  <Check size={10} /> Tried
                </span>
              )}
            </div>
            <p style={{ margin: '0.28rem 0 0', fontSize: '0.82rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
              {step.body}
            </p>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', lineHeight: 1.42, color: 'var(--ink-muted)' }}>
              {step.tip}
            </p>
          </div>
        </div>

        {/* Single optional try-it prompt — guaranteed clean wrapping inside the card */}
        {step.tryPrompt && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minInlineSize: 0 }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', fontWeight: 500 }}>
              {step.tryPromptHint || 'Try saying or tapping:'}
            </span>
            <button
              type="button"
              onClick={() => onSendQuickPrompt(step.tryPrompt!)}
              style={{
                display: 'flex',
                width: '100%',
                boxSizing: 'border-box',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '0.5rem',
                textAlign: 'left',
                whiteSpace: 'normal',
                wordBreak: 'break-word',
                overflowWrap: 'anywhere',
                borderRadius: '10px',
                border: '1px solid rgba(23, 107, 83, 0.24)',
                background: 'rgba(23, 107, 83, 0.06)',
                color: 'var(--ink-primary)',
                fontFamily: 'inherit',
                fontSize: '0.78rem',
                lineHeight: 1.42,
                padding: '0.5rem 0.65rem',
                cursor: 'pointer',
              }}
            >
              <span style={{ flex: 1, minInlineSize: 0 }}>“{step.tryPrompt}”</span>
              <Send size={12} style={{ color: 'var(--brand-forest)', flexShrink: 0, marginTop: '0.22rem' }} />
            </button>
          </div>
        )}

        {/* Single optional action button */}
        {step.ctaLabel && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleCta}
            style={{ width: '100%', justifyContent: 'center', fontSize: '0.8rem' }}
          >
            <BookOpen size={13} /> {step.ctaLabel}
          </button>
        )}

        {/* Calm Back / Next navigation */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: '0.35rem',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          {!isFirst ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              style={{ fontSize: '0.76rem' }}
            >
              <ArrowLeft size={13} /> Back
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClose}
              style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}
            >
              Skip
            </button>
          )}

          {!isLast ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
              style={{ fontSize: '0.78rem' }}
            >
              Next <ArrowRight size={13} />
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onClose}
              style={{ fontSize: '0.78rem' }}
            >
              Start Reading <Check size={13} />
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
