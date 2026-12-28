import { useEffect, useRef } from 'react';
import { useT } from '../lib/uiText';

export type ReadingCopy = 'paper' | 'pdf' | 'url';

/** The reader named a book. The only thing left to know is what they will read it from. */
export function HowToReadDialog({ title, onChoose, onClose }: { title: string | null; onChoose: (copy: ReadingCopy) => void; onClose: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (title && !d.open) d.showModal();
    if (!title && d.open) d.close();
  }, [title]);

  const choices: [ReadingCopy, string, string][] = [
    ['paper', t('A paper book', 'Paper wali book'), t('Mempa keeps the time while you read it', 'Aap padho, time Mempa dekhegi')],
    ['pdf', t('A PDF', 'PDF'), t('Read it here, on this screen', 'Yahin screen par padho')],
    ['url', t('A web page', 'Web page'), t('Paste its link', 'Uska link daalo')],
  ];
  return (
    <dialog ref={ref} className="mempa-dialog welcome" aria-labelledby="how-title" onClose={onClose}>
      <h1 id="how-title">{t(`How will you read ${title}?`, `${title} kaise padhoge?`)}</h1>
      <div className="welcome-choices">
        {choices.map(([copy, label, hint]) => (
          <button key={copy} type="button" onClick={() => onChoose(copy)}>
            <strong>{label}</strong>
            <span>{hint}</span>
          </button>
        ))}
      </div>
    </dialog>
  );
}
