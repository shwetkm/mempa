import type { Book } from '../types/mempa';

/** A paper book known only by its name. Pages and author can be filled in later from its details. */
export function createPaperBook(title: string): Book {
  const id = `book-phys-${Date.now()}`;
  const blocks: Book['blocks'] = [
    { id: `${id}-b1`, type: 'paragraph', text: `Open your copy of “${title}” and start reading. Mempa keeps the time and answers if you ask.` },
  ];
  return {
    id,
    title,
    author: '',
    chapterTitle: 'Chapter 1',
    category: 'Non-Fiction',
    language: 'en-IN',
    sourceLanguage: 'en-IN',
    languageLabel: 'Physical Book',
    coverTone: 'forest',
    coverQuote: '',
    sourceKind: 'book',
    format: 'physical_book',
    sourceType: 'physical_book',
    totalPages: 280,
    currentPage: 0,
    progressPct: 0,
    finished: false,
    minutesLeft: 420,
    retentionPct: null,
    dueForRecall: false,
    nextReviewDays: 1,
    readingMode: 'remember',
    curiosityHook: `What is one idea from “${title}” worth remembering?`,
    reminderTime: '20:30',
    keyterms: [title],
    activeChapterId: `${id}-ch1`,
    collectionId: null,
    collectionIds: [],
    highlights: [],
    notes: [],
    chapters: [{ id: `${id}-ch1`, title: 'Chapter 1', minutes: 420, completed: false, blocks }],
    blocks,
  };
}
