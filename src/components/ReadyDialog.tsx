import { useEffect, useRef } from 'react';
import { BookOpen } from 'lucide-react';
import type { Book } from '../types/mempa';
import { shortTitle } from '../lib/mempaCall';
import { hasDeclinedCalls } from '../lib/phoneCall';
import { useT } from '../lib/uiText';
import { DailyCall, type DailyCallProps } from './DailyCall';

/** After adding a book: when should Mempa call, and shall we start now? */
export function ReadyDialog({ book, minutes, dailyCall, onStart, onClose }: {
  book: Book | null;
  minutes: number;
  dailyCall: DailyCallProps;
  onStart: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const isOpen = Boolean(book);
  const status = dailyCall.phone?.status;
  const needsNumber = Boolean(status?.canSave && !status.saved?.daily && !hasDeclinedCalls());
  // Decided once per opening, so the card stays to show what was just set.
  const asksForTime = useRef(false);
  const wasOpen = useRef(false);
  if (isOpen && (!wasOpen.current || needsNumber)) asksForTime.current = asksForTime.current || !dailyCall.enabled || needsNumber;
  if (!isOpen) asksForTime.current = false;
  wasOpen.current = isOpen;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) d.showModal();
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  return (
    <dialog ref={ref} className="mempa-dialog welcome" aria-labelledby="ready-title" onClose={onClose}>
      {book && (
        <>
          <h1 id="ready-title">{t(`${shortTitle(book.title)} is on your shelf`, `${shortTitle(book.title)} shelf par aa gayi`)}</h1>
          {asksForTime.current && <DailyCall key={dailyCall.times.join()} {...dailyCall} />}
          <div className="welcome-more">
            <button type="button" className={asksForTime.current ? 'btn' : 'btn btn-primary'} onClick={onStart}>
              <BookOpen size={16} aria-hidden="true" /> {t(`Read for ${minutes} minutes now`, `Abhi ${minutes} minute padho`)}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => ref.current?.close()}>
              {t('Later', 'Baad mein')}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
