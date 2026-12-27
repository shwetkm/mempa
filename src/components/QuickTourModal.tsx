import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Flag,
  Languages,
  Layers,
  Mic,
  Send,
  Sparkles,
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

type InteractiveStep = {
  id: string;
  stepNum: number;
  title: string;
  actionInstruction: string;
  whyItMatters: string;
  icon: typeof Compass;
  accent: string;
  /** CSS selector of the real on-screen element to spotlight with a pulsing ring */
  targetSelector?: string;
  targetBadge?: string;
  quickPrompts?: Array<{ text: string; langTag: 'Hinglish' | 'English' }>;
  primaryCtaLabel?: string;
};

const STEPS: InteractiveStep[] = [
  {
    id: 'memory-first',
    stepNum: 1,
    title: 'Start with My Memory (The Brain)',
    actionInstruction:
      'Click Memory in the top navigation bar (highlighted) to see your Current Priorities, Finish vs. Drop-Off patterns, and Living Themes.',
    whyItMatters:
      'Everything in Mempa — backlog grooming, daily plans, checkpoints, and cross-book sparks — is driven from your Memory.',
    icon: Brain,
    accent: '#176b53',
    targetSelector: '[data-tour="nav-memory"]',
    targetBadge: 'Click Memory',
    primaryCtaLabel: 'Open My Memory',
  },
  {
    id: 'open-mempa',
    stepNum: 2,
    title: 'Wake Mempa (Voice-First Companion)',
    actionInstruction:
      'Click the Mempa mic in the bottom bar (highlighted) to talk hands-free in English or Hinglish.',
    whyItMatters:
      'Powered by Sarvam Saaras v4 + 105B + Bulbul v4 Flash — Mempa holds 16 real tools so you never hunt through menus.',
    icon: Mic,
    accent: '#d95d39',
    targetSelector: '[data-tour="voice-bar"]',
    targetBadge: 'Click Mempa Mic',
    primaryCtaLabel: 'Open Mempa Bar',
  },
  {
    id: 'backlog-grooming',
    stepNum: 3,
    title: 'Memory-Driven Backlog Grooming',
    actionInstruction:
      'Speak in Hinglish (or tap a prompt below) to let Mempa triage your unread backlog against your Memory priorities — guilt-free!',
    whyItMatters:
      'Mempa spots off-priority clutter & high drop-off risk items automatically and archives or schedules them for you.',
    icon: Layers,
    accent: '#0f766e',
    targetSelector: '[data-tour="voice-bar"]',
    targetBadge: 'Speak or Tap Prompt',
    quickPrompts: [
      {
        text: 'Mempa, mere priorities ke hisaab se backlog groom karo — off-priority items archive kar do',
        langTag: 'Hinglish',
      },
      {
        text: 'Mere reading pattern ke hisaab se aaj 10 minute ka light plan bana do',
        langTag: 'Hinglish',
      },
    ],
    primaryCtaLabel: 'Open Backlog Reset Tool',
  },
  {
    id: 'pdf-checkpoints-highlights',
    stepNum: 4,
    title: 'PDF Page Jumps, Highlights & Checkpoints',
    actionInstruction:
      'Open Screenwise (220-page PDF), then speak in Hinglish to jump to any exact page, highlight verbatim lines on the PDF, or add Checkpoints.',
    whyItMatters:
      'Instant non-destructive checkpoints on 200+ page PDFs + background Web Worker indexing + live on-canvas yellow highlights.',
    icon: Flag,
    accent: '#b45309',
    targetSelector: '[data-tour="nav-library"]',
    targetBadge: 'Library / Reader',
    quickPrompts: [
      {
        text: 'Screenwise ka page 75 kholo aur important lines highlight kar do',
        langTag: 'Hinglish',
      },
      {
        text: 'Is PDF ko 6 reachable checkpoints mein baant do',
        langTag: 'Hinglish',
      },
    ],
    primaryCtaLabel: 'Open Screenwise (220-page PDF)',
  },
  {
    id: 'bilingual-living-themes',
    stepNum: 5,
    title: 'Bilingual Hinglish & Living Themes',
    actionInstruction:
      'Open Chanakya Neeti (Hindi) and ask Mempa in Hinglish to explain a shloka and save the insight straight into My Memory.',
    whyItMatters:
      'Native Indic reading with Mayura translation, natural Hinglish voice, and Sarvam Prism recall scoring.',
    icon: Languages,
    accent: '#6d28d9',
    targetSelector: '[data-tour="voice-bar"]',
    targetBadge: 'Speak in Hinglish',
    quickPrompts: [
      {
        text: 'Chanakya Neeti ka yeh shloka aasan Hinglish mein samjhao aur Memory mein save karo',
        langTag: 'Hinglish',
      },
    ],
    primaryCtaLabel: 'Open Chanakya Neeti (Hindi)',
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
  onStartVoice,
  onSendQuickPrompt,
}: QuickTourModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [justCompletedMsg, setJustCompletedMsg] = useState<string | null>(null);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);

  const baselineTurnsRef = useRef(voiceTurnsCount);
  const baselineCheckpointsRef = useRef(activeBookCheckpointsCount);
  const baselineHighlightsRef = useRef(activeBookHighlightsCount);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
      setCollapsed(false);
      setCompletedIds([]);
      setJustCompletedMsg(null);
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

  // Dynamically track & spotlight the real target element on screen for the active tour step!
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
      setSpotlightRect({
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
      });
    };

    measure();
    const timer = window.setInterval(measure, 450);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, collapsed, stepIndex, activeTab, voiceDockOpen]);

  const markStepDoneAndAdvance = (stepId: string, celebration: string) => {
    setCompletedIds((prev) => (prev.includes(stepId) ? prev : [...prev, stepId]));
    setJustCompletedMsg(celebration);
    window.setTimeout(() => {
      setJustCompletedMsg(null);
      setStepIndex((idx) => (idx < STEPS.length - 1 ? idx + 1 : idx));
    }, 1150);
  };

  // Live reactive completion detection
  useEffect(() => {
    if (!open) return;
    const current = STEPS[stepIndex];
    if (!current || completedIds.includes(current.id)) return;

    if (current.id === 'memory-first' && activeTab === 'memory') {
      markStepDoneAndAdvance('memory-first', 'Great! Memory drives everything in Mempa.');
    } else if (current.id === 'open-mempa' && (voiceDockOpen || voiceActive)) {
      markStepDoneAndAdvance('open-mempa', 'Mempa is awake and listening!');
    } else if (current.id === 'backlog-grooming' && voiceTurnsCount > baselineTurnsRef.current) {
      markStepDoneAndAdvance('backlog-grooming', 'Backlog groomed via Memory!');
    } else if (
      current.id === 'pdf-checkpoints-highlights' &&
      (activeBookCheckpointsCount > baselineCheckpointsRef.current ||
        activeBookHighlightsCount > baselineHighlightsRef.current)
    ) {
      markStepDoneAndAdvance('pdf-checkpoints-highlights', 'Live on the PDF page!');
    } else if (
      current.id === 'bilingual-living-themes' &&
      voiceTurnsCount > baselineTurnsRef.current
    ) {
      setCompletedIds((prev) =>
        prev.includes('bilingual-living-themes') ? prev : [...prev, 'bilingual-living-themes'],
      );
      setJustCompletedMsg('Tour complete! Enjoy reading with Mempa.');
    }
  }, [
    open,
    stepIndex,
    completedIds,
    voiceDockOpen,
    voiceActive,
    voiceTurnsCount,
    activeTab,
    activeBookCheckpointsCount,
    activeBookHighlightsCount,
  ]);

  if (!open) return null;

  const step = STEPS[stepIndex] || STEPS[0];
  const Icon = step.icon;
  const allDone = completedIds.includes('bilingual-living-themes') || completedIds.length >= STEPS.length;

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
          padding: '0.42rem 0.75rem',
          borderRadius: '999px',
          background: '#17372d',
          color: '#f4faf6',
          boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
          fontSize: '0.8rem',
          fontWeight: 600,
        }}
      >
        <Compass size={14} />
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
            gap: '0.35rem',
            padding: 0,
          }}
        >
          <span>Quick Tour · {stepIndex + 1}/{STEPS.length}</span>
          <ChevronDown size={14} />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Quick Tour"
          style={{
            background: 'none',
            border: 'none',
            color: 'rgba(244,250,246,0.75)',
            cursor: 'pointer',
            padding: '0.1rem',
            display: 'inline-flex',
          }}
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  const handlePrimaryCta = () => {
    if (step.id === 'memory-first') onNavigateTab('memory');
    else if (step.id === 'open-mempa') onStartVoice();
    else if (step.id === 'backlog-grooming') onOpenBacklogReset();
    else if (step.id === 'pdf-checkpoints-highlights') onOpenSamplePdf();
    else if (step.id === 'bilingual-living-themes') onOpenBilingualBook();
  };

  return (
    <>
      {/* Live Pulsing Spotlight Ring over the exact on-screen element to click */}
      {spotlightRect && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: `${Math.max(4, spotlightRect.top - 6)}px`,
            left: `${Math.max(4, spotlightRect.left - 6)}px`,
            width: `${spotlightRect.width + 12}px`,
            height: `${spotlightRect.height + 12}px`,
            borderRadius: '14px',
            border: `2.5px solid ${step.accent}`,
            boxShadow: `0 0 0 4px ${step.accent}33, 0 0 22px ${step.accent}66`,
            pointerEvents: 'none',
            zIndex: 1140,
            transition: 'all 0.22s ease',
          }}
        >
          {step.targetBadge && (
            <span
              style={{
                position: 'absolute',
                top: spotlightRect.top > 44 ? '-28px' : `${spotlightRect.height + 16}px`,
                left: '50%',
                transform: 'translateX(-50%)',
                whiteSpace: 'nowrap',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
                background: step.accent,
                color: '#fff',
                fontSize: '0.72rem',
                fontWeight: 700,
                boxShadow: '0 4px 12px rgba(0,0,0,0.22)',
              }}
            >
              👆 {step.targetBadge}
            </span>
          )}
        </div>
      )}

      <aside
        role="region"
        aria-label="Interactive Quick Tour"
        className="surface-card"
        style={{
          position: 'fixed',
          top: '68px',
          right: '18px',
          width: 'min(370px, calc(100vw - 24px))',
          zIndex: 1150,
          padding: '1rem 1.1rem',
          borderRadius: '16px',
          border: `1.5px solid ${step.accent}44`,
          boxShadow: '0 18px 48px rgba(15, 23, 20, 0.22)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span
            className="font-mono-sm"
            style={{
              color: step.accent,
              fontWeight: 700,
              letterSpacing: '0.06em',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <Sparkles size={12} />
            INTERACTIVE TOUR · {stepIndex + 1}/{STEPS.length}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.15rem' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setCollapsed(true)}
              aria-label="Minimize Quick Tour"
              title="Minimize"
              style={{ padding: '0.2rem' }}
            >
              <ChevronUp size={15} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClose}
              aria-label="Close Quick Tour"
              title="Close"
              style={{ padding: '0.2rem' }}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ display: 'flex', gap: '0.3rem' }}>
          {STEPS.map((s, idx) => {
            const isDone = completedIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Step ${idx + 1}: ${s.title}`}
                style={{
                  flex: 1,
                  height: '5px',
                  borderRadius: '999px',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  background: isDone ? '#176b53' : idx === stepIndex ? step.accent : 'var(--border-subtle)',
                  opacity: isDone || idx === stepIndex ? 1 : 0.45,
                }}
              />
            );
          })}
        </div>

        {/* Live completion banner */}
        {justCompletedMsg && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.45rem 0.65rem',
              borderRadius: '10px',
              background: 'rgba(23, 107, 83, 0.12)',
              color: '#145a45',
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            <CheckCircle2 size={15} />
            <span>{justCompletedMsg}</span>
          </div>
        )}

        {/* Active Step Body */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.7rem' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: `${step.accent}18`,
              color: step.accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon size={18} />
          </div>
          <div style={{ flex: 1, minInlineSize: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--ink-primary)', lineHeight: 1.25 }}>
              {step.title}
            </div>
            <p style={{ margin: '0.3rem 0 0', fontSize: '0.83rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
              {step.actionInstruction}
            </p>
            <p style={{ margin: '0.28rem 0 0', fontSize: '0.76rem', lineHeight: 1.42, color: 'var(--ink-muted)' }}>
              {step.whyItMatters}
            </p>
          </div>
        </div>

        {/* Actionable Hinglish / English 1-Click Voice Prompts */}
        {step.quickPrompts && step.quickPrompts.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontSize: '0.68rem' }}>
              SAY IN HINGLISH (OR TAP TO SEND LIVE):
            </span>
            {step.quickPrompts.map((p) => (
              <button
                key={p.text}
                type="button"
                className="btn btn-sm"
                onClick={() => onSendQuickPrompt(p.text)}
                style={{
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '0.45rem',
                  textAlign: 'left',
                  fontSize: '0.79rem',
                  lineHeight: 1.38,
                  padding: '0.45rem 0.65rem',
                  background: `${step.accent}10`,
                  borderColor: `${step.accent}35`,
                  color: 'var(--ink-primary)',
                }}
              >
                <span>“{p.text}”</span>
                <Send size={12} style={{ color: step.accent, flexShrink: 0, marginTop: '0.2rem' }} />
              </button>
            ))}
          </div>
        )}

        {/* Primary Action Button */}
        {step.primaryCtaLabel && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handlePrimaryCta}
            style={{ width: '100%', justifyContent: 'center' }}
          >
            {step.primaryCtaLabel} <ArrowRight size={14} />
          </button>
        )}

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: '0.35rem',
            borderTop: '1px solid var(--border-subtle)',
            fontSize: '0.76rem',
          }}
        >
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} style={{ fontSize: '0.75rem' }}>
            {allDone ? 'Done' : 'Exit tour'}
          </button>
          {stepIndex < STEPS.length - 1 ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
              style={{ fontSize: '0.75rem', color: step.accent }}
            >
              Next step <ArrowRight size={12} />
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose} style={{ fontSize: '0.75rem' }}>
              Finish Tour ✓
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
