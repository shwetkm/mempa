import { useState } from 'react';
import { Mic } from 'lucide-react';
import type { Book } from '../types/mempa';
import type { ChapterState, ExamChapter } from '../lib/exam';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { shortTitle } from '../lib/mempaCall';
import { hasTextToCheck } from '../lib/revision';
import { useT } from '../lib/uiText';

type Filter = 'all' | 'revise' | 'unread';
const SHOWN = 12;

type ChapterListProps = {
  chapters: ExamChapter[];
  formatDay: (date: Date) => string;
  onOpen: (book: Book, chapterId: string) => void;
  onExplain: (book: Book, chapterId: string) => void;
  onMark: (bookId: string, chapterId: string, isRead: boolean) => void;
  /** For a paper book, the reader says how well they remember it */
  onSelfCheck: (bookId: string, chapterId: string, isKnown: boolean) => void;
  onNameChapters: (bookId: string, text: string) => boolean;
  onFindChapters: (book: Book) => void;
};

/** The whole syllabus, chapter by chapter. */
export function ChapterList({ chapters, formatDay, onOpen, onExplain, onMark, onSelfCheck, onNameChapters, onFindChapters }: ChapterListProps) {
  const t = useT();
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string[]>([]);
  const isWanted = (c: ExamChapter, f: Filter) => f === 'all' || (f === 'unread' ? !c.isRead : c.state === 'due' || c.state === 'weak');
  const count = (f: Filter) => chapters.filter((c) => isWanted(c, f)).length;
  const books = [...new Map(chapters.map((c) => [c.book.id, c.book])).values()];
  const names: Record<Filter, string> = { all: t('All', 'Saare'), revise: t('To revise', 'Revise karne hain'), unread: t('Not read', 'Nahi padhe') };

  const stateLine = ({ state, review }: ExamChapter) => {
    const words: Record<ChapterState, string> = {
      unread: t('Not read yet', 'Abhi nahi padha'),
      read: t('Read. Not explained yet', 'Padh liya. Abhi samjhaya nahi'),
      remembered: review ? t(`Remembered. Next on ${formatDay(review.dueAt)}`, `Yaad hai. Agli baar ${formatDay(review.dueAt)}`) : '',
      weak: review?.isDue ? t('Needs another look', 'Phir dekhna hai') : review ? t(`Needs another look on ${formatDay(review.dueAt)}`, `${formatDay(review.dueAt)} ko phir dekhna hai`) : '',
      due: t('Time to revise', 'Revise karne ka time'),
    };
    return words[state] + (review?.event.isSelfChecked ? ` · ${t('marked by you', 'aapne mark kiya')}` : '');
  };

  if (!chapters.length) return <p>{t('Add your books and notes first. Their chapters will be listed here.', 'Pehle apni books aur notes daalo. Unke chapters yahan dikhenge.')}</p>;

  return (
    <div className="chapter-list">
      <div className="plan-span" role="group" aria-label={t('Which chapters', 'Kaunse chapters')}>
        {(Object.keys(names) as Filter[]).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {names[f]} {count(f)}
          </button>
        ))}
      </div>
      {count(filter) === 0 && <p>{filter === 'revise' ? t('Nothing to revise right now.', 'Abhi kuch revise nahi karna.') : t('You have read every chapter.', 'Saare chapters padh liye.')}</p>}
      {books.map((book) => {
        const all = chapters.filter((c) => c.book.id === book.id);
        const own = all.filter((c) => isWanted(c, filter));
        if (!own.length) return null;
        const isOpen = open.includes(book.id);
        const share = `${all.filter((c) => c.isRead).length}/${all.length}`;
        return (
          <section key={book.id} aria-label={book.title}>
            <header>
              <h2 className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</h2>
              <span>{t(`${share} chapters read`, `${share} chapters padhe`)}</span>
            </header>
            {all.length === 1 && book.format === 'physical_book' && <NameChapters onSave={(text) => onNameChapters(book.id, text)} />}
            {all.length === 1 && book.pdfStorageKey && (book.pdfPageCount || 0) >= 30 && (
              <div className="chapter-help">
                <p>{t('This PDF is one long part. Mempa can look for its chapters, or make parts of 20 pages.', 'Yeh PDF ek hi lamba hissa hai. Mempa iske chapters dhoondh sakti hai, ya 20 page ke hisse bana sakti hai.')}</p>
                <button type="button" className="btn btn-sm" onClick={() => onFindChapters(book)}>
                  {t('Find the chapters', 'Chapters dhoondho')}
                </button>
              </div>
            )}
            <ul>
              {(isOpen ? own : own.slice(0, SHOWN)).map((c) => {
                const canCheck = hasTextToCheck(book, c.chapter);
                return (
                  <li key={c.chapter.id} data-state={c.state}>
                    <div>
                      <button type="button" className={`chapter-name ${detectIndicScriptClass(c.chapter.title)}`} onClick={() => onOpen(book, c.chapter.id)}>
                        {c.chapter.title}
                      </button>
                      <p>{stateLine(c)}</p>
                    </div>
                    <div className="plan-item-actions">
                      {c.isRead || c.review ? (
                        canCheck ? (
                          <button type="button" className={`btn btn-sm ${c.review?.isDue ? 'btn-primary' : ''}`} aria-label={t(`Explain “${c.chapter.title}”`, `“${c.chapter.title}” samjhao`)} onClick={() => onExplain(book, c.chapter.id)}>
                            <Mic size={14} aria-hidden="true" /> {t('Explain it', 'Samjhao')}
                          </button>
                        ) : (
                          <>
                            <button type="button" className="btn btn-sm" aria-label={t(`I remember “${c.chapter.title}”`, `“${c.chapter.title}” yaad hai`)} onClick={() => onSelfCheck(book.id, c.chapter.id, true)}>
                              {t('I remember it', 'Yaad hai')}
                            </button>
                            <button type="button" className="btn btn-sm" aria-label={t(`I forgot “${c.chapter.title}”`, `“${c.chapter.title}” bhool gaye`)} onClick={() => onSelfCheck(book.id, c.chapter.id, false)}>
                              {t('I forgot', 'Bhool gaye')}
                            </button>
                          </>
                        )
                      ) : null}
                      <button type="button" className="recall-link" aria-label={c.isRead ? t(`Mark “${c.chapter.title}” as not read`, `“${c.chapter.title}” ko nahi padha mark karo`) : t(`Mark “${c.chapter.title}” as read`, `“${c.chapter.title}” ko padha hua mark karo`)} onClick={() => onMark(book.id, c.chapter.id, !c.isRead)}>
                        {c.isRead ? t('Mark as not read', 'Nahi padha mark karo') : t('Mark as read', 'Padh liya')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {own.length > SHOWN && !isOpen && (
              <button type="button" className="recall-link" onClick={() => setOpen([...open, book.id])}>
                {t(`Show all ${own.length}`, `Saari ${own.length} dikhao`)}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

function NameChapters({ onSave }: { onSave: (text: string) => boolean }) {
  const t = useT();
  const [text, setText] = useState('');
  const isReady = text.split('\n').filter((x) => x.trim()).length >= 2;
  return (
    <form
      className="chapter-help"
      onSubmit={(e) => {
        e.preventDefault();
        if (isReady) onSave(text);
      }}
    >
      <label>
        {t('Type or paste the chapter names, one on each line', 'Chapters ke naam likho ya paste karo, har line par ek')}
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-sm" disabled={!isReady}>
        {t('Save the chapters', 'Chapters save karo')}
      </button>
    </form>
  );
}
