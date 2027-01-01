import { chaptersByPages, pageOfBlock } from './pageParts';
import { blocksOf, kindOfText, linesOf, UNREADABLE, type PageLines, type PdfRun, type PdfTextKind } from './pdfText';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { BookChapter, ReaderBlock } from '../types/mempa';
import { loadPdfBinary } from './pdfStore';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { pdfjsLib };

/** Every PDF is opened here, so each one gets the decoders and fonts it may need. */
export function openPdf(binary: ArrayBuffer): Promise<pdfjsLib.PDFDocumentProxy> {
  const at = (folder: string) => new URL(`${import.meta.env.BASE_URL}pdfjs/${folder}/`, window.location.origin).href;
  return pdfjsLib.getDocument({ data: binary.slice(0), wasmUrl: at('wasm'), cMapUrl: at('cmaps'), cMapPacked: true, standardFontDataUrl: at('standard_fonts'), iccUrl: at('iccs') }).promise;
}

export type ExtractedPdfInfo = {
  pageCount: number;
  title: string;
  author: string;
  coverImage?: string;
  blocks: ReaderBlock[];
  detectedLanguage: 'en-IN' | 'hi-IN' | 'ta-IN' | 'bn-IN' | 'mr-IN';
  hasEmbeddedText: boolean;
  indexedPages: number;
  textKind: PdfTextKind;
};

function detectLang(sample: string): 'en-IN' | 'hi-IN' | 'ta-IN' | 'bn-IN' | 'mr-IN' {
  const dev = (sample.match(/[\u0900-\u097F]/g) || []).length;
  const tam = (sample.match(/[\u0B80-\u0BFF]/g) || []).length;
  const ben = (sample.match(/[\u0980-\u09FF]/g) || []).length;
  const lat = (sample.match(/[A-Za-z]/g) || []).length;
  if (dev >= 8 && dev >= lat * 0.25) return 'hi-IN';
  if (tam >= 8 && tam >= lat * 0.25) return 'ta-IN';
  if (ben >= 8 && ben >= lat * 0.25) return 'bn-IN';
  return 'en-IN';
}

async function readPage(pdf: pdfjsLib.PDFDocumentProxy, pageNum: number): Promise<PageLines> {
  const page = await pdf.getPage(pageNum);
  const [x0, y0, x1, y1] = page.view;
  const { items } = await page.getTextContent();
  const runs = items.filter((i) => 'str' in i).map((i) => ({ ...i, transform: [...i.transform.slice(0, 4), i.transform[4] - x0, i.transform[5] - y0] })) as PdfRun[];
  return linesOf({ page: pageNum, width: x1 - x0, height: y1 - y0, runs });
}

/**
 * Fast initial PDF inspection (<1s even for 500-page PDFs):
 * - Reads page count & metadata via PDF.js Web Worker
 * - Renders Page 1 as a crisp cover thumbnail for the Bookshelf
 * - Extracts the first 12 pages immediately so the book opens right away;
 *   remaining pages are indexed asynchronously in idle batches via `indexPdfInBackground`.
 */
