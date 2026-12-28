import { useState } from 'react';
import { BookOpen, Check, Mic, Minus, Plus } from 'lucide-react';
import type { Book, ReadingPlannerSettings } from '../types/mempa';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { shortTitle } from '../lib/mempaCall';
import { fromKey, type LatePlan, type PlanDay, type ReadingPlan } from '../lib/readingPlan';
import { MAX_SESSION, MIN_SESSION } from '../lib/sessionPlan';
import { useT, useUiLang } from '../lib/uiText';

type Line = [en: string, hinglish: string];
type PlannerViewProps = {
  plan: ReadingPlan;
  settings: ReadingPlannerSettings;
  /** What Mempa would choose, from how they really read */
  learned: { weekday: number; weekend: number };
  /** A weekday they never read on */
  suggestedDayOff: number | null;
  laterBooks: Book[];
  /** Why Mempa put it here, and which memory that came from */
  whyThis: (book: Book) => { reason: Line; from: 'goal' | 'date' | null };
  onChangeWhy: (from: 'goal' | 'date', bookId: string) => void;
  onChange: (patch: Partial<ReadingPlannerSettings>) => void;
  /** A date moves it there. Null keeps it out of the plan. */
  onMove: (bookId: string, date: string | null) => void;
  onBringBack: (bookId: string) => void;
  onMoveTarget: (bookId: string, date: string) => void;
  onRead: (bookId: string) => void;
  onAdd: () => void;
  onAskMempa: () => void;
};

const Cover = ({ book }: { book: Book }) => (
  <span className={`plan-cover cover-${book.coverTone}`} aria-hidden="true">
    {book.coverImage && <img src={book.coverImage} alt="" />}
  </span>
);

