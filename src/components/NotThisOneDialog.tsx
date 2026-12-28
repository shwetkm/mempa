import { useEffect, useRef } from 'react';
import type { Book, BookSkipReason } from '../types/mempa';
import { useT } from '../lib/uiText';

/** One tap to say why, so the next pick is better. No guilt, and nothing is deleted. */
export function NotThisOneDialog({
  book,
  onChoose,
  onClose,
}: {
  book: Book | null;
  onChoose: (reason: BookSkipReason) => void;
  onClose: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const isOpen = Boolean(book);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) d.showModal();
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  const options: Array<[BookSkipReason, string, string]> = [
    ['mood', t('Not in the mood', 'Aaj mood nahi hai'), t('Back tomorrow', 'Kal phir dikhegi')],
    ['hard', t('Too hard right now', 'Abhi mushkil lag rahi hai'), t('Rests for 5 days', '5 din aaram')],
    ['boring', t('It is boring', 'Boring hai'), t('Rests for 3 weeks', '3 hafte aaram')],
  ];
  return (
    <dialog ref={ref} className="mempa-dialog recall" aria-labelledby="not-this-title" onClose={onClose}>
      {book && (
        <>
          <h1 id="not-this-title">{t('Not this one? Why?', 'Yeh nahi? Kyun?')}</h1>
          <p>{book.title}</p>
          <div className="skip-options">
            {options.map(([reason, label, note]) => (
              <button key={reason} type="button" className="btn" onClick={() => onChoose(reason)}>
                <span>{label}</span>
                <small>{note}</small>
              </button>
            ))}
          </div>
          <div className="recall-foot">
            <button type="button" className="recall-link" onClick={() => ref.current?.close()}>
              {t('Keep this one', 'Yahi rehne do')}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
