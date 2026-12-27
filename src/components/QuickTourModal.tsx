import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  Compass,
  Flag,
  Languages,
  Mic,
  Sparkles,
  X,
} from 'lucide-react';
import type { NavTab } from '../types/mempa';

type QuickTourModalProps = {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onOpenSamplePdf?: () => void;
  onOpenBilingualBook?: () => void;
  onStartVoice?: () => void;
};

type TourStep = {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  icon: typeof Compass;
  accent: string;
  highlights: string[];
  tryItLabel?: string;
  tryPrompts?: string[];
  actionKind?: 'today' | 'pdf' | 'bilingual' | 'memory' | 'voice';
};

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    eyebrow: 'STEP 1 OF 5 · OVERVIEW',
    title: 'Less collecting. More reading. Better remembering.',
    subtitle:
      'Mempa is a voice-first reading companion built end-to-end on Sarvam AI. It turns your unread PDFs, books, and articles into a calm daily reading rhythm.',
    icon: Compass,
    accent: '#176b53',
    highlights: [
      'Today gives you one calm desk with guilt-free check-ins — no red overdue badges.',
      'Library holds your original PDFs, books, web articles, and collections in one place.',
      'Memory remembers your priorities, finish vs. drop-off patterns, and cross-book insights.',
    ],
    tryItLabel: 'View Today Desk',
    actionKind: 'today',
  },
  {
    id: 'voice-agent',
    eyebrow: 'STEP 2 OF 5 · HANDS-FREE VOICE AGENT',
    title: 'Talk to Mempa — it controls the app for you',
    subtitle:
      'Tap the Mempa mic in the bottom bar (or right-bottom sheet in the Reader) to navigate, jump to exact pages, highlight lines, and plan sessions by voice or text.',
    icon: Mic,
    accent: '#d95d39',
    highlights: [
      'Jump straight to any page in a book or 200-page PDF hands-free.',
      'Ask Mempa to highlight key sentences — amber highlights appear directly on the page.',
      'Ask about your reading history: when you added an article, what you opened last, or what to read next.',
    ],
    tryPrompts: [
      '“Open Screenwise page 75”',
      '“Highlight the key lines on this page”',
      '“When did I add Chanakya Neeti?”',
    ],
    tryItLabel: 'Open Mempa Voice Bar',
    actionKind: 'voice',
  },
  {
    id: 'pdf-checkpoints',
    eyebrow: 'STEP 3 OF 5 · LARGE PDFS & CHECKPOINTS',
    title: 'Break 200+ page PDFs into reachable checkpoints',
    subtitle:
      'Long PDFs kill momentum. Mempa layers non-destructive Checkpoints right over your original PDF pages without touching chapters or notes.',
    icon: Flag,
    accent: '#b45309',
    highlights: [
      'Instant milestone rail on the PDF progress bar — click any dot to jump to that checkpoint.',
      'Start ribbons and end-of-checkpoint celebration banners help you stop guilt-free at small wins.',
      'Large PDFs open immediately while background Web Worker indexing prepares search & recall.',
    ],
    tryPrompts: ['“Break Screenwise into 6 checkpoints”'],
    tryItLabel: 'Open Screenwise (220-page PDF)',
    actionKind: 'pdf',
  },
  {
    id: 'multilingual',
    eyebrow: 'STEP 4 OF 5 · MULTILINGUAL & INDIC-NATIVE',
    title: 'Read & discuss naturally across 7 Indian languages',
    subtitle:
      'Switch effortlessly between English, Hindi/Hinglish, Kannada, Tamil, Telugu, Bengali, and Marathi — with Mayura translation and Bulbul neural voice.',
    icon: Languages,
    accent: '#5b3e96',
    highlights: [
      'Select any passage or shloka to translate into colloquial or formal Indic languages.',
      'Ask Mempa to explain dense ideas in natural everyday Hinglish or your preferred language.',
      'Switch your companion language anytime from the top-right account menu.',
    ],
    tryPrompts: ['“इस श्लोक का मतलब आसान Hinglish में समझाओ”'],
    tryItLabel: 'Open Chanakya Neeti (Hindi)',
    actionKind: 'bilingual',
  },
  {
    id: 'memory',
    eyebrow: 'STEP 5 OF 5 · PERSISTENT MEMORY & RECALL',
    title: 'Turn highlights into lasting Living Themes',
    subtitle:
      'Every note, highlight, and 30-second voice recall compounds into My Memory — connecting ideas across books and adapting coaching to how you actually read.',
    icon: Brain,
    accent: '#176b53',
    highlights: [
      'Living Themes synthesize takeaways across multiple books and surface tensions or echoes.',
      'Quick voice recalls (scored by Sarvam Prism) lock key ideas into long-term memory.',
      'You can replay this Quick Tour anytime from the top navigation bar.',
    ],
    tryItLabel: 'Explore My Memory',
    actionKind: 'memory',
  },
];

