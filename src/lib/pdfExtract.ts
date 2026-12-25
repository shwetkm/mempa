import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ReaderBlock } from '../types/mempa';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { pdfjsLib };

export type ExtractedPdfInfo = {
  pageCount: number;
  title: string;
  author: string;
  coverImage?: string;
  blocks: ReaderBlock[];
  detectedLanguage: 'en-IN' | 'hi-IN' | 'ta-IN' | 'bn-IN' | 'mr-IN';
  hasEmbeddedText: boolean;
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

/**
 * Inspects an uploaded PDF right in the browser:
 * - Reads page count & metadata
 * - Renders Page 1 as a crisp cover thumbnail for the Bookshelf
 * - Extracts clean page text blocks so Audio, Voice Recall, and Cross-Book Connections work natively!
 */
export async function inspectPdfInBrowser(
  arrayBuffer: ArrayBuffer,
  filename: string,
): Promise<ExtractedPdfInfo> {
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer.slice(0) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  let metaTitle = '';
  let metaAuthor = '';
  try {
    const meta = await pdf.getMetadata();
    const info = (meta?.info || {}) as Record<string, unknown>;
    if (typeof info.Title === 'string' && info.Title.trim().length > 2) metaTitle = info.Title.trim();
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

  // Extract selectable text per page (up to 40 pages) for Recall, Listen & Search
  const blocks: ReaderBlock[] = [];
  const maxTextPages = Math.min(pageCount, 40);
  for (let p = 1; p <= maxTextPages; p += 1) {
    try {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const str = item.str;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = str;
        } else {
          currentLine += (currentLine && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
        }
        lastY = y;
      }
      if (currentLine.trim()) lines.push(currentLine.trim());

      const pageText = lines.join(' ').replace(/\s+/g, ' ').trim();
      if (pageText.length > 0) {
        blocks.push({
          id: `pdf-p${p}`,
          type: 'paragraph',
          text: pageText,
        });
      }
    } catch {
      // continue on next page
    }
  }

  const cleanFilename = filename.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
  const sampleText = `${cleanFilename} ${blocks.slice(0, 4).map((b) => b.text).join(' ')}`;

  return {
    pageCount,
    title: metaTitle || cleanFilename || 'PDF Document',
    author: metaAuthor || 'PDF Library',
    coverImage,
    blocks:
      blocks.length > 0
        ? blocks
        : [{ id: 'pdf-p1', type: 'paragraph', text: `${cleanFilename} (${pageCount} pages)` }],
    detectedLanguage: detectLang(sampleText),
    hasEmbeddedText: blocks.reduce((sum, b) => sum + b.text.length, 0) >= 40,
  };
}
