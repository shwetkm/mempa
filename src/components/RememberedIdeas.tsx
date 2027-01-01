import { useMemo, useState } from 'react';
import { BookOpen, Eye, Mic } from 'lucide-react';
import type { Book, RecallSession } from '../types/mempa';
import type { ChapterReview } from '../lib/revision';
import { RECALL_PASS_THRESHOLD } from '../lib/srs';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { useT } from '../lib/uiText';

export type RememberedIdea = { recall: RecallSession; book: Book | null; attempts: number; ready: boolean };

/** The latest explanation of each part of each book. Ideas ready to say again come first. */
export function getRememberedIdeas(recalls: RecallSession[], books: Book[], reviews: ChapterReview[]): RememberedIdea[] {
  const bookById = new Map(books.map((b) => [b.id, b]));
  const byPart = new Map<string, RememberedIdea>();
  const due = new Set(reviews.filter((r) => r.isDue).map((r) => `${r.book.id}::${r.event.chapterOrSection}`));
  const newestFirst = [...recalls].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const recall of newestFirst) {
    const key = `${recall.bookId}::${recall.chapterTitle}`;
    const existing = byPart.get(key);
    if (existing) {
      existing.attempts += 1;
      continue;
    }
    const book = bookById.get(recall.bookId) || null;
    const ready = Boolean(book && due.has(key));
    byPart.set(key, { recall, book, attempts: 1, ready });
  }
  return [...byPart.values()].sort((a, b) => Number(b.ready) - Number(a.ready));
}

export function RememberedIdeas({
  recalls,
  books,
  reviews,
  onSayAgain,
  onOpenBook,
}: {
  recalls: RecallSession[];
  books: Book[];
  reviews: ChapterReview[];
  onSayAgain: (book: Book, chapterId?: string) => void;
  onOpenBook: (bookId: string) => void;
}) {
  const t = useT();
  const ideas = useMemo(() => getRememberedIdeas(recalls, books, reviews), [recalls, books, reviews]);
  const [shown, setShown] = useState<string[]>([]);
  const strong = ideas.filter((i) => i.recall.retentionPct >= RECALL_PASS_THRESHOLD).length;
  const ready = ideas.filter((i) => i.ready).length;
  const started = books.find((b) => !b.archived && b.progressPct > 0);

  if (ideas.length === 0) {
    return (
      <section className="ideas-empty">
        <h2>{t('Nothing here yet', 'Abhi yahan kuch nahi hai')}</h2>
        <p>
          {t(
            'After you read, tell Mempa one thing you remember. It will be kept here in your own words.',
            'Padhne ke baad Mempa ko ek cheez batao jo yaad rahi. Woh yahan aapke hi shabdon mein rahegi.',
          )}
        </p>
        {started && (
          <button type="button" className="btn btn-primary" onClick={() => onSayAgain(started)}>
            <Mic size={16} /> {t(`Try with “${started.title}”`, `“${started.title}” se try karo`)}
          </button>
        )}
      </section>
    );
  }

  return (
    <section aria-label={t('What I remember', 'Mujhe kya yaad hai')}>
      <p className="ideas-summary">
        {t(
          `You can explain ${strong} ${strong === 1 ? 'idea' : 'ideas'}.`,
          `Aap ${strong} ${strong === 1 ? 'idea' : 'ideas'} samjha sakte ho.`,
        )}{' '}
        {ready > 0 &&
          t(
            `${ready} ${ready === 1 ? 'is' : 'are'} ready to say again.`,
            `${ready} dobara bolne ka time ho gaya hai.`,
          )}
      </p>
      <ul className="ideas-list">
        {ideas.map(({ recall, book, attempts, ready: isReady }) => (
          <li key={recall.id} data-ready={isReady}>
            {isReady && !shown.includes(recall.id) ? (
              <h2>{t('What did you remember from this?', 'Isme se kya yaad raha tha?')}</h2>
            ) : (
              <blockquote className={detectIndicScriptClass(recall.transcript)}>
                “{recall.transcript || recall.memoryCrystal}”
              </blockquote>
            )}
            <p className="ideas-source">
              {[...new Set([recall.bookTitle, recall.chapterOrSection || recall.chapterTitle])].filter(Boolean).join(' · ')}
              {attempts > 1 ? ` · ${t(`said ${attempts} times`, `${attempts} baar bataya`)}` : ''}
              {recall.retentionPct < RECALL_PASS_THRESHOLD ? ` · ${t('worth another try', 'ek baar aur try karo')}` : ''}
            </p>
            {book && (
              <div className="ideas-actions">
                <button
                  type="button"
                  className={`btn btn-sm ${isReady ? 'btn-primary' : ''}`}
                  onClick={() => onSayAgain(book, book.chapters.find((c) => c.title === recall.chapterTitle)?.id)}
                >
                  <Mic size={14} /> {t('Say it again', 'Dobara bolo')}
                </button>
                {isReady && !shown.includes(recall.id) && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShown((ids) => [...ids, recall.id])}>
                    <Eye size={14} /> {t('Show my words', 'Mere shabd dikhao')}
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenBook(book.id)}>
                  <BookOpen size={14} /> {t('Open book', 'Book kholo')}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