export function QuickTourModal({
  open,
  onClose,
  onNavigateTab,
  onOpenSamplePdf,
  onOpenBilingualBook,
  onStartVoice,
}: QuickTourModalProps) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
      else if (e.key === 'ArrowLeft') setStepIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const handleTryIt = () => {
    onClose();
    if (step.actionKind === 'today') onNavigateTab('today');
    else if (step.actionKind === 'memory') onNavigateTab('memory');
    else if (step.actionKind === 'pdf') onOpenSamplePdf?.();
    else if (step.actionKind === 'bilingual') onOpenBilingualBook?.();
    else if (step.actionKind === 'voice') onStartVoice?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mempa Quick Tour"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 20, 0.56)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="surface-card"
        style={{
          width: '100%',
          maxWidth: '580px',
          padding: '1.5rem 1.6rem',
          borderRadius: '18px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          position: 'relative',
        }}
      >
        {/* Top bar: Eyebrow + Close */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          <span
            className="font-mono-sm"
            style={{
              color: step.accent,
              letterSpacing: '0.07em',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <Sparkles size={13} aria-hidden="true" />
            {step.eyebrow}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close Quick Tour"
            style={{ padding: '0.25rem' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Step Progress Pills */}
        <div style={{ display: 'flex', gap: '0.35rem' }} aria-label="Tour progress">
          {TOUR_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-label={`Go to step ${idx + 1}: ${s.title}`}
              style={{
                flex: 1,
                height: '5px',
                borderRadius: '999px',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                background: idx <= stepIndex ? step.accent : 'var(--border-subtle)',
                opacity: idx === stepIndex ? 1 : idx < stepIndex ? 0.55 : 0.45,
                transition: 'background 0.2s ease',
              }}
            />
          ))}
        </div>

        {/* Step Hero */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.9rem' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: `${step.accent}18`,
              color: step.accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon size={22} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minInlineSize: 0 }}>
            <h2
              style={{
                margin: 0,
                fontSize: '1.22rem',
                lineHeight: 1.28,
                fontWeight: 700,
                color: 'var(--ink-primary)',
              }}
            >
              {step.title}
            </h2>
            <p
              style={{
                margin: '0.4rem 0 0',
                fontSize: '0.9rem',
                lineHeight: 1.55,
                color: 'var(--ink-secondary)',
              }}
            >
              {step.subtitle}
            </p>
          </div>
        </div>

        {/* Key Takeaways */}
        <ul
          style={{
            margin: 0,
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            background: 'var(--surface-muted, rgba(23, 107, 83, 0.05))',
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          {step.highlights.map((item) => (
            <li
              key={item}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
                fontSize: '0.86rem',
                lineHeight: 1.48,
                color: 'var(--ink-primary)',
              }}
            >
              <CheckCircle2
                size={15}
                style={{ color: step.accent, flexShrink: 0, marginTop: '0.18rem' }}
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {/* Example Voice Prompts */}
        {step.tryPrompts && step.tryPrompts.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
            <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', marginInlineEnd: '0.2rem' }}>
              TRY SAYING:
            </span>
            {step.tryPrompts.map((p) => (
              <span
                key={p}
                style={{
                  fontSize: '0.78rem',
                  padding: '0.22rem 0.6rem',
                  borderRadius: '999px',
                  background: `${step.accent}14`,
                  color: step.accent,
                  fontWeight: 500,
                }}
              >
                {p}
              </span>
            ))}
          </div>
        )}

        {/* Footer Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            flexWrap: 'wrap',
            paddingTop: '0.35rem',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            {!isFirst ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              >
                <ArrowLeft size={14} /> Back
              </button>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
                Skip tour
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            {step.tryItLabel && (
              <button type="button" className="btn btn-sm" onClick={handleTryIt}>
                <BookOpen size={13} /> {step.tryItLabel}
              </button>
            )}
            {!isLast ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
              >
                Next <ArrowRight size={14} />
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                Start Reading <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