/** The whole shelf, spread over the days ahead. */
export function PlannerView({
  plan,
  settings,
  learned,
  suggestedDayOff,
  laterBooks,
  whyThis,
  onChangeWhy,
  onChange,
  onMove,
  onBringBack,
  onMoveTarget,
  onRead,
  onAdd,
  onAskMempa,
}: PlannerViewProps) {
  const t = useT();
  const lang = useUiLang();
  const [span, setSpan] = useState<'week' | 'month'>('week');
  const [showAll, setShowAll] = useState(false);

  const locale = `${lang === 'hinglish' ? 'en' : lang === 'od' ? 'or' : lang}-IN`;
  const format = (key: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options).format(fromKey(key));
  const dayMonth = (key: string) => format(key, { day: 'numeric', month: 'short' });
  const weekdayName = (day: number, weekday: 'short' | 'long') => new Intl.DateTimeFormat(locale, { weekday }).format(new Date(2026, 1, 1 + day, 12));
  const dayName = (i: number, day: PlanDay) => (i === 0 ? t('Today', 'Aaj') : i === 1 ? t('Tomorrow', 'Kal') : weekdayName(day.weekday, 'long'));

  const week = plan.days.slice(0, 7);
  const total = new Set([...plan.days.flatMap((d) => d.items.map((x) => x.book.id)), ...plan.waiting.map((b) => b.id)]).size;
  const weekdayMinutes = settings.minutesPerDay ?? learned.weekday;
  const setMinutes = (by: number) => onChange({ minutesPerDay: Math.min(MAX_SESSION, Math.max(MIN_SESSION, weekdayMinutes + by)) });
  const toggleDay = (day: number) => {
    const next = settings.daysOff.includes(day) ? settings.daysOff.filter((d) => d !== day) : [...settings.daysOff, day];
    if (next.length < 7) onChange({ daysOff: next });
  };

  const mover = (book: Book, current?: string) => (
    <select
      className="plan-move"
      value=""
      aria-label={t(`Move “${book.title}”`, `“${book.title}” ka din badlo`)}
      onChange={(e) => onMove(book.id, e.target.value === 'later' ? null : e.target.value)}
    >
      <option value="" disabled>
        {current ? t('Move', 'Badlo') : t('Choose a day', 'Din chuno')}
      </option>
      {week.map((d, i) => (d.date === current ? null : <option key={d.date} value={d.date}>{dayName(i, d)}</option>))}
      {current && <option value="later">{t('Not now', 'Abhi nahi')}</option>}
    </select>
  );

  if (total === 0 && laterBooks.length === 0) {
    return (
      <div className="page-container plan-page">
        <h1>{t('Your reading plan', 'Aapka reading plan')}</h1>
        <p className="plan-lead">{t('Add what you want to read. Mempa spreads it over your days.', 'Jo padhna hai woh daalo. Mempa use aapke dinon mein baant degi.')}</p>
        <button type="button" className="btn btn-primary" onClick={onAdd}>
          <Plus size={16} aria-hidden="true" /> {t('Add something to read', 'Kuch padhne ke liye daalo')}
        </button>
      </div>
    );
  }

  const lateLine = ({ book, targetDate, minutesNeeded }: LatePlan) =>
    minutesNeeded > MAX_SESSION
      ? t(`“${shortTitle(book.title)}” cannot be finished by ${dayMonth(targetDate)}.`, `“${shortTitle(book.title)}” ${dayMonth(targetDate)} tak poori nahi ho payegi.`)
      : t(
          `“${shortTitle(book.title)}” needs ${minutesNeeded} minutes a day to finish by ${dayMonth(targetDate)}.`,
          `“${shortTitle(book.title)}” ko ${dayMonth(targetDate)} tak poora karne ke liye roz ${minutesNeeded} minute chahiye.`,
        );

  const seen = new Set<string>();
  return (
    <div className="page-container plan-page">
      <header className="plan-head">
        <div>
          <h1>{t('Your reading plan', 'Aapka reading plan')}</h1>
          <p className="plan-lead">
            {total === 1
              ? t('Mempa spreads your reading over your days.', 'Mempa aapki padhai ko aapke dinon mein baant deti hai.')
              : t(`${total} things to read, spread over your days.`, `${total} cheezein padhni hain, aapke dinon mein bati hui.`)}
          </p>
        </div>
        <div className="plan-span" role="group" aria-label={t('How far ahead', 'Kitne din ka')}>
          <button type="button" aria-pressed={span === 'week'} onClick={() => setSpan('week')}>
            {t('7 days', '7 din')}
          </button>
          <button type="button" aria-pressed={span === 'month'} onClick={() => setSpan('month')}>
            {t('4 weeks', '4 hafte')}
          </button>
        </div>
      </header>

      {plan.late.map((late) => (
        <section key={late.book.id} className="plan-late">
          <p>{lateLine(late)}</p>
          <div>
            {late.minutesNeeded <= MAX_SESSION && (
              <button type="button" className="btn btn-sm" onClick={() => onChange({ minutesPerDay: late.minutesNeeded })}>
                {t(`Read ${late.minutesNeeded} minutes a day`, `Roz ${late.minutesNeeded} minute padho`)}
              </button>
            )}
            {late.finishOn && (
              <button type="button" className="btn btn-sm" onClick={() => onMoveTarget(late.book.id, late.finishOn!)}>
                {t(`Finish by ${dayMonth(late.finishOn)} instead`, `${dayMonth(late.finishOn)} tak karo`)}
              </button>
            )}
          </div>
        </section>
      ))}

      {span === 'week' ? (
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
                      <Cover book={book} />
                      <div>
                        <h3 className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</h3>
                        <p>
                          {t(`${minutes} minutes`, `${minutes} minute`)}
                          {finishes && <b> · {t('you finish it', 'poori ho jayegi')}</b>}
                        </p>
                        {isFirst && (
                          <p className="plan-why">
                            {chosenByReader ? t('You chose this day.', 'Yeh din aapne chuna.') : t(...why.reason)}
                            {settings.short?.includes(book.id) && ` ${t('In short parts, as you asked.', 'Chhote hisson mein, jaisa aapne kaha.')}`}
                            {!chosenByReader && why.from && (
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
                        {mover(book, day.date)}
                      </div>
                    </article>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <>
          <p className="plan-could">
            {plan.finishes.length > 0
              ? t(`At this pace, you finish ${plan.finishes.length} in 4 weeks.`, `Is raftaar se 4 hafte mein ${plan.finishes.length} poori hongi.`)
              : t('You will be partway through these after 4 weeks.', '4 hafte baad yeh aadhe raaste par hongi.')}
          </p>
          <ol className="plan-weeks">
            {[0, 1, 2, 3].map((w) => {
              const days = plan.days.slice(w * 7, w * 7 + 7);
              const items = days.flatMap((d) => d.items.map((x) => ({ ...x, date: d.date })));
              const books = [...new Map(items.map((x) => [x.book.id, x.book])).values()];
              return (
                <li key={days[0].date}>
                  <h2>
                    {dayMonth(days[0].date)} – {dayMonth(days[6].date)}
                    <span>{t(`${items.reduce((sum, x) => sum + x.minutes, 0)} minutes`, `${items.reduce((sum, x) => sum + x.minutes, 0)} minute`)}</span>
                  </h2>
                  <ul>
                    {books.map((book) => {
                      const done = items.find((x) => x.book.id === book.id && x.finishes);
                      return (
                        <li key={book.id}>
                          <Cover book={book} />
                          <span className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</span>
                          <em data-done={Boolean(done)}>
                            {done ? (
                              <>
                                <Check size={16} aria-hidden="true" /> {t(`Finish on ${dayMonth(done.date)}`, `${dayMonth(done.date)} ko poori`)}
                              </>
                            ) : (
                              t('Keep going', 'Chalti rahegi')
                            )}
                          </em>
                        </li>
                      );
                    })}
                    {books.length === 0 && <li>{t('Nothing left to read', 'Padhne ko kuch nahi bacha')}</li>}
                  </ul>
                </li>
              );
            })}
          </ol>
        </>
      )}

      <section className="plan-fit" aria-labelledby="plan-fit">
        <h2 id="plan-fit">{t('Make it fit your week', 'Apne hafte ke hisaab se badlo')}</h2>
        <div>
          <div>
            <h3>{t('Minutes a day', 'Roz kitne minute')}</h3>
            <div className="plan-minutes">
              <button type="button" onClick={() => setMinutes(-1)} disabled={weekdayMinutes <= MIN_SESSION} aria-label={t('One minute less', 'Ek minute kam')}>
                <Minus size={16} aria-hidden="true" />
              </button>
              <output>{weekdayMinutes}</output>
              <button type="button" onClick={() => setMinutes(1)} disabled={weekdayMinutes >= MAX_SESSION} aria-label={t('One minute more', 'Ek minute zyada')}>
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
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

      {plan.waiting.length > 0 && (
        <section className="plan-waiting">
          <h2>{t(`${plan.waiting.length} waiting for their turn`, `${plan.waiting.length} apni baari ke intezaar mein`)}</h2>
          <p>{t('They come in as you finish the others. Want one sooner? Choose a day.', 'Baaki poori hone par yeh aayengi. Koi pehle chahiye? Din chuno.')}</p>
          <ul>
            {(showAll ? plan.waiting : plan.waiting.slice(0, 5)).map((book) => (
              <li key={book.id}>
                <Cover book={book} />
                <span className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</span>
                {mover(book)}
              </li>
            ))}
          </ul>
          {plan.waiting.length > 5 && !showAll && (
            <button type="button" className="recall-link" onClick={() => setShowAll(true)}>
              {t(`Show all ${plan.waiting.length}`, `Saari ${plan.waiting.length} dikhao`)}
            </button>
          )}
        </section>
      )}

      {laterBooks.length > 0 && (
        <section className="plan-waiting">
          <h2>{t('Not now', 'Abhi nahi')}</h2>
          <ul>
            {laterBooks.map((book) => (
              <li key={book.id}>
                <Cover book={book} />
                <span className={detectIndicScriptClass(book.title)}>{shortTitle(book.title)}</span>
                <button type="button" className="recall-link" onClick={() => onBringBack(book.id)}>
                  {t('Bring it back', 'Wapas lao')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
