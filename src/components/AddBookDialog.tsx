import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  BookPlus,
  Camera,
  CheckCircle2,
  FileText,
  FolderPlus,
  Globe,
  Library,
  Tablet,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { OrganicThreadMark } from './BrandMarks';
import type { Book, BookChapter, Collection, InlineNote, ReaderBlock, ReadingMode, SourceType, SupportedLanguageCode } from '../types/mempa';
import { SOURCE_TYPE_META } from '../lib/coach';
import { flattenCollectionOptions } from '../lib/collections';
import { addTagToList, collectLibraryTags, removeTagFromList } from '../lib/tags';
import {
  buildMarginInlineNotes,
  generateCuriosityHook,
  importWebUrlAsBook,
  parsePlainTextToBlocks,
  scanBookPageWithVision,
  suggestCollectionWithPrism,
} from '../lib/sarvamApi';
import {
  parseEpubFile,
  parseGoodreadsCsv,
  parseKindleExport,
  SAMPLE_KINDLE_CLIPPINGS,
} from '../lib/importers';
import { inspectPdfInBrowser } from '../lib/pdfExtract';
import { savePdfBinary } from '../lib/pdfStore';

export type ImportSourceTab = 'pdf' | 'physical' | 'kindle' | 'epub' | 'url' | 'paste';

type AddBookDialogProps = {
  open: boolean;
  initialMode?: ImportSourceTab;
  defaultReadingMode?: ReadingMode;
  collections: Collection[];
  defaultCollectionId?: string | null;
  onCreateCollection: (name: string, parentId?: string | null, tone?: Book['coverTone']) => string;
  books: Book[];
  defaultTargetBookId?: string;
  onClose: () => void;
  onAddNewBooks: (books: Book[], sourceLabel: string, isScanOrPdf?: boolean) => void;
  onAppendChapter: (
    bookId: string,
    chapter: BookChapter,
    extraNotes: InlineNote[],
    extraHighlights: string[],
    isScanOrPdf?: boolean,
  ) => void;
};

const COVER_TONES: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

const TONE_SWATCH: Record<Book['coverTone'], { label: string; hex: string }> = {
  forest: { label: 'Forest', hex: '#176B53' },
  amber: { label: 'Amber', hex: '#D9822B' },
  terracotta: { label: 'Terracotta', hex: '#D45B43' },
  indigo: { label: 'Indigo', hex: '#38558C' },
  plum: { label: 'Plum', hex: '#894579' },
};

const GENRE_PRESETS = [
  'Non-Fiction',
  'Fiction',
  'Biography',
  'Textbook',
  'History',
  'Poetry',
  'Indian Classic',
];

const EXPLAIN_LANG_OPTIONS: Array<{ code: '' | SupportedLanguageCode; label: string }> = [
  { code: '', label: 'Use global default' },
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { code: 'kn-IN', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)' },
  { code: 'bn-IN', label: 'Bengali (বাংলা)' },
  { code: 'mr-IN', label: 'Marathi (मराठी)' },
];

function normalizeUrlForCompare(raw: string): string {
  try {
    const u = new URL(raw.trim());
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return raw.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
  }
}

async function svgUrlToPngBase64(svgUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 900;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas unavailable'));
      ctx.drawImage(img, 0, 0, 1200, 900);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Could not load sample image'));
    img.src = svgUrl;
  });
}

