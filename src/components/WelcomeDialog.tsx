import { useEffect, useRef } from 'react';
import { Mic, Plus } from 'lucide-react';
import type { Book } from '../types/mempa';
import { useT } from '../lib/uiText';

const SEEN_KEY = 'mempa_welcome_seen_v1';

export function hasSeenWelcome(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** First visit: one question, not a tour. Choosing an answer opens the book. */
export function WelcomeDialog({
  open,
  books,
  wishedBook,
  onAddWished,
  onClose,
  onOpenBook,
  onAddBook,
  onTalk,
}: {
  open: boolean;
  books: Book[];
  /** Named on the homepage call */
  wishedBook?: string | null;
  onAddWished: (title: string) => void;
  onClose: () => void;
  onOpenBook: (bookId: string) => void;
  onAddBook: () => void;
  onTalk: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const choices = books.filter((b) => !b.archived && !b.finished).slice(0, wishedBook ? 2 : 3);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const handleClose = () => {
    try {
      window.localStorage.setItem(SEEN_KEY, '1');
    } catch {
      // Private mode: it may ask again next time.
    }
    onClose();
  };
  const choose = (action: () => void) => {
    ref.current?.close();
    action();
  };

  return (
    <dialog ref={ref} className="mempa-dialog welcome" aria-labelledby="welcome-title" onClose={handleClose}>
      <h1 id="welcome-title">
        {wishedBook
          ? t('Shall we start your book?', 'Aapki book shuru karein?')
          : t('What have you been meaning to read?', 'Kaunsi cheez kab se padhni hai?')}
      </h1>
      <p>
        {t(
          'Pick one. Read a little, then tell Mempa what you remember. That is the whole idea.',
          'Ek chuno. Thoda padho, phir Mempa ko batao kya yaad raha. Bas itna hi.',
        )}
      </p>
      <div className="welcome-choices">
        {wishedBook && (
          <button type="button" onClick={() => choose(() => onAddWished(wishedBook))}>
            <strong>{wishedBook}</strong>
            <span>{t('You told Mempa about this one', 'Aapne Mempa ko bataya tha')}</span>
          </button>
        )}
        {choices.map((b) => (
          <button key={b.id} type="button" onClick={() => choose(() => onOpenBook(b.id))}>
            <strong>{b.title}</strong>
            <span>
              {b.author}
              {b.progressPct > 0 ? ` · ${b.progressPct}% ${t('done', 'ho gaya')}` : ''}
            </span>
          </button>
        ))}
      </div>
      <div className="welcome-more">
        <button type="button" className="btn" onClick={() => choose(onAddBook)}>
          <Plus size={16} /> {t('Add my own', 'Apni book daalo')}
        </button>
        <button type="button" className="btn" onClick={() => choose(onTalk)}>
          <Mic size={16} /> {t('Just tell Mempa', 'Mempa ko bol do')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => ref.current?.close()}>
          {t('Look around first', 'Pehle dekhna hai')}
        </button>
      </div>
    </dialog>
  );
}
