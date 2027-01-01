import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { BookMarked, Check, FileText, Globe, Loader2, Upload, X } from 'lucide-react';
import type { Book, BookChapter, Collection, InlineNote, ReaderBlock, ReadingMode, SupportedLanguageCode } from '../types/mempa';
import { flattenCollectionOptions } from '../lib/collections';
import { parseEpubFile, parseGoodreadsCsv, parseKindleExport } from '../lib/importers';
import { LANGUAGE_CHOICES } from '../lib/languages';
import { inspectPdfInBrowser } from '../lib/pdfExtract';
import { savePdfBinary } from '../lib/pdfStore';
import { buildMarginInlineNotes, generateCuriosityHook, importWebUrlAsBook, parsePlainTextToBlocks, scanBookPageWithVision, suggestCollectionWithPrism } from '../lib/sarvamApi';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { useT } from '../lib/uiText';
import { useProblemText } from './LimitNote';

export type ImportSourceTab = 'pdf' | 'physical' | 'kindle' | 'epub' | 'url' | 'paste';
type Kind = 'link' | 'file' | 'paper' | 'text';

const KIND_OF: Record<ImportSourceTab, Kind> = { url: 'link', pdf: 'file', epub: 'file', kindle: 'file', physical: 'paper', paste: 'text' };

