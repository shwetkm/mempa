import { unzipSync, strFromU8 } from 'fflate';
import type { Book, BookChapter, InlineNote, ReaderBlock } from '../types/mempa';

const COVER_TONES: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

function decodeEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, '’')
    .replace(/&rdquo;|&ldquo;/gi, '”')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractKeyterms(title: string, blocks: ReaderBlock[]): string[] {
  const stop = new Set([
    'chapter', 'about', 'their', 'which', 'there', 'where', 'these', 'those',
    'being', 'would', 'could', 'should', 'through', 'because', 'people', 'other',
  ]);
  const text = `${title} ${blocks.map((b) => b.text).join(' ')}`;
  const freq = new Map<string, number>();
  for (const word of text.match(/[A-Za-z\u0900-\u097F]{5,}/g) || []) {
    const norm = word.toLowerCase();
    if (stop.has(norm)) continue;
    freq.set(word, (freq.get(word) || 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([w]) => w);
}

/**
 * Parses Amazon Kindle `My Clippings.txt` (USB export) AND Kindle App Notebook `.html` / `.csv`
 * into ready-to-read Mempa Book objects complete with highlights and reader notes.
 */
export function parseKindleExport(rawText: string, filename: string, existingCount = 0): Book[] {
  const lower = filename.toLowerCase();

  // 1. Kindle App Notebook HTML Export
  if (lower.endsWith('.html') || lower.endsWith('.htm') || /<div[^>]+class=["']bookTitle["']/i.test(rawText)) {
    const doc = new DOMParser().parseFromString(rawText, 'text/html');
    const title = doc.querySelector('.bookTitle')?.textContent?.trim() || filename.replace(/\.[^.]+$/, '');
    const author = doc.querySelector('.authors')?.textContent?.trim() || 'Kindle Library';
    const blocks: ReaderBlock[] = [];
    const highlights: string[] = [];
    const notes: InlineNote[] = [];
    let idx = 0;

    const nodes = doc.querySelectorAll('.sectionHeading, .noteHeading, .noteText');
    let lastKind: 'highlight' | 'note' = 'highlight';
    nodes.forEach((el) => {
      const txt = el.textContent?.replace(/\s+/g, ' ').trim() || '';
      if (!txt) return;
      if (el.classList.contains('sectionHeading')) {
        blocks.push({ id: `knd-b-${++idx}`, type: 'heading', level: 2, text: txt });
      } else if (el.classList.contains('noteHeading')) {
        lastKind = /note/i.test(txt) ? 'note' : 'highlight';
      } else if (el.classList.contains('noteText')) {
        if (lastKind === 'note') {
          notes.push({
            id: `knd-n-${++idx}`,
            blockId: blocks[blocks.length - 1]?.id || 'knd-b-1',
            author: 'Kindle Note',
            text: txt,
            createdAt: 'Imported from Kindle',
            source: 'reader',
          });
        } else {
          blocks.push({ id: `knd-b-${++idx}`, type: 'quote', text: txt });
          highlights.push(txt);
        }
      }
    });

    if (blocks.length === 0) return [];
    const chId = `knd-ch-${Date.now()}`;
    return [
      {
        id: `book-kindle-${Date.now()}`,
        title,
        author,
        chapterTitle: `Kindle Highlights (${highlights.length})`,
        category: 'Kindle Library',
        language: 'en-IN',
        languageLabel: 'Kindle',
        coverTone: COVER_TONES[existingCount % COVER_TONES.length],
        coverQuote: highlights[0] || blocks[0].text,
        sourceKind: 'book',
        progressPct: 0,
        minutesLeft: Math.max(3, Math.round(blocks.length * 0.8)),
        retentionPct: null,
        nextReviewDays: 1,
        dueForRecall: false,
        curiosityHook: `You saved ${highlights.length} passages in “${title}” on Kindle — which one still changes how you think?`,
        reminderTime: '20:30',
        keyterms: extractKeyterms(title, blocks),
        activeChapterId: chId,
        chapters: [{ id: chId, title: `Kindle Notebook (${highlights.length} highlights)`, minutes: Math.max(3, Math.round(blocks.length * 0.8)), completed: false, blocks }],
        blocks,
        highlights,
        notes,
      },
    ];
  }

  // 2. Kindle CSV Export
  if (lower.endsWith('.csv')) {
    const lines = rawText.split(/\r?\n/).filter((l) => l.trim());
    const blocks: ReaderBlock[] = [];
    const highlights: string[] = [];
    let title = filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    let author = 'Kindle Library';
    for (let i = 0; i < lines.length; i += 1) {
      const cols = parseCsvRow(lines[i]);
      if (i === 0 && /annotation|type|highlight|book/i.test(lines[i])) continue;
      if (cols.length >= 2 && /your kindle notes for/i.test(cols[0])) {
        title = cols[1] || title;
        continue;
      }
      if (cols.length >= 2 && /^by\s+/i.test(cols[0])) {
        author = cols[0].replace(/^by\s+/i, '').trim() || author;
        continue;
      }
      const text = cols[cols.length - 1]?.trim();
      if (text && text.length >= 18) {
        blocks.push({ id: `kcsv-b-${blocks.length + 1}`, type: 'quote', text });
        highlights.push(text);
      }
    }
    if (blocks.length === 0) return [];
    const chId = `kcsv-ch-${Date.now()}`;
    return [
      {
        id: `book-kcsv-${Date.now()}`,
        title,
        author,
        chapterTitle: `Kindle Highlights (${highlights.length})`,
        category: 'Kindle Library',
        language: 'en-IN',
        languageLabel: 'Kindle',
        coverTone: COVER_TONES[existingCount % COVER_TONES.length],
        coverQuote: highlights[0],
        sourceKind: 'book',
        progressPct: 0,
        minutesLeft: Math.max(3, Math.round(blocks.length * 0.8)),
        retentionPct: null,
        nextReviewDays: 1,
        dueForRecall: false,
        curiosityHook: `Revisit your ${highlights.length} Kindle highlights from “${title}” and test your recall.`,
        reminderTime: '20:30',
        keyterms: extractKeyterms(title, blocks),
        activeChapterId: chId,
        chapters: [{ id: chId, title: `Kindle Highlights (${highlights.length})`, minutes: 5, completed: false, blocks }],
        blocks,
        highlights,
        notes: [],
      },
    ];
  }

  // 3. Classic Kindle `My Clippings.txt` (separated by ==========)
  const entries = rawText.split(/={5,}/).map((e) => e.trim()).filter(Boolean);
  const grouped = new Map<
    string,
    { title: string; author: string; highlights: string[]; notes: string[] }
  >();

  for (const entry of entries) {
    const lines = entry.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 3) continue;
    const header = lines[0].replace(/^\uFEFF/, '');
    const meta = lines[1];
    const body = lines.slice(2).join(' ').trim();
    if (!body) continue;

    const authorMatch = header.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
    const title = (authorMatch ? authorMatch[1] : header).trim();
    const author = (authorMatch ? authorMatch[2] : 'Kindle Library').trim();
    const key = title.toLowerCase();

    if (!grouped.has(key)) {
      grouped.set(key, { title, author, highlights: [], notes: [] });
    }
    const bucket = grouped.get(key)!;
    if (/your note/i.test(meta)) {
      bucket.notes.push(body);
    } else if (!bucket.highlights.includes(body)) {
      bucket.highlights.push(body);
    }
  }

  const books: Book[] = [];
  let offset = existingCount;
  for (const [, item] of grouped) {
    if (item.highlights.length === 0 && item.notes.length === 0) continue;
    const blocks: ReaderBlock[] = [
      { id: `clip-h-${offset}`, type: 'heading', level: 2, text: `Kindle Highlights from ${item.title}` },
      ...item.highlights.map((h, i) => ({
        id: `clip-b-${offset}-${i + 1}`,
        type: 'quote' as const,
        text: h,
      })),
    ];
    const notes: InlineNote[] = item.notes.map((n, i) => ({
      id: `clip-n-${offset}-${i + 1}`,
      blockId: blocks[Math.min(blocks.length - 1, i + 1)]?.id || blocks[0].id,
      author: 'Kindle Note',
      text: n,
      createdAt: 'From My Clippings.txt',
      source: 'reader',
    }));
    const chId = `clip-ch-${Date.now()}-${offset}`;
    books.push({
      id: `book-clip-${Date.now()}-${offset}`,
      title: item.title,
      author: item.author,
      chapterTitle: `${item.highlights.length} Kindle Highlights`,
      category: 'Kindle Library',
      language: /[\u0900-\u097F]/.test(item.highlights.join(' ')) ? 'hi-IN' : 'en-IN',
      languageLabel: 'Kindle',
      coverTone: COVER_TONES[offset % COVER_TONES.length],
      coverQuote: item.highlights[0] || item.notes[0] || item.title,
      sourceKind: 'book',
      progressPct: 0,
      minutesLeft: Math.max(3, Math.round(item.highlights.length * 0.8)),
      retentionPct: null,
      nextReviewDays: 1,
      dueForRecall: false,
      curiosityHook: `You underlined ${item.highlights.length} passages in “${item.title}” — how much still sticks today?`,
      reminderTime: '20:30',
      keyterms: extractKeyterms(item.title, blocks),
      activeChapterId: chId,
      chapters: [{ id: chId, title: `Kindle Clippings (${item.highlights.length})`, minutes: 5, completed: false, blocks }],
      blocks,
      highlights: item.highlights,
      notes,
    });
    offset += 1;
  }

  return books;
}

/**
 * Parses a real `.epub` eBook file entirely in the browser into a multi-chapter Mempa Book.
 */
export async function parseEpubFile(file: File, existingCount = 0): Promise<Book> {
  const arrayBuffer = await file.arrayBuffer();
  const entries = unzipSync(new Uint8Array(arrayBuffer));
  const filenames = Object.keys(entries);

  // Locate OPF metadata/spine file
  let opfPath = '';
  const containerFile = entries['META-INF/container.xml'];
  if (containerFile) {
    const xml = strFromU8(containerFile);
    const m = xml.match(/full-path=["']([^"']+)["']/i);
    if (m?.[1]) opfPath = m[1];
  }
  if (!opfPath) {
    opfPath = filenames.find((f) => f.toLowerCase().endsWith('.opf')) || '';
  }

  let title = file.name.replace(/\.epub$/i, '').replace(/[-_]+/g, ' ');
  let author = 'EPUB Library';
  const chapterPaths: string[] = [];

  if (opfPath && entries[opfPath]) {
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const opfXml = strFromU8(entries[opfPath]);
    const tMatch = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
    const aMatch = opfXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
    if (tMatch?.[1]) title = decodeEntities(tMatch[1]);
    if (aMatch?.[1]) author = decodeEntities(aMatch[1]);

    const manifest = new Map<string, string>();
    const itemRe = /<item\s+[^>]*>/gi;
    let im;
    while ((im = itemRe.exec(opfXml)) !== null) {
      const tag = im[0];
      const id = tag.match(/id=["']([^"']+)["']/i)?.[1];
      const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
      const media = tag.match(/media-type=["']([^"']+)["']/i)?.[1] || '';
      if (id && href && /html|xml/i.test(media)) {
        manifest.set(id, decodeURIComponent(opfDir + href));
      }
    }

    const spineRe = /<itemref\s+[^>]*idref=["']([^"']+)["'][^>]*>/gi;
    let sm;
    while ((sm = spineRe.exec(opfXml)) !== null) {
      const target = manifest.get(sm[1]);
      if (target && entries[target]) chapterPaths.push(target);
    }
  }

  if (chapterPaths.length === 0) {
    chapterPaths.push(
      ...filenames
        .filter((f) => /\.(xhtml|html|htm)$/i.test(f) && !/toc|nav|cover/i.test(f))
        .sort(),
    );
  }

  const chapters: BookChapter[] = [];
  for (let i = 0; i < Math.min(chapterPaths.length, 24); i += 1) {
    const rawHtml = strFromU8(entries[chapterPaths[i]]);
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
    const blocks: ReaderBlock[] = [];
    let bIdx = 0;
    let chHeading = '';

    doc.body?.querySelectorAll('h1, h2, h3, p, blockquote, li').forEach((el) => {
      if (blocks.length >= 60) return;
      const text = el.textContent?.replace(/\s+/g, ' ').trim() || '';
      const tag = el.tagName.toLowerCase();
      if (text.length < (tag.startsWith('h') ? 3 : 24)) return;
      bIdx += 1;
      if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
        if (!chHeading) chHeading = text;
        blocks.push({ id: `ep-${i}-${bIdx}`, type: 'heading', level: 2, text });
      } else if (tag === 'blockquote') {
        blocks.push({ id: `ep-${i}-${bIdx}`, type: 'quote', text });
      } else {
        blocks.push({ id: `ep-${i}-${bIdx}`, type: 'paragraph', text });
      }
    });

    if (blocks.length === 0) continue;
    const words = blocks.reduce((s, b) => s + b.text.split(/\s+/).length, 0);
    chapters.push({
      id: `ep-ch-${Date.now()}-${chapters.length + 1}`,
      title: chHeading || `Chapter ${chapters.length + 1}`,
      minutes: Math.max(2, Math.round(words / 180)),
      completed: false,
      blocks,
    });
  }

  if (chapters.length === 0) {
    throw new Error('This EPUB appears to be DRM-protected or contains only images.');
  }

  const firstCh = chapters[0];
  const sampleText = firstCh.blocks.map((b) => b.text).join(' ');
  const isHindi = /[\u0900-\u097F]/.test(sampleText);

  return {
    id: `book-epub-${Date.now()}`,
    title,
    author,
    chapterTitle: firstCh.title,
    category: 'EPUB Book',
    language: isHindi ? 'hi-IN' : 'en-IN',
    languageLabel: isHindi ? 'Hindi · EPUB' : 'EPUB',
    coverTone: COVER_TONES[existingCount % COVER_TONES.length],
    coverQuote: firstCh.blocks.find((b) => b.type !== 'heading')?.text || title,
    sourceKind: 'book',
    progressPct: 0,
    minutesLeft: chapters.reduce((s, c) => s + c.minutes, 0),
    retentionPct: null,
    nextReviewDays: 1,
    dueForRecall: false,
    curiosityHook: `Ready to dive into “${title}”? Start with ${firstCh.title} and lock in the main idea.`,
    reminderTime: '20:30',
    keyterms: extractKeyterms(title, firstCh.blocks),
    activeChapterId: firstCh.id,
    chapters,
    blocks: firstCh.blocks,
    highlights: [],
    notes: [],
  };
}

/**
 * Parses a Goodreads `goodreads_library_export.csv` into Mempa shelf entries
 * (preserving Currently Reading and Read shelves so users bring their real reading life over).
 */
export function parseGoodreadsCsv(csvText: string, existingCount = 0): Book[] {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const header = parseCsvRow(lines[0]).map((h) => h.toLowerCase());
  const titleIdx = header.findIndex((h) => h === 'title');
  const authorIdx = header.findIndex((h) => h === 'author');
  const shelfIdx = header.findIndex((h) => h.includes('exclusive shelf') || h === 'bookshelves');
  const reviewIdx = header.findIndex((h) => h.includes('my review'));
  const pagesIdx = header.findIndex((h) => h === 'number of pages');
  if (titleIdx === -1) return [];

  const books: Book[] = [];
  let idx = existingCount;
  for (let i = 1; i < lines.length && books.length < 300; i += 1) {
    const row = parseCsvRow(lines[i]);
    const title = row[titleIdx]?.trim();
    if (!title) continue;
    const author = row[authorIdx]?.trim() || 'Goodreads';
    const shelf = (row[shelfIdx] || '').toLowerCase();
    const review = row[reviewIdx]?.trim() || '';
    const isFinished = shelf.includes('read') && !shelf.includes('to-read') && !shelf.includes('currently');
    const totalPages = Number(row[pagesIdx]) || 280;
    const progressPct = isFinished ? 100 : shelf.includes('currently') ? 35 : 0;
    const chId = `gr-ch-${Date.now()}-${idx}`;
    const blocks: ReaderBlock[] = [
      { id: `gr-b-${idx}-1`, type: 'heading', level: 2, text: title },
      {
        id: `gr-b-${idx}-2`,
        type: 'paragraph',
        text:
          review ||
          `Imported from your Goodreads shelf (${shelf || 'reading list'}). Add chapters by scanning book pages, uploading a PDF, or pasting your favorite passages.`,
      },
    ];
    books.push({
      id: `book-gr-${Date.now()}-${idx}`,
      title,
      author,
      chapterTitle: isFinished ? 'Finished · Goodreads Import' : 'Imported from Goodreads',
      category: 'Goodreads Shelf',
      language: 'en-IN',
      languageLabel: 'Goodreads',
      coverTone: COVER_TONES[idx % COVER_TONES.length],
      coverQuote: review || `${title} by ${author}`,
      sourceKind: 'book',
      // Goodreads gives the name and length, not the text, so these are read on paper.
      format: 'physical_book',
      totalPages,
      currentPage: Math.round((totalPages * progressPct) / 100),
      progressPct,
      finished: isFinished,
      minutesLeft: Math.round(totalPages * (1 - progressPct / 100) * 1.5),
      retentionPct: null,
      nextReviewDays: 1,
      dueForRecall: false,
      curiosityHook: `What made you add “${title}” to your reading list—and what idea do you want to keep from it?`,
      reminderTime: '20:30',
      keyterms: extractKeyterms(title, blocks),
      activeChapterId: chId,
      chapters: [{ id: chId, title: 'Reading Notes & Chapters', minutes: 5, completed: isFinished, blocks }],
      blocks,
      highlights: review ? [review] : [],
      notes: [],
    });
    idx += 1;
  }
  return books;
}

export const SAMPLE_KINDLE_CLIPPINGS = `Atomic Habits (James Clear)
- Your Highlight on page 27 | Location 412-415 | Added on Tuesday, December 15, 2026 9:14:22 PM

You do not rise to the level of your goals. You fall to the level of your systems.
==========
Atomic Habits (James Clear)
- Your Highlight on page 44 | Location 678-680 | Added on Wednesday, December 16, 2026 8:40:10 PM

Every action you take is a vote for the type of person you wish to become.
==========
Atomic Habits (James Clear)
- Your Note on page 44 | Location 680 | Added on Wednesday, December 16, 2026 8:41:05 PM

Reading 10 minutes every evening is a vote for being a reader, even on hectic days.
==========`;

function parseCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}
