import { useEffect, useRef } from 'react';
import { BookOpen } from 'lucide-react';
import type { Book } from '../types/mempa';
import { useT } from '../lib/uiText';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

/** Shown while their phone rings, so the page is already here when they hang up. This screen makes no sound. */
export function PhoneRinging({ open, book, minutes, onStart, onClose }: { open: boolean; book: Book | null; minutes: number; onStart: () => void; onClose: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    if (!d.open) d.showModal();
    return () => {
      if (d.open) d.close();
    };
  }, [open]);

  const page = book?.pdfStorageKey ? book.lastPdfPage : book?.currentPage;
  return (
    <dialog
      ref={ref}
      className="call-screen"
      aria-labelledby="phone-ringing-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <span className="call-logo">
        <MempaBookmarkLogo size={64} />
      </span>
      <h1 id="phone-ringing-title">{t('Your page is ready', 'Aapka page ready hai')}</h1>
      <p>
        {book?.title}
        <br />
        {t(`${minutes} minutes`, `${minutes} minute`)}
        {page ? ` · page ${page}` : ''}
      </p>
      <p className="call-reason">{t('Mempa is calling your phone. Pick up, then start here.', 'Mempa aapke phone par call kar rahi hai. Uthao, phir yahan se shuru karo.')}</p>
      <button type="button" className="call-answer" onClick={onStart} autoFocus>
        <BookOpen size={22} aria-hidden="true" /> {t('Start reading', 'Padhna shuru karo')}
      </button>
      <button type="button" className="call-skip" onClick={onClose}>
        {t('Not now', 'Abhi nahi')}
      </button>
    </dialog>
  );
}