type AddBookDialogProps = {
  open: boolean;
  initialMode?: ImportSourceTab;
  /** A title the reader already told Mempa */
  initialTitle?: string;
  defaultReadingMode?: ReadingMode;
  collections: Collection[];
  defaultCollectionId?: string | null;
  onCreateCollection: (name: string, parentId?: string | null, tone?: Book['coverTone']) => string;
  books: Book[];
  defaultTargetBookId?: string;
  onClose: () => void;
  onOpenBook: (bookId: string) => void;
  /** When the reading plan first reaches this book, in words */
  plannedFor: (bookId: string) => string | null;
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
const LINK_RE = /^(https?:\/\/|www\.)\S+$|^[\w-]+(\.[\w-]+)+\/\S*$/i;

function normalizeUrlForCompare(raw: string): string {
  try {
    const u = new URL(raw.trim());
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return raw.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
  }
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

type Reading = {
  title: string;
  author: string;
  chapterTitle: string;
  blocks: ReaderBlock[];
  sourceUrl?: string;
  heroImage?: string;
  coverImage?: string;
  scannedImageUrl?: string;
  detectedLanguage?: Book['language'];
  pageCount?: number;
  pdfStorageKey?: string;
  marginNotes?: Array<{ id: string; blockId?: string; text: string; source: 'handwritten-margin' }>;
  highlights?: string[];
};
type Source = 'web' | 'pdf' | 'photo' | 'text';

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** One question, one answer: a link, a file, or the name of a paper book. Mempa works out the rest. */
export function AddBookDialog({
  open,
  initialMode = 'url',
  initialTitle = '',
  defaultReadingMode = 'remember',
  collections,
  defaultCollectionId = null,
  books,
  defaultTargetBookId = 'new',
  onClose,
  onOpenBook,
  plannedFor,
  onAddNewBooks,
  onAppendChapter,
}: AddBookDialogProps) {
  const t = useT();
  const problemText = useProblemText();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  /** Goes up when the dialog closes, so a slow import cannot add something after the reader left. */
  const runRef = useRef(0);

  const [kind, setKind] = useState<Kind>('link');
  const [link, setLink] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [pages, setPages] = useState('');
  const [page, setPage] = useState('');
  const [mode, setMode] = useState<ReadingMode>(defaultReadingMode);
  const [collectionId, setCollectionId] = useState('__auto__');
  const [explainIn, setExplainIn] = useState<'' | SupportedLanguageCode>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [isOver, setIsOver] = useState(false);
  /** Several books in one file: worth a look before they all land on the shelf */
  const [batch, setBatch] = useState<Book[]>([]);
  /** The last PDF added holds no words Mempa can use */
  const [unreadable, setUnreadable] = useState<'scan' | 'garbled' | null>(null);
  const [added, setAdded] = useState<Array<Pick<Book, 'id' | 'title' | 'minutesLeft' | 'finished'>>>([]);

  const collectionOptions = flattenCollectionOptions(collections, books);
  const target = defaultTargetBookId === 'new' ? null : books.find((b) => b.id === defaultTargetBookId) || null;

  const collectionMode = (id: string): ReadingMode | null => {
    const seen = new Set<string>();
    for (let c = collections.find((x) => x.id === id); c && !seen.has(c.id); c = collections.find((x) => x.id === c!.parentId)) {
      seen.add(c.id);
      if (c.defaultReadingMode) return c.defaultReadingMode;
    }
    return null;
  };

  const clear = () => {
    setLink('');
    setText('');
    setTitle('');
    setAuthor('');
    setPages('');
    setPage('');
    setError('');
    setBatch([]);
    setAdded([]);
    setUnreadable(null);
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      clear();
      setTitle(initialTitle);
      setKind(KIND_OF[initialMode]);
      setCollectionId(defaultCollectionId || '__auto__');
      setMode((defaultCollectionId && collectionMode(defaultCollectionId)) || defaultReadingMode);
      setExplainIn('');
      setBusy(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
    if (!open) runRef.current += 1;
    // Only opening and closing matter: books added while it is open must not clear it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const choose = (next: Kind) => {
    setKind(next);
    setError('');
    setBatch([]);
  };

  const pickCollection = async (item: { title: string; author: string; sourceKind: Book['sourceKind']; category: string; excerpt?: string }) => {
    if (collectionId !== '__auto__') return collectionId || null;
    if (collectionOptions.length === 0) return null;
    try {
      const res = await suggestCollectionWithPrism({ item, collections: collectionOptions.map((o) => ({ id: o.id, path: o.label })) });
      const best = res.answers.best_collection?.choice || '';
      const isGoodFit = (res.answers.needs_new_collection?.noul ?? 0) < 0.62 && (res.answers.fit_quality?.score ?? 0) >= 2;
      if (isGoodFit && collectionOptions.some((o) => o.id === best)) return best;
    } catch {
      // Unsorted is fine. It can be filed later.
    }
    return null;
  };

  const common = (resolvedId: string | null) => ({
    ...(explainIn ? { preferredExplanationLanguage: explainIn, preferredAudioLanguage: explainIn } : {}),
    readingMode: mode,
    collectionId: resolvedId,
    collectionIds: resolvedId ? [resolvedId] : [],
    firstEncounteredAt: new Date().toISOString(),
    dueForRecall: false,
  });

  /** Runs one import. Says what went wrong, and drops the result if the dialog was closed meanwhile. */
  const run = async (work: (isCurrent: () => boolean) => Promise<void>) => {
    const id = ++runRef.current;
    const isCurrent = () => runRef.current === id;
    setBusy(true);
    setError('');
    try {
      await work(isCurrent);
    } catch (err) {
      if (isCurrent()) setError(err instanceof Error && err.message ? problemText(err.message) : t('That did not work. Please try again.', 'Nahi hua. Phir se try karo.'));
    } finally {
      if (isCurrent()) setBusy(false);
    }
  };

  const addBooks = (list: Book[], label: string, isScanOrPdf = false) => {
    onAddNewBooks(list, label, isScanOrPdf);
    setBatch([]);
    setAdded(list);
  };

  const addReading = async (reading: Reading, source: Source, isCurrent: () => boolean) => {
    if (reading.blocks.length === 0) throw new Error(t('Mempa could not find any text to read there.', 'Wahan padhne layak kuch nahi mila.'));
    const words = Math.max(2, Math.round(reading.blocks.reduce((sum, b) => sum + b.text.split(/\s+/).length, 0) / 180));
    // A long PDF is still being read in the background, so its pages give the better guess.
    const minutes = (reading.pageCount || 0) > reading.blocks.length ? Math.max(words, Math.round(reading.pageCount! * 1.5)) : words;
    const chapterId = `ch-${Date.now()}`;
    const chapter: BookChapter = {
      id: chapterId,
      title: reading.chapterTitle,
      minutes,
      completed: false,
      blocks: reading.blocks,
      heroImage: reading.heroImage,
      scannedImageUrl: reading.scannedImageUrl,
    };
    const firstBlock = reading.blocks.find((b) => b.type !== 'heading')?.id || reading.blocks[0].id;
    const notes = buildMarginInlineNotes(reading.marginNotes || [], firstBlock);
    const isScanOrPdf = source === 'pdf' || source === 'photo';
    if (target) {
      onAppendChapter(target.id, chapter, notes, reading.highlights || [], isScanOrPdf);
      onClose();
      return;
    }
    const sample = reading.blocks.slice(0, 6).map((b) => b.text).join(' ');
    const language = reading.detectedLanguage || (/[\u0900-\u097F]/.test(sample) ? 'hi-IN' : 'en-IN');
    const langLabel = LANGUAGE_CHOICES.find((l) => l.code === language)?.label.replace(/\s*\(.*/, '') || 'English';
    const sourceKind: Book['sourceKind'] = isScanOrPdf ? 'scanned-page' : source === 'web' ? 'web-article' : 'book';
    const category = source === 'web' ? 'Article' : source === 'pdf' ? 'PDF' : 'Reading';
    const inCollection = await pickCollection({ title: reading.title, author: reading.author, sourceKind, category, excerpt: sample.slice(0, 360) });
    if (!isCurrent()) return;
    const book: Book = {
      id: `book-${Date.now()}`,
      title: reading.title,
      author: reading.author,
      chapterTitle: reading.chapterTitle,
      category,
      language,
      sourceLanguage: language,
      languageLabel: `${langLabel}${{ web: ' · Web', pdf: ' · PDF', photo: ' · Scanned', text: '' }[source]}`,
      coverTone: COVER_TONES[books.length % COVER_TONES.length],
      coverImage: reading.coverImage,
      coverQuote: reading.blocks.find((b) => b.type === 'paragraph' || b.type === 'quote')?.text || reading.title,
      sourceKind,
      format: ({ web: 'web_article', pdf: 'pdf', photo: 'scanned_page', text: 'digital_book' } as const)[source],
      sourceType: source === 'web' ? 'article_essay' : 'book_nonfiction',
      totalPages: reading.pageCount,
      sourceUrl: reading.sourceUrl,
      progressPct: 0,
      minutesLeft: minutes,
      retentionPct: null,
      nextReviewDays: 1,
      curiosityHook: `What single insight in “${reading.title}” could shift how you think this week?`,
      reminderTime: '20:30',
      keyterms: extractKeyterms(reading.title, reading.blocks),
      activeChapterId: chapterId,
      chapters: [chapter],
      blocks: reading.blocks,
      highlights: reading.highlights || [],
      pdfStorageKey: reading.pdfStorageKey,
      pdfPageCount: reading.pageCount,
      pdfHighlights: [],
      notes,
      scannedImageUrl: reading.scannedImageUrl,
      ...common(inCollection),
    };
    try {
      const { hook } = await generateCuriosityHook(book);
      if (hook) book.curiosityHook = hook;
    } catch {
      // The plain question is good enough.
    }
    if (isCurrent()) addBooks([book], 'Added', isScanOrPdf);
  };

  const url = LINK_RE.test(link.trim()) ? (/^https?:/i.test(link.trim()) ? link.trim() : `https://${link.trim()}`) : '';
  const already = url ? books.find((b) => b.sourceUrl && normalizeUrlForCompare(b.sourceUrl) === normalizeUrlForCompare(url)) : undefined;

  const addLink = () =>
    run(async (isCurrent) => {
      if (!url) throw new Error(t('That does not look like a link. Copy the whole address from your browser.', 'Yeh link nahi lagta. Browser se poora address copy karo.'));
      const res = await importWebUrlAsBook(url);
      await addReading({ ...res, chapterTitle: res.title, sourceUrl: res.url }, 'web', isCurrent);
    });

  const addText = () =>
    run(async (isCurrent) => {
      const blocks = parsePlainTextToBlocks(text);
      const heading = blocks.find((b) => b.type === 'heading')?.text;
      const name = title.trim() || heading || text.trim().split(/\s+/).slice(0, 7).join(' ');
      await addReading({ title: name, author: 'You', chapterTitle: heading || name, blocks }, 'text', isCurrent);
    });

  const saveImported = async (list: Book[], isCurrent: () => boolean) => {
    const [first] = list;
    const inCollection = await pickCollection({ title: first.title, author: first.author, sourceKind: first.sourceKind, category: first.category, excerpt: first.coverQuote });
    if (!isCurrent()) return;
    addBooks(
      list.map((b) => ({
        ...b,
        format: /epub/i.test(b.languageLabel) ? ('epub' as const) : /kindle/i.test(b.languageLabel) ? ('kindle' as const) : b.format || ('digital_book' as const),
        sourceType: b.sourceType || 'book_nonfiction',
        ...common(inCollection),
      })),
      'Imported',
    );
  };

  const addFile = (file?: File) => {
    if (!file || busy) return;
    void run(async (isCurrent) => {
      const name = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        const buffer = await file.arrayBuffer();
        const info = await inspectPdfInBrowser(buffer, file.name).catch((err: unknown) => {
          throw new Error(
            (err as Error)?.name === 'PasswordException'
              ? t('This PDF has a password. Save a copy without one, then add that.', 'Is PDF par password hai. Bina password wali copy save karke daalo.')
              : t('This PDF would not open. It may be damaged or only partly downloaded.', 'Yeh PDF nahi khuli. Shayad file kharab hai ya poori download nahi hui.'),
          );
        });
        setUnreadable(info.textKind === 'text' ? null : info.textKind);
        const key = `pdf-${Date.now()}`;
        await savePdfBinary(key, buffer);
        await addReading({ ...info, chapterTitle: `${info.pageCount} pages · PDF`, pdfStorageKey: key }, 'pdf', isCurrent);
        return;
      }
      if (file.type.startsWith('image/')) {
        const image = await readAsDataUrl(file);
        const res = await scanBookPageWithVision({ fileBase64: image, filename: file.name, mimeType: file.type, language: 'auto', contentType: 'mixed', isSampleDemo: false });
        await addReading(
          { ...res, title: res.title || name, author: 'Scanned page', chapterTitle: res.title || name, detectedLanguage: res.detectedLanguage as Book['language'], scannedImageUrl: image },
          'photo',
          isCurrent,
        );
        return;
      }
      if (/\.epub$/i.test(file.name)) {
        await saveImported([await parseEpubFile(file, books.length)], isCurrent);
        return;
      }
      if (!/\.(txt|md|html?|csv)$/i.test(file.name)) {
        throw new Error(t('Mempa cannot open this kind of file yet. Try a PDF, EPUB or a photo.', 'Mempa yeh file abhi nahi khol sakti. PDF, EPUB ya photo try karo.'));
      }
      const raw = await file.text();
      const isGoodreads = /\.csv$/i.test(file.name) && /exclusive shelf|goodreads|book id/i.test(raw.slice(0, 600));
      const all = isGoodreads ? parseGoodreadsCsv(raw, books.length) : parseKindleExport(raw, file.name, books.length);
      const onShelf = new Set(books.map((b) => b.title.trim().toLowerCase()));
      // Goodreads lists everything each time, so only what is new comes in.
      const found = isGoodreads ? all.filter((b) => !onShelf.has(b.title.trim().toLowerCase())) : all;
      if (all.length > 0 && found.length === 0) throw new Error(t('Everything in that file is already on your shelf.', 'Us file ki saari books pehle se shelf par hain.'));
      if (!isCurrent()) return;
      if (found.length > 1) setBatch(found);
      else if (found.length === 1) await saveImported(found, isCurrent);
      else if (/\.(txt|md)$/i.test(file.name)) await addReading({ title: name, author: 'You', chapterTitle: name, blocks: parsePlainTextToBlocks(raw) }, 'text', isCurrent);
      else throw new Error(t('Mempa found no books or highlights in that file.', 'Us file mein koi book ya highlight nahi mila.'));
    });
  };

  const addPaperBook = () =>
    run(async (isCurrent) => {
      const name = title.trim();
      const totalPages = Math.max(1, Math.min(5000, Number(pages) || 280));
      const currentPage = Math.max(0, Math.min(totalPages, Number(page) || 0));
      const inCollection = await pickCollection({ title: name, author: author.trim(), sourceKind: 'book', category: 'Book' });
      if (!isCurrent()) return;
      const chapterId = `phys-ch-${Date.now()}`;
      const chapterTitle = currentPage > 0 ? `Around Page ${currentPage}` : 'Chapter 1';
      const block: ReaderBlock = {
        id: `phys-b-${Date.now()}`,
        type: 'paragraph',
        text: `Physical book companion for “${name}”. Log page progress, scan key pages with your camera, capture quotes with page numbers, and run voice recalls as you read.`,
      };
      addBooks(
        [
          {
            id: `book-phys-${Date.now()}`,
            title: name,
            author: author.trim() || 'Physical Edition',
            chapterTitle,
            category: 'Book',
            language: /[\u0900-\u097F]/.test(name) ? 'hi-IN' : 'en-IN',
            sourceLanguage: /[\u0900-\u097F]/.test(name) ? 'hi-IN' : 'en-IN',
            languageLabel: 'Physical Book',
            coverTone: COVER_TONES[books.length % COVER_TONES.length],
            coverQuote: `Currently on page ${currentPage} of ${totalPages}.`,
            sourceKind: 'book',
            format: 'physical_book',
            sourceType: 'physical_book',
            totalPages,
            currentPage,
            progressPct: Math.min(100, Math.round((currentPage / totalPages) * 100)),
            finished: currentPage >= totalPages,
            minutesLeft: Math.round((totalPages - currentPage) * 1.5),
            retentionPct: null,
            nextReviewDays: 1,
            curiosityHook: `What key idea around page ${Math.max(1, currentPage)} in “${name}” is worth remembering tonight?`,
            reminderTime: '20:30',
            keyterms: extractKeyterms(name, [block]),
            activeChapterId: chapterId,
            chapters: [{ id: chapterId, title: chapterTitle, minutes: 10, completed: false, blocks: [block] }],
            blocks: [block],
            highlights: [],
            notes: [],
            ...common(inCollection),
          },
        ],
        'Paper book',
      );
    });

  const kinds: Array<[Kind, ReactNode, string]> = [
    ['link', <Globe key="i" size={20} aria-hidden="true" />, t('A web article', 'Web article')],
    ['file', <FileText key="i" size={20} aria-hidden="true" />, t('A PDF or file', 'PDF ya file')],
    ...(target ? [] : ([['paper', <BookMarked key="i" size={20} aria-hidden="true" />, t('A paper book', 'Kaagaz wali book')]] as Array<[Kind, ReactNode, string]>)),
  ];
  const addedMinutes = added.length === 1 ? books.find((b) => b.id === added[0].id)?.minutesLeft || added[0].minutesLeft : 0;
  const firstPlanned = added.length === 1 && !added[0].finished ? plannedFor(added[0].id) : null;
  const close = (
    <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('Close', 'Band karo')}>
      <X size={18} />
    </button>
  );

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog add-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      {added.length > 0 ? (
        <div className="add-body">
          <header>
            <h1 id={titleId}>
              <Check size={24} aria-hidden="true" /> {added.length === 1 ? t('Added', 'Daal diya') : t(`${added.length} added`, `${added.length} daal diye`)}
            </h1>
            {close}
          </header>
          {added.length === 1 ? (
            <div>
              <p className={`add-title ${detectIndicScriptClass(added[0].title)}`}>{added[0].title}</p>
              <p>
                {t(`About ${addedMinutes} minutes to read.`, `Padhne mein lagbhag ${addedMinutes} minute.`)}{' '}
                {firstPlanned && t(`It is in your plan for ${firstPlanned}.`, `Aapke plan mein hai: ${firstPlanned}.`)}
              </p>
              {unreadable && (
                <p role="status">
                  {unreadable === 'scan'
                    ? t('The pages of this PDF are pictures. You can read it and tick off chapters, but Mempa cannot read it aloud, answer questions or check what you remember.', 'Is PDF ke pages photos hain. Aap padh sakte ho aur chapters tick kar sakte ho, par Mempa ise sunaa nahi sakti, sawaalon ke jawab nahi de sakti, aur aapka jawab check nahi kar sakti.')
                    : t('The font in this PDF shows Mempa scrambled letters. You can read it and tick off chapters, but Mempa cannot read it aloud, answer questions or check what you remember.', 'Is PDF ke font mein Mempa ko akshar ulte-pulte dikhte hain. Aap padh sakte ho aur chapters tick kar sakte ho, par Mempa ise sunaa nahi sakti, sawaalon ke jawab nahi de sakti, aur aapka jawab check nahi kar sakti.')}
                </p>
              )}
            </div>
          ) : (
            <p>{t('Mempa has spread them over your reading plan.', 'Mempa ne inhe aapke reading plan mein baant diya hai.')}</p>
          )}
          <div className="add-actions">
            {added.length === 1 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onClose();
                  onOpenBook(added[0].id);
                }}
              >
                {t('Open it', 'Kholo')}
              </button>
            )}
            <button type="button" className="btn" onClick={clear}>
              {t('Add another', 'Ek aur daalo')}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="add-body"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            if (batch.length > 0) void run((isCurrent) => saveImported(batch, isCurrent));
            else if (kind === 'link') void addLink();
            else if (kind === 'text') void addText();
            else if (kind === 'paper') void addPaperBook();
          }}
        >
          <header>
            <h1 id={titleId}>{target ? t(`Add to “${target.title}”`, `“${target.title}” mein daalo`) : t('What do you want to read?', 'Kya padhna hai?')}</h1>
            {close}
          </header>

          <div className="add-kinds" role="group" aria-label={t('What is it?', 'Kya hai?')}>
            {kinds.map(([id, icon, label]) => (
              <button key={id} type="button" aria-pressed={kind === id || (id === 'link' && kind === 'text')} disabled={busy} onClick={() => choose(id)}>
                {icon}
                {label}
              </button>
            ))}
          </div>

          {kind === 'link' && (
            <div className="add-field">
              <label htmlFor={`${titleId}-link`}>{t('Paste the link', 'Link yahan daalo')}</label>
              <input id={`${titleId}-link`} type="text" inputMode="url" autoComplete="off" autoFocus placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
              {already && (
                <p>
                  {t(`You already have this: “${already.title}”.`, `Yeh aapke paas pehle se hai: “${already.title}”.`)}{' '}
                  <button
                    type="button"
                    className="recall-link"
                    onClick={() => {
                      onClose();
                      onOpenBook(already.id);
                    }}
                  >
                    {t('Open it', 'Kholo')}
                  </button>
                </p>
              )}
              <button type="button" className="recall-link" onClick={() => choose('text')}>
                {t('No link? Paste the text itself', 'Link nahi hai? Text hi paste karo')}
              </button>
            </div>
          )}

          {kind === 'text' && (
            <div className="add-field">
              <label htmlFor={`${titleId}-text`}>{t('Paste the text', 'Text yahan daalo')}</label>
              <textarea id={`${titleId}-text`} rows={7} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
              <button type="button" className="recall-link" onClick={() => choose('link')}>
                {t('Use a link instead', 'Link daalna hai')}
              </button>
            </div>
          )}

          {kind === 'file' && batch.length === 0 && (
            <label
              className="add-drop"
              data-over={isOver}
              onDragOver={(e) => {
                e.preventDefault();
                setIsOver(true);
              }}
              onDragLeave={() => setIsOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsOver(false);
                addFile(e.dataTransfer.files[0]);
              }}
            >
              <input
                type="file"
                className="sr-only"
                accept=".pdf,.epub,.txt,.md,.html,.htm,.csv,application/pdf,image/*"
                disabled={busy}
                onChange={(e) => {
                  addFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {busy ? <Loader2 size={26} className="spin" aria-hidden="true" /> : <Upload size={26} aria-hidden="true" />}
              <b>{busy ? t('Reading it…', 'Padh rahi hoon…') : t('Choose a file', 'File chuno')}</b>
              <span>{t('PDF, EPUB, a photo of a page, or your Kindle or Goodreads export', 'PDF, EPUB, page ki photo, ya Kindle aur Goodreads ki file')}</span>
            </label>
          )}

          {batch.length > 0 && (
            <div className="add-batch">
              <p>{t(`Mempa found ${batch.length} books.`, `Mempa ko ${batch.length} books mili.`)}</p>
              <ul>
                {batch.map((b) => (
                  <li key={b.id} className={detectIndicScriptClass(b.title)}>
                    {b.title}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {kind === 'paper' && (
            <>
              <div className="add-field">
                <label htmlFor={`${titleId}-title`}>{t('Name of the book', 'Book ka naam')}</label>
                <input id={`${titleId}-title`} type="text" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="add-pages">
                <div className="add-field">
                  <label htmlFor={`${titleId}-pages`}>{t('How many pages?', 'Kitne page hain?')}</label>
                  <input id={`${titleId}-pages`} type="number" min={1} max={5000} placeholder={t('A guess is fine', 'Andaaza chalega')} value={pages} onChange={(e) => setPages(e.target.value)} />
                </div>
                <div className="add-field">
                  <label htmlFor={`${titleId}-page`}>{t('Page you are on', 'Kis page par ho?')}</label>
                  <input id={`${titleId}-page`} type="number" min={0} max={5000} placeholder="0" value={page} onChange={(e) => setPage(e.target.value)} />
                </div>
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="add-error">
              {error}
            </p>
          )}

          {!target && (
            <details className="add-more">
              <summary>{t('More options', 'Aur options')}</summary>
              {kind === 'paper' && (
                <div className="add-field">
                  <label htmlFor={`${titleId}-author`}>{t('Author', 'Lekhak')}</label>
                  <input id={`${titleId}-author`} type="text" value={author} onChange={(e) => setAuthor(e.target.value)} />
                </div>
              )}
              <div className="add-field">
                <label htmlFor={`${titleId}-mode`}>{t('After you read', 'Padhne ke baad')}</label>
                <select id={`${titleId}-mode`} value={mode} onChange={(e) => setMode(e.target.value as ReadingMode)}>
                  <option value="remember">{t('Mempa helps me remember it', 'Mempa yaad rakhne mein madad kare')}</option>
                  <option value="reflect">{t('Only a question to think about', 'Bas ek sochne wala sawaal')}</option>
                  <option value="leisure">{t('No questions, just reading', 'Koi sawaal nahi, bas padhna')}</option>
                </select>
              </div>
              {collectionOptions.length > 0 && (
                <div className="add-field">
                  <label htmlFor={`${titleId}-col`}>{t('Collection', 'Collection')}</label>
                  <select
                    id={`${titleId}-col`}
                    value={collectionId}
                    onChange={(e) => {
                      setCollectionId(e.target.value);
                      const own = collectionMode(e.target.value);
                      if (own) setMode(own);
                    }}
                  >
                    <option value="__auto__">{t('Mempa chooses', 'Mempa chune')}</option>
                    <option value="">{t('None', 'Koi nahi')}</option>
                    {collectionOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="add-field">
                <label htmlFor={`${titleId}-lang`}>{t('Explain it in', 'Kis bhasha mein samjhaye')}</label>
                <select id={`${titleId}-lang`} value={explainIn} onChange={(e) => setExplainIn(e.target.value as '' | SupportedLanguageCode)}>
                  <option value="">{t('My usual language', 'Meri bhasha')}</option>
                  {LANGUAGE_CHOICES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </details>
          )}

          {(kind !== 'file' || batch.length > 0) && (
            <div className="add-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || (batch.length === 0 && ((kind === 'link' && !link.trim()) || (kind === 'text' && !text.trim()) || (kind === 'paper' && !title.trim())))}
              >
                {busy && <Loader2 size={16} className="spin" aria-hidden="true" />}
                {busy
                  ? t('Adding…', 'Daal rahi hoon…')
                  : batch.length > 0
                    ? t(`Add all ${batch.length}`, `Saari ${batch.length} daalo`)
                    : t('Add', 'Daalo')}
              </button>
            </div>
          )}
        </form>
      )}
    </dialog>
  );
}
