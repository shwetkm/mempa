import { HIGHLIGHT_EVENT } from '../lib/voiceAgentTools';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Highlighter,
  Languages,
  Maximize2,
  MessageSquare,
  Minimize2,
  RotateCcw,
  Trash2,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { OrganicThreadMark } from './BrandMarks';
import type { Book, InlineNote, PdfHighlight, PdfHighlightRect, ReaderTheme } from '../types/mempa';
import { loadPdfBinary } from '../lib/pdfStore';
import { pdfjsLib } from '../lib/pdfExtract';
import { formatTimestamp } from '../lib/srs';

type PdfReaderCanvasProps = {
  book: Book;
  theme: ReaderTheme;
  targetLangLabel: string;
  onPageChange: (pageNumber: number, pageCount: number) => void;
  onAddPdfHighlight: (bookId: string, highlight: PdfHighlight, silent?: boolean) => void;
  onRemovePdfHighlight: (bookId: string, highlightId: string) => void;
  onAddNote: (bookId: string, blockId: string, text: string) => void;
  onDeleteNote: (bookId: string, noteId: string) => void;
  onTranslateSelection: (text: string) => Promise<string>;
  onSpeakSelection: (text: string) => void;
  onDiscussSelection?: (text: string, pageNumber: number) => void;
  onToggleCheckpoint?: (bookId: string, checkpointId: string) => void;
};

type ActiveSelection = {
  pageNumber: number;
  text: string;
  rects: PdfHighlightRect[];
};

// In-memory cache for URL-backed PDFs so navigating/re-mounting never re-downloads 10MB+ files
const urlPdfBinaryCache = new Map<string, ArrayBuffer>();

/**
 * Matches text-based highlights (e.g., created by Mempa Voice Agent) against the rendered
 * PDF.js TextLayer spans on the current page and returns normalized highlight rectangles.
 */
function matchTextHighlightsToPdfRects(
  textDiv: HTMLElement,
  wrapEl: HTMLElement,
  quotes: string[],
): Array<{ id: string; text: string; rects: PdfHighlightRect[] }> {
  if (!quotes || quotes.length === 0) return [];
  const wrapRect = wrapEl.getBoundingClientRect();
  if (wrapRect.width <= 0 || wrapRect.height <= 0) return [];

  const spans = Array.from(textDiv.querySelectorAll('span')).filter(
    (s) => (s.textContent || '').trim().length > 0,
  );
  if (spans.length === 0) return [];

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u0D7F]+/g, ' ').trim();
  const entries: Array<{ span: HTMLElement; start: number; end: number }> = [];
  let fullNorm = '';
  for (const span of spans) {
    const piece = norm(span.textContent || '');
    if (!piece) continue;
    if (fullNorm.length > 0) fullNorm += ' ';
    const start = fullNorm.length;
    fullNorm += piece;
    entries.push({ span, start, end: fullNorm.length });
  }
  if (!fullNorm) return [];

  const matched: Array<{ id: string; text: string; rects: PdfHighlightRect[] }> = [];
  quotes.forEach((rawQuote, qIdx) => {
    const qNorm = norm(rawQuote);
    if (qNorm.length < 10) return;

    let matchStart = fullNorm.indexOf(qNorm);
    let matchEnd = matchStart >= 0 ? matchStart + qNorm.length : -1;

    // Fallback: match first 6 words + last 4 words if punctuation/hyphenation differed slightly
    if (matchStart < 0) {
      const words = qNorm.split(' ').filter((w) => w.length >= 2);
      if (words.length >= 4) {
        const head = words.slice(0, Math.min(6, words.length)).join(' ');
        const headIdx = fullNorm.indexOf(head);
        if (headIdx >= 0) {
          matchStart = headIdx;
          const tail = words.slice(-Math.min(4, words.length)).join(' ');
          const tailIdx = fullNorm.indexOf(tail, headIdx);
          matchEnd = tailIdx >= 0 ? tailIdx + tail.length : Math.min(fullNorm.length, headIdx + qNorm.length);
        }
      }
    }

    if (matchStart < 0 || matchEnd <= matchStart) return;

    const rects: PdfHighlightRect[] = [];
    for (const e of entries) {
      if (e.end <= matchStart || e.start >= matchEnd) continue;
      const r = e.span.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      rects.push({
        left: Math.max(0, Math.min(1, (r.left - wrapRect.left) / wrapRect.width)),
        top: Math.max(0, Math.min(1, (r.top - wrapRect.top) / wrapRect.height)),
        width: Math.max(0, Math.min(1, r.width / wrapRect.width)),
        height: Math.max(0, Math.min(1, r.height / wrapRect.height)),
      });
    }
    if (rects.length > 0) {
      matched.push({ id: `auto-hl-${qIdx}`, text: rawQuote, rects });
    }
  });

  return matched;
}

