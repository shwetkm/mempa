import { useEffect, useRef } from 'react';
import { Star } from 'lucide-react';
import type { Book } from '../types/mempa';
import { shortTitle } from '../lib/mempaCall';
import type { GoalSpan, GoalWeek } from '../lib/readingPlan';
import { useT } from '../lib/uiText';

type BookPlanDialogProps = {
  book: Book | null;
  /** The same weeks the Plan page shows */
  weeks: GoalWeek[];
  isTop: boolean;
  isLater: boolean;
  formatDay: (date: string) => string;
  /** Null takes the date away */
  onSetGoal: (by: string | null) => void;
  onSetTop: (isTop: boolean) => void;
  onNotNow: () => void;
  onOpenPlan: () => void;
  onClose: () => void;
};

/** One book's place in the plan, for wherever it is met outside the Plan page. It changes the same goals. */
export function BookPlanDialog({ book, weeks, isTop, isLater, formatDay, onSetGoal, onSetTop, onNotNow, onOpenPlan, onClose }: BookPlanDialogProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const isOpen = Boolean(book);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) d.showModal();
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  const names: Record<GoalSpan, string> = {
    this: t('This week', 'Is hafte'),
    next: t('Next week', 'Agle hafte'),
    month: t('Within a month', 'Ek mahine mein'),
  };
  const current = weeks.find((w) => w.goals.some((g) => g.book.id === book?.id));
  const goal = current?.goals.find((g) => g.book.id === book?.id);

  return (
    <dialog ref={ref} className="mempa-dialog recall" aria-labelledby="book-plan-title" onClose={() => isOpen && onClose()}>
      {book && (
        <>
          <h1 id="book-plan-title">{t(`When do you want to finish “${shortTitle(book.title)}”?`, `“${shortTitle(book.title)}” kab tak poori karni hai?`)}</h1>
          <div className="skip-options book-plan-options">
            {weeks.map((w) => (
              <button key={w.span} type="button" className="btn" aria-pressed={w === current} onClick={() => onSetGoal(w.by)}>
                <span>{names[w.span]}</span>
                <small>{t(`by ${formatDay(w.by)}`, `${formatDay(w.by)} tak`)}</small>
              </button>
            ))}
            <button type="button" className="btn" aria-pressed={!current && !isLater} onClick={() => onSetGoal(null)}>
              <span>{t('No date', 'Koi date nahi')}</span>
              <small>{t('Mempa fits it in around your goals', 'Mempa ise aapke goals ke beech mein daalegi')}</small>
            </button>
            <button type="button" className="btn" aria-pressed={isLater} onClick={onNotNow}>
              <span>{t('Not now', 'Abhi nahi')}</span>
              <small>{t('Leaves your plan', 'Plan se hat jayegi')}</small>
            </button>
          </div>
          <button type="button" className="btn book-plan-top" aria-pressed={isTop} onClick={() => onSetTop(!isTop)}>
            <Star size={18} aria-hidden="true" fill={isTop ? 'currentColor' : 'none'} /> {t('Top priority', 'Sabse zaroori')}
          </button>
          <p role="status">
            {goal?.status === 'passed'
              ? t('The date has passed. Choose a new one.', 'Date nikal gayi. Nayi chuno.')
              : goal?.status === 'late'
                ? goal.finishOn
                  ? t(`Ready on ${formatDay(goal.finishOn)}, not in time`, `${formatDay(goal.finishOn)} tak hogi, time par nahi`)
                  : t('Will not be finished in time', 'Time par poori nahi hogi')
                : goal?.finishOn && t(`You finish it on ${formatDay(goal.finishOn)}`, `${formatDay(goal.finishOn)} ko poori hogi`)}
          </p>
          <div className="book-plan-end">
            <button type="button" className="btn btn-primary" onClick={onClose}>
              {t('Done', 'Ho gaya')}
            </button>
            <button type="button" className="recall-link" onClick={onOpenPlan}>
              {t('See your plan', 'Apna plan dekho')}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
