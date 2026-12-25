import type { ReactNode } from 'react';
import { OrganicThreadMark, SplitPerspectiveMark } from './BrandMarks';
import { detectIndicScriptClass } from '../lib/indicTypography';

/**
 * Five Conversational Moments from Stitch html/AiComponents.html & docs/VOICE_GUIDE.md:
 * A. Thought worth keeping   — 2px coral left-rule, no card box, Newsreader italic
 * B. Something connects      — Soft periwinkle bridge surface + OrganicThreadMark
 * C. One for you to consider — Open typography, zero container, periwinkle dot
 * D. A little nudge          — Warm butter surface, "No rush", zero urgency
 * E. A different perspective — Crisp hairline counterpoint + SplitPerspectiveMark
 */

export function ThoughtWorthKeeping({
  eyebrow = 'Thought worth keeping',
  excerpt,
  meta,
  action,
  italic = true,
}: {
  eyebrow?: string;
  excerpt: string;
  meta?: string;
  action?: ReactNode;
  italic?: boolean;
}) {
  const indicClass = detectIndicScriptClass(excerpt);
  return (
    <div className="ai-moment-coral">
      <div className="ai-moment-eyebrow ai-eyebrow-coral">
        <span className="ai-dot ai-dot-coral" aria-hidden="true" />
        <span>{eyebrow}</span>
      </div>
      <p
        className={`${indicClass || 'font-reading-md'} ${italic && !indicClass ? 'italic' : ''}`}
        style={{ margin: 0, color: 'var(--ink-primary)' }}
      >
        {excerpt}
      </p>
      {(meta || action) && (
        <div className="ai-moment-footer">
          {meta && <span className="ai-moment-meta">{meta}</span>}
          {action}
        </div>
      )}
    </div>
  );
}

export function SomethingConnects({
  eyebrow = 'Something connects',
  children,
  bridgeLabel,
  action,
  startTone = 'forest',
}: {
  eyebrow?: string;
  children: ReactNode;
  bridgeLabel?: string;
  action?: ReactNode;
  startTone?: 'forest' | 'coral';
}) {
  return (
    <div className="ai-moment-periwinkle">
      <div className="ai-moment-eyebrow ai-eyebrow-periwinkle">
        <OrganicThreadMark state="connected" startTone={startTone} size="sm" />
        <span>{eyebrow}</span>
      </div>
      <div className="ai-moment-body">{children}</div>
      {(bridgeLabel || action) && (
        <div className="ai-moment-footer">
          {bridgeLabel && <span className="ai-moment-mono">{bridgeLabel}</span>}
          {action}
        </div>
      )}
    </div>
  );
}

export function OneToConsider({
  eyebrow = 'One for you to consider',
  question,
  action,
}: {
  eyebrow?: string;
  question: string;
  action?: ReactNode;
}) {
  const indicClass = detectIndicScriptClass(question);
  return (
    <div className="ai-moment-open">
      <div className="ai-moment-eyebrow ai-eyebrow-periwinkle">
        <span className="ai-dot ai-dot-periwinkle" aria-hidden="true" />
        <span>{eyebrow}</span>
      </div>
      <p className={`ai-moment-question ${indicClass}`}>{question}</p>
      {action && <div className="ai-moment-footer">{action}</div>}
    </div>
  );
}

export function LittleNudge({
  eyebrow = 'A little nudge',
  rightLabel = 'No rush',
  headline,
  children,
  actions,
}: {
  eyebrow?: string;
  rightLabel?: string;
  headline?: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const indicClass = detectIndicScriptClass(headline);
  return (
    <div className="ai-moment-butter">
      <div className="ai-moment-header-row">
        <span className="ai-moment-eyebrow ai-eyebrow-butter">{eyebrow}</span>
        {rightLabel && <span className="ai-moment-mono">{rightLabel}</span>}
      </div>
      {headline && <h3 className={`ai-moment-headline ${indicClass}`}>{headline}</h3>}
      {children && <div className="ai-moment-body">{children}</div>}
      {actions && <div className="ai-moment-actions">{actions}</div>}
    </div>
  );
}

export function DifferentPerspective({
  eyebrow = 'A different perspective',
  children,
  action,
}: {
  eyebrow?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="ai-moment-perspective">
      <div className="ai-moment-perspective-copy">
        <div className="ai-moment-eyebrow ai-eyebrow-muted">
          <SplitPerspectiveMark />
          <span>{eyebrow}</span>
        </div>
        <div className="ai-moment-body">{children}</div>
      </div>
      {action && <div className="ai-moment-perspective-action">{action}</div>}
    </div>
  );
}
