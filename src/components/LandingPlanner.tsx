import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { buildReadingPlan, fromKey, NO_PLANNER } from '../lib/readingPlan';
import { useT, useUiLang } from '../lib/uiText';
import type { Book } from '../types/mempa';

type Goal = 'team' | 'ai' | 'money';
const MINUTES = [10, 20, 30];
const WEEKEND = [0, 6];

/** Only what the planner looks at. */
const item = (id: string, minutesLeft: number) => ({ id, title: id, minutesLeft, chapters: [], blocks: [] }) as unknown as Book;
const SHELF: Array<{ goal: Goal; book: Book }> = [
  { goal: 'team', book: item('team-book', 230) },
  { goal: 'team', book: item('team-article', 12) },
  { goal: 'ai', book: item('ai-pdf', 95) },
  { goal: 'ai', book: item('ai-article', 18) },
  { goal: 'money', book: item('money-book', 160) },
  { goal: 'money', book: item('money-article', 14) },
];

/** Made-up reading, planned by the same code the app uses. */
export function LandingPlanner() {
  const t = useT();
  const lang = useUiLang();
  const [goal, setGoal] = useState<Goal>('team');
  const [minutes, setMinutes] = useState(20);
  const [weekendsOff, setWeekendsOff] = useState(true);

  const titles: Record<string, string> = {
    'team-book': t('Book: Leading a small team', 'Book: Chhoti team ko lead karna'),
    'team-article': t('Article: Better one-to-one meetings', 'Article: Behtar one-to-one meetings'),
    'ai-pdf': t('PDF: Working with AI', 'PDF: AI ke saath kaam karna'),
    'ai-article': t('Article: What an AI agent is', 'Article: AI agent kya hota hai'),
    'money-book': t('Book: A plain guide to money', 'Book: Paise ki seedhi guide'),
    'money-article': t('Article: How index funds work', 'Article: Index fund kaise chalta hai'),
  };
  const goals: Array<[Goal, string]> = [
    ['team', t('Lead my team better', 'Team ko behtar lead karna')],
    ['ai', t('Use AI at work', 'Kaam mein AI use karna')],
    ['money', t('Understand money', 'Paise ko samajhna')],
  ];

  const { week, line } = useMemo(() => {
    const top = SHELF.find((x) => x.goal === goal)!.book;
    const plan = (perDay: number) =>
      buildReadingPlan({
        ranked: [...SHELF].sort((a, b) => Number(b.goal === goal) - Number(a.goal === goal)).map((x) => x.book),
        commitments: [],
        settings: { ...NO_PLANNER, minutesPerDay: perDay, daysOff: weekendsOff ? WEEKEND : [], top: top.id },
        minutes: { weekday: perDay, weekend: perDay },
        minutesReadToday: 0,
      });
    const endOf = (perDay: number) => plan(perDay).finishes.find((f) => f.book.id === top.id)?.date;
    const now = endOf(minutes);
    const enough = now ? minutes : MINUTES.find((m) => endOf(m));
    return { week: plan(minutes).days.slice(0, 7), line: { top: top.id, date: now || (enough && endOf(enough)), enough, fits: Boolean(now) } };
  }, [goal, minutes, weekendsOff]);

  const locale = `${lang === 'hinglish' ? 'en' : lang === 'od' ? 'or' : lang}-IN`;
  const weekday = (date: string) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric' }).format(fromKey(date));
  const day = line.date ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(fromKey(line.date)) : '';
  const name = titles[line.top].replace(/^[^:]+:\s*/, '');

  return (
    <section className="lp-planner" id="plan" aria-labelledby="lp-planner">
      <h2 id="lp-planner">{t('A reading plan that fits your life', 'Aapki zindagi mein fit hone wala reading plan')}</h2>
      <p className="lp-lead">
        {t('Tell Mempa what matters and how much time you have. It picks what to read each day, and changes the plan when your life does.', 'Batao kya zaroori hai aur kitna time hai. Mempa roz ka reading chunti hai, aur zindagi badle toh plan bhi badal deti hai.')}
      </p>

      <div className="lp-planner-body">
        <div className="lp-planner-ask">
          <fieldset>
            <legend>{t('What do you want to get better at?', 'Kismein behtar hona hai?')}</legend>
            {goals.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={goal === id} onClick={() => setGoal(id)}>{label}</button>
            ))}
          </fieldset>
          <fieldset>
            <legend>{t('How long can you read each day?', 'Roz kitni der padh sakte ho?')}</legend>
            {MINUTES.map((m) => (
              <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{t(`${m} minutes`, `${m} minute`)}</button>
            ))}
          </fieldset>
          <fieldset>
            <legend>{t('Do you read on weekends?', 'Weekend par padhte ho?')}</legend>
            <button type="button" aria-pressed={!weekendsOff} onClick={() => setWeekendsOff(false)}>{t('Yes', 'Haan')}</button>
            <button type="button" aria-pressed={weekendsOff} onClick={() => setWeekendsOff(true)}>{t('No, keep them free', 'Nahi, khaali rakho')}</button>
          </fieldset>
        </div>

        <div className="lp-planner-week">
          <h3>{t('Your next seven days', 'Aapke agle saat din')}</h3>
          <ol>
            {week.map((d) => (
              <li key={d.date} data-off={d.items.length === 0}>
                <b>{weekday(d.date)}</b>
                {d.items.length === 0 ? (
                  <span>{t('Day off', 'Chhutti')}</span>
                ) : (
                  <ul>
                    {d.items.map((x) => (
                      <li key={x.book.id}>
                        <span>{titles[x.book.id]}</span>
                        <span>{t(`${x.minutes} min`, `${x.minutes} min`)}</span>
                        {x.finishes && (
                          <em><Check size={15} aria-hidden="true" /> {t('Finished', 'Poora')}</em>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
          <p role="status">
            {line.fits
              ? t(`You finish “${name}” on ${day}.`, `“${name}” ${day} ko poori ho jaayegi.`)
              : line.enough
                ? t(`“${name}” does not fit in four weeks. With ${line.enough} minutes a day, you finish it on ${day}.`, `“${name}” chaar hafte mein nahi hogi. Roz ${line.enough} minute do, toh ${day} ko poori.`)
                : t(`“${name}” takes more than four weeks.`, `“${name}” mein chaar hafte se zyada lagenge.`)}
          </p>
        </div>
      </div>

      <dl>
        <div>
          <dt>{t('It learns your rhythm', 'Aapki rhythm seekhti hai')}</dt>
          <dd>{t('Sessions get longer when they go well, and shorter after a break or at hours when you often stop early.', 'Achha chale toh session lamba hota hai. Break ke baad, ya jab aap jaldi rukte ho, tab chhota.')}</dd>
        </div>
        <div>
          <dt>{t('It explains things your way', 'Aapke tareeke se samjhati hai')}</dt>
          <dd>{t('Say “keep it simple” or “use examples from work” once, and Plus remembers it.', 'Ek baar bolo “simple rakho” ya “kaam ke example do”, Plus yaad rakhta hai.')}</dd>
        </div>
        <div>
          <dt>{t('You stay in charge', 'Control aapke paas')}</dt>
          <dd>{t('See, correct or delete anything Mempa has learned about you, or turn learning off.', 'Mempa ne jo seekha, dekho, theek karo ya hatao. Seekhna band bhi kar sakte ho.')}</dd>
        </div>
      </dl>
      <p className="lp-note">{t('The titles are examples. The plan is worked out the same way as in Mempa.', 'Titles sirf example hain. Plan waise hi banta hai jaise Mempa mein.')}</p>
    </section>
  );
}
