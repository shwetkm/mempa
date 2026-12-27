import type { ReactNode } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import type { HighlightColor } from '../types/mempa';

export const HIGHLIGHT_PALETTE: Record<
  HighlightColor,
  { label: string; bg: string; underline: string; dot: string; ink: string }
> = {
  amber: {
    label: 'Key Idea (Amber)',
    bg: '#f9e6a2',
    underline: 'rgba(217, 130, 43, 0.72)',
    dot: '#e3a73b',
    ink: '#1c221f',
  },
  sage: {
    label: 'Apply (Sage)',
    bg: '#cdebd9',
    underline: 'rgba(23, 107, 83, 0.68)',
    dot: '#2b8a6b',
    ink: '#132920',
  },
  rose: {
    label: 'Question (Rose)',
    bg: '#fbd7d2',
    underline: 'rgba(201, 84, 67, 0.68)',
    dot: '#d46353',
    ink: '#2d1614',
  },
  sky: {
    label: 'Quote (Sky)',
    bg: '#d5e4fa',
    underline: 'rgba(56, 85, 140, 0.68)',
    dot: '#4d73b8',
    ink: '#162135',
  },
};

function renderLatex(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return latex;
  }
}

export function MathBlock({ latex, fallback }: { latex?: string; fallback: string }) {
  const html = renderLatex(latex || fallback, true);
  return (
    <div
      className="reader-math-block"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

type StyledChunk = {
  text: string;
  kind: 'plain' | 'bold' | 'italic';
};

function parseInlineEmphasisChunks(segment: string): StyledChunk[] {
  if (!segment.includes('*')) return [{ text: segment, kind: 'plain' }];
  const chunks: StyledChunk[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*\n]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(segment)) !== null) {
    if (m.index > last) chunks.push({ text: segment.slice(last, m.index), kind: 'plain' });
    if (m[1]) {
      chunks.push({ text: m[1], kind: 'bold' });
    } else if (m[2]) {
      chunks.push({ text: m[2], kind: 'italic' });
    }
    last = re.lastIndex;
  }
  if (last < segment.length) chunks.push({ text: segment.slice(last), kind: 'plain' });
  return chunks;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wrapChunk(chunk: StyledChunk, text: string, key: string): ReactNode {
  if (chunk.kind === 'bold') return <strong key={key}>{text}</strong>;
  if (chunk.kind === 'italic') return <em key={key}>{text}</em>;
  return text;
}

function renderHighlightedPlain(
  segment: string,
  highlights: string[] | undefined,
  highlightColors: Record<string, HighlightColor> | undefined,
  onClickHighlight: ((phrase: string, rect: DOMRect) => void) | undefined,
  keyPrefix: string,
): ReactNode[] {
  const chunks = parseInlineEmphasisChunks(segment);
  if (!highlights || highlights.length === 0 || !segment) {
    return chunks.map((c, idx) => wrapChunk(c, c.text, `${keyPrefix}-c${idx}`));
  }

  // Build exact rendered text (matches window.getSelection().toString() 1:1)
  const renderedText = chunks.map((c) => c.text).join('');
  if (!renderedText) return [];

  const candidates = highlights
    .flatMap((original) =>
      original
        .split(/\r?\n+/)
        .map((line) => ({
          original,
          phrase: line.replace(/\s+/g, ' ').trim(),
        })),
    )
    .filter((c) => c.phrase.length >= 2)
    .sort((a, b) => b.phrase.length - a.phrase.length);

  if (candidates.length === 0) {
    return chunks.map((c, idx) => wrapChunk(c, c.text, `${keyPrefix}-c${idx}`));
  }

  type Span = { start: number; end: number; original: string; color: HighlightColor };
  const spans: Span[] = [];
  for (const cand of candidates) {
    // Split into word runs and punctuation runs so PDF-extracted spaces around punctuation
    // (e.g. "curious ." vs "curious.", "children —growing" vs "children—growing") still match cleanly!
    const parts = cand.phrase
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .match(/[A-Za-z0-9\u0900-\u0D7F]+|[^\sA-Za-z0-9\u0900-\u0D7F]/g);
    if (!parts || parts.length === 0) continue;
    let pattern = '';
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      const escaped =
        part === "'"
          ? "['‘’]"
          : part === '"'
            ? '["“”]'
            : part === '-' || part === '—' || part === '–'
              ? '[-–—]'
              : escapeRegExp(part);
      if (i > 0) {
        const prevIsWord = /[A-Za-z0-9\u0900-\u0D7F]/.test(parts[i - 1]);
        const curIsWord = /[A-Za-z0-9\u0900-\u0D7F]/.test(part);
        pattern += prevIsWord && curIsWord ? '\\s+' : '\\s*';
      }
      pattern += escaped;
    }
    let re: RegExp;
    try {
      re = new RegExp(pattern, 'gi');
    } catch {
      continue;
    }
    const color: HighlightColor = highlightColors?.[cand.original] || 'amber';
    let m: RegExpExecArray | null;
    while ((m = re.exec(renderedText)) !== null) {
      if (m[0].length === 0) break;
      const start = m.index;
      const end = start + m[0].length;
      const overlaps = spans.some((s) => start < s.end && end > s.start);
      if (!overlaps) spans.push({ start, end, original: cand.original, color });
    }
  }

  if (spans.length === 0) {
    return chunks.map((c, idx) => wrapChunk(c, c.text, `${keyPrefix}-c${idx}`));
  }
  spans.sort((a, b) => a.start - b.start);

  const out: ReactNode[] = [];
  let offset = 0;
  let spanIdx = 0;
  let nodeSeq = 0;

  for (const chunk of chunks) {
    const chunkStart = offset;
    const chunkEnd = offset + chunk.text.length;
    let pos = chunkStart;

    while (pos < chunkEnd) {
      while (spanIdx < spans.length && spans[spanIdx].end <= pos) {
        spanIdx += 1;
      }
      const activeSpan = spans[spanIdx];
      if (!activeSpan || activeSpan.start >= chunkEnd) {
        const slice = chunk.text.slice(pos - chunkStart);
        out.push(wrapChunk(chunk, slice, `${keyPrefix}-n${++nodeSeq}`));
        pos = chunkEnd;
      } else if (pos < activeSpan.start) {
        const endPos = Math.min(activeSpan.start, chunkEnd);
        const slice = chunk.text.slice(pos - chunkStart, endPos - chunkStart);
        out.push(wrapChunk(chunk, slice, `${keyPrefix}-n${++nodeSeq}`));
        pos = endPos;
      } else {
        const endPos = Math.min(activeSpan.end, chunkEnd);
        const slice = chunk.text.slice(pos - chunkStart, endPos - chunkStart);
        const pal = HIGHLIGHT_PALETTE[activeSpan.color] || HIGHLIGHT_PALETTE.amber;
        const matchedOriginal = activeSpan.original;
        out.push(
          <mark
            key={`${keyPrefix}-hl${++nodeSeq}`}
            className={`reader-inline-mark hl-${activeSpan.color}`}
            title="Click to change highlight color or remove"
            onClick={
              onClickHighlight
                ? (e) => {
                    const sel = window.getSelection();
                    if (sel && !sel.isCollapsed && sel.toString().trim().length >= 2) return;
                    e.stopPropagation();
                    onClickHighlight(matchedOriginal, e.currentTarget.getBoundingClientRect());
                  }
                : undefined
            }
            style={{
              backgroundColor: pal.bg,
              color: pal.ink,
              padding: '0.05em 0.16em',
              borderRadius: '4px',
              borderBottom: `2px solid ${pal.underline}`,
              cursor: onClickHighlight ? 'pointer' : undefined,
            }}
          >
            {wrapChunk(chunk, slice, `${keyPrefix}-m${nodeSeq}`)}
          </mark>,
        );
        pos = endPos;
      }
    }

    offset = chunkEnd;
  }

  return out;
}

export function RichMathText({
  text,
  highlights,
  highlightColors,
  onClickHighlight,
}: {
  text: string;
  highlights?: string[];
  highlightColors?: Record<string, HighlightColor>;
  onClickHighlight?: (phrase: string, rect: DOMRect) => void;
}) {
  if (!text.includes('\\(') && !text.includes('$$')) {
    return (
      <>
        {renderHighlightedPlain(text, highlights, highlightColors, onClickHighlight, 't')}
      </>
    );
  }
  const parts: Array<{ kind: 'text' | 'math'; value: string }> = [];
  const re = /\\\(([\s\S]+?)\\\)|\$\$([\s\S]+?)\$\$/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ kind: 'text', value: text.slice(last, m.index) });
    parts.push({ kind: 'math', value: (m[1] || m[2] || '').trim() });
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ kind: 'text', value: text.slice(last) });

  return (
    <>
      {parts.map((p, i) =>
        p.kind === 'math' ? (
          <span key={i} dangerouslySetInnerHTML={{ __html: renderLatex(p.value, false) }} />
        ) : (
          <span key={i}>
            {renderHighlightedPlain(p.value, highlights, highlightColors, onClickHighlight, `s${i}`)}
          </span>
        ),
      )}
    </>
  );
}
