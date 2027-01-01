import { localeOf } from '../lib/region';
import { useState, type ReactNode } from 'react';
import { BookOpen, Check, Mic, Minus, Plus } from 'lucide-react';
import type { Book, ReadingPlannerSettings } from '../types/mempa';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { shortTitle } from '../lib/mempaCall';
import { fromKey, type GoalWeek, type PlanDay, type ReadingPlan } from '../lib/readingPlan';
import { MIN_SESSION } from '../lib/sessionPlan';
import { useT, useUiLang } from '../lib/uiText';
import { BookThumb } from './BookThumb';
import { PlanGoals } from './PlanGoals';
import { PlanPicker, type PickRequest } from './PlanPicker';

type Line = [en: string, hinglish: string];
export type PlanSpan = 'goals' | 'days' | 'chapters';
type PlannerViewProps = {
  /** The exam, or an invitation to set one */
  exam: ReactNode;
  /** Every chapter of the syllabus. Only with an exam. */
  chapters: ReactNode | null;
  span: PlanSpan;
  onSpan: (span: PlanSpan) => void;
  maxMinutes: number;
  plan: ReadingPlan;
  weeks: GoalWeek[];
  /** Everything unfinished that can be planned, best first */
  books: Book[];
  minutesThatFit: (bookIds: string[]) => number | null;
  settings: ReadingPlannerSettings;
  /** What Mempa would choose, from how they really read */
  learned: { weekday: number; weekend: number };
  /** A weekday they never read on */
  suggestedDayOff: number | null;
  /** Reading times a day */
  sittings: number;
  laterBooks: Book[];
  /** Why Mempa put it here, and which memory that came from */
  whyThis: (book: Book) => { reason: Line; from: 'goal' | 'date' | null };
  onChangeWhy: (from: 'goal' | 'date', bookId: string) => void;
  onChange: (patch: Partial<ReadingPlannerSettings>) => void;
  /** A date moves it there. Null keeps it out of the plan. */
  onMove: (bookId: string, date: string | null) => void;
  onBringBack: (bookId: string) => void;
  /** To finish by this date. Null takes the date away. */
  onSetGoal: (bookIds: string[], by: string | null) => void;
  onSetTop: (bookId: string | null) => void;
  /** Puts another book on this day. With no book to replace, it is read as well. */
  onPutOnDay: (bookId: string, date: string, insteadOf: string | null) => void;
  onRead: (bookId: string) => void;
  onAdd: () => void;
  onAskMempa: () => void;
};

