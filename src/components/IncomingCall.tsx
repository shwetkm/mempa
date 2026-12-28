import { useEffect, useRef } from 'react';
import { Clock, Phone } from 'lucide-react';
import type { Book } from '../types/mempa';
import { savedCameraState } from '../lib/cameraChoice';
import { startRinging } from '../lib/ringtone';
import { useT } from '../lib/uiText';
import { TryStep } from './TryGuide';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

/** The daily call. Answering opens the book at the right page; there is nothing to decide. */
export function IncomingCall({
  open,
  book,
  minutes,
  reason,
  isTry = false,
  onAnswer,
  onLater,
  onSkip,
}: {
  open: boolean;
  book: Book | null;
  minutes: number;
  /** Why Mempa picked this book */
  reason: string;
  /** A first visit: this ring is step one, and there is nothing to postpone */
  isTry?: boolean;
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
        (isTry ? onSkip : onLater)();
      }}
    >
      {isTry && <TryStep step={1} />}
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
      {isTry && savedCameraState() === 'on' && (
        <p className="call-reason">{t('It uses your camera to notice when you get distracted. The video never leaves this device.', 'Dhyan bhatke toh camera se pehchaan leti hai. Video isi device par rehta hai.')}</p>
      )}
      <button type="button" className="call-answer" onClick={onAnswer} autoFocus>
        <Phone size={22} aria-hidden="true" /> {t('Answer', 'Uthao')}
      </button>
      {!isTry && (
        <button type="button" className="call-later" onClick={onLater}>
          <Clock size={16} aria-hidden="true" /> {t('In 30 minutes', '30 minute baad')}
        </button>
      )}
      <button type="button" className="call-skip" onClick={onSkip}>
        {isTry ? t('Look around first', 'Pehle dekhna hai') : t('Not today', 'Aaj nahi')}
      </button>
    </dialog>
  );
}