export async function inspectPdfInBrowser(
  arrayBuffer: ArrayBuffer,
  filename: string,
): Promise<ExtractedPdfInfo> {
  const pdf = await openPdf(arrayBuffer);
  const pageCount = pdf.numPages;

  let metaTitle = '';
  let metaAuthor = '';
  try {
    const meta = await pdf.getMetadata();
    const info = (meta?.info || {}) as Record<string, unknown>;
    // Many files carry a leftover name from the program that made them.
    if (typeof info.Title === 'string' && info.Title.trim().length > 2 && !/^(about:|untitled|microsoft word|document\d*$|.*\.(docx?|pptx?|indd|qxd|cdr|pmd|pdf)$)/i.test(info.Title.trim())) metaTitle = info.Title.trim();
    if (typeof info.Author === 'string' && info.Author.trim().length > 1) metaAuthor = info.Author.trim();
  } catch {
    // ignore missing metadata
  }

  // Render Page 1 thumbnail for Bookshelf card cover
  let coverImage: string | undefined;
  try {
    const firstPage = await pdf.getPage(1);
    const vp = firstPage.getViewport({ scale: 0.75 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      await firstPage.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      coverImage = canvas.toDataURL('image/jpeg', 0.82);
    }
  } catch {
    // optional thumbnail
  }

  // Extract first 12 pages immediately so import never stalls on large PDFs
  const first: PageLines[] = [];
  const initialPages = Math.min(pageCount, 12);
  for (let p = 1; p <= initialPages; p += 1) {
    try {
      first.push(await readPage(pdf, p));
    } catch {
      // continue on next page
    }
  }
  const textKind = kindOfText(first);
  const blocks = textKind === 'text' ? blocksOf(first) : [];

  const cleanFilename = filename.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
  const sampleText = `${cleanFilename} ${blocks.slice(0, 20).map((b) => b.text).join(' ')}`;

  try {
    await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.();
  } catch {
    // ignore cleanup error
  }

  return {
    pageCount,
    title: metaTitle || cleanFilename || 'PDF Document',
    author: metaAuthor || 'PDF Library',
    coverImage,
    blocks:
      blocks.length > 0
        ? blocks
        : [{ id: 'pdf-p1', type: 'paragraph', text: textKind === 'text' ? `${cleanFilename} (${pageCount} pages)` : UNREADABLE[textKind] }],
    detectedLanguage: detectLang(sampleText),
    hasEmbeddedText: blocks.reduce((sum, b) => sum + b.text.length, 0) >= 40,
    indexedPages: initialPages,
    textKind,
  };
}

function yieldToIdle(): Promise<void> {
  return new Promise((resolve) => {
    const win = typeof window !== 'undefined' ? (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }) : null;
    if (win && typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(() => resolve(), { timeout: 120 });
    } else {
      globalThis.setTimeout(resolve, 24);
    }
  });
}

const MAX_TEXT_BYTES = 2_400_000;

/**
 * Non-blocking background indexer for large PDFs:
 * Runs in small idle-yielded chunks using PDF.js's Web Worker (`pdf.worker.min.mjs`),
 * extracting remaining text pages & PDF outline chapters without ever blocking reading UI.
 * False when this device does not have the file, or its pages hold no text.
 */
