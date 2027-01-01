import { useState } from 'react';
import { BookOpen, Plus, Star } from 'lucide-react';
import type { Book } from '../types/mempa';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { shortTitle } from '../lib/mempaCall';
import { minutesToFinish, type GoalSpan, type GoalWeek, type ReadingPlan } from '../lib/readingPlan';
import { useT } from '../lib/uiText';
import { BookThumb } from './BookThumb';
import type { PickRequest } from './PlanPicker';

type PlanGoalsProps = {
  plan: ReadingPlan;
  weeks: GoalWeek[];
  /** Everything that can be planned, best first */
  books: Book[];
  top: Book | null;
  minutesThatFit: (bookIds: string[]) => number | null;
  formatDay: (date: string) => string;
  formatWeekday: (date: string) => string;
  onPick: (request: PickRequest) => void;
  /** Null takes the date away */
  onSetGoal: (bookIds: string[], by: string | null) => void;
  onSetTop: (bookId: string | null) => void;
  onNotNow: (bookId: string) => void;
  onMinutes: (minutes: number) => void;
  onRead: (bookId: string) => void;
};

/** What the reader wants to finish, and by when. Mempa works out the days. */
export function PlanGoals({ plan, weeks, books, top, minutesThatFit, formatDay, formatWeekday, onPick, onSetGoal, onSetTop, onNotNow, onMinutes, onRead }: PlanGoalsProps) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);

  const spanName: Record<GoalSpan, string> = {
    this: t('This week', 'Is hafte'),
    next: t('Next week', 'Agle hafte'),
    month: t('Within a month', 'Ek mahine mein'),
  };
  const question: Record<GoalSpan, string> = {
    this: t('What do you want to finish this week?', 'Is hafte kya poora karna hai?'),
    next: t('What do you want to finish next week?', 'Agle hafte kya poora karna hai?'),
    month: t('What do you want to finish within a month?', 'Ek mahine mein kya poora karna hai?'),
  };
  const dated = new Set(weeks.flatMap((w) => w.goals.map((g) => g.book.id)));
  const others = books.filter((b) => !dated.has(b.id) && b.id !== top?.id);
  const topEnds = top && plan.finishes.find((f) => f.book.id === top.id)?.date;

  /** The next few sittings Mempa set aside for it, so the date is not just a promise. */
  const whenRead = (book: Book) => {
    const sittings = plan.days.flatMap((day) => day.items.filter((x) => x.book.id === book.id).map((x) => `${formatWeekday(day.date)} ${t(`${x.minutes} min`, `${x.minutes} min`)}`));
    const left = t(`${minutesToFinish(book)} minutes left`, `${minutesToFinish(book)} minute baaki`);
    return sittings.length ? `${left}: ${sittings.slice(0, 4).join(' · ')}${sittings.length > 4 ? '…' : ''}` : left;
  };

  const chooseTop = () =>
    onPick({
      title: t('What matters most right now?', 'Abhi sabse zaroori kya hai?'),
      isMany: false,
      hide: top ? [top.id] : [],
      onPick: ([id]) => onSetTop(id),
    });

  const mover = (book: Book, current?: GoalSpan) => (
    <select
      className="plan-move"
      value=""
      aria-label={t(`When to finish “${book.title}”`, `“${book.title}” kab tak poori karni hai`)}
      onChange={(e) => {
        const to = e.target.value;
        if (to === 'later') return onNotNow(book.id);
        onSetGoal([book.id], to === 'none' ? null : weeks.find((w) => w.span === to)!.by);
      }}
    >
      <option value="" disabled>
        {current ? t('Move', 'Badlo') : t('Finish by', 'Kab tak')}
      </option>
      {weeks.map((w) => (w.span === current ? null : <option key={w.span} value={w.span}>{spanName[w.span]}</option>))}
      {current && <option value="none">{t('No date', 'Koi date nahi')}</option>}
      <option value="later">{t('Not now', 'Abhi nahi')}</option>
    </select>
  );

  const star = (book: Book) => {
    const isTop = book.id === top?.id;
    return (
      <button
        type="button"
        className="plan-star"
        aria-pressed={isTop}
        title={t('Top priority', 'Sabse zaroori')}
        aria-label={t(`Top priority: ${book.title}`, `Sabse zaroori: ${book.title}`)}
        onClick={() => onSetTop(isTop ? null : book.id)}
      >
        <Star size={20} aria-hidden="true" fill={isTop ? 'currentColor' : 'none'} />
      </button>
    );
  };

  return (
    <>
      <section className="plan-top" aria-labelledby="plan-top">
        <h2 id="plan-top">
          <Star size={18} aria-hidden="true" fill="currentColor" /> {t('Top priority', 'Sabse zaroori')}
        </h2>
        {top ? (
          <>
            <div>
              <BookThumb book={top} />
              <div>
                <h3 className={detectIndicScriptClass(top.title)}>{shortTitle(top.title)}</h3>
                <p>
                  {t(`${minutesToFinish(top)} minutes left`, `${minutesToFinish(top)} minute baaki`)}
                  {topEnds && ` · ${t(`you finish it on ${formatDay(topEnds)}`, `${formatDay(topEnds)} ko poori hogi`)}`}
                </p>
                <p>{t('It comes first on every reading day.', 'Har reading day par yeh sabse pehle aati hai.')}</p>
              </div>
            </div>
            <div className="plan-top-actions">
              <button type="button" className="call-answer" onClick={() => onRead(top.id)}>
                <BookOpen size={18} aria-hidden="true" /> {t('Read now', 'Abhi padho')}
              </button>
              <button type="button" className="btn" onClick={chooseTop}>
                {t('Change', 'Badlo')}
              </button>
              <button type="button" className="recall-link" onClick={() => onSetTop(null)}>
                {t('Remove', 'Hatao')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>{t('Choose one. It comes first every day until you finish it.', 'Ek chuno. Poori hone tak roz sabse pehle wahi aayegi.')}</p>
            <div className="plan-top-actions">
              <button type="button" className="call-answer" onClick={chooseTop}>
                {t('Choose my top priority', 'Sabse zaroori chuno')}
              </button>
            </div>
          </>
        )}
      </section>

      {weeks.map((week) => {
        const { span, goals, minutesNeeded } = week;
        const late = goals.filter((g) => g.status === 'late');
        // A minute or two left over is read in the sitting before, so it can all fit in slightly less.
        const minutesThere = late.length ? week.minutesThere : Math.max(week.minutesThere, minutesNeeded);
        // One piece: translated apart, "5 of 30" can come out as "30 of 5".
        const load = `${minutesNeeded}/${minutesThere}`;
        const fit = late.length > 0 ? minutesThatFit(late.map((g) => g.book.id)) : null;
        const movable = [...late].reverse().find((g) => g.book.id !== top?.id);
        const after = weeks[weeks.indexOf(week) + 1];
        return (
          <section key={span} className="plan-week" aria-labelledby={`plan-${span}`}>
            <header>
              <h2 id={`plan-${span}`}>
                {spanName[span]} <span>{t(`by ${formatDay(week.by)}`, `${formatDay(week.by)} tak`)}</span>
              </h2>
              {goals.length > 0 && (
                <div className="plan-load" data-over={late.length > 0}>
                  <progress value={Math.min(minutesNeeded, minutesThere)} max={Math.max(1, minutesThere)} aria-hidden="true" />
                  <span>{t(`${load} minutes`, `${load} minute`)}</span>
                </div>
              )}
            </header>
            {goals.length > 0 && (
              <ul>
                {goals.map(({ book, status, finishOn }) => (
                  <li key={book.id}>
                    <BookThumb book={book} />
                    <div>
                      <h3 className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</h3>
                      <p data-late={status !== 'fits'}>
                        {status === 'passed'
                          ? t('The date has passed. Choose a new one.', 'Date nikal gayi. Nayi chuno.')
                          : status === 'late'
                            ? finishOn
                              ? t(`Ready on ${formatDay(finishOn)}, not in time`, `${formatDay(finishOn)} tak hogi, time par nahi`)
                              : t('Will not be finished in time', 'Time par poori nahi hogi')
                            : finishOn
                              ? t(`You finish it on ${formatDay(finishOn)}`, `${formatDay(finishOn)} ko poori hogi`)
                              : t(`${minutesToFinish(book)} minutes left`, `${minutesToFinish(book)} minute baaki`)}
                      </p>
                      {(status !== 'fits' || finishOn) && <p>{whenRead(book)}</p>}
                    </div>
                    <div className="plan-item-actions">
                      {star(book)}
                      {mover(book, span)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {late.length > 0 && (
              <div className="plan-late">
                <p>{t('This does not all fit. What would help?', 'Yeh sab nahi ho payega. Kya karein?')}</p>
                <div>
                  {fit !== null && (
                    <button type="button" className="btn btn-sm" onClick={() => onMinutes(fit)}>
                      {t(`Read ${fit} minutes a day`, `Roz ${fit} minute padho`)}
                    </button>
                  )}
                  {movable && after && (
                    <button type="button" className="btn btn-sm" onClick={() => onSetGoal([movable.book.id], after.by)}>
                      {after.span === 'next'
                        ? t(`Move “${shortTitle(movable.book.title)}” to next week`, `“${shortTitle(movable.book.title)}” agle hafte karo`)
                        : t(`Give “${shortTitle(movable.book.title)}” a month`, `“${shortTitle(movable.book.title)}” ko ek mahina do`)}
                    </button>
                  )}
                  {movable && !after && (
                    <button type="button" className="btn btn-sm" onClick={() => onSetGoal([movable.book.id], null)}>
                      {t(`Read “${shortTitle(movable.book.title)}” without a date`, `“${shortTitle(movable.book.title)}” bina date ke padho`)}
                    </button>
                  )}
                </div>
              </div>
            )}
            <button
              type="button"
              className="plan-add"
              onClick={() =>
                onPick({
                  title: question[span],
                  isMany: true,
                  hide: goals.map((g) => g.book.id),
                  planned: Object.fromEntries(weeks.filter((w) => w !== week).flatMap((w) => w.goals.map((g) => [g.book.id, spanName[w.span]]))),
                  minutesFree: Math.max(0, minutesThere - minutesNeeded),
                  onPick: (ids) => onSetGoal(ids, week.by),
                })
              }
            >
              <Plus size={18} aria-hidden="true" /> {goals.length > 0 ? t('Add more', 'Aur daalo') : question[span]}
            </button>
          </section>
        );
      })}

      {others.length > 0 && (
        <section className="plan-waiting">
          <h2>{t(`${others.length} without a date`, `${others.length} bina date ke`)}</h2>
          <p>{t('Mempa fits these in around your goals, best first.', 'Mempa inhe aapke goals ke beech mein daalti hai, sabse sahi pehle.')}</p>
          <ul>
            {(showAll ? others : others.slice(0, 5)).map((book) => (
              <li key={book.id}>
                <BookThumb book={book} />
                <span className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</span>
                <div className="plan-item-actions">
                  {star(book)}
                  {mover(book)}
                </div>
              </li>
            ))}
          </ul>
          {others.length > 5 && !showAll && (
            <button type="button" className="recall-link" onClick={() => setShowAll(true)}>
              {t(`Show all ${others.length}`, `Saari ${others.length} dikhao`)}
            </button>
          )}
        </section>
      )}
    </>
  );
}
