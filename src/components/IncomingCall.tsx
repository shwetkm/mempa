import { useEffect, useRef } from 'react';
import { Clock, Phone } from 'lucide-react';
import type { Book } from '../types/mempa';
import { startRinging } from '../lib/ringtone';
import { useT } from '../lib/uiText';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

/** The daily call. Answering opens the book at the right page; there is nothing to decide. */
export function IncomingCall({
  open,
  book,
  minutes,
  reason,
  onAnswer,
  onLater,
  onSkip,
}: {
  open: boolean;
  book: Book | null;
  minutes: number;
  /** Why Mempa picked this book */
  reason: string;
  onAnswer: () => void;
  onLater: () => void;
  onSkip: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    if (!d.open) d.showModal();
    const stop = startRinging();
    return () => {
      stop();
      if (d.open) d.close();
    };
  }, [open]);

  const page = book?.pdfStorageKey ? book.lastPdfPage : book?.currentPage;
  return (
    <dialog
      ref={ref}
      className="call-screen"
      aria-labelledby="call-title"
      onCancel={(e) => {
        e.preventDefault();
        onLater();
      }}
    >
      <span className="call-logo">
        <MempaBookmarkLogo size={64} />
      </span>
      <h1 id="call-title">{t('Mempa is calling', 'Mempa ka call')}</h1>
      <p>
        {book?.title}
        <br />
        {t(`${minutes} minutes`, `${minutes} minute`)}
        {page ? ` · page ${page}` : ''}
      </p>
      <p className="call-reason">{reason}</p>
      <button type="button" className="call-answer" onClick={onAnswer} autoFocus>
        <Phone size={22} aria-hidden="true" /> {t('Answer', 'Uthao')}
      </button>
      <button type="button" className="call-later" onClick={onLater}>
        <Clock size={16} aria-hidden="true" /> {t('In 30 minutes', '30 minute baad')}
      </button>
      <button type="button" className="call-skip" onClick={onSkip}>
        {t('Not today', 'Aaj nahi')}
      </button>
    </dialog>
  );
}
