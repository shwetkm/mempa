import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import type { Book, Collection } from '../types/mempa';
import { buildCollectionTree, flattenCollectionOptions, getDescendantCollectionIds, type CollectionTreeNode } from '../lib/collections';
import { useT } from '../lib/uiText';

type ShelvesDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  shelves: Collection[];
  books: Book[];
  onCreate: (name: string, insideOf: string | null) => void;
  onRename: (id: string, name: string) => void;
  onPutInside: (id: string, parentId: string | null) => void;
  onShift: (id: string, by: -1 | 1) => void;
  onDelete: (id: string) => void;
};

/** Add, rename, reorder, nest and delete shelves. Every change is saved as it is made. */
export function ShelvesDialog({ isOpen, onClose, shelves, books, onCreate, onRename, onPutInside, onShift, onDelete }: ShelvesDialogProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) {
      setDraft('');
      setProblem('');
      setDeleting(null);
      d.showModal();
    }
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  const taken = (name: string, except?: string) => shelves.some((s) => s.id !== except && s.name.trim().toLowerCase() === name.trim().toLowerCase());
  const takenText = (name: string) => t(`You already have a shelf called “${name}”.`, `“${name}” naam ki shelf pehle se hai.`);
  const options = flattenCollectionOptions(shelves, books);

  const rename = (shelf: Collection, input: HTMLInputElement) => {
    const name = input.value.trim();
    if (name === shelf.name) return setProblem('');
    if (!name || taken(name, shelf.id)) {
      setProblem(name ? takenText(name) : t('A shelf needs a name.', 'Shelf ka naam zaroori hai.'));
      input.value = shelf.name;
      return;
    }
    setProblem('');
    onRename(shelf.id, name);
  };

  const row = (node: CollectionTreeNode, i: number, siblings: CollectionTreeNode[]) => {
    const { collection: shelf, depth, totalCount, children } = node;
    const own = getDescendantCollectionIds(shelves, shelf.id);
    return (
      <li key={shelf.id}>
        <div className="shelf-row" style={{ marginInlineStart: `${Math.min(depth, 3) * 1.1}rem` }}>
          <input
            type="text"
            key={shelf.name}
            defaultValue={shelf.name}
            maxLength={60}
            aria-label={t(`Name of the shelf “${shelf.name}”`, `Shelf “${shelf.name}” ka naam`)}
            onBlur={(e) => rename(shelf, e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
          <small>{totalCount}</small>
          <button type="button" className="shelf-tool" disabled={i === 0} aria-label={t(`Move “${shelf.name}” up`, `“${shelf.name}” upar karo`)} onClick={() => { setProblem(''); onShift(shelf.id, -1); }}>
            <ArrowUp size={17} aria-hidden="true" />
          </button>
          <button type="button" className="shelf-tool" disabled={i === siblings.length - 1} aria-label={t(`Move “${shelf.name}” down`, `“${shelf.name}” neeche karo`)} onClick={() => { setProblem(''); onShift(shelf.id, 1); }}>
            <ArrowDown size={17} aria-hidden="true" />
          </button>
          <button type="button" className="shelf-tool" aria-label={t(`Delete “${shelf.name}”`, `“${shelf.name}” hatao`)} onClick={() => { setProblem(''); setDeleting(shelf.id); }}>
            <Trash2 size={17} aria-hidden="true" />
          </button>
          <label>
            <span>{t('Inside', 'Kiske andar')}</span>
            <select value={shelf.parentId && shelves.some((s) => s.id === shelf.parentId) ? shelf.parentId : ''} onChange={(e) => onPutInside(shelf.id, e.target.value || null)}>
              <option value="">{t('No other shelf', 'Kisi ke nahi')}</option>
              {options.filter((o) => !own.has(o.id)).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {deleting === shelf.id && (
          <div className="shelf-delete" role="alert">
            <p>
              {t(`Delete “${shelf.name}”? What is on it stays in My books.`, `“${shelf.name}” hatayein? Iski books My books mein rahengi.`)}
              {children.length > 0 && ` ${t('The shelves inside it stay too.', 'Iske andar ki shelves bhi rahengi.')}`}
            </p>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                setDeleting(null);
                onDelete(shelf.id);
              }}
            >
              {t('Delete shelf', 'Shelf hatao')}
            </button>
            <button type="button" className="btn btn-sm" autoFocus onClick={() => setDeleting(null)}>
              {t('Keep it', 'Rehne do')}
            </button>
          </div>
        )}
        {children.length > 0 && <ul>{children.map(row)}</ul>}
      </li>
    );
  };

  return (
    <dialog ref={ref} className="mempa-dialog shelves" aria-labelledby="shelves-title" onClose={() => isOpen && onClose()}>
      <header>
        <h1 id="shelves-title">{t('Your shelves', 'Aapki shelves')}</h1>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('Close', 'Band karo')}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const name = draft.trim();
          if (!name) return;
          if (taken(name)) return setProblem(takenText(name));
          setProblem('');
          setDraft('');
          onCreate(name, null);
        }}
      >
        <input type="text" value={draft} maxLength={60} onChange={(e) => setDraft(e.target.value)} placeholder={t('Name a new shelf', 'Nayi shelf ka naam')} aria-label={t('Name a new shelf', 'Nayi shelf ka naam')} />
        <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>
          <Plus size={16} aria-hidden="true" /> {t('Add shelf', 'Shelf jodo')}
        </button>
      </form>
      <p className="shelf-problem" role="alert">{problem}</p>
      <div className="shelves-list">
        {shelves.length > 0 ? <ul>{buildCollectionTree(shelves, books).map(row)}</ul> : <p>{t('No shelves yet. Add the first one above.', 'Abhi koi shelf nahi. Upar pehli banao.')}</p>}
      </div>
      <footer>
        <p>{t('Tap a name to change it. Everything is saved right away.', 'Naam badalne ke liye us par tap karo. Sab turant save hota hai.')}</p>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {t('Done', 'Ho gaya')}
        </button>
      </footer>
    </dialog>
  );
}
