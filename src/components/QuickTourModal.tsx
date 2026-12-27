import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Flag,
  Highlighter,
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
  whyUseful: string;
  whatMempaDoes: string;
  utterances: Array<{ label: string; text: string }>;
  tip: string;
  icon: typeof Compass;
  targetSelector?: string;
  targetLabel?: string;
};

const STEPS: TourStep[] = [
  {
    id: 'why-mempa',
    eyebrow: '1 of 5 · Read More, Remember More',
    title: 'Ask Mempa what to read today',
    whyUseful:
      'Most apps turn reading into a guilt pile. Mempa is voice-first — just speak to your companion and it runs the whole desk for you.',
    whatMempaDoes:
      'Checks your Memory priorities, daily goal, and recent reading rhythm to pick one calm, doable read.',
    utterances: [
      { label: 'Hinglish', text: 'Hey Mempa, meri priorities ke hisaab se aaj mujhe kya padhna chahiye?' },
      { label: 'English', text: 'What should I read today based on my priorities?' },
    ],
    tip: 'Tap the mic below to speak aloud, or tap any utterance card to send it to Mempa.',
    icon: Compass,
    targetSelector: '[data-tour="voice-bar"]',
    targetLabel: 'Speak to Mempa',
  },
  {
    id: 'backlog-grooming',
    eyebrow: '2 of 5 · How You Read More',
    title: 'Groom your backlog hands-free',
    whyUseful:
      'Cluttered unread lists cause drop-offs. Let Mempa clear off-priority items guilt-free so only what matters stays.',
    whatMempaDoes:
      'Compares every unread book against your Memory priorities and archives distractions for you.',
    utterances: [
      { label: 'Hinglish', text: 'Mempa, mere priorities ke hisaab se backlog groom karo — off-priority items archive kar do' },
      { label: 'Light plan', text: 'Aaj busy hoon, 10 minute ka light reading plan bana do' },
    ],
    tip: 'Everything Mempa does is driven by your personal Memory — never generic.',
    icon: Layers,
    targetSelector: '[data-tour="voice-bar"]',
    targetLabel: 'Speak to Mempa',
  },
  {
    id: 'pdf-checkpoints',
    eyebrow: '3 of 5 · Conquer Long PDFs',
    title: 'Jump to any page & add Checkpoints',
    whyUseful:
      '200-page PDFs feel intimidating. Mempa jumps straight to any page and layers bite-sized Checkpoints over the PDF.',
    whatMempaDoes:
      'Opens Screenwise at Page 75 and adds a live Milestone Rail + start/end banners without altering chapters.',
    utterances: [
      { label: 'Hinglish', text: 'Screenwise ka page 75 kholo aur is PDF ko 6 checkpoints mein baant do' },
      { label: 'Jump page', text: 'Iske page 136 pe jao' },
    ],
    tip: 'Large PDFs open immediately while background indexing prepares full-text search & recall.',
    icon: Flag,
    targetSelector: '[data-tour="voice-bar"]',
    targetLabel: 'Speak to Mempa',
  },
  {
    id: 'highlights-modes',
    eyebrow: '4 of 5 · Active Reading Features',
    title: 'Highlight on PDF & switch modes by voice',
    whyUseful:
      'Stay immersed while reading — highlight key sentences, delete mistakes, or switch between PDF and Text mode hands-free.',
    whatMempaDoes:
      'Highlights verbatim lines from the visible page directly on the PDF canvas and keeps them synced in Text mode.',
    utterances: [
      { label: 'Highlight', text: 'Is page ki important lines highlight kar do' },
      { label: 'Switch view', text: 'Is book ko Text mode mein kholo' },
      { label: 'Back to PDF', text: 'Wapas PDF mode mein jao' },
    ],
    tip: 'You can even say “is page ke highlights delete kar do” anytime.',
    icon: Highlighter,
    targetSelector: '[data-tour="voice-bar"]',
    targetLabel: 'Speak to Mempa',
  },
  {
    id: 'bilingual-memory',
    eyebrow: '5 of 5 · Remember More (Indic + Memory)',
    title: 'Discuss in Hinglish & inspect My Memory',
    whyUseful:
      'Ideas stick when you discuss them in your own language and connect them across books.',
    whatMempaDoes:
      'Explains Hindi/Sanskrit classics like Chanakya Neeti in natural Hinglish and compounds insights into Living Themes in My Memory.',
    utterances: [
      { label: 'Hinglish', text: 'Chanakya Neeti kholo aur is shloka ka matlab aasan Hinglish mein samjhao' },
      { label: 'My Memory', text: 'Memory kholo aur dikhao tumne mere baare mein kya yaad rakha hai' },
    ],
    tip: 'Want quiet while reading? Just say “go to sleep” or “so jao” anytime to mute Mempa.',
    icon: Brain,
    targetSelector: '[data-tour="voice-bar"]',
    targetLabel: 'Speak to Mempa',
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
  onStartVoice,
  onSendQuickPrompt,
}: QuickTourModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);

  const baselineTurnsRef = useRef(voiceTurnsCount);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
      setCollapsed(false);
      setCompletedIds([]);
      baselineTurnsRef.current = voiceTurnsCount;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    baselineTurnsRef.current = voiceTurnsCount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex]);

  // Soft spotlight on the Mempa voice bar (non-blocking)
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

  // Mark current step quietly as "Tried" whenever the user talks to Mempa on that step (never force-skips!)
  useEffect(() => {
    if (!open) return;
    const current = STEPS[stepIndex];
    if (!current || completedIds.includes(current.id)) return;
    if (voiceTurnsCount > baselineTurnsRef.current) {
      setCompletedIds((prev) => (prev.includes(current.id) ? prev : [...prev, current.id]));
    }
  }, [
    open,
    stepIndex,
    completedIds,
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
          <span>Voice Tour · {stepIndex + 1}/{STEPS.length}</span>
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

  return (
    <>
      {/* Gentle spotlight highlight on the Mempa voice bar */}
      {spotlightRect && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: `${Math.max(4, spotlightRect.top - 5)}px`,
            left: `${Math.max(4, spotlightRect.left - 5)}px`,
            width: `${spotlightRect.width + 10}px`,
            height: `${spotlightRect.height + 10}px`,
            borderRadius: '14px',
            border: '2px solid var(--brand-forest, #176b53)',
            boxShadow: '0 0 0 4px rgba(23, 107, 83, 0.15)',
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
                padding: '0.14rem 0.55rem',
                borderRadius: '999px',
                background: 'var(--brand-forest, #176b53)',
                color: '#fff',
                fontSize: '0.68rem',
                fontWeight: 600,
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
        aria-label="Mempa Voice Quick Tour"
        className="surface-card"
        style={{
          position: 'fixed',
          top: '68px',
          right: '18px',
          width: 'min(358px, calc(100vw - 24px))',
          zIndex: 1150,
          padding: '0.95rem 1.05rem',
          borderRadius: '16px',
          border: '1px solid var(--border-subtle)',
          boxShadow: '0 14px 38px rgba(15, 23, 20, 0.15)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        {/* Header + Mic status pill */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.45rem' }}>
          <span
            className="font-mono-sm"
            style={{
              color: 'var(--brand-forest)',
              fontWeight: 600,
              letterSpacing: '0.04em',
              fontSize: '0.69rem',
            }}
          >
            {step.eyebrow}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
            {!voiceActive && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={onStartVoice}
                style={{
                  fontSize: '0.69rem',
                  padding: '0.16rem 0.48rem',
                  gap: '0.25rem',
                  background: 'rgba(217, 93, 57, 0.1)',
                  borderColor: 'rgba(217, 93, 57, 0.28)',
                  color: '#b84322',
                }}
                title="Open Mempa voice bar"
              >
                <Mic size={11} /> Mic
              </button>
            )}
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

        {/* Progress bars */}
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
                }}
              />
            );
          })}
        </div>

        {/* Step explanation */}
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
            <p style={{ margin: '0.28rem 0 0', fontSize: '0.81rem', lineHeight: 1.46, color: 'var(--ink-primary)' }}>
              {step.whyUseful}
            </p>
            <p style={{ margin: '0.24rem 0 0', fontSize: '0.75rem', lineHeight: 1.42, color: 'var(--ink-muted)' }}>
              {step.whatMempaDoes}
            </p>
          </div>
        </div>

        {/* Utterances to speak aloud (or tap to send directly to Mempa) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minInlineSize: 0 }}>
          <span style={{ fontSize: '0.69rem', color: 'var(--brand-forest)', fontWeight: 600, letterSpacing: '0.03em' }}>
            SAY TO MEMPA (OR TAP TO SEND):
          </span>
          {step.utterances.map((u) => (
            <button
              key={u.text}
              type="button"
              onClick={() => onSendQuickPrompt(u.text)}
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
                padding: '0.48rem 0.65rem',
                cursor: 'pointer',
              }}
            >
              <span style={{ flex: 1, minInlineSize: 0 }}>
                <span
                  style={{
                    display: 'inline-block',
                    fontSize: '0.64rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--brand-forest)',
                    marginInlineEnd: '0.35rem',
                  }}
                >
                  {u.label}:
                </span>
                “{u.text}”
              </span>
              <Send size={12} style={{ color: 'var(--brand-forest)', flexShrink: 0, marginTop: '0.22rem' }} />
            </button>
          ))}
        </div>

        {/* Subtle footer tip */}
        <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', lineHeight: 1.4 }}>
          {step.tip}
        </div>

        {/* Back / Next navigation */}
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
