import { useEffect, useRef } from 'react';
import type { Book } from '../types/mempa';
import { shortTitle } from '../lib/mempaCall';
import { SHORT_PART } from '../lib/readingPlan';
import { useT } from '../lib/uiText';

export type PutOffAnswer = 'shorter' | 'later' | 'keep';

/** Asked once a book has been moved to a later day three times. The answer changes the plan and is remembered. */
export function PutOffDialog({ book, onAnswer }: { book: Book | null; onAnswer: (answer: PutOffAnswer) => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const isOpen = Boolean(book);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) d.showModal();
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  const options: Array<[PutOffAnswer, string, string]> = [
    ['shorter', t('It feels too long', 'Bahut lambi lagti hai'), t(`${SHORT_PART} minutes at a time`, `Ek baar mein ${SHORT_PART} minute`)],
    ['later', t('I do not want it right now', 'Abhi nahi padhni'), t('Leaves your plan', 'Plan se hat jayegi')],
    ['keep', t('I was just busy', 'Bas time nahi mila'), t('Stays where it is', 'Wahin rahegi')],
  ];
  return (
    <dialog ref={ref} className="mempa-dialog recall" aria-labelledby="put-off-title" onClose={() => isOpen && onAnswer('keep')}>
      {book && (
        <>
          <h1 id="put-off-title">{t(`“${shortTitle(book.title)}” keeps moving. What is getting in the way?`, `“${shortTitle(book.title)}” baar baar aage badh rahi hai. Dikkat kya hai?`)}</h1>
          <div className="skip-options">
            {options.map(([answer, label, note]) => (
              <button key={answer} type="button" className="btn" onClick={() => onAnswer(answer)}>
                <span>{label}</span>
                <small>{note}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </dialog>
  );
}
