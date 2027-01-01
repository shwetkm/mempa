import type { ReaderBlock } from '../types/mempa';

/** One run of text, as pdf.js gives it */
export type PdfRun = { str: string; transform: number[]; width: number };
export type PdfPage = { page: number; width: number; height: number; runs: PdfRun[] };
type Line = { text: string; x: number; end: number; y: number; size: number; left: number; right: number };
export type PageLines = { page: number; height: number; lines: Line[]; /** Letters the PDF draws but does not name, so they cannot be read */ lost: number };

const LIST = /^(?:[•●○▪■◦–-]\s|\(?[a-zA-Z0-9]{1,3}[.)]\s|(?:Q|Que|Ans|प्र)\.?\s?\d*[.):]\s)/;
const LIGATURES: Record<string, string> = { ﬀ: 'ff', ﬁ: 'fi', ﬂ: 'fl', ﬃ: 'ffi', ﬄ: 'ffl', ﬅ: 'st', ﬆ: 'st' };
const clean = (s: string) =>
  s.replace(/[\uFB00-\uFB06]/g, (c) => LIGATURES[c]).replace(/[\u0000-\u001F\u00AD\u200B\uFEFF\uE000-\uF8FF]/g, ' ').replace(/\s+/g, ' ').trim();

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] || 0;

/** Where the gap between two columns is, if the page has two. Cells of a table are too short to count. */
function findGutter(segments: Line[], width: number): number | null {
  let best: { x: number; crossing: number } | null = null;
  for (let x = width * 0.35; x <= width * 0.65; x += width * 0.01) {
    const left = segments.filter((s) => s.end <= x);
    const right = segments.filter((s) => s.x >= x);
    const crossing = segments.length - left.length - right.length;
    if (left.length < 5 || right.length < 5 || crossing > segments.length * 0.25) continue;
    if (middle(left.map((s) => s.text.length)) < 18 || middle(right.map((s) => s.text.length)) < 18) continue;
    if (!best || crossing < best.crossing) best = { x, crossing };
  }
  return best && best.x;
}

/** The lines of a page in the order a person reads them: down the left column, then the right. */
export function linesOf({ page, width, height, runs }: PdfPage): PageLines {
  const pieces = runs
    // Slanted text is a watermark.
    .filter((r) => r.str.trim() && Math.abs(r.transform[1]) < Math.abs(r.transform[0]) * 0.1)
    .map((r) => ({ str: r.str, x: r.transform[4], y: r.transform[5], end: r.transform[4] + r.width, size: Math.hypot(r.transform[2], r.transform[3]) || 10 }))
    .sort((a, b) => b.y - a.y);
  const rows: Array<typeof pieces> = [];
  for (const p of pieces) {
    const row = rows.at(-1);
    // Small raised or lowered text, as in H₂O, belongs to the line it touches.
    if (row && row[0].y - p.y < Math.max(row[0].size, p.size) * 0.45) row.push(p);
    else rows.push([p]);
  }
  const segments: Line[] = [];
  for (const row of rows) {
    let open: Line | null = null;
    for (const p of row.sort((a, b) => a.x - b.x)) {
      const gap = open ? p.x - open.end : 0;
      // The same words printed twice, a little apart, to look bold
      if (open && p.end <= open.end + 1 && p.x < open.end - p.size * 0.5 && open.text.endsWith(p.str.trim())) continue;
      if (open && gap < Math.max(open.size, p.size) * 1.6) {
        open.text += (gap > p.size * 0.17 || /^\s/.test(p.str)) && !/\s$/.test(open.text) ? ` ${p.str.trimStart()}` : p.str;
        open.end = Math.max(open.end, p.end);
        if (p.size > open.size) [open.size, open.y] = [p.size, p.y];
      } else {
        open = { text: p.str, x: p.x, end: p.end, y: p.y, size: p.size, left: 0, right: width };
        segments.push(open);
      }
    }
  }
  const gutter = findGutter(segments, width);
  const ordered: Line[] = [];
  const addColumn = (list: Line[]) => {
    // What is left of a row in one column is one line: a number and its text, or the cells of a table.
    const joined: Line[] = [];
    for (const s of list) {
      const last = joined.at(-1);
      if (last && Math.abs(last.y - s.y) < last.size * 0.45 && s.x >= last.end) {
        last.text = `${last.text.trimEnd()} ${s.text.trimStart()}`;
        last.end = s.end;
      } else joined.push({ ...s });
    }
    const left = Math.min(...joined.map((l) => l.x));
    const right = Math.max(...joined.map((l) => l.end));
    ordered.push(...joined.map((l) => ({ ...l, left, right })));
  };
  if (gutter === null) addColumn(segments);
  else {
    let [left, right]: Line[][] = [[], []];
    const flush = () => {
      if (left.length) addColumn(left);
      if (right.length) addColumn(right);
      [left, right] = [[], []];
    };
    for (const s of segments) {
      if (s.end <= gutter) left.push(s);
      else if (s.x >= gutter) right.push(s);
      else {
        flush();
        ordered.push({ ...s, left: s.x, right: s.end });
      }
    }
    flush();
  }
  const lost = runs.reduce((sum, r) => sum + (r.str.match(/[\u0000\uFFFD\uE000-\uF8FF]/g)?.length || 0), 0);
  return { page, height, lost, lines: ordered.map((l) => ({ ...l, text: clean(l.text) })).filter((l) => l.text) };
}

