import type { Book, BookChapter, InlineNote } from '../types/mempa';

export type SharedReadPayload = {
  v: 1;
  title: string;
  author: string;
  category: string;
  sourceUrl?: string;
  sourceKind: Book['sourceKind'];
  language: Book['language'];
  chapterTitle: string;
  blocks: Array<{ id: string; type: 'heading' | 'paragraph' | 'quote' | 'list-item'; text: string }>;
  highlights: string[];
  notes: Array<{ blockId: string; author: string; text: string; createdAt: string }>;
};

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Builds a compact, self-contained shareable Discuss Mode URL for a Mempa book/article.
 * Caps blocks/notes so the URL stays cleanly under browser limits.
 */
export function buildShareDiscussUrl(book: Book, activeChapter: BookChapter): string {
  const shareableBlocks = activeChapter.blocks
    .filter((b) => b.type === 'heading' || b.type === 'paragraph' || b.type === 'quote' || b.type === 'list-item')
    .slice(0, 12)
    .map((b) => ({
      id: b.id,
      type: b.type as 'heading' | 'paragraph' | 'quote' | 'list-item',
      text: b.text.slice(0, 520),
    }));

  const blockIdSet = new Set(shareableBlocks.map((b) => b.id));
  const shareableNotes = book.notes
    .filter((n) => !n.deleted && blockIdSet.has(n.blockId))
    .slice(0, 10)
    .map((n) => ({
      blockId: n.blockId,
      author: n.author,
      text: n.text.slice(0, 260),
      createdAt: n.createdAt,
    }));

  const payload: SharedReadPayload = {
    v: 1,
    title: book.title.slice(0, 120),
    author: book.author.slice(0, 80),
    category: book.category.slice(0, 40),
    ...(book.sourceUrl ? { sourceUrl: book.sourceUrl } : {}),
    sourceKind: book.sourceKind,
    language: book.language,
    chapterTitle: activeChapter.title.slice(0, 100),
    blocks: shareableBlocks,
    highlights: book.highlights.slice(0, 6).map((h) => h.slice(0, 240)),
    notes: shareableNotes,
  };

  const encoded = toBase64Url(JSON.stringify(payload));
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  return `${base}?share=${encoded}`;
}

export function decodeSharedReadParam(encoded: string): Book | null {
  try {
    const raw = fromBase64Url(encoded);
    const parsed = JSON.parse(raw) as SharedReadPayload;
    if (!parsed || parsed.v !== 1 || !parsed.title || !Array.isArray(parsed.blocks) || parsed.blocks.length === 0) {
      return null;
    }
    const chId = `shared-ch-${Date.now()}`;
    const blocks = parsed.blocks.map((b, idx) => ({
      id: b.id || `sh-b-${idx + 1}`,
      type: b.type || 'paragraph',
      text: String(b.text || ''),
    }));
    const notes: InlineNote[] = (parsed.notes || []).map((n, idx) => ({
      id: `sh-note-${Date.now()}-${idx}`,
      blockId: n.blockId,
      author: n.author || 'Friend',
      text: n.text,
      createdAt: n.createdAt || new Date().toISOString(),
      source: 'reader',
    }));

    return {
      id: `book-shared-${Date.now()}`,
      title: parsed.title,
      author: parsed.author || 'Shared Read',
      chapterTitle: parsed.chapterTitle || 'Shared Excerpt',
      category: parsed.category || 'Shared Discussion',
      language: parsed.language || 'en-IN',
      sourceLanguage: parsed.language || 'en-IN',
      languageLabel: parsed.sourceKind === 'web-article' ? 'Shared · Web' : 'Shared Read',
      coverTone: 'forest',
      coverQuote: blocks.find((b) => b.type === 'paragraph' || b.type === 'quote')?.text || parsed.title,
      sourceKind: parsed.sourceKind || 'web-article',
      format: parsed.sourceKind === 'web-article' ? 'web_article' : 'digital_book',
      sourceUrl: parsed.sourceUrl,
      tags: ['shared-discussion'],
      progressPct: 0,
      minutesLeft: Math.max(2, Math.round(blocks.length * 0.8)),
      retentionPct: null,
      nextReviewDays: 2,
      dueForRecall: false,
      readingMode: 'reflect',
      curiosityHook: `Join the discussion on “${parsed.title}” — what stood out most to you?`,
      reminderTime: '20:30',
      keyterms: [],
      activeChapterId: chId,
      chapters: [
        {
          id: chId,
          title: parsed.chapterTitle || 'Shared Excerpt',
          minutes: Math.max(2, Math.round(blocks.length * 0.8)),
          completed: false,
          blocks,
        },
      ],
      blocks,
      highlights: parsed.highlights || [],
      notes,
    };
  } catch {
    return null;
  }
}

export function formatShareSummaryText(book: Book, activeChapter: BookChapter, shareUrl: string): string {
  const lines: string[] = [
    `📖 ${book.title} — ${book.author}`,
    `Section: ${activeChapter.title}`,
  ];
  if (book.highlights.length > 0) {
    lines.push('', 'Highlights:');
    book.highlights.slice(0, 4).forEach((h) => lines.push(`• “${h}”`));
  }
  const activeNotes = book.notes.filter((n) => !n.deleted && n.blockId !== 'reflection-journal');
  if (activeNotes.length > 0) {
    lines.push('', 'Discussion notes:');
    activeNotes.slice(0, 4).forEach((n) => lines.push(`💬 ${n.author}: ${n.text}`));
  }
  lines.push('', `Read & discuss together on Mempa: ${shareUrl}`);
  return lines.join('\n');
}
