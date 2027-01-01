import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, Mic, Plus } from 'lucide-react';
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

export function markWelcomeSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Private mode: it may ask again next time.
  }
}

/** First visit: one question, not a tour. Choosing an answer opens the book. */
export function WelcomeDialog({
  open,
  books,
  wishedBook,
  oldBooks,
  onKeepOldBooks,
  onAddWished,
  onClose,
  onOpenBook,
  onAddBook,
  onTalk,
  onExam,
}: {
  open: boolean;
  books: Book[];
  /** Named on the homepage call */
  wishedBook?: string | null;
  /** Books found in this browser from before accounts had their own shelf */
  oldBooks: number;
  onKeepOldBooks: () => void;
  onAddWished: (title: string) => void;
  onClose: () => void;
  onOpenBook: (bookId: string) => void;
  onAddBook: (title?: string) => void;
  onTalk: () => void;
  /** Left out once an exam is set */
  onExam?: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const isEmpty = books.length === 0;
  const choices = books.filter((b) => !b.archived && !b.finished).slice(0, wishedBook ? 2 : 3);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const handleClose = () => {
    markWelcomeSeen();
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
          : t('What are you studying right now?', 'Abhi kya padh rahe ho?')}
      </h1>
      <p>
        {isEmpty
          ? t('Start with one book. Mempa calls you when it is time to read, and keeps you company while you do.', 'Ek book se shuru karo. Padhne ke time Mempa call karegi, aur padhte waqt saath rahegi.')
          : t(
              'Pick one. Read a little, then tell Mempa what you remember. That is the whole idea.',
              'Ek chuno. Thoda padho, phir Mempa ko batao kya yaad raha. Bas itna hi.',
            )}
      </p>
      {oldBooks > 0 && isEmpty && (
        <p className="welcome-old">
          {t(`This browser already has ${oldBooks} saved books. Are they yours?`, `Is browser mein pehle se ${oldBooks} books hain. Kya yeh aapki hain?`)}{' '}
          <button type="button" className="recall-link" onClick={() => choose(onKeepOldBooks)}>
            {t('Yes, use them', 'Haan, meri hain')}
          </button>
        </p>
      )}
      {isEmpty && !wishedBook && (
        <form
          className="welcome-name"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) choose(() => onAddBook(name.trim()));
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name of the book or subject', 'Book ya subject ka naam')} aria-label={t('Name of the book', 'Book ka naam')} />
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            {t('Next', 'Aage')}
          </button>
        </form>
      )}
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
        {onExam && (
          <button type="button" className="btn" onClick={() => choose(onExam)}>
            <CalendarCheck size={16} /> {t('I have an exam', 'Mera exam hai')}
          </button>
        )}
        <button type="button" className="btn" onClick={() => choose(() => onAddBook())}>
          <Plus size={16} /> {isEmpty ? t('Add a PDF or link', 'PDF ya link daalo') : t('Add my own', 'Apni book daalo')}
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