const inMargin = (l: Line, height: number) => l.y > height * 0.9 || l.y < height * 0.1;
const shape = (text: string) => text.replace(/\d+/g, '#').toLowerCase();
const isPageNumber = (text: string) => /^(?:page\s*)?[-–—|\s]*(?:\d{1,4}|[ivxlc]{1,6})(?:\s*(?:of|\/)\s*\d{1,4})?[-–—|\s]*$/i.test(text);

/** Paragraphs, headings and list items, without the page numbers and the lines repeated at the top or bottom of every page. */
export function blocksOf(pages: PageLines[]): ReaderBlock[] {
  const repeats = new Map<string, number>();
  for (const p of pages) for (const key of new Set(p.lines.filter((l) => inMargin(l, p.height)).map((l) => shape(l.text)))) repeats.set(key, (repeats.get(key) || 0) + 1);
  const letters = new Map<number, number>();
  for (const p of pages) for (const l of p.lines) letters.set(Math.round(l.size * 2) / 2, (letters.get(Math.round(l.size * 2) / 2) || 0) + l.text.length);
  const bodySize = [...letters].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;

  const blocks: ReaderBlock[] = [];
  for (const p of pages) {
    const lines = p.lines.filter((l) => !inMargin(l, p.height) || (!isPageNumber(l.text) && (repeats.get(shape(l.text)) || 0) < 3));
    const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0 && g < bodySize * 3);
    const leading = middle(gaps) || bodySize * 1.3;
    let count = 0;
    let open: { type: ReaderBlock['type']; text: string; last: Line } | null = null;
    const close = () => {
      if (open) blocks.push({ id: count ? `pdf-p${p.page}.${count + 1}` : `pdf-p${p.page}`, type: open.type, text: open.text, ...(open.type === 'heading' ? { level: 2 } : {}) });
      if (open) count += 1;
      open = null;
    };
    for (const l of lines) {
      const type = l.size >= bodySize * 1.18 && l.text.length < 140 && /\p{L}/u.test(l.text) ? 'heading' : LIST.test(l.text) ? 'list-item' : 'paragraph';
      const prev = open?.last;
      const drop = prev ? prev.y - l.y : 0;
      const isNew =
        !open || !prev || type === 'list-item' || (type === 'heading') !== (open.type === 'heading') ||
        // The top of the next column carries on the sentence.
        (drop < 0 ? /[.?!।:]["”’)]?$/.test(open.text) : drop > leading * 1.45 + Math.max(0, l.size - bodySize)) ||
        (open.type === 'paragraph' && l.x - l.left > bodySize * 0.9 && prev.x - prev.left < bodySize * 0.5) ||
        (open.type !== 'heading' && /[.?!।:]["”’)]?$/.test(open.text) && prev.end < prev.left + (prev.right - prev.left) * 0.8);
      if (isNew) {
        close();
        open = { type, text: l.text, last: l };
      } else if (open) {
        open.text = /\p{Ll}-$/u.test(open.text) && /^\p{Ll}/u.test(l.text) ? open.text.slice(0, -1) + l.text : `${open.text} ${l.text}`;
        open.last = l;
      }
    }
    close();
  }
  return blocks;
}

export type PdfTextKind = 'text' | 'scan' | 'garbled';

/**
 * Whether the words can be used. Scans hold pictures of pages. Old Hindi fonts such as Kruti Dev store English letters
 * that only look like Hindi on the page, so "भारत" comes out as "Hkkjr".
 */
export function kindOfText(pages: PageLines[]): PdfTextKind {
  const texts = pages.map((p) => p.lines.map((l) => l.text).join(' '));
  const isEmpty = (t: string) => t.replace(/[^\p{L}]/gu, '').length < 30;
  if (texts.filter(isEmpty).length > texts.length * 0.7) return 'scan';
  const words = texts.join(' ').match(/[A-Za-z;'[\]{}]{3,}/g) || [];
  const odd = words.filter((w) => !/[aeiouy]/i.test(w) || /[a-z][;[\]{}][a-z]/i.test(w) || /kk|[bcdfghjklmnpqrstvwxz]{5}/i.test(w)).length;
  const foreign = (texts.join('').match(/[\u0900-\u0DFF]/g) || []).length;
  const all = texts.join('').length;
  const lost = pages.reduce((sum, p) => sum + p.lost, 0);
  return lost > all * 0.04 || (words.length >= 30 && foreign < all * 0.1 && odd > words.length * 0.35) ? 'garbled' : 'text';
}

/** Stands in for pages Mempa cannot read. Short, so it is never mistaken for text to check an answer against. */
export const UNREADABLE: Record<Exclude<PdfTextKind, 'text'>, string> = {
  scan: 'These pages are pictures. Mempa cannot read the words yet.',
  garbled: 'Mempa cannot read the font in this PDF.',
};
