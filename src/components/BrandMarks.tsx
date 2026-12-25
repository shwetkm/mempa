/**
 * Approved Stitch Direction A ("Warm & Curious") SVG Brand & AI Visual Signatures.
 * Per docs/VOICE_GUIDE.md: NEVER use robot mascots, sparkle icons, or neon gradients.
 */

export function ThoughtTrailLogo({ width = 28, height = 24 }: { width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox="0 0 28 24" fill="none" aria-hidden="true">
      <path
        d="M4 18C9 18 10 6 15 6C20 6 19 14 24 14"
        stroke="var(--brand-forest)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      <circle cx="4" cy="18" r="3" fill="var(--brand-forest)" />
      <circle cx="15" cy="6" r="3" fill="var(--brand-coral)" />
      <circle cx="24" cy="14" r="3" fill="var(--brand-butter)" stroke="var(--ink-butter)" strokeWidth="1" />
    </svg>
  );
}

/**
 * The Organic Thread Mark — mempa's understated AI signature.
 * Two quiet nodes joined by a hand-drawn arc: dashed while thinking, solid once connected.
 */
export function OrganicThreadMark({
  state = 'connected',
  startTone = 'forest',
  size = 'sm',
}: {
  state?: 'thinking' | 'connected';
  startTone?: 'forest' | 'coral';
  size?: 'sm' | 'md';
}) {
  const w = size === 'md' ? 24 : 20;
  const h = size === 'md' ? 16 : 12;
  const startFill = startTone === 'coral' ? 'var(--brand-coral)' : 'var(--brand-forest)';

  if (size === 'md') {
    return (
      <svg width={w} height={h} viewBox="0 0 24 16" fill="none" aria-hidden="true">
        <path
          d={state === 'thinking' ? 'M4 11 C9 3, 15 3, 20 11' : 'M4 11 C9 4, 15 4, 20 11'}
          stroke="var(--brand-periwinkle)"
          strokeWidth="1.75"
          strokeDasharray={state === 'thinking' ? '2.5 2.5' : undefined}
          strokeLinecap="round"
        />
        <circle cx="4" cy="11" r="2.5" fill={startFill} />
        <circle cx="20" cy="11" r="3" fill="var(--brand-periwinkle)" />
      </svg>
    );
  }

  return (
    <svg width={w} height={h} viewBox="0 0 20 12" fill="none" aria-hidden="true">
      <path
        d="M3 8 C8 2, 12 2, 17 8"
        stroke="var(--brand-periwinkle)"
        strokeWidth="1.5"
        strokeDasharray={state === 'thinking' ? '2 2' : undefined}
        strokeLinecap="round"
      />
      <circle cx="3" cy="8" r="2" fill={startFill} />
      <circle cx="17" cy="8" r="2.2" fill="var(--brand-periwinkle)" />
    </svg>
  );
}

/**
 * Dual-node split mark for "A different perspective" counterpoints & preserved contradictions.
 */
export function SplitPerspectiveMark() {
  return (
    <svg width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true">
      <circle cx="4" cy="6" r="2.5" fill="var(--brand-forest)" />
      <circle cx="14" cy="6" r="2.5" stroke="var(--brand-coral)" strokeWidth="1.5" />
    </svg>
  );
}

/**
 * Organic dashed vertical Thought Trail connector spine.
 */
export function ThoughtTrailSpine({ height = 160 }: { height?: number }) {
  return (
    <svg
      className="thought-trail-spine"
      viewBox={`0 0 16 ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d={`M8 0 C12 ${Math.round(height * 0.28)}, 4 ${Math.round(height * 0.65)}, 8 ${height}`}
        stroke="var(--border-hairline)"
        strokeWidth="2"
        strokeDasharray="4 4"
        fill="none"
      />
    </svg>
  );
}
