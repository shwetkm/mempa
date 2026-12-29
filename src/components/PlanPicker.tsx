import { useEffect, useRef, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { Book } from '../types/mempa';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { shortTitle } from '../lib/mempaCall';
import { minutesToFinish } from '../lib/readingPlan';
import { useT } from '../lib/uiText';
import { BookThumb } from './BookThumb';

export type PickRequest = {
  title: string;
  /** Several can be ticked at once. Otherwise the first tap chooses. */
  isMany: boolean;
  /** Left out, because they are already there */
  hide: string[];
  /** Already in another list, and which one. Only a search shows them, so nobody thinks they are lost. */
  planned?: Record<string, string>;
  /** Minutes still free for these, when that is worth knowing */
  minutesFree?: number;
  /** What the button says. Left out, it adds to the plan. */
  action?: string;
  onPick: (bookIds: string[]) => void;
};

/** Finds something on the shelf for the plan. Best fits first, or search. */
export function PlanPicker({ request, books, onAddNew, onClose }: { request: PickRequest | null; books: Book[]; onAddNew: () => void; onClose: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const isOpen = Boolean(request);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) {
      setQuery('');
      setChosen([]);
      d.showModal();
    }
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const planned = request?.planned || {};
  const isMatch = (b: Book) => words.every((w) => `${b.title} ${b.author} ${(b.tags || []).join(' ')}`.toLowerCase().includes(w));
  const pool = books.filter((b) => !request?.hide.includes(b.id) && !planned[b.id]);
  const shown = pool.filter(isMatch);
  const elsewhere = words.length ? books.filter((b) => planned[b.id] && isMatch(b)) : [];
  const minutes = pool.filter((b) => chosen.includes(b.id)).reduce((sum, b) => sum + minutesToFinish(b), 0);
  const free = request?.minutesFree;

  return (
    <dialog ref={ref} className="mempa-dialog plan-picker" aria-labelledby="plan-picker-title" onClose={() => isOpen && onClose()}>
      {request && (
        <>
          <header>
            <h1 id="plan-picker-title">{request.title}</h1>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('Close', 'Band karo')}>
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <label className="plan-search">
            <Search size={18} aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Find a book or article', 'Book ya article dhoondo')} aria-label={t('Find a book or article', 'Book ya article dhoondo')} />
          </label>
          <ul>
            {shown.map((book) => {
              const row = (
                <>
                  <BookThumb book={book} />
                  <span className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</span>
                  {!book.finished && <small>{t(`${minutesToFinish(book)} min`, `${minutesToFinish(book)} min`)}</small>}
                </>
              );
              return (
                <li key={book.id}>
                  {request.isMany ? (
                    <label>
                      <input type="checkbox" checked={chosen.includes(book.id)} onChange={(e) => setChosen((prev) => (e.target.checked ? [...prev, book.id] : prev.filter((id) => id !== book.id)))} />
                      {row}
                    </label>
                  ) : (
                    <button type="button" onClick={() => request.onPick([book.id])}>
                      {row}
                    </button>
                  )}
                </li>
              );
            })}
            {elsewhere.map((book) => (
              <li key={book.id} className="plan-elsewhere">
                <BookThumb book={book} />
                <div>
                  <span className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</span>
                  <small>{t(`Already in: ${planned[book.id]}`, `Pehle se hai: ${planned[book.id]}`)}</small>
                </div>
              </li>
            ))}
            {shown.length + elsewhere.length === 0 && (
              <li className="plan-none">{words.length ? t('Nothing here by that name.', 'Is naam ka kuch nahi mila.') : t('Everything is already in your plan.', 'Sab kuch pehle se plan mein hai.')}</li>
            )}
          </ul>
          <footer>
            <button type="button" className="recall-link" onClick={onAddNew}>
              <Plus size={16} aria-hidden="true" /> {t('Add something new', 'Kuch naya daalo')}
            </button>
            {request.isMany && (
              <div>
                <p role="status" data-over={free !== undefined && minutes > free}>
                  {chosen.length > 0 && (request.action ? t(`${chosen.length} chosen`, `${chosen.length} chune`) : t(`${minutes} minutes chosen`, `${minutes} minute chune`))}
                  {chosen.length > 0 && free !== undefined && ' · '}
                  {free !== undefined && t(`${free} minutes free`, `${free} minute khaali`)}
                </p>
                <button type="button" className="btn btn-primary" disabled={chosen.length === 0} onClick={() => request.onPick(chosen)}>
                  {request.action || t('Add to my plan', 'Plan mein daalo')}
                </button>
              </div>
            )}
          </footer>
        </>
      )}
    </dialog>
  );
}