export function PdfReaderCanvas({
  book,
  theme,
  targetLangLabel,
  onPageChange,
  onAddPdfHighlight,
  onRemovePdfHighlight,
  onAddNote,
  onDeleteNote,
  onTranslateSelection,
  onSpeakSelection,
  onDiscussSelection,
  onToggleCheckpoint,
}: PdfReaderCanvasProps) {
  const pageCardRef = useRef<HTMLElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Pagination (resumes on book.lastPdfPage) & document zoom / fullscreen state
  const [currentPage, setCurrentPage] = useState(Math.max(1, book.lastPdfPage || 1));
  const [scale, setScale] = useState(1.0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dims, setDims] = useState<{ width: number; height: number }>({ width: 760, height: 1020 });

  // Page-level discuss & selection state
  const [discussOpen, setDiscussOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [confirmDelId, setConfirmDelId] = useState<string | null>(null);
  const [selection, setSelection] = useState<ActiveSelection | null>(null);
  const [selectionComment, setSelectionComment] = useState('');
  const [showCommentInput, setShowCommentInput] = useState(false);
  const [translatedText, setTranslatedText] = useState('');
  const [translating, setTranslating] = useState(false);
  const [textLayerReadyKey, setTextLayerReadyKey] = useState(0);
  const [autoTextHighlights, setAutoTextHighlights] = useState<
    Array<{ id: string; text: string; rects: PdfHighlightRect[] }>
  >([]);

  const pageCount = pdfDoc?.numPages || book.pdfPageCount || 0;

  const zoomOut = () => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
  const zoomIn = () => setScale((s) => Math.min(2.5, Number((s + 0.15).toFixed(2))));
  const resetZoom = () => setScale(1.0);

  const goToPage = (pageNum: number) => {
    if (pageCount < 1) return;
    const clamped = Math.max(1, Math.min(pageCount, pageNum));
    setCurrentPage(clamped);
    onPageChange(clamped, pageCount);
    setSelection(null);
    setTranslatedText('');
    setShowCommentInput(false);
    setConfirmDelId(null);
    if (isFullscreen && pageCardRef.current) {
      pageCardRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const toggleFullscreen = async () => {
    const el = pageCardRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        if (el?.requestFullscreen && !document.fullscreenElement) {
          await el.requestFullscreen();
        }
      } catch {
        // Fallback to fixed full-viewport CSS overlay when native fullscreen is unavailable
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  };

  // Load PDF document from IndexedDB
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;
    setLoading(true);
    setError('');
    setCurrentPage(Math.max(1, book.lastPdfPage || 1));
    setScale(1.0);
    setSelection(null);
    setDiscussOpen(false);

    (async () => {
      try {
        if (!book.pdfStorageKey) {
          setError('Original PDF file is not stored locally.');
          setLoading(false);
          return;
        }
        let binary: ArrayBuffer | null = null;
        if (book.pdfStorageKey.startsWith('url:')) {
          const rawPath = book.pdfStorageKey.slice(4);
          const resolvedUrl = /^https?:\/\//i.test(rawPath)
            ? rawPath
            : `${import.meta.env.BASE_URL}${rawPath.replace(/^\/+/, '')}`;
          const cached = urlPdfBinaryCache.get(resolvedUrl);
          if (cached) {
            binary = cached;
          } else {
            const res = await fetch(resolvedUrl);
            if (!res.ok) {
              throw new Error(`Could not fetch PDF (${res.status})`);
            }
            binary = await res.arrayBuffer();
            urlPdfBinaryCache.set(resolvedUrl, binary);
          }
        } else {
          binary = await loadPdfBinary(book.pdfStorageKey);
        }
        if (!binary) {
          setError('Could not load this PDF from local storage. Try re-uploading it.');
          setLoading(false);
          return;
        }
        const task = pdfjsLib.getDocument({ data: binary.slice(0) });
        loadedDoc = await task.promise;
        if (!cancelled) {
          setPdfDoc(loadedDoc);
          const resumePage = Math.max(1, Math.min(loadedDoc.numPages, book.lastPdfPage || 1));
          setCurrentPage(resumePage);
          onPageChange(resumePage, loadedDoc.numPages);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not render this PDF.');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      void (loadedDoc as unknown as { destroy?: () => Promise<void> })?.destroy?.();
    };
  }, [book.id, book.pdfStorageKey]);

  // Sync rendered PDF page whenever `book.lastPdfPage` changes externally (Mempa voice page jump, checkpoint click, bookmark jump)
  useEffect(() => {
    if (!pdfDoc) return;
    const externalPage = book.lastPdfPage;
    if (typeof externalPage !== 'number' || !Number.isFinite(externalPage)) return;
    const clamped = Math.max(1, Math.min(pdfDoc.numPages, Math.round(externalPage)));
    if (clamped !== currentPage) {
      setCurrentPage(clamped);
      setSelection(null);
      setTranslatedText('');
      setShowCommentInput(false);
    }
  }, [book.lastPdfPage, pdfDoc]);

  // Sync fullscreen exit & keyboard shortcuts (ArrowLeft/Right, +/-/0, Esc)
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
        return;
      }
      if (isTyping) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (currentPage < pageCount) {
          e.preventDefault();
          goToPage(currentPage + 1);
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (currentPage > 1) {
          e.preventDefault();
          goToPage(currentPage - 1);
        }
      } else if (e.key === '+' || e.key === '=') {
        if (isFullscreen || e.metaKey || e.ctrlKey) {
          e.preventDefault();
          zoomIn();
        }
      } else if (e.key === '-') {
        if (isFullscreen || e.metaKey || e.ctrlKey) {
          e.preventDefault();
          zoomOut();
        }
      } else if (e.key === '0' && (isFullscreen || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        resetZoom();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, currentPage, pageCount]);

  // Render active page on 2x Retina canvas + aligned TextLayer
  // On phones the page fits the screen; on larger screens it keeps a comfortable reading width.
  const baseWidth = Math.min(isFullscreen ? 1040 : 760, Math.max(280, window.innerWidth - (window.innerWidth < 860 ? 68 : 110)));

  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    let renderTask: { cancel?: () => void; promise: Promise<void> } | null = null;
    let textLayerInstance: { cancel?: () => void; render: () => Promise<void> } | null = null;

    (async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const unscaled = page.getViewport({ scale: 1 });
        const fitScale = (baseWidth / Math.max(1, unscaled.width)) * scale;
        const viewport = page.getViewport({ scale: fitScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        setDims({ width: Math.round(viewport.width), height: Math.round(viewport.height) });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.round(viewport.width * dpr);
        canvas.height = Math.round(viewport.height * dpr);
        canvas.style.width = `${Math.round(viewport.width)}px`;
        canvas.style.height = `${Math.round(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
        if (cancelled) return;

        const textDiv = textLayerRef.current;
        if (textDiv) {
          textDiv.innerHTML = '';
          textDiv.style.setProperty('--scale-factor', String(fitScale));
          textDiv.style.setProperty('--total-scale-factor', String(fitScale));
          const textContent = await page.getTextContent();
          if (cancelled) return;
          textLayerInstance = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textDiv,
            viewport,
          });
          await textLayerInstance.render();
          if (!cancelled) {
            setTextLayerReadyKey((k) => k + 1);
          }
        }
      } catch {
        // ignore cancelled render tasks on page flip / zoom
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
        textLayerInstance?.cancel?.();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, currentPage, scale, baseWidth]);

  // Recompute agent/text highlight rectangles after TextLayer renders AND whenever `book.highlights` changes
  useEffect(() => {
    if (!textLayerRef.current || !wrapRef.current || textLayerReadyKey === 0) return;
    const raf = window.requestAnimationFrame(() => {
      if (!textLayerRef.current || !wrapRef.current) return;
      setAutoTextHighlights(
        matchTextHighlightsToPdfRects(textLayerRef.current, wrapRef.current, book.highlights || []),
      );
    });
    return () => window.cancelAnimationFrame(raf);
  }, [book.highlights, currentPage, dims.width, dims.height, textLayerReadyKey]);

  // A line marked by voice: bring it into view once it is drawn. Never turns the page.
  const [justMarked, setJustMarked] = useState('');
  useEffect(() => {
    const onMarked = (e: Event) => setJustMarked(String((e as CustomEvent).detail || ''));
    window.addEventListener(HIGHLIGHT_EVENT, onMarked);
    return () => window.removeEventListener(HIGHLIGHT_EVENT, onMarked);
  }, []);
  useEffect(() => {
    if (!justMarked || !autoTextHighlights.some((hl) => hl.text === justMarked)) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    wrapRef.current
      ?.querySelector('[data-just-marked]')
      ?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
    const timer = window.setTimeout(() => setJustMarked(''), 2500);
    return () => window.clearTimeout(timer);
  }, [justMarked, autoTextHighlights]);

  const handleMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2) return;

    const wrap = wrapRef.current;
    if (!wrap) return;
    const range = sel.getRangeAt(0);
    if (!wrap.contains(range.commonAncestorContainer)) return;

    const wrapRect = wrap.getBoundingClientRect();
    if (wrapRect.width <= 0 || wrapRect.height <= 0) return;

    const clientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 2 && r.height > 2,
    );
    const rects: PdfHighlightRect[] = clientRects.map((r) => ({
      left: Math.max(0, Math.min(1, (r.left - wrapRect.left) / wrapRect.width)),
      top: Math.max(0, Math.min(1, (r.top - wrapRect.top) / wrapRect.height)),
      width: Math.max(0, Math.min(1, r.width / wrapRect.width)),
      height: Math.max(0, Math.min(1, r.height / wrapRect.height)),
    }));

    if (rects.length > 0) {
      setSelection({ pageNumber: currentPage, text, rects });
      setTranslatedText('');
    }
  };

  const handleHighlightSelection = () => {
    if (!selection) return;
    onAddPdfHighlight(book.id, {
      id: `pdf-hl-${Date.now()}`,
      pageNumber: selection.pageNumber,
      text: selection.text,
      rects: selection.rects,
      color: 'amber',
      createdAt: new Date().toISOString(),
    });
    window.getSelection()?.removeAllRanges();
    setSelection(null);
    setTranslatedText('');
    setShowCommentInput(false);
  };

  const handleDiscussSelection = () => {
    if (!selection || !selectionComment.trim()) return;
    // Pin the quote highlight silently so we only award XP once for the note (no double-toast)
    onAddPdfHighlight(
      book.id,
      {
        id: `pdf-hl-${Date.now()}`,
        pageNumber: selection.pageNumber,
        text: selection.text,
        rects: selection.rects,
        color: 'amber',
        createdAt: new Date().toISOString(),
      },
      true,
    );
    const quotePrefix = `“${selection.text.slice(0, 120)}${selection.text.length > 120 ? '…' : ''}” — `;
    onAddNote(book.id, `pdf-page-${selection.pageNumber}`, `${quotePrefix}${selectionComment.trim()}`);
    window.getSelection()?.removeAllRanges();
    setSelectionComment('');
    setShowCommentInput(false);
    setSelection(null);
    setTranslatedText('');
    setDiscussOpen(true);
  };

  const handleTranslate = async () => {
    if (!selection) return;
    setTranslating(true);
    try {
      const out = await onTranslateSelection(selection.text);
      setTranslatedText(out);
    } finally {
      setTranslating(false);
    }
  };

  const pageBlockId = `pdf-page-${currentPage}`;
  const pageHighlights = (book.pdfHighlights || []).filter((h) => h.pageNumber === currentPage);
  const pageNotes: InlineNote[] = book.notes.filter((n) => n.blockId === pageBlockId);
  const activeNotes = pageNotes.filter((n) => !n.deleted);

  const handlePostPageNote = () => {
    const cleaned = draft.trim();
    if (!cleaned) return;
    onAddNote(book.id, pageBlockId, cleaned);
    setDraft('');
  };

  const progressPct = pageCount > 0 ? Math.round((currentPage / pageCount) * 100) : 0;

  // Compute checkpoint positions & active/start/end checkpoint context for the current PDF page
  const pdfCheckpoints = (book.checkpoints || []).map((cp, idx, arr) => {
    const startPage =
      cp.startPage ||
      (idx === 0
        ? 1
        : Math.min(
            pageCount || 1,
            (arr[idx - 1]?.endPage || Math.round(((arr[idx - 1]?.targetPct || 0) / 100) * (pageCount || 1))) + 1,
          ));
    const endPage =
      cp.endPage ||
      Math.max(startPage, Math.min(pageCount || startPage, Math.round((cp.targetPct / 100) * (pageCount || 1))));
    return { ...cp, startPage, endPage };
  });
  const activeCheckpoint = pdfCheckpoints.find(
    (cp) => currentPage >= cp.startPage && currentPage <= cp.endPage,
  );
  const startingCheckpoint = pdfCheckpoints.find((cp) => cp.startPage === currentPage);
  const endingCheckpoint = pdfCheckpoints.find((cp) => cp.endPage === currentPage);
  const nextAfterEnding = endingCheckpoint
    ? pdfCheckpoints.find((cp) => cp.index === endingCheckpoint.index + 1) || null
    : null;

  return (
    <div className="pdf-reader-shell">
      {loading && (
        <div className="surface-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--ink-muted)' }}>
          Rendering PDF pages…
        </div>
      )}

      {error && (
        <div className="surface-card" style={{ padding: '1.25rem', color: '#992d1f', background: '#fcebe8' }}>
          {error}
        </div>
      )}

      {pdfDoc && (
        <section
          ref={pageCardRef}
          className={`pdf-page-card ${isFullscreen ? 'is-fullscreen' : ''} ${theme === 'night' ? 'pdf-theme-night' : ''}`}
        >
          {/* Page-Level Header Bar: Pagination + Page Zoom + Full Screen + Discuss */}
          <div className="pdf-page-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <div className="pdf-pager-group">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  title="Previous page (←)"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>

                {pageCount > 1 ? (
                  <select
                    aria-label="Current page"
                    value={currentPage}
                    onChange={(e) => goToPage(Number(e.target.value))}
                    className="pdf-page-select"
                  >
                    {Array.from({ length: pageCount }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Page {i + 1} of {pageCount}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span style={{ fontWeight: 600, fontSize: '0.78rem', padding: '0 0.45rem', color: 'var(--ink-primary)' }}>
                    Page 1 of 1
                  </span>
                )}

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage >= pageCount}
                  title="Next page (→)"
                  aria-label="Next page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              {(pageHighlights.length + autoTextHighlights.length) > 0 && (
                <span className="pill pill-amber" style={{ fontSize: '0.7rem' }}>
                  <Highlighter size={11} /> {pageHighlights.length + autoTextHighlights.length}
                </span>
              )}
            </div>

            {/* Page-Level Zoom, Full Screen, and Discuss Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <div className="pdf-zoom-group">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={zoomOut}
                  disabled={scale <= 0.5}
                  title="Zoom out (-)"
                  aria-label="Zoom out"
                >
                  <ZoomOut size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={resetZoom}
                  title="Reset zoom to 100% (0)"
                  style={{ minInlineSize: '3.2rem', justifyContent: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}
                >
                  {Math.round(scale * 100)}%
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={zoomIn}
                  disabled={scale >= 2.5}
                  title="Zoom in (+)"
                  aria-label="Zoom in"
                >
                  <ZoomIn size={13} />
                </button>
                {scale !== 1.0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={resetZoom}
                    title="Reset zoom"
                    aria-label="Reset zoom"
                    style={{ padding: '0.26rem' }}
                  >
                    <RotateCcw size={12} />
                  </button>
                )}
              </div>

              <button
                type="button"
                className={`btn btn-sm ${isFullscreen ? 'btn-primary' : ''}`}
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit full screen (Esc)' : 'Full screen page'}
                aria-label={isFullscreen ? 'Exit full screen' : 'Full screen page'}
              >
                {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                <span>{isFullscreen ? 'Exit' : 'Full Screen'}</span>
              </button>

              <button
                type="button"
                className={`btn btn-sm ${discussOpen || activeNotes.length > 0 ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setDiscussOpen((v) => !v)}
              >
                <MessageSquare size={12} /> Page Notes{activeNotes.length > 0 ? ` (${activeNotes.length})` : ''}
              </button>
            </div>
          </div>

          {/* Slim page progress strip + Interactive PDF Checkpoint Milestone Rail */}
          <div className="pdf-progress-track" style={{ position: 'relative', overflow: 'visible' }} aria-hidden={pdfCheckpoints.length === 0}>
            <div className="pdf-progress-fill" style={{ width: `${progressPct}%` }} />
            {pdfCheckpoints.length > 0 && pageCount > 1 && pdfCheckpoints.map((cp) => {
              const leftPct = Math.max(2, Math.min(98, ((cp.endPage - 1) / Math.max(1, pageCount - 1)) * 100));
              const isCurrent = activeCheckpoint?.id === cp.id;
              return (
                <button
                  key={cp.id}
                  type="button"
                  title={`${cp.title} (${cp.rangeLabel}${cp.completed ? ' · Reached' : ''}) — jump to p. ${cp.startPage}`}
                  onClick={() => goToPage(cp.startPage)}
                  style={{
                    position: 'absolute',
                    left: `${leftPct}%`,
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: isCurrent ? '14px' : '11px',
                    height: isCurrent ? '14px' : '11px',
                    borderRadius: '999px',
                    border: '2px solid #fff',
                    background: cp.completed ? '#1f7a5a' : isCurrent ? '#d97706' : '#64748b',
                    cursor: 'pointer',
                    padding: 0,
                    boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
                    zIndex: 3,
                  }}
                  aria-label={`Jump to ${cp.title}, page ${cp.startPage}`}
                />
              );
            })}
          </div>

          {activeCheckpoint && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
                flexWrap: 'wrap',
                padding: '0.45rem 0.9rem',
                background: activeCheckpoint.completed ? 'rgba(31, 122, 90, 0.08)' : 'rgba(217, 119, 6, 0.08)',
                borderBottom: '1px solid var(--border-subtle)',
                fontSize: '0.78rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '0.12rem 0.5rem',
                    borderRadius: '999px',
                    fontWeight: 700,
                    fontSize: '0.7rem',
                    background: activeCheckpoint.completed ? '#1f7a5a' : '#b45309',
                    color: '#fff',
                  }}
                >
                  {activeCheckpoint.completed ? '✓' : '⚑'} {activeCheckpoint.title}
                </span>
                <span style={{ color: 'var(--ink-primary)', fontWeight: 500 }}>
                  pp. {activeCheckpoint.startPage}–{activeCheckpoint.endPage}
                </span>
                <span style={{ color: 'var(--ink-muted)' }}>
                  · {Math.max(0, activeCheckpoint.endPage - currentPage) === 0
                    ? 'Final page of this checkpoint'
                    : `${activeCheckpoint.endPage - currentPage} page${activeCheckpoint.endPage - currentPage === 1 ? '' : 's'} left to milestone`}
                </span>
              </div>
              {onToggleCheckpoint && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ fontSize: '0.73rem', padding: '0.18rem 0.55rem' }}
                  onClick={() => onToggleCheckpoint(book.id, activeCheckpoint.id)}
                >
                  {activeCheckpoint.completed ? 'Reached ✓' : 'Mark Reached'}
                </button>
              )}
            </div>
          )}

          {/* Sticky Selection Action Bar (Highlight / Discuss / Translate / Listen) */}
          {selection && (
            <div className="pdf-selection-bar">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ fontSize: '0.8rem', color: '#cfe4d8', flex: 1, minInlineSize: '180px' }}>
                  <strong>Page {selection.pageNumber} selection:</strong> “{selection.text.slice(0, 95)}
                  {selection.text.length > 95 ? '…' : ''}”
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#f6d27d', borderColor: '#f6d27d', color: '#2b1e08' }}
                    onClick={handleHighlightSelection}
                  >
                    <Highlighter size={12} /> Highlight
                  </button>
                  {onDiscussSelection && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ background: '#176b53', borderColor: '#2d9375', color: '#fff' }}
                      onClick={() => {
                        onDiscussSelection(selection.text, selection.pageNumber);
                        setSelection(null);
                      }}
                    >
                      <OrganicThreadMark state="connected" size="sm" /> Discuss with AI
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#42b883', borderColor: '#42b883', color: '#0f1f18' }}
                    onClick={() => setShowCommentInput((v) => !v)}
                  >
                    <MessageSquare size={12} /> Add Note
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#263931', borderColor: '#3a5449', color: '#e6f2ec' }}
                    onClick={handleTranslate}
                    disabled={translating}
                  >
                    <Languages size={12} /> {translating ? 'Translating…' : targetLangLabel}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#263931', borderColor: '#3a5449', color: '#e6f2ec' }}
                    onClick={() => onSpeakSelection(selection.text)}
                  >
                    <Volume2 size={12} /> Listen
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: '#a5bab0', padding: '0.2rem' }}
                    onClick={() => {
                      setSelection(null);
                      setTranslatedText('');
                      setShowCommentInput(false);
                    }}
                    aria-label="Dismiss selection"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              {translatedText && (
                <div style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#22332b', fontSize: '0.84rem', lineHeight: 1.5, color: '#edf5f0' }}>
                  <strong style={{ color: '#8be6b9', marginInlineEnd: '0.4rem' }}>{targetLangLabel}:</strong>
                  {translatedText}
                </div>
              )}

              {showCommentInput && (
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input
                    type="text"
                    autoFocus
                    placeholder="Write your thought on this passage…"
                    value={selectionComment}
                    onChange={(e) => setSelectionComment(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleDiscussSelection(); }}
                    style={{
                      flex: 1,
                      padding: '0.45rem 0.7rem',
                      borderRadius: '8px',
                      border: '1px solid #3a5449',
                      background: '#111915',
                      color: '#edf3ef',
                      fontSize: '0.83rem',
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#42b883', borderColor: '#42b883', color: '#0f1f18' }}
                    onClick={handleDiscussSelection}
                  >
                    Post Note
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Rendered PDF Page Canvas + Persistent Highlight Overlays + Selectable TextLayer */}
          <div className="pdf-page-stage" style={{ flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
            {startingCheckpoint && (
              <div
                style={{
                  width: '100%',
                  maxWidth: `${Math.max(dims.width, 460)}px`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  padding: '0.45rem 0.85rem',
                  borderRadius: '10px',
                  background: 'rgba(23, 107, 83, 0.1)',
                  border: '1px solid rgba(23, 107, 83, 0.28)',
                  fontSize: '0.8rem',
                  color: 'var(--brand-forest)',
                }}
              >
                <span>
                  <strong>⚑ {startingCheckpoint.title} starts on Page {startingCheckpoint.startPage}</strong> ·{' '}
                  {startingCheckpoint.rangeLabel} (~{startingCheckpoint.minutes}m)
                </span>
                <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
                  Goal: reach p. {startingCheckpoint.endPage}
                </span>
              </div>
            )}

            <div
              ref={wrapRef}
              className="pdf-canvas-wrap"
              style={{ width: `${dims.width}px`, height: `${dims.height}px` }}
              onMouseUp={handleMouseUp}
              onTouchEnd={handleMouseUp}
            >
              <canvas ref={canvasRef} className="pdf-canvas" />

              {/* Persistent Amber Highlight Rectangles (manual + Mempa voice-agent highlights) */}
              <div className="pdf-highlight-layer" aria-hidden="true">
                {pageHighlights.map((hl) =>
                  hl.rects.map((r, idx) => (
                    <div
                      key={`${hl.id}-${idx}`}
                      className="pdf-highlight-rect"
                      style={{
                        left: `${r.left * 100}%`,
                        top: `${r.top * 100}%`,
                        width: `${r.width * 100}%`,
                        height: `${r.height * 100}%`,
                      }}
                    />
                  )),
                )}
                {autoTextHighlights.map((hl) =>
                  hl.rects.map((r, idx) => (
                    <div
                      key={`${hl.id}-${idx}`}
                      data-just-marked={(justMarked && hl.text === justMarked) || undefined}
                      className="pdf-highlight-rect"
                      style={{
                        left: `${r.left * 100}%`,
                        top: `${r.top * 100}%`,
                        width: `${r.width * 100}%`,
                        height: `${r.height * 100}%`,
                        background: 'rgba(250, 204, 21, 0.48)',
                        borderBottom: '2px solid rgba(217, 119, 6, 0.65)',
                      }}
                    />
                  )),
                )}
              </div>

              {/* Native Selectable PDF Text Layer */}
              <div ref={textLayerRef} className="textLayer pdf-text-layer" />
            </div>

            {endingCheckpoint && (
              <div
                style={{
                  width: '100%',
                  maxWidth: `${Math.max(dims.width, 460)}px`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.65rem',
                  flexWrap: 'wrap',
                  padding: '0.65rem 0.95rem',
                  borderRadius: '12px',
                  background: endingCheckpoint.completed
                    ? 'rgba(31, 122, 90, 0.12)'
                    : 'rgba(245, 158, 11, 0.12)',
                  border: endingCheckpoint.completed
                    ? '1px solid rgba(31, 122, 90, 0.35)'
                    : '1px solid rgba(217, 119, 6, 0.35)',
                  fontSize: '0.83rem',
                }}
              >
                <div>
                  <strong style={{ color: 'var(--ink-primary)' }}>
                    {endingCheckpoint.completed
                      ? `✓ ${endingCheckpoint.title} completed!`
                      : `End of ${endingCheckpoint.title} (Page ${endingCheckpoint.endPage})`}
                  </strong>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                    {endingCheckpoint.completed
                      ? 'Great pace — pause here guilt-free or continue to the next milestone.'
                      : 'Nice milestone! Mark this checkpoint reached to lock in your progress.'}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {onToggleCheckpoint && !endingCheckpoint.completed && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onToggleCheckpoint(book.id, endingCheckpoint.id)}
                    >
                      Mark {endingCheckpoint.title} Reached ✓
                    </button>
                  )}
                  {nextAfterEnding && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => goToPage(nextAfterEnding.startPage)}
                    >
                      Next: {nextAfterEnding.title} (p. {nextAfterEnding.startPage}) →
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Page Highlights & Inline Discuss Drawer */}
          {(pageHighlights.length > 0 || autoTextHighlights.length > 0 || discussOpen || pageNotes.length > 0) && (
            <div className="pdf-page-annotations">
              {(pageHighlights.length > 0 || autoTextHighlights.length > 0) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {pageHighlights.map((hl) => (
                    <div key={hl.id} className="pdf-hl-chip">
                      <span style={{ flex: 1 }}>
                        <Highlighter size={11} style={{ display: 'inline', verticalAlign: '-1px', marginInlineEnd: '0.35rem', color: '#9a5a14' }} />
                        “{hl.text}”
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '0.15rem' }}
                        title="Remove highlight"
                        aria-label="Remove highlight"
                        onClick={() => onRemovePdfHighlight(book.id, hl.id)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  {autoTextHighlights
                    .filter((ah) => !pageHighlights.some((ph) => ph.text === ah.text))
                    .map((hl) => (
                      <div key={hl.id} className="pdf-hl-chip">
                        <span style={{ flex: 1 }}>
                          <Highlighter size={11} style={{ display: 'inline', verticalAlign: '-1px', marginInlineEnd: '0.35rem', color: '#9a5a14' }} />
                          “{hl.text}”
                        </span>
                      </div>
                    ))}
                </div>
              )}

              {(discussOpen || pageNotes.length > 0) && (
                <div className="inline-notes-drawer" style={{ marginBlockStart: 0 }}>
                  {pageNotes.map((note) => (
                    <div
                      key={note.id}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem', fontSize: '0.84rem' }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                          <strong>{note.author}</strong> · {formatTimestamp(note.createdAt)}
                        </div>
                        {note.deleted ? (
                          <div style={{ fontStyle: 'italic', color: 'var(--ink-muted)', marginBlockStart: '0.15rem' }}>
                            Comment deleted
                          </div>
                        ) : (
                          <div style={{ marginBlockStart: '0.15rem', lineHeight: 1.48 }}>{note.text}</div>
                        )}
                      </div>
                      {!note.deleted && (
                        confirmDelId === note.id ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ background: '#b93829', color: '#fff', borderColor: '#b93829', padding: '0.18rem 0.45rem', fontSize: '0.7rem' }}
                            onClick={() => {
                              onDeleteNote(book.id, note.id);
                              setConfirmDelId(null);
                            }}
                          >
                            Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label="Delete comment"
                            style={{ padding: '0.2rem' }}
                            onClick={() => setConfirmDelId(note.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        )
                      )}
                    </div>
                  ))}

                  <div style={{ display: 'flex', gap: '0.4rem', marginBlockStart: '0.2rem' }}>
                    <input
                      type="text"
                      placeholder={`Add a note on Page ${currentPage}…`}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handlePostPageNote(); }}
                      style={{
                        flex: 1,
                        padding: '0.42rem 0.65rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border-strong)',
                        background: 'var(--bg-card)',
                        fontSize: '0.82rem',
                      }}
                    />
                    <button type="button" className="btn btn-primary btn-sm" onClick={handlePostPageNote}>
                      Post
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Bottom Page Pagination Bar */}
          {pageCount > 1 && (
            <div className="pdf-page-footer">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage <= 1}
              >
                <ChevronLeft size={14} /> Previous Page
              </button>
              <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                Page <strong>{currentPage}</strong> of <strong>{pageCount}</strong> · Select text to highlight or discuss
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage >= pageCount}
              >
                Next Page <ChevronRight size={14} />
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