function extractKeyterms(title: string, blocks: ReaderBlock[]): string[] {
  const stop = new Set(['chapter', 'about', 'their', 'which', 'there', 'where', 'these', 'those', 'being', 'would', 'could', 'should', 'through']);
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

export function AddBookDialog({
  open,
  initialMode = 'pdf',
  defaultReadingMode = 'remember',
  collections,
  defaultCollectionId = null,
  onCreateCollection,
  books,
  defaultTargetBookId = 'new',
  onClose,
  onAddNewBooks,
  onAppendChapter,
}: AddBookDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const [tab, setTab] = useState<ImportSourceTab>(initialMode === 'epub' ? 'kindle' : initialMode);
  const [sourceType, setSourceType] = useState<SourceType>('book_nonfiction');
  const [targetBookId, setTargetBookId] = useState<string>(defaultTargetBookId);
  const [readingMode, setReadingMode] = useState<ReadingMode>(defaultReadingMode);
  const [userPickedMode, setUserPickedMode] = useState(false);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>(defaultCollectionId || '__auto__');
  const [userPickedCol, setUserPickedCol] = useState(false);
  const [suggestedCol, setSuggestedCol] = useState<{
    collectionId: string;
    label: string;
    needsNew: boolean;
    suggestedNewName?: string;
  } | null>(null);
  const [suggestingCol, setSuggestingCol] = useState(false);
  const [creatingCol, setCreatingCol] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColParentId, setNewColParentId] = useState('');
  const [language, setLanguage] = useState<'auto' | Book['language']>('auto');
  const [explainAudioLanguage, setExplainAudioLanguage] = useState<'' | SupportedLanguageCode>('');
  const [physicalTone, setPhysicalTone] = useState<Book['coverTone']>('forest');
  const [coverQuoteInput, setCoverQuoteInput] = useState('');
  const [itemTags, setItemTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');

  const libraryTagSuggestions = useMemo(
    () => collectLibraryTags(books).slice(0, 8).map((t) => t.tag),
    [books],
  );

  const collectionOptions = useMemo(
    () => flattenCollectionOptions(collections, books),
    [collections, books],
  );

  // PDF / Book Photo state
  const [previewUrl, setPreviewUrl] = useState('');
  const [fileBase64, setFileBase64] = useState('');
  const [pdfBuffer, setPdfBuffer] = useState<ArrayBuffer | null>(null);
  const [filename, setFilename] = useState('book-page.png');
  const [mimeType, setMimeType] = useState('image/png');
  const [contentType, setContentType] = useState<'mixed' | 'printed' | 'handwritten'>('printed');
  const [isSample, setIsSample] = useState(false);

  // Kindle / EPUB / Goodreads batch preview
  const [importedBooks, setImportedBooks] = useState<Book[]>([]);
  const [kindleRawText, setKindleRawText] = useState('');

  // URL state
  const [urlInput, setUrlInput] = useState('');

  // Paste / Metadata / Physical Book state
  const [bookTitleInput, setBookTitleInput] = useState('');
  const [authorInput, setAuthorInput] = useState('');
  const [chapterTitleInput, setChapterTitleInput] = useState('');
  const [categoryInput, setCategoryInput] = useState('Non-Fiction');
  const [totalPagesInput, setTotalPagesInput] = useState('320');
  const [currentPageInput, setCurrentPageInput] = useState('0');
  const [isbnInput, setIsbnInput] = useState('');
  const [publisherInput, setPublisherInput] = useState('');
  const [shelfLocationInput, setShelfLocationInput] = useState('');
  const [pasteText, setPasteText] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [extracted, setExtracted] = useState<{
    title: string;
    author: string;
    chapterTitle: string;
    sourceUrl?: string;
    heroImage?: string;
    coverImage?: string;
    detectedLanguage?: Book['language'];
    pageCount?: number;
    pdfStorageKey?: string;
    blocks: ReaderBlock[];
    marginNotes: Array<{ id: string; blockId?: string; text: string; source: 'handwritten-margin' }>;
    highlights: string[];
  } | null>(null);

  const resolveCollectionDefaultMode = (colId: string): ReadingMode | null => {
    if (!colId) return null;
    const byId = new Map(collections.map((c) => [c.id, c]));
    const visited = new Set<string>();
    let curr = byId.get(colId);
    while (curr && !visited.has(curr.id)) {
      visited.add(curr.id);
      if (curr.defaultReadingMode) return curr.defaultReadingMode;
      curr = curr.parentId ? byId.get(curr.parentId) : undefined;
    }
    return null;
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const startTab = initialMode === 'epub' ? 'kindle' : initialMode;
      setTab(startTab);
      setSourceType(
        startTab === 'physical'
          ? 'physical_book'
          : startTab === 'url'
            ? 'article_essay'
            : 'book_nonfiction',
      );
      setTargetBookId(defaultTargetBookId);
      const initialColId = defaultCollectionId || '__auto__';
      setSelectedCollectionId(initialColId);
      setReadingMode(
        (defaultCollectionId ? resolveCollectionDefaultMode(defaultCollectionId) : null) || defaultReadingMode,
      );
      setUserPickedMode(false);
      setUserPickedCol(Boolean(defaultCollectionId));
      setSuggestedCol(null);
      setCreatingCol(false);
      setNewColName('');
      setNewColParentId(defaultCollectionId || '');
      setExplainAudioLanguage('');
      setPhysicalTone(COVER_TONES[books.length % COVER_TONES.length]);
      setCoverQuoteInput('');
      setItemTags([]);
      setTagDraft('');
      setError('');
      setExtracted(null);
      setImportedBooks([]);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialMode, defaultTargetBookId, defaultCollectionId, defaultReadingMode, collections, books.length]);

  // Sync reading style automatically when the chosen collection carries its own default style
  useEffect(() => {
    if (!open || targetBookId !== 'new' || userPickedMode) return;
    if (!selectedCollectionId || selectedCollectionId === '__auto__') return;
    const colMode = resolveCollectionDefaultMode(selectedCollectionId);
    if (colMode) setReadingMode(colMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCollectionId, open, targetBookId, userPickedMode]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => { pressedOutside = isOutside(e); };
    const onUp = (e: PointerEvent) => { if (pressedOutside && isOutside(e)) dialog.close(); };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const switchTab = (next: ImportSourceTab) => {
    const resolved = next === 'epub' ? 'kindle' : next;
    setTab(resolved);
    setSourceType(
      resolved === 'physical'
        ? 'physical_book'
        : resolved === 'url'
          ? 'article_essay'
          : 'book_nonfiction',
    );
    setError('');
    setExtracted(null);
    setImportedBooks([]);
  };

  const duplicateUrlMatch = useMemo(() => {
    if (tab !== 'url' || !urlInput.trim()) return null;
    const norm = normalizeUrlForCompare(urlInput);
    if (norm.length < 6) return null;
    return books.find((b) => b.sourceUrl && normalizeUrlForCompare(b.sourceUrl) === norm) || null;
  }, [tab, urlInput, books]);

  const resolveAutoCollectionId = async (sampleItem: {
    title: string;
    author: string;
    sourceKind: Book['sourceKind'];
    category: string;
    excerpt?: string;
  }): Promise<string | null> => {
    if (selectedCollectionId && selectedCollectionId !== '__auto__') {
      return selectedCollectionId;
    }
    if (suggestedCol?.collectionId && !suggestedCol.needsNew) {
      return suggestedCol.collectionId;
    }
    if (collectionOptions.length === 0) return null;
    try {
      const res = await suggestCollectionWithPrism({
        item: sampleItem,
        collections: collectionOptions.map((o) => ({ id: o.id, path: o.label })),
      });
      const bestId = res.answers.best_collection?.choice || '';
      const matched = collectionOptions.find((o) => o.id === bestId);
      if (matched) return matched.id;
    } catch {
      // fall through to heuristic match
    }
    if (sampleItem.sourceKind === 'web-article') {
      return collections.find((c) => c.id === 'col-articles' || /article|essay/i.test(c.name))?.id || null;
    }
    return null;
  };

  // Automatically recommend the best matching nested collection when content is extracted or imported
  useEffect(() => {
    if (!open || targetBookId !== 'new' || userPickedCol) return;
    const sampleItem = extracted
      ? {
          title: extracted.title,
          author: extracted.author,
          sourceKind: (tab === 'url' ? 'web-article' : tab === 'pdf' ? 'scanned-page' : 'book') as Book['sourceKind'],
          category: categoryInput,
          excerpt: extracted.blocks.slice(0, 3).map((b) => b.text).join(' ').slice(0, 360),
        }
      : importedBooks[0]
        ? {
            title: importedBooks[0].title,
            author: importedBooks[0].author,
            sourceKind: importedBooks[0].sourceKind,
            category: importedBooks[0].category,
            excerpt: importedBooks[0].coverQuote,
          }
        : null;

    if (!sampleItem || !sampleItem.title) return;
    let cancelled = false;
    setSuggestingCol(true);
    suggestCollectionWithPrism({
      item: sampleItem,
      collections: collectionOptions.map((o) => ({ id: o.id, path: o.label })),
    })
      .then((res) => {
        if (cancelled) return;
        const bestId = res.answers.best_collection?.choice || '';
        const fitScore = res.answers.fit_quality?.score ?? 0;
        const needsNew = (res.answers.needs_new_collection?.noul ?? 0) >= 0.62 || fitScore < 2.0;
        const matchedOpt = collectionOptions.find((o) => o.id === bestId);

        if (!needsNew && matchedOpt) {
          setSelectedCollectionId(matchedOpt.id);
          setSuggestedCol({
            collectionId: matchedOpt.id,
            label: matchedOpt.label,
            needsNew: false,
          });
        } else {
          const cleanName =
            sampleItem.category && !/^reading|non-fiction|pdf book$/i.test(sampleItem.category)
              ? sampleItem.category
              : sampleItem.sourceKind === 'web-article'
                ? 'Saved Articles'
                : sampleItem.title.split(/[:—–-]/)[0].trim().slice(0, 26);
          setSuggestedCol({
            collectionId: matchedOpt?.id || '',
            label: matchedOpt?.label || '',
            needsNew: true,
            suggestedNewName: cleanName,
          });
        }
      })
      .catch(() => {
        // silent fallback
      })
      .finally(() => {
        if (!cancelled) setSuggestingCol(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, targetBookId, userPickedCol, extracted, importedBooks, tab, categoryInput, collectionOptions]);

  const handleQuickCreateCollection = () => {
    const cleaned = newColName.trim();
    if (!cleaned) return;
    const tone = COVER_TONES[collections.length % COVER_TONES.length];
    const createdId = onCreateCollection(cleaned, newColParentId || null, tone);
    if (createdId) {
      setSelectedCollectionId(createdId);
      setUserPickedCol(true);
      setSuggestedCol(null);
    }
    setNewColName('');
    setCreatingCol(false);
  };

  const handlePdfOrPhotoFile = async (file?: File) => {
    if (!file) return;
    setError('');
    setExtracted(null);
    setIsSample(false);
    setFilename(file.name);
    const isPdfFile = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    setMimeType(file.type || (isPdfFile ? 'application/pdf' : 'image/png'));
    setContentType(isPdfFile ? 'printed' : 'mixed');
    if (/[\u0900-\u097F]/.test(file.name)) setLanguage('hi-IN');

    if (isPdfFile) {
      setBusy(true);
      setFileBase64('');
      try {
        const buffer = await file.arrayBuffer();
        setPdfBuffer(buffer);
        const info = await inspectPdfInBrowser(buffer, file.name);
        if (info.coverImage) setPreviewUrl(info.coverImage);
        const pdfKey = `pdf-${Date.now()}`;
        await savePdfBinary(pdfKey, buffer);
        setExtracted({
          title: bookTitleInput.trim() || info.title,
          author: authorInput.trim() || info.author,
          chapterTitle: chapterTitleInput.trim() || `${info.pageCount} pages · PDF`,
          coverImage: info.coverImage,
          detectedLanguage: info.detectedLanguage,
          pageCount: info.pageCount,
          pdfStorageKey: pdfKey,
          blocks: info.blocks,
          marginNotes: [],
          highlights: [],
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not open this PDF file.');
      } finally {
        setBusy(false);
      }
      return;
    }

    setPdfBuffer(null);
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      setFileBase64(url);
      setPreviewUrl(file.type.startsWith('image/') ? url : '');
    };
    reader.readAsDataURL(file);
  };

  const handleLoadSamplePage = async () => {
    setError('');
    setExtracted(null);
    setIsSample(true);
    setFilename('paperback-page-with-notes.png');
    setMimeType('image/png');
    setContentType('mixed');
    const sampleSvgUrl = `${import.meta.env.BASE_URL}demo/sample-book-page.svg`;
    setPreviewUrl(sampleSvgUrl);
    try {
      const png = await svgUrlToPngBase64(sampleSvgUrl);
      setFileBase64(png);
    } catch {
      setFileBase64('');
    }
  };

  const handleKindleFile = (file?: File) => {
    if (!file) return;
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setKindleRawText(text);
      const parsed = parseKindleExport(text, file.name, books.length);
      if (parsed.length === 0) {
        setError('Could not find highlights in that Kindle file. Try My Clippings.txt or Kindle Notebook HTML/CSV export.');
        return;
      }
      setImportedBooks(parsed);
    };
    reader.readAsText(file);
  };

  const handleParseKindlePaste = (raw = kindleRawText) => {
    setError('');
    const parsed = parseKindleExport(raw, 'My Clippings.txt', books.length);
    if (parsed.length === 0) {
      setError('No Kindle clippings found. Paste entries from My Clippings.txt (separated by ==========) or upload an HTML/CSV export.');
      return;
    }
    setImportedBooks(parsed);
  };

  const handleEpubOrGoodreadsFile = async (file?: File) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.epub')) {
        const epubBook = await parseEpubFile(file, books.length);
        setImportedBooks([epubBook]);
      } else if (lower.endsWith('.csv')) {
        const text = await file.text();
        const grBooks = parseGoodreadsCsv(text, books.length);
        if (grBooks.length === 0) throw new Error('No books found in that Goodreads CSV file.');
        setImportedBooks(grBooks);
      } else {
        const text = await file.text();
        const blocks = parsePlainTextToBlocks(text);
        if (blocks.length === 0) throw new Error('File had no readable paragraphs.');
        const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        const chId = `imp-ch-${Date.now()}`;
        setImportedBooks([
          {
            id: `book-imp-${Date.now()}`,
            title: cleanTitle,
            author: 'Imported Library',
            chapterTitle: 'Imported Notes & Highlights',
            category: 'Imported Reading',
            language: language === 'auto' ? 'en-IN' : language,
            languageLabel: 'Imported',
            coverTone: COVER_TONES[books.length % COVER_TONES.length],
            coverQuote: blocks[0].text,
            sourceKind: 'book',
            progressPct: 0,
            minutesLeft: Math.max(3, Math.round(blocks.length * 0.9)),
            retentionPct: null,
            nextReviewDays: 1,
            dueForRecall: false,
            curiosityHook: `Ready to revisit your notes from “${cleanTitle}”?`,
            reminderTime: '20:30',
            keyterms: extractKeyterms(cleanTitle, blocks),
            activeChapterId: chId,
            chapters: [{ id: chId, title: 'Chapter 1', minutes: 5, completed: false, blocks }],
            blocks,
            highlights: [],
            notes: [],
          },
        ]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import that file.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunExtraction = async () => {
    setError('');
    setBusy(true);
    try {
      if (tab === 'pdf') {
        const res = await scanBookPageWithVision({
          fileBase64,
          filename,
          mimeType,
          language,
          contentType,
          isSampleDemo: isSample,
        });
        const detectedLang = (res.detectedLanguage || (language === 'auto' ? 'en-IN' : language)) as Book['language'];
        setExtracted({
          title: bookTitleInput.trim() || res.title || filename.replace(/\.[^.]+$/, ''),
          author: authorInput.trim() || (isSample ? 'Eric Jorgenson' : mimeType === 'application/pdf' ? 'PDF Document' : 'Paperback Scan'),
          chapterTitle: chapterTitleInput.trim() || res.title || filename.replace(/\.[^.]+$/, ''),
          detectedLanguage: detectedLang,
          pageCount: res.pageCount,
          coverImage: res.coverImage,
          blocks: res.blocks,
          marginNotes: res.marginNotes,
          highlights: res.highlights,
        });
      } else if (tab === 'url') {
        const res = await importWebUrlAsBook(urlInput);
        setExtracted({
          title: bookTitleInput.trim() || res.title,
          author: authorInput.trim() || res.author,
          chapterTitle: chapterTitleInput.trim() || res.title,
          sourceUrl: res.url,
          heroImage: res.heroImage,
          coverImage: res.coverImage,
          blocks: res.blocks,
          marginNotes: [],
          highlights: [],
        });
      } else if (tab === 'paste') {
        const blocks = parsePlainTextToBlocks(pasteText);
        if (blocks.length === 0) throw new Error('Paste at least one paragraph of book or chapter text.');
        const firstHeading = blocks.find((b) => b.type === 'heading')?.text;
        setExtracted({
          title: bookTitleInput.trim() || firstHeading || 'Untitled Reading',
          author: authorInput.trim() || 'Personal Library',
          chapterTitle: chapterTitleInput.trim() || firstHeading || 'Chapter 1',
          blocks,
          marginNotes: [],
          highlights: [],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import content.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePhysicalBook = async () => {
    const cleanTitle = bookTitleInput.trim();
    if (!cleanTitle) {
      setError('Enter the book title to add your physical book.');
      return;
    }
    setBusy(true);
    setError('');
    const totalPages = Math.max(1, Number(totalPagesInput) || 280);
    const currentPage = Math.max(0, Math.min(totalPages, Number(currentPageInput) || 0));
    const pct = Math.min(100, Math.round((currentPage / totalPages) * 100));
    const resolvedLang: SupportedLanguageCode = language === 'auto' ? 'en-IN' : language;
    const resolvedColId = await resolveAutoCollectionId({
      title: cleanTitle,
      author: authorInput.trim() || 'Physical Edition',
      sourceKind: 'book',
      category: categoryInput.trim() || 'Non-Fiction',
      excerpt: coverQuoteInput.trim(),
    });
    const chId = `phys-ch-${Date.now()}`;
    const chTitle = chapterTitleInput.trim() || (currentPage > 0 ? `Around Page ${currentPage}` : 'Chapter 1');
    const starterBlock: ReaderBlock = {
      id: `phys-b-${Date.now()}`,
      type: 'paragraph',
      text: `Physical book companion for “${cleanTitle}”. Log page progress, scan key pages with your camera, capture quotes with page numbers, and run voice recalls as you read.`,
    };
    const draftBook: Book = {
      id: `book-phys-${Date.now()}`,
      title: cleanTitle,
      author: authorInput.trim() || 'Physical Edition',
      chapterTitle: chTitle,
      category: categoryInput.trim() || 'Non-Fiction',
      language: resolvedLang,
      sourceLanguage: resolvedLang,
      ...(explainAudioLanguage
        ? {
            preferredExplanationLanguage: explainAudioLanguage,
            preferredAudioLanguage: explainAudioLanguage,
          }
        : {}),
      languageLabel: 'Physical Book',
      coverTone: physicalTone,
      coverQuote: coverQuoteInput.trim() || `Currently on page ${currentPage} of ${totalPages}.`,
      sourceKind: 'book',
      format: 'physical_book',
      sourceType: sourceType === 'fiction' ? 'fiction' : 'physical_book',
      totalPages,
      currentPage,
      bookMetadata: {
        ...(isbnInput.trim() ? { isbn: isbnInput.trim() } : {}),
        ...(publisherInput.trim() ? { publisher: publisherInput.trim() } : {}),
        ...(shelfLocationInput.trim() ? { shelfLocation: shelfLocationInput.trim() } : {}),
      },
      collectionId: resolvedColId,
      collectionIds: resolvedColId ? [resolvedColId] : [],
      firstEncounteredAt: new Date().toISOString(),
      ...(itemTags.length > 0 || tagDraft.trim()
        ? { tags: addTagToList(itemTags, tagDraft) }
        : {}),
      progressPct: pct,
      finished: currentPage >= totalPages,
      minutesLeft: Math.max(0, Math.round((totalPages - currentPage) * 1.5)),
      retentionPct: null,
      nextReviewDays: 1,
      dueForRecall: false,
      readingMode,
      curiosityHook: `What key idea around page ${Math.max(1, currentPage)} in “${cleanTitle}” is worth remembering tonight?`,
      reminderTime: '20:30',
      keyterms: extractKeyterms(cleanTitle, [starterBlock]),
      activeChapterId: chId,
      chapters: [{ id: chId, title: chTitle, minutes: 10, completed: false, blocks: [starterBlock] }],
      blocks: [starterBlock],
      highlights: [],
      notes: [],
    };
    onAddNewBooks([draftBook], 'Physical Book Added', false);
    setBusy(false);
    onClose();
  };

  const handleSaveBatch = async () => {
    if (importedBooks.length === 0) return;
    setBusy(true);
    const label =
      importedBooks[0]?.languageLabel.includes('EPUB')
        ? `Imported EPUB “${importedBooks[0].title}”`
        : `Imported ${importedBooks.length} book${importedBooks.length > 1 ? 's' : ''}`;
    const resolvedColId = await resolveAutoCollectionId({
      title: importedBooks[0].title,
      author: importedBooks[0].author,
      sourceKind: importedBooks[0].sourceKind,
      category: importedBooks[0].category,
      excerpt: importedBooks[0].coverQuote,
    });
    const stamped = importedBooks.map((b) => ({
      ...b,
      format: b.languageLabel.toLowerCase().includes('epub')
        ? ('epub' as const)
        : b.languageLabel.toLowerCase().includes('kindle')
          ? ('kindle' as const)
          : b.format || ('digital_book' as const),
      ...(explainAudioLanguage
        ? {
            preferredExplanationLanguage: explainAudioLanguage,
            preferredAudioLanguage: explainAudioLanguage,
          }
        : {}),
      readingMode,
      sourceType,
      collectionId: resolvedColId,
      collectionIds: resolvedColId ? [resolvedColId] : [],
      firstEncounteredAt: new Date().toISOString(),
      ...(itemTags.length > 0 || tagDraft.trim()
        ? { tags: addTagToList(itemTags, tagDraft) }
        : {}),
      dueForRecall: false,
    }));
    onAddNewBooks(stamped, label, false);
    setBusy(false);
    onClose();
  };

  const handleSaveExtracted = async () => {
    if (!extracted) return;
    setBusy(true);
    const wordCount = extracted.blocks.reduce((sum, b) => sum + b.text.split(/\s+/).length, 0);
    const estMinutes = Math.max(2, Math.round(wordCount / 180));
    const chapterId = `ch-${Date.now()}`;
    const chapter: BookChapter = {
      id: chapterId,
      title: extracted.chapterTitle,
      minutes: estMinutes,
      completed: false,
      blocks: extracted.blocks,
      heroImage: extracted.heroImage,
      scannedImageUrl: tab === 'pdf' && previewUrl ? previewUrl : undefined,
    };
    const fallbackBlockId =
      extracted.blocks.find((b) => b.type !== 'heading')?.id || extracted.blocks[0]?.id || 'b-1';
    const inlineNotes = buildMarginInlineNotes(extracted.marginNotes, fallbackBlockId);

    if (targetBookId !== 'new') {
      onAppendChapter(targetBookId, chapter, inlineNotes, extracted.highlights, tab === 'pdf');
      setBusy(false);
      onClose();
      return;
    }

    const coverTone = COVER_TONES[books.length % COVER_TONES.length];
    const resolvedLang: Book['language'] =
      extracted.detectedLanguage ||
      (language === 'auto'
        ? /[\u0900-\u097F]/.test(extracted.blocks.slice(0, 6).map((b) => b.text).join(' '))
          ? 'hi-IN'
          : 'en-IN'
        : language);
    const langLabel =
      resolvedLang === 'hi-IN'
        ? 'Hindi'
        : resolvedLang === 'ta-IN'
          ? 'Tamil'
          : resolvedLang === 'bn-IN'
            ? 'Bengali'
            : resolvedLang === 'mr-IN'
              ? 'Marathi'
              : 'English';
    const isPdf = mimeType === 'application/pdf';

    const resolvedColId = await resolveAutoCollectionId({
      title: extracted.title,
      author: extracted.author,
      sourceKind: tab === 'pdf' ? 'scanned-page' : tab === 'url' ? 'web-article' : 'book',
      category: categoryInput.trim() || (isPdf ? 'PDF Book' : 'Reading'),
      excerpt: extracted.blocks.slice(0, 3).map((b) => b.text).join(' ').slice(0, 320),
    });

    const draftBook: Book = {
      id: `book-${Date.now()}`,
      title: extracted.title,
      author: extracted.author,
      chapterTitle: extracted.chapterTitle,
      category: categoryInput.trim() || (isPdf ? 'PDF Book' : 'Reading'),
      language: resolvedLang,
      sourceLanguage: resolvedLang,
      ...(explainAudioLanguage
        ? {
            preferredExplanationLanguage: explainAudioLanguage,
            preferredAudioLanguage: explainAudioLanguage,
          }
        : {}),
      languageLabel: tab === 'pdf' ? (isPdf ? `${langLabel} · PDF` : `${langLabel} · Scanned`) : tab === 'url' ? `${langLabel} · Web` : langLabel,
      coverTone,
      coverImage: extracted.coverImage,
      coverQuote: extracted.blocks.find((b) => b.type === 'paragraph' || b.type === 'quote')?.text || extracted.title,
      sourceKind: tab === 'pdf' ? 'scanned-page' : tab === 'url' ? 'web-article' : 'book',
      format: tab === 'pdf' ? (isPdf ? 'pdf' : 'scanned_page') : tab === 'url' ? 'web_article' : 'digital_book',
      sourceType,
      totalPages: extracted.pageCount,
      sourceUrl: extracted.sourceUrl,
      progressPct: 0,
      minutesLeft: estMinutes,
      retentionPct: null,
      nextReviewDays: 1,
      dueForRecall: false,
      readingMode,
      collectionId: resolvedColId,
      collectionIds: resolvedColId ? [resolvedColId] : [],
      firstEncounteredAt: new Date().toISOString(),
      ...(itemTags.length > 0 || tagDraft.trim()
        ? { tags: addTagToList(itemTags, tagDraft) }
        : {}),
      curiosityHook: `What single insight in “${extracted.title}” could shift how you think this week?`,
      reminderTime: '20:30',
      keyterms: extractKeyterms(extracted.title, extracted.blocks),
      activeChapterId: chapterId,
      chapters: [chapter],
      blocks: extracted.blocks,
      highlights: extracted.highlights,
      pdfStorageKey: extracted.pdfStorageKey,
      pdfPageCount: extracted.pageCount,
      pdfHighlights: [],
      notes: inlineNotes,
      scannedImageUrl: extracted.pdfStorageKey ? undefined : chapter.scannedImageUrl,
    };

    try {
      const hookRes = await generateCuriosityHook(draftBook);
      if (hookRes.hook) draftBook.curiosityHook = hookRes.hook;
    } catch {
      // keep default hook
    }

    const label =
      tab === 'pdf'
        ? isPdf
          ? 'PDF Imported'
          : 'Book Page Scanned'
        : tab === 'url'
          ? 'Article Imported'
          : 'Book Added';
    onAddNewBooks([draftBook], label, tab === 'pdf');
    setBusy(false);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <div>
          <div className="section-kicker">Books, PDFs, Research Papers, EPUBs &amp; Web Articles</div>
          <h1 id={titleId} className="dialog-title">
            Add Content
          </h1>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close add book dialog">
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body">
        {/* Cleaner 5-Tab Source Picker */}
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button type="button" className={`btn btn-sm ${tab === 'physical' ? 'btn-primary' : ''}`} onClick={() => switchTab('physical')}>
            <BookMarked size={14} /> Physical Book
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'pdf' ? 'btn-primary' : ''}`} onClick={() => switchTab('pdf')}>
            <Camera size={14} /> PDF &amp; Page Scan
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'url' ? 'btn-primary' : ''}`} onClick={() => switchTab('url')}>
            <Globe size={14} /> Web Link
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'kindle' || tab === 'epub' ? 'btn-primary' : ''}`} onClick={() => switchTab('kindle')}>
            <Tablet size={14} /> Kindle &amp; Imports
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'paste' ? 'btn-primary' : ''}`} onClick={() => switchTab('paste')}>
            <Type size={14} /> Paste Text
          </button>
        </div>

        {/* TAB 1: PDF & PAGE SCAN */}
        {tab === 'pdf' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.6rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', fontWeight: 600 }}>
                Save To
                <select
                  value={targetBookId}
                  onChange={(e) => setTargetBookId(e.target.value)}
                  style={{ padding: '0.45rem 0.6rem', borderRadius: '9px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)' }}
                >
                  <option value="new">+ New Book or PDF</option>
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.format === 'physical_book' ? `Attach Page Scan → ${b.title} (Physical)` : `Append Chapter → ${b.title}`}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', fontWeight: 600 }}>
                Book Language
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as 'auto' | Book['language'])}
                  style={{ padding: '0.45rem 0.6rem', borderRadius: '9px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)' }}
                >
                  <option value="auto">Auto-detect (Indian Languages + English)</option>
                  <option value="en-IN">English</option>
                  <option value="hi-IN">Hindi (हिन्दी)</option>
                  <option value="kn-IN">Kannada (ಕನ್ನಡ)</option>
                  <option value="ta-IN">Tamil (தமிழ்)</option>
                  <option value="te-IN">Telugu (తెలుగు)</option>
                  <option value="bn-IN">Bengali (বাংলা)</option>
                  <option value="mr-IN">Marathi (मराठी)</option>
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', fontWeight: 600 }}>
                Explain &amp; Audio Language
                <select
                  value={explainAudioLanguage}
                  onChange={(e) => setExplainAudioLanguage(e.target.value as '' | SupportedLanguageCode)}
                  style={{ padding: '0.45rem 0.6rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)' }}
                >
                  {EXPLAIN_LANG_OPTIONS.map((opt) => (
                    <option key={opt.code || 'default'} value={opt.code}>{opt.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Upload PDF or Book Photo
                <input
                  type="file"
                  accept=".pdf,application/pdf,image/*"
                  capture="environment"
                  onChange={(e) => handlePdfOrPhotoFile(e.target.files?.[0])}
                  style={{ display: 'none' }}
                />
              </label>
              <button type="button" className="btn btn-amber btn-sm" onClick={handleLoadSamplePage}>
                <OrganicThreadMark state="connected" size="sm" /> Try Sample Book Page
              </button>
              <select
                aria-label="Page content style"
                value={contentType}
                onChange={(e) => setContentType(e.target.value as typeof contentType)}
                style={{ padding: '0.35rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', fontSize: '0.78rem', marginInlineStart: 'auto' }}
              >
                <option value="mixed">Printed + Handwritten Notes</option>
                <option value="printed">Printed PDF / Book</option>
                <option value="handwritten">Handwritten Notebook</option>
              </select>
            </div>

            {previewUrl ? (
              <div style={{ borderRadius: '12px', overflow: 'clip', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)' }}>
                <img src={previewUrl} alt="Selected book page" style={{ inlineSize: '100%', maxBlockSize: '220px', objectFit: 'contain' }} />
              </div>
            ) : fileBase64 ? (
              <div className="surface-card" style={{ padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.84rem' }}>
                <FileText size={16} color="#235D46" /> Ready to import PDF: <strong>{filename}</strong>
              </div>
            ) : (
              <div style={{ padding: '1.4rem', borderRadius: '12px', border: '1.5px dashed var(--border-strong)', textAlign: 'center', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                Drop any <strong>.pdf</strong> book chapter or snap a photo of a printed page—handwritten margin notes are saved automatically.
              </div>
            )}
          </div>
        )}

        {/* TAB 1B: PHYSICAL PAPERBACK / HARDCOVER BOOK */}
        {tab === 'physical' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div className="surface-card" style={{ padding: '0.78rem 0.95rem', background: 'var(--bg-paper)', fontSize: '0.8rem', color: 'var(--ink-secondary)', lineHeight: 1.48 }}>
              Track a paperback or hardcover without uploading a PDF first. Log pages as you read, attach camera page scans anytime, and anchor voice takeaways to exact chapters and page numbers.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.55rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.75rem', fontWeight: 600 }}>
                Book Title *
                <input
                  type="text"
                  placeholder="e.g., The Beginning of Infinity"
                  value={bookTitleInput}
                  onChange={(e) => setBookTitleInput(e.target.value)}
                  style={{ padding: '0.48rem 0.68rem', borderRadius: '9px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.84rem' }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.75rem', fontWeight: 600 }}>
                Author
                <input
                  type="text"
                  placeholder="e.g., David Deutsch"
                  value={authorInput}
                  onChange={(e) => setAuthorInput(e.target.value)}
                  style={{ padding: '0.48rem 0.68rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.84rem' }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.75rem', fontWeight: 600 }}>
                Genre
                <input
                  type="text"
                  list="mempa-genre-presets"
                  placeholder="e.g., Non-Fiction, Fiction, History"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  style={{ padding: '0.48rem 0.68rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.84rem' }}
                />
                <datalist id="mempa-genre-presets">
                  {GENRE_PRESETS.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '0.55rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.75rem', fontWeight: 600 }}>
                Total Pages
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={totalPagesInput}
                  onChange={(e) => setTotalPagesInput(e.target.value)}
                  style={{ padding: '0.46rem 0.65rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.84rem' }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.75rem', fontWeight: 600 }}>
                Current Page
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={currentPageInput}
                  onChange={(e) => setCurrentPageInput(e.target.value)}
                  style={{ padding: '0.46rem 0.65rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.84rem' }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.75rem', fontWeight: 600 }}>
                Book Language
                <select
                  value={language === 'auto' ? 'en-IN' : language}
                  onChange={(e) => setLanguage(e.target.value as SupportedLanguageCode)}
                  style={{ padding: '0.46rem 0.55rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.82rem' }}
                >
                  <option value="en-IN">English</option>
                  <option value="hi-IN">Hindi (हिन्दी)</option>
                  <option value="kn-IN">Kannada (ಕನ್ನಡ)</option>
                  <option value="ta-IN">Tamil (தமிழ்)</option>
                  <option value="te-IN">Telugu (తెలుగు)</option>
                  <option value="bn-IN">Bengali (বাংলা)</option>
                  <option value="mr-IN">Marathi (मराठी)</option>
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.75rem', fontWeight: 600 }}>
                Explain &amp; Audio
                <select
                  value={explainAudioLanguage}
                  onChange={(e) => setExplainAudioLanguage(e.target.value as '' | SupportedLanguageCode)}
                  style={{ padding: '0.46rem 0.55rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.82rem' }}
                >
                  {EXPLAIN_LANG_OPTIONS.map((opt) => (
                    <option key={opt.code || 'default'} value={opt.code}>{opt.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>Cover color:</span>
                {COVER_TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-label={`Cover color ${TONE_SWATCH[t].label}`}
                    aria-pressed={physicalTone === t}
                    onClick={() => setPhysicalTone(t)}
                    style={{
                      inlineSize: '22px',
                      blockSize: '22px',
                      borderRadius: '999px',
                      background: TONE_SWATCH[t].hex,
                      border: physicalTone === t ? '2.5px solid var(--ink-primary)' : '2px solid transparent',
                      boxShadow: physicalTone === t ? '0 0 0 2px var(--bg-card) inset' : 'none',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
              <input
                type="text"
                placeholder="Optional cover quote or why you picked this book…"
                value={coverQuoteInput}
                onChange={(e) => setCoverQuoteInput(e.target.value)}
                style={{ flex: '1 1 240px', padding: '0.42rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.79rem' }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
              <input
                type="text"
                placeholder="Current Chapter (optional)"
                value={chapterTitleInput}
                onChange={(e) => setChapterTitleInput(e.target.value)}
                style={{ padding: '0.42rem 0.62rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.78rem' }}
              />
              <input
                type="text"
                placeholder="Where it is (e.g., Nightstand)"
                value={shelfLocationInput}
                onChange={(e) => setShelfLocationInput(e.target.value)}
                style={{ padding: '0.42rem 0.62rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.78rem' }}
              />
              <input
                type="text"
                placeholder="ISBN / Publisher (optional)"
                value={isbnInput}
                onChange={(e) => setIsbnInput(e.target.value)}
                style={{ padding: '0.42rem 0.62rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.78rem' }}
              />
            </div>
          </div>
        )}

        {/* TAB 2: KINDLE & IMPORTS (Kindle, EPUB, Goodreads, Apple Books / Kobo) */}
        {(tab === 'kindle' || tab === 'epub') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="surface-card" style={{ padding: '0.85rem 1rem', background: 'var(--bg-paper)', fontSize: '0.81rem', lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
              <strong>Import from your favorite reading apps (processed privately in-browser):</strong>
              <ul style={{ margin: '0.35rem 0 0', paddingInlineStart: '1.2rem' }}>
                <li><strong>Kindle:</strong> <code>My Clippings.txt</code> or Notebook export (<code>.html</code> / <code>.csv</code>)</li>
                <li><strong>EPUB Books:</strong> DRM-free <code>.epub</code> files with full chapters</li>
                <li><strong>Goodreads / Apple Books / Kobo:</strong> Goodreads library <code>.csv</code> or highlights <code>.md</code> / <code>.txt</code></li>
              </ul>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Upload Kindle File (.txt, .html, .csv)
                <input
                  type="file"
                  accept=".txt,.html,.htm,.csv"
                  onChange={(e) => handleKindleFile(e.target.files?.[0])}
                  style={{ display: 'none' }}
                />
              </label>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Library size={14} /> Upload EPUB / Goodreads / Notes
                <input
                  type="file"
                  accept=".epub,.csv,.md,.txt"
                  onChange={(e) => handleEpubOrGoodreadsFile(e.target.files?.[0])}
                  style={{ display: 'none' }}
                />
              </label>
              <button
                type="button"
                className="btn btn-amber btn-sm"
                onClick={() => {
                  setKindleRawText(SAMPLE_KINDLE_CLIPPINGS);
                  handleParseKindlePaste(SAMPLE_KINDLE_CLIPPINGS);
                }}
              >
                <OrganicThreadMark state="connected" size="sm" /> Try Sample Kindle Clippings
              </button>
            </div>

            <textarea
              rows={3}
              placeholder="Or paste directly from Kindle My Clippings.txt…"
              value={kindleRawText}
              onChange={(e) => setKindleRawText(e.target.value)}
              style={{ inlineSize: '100%', padding: '0.65rem', borderRadius: '10px', border: '1px solid var(--border-strong)', fontSize: '0.82rem' }}
            />
            {kindleRawText.trim() && importedBooks.length === 0 && (
              <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => handleParseKindlePaste()}>
                Parse Kindle Clippings
              </button>
            )}
          </div>
        )}

        {/* TAB 4: WEB URL */}
        {tab === 'url' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <input
              type="url"
              placeholder="Paste any essay, Substack, Wikipedia, or online book chapter URL…"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              style={{ padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid var(--border-strong)', fontSize: '0.88rem' }}
            />
            {duplicateUrlMatch && (
              <div style={{ padding: '0.55rem 0.78rem', borderRadius: '9px', background: 'var(--bg-amber-soft)', color: '#7a4412', fontSize: '0.78rem' }}>
                Already on your shelf as <strong>“{duplicateUrlMatch.title}”</strong>. You can still re-import if you want a fresh copy.
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.75rem', color: 'var(--ink-muted)', alignItems: 'center' }}>
                <span>Quick try:</span>
                <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.12rem 0.45rem', fontSize: '0.73rem' }} onClick={() => setUrlInput('https://paulgraham.com/read.html')}>
                  Paul Graham — The Need to Read
                </button>
                <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.12rem 0.45rem', fontSize: '0.73rem' }} onClick={() => setUrlInput('https://en.wikipedia.org/wiki/Spaced_repetition')}>
                  Wikipedia — Spaced Repetition
                </button>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>
                Explain &amp; Audio:
                <select
                  value={explainAudioLanguage}
                  onChange={(e) => setExplainAudioLanguage(e.target.value as '' | SupportedLanguageCode)}
                  style={{ padding: '0.28rem 0.5rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.75rem' }}
                >
                  {EXPLAIN_LANG_OPTIONS.map((opt) => (
                    <option key={opt.code || 'default'} value={opt.code}>{opt.label}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        {/* TAB 5: PASTE TEXT */}
        {tab === 'paste' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.55rem' }}>
              <input
                type="text"
                placeholder="Book title"
                value={bookTitleInput}
                onChange={(e) => setBookTitleInput(e.target.value)}
                style={{ padding: '0.48rem 0.7rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', fontSize: '0.84rem' }}
              />
              <input
                type="text"
                placeholder="Author (optional)"
                value={authorInput}
                onChange={(e) => setAuthorInput(e.target.value)}
                style={{ padding: '0.48rem 0.7rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', fontSize: '0.84rem' }}
              />
              <input
                type="text"
                placeholder="Category"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                style={{ padding: '0.48rem 0.7rem', borderRadius: '9px', border: '1px solid var(--border-hairline)', fontSize: '0.84rem' }}
              />
            </div>
            <textarea
              rows={6}
              placeholder="Paste any book chapter, excerpt, or reading notes here…"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              style={{ inlineSize: '100%', padding: '0.75rem', borderRadius: '10px', border: '1px solid var(--border-strong)', fontSize: '0.86rem', lineHeight: 1.5 }}
            />
          </div>
        )}

        {error && (
          <div style={{ padding: '0.65rem 0.85rem', borderRadius: '10px', background: '#fcebe8', color: '#992d1f', fontSize: '0.82rem' }}>
            {error}
          </div>
        )}

        {/* Collection Picker, Source Type & Reading Intent Preference (when creating new item(s)) */}
        {targetBookId === 'new' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
              Source Type (shapes reader &amp; Assistant behavior)
              <select
                aria-label="Source type"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as SourceType)}
                style={{
                  padding: '0.46rem 0.65rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg-card)',
                  color: 'var(--ink-primary)',
                  fontSize: '0.83rem',
                }}
              >
                {(Object.keys(SOURCE_TYPE_META) as SourceType[]).map((st) => (
                  <option key={st} value={st}>
                    {SOURCE_TYPE_META[st].label} — {SOURCE_TYPE_META[st].description}
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                  Collection
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0.16rem 0.45rem', fontSize: '0.72rem' }}
                  onClick={() => {
                    setCreatingCol((v) => !v);
                    setNewColParentId(selectedCollectionId === '__auto__' ? '' : selectedCollectionId);
                  }}
                >
                  <FolderPlus size={12} /> {creatingCol ? 'Cancel' : 'New collection'}
                </button>
              </div>

              <select
                aria-label="Save to collection"
                value={selectedCollectionId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedCollectionId(val);
                  setUserPickedCol(val !== '__auto__');
                  setSuggestedCol(null);
                }}
                style={{
                  padding: '0.48rem 0.65rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg-card)',
                  color: 'var(--ink-primary)',
                  fontSize: '0.84rem',
                }}
              >
                <option value="__auto__">✨ Auto-classify with AI</option>
                <option value="">Unsorted (no collection)</option>
                {collectionOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {suggestingCol && (
                <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <OrganicThreadMark state="thinking" size="sm" /> Finding the best collection…
                </div>
              )}

              {!suggestingCol && suggestedCol && !suggestedCol.needsNew && suggestedCol.collectionId === selectedCollectionId && (
                <div style={{ fontSize: '0.73rem', color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                  <OrganicThreadMark state="connected" size="sm" /> Auto-matched to {suggestedCol.label}
                </div>
              )}

              {!suggestingCol && suggestedCol?.needsNew && suggestedCol.suggestedNewName && !creatingCol && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>
                  <span>New topic detected:</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.18rem 0.55rem', fontSize: '0.73rem', borderColor: 'var(--brand-forest)', color: 'var(--brand-forest)' }}
                    onClick={() => {
                      const tone = COVER_TONES[collections.length % COVER_TONES.length];
                      const createdId = onCreateCollection(suggestedCol.suggestedNewName!, null, tone);
                      if (createdId) {
                        setSelectedCollectionId(createdId);
                        setUserPickedCol(true);
                        setSuggestedCol(null);
                      }
                    }}
                  >
                    <FolderPlus size={12} /> Create “{suggestedCol.suggestedNewName}” &amp; file here
                  </button>
                </div>
              )}

              {creatingCol && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto auto',
                    gap: '0.4rem',
                    padding: '0.5rem',
                    borderRadius: '9px',
                    background: 'var(--bg-paper)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <input
                    type="text"
                    autoFocus
                    placeholder="Collection name…"
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleQuickCreateCollection();
                      if (e.key === 'Escape') setCreatingCol(false);
                    }}
                    style={{
                      padding: '0.36rem 0.55rem',
                      borderRadius: '7px',
                      border: '1px solid var(--border-strong)',
                      background: 'var(--bg-card)',
                      fontSize: '0.8rem',
                    }}
                  />
                  <select
                    aria-label="Parent collection"
                    value={newColParentId}
                    onChange={(e) => setNewColParentId(e.target.value)}
                    style={{
                      padding: '0.36rem 0.45rem',
                      borderRadius: '7px',
                      border: '1px solid var(--border-hairline)',
                      background: 'var(--bg-card)',
                      fontSize: '0.76rem',
                      maxInlineSize: '165px',
                    }}
                  >
                    <option value="">Top-level</option>
                    {collectionOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        Inside: {opt.label}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleQuickCreateCollection}>
                    Create
                  </button>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                Tags{' '}
                <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: '0.72rem' }}>
                  (optional — book/article level, e.g., mental-models, research)
                </span>
              </span>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {itemTags.map((t) => (
                  <span key={t} className="pill pill-sage" style={{ fontSize: '0.72rem', gap: '0.25rem' }}>
                    #{t}
                    <button
                      type="button"
                      aria-label={`Remove tag ${t}`}
                      onClick={() => setItemTags((prev) => removeTagFromList(prev, t))}
                      style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', display: 'inline-flex' }}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  placeholder="Add tag & press Enter…"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      if (tagDraft.trim()) {
                        setItemTags((prev) => addTagToList(prev, tagDraft));
                        setTagDraft('');
                      }
                    }
                  }}
                  style={{
                    flex: '1 1 160px',
                    padding: '0.4rem 0.62rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-hairline)',
                    background: 'var(--bg-card)',
                    fontSize: '0.8rem',
                  }}
                />
              </div>
              {libraryTagSuggestions.filter((s) => !itemTags.includes(s)).length > 0 && (
                <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                  <span>Existing:</span>
                  {libraryTagSuggestions
                    .filter((s) => !itemTags.includes(s))
                    .slice(0, 5)
                    .map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '0.1rem 0.42rem', fontSize: '0.7rem', borderRadius: '999px', border: '1px solid var(--border-hairline)' }}
                        onClick={() => setItemTags((prev) => addTagToList(prev, sug))}
                      >
                        +#{sug}
                      </button>
                    ))}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                  How do you want to read this?
                </span>
                {!userPickedMode && selectedCollectionId && resolveCollectionDefaultMode(selectedCollectionId) && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
                    Default for selected collection
                  </span>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.45rem' }}>
                {(
                  [
                    ['remember', 'Remember Key Ideas', 'Intelligent recall questions & spaced review'],
                    ['reflect', 'Light Reflection', 'Thoughtful questions only — no scores or reminders'],
                    ['leisure', 'Just Enjoy', 'Pure reading & streak tracking, zero recall prompts'],
                  ] as const
                ).map(([mode, title, desc]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setReadingMode(mode);
                      setUserPickedMode(true);
                    }}
                    style={{
                      padding: '0.6rem 0.72rem',
                      borderRadius: '10px',
                      border: readingMode === mode ? '1.5px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
                      background: readingMode === mode ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.18rem',
                    }}
                  >
                    <strong style={{ fontSize: '0.8rem', color: readingMode === mode ? 'var(--brand-forest)' : 'var(--ink-primary)' }}>
                      {title}
                    </strong>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', lineHeight: 1.3 }}>{desc}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Batch Imported Preview (Kindle / EPUB / Goodreads) */}
        {importedBooks.length > 0 && (
          <div className="surface-card" style={{ padding: '0.95rem 1.05rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <span className="pill pill-sage" style={{ alignSelf: 'flex-start' }}>
              <CheckCircle2 size={12} /> Ready to add {importedBooks.length} book{importedBooks.length > 1 ? 's' : ''}
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxBlockSize: '150px', overflowY: 'auto' }}>
              {importedBooks.map((b) => (
                <div key={b.id} style={{ fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span>
                    <strong>{b.title}</strong> <span style={{ color: 'var(--ink-muted)' }}>by {b.author}</span>
                  </span>
                  <span className="pill" style={{ fontSize: '0.7rem' }}>
                    {b.chapters.length} ch · {b.highlights.length} hl
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Single Extracted Preview (PDF / Scan / URL / Paste) */}
        {extracted && (
          <div className="surface-card" style={{ padding: '0.95rem 1.05rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <span className="pill pill-sage" style={{ alignSelf: 'flex-start' }}>
              <CheckCircle2 size={12} /> Ready: {extracted.blocks.length} sections
              {extracted.pageCount && extracted.pageCount > 1 ? ` · ${extracted.pageCount} pages` : ''}
              {extracted.blocks.filter((b) => b.type === 'table').length > 0
                ? ` · ${extracted.blocks.filter((b) => b.type === 'table').length} table(s)`
                : ''}
              {extracted.blocks.filter((b) => b.type === 'image' || b.type === 'chart').length > 0
                ? ` · ${extracted.blocks.filter((b) => b.type === 'image' || b.type === 'chart').length} images/figures`
                : ''}
              {extracted.marginNotes.length > 0 ? ` · ${extracted.marginNotes.length} handwritten margin note` : ''}
            </span>
            <div style={{ fontWeight: 600, fontFamily: 'var(--font-serif)', fontSize: '1rem' }}>
              {extracted.title} <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>— {extracted.author}</span>
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', maxBlockSize: '130px', overflowY: 'auto', lineHeight: 1.5 }}>
              {extracted.blocks.slice(0, 4).map((b) => (
                <p key={b.id} style={{ margin: '0 0 0.4rem' }}>{b.text}</p>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>

        {tab === 'physical' ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSavePhysicalBook}
            disabled={busy || !bookTitleInput.trim()}
          >
            <BookMarked size={15} /> Add Physical Book
          </button>
        ) : importedBooks.length > 0 ? (
          <button type="button" className="btn btn-primary" onClick={handleSaveBatch} disabled={busy}>
            <BookPlus size={15} /> Add {importedBooks.length} Book{importedBooks.length > 1 ? 's' : ''} to Shelf
          </button>
        ) : extracted ? (
          <button type="button" className="btn btn-primary" onClick={handleSaveExtracted} disabled={busy}>
            <BookPlus size={15} /> {busy ? 'Saving…' : targetBookId === 'new' ? 'Save & Open Reader' : 'Append Chapter'}
          </button>
        ) : tab === 'kindle' || tab === 'epub' ? (
          <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Choose a file above to preview &amp; link</span>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleRunExtraction}
            disabled={
              busy ||
              (tab === 'pdf' && !fileBase64 && !pdfBuffer && !isSample) ||
              (tab === 'url' && !urlInput.trim()) ||
              (tab === 'paste' && !pasteText.trim())
            }
          >
            <OrganicThreadMark state={busy ? 'thinking' : 'connected'} size="sm" />{' '}
            {busy ? 'Reading content…' : tab === 'pdf' ? 'Extract Pages & Notes' : tab === 'url' ? 'Import Article' : 'Prepare Chapter'}
          </button>
        )}
      </div>
    </dialog>
  );
}