export async function indexPdfInBackground(params: {
  pdfStorageKey: string;
  maxPagesToIndex?: number;
  onComplete: (result: {
    pageCount: number;
    blocks: ReaderBlock[];
    chapters?: BookChapter[];
    estimatedMinutes: number;
    textKind: PdfTextKind;
  }) => void;
}): Promise<boolean> {
  try {
    let binary: ArrayBuffer | null = null;
    if (params.pdfStorageKey.startsWith('url:')) {
      const rawPath = params.pdfStorageKey.slice(4);
      const resolvedUrl = /^https?:\/\//i.test(rawPath)
        ? rawPath
        : `${import.meta.env.BASE_URL}${rawPath.replace(/^\/+/, '')}`;
      const res = await fetch(resolvedUrl);
      if (!res.ok) return false;
      binary = await res.arrayBuffer();
    } else {
      binary = await loadPdfBinary(params.pdfStorageKey);
    }
    if (!binary) return false;

    const pdf = await openPdf(binary);
    const pageCount = pdf.numPages;
    const limit = Math.min(pageCount, params.maxPagesToIndex || 700);

    // Try reading embedded PDF outline (bookmarks/TOC) to construct real chapters
    const outlineEntries: Array<{ title: string; startPage: number }> = [];
    try {
      let outline = await pdf.getOutline();
      // Many textbooks put every chapter under one entry with the name of the book.
      if (outline?.length === 1 && outline[0].items?.length >= 2) outline = outline[0].items as typeof outline;
      if (Array.isArray(outline) && outline.length >= 2) {
        for (const item of outline.slice(0, 80)) {
          const title = String(item.title || '').trim();
          if (!title) continue;
          let dest = item.dest;
          if (typeof dest === 'string') dest = await pdf.getDestination(dest);
          if (Array.isArray(dest) && dest[0]) {
            const pageIdx = await pdf.getPageIndex(dest[0] as Parameters<typeof pdf.getPageIndex>[0]);
            outlineEntries.push({ title, startPage: pageIdx + 1 });
          }
        }
      }
    } catch {
      // optional outline
    }

    const read: PageLines[] = [];
    const BATCH_SIZE = 6;
    let bytes = 0;
    let lastPage = limit;
    for (let p = 1; p <= limit; p += 1) {
      // A book has to fit in one save to the account. A Hindi letter takes three bytes.
      if (bytes > MAX_TEXT_BYTES) {
        lastPage = p - 1;
        break;
      }
      try {
        const lines = await readPage(pdf, p);
        bytes += new Blob([lines.lines.map((l) => l.text).join(' ')]).size;
        read.push(lines);
      } catch {
        // skip unreadable page
      }
      if (p % BATCH_SIZE === 0) {
        await yieldToIdle();
      }
    }

    const textKind = kindOfText(read);
    // A scan still gets its chapters, so they can be read and ticked off.
    const allBlocks: ReaderBlock[] =
      textKind === 'text' ? blocksOf(read) : Array.from({ length: limit }, (_, i) => ({ id: `pdf-p${i + 1}`, type: 'paragraph', text: '' }));
    const blocksByPage = new Map<number, ReaderBlock[]>();
    for (const b of allBlocks) blocksByPage.set(pageOfBlock(b), [...(blocksByPage.get(pageOfBlock(b)) || []), b]);
    const totalWords = textKind === 'text' ? allBlocks.reduce((s, b) => s + b.text.split(/\s+/).length, 0) : 0;
    const estimatedMinutes = Math.max(5, Math.round(((totalWords / lastPage) * pageCount || pageCount * 220) / 200));

    let chapters: BookChapter[] | undefined;
    const sortedOutline = outlineEntries
      .filter((e) => e.startPage >= 1 && e.startPage <= limit)
      .sort((a, b) => a.startPage - b.startPage);
    if (sortedOutline.length >= 2) {
      const built: BookChapter[] = [];
      for (let i = 0; i < sortedOutline.length; i += 1) {
        const start = sortedOutline[i].startPage;
        const end = i + 1 < sortedOutline.length ? Math.max(start, sortedOutline[i + 1].startPage - 1) : limit;
        const chBlocks: ReaderBlock[] = [];
        for (let p = start; p <= end; p += 1) {
          chBlocks.push(...(blocksByPage.get(p) || []));
        }
        if (chBlocks.length === 0) continue;
        const wc = chBlocks.reduce((s, b) => s + b.text.split(/\s+/).length, 0);
        built.push({
          id: `ch-pdf-${i + 1}`,
          title: sortedOutline[i].title,
          minutes: Math.max(3, Math.round(wc / 200)),
          completed: false,
          blocks: chBlocks,
        });
      }
      if (built.length >= 2) chapters = built;
    }
    chapters ||= chaptersByPages(allBlocks);
    let blocks = allBlocks;
    if (textKind !== 'text') {
      const standIn = (list: ReaderBlock[]): ReaderBlock[] => [{ ...list[0], text: UNREADABLE[textKind] }];
      chapters = chapters?.map((c) => ({ ...c, minutes: Math.max(3, Math.round(c.blocks.length * 1.5)), blocks: standIn(c.blocks) }));
      blocks = standIn(allBlocks);
    }

    try {
      await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.();
    } catch {
      // ignore
    }

    if (blocks.length > 0) params.onComplete({ pageCount, blocks, chapters, estimatedMinutes, textKind });
    return blocks.length > 0;
  } catch {
    // The book still opens and can be read. Only its text is missing.
    return false;
  }
}
