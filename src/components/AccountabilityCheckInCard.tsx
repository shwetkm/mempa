import { useState } from 'react';
import {
  BellOff,
  BookOpen,
  Calendar,
  Clock,
  MessageCircle,
  Pause,
  RotateCcw,
  X,
} from 'lucide-react';
import type { AccountabilityCheckInPrompt } from '../lib/accountability';
import type { AccountabilityResolution, CoachPreferences } from '../types/mempa';
import { formatCommitmentDate, shiftTargetDate } from '../lib/commitments';

type AccountabilityCheckInCardProps = {
  prompts: AccountabilityCheckInPrompt[];
  coachPreferences: CoachPreferences;
  onResolveCheckIn: (params: {
    prompt: AccountabilityCheckInPrompt;
    resolution: AccountabilityResolution;
    newTargetDate?: string | null;
    userNote?: string;
    logObstacleToMemory?: boolean;
  }) => void;
  onUpdateReminderFrequency: (freq: NonNullable<CoachPreferences['reminderFrequency']>) => void;
  onOpenReader: (bookId: string) => void;
  onTalkThroughCheckIn: (prompt: AccountabilityCheckInPrompt) => void;
};

export function AccountabilityCheckInCard({
  prompts,
  coachPreferences,
  onResolveCheckIn,
  onUpdateReminderFrequency,
  onOpenReader,
  onTalkThroughCheckIn,
}: AccountabilityCheckInCardProps) {
  const [obstacleDraft, setObstacleDraft] = useState('');
  const [showObstacleInput, setShowObstacleInput] = useState(false);

  const primary = prompts[0] || null;
  const checkInsPaused = coachPreferences.reminderFrequency === 'off';

  if (!primary) return null;

  const { commitment, book, triggerReason, headline, body } = primary;
  const plus2 = shiftTargetDate(commitment.targetDate, 2);
  const plus7 = shiftTargetDate(commitment.targetDate, 7);

  return (
    <section
      className="accountability-checkin-card"
      aria-label="Mempa accountability check-in"
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <span className="mempa-coral-dot" aria-hidden="true" />
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              {triggerReason === 'missed_session'
                ? 'GENTLE CHECK-IN · MISSED SESSION'
                : 'GENTLE CHECK-IN · TARGET APPROACHING'}
            </span>
          </div>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.22rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
            {headline}
          </h2>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
            {body}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-label="Dismiss check-in for today"
          title="Dismiss for today"
          onClick={() =>
            onResolveCheckIn({
              prompt: primary,
              resolution: 'dismissed',
            })
          }
        >
          <X size={15} />
        </button>
      </div>

      {/* 1-Click Conversational Rescheduling & Guilt-Free Adjustments */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            onResolveCheckIn({
              prompt: primary,
              resolution: 'lighter_today',
              userNote: 'Starting with a 5-minute gentle session today.',
            });
            onOpenReader(book.id);
          }}
        >
          <BookOpen size={13} /> 5-min gentle start now
        </button>

        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={() =>
            onResolveCheckIn({
              prompt: primary,
              resolution: 'rescheduled',
              newTargetDate: plus2,
              userNote: `Rescheduled target date to ${formatCommitmentDate(plus2)}`,
            })
          }
        >
          <RotateCcw size={13} /> Move target +2 days ({formatCommitmentDate(plus2)})
        </button>

        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={() =>
            onResolveCheckIn({
              prompt: primary,
              resolution: 'rescheduled',
              newTargetDate: plus7,
              userNote: `Rescheduled target date to ${formatCommitmentDate(plus7)}`,
            })
          }
        >
          <Calendar size={13} /> Move +1 week
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() =>
            onResolveCheckIn({
              prompt: primary,
              resolution: 'paused',
              userNote: 'Paused commitment for now.',
            })
          }
        >
          <Pause size={13} /> Pause plan
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setShowObstacleInput((v) => !v)}
        >
          <Clock size={13} /> Tell Mempa what got in the way
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ color: 'var(--brand-coral)' }}
          onClick={() => onTalkThroughCheckIn(primary)}
        >
          <MessageCircle size={13} /> Talk it through
        </button>
      </div>

      {showObstacleInput && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!obstacleDraft.trim()) return;
            onResolveCheckIn({
              prompt: primary,
              resolution: 'logged_obstacle',
              userNote: obstacleDraft.trim(),
              logObstacleToMemory: true,
            });
            setObstacleDraft('');
            setShowObstacleInput(false);
          }}
          style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}
        >
          <input
            type="text"
            value={obstacleDraft}
            onChange={(e) => setObstacleDraft(e.target.value)}
            placeholder="e.g. Late meetings wiped out my evening energy…"
            aria-label="What got in the way of reading"
            className="commitment-note-input"
            style={{ flex: 1, minInlineSize: '220px' }}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!obstacleDraft.trim()}>
            Remember &amp; adjust
          </button>
        </form>
      )}

      {/* User-Approved Check-In Schedule Control */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          paddingBlockStart: '0.55rem',
          borderBlockStart: '1px solid var(--border-hairline)',
          fontSize: '0.76rem',
          color: 'var(--ink-muted)',
        }}
      >
        <span>
          Check-ins are user-approved &amp; pausable anytime (currently:{' '}
          <strong style={{ color: 'var(--ink-secondary)' }}>
            {coachPreferences.reminderFrequency || 'daily'}
          </strong>
          )
        </span>
        {!checkInsPaused && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', padding: '0.15rem 0.45rem' }}
            onClick={() => onUpdateReminderFrequency('off')}
          >
            <BellOff size={12} /> Pause all check-ins
          </button>
        )}
      </div>
    </section>
  );
}