/** The whole shelf, spread over the days ahead. */
export function PlannerView({
  exam,
  chapters,
  span: asked,
  onSpan: setSpan,
  maxMinutes,
  plan,
  weeks,
  books,
  minutesThatFit,
  settings,
  learned,
  suggestedDayOff,
  sittings,
  laterBooks,
  whyThis,
  onChangeWhy,
  onChange,
  onMove,
  onBringBack,
  onSetGoal,
  onSetTop,
  onPutOnDay,
  onRead,
  onAdd,
  onAskMempa,
}: PlannerViewProps) {
  const t = useT();
  const lang = useUiLang();
  const span = asked === 'chapters' && !chapters ? 'goals' : asked;
  const [request, setRequest] = useState<PickRequest | null>(null);

  const locale = localeOf(lang);
  const format = (key: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options).format(fromKey(key));
  const dayMonth = (key: string) => format(key, { day: 'numeric', month: 'short' });
  const formatDay = (key: string) => format(key, { weekday: 'short', day: 'numeric', month: 'short' });
  const weekdayName = (day: number, weekday: 'short' | 'long') => new Intl.DateTimeFormat(locale, { weekday }).format(new Date(2026, 1, 1 + day, 12));
  const dayName = (i: number, day: PlanDay) => (i === 0 ? t('Today', 'Aaj') : i === 1 ? t('Tomorrow', 'Kal') : weekdayName(day.weekday, 'long'));

  const week = plan.days.slice(0, 7);
  const top = books.find((b) => b.id === settings.top) || null;
  const weekdayMinutes = settings.minutesPerDay ?? learned.weekday;
  // One minute at a time would take all day for someone studying for hours.
  const step = weekdayMinutes >= 60 ? 15 : 1;
  const setMinutes = (by: number) => onChange({ minutesPerDay: Math.min(maxMinutes, Math.max(MIN_SESSION, weekdayMinutes + by)) });
  const toggleDay = (day: number) => {
    const next = settings.daysOff.includes(day) ? settings.daysOff.filter((d) => d !== day) : [...settings.daysOff, day];
    if (next.length < 7) onChange({ daysOff: next });
  };

  const mover = (book: Book, current: string) => (
    <select
      className="plan-move"
      value=""
      aria-label={t(`Move “${book.title}”`, `“${book.title}” ka din badlo`)}
      onChange={(e) => onMove(book.id, e.target.value === 'later' ? null : e.target.value)}
    >
      <option value="" disabled>
        {t('Move', 'Badlo')}
      </option>
      {week.map((d, i) => (d.date === current ? null : <option key={d.date} value={d.date}>{dayName(i, d)}</option>))}
      <option value="later">{t('Not now', 'Abhi nahi')}</option>
    </select>
  );

  if (books.length === 0 && laterBooks.length === 0) {
    return (
      <div className="page-container plan-page">
        <h1>{t('Your reading plan', 'Aapka reading plan')}</h1>
        <p className="plan-lead">{t('Add what you want to read. Mempa spreads it over your days.', 'Jo padhna hai woh daalo. Mempa use aapke dinon mein baant degi.')}</p>
        <button type="button" className="btn btn-primary" onClick={onAdd}>
          <Plus size={16} aria-hidden="true" /> {t('Add something to read', 'Kuch padhne ke liye daalo')}
        </button>
        {exam}
        {chapters}
      </div>
    );
  }

  const pickFor = (day: PlanDay, insteadOf: Book | null) =>
    setRequest({
      title: insteadOf
        ? t(`What instead of “${shortTitle(insteadOf.title)}”?`, `“${shortTitle(insteadOf.title)}” ki jagah kya?`)
        : t(`What else on ${dayMonth(day.date)}?`, `${dayMonth(day.date)} ko aur kya?`),
      isMany: false,
      hide: day.items.map((x) => x.book.id),
      onPick: ([id]) => {
        setRequest(null);
        onPutOnDay(id, day.date, insteadOf?.id || null);
      },
    });

  const seen = new Set<string>();
  return (
    <div className="page-container plan-page">
      <header className="plan-head">
        <div>
          <h1>{t('Your reading plan', 'Aapka reading plan')}</h1>
          <p className="plan-lead">
            {t('Say what you want to finish. Mempa works out the days.', 'Batao kya poora karna hai. Din Mempa dekh legi.')}
          </p>
        </div>
        <div className="plan-span" role="group" aria-label={t('Show the plan as', 'Plan kaise dikhe')}>
          <button type="button" aria-pressed={span === 'goals'} onClick={() => setSpan('goals')}>
            {t('My goals', 'Mere goals')}
          </button>
          <button type="button" aria-pressed={span === 'days'} onClick={() => setSpan('days')}>
            {t('Day by day', 'Din ke hisaab se')}
          </button>
          {chapters && (
            <button type="button" aria-pressed={span === 'chapters'} onClick={() => setSpan('chapters')}>
              {t('Chapters', 'Chapters')}
            </button>
          )}
        </div>
      </header>

      {exam}

      {span === 'chapters' ? (
        chapters
      ) : span === 'goals' ? (
        <PlanGoals
          plan={plan}
          weeks={weeks}
          books={books}
          top={top}
          minutesThatFit={minutesThatFit}
          formatDay={formatDay}
          formatWeekday={(key) => format(key, { weekday: 'short' })}
          onPick={(next) => setRequest({ ...next, onPick: (ids) => { setRequest(null); next.onPick(ids); } })}
          onSetGoal={onSetGoal}
          onSetTop={onSetTop}
          onNotNow={(id) => onMove(id, null)}
          onMinutes={(minutesPerDay) => onChange({ minutesPerDay })}
          onRead={onRead}
        />
      ) : (
        <ol className="plan-days">
          {week.map((day, i) => (
            <li key={day.date} data-today={i === 0}>
              <h2>
                {dayName(i, day)} <span>{dayMonth(day.date)}</span>
              </h2>
              <div>
                {day.isOff && <p>{t('Day off', 'Chhutti')}</p>}
                {day.isDone && (
                  <p className="plan-done">
                    <Check size={18} aria-hidden="true" /> {t('You have read today.', 'Aaj padh liya.')}
                  </p>
                )}
                {!day.isOff && !day.isDone && day.items.length === 0 && <p>{t('Nothing left to read', 'Padhne ko kuch nahi bacha')}</p>}
                {day.items.map(({ book, minutes, finishes, chosenByReader }, n) => {
                  const isFirst = !seen.has(book.id);
                  seen.add(book.id);
                  const why = whyThis(book);
                  return (
                    <article key={book.id}>
                      <BookThumb book={book} />
                      <div>
                        <h3 className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</h3>
                        <p>
                          {t(`${minutes} minutes`, `${minutes} minute`)}
                          {finishes && <b> · {t('you finish it', 'poori ho jayegi')}</b>}
                        </p>
                        {isFirst && (
                          <p className="plan-why">
                            {chosenByReader ? t('You chose this day.', 'Yeh din aapne chuna.') : book.id === top?.id ? t('Your top priority.', 'Aapki sabse zaroori.') : t(...why.reason)}
                            {settings.short?.includes(book.id) && ` ${t('In short parts, as you asked.', 'Chhote hisson mein, jaisa aapne kaha.')}`}
                            {!chosenByReader && book.id !== top?.id && why.from && (
                              <>
                                {' '}
                                <button type="button" className="recall-link" onClick={() => onChangeWhy(why.from!, book.id)}>
                                  {why.from === 'goal' ? t('Change your goals', 'Goals badlo') : t('Change the date', 'Date badlo')}
                                </button>
                              </>
                            )}
                          </p>
                        )}
                      </div>
                      <div className="plan-item-actions">
                        {i === 0 && n === 0 && (
                          <button type="button" className="call-answer" onClick={() => onRead(book.id)}>
                            <BookOpen size={18} aria-hidden="true" /> {t('Read now', 'Abhi padho')}
                          </button>
                        )}
                        <button type="button" className="btn btn-sm" aria-label={t(`Change “${book.title}”`, `“${book.title}” badlo`)} onClick={() => pickFor(day, book)}>
                          {t('Change', 'Badlo')}
                        </button>
                        {mover(book, day.date)}
                      </div>
                    </article>
                  );
                })}
                <button type="button" className="plan-add" onClick={() => pickFor(day, null)}>
                  <Plus size={18} aria-hidden="true" /> {day.isOff ? t('Read something anyway', 'Phir bhi kuch padho') : t('Add to this day', 'Is din mein daalo')}
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <section className="plan-fit" aria-labelledby="plan-fit">
        <h2 id="plan-fit">{t('Make it fit your week', 'Apne hafte ke hisaab se badlo')}</h2>
        <div>
          <div>
            <h3>{t('Minutes a day', 'Roz kitne minute')}</h3>
            <div className="plan-minutes">
              <button type="button" onClick={() => setMinutes(-step)} disabled={weekdayMinutes <= MIN_SESSION} aria-label={step === 1 ? t('One minute less', 'Ek minute kam') : t('15 minutes less', '15 minute kam')}>
                <Minus size={16} aria-hidden="true" />
              </button>
              <output>{weekdayMinutes}</output>
              <button type="button" onClick={() => setMinutes(step)} disabled={weekdayMinutes >= maxMinutes} aria-label={step === 1 ? t('One minute more', 'Ek minute zyada') : t('15 minutes more', '15 minute zyada')}>
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
            {sittings > 1 && weekdayMinutes / sittings <= 45 && <p>{t(`About ${Math.max(MIN_SESSION, Math.round(weekdayMinutes / sittings))} minutes at each of your ${sittings} reading times.`, `Aapke ${sittings} reading time mein har baar lagbhag ${Math.max(MIN_SESSION, Math.round(weekdayMinutes / sittings))} minute.`)}</p>}
            {settings.minutesPerDay === null ? (
              <p>
                {learned.weekend !== learned.weekday
                  ? t(`Chosen from how you read. ${learned.weekend} at the weekend.`, `Aapki padhai dekh kar chuna. Weekend par ${learned.weekend}.`)
                  : t('Chosen by Mempa. It changes with how you read.', 'Mempa ne chuna. Aapki padhai ke saath badlega.')}
              </p>
            ) : (
              <button type="button" className="recall-link" onClick={() => onChange({ minutesPerDay: null })}>
                {t('Let Mempa choose', 'Mempa ko chunne do')}
              </button>
            )}
          </div>
          <div>
            <h3>{t('Days off', 'Chhutti ke din')}</h3>
            <div className="plan-off">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <button key={d} type="button" aria-pressed={settings.daysOff.includes(d)} aria-label={weekdayName(d, 'long')} onClick={() => toggleDay(d)}>
                  {weekdayName(d, 'short')}
                </button>
              ))}
            </div>
            {suggestedDayOff !== null ? (
              <p>
                {t(`You never read on ${weekdayName(suggestedDayOff, 'long')}.`, `Aap ${weekdayName(suggestedDayOff, 'long')} ko kabhi nahi padhte.`)}{' '}
                <button type="button" className="recall-link" onClick={() => onChange({ daysOff: [suggestedDayOff] })}>
                  {t('Make it a day off', 'Chhutti rakho')}
                </button>
              </p>
            ) : (
              <p>{t('Mempa does not call on these days.', 'In dinon Mempa call nahi karti.')}</p>
            )}
          </div>
        </div>
        <button type="button" className="btn" onClick={onAskMempa}>
          <Mic size={16} aria-hidden="true" /> {t('Or just tell Mempa', 'Ya Mempa ko bol do')}
        </button>
      </section>

      {laterBooks.length > 0 && (
        <section className="plan-waiting">
          <h2>{t('Not now', 'Abhi nahi')}</h2>
          <ul>
            {laterBooks.map((book) => (
              <li key={book.id}>
                <BookThumb book={book} />
                <span className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</span>
                <button type="button" className="recall-link" onClick={() => onBringBack(book.id)}>
                  {t('Bring it back', 'Wapas lao')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <PlanPicker
        request={request}
        books={books}
        onAddNew={() => {
          setRequest(null);
          onAdd();
        }}
        onClose={() => setRequest(null)}
      />
    </div>
  );
}
