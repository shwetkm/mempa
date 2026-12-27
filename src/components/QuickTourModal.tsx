import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Flag,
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
  quickPrompts?: string[];
  primaryCtaLabel?: string;
};

const STEPS: InteractiveStep[] = [
  {
    id: 'open-mempa',
    stepNum: 1,
    title: 'Tap “Talk to Mempa”',
    actionInstruction:
      'Click the Mempa mic button in the bottom bar (or tap below) to wake your voice reading companion.',
    whyItMatters: 'Mempa can control the whole app hands-free — no hunting through menus.',
    icon: Mic,
    accent: '#d95d39',
    primaryCtaLabel: 'Open Mempa Now',
  },
  {
    id: 'ask-question',
    stepNum: 2,
    title: 'Ask Mempa a question',
    actionInstruction:
      'Speak into the mic or tap any prompt below to ask Mempa live.',
    whyItMatters: 'Mempa knows every book, date added, page number, and your reading rhythm.',
    icon: Send,
    accent: '#176b53',
    quickPrompts: [
      'What should I read today?',
      'When did I add Screenwise?',
      'Open Screenwise page 75',
    ],
  },
  {
    id: 'open-reader',
    stepNum: 3,
    title: 'Open a book or 220-page PDF',
    actionInstruction:
      'Open Screenwise (original 220-page PDF) — or ask Mempa to open any book in your library.',
    whyItMatters: 'PDFs open instantly with page jumps, audio, translation, and voice discussion.',
    icon: BookOpen,
    accent: '#4f46e5',
    primaryCtaLabel: 'Open Screenwise PDF',
  },
  {
    id: 'try-checkpoints-highlights',
    stepNum: 4,
    title: 'Try Checkpoints or Highlights',
    actionInstruction:
      'Ask Mempa to break this PDF into checkpoints OR highlight the key lines on the current page.',
    whyItMatters: 'Checkpoints appear as a live milestone rail on the PDF; highlights light up right on the page.',
    icon: Flag,
    accent: '#b45309',
    quickPrompts: [
      'Break this into 6 checkpoints',
      'Highlight the key lines on this page',
    ],
  },
  {
    id: 'visit-memory',
    stepNum: 5,
    title: 'Check My Memory',
    actionInstruction:
      'Click Memory in the top navigation bar (or tap below) to see your Living Themes & reading patterns.',
    whyItMatters: 'Every highlight, note, and voice chat compounds into persistent cross-book memory.',
    icon: Brain,
    accent: '#176b53',
    primaryCtaLabel: 'Go to Memory',
  },
];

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
  onStartVoice,
  onSendQuickPrompt,
}: QuickTourModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [justCompletedMsg, setJustCompletedMsg] = useState<string | null>(null);

  // Baseline counts captured when entering each step so we detect real new actions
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

  // Snapshot baselines whenever step changes
  useEffect(() => {
    baselineTurnsRef.current = voiceTurnsCount;
    baselineCheckpointsRef.current = activeBookCheckpointsCount;
    baselineHighlightsRef.current = activeBookHighlightsCount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex]);

  const markStepDoneAndAdvance = (stepId: string, celebration: string) => {
    setCompletedIds((prev) => (prev.includes(stepId) ? prev : [...prev, stepId]));
    setJustCompletedMsg(celebration);
    window.setTimeout(() => {
      setJustCompletedMsg(null);
      setStepIndex((idx) => (idx < STEPS.length - 1 ? idx + 1 : idx));
    }, 1100);
  };

  // Live reactive completion detection for each interactive step!
  useEffect(() => {
    if (!open) return;
    const current = STEPS[stepIndex];
    if (!current || completedIds.includes(current.id)) return;

    if (current.id === 'open-mempa' && (voiceDockOpen || voiceActive)) {
      markStepDoneAndAdvance('open-mempa', 'Nice! Mempa is ready to listen.');
    } else if (current.id === 'ask-question' && voiceTurnsCount > baselineTurnsRef.current) {
      markStepDoneAndAdvance('ask-question', 'Awesome — Mempa answered live!');
    } else if (current.id === 'open-reader' && activeTab === 'reader') {
      markStepDoneAndAdvance('open-reader', 'You’re in the Reader!');
    } else if (
      current.id === 'try-checkpoints-highlights' &&
      (activeBookCheckpointsCount > baselineCheckpointsRef.current ||
        activeBookHighlightsCount > baselineHighlightsRef.current)
    ) {
      markStepDoneAndAdvance('try-checkpoints-highlights', 'Live on the page!');
    } else if (current.id === 'visit-memory' && activeTab === 'memory') {
      setCompletedIds((prev) => (prev.includes('visit-memory') ? prev : [...prev, 'visit-memory']));
      setJustCompletedMsg('Tour complete! You’re ready to read with Mempa.');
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
  const allDone = completedIds.includes('visit-memory') || completedIds.length >= STEPS.length;

  // Compact collapsed pill when user minimizes the coach card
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
    if (step.id === 'open-mempa') onStartVoice();
    else if (step.id === 'open-reader') onOpenSamplePdf();
    else if (step.id === 'visit-memory') onNavigateTab('memory');
  };

  return (
    <aside
      role="region"
      aria-label="Interactive Quick Tour"
      className="surface-card"
      style={{
        position: 'fixed',
        top: '68px',
        right: '18px',
        width: 'min(360px, calc(100vw - 24px))',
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

      {/* Live completion feedback banner */}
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

      {/* Actionable 1-Click Prompts */}
      {step.quickPrompts && step.quickPrompts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontSize: '0.68rem' }}>
            TAP TO SEND LIVE (OR SPEAK INTO MIC):
          </span>
          {step.quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="btn btn-sm"
              onClick={() => onSendQuickPrompt(prompt)}
              style={{
                justifyContent: 'space-between',
                textAlign: 'left',
                fontSize: '0.79rem',
                padding: '0.42rem 0.65rem',
                background: `${step.accent}10`,
                borderColor: `${step.accent}35`,
                color: 'var(--ink-primary)',
              }}
            >
              <span>“{prompt}”</span>
              <Send size={12} style={{ color: step.accent, flexShrink: 0 }} />
            </button>
          ))}
        </div>
      )}

      {/* Primary Action Button for non-prompt steps */}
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

      {/* Footer: Skip / Next / Finish */}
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
            Skip step <ArrowRight size={12} />
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose} style={{ fontSize: '0.75rem' }}>
            Finish Tour ✓
          </button>
        )}
      </div>
    </aside>
  );
}
