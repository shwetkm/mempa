import type { Audience } from '../lib/audience';
import { localeOf, useRegion } from '../lib/region';
import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { buildReadingPlan, fromKey, NO_PLANNER } from '../lib/readingPlan';
import { useT, useUiLang } from '../lib/uiText';
import type { Book } from '../types/mempa';

type Goal = 'one' | 'two' | 'three';
/** More than 45 minutes is split over several study times in the app. */
const MINUTES = [20, 45, 90];
const SUNDAY = [0];

/** Only what the planner looks at. */
const item = (id: string, minutesLeft: number) => ({ id, title: id, minutesLeft, chapters: [], blocks: [] }) as unknown as Book;
const SHELF: Array<{ goal: Goal; book: Book }> = [
  { goal: 'one', book: item('one-book', 620) },
  { goal: 'one', book: item('one-notes', 40) },
  { goal: 'two', book: item('two-book', 480) },
  { goal: 'two', book: item('two-notes', 55) },
  { goal: 'three', book: item('three-book', 300) },
  { goal: 'three', book: item('three-notes', 35) },
];

/** Made-up reading, planned by the same code the app uses. */
export function LandingPlanner({ audience }: { audience: Audience }) {
  const t = useT();
  const lang = useUiLang();
  const isUs = useRegion() === 'us';
  const [goal, setGoal] = useState<Goal>('one');
  const [minutes, setMinutes] = useState(45);
  const [sundaysOff, setSundaysOff] = useState(true);

  /** For each choice: its name, a book and some notes. */
  const shelves: Record<Audience, Record<Goal, [string, string, string]>> = {
    exams: isUs
      ? {
          one: ['MCAT', t('Book: Biology review', 'Book: Biology review'), t('Notes: Amino acids', 'Notes: Amino acids')],
          two: ['LSAT', t('Book: Logical reasoning', 'Book: Logical reasoning'), t('Notes: Common argument flaws', 'Notes: Common argument flaws')],
          three: ['SAT', t('Book: Reading and writing', 'Book: Reading and writing'), t('Notes: Grammar rules', 'Notes: Grammar rules')],
        }
      : {
          one: ['UPSC', t('Book: Indian polity', 'Book: Indian polity'), t('Notes: Fundamental rights', 'Notes: Fundamental rights')],
          two: ['NEET', t('Book: Class 12 biology', 'Book: Class 12 biology'), t('Notes: Human reproduction', 'Notes: Human reproduction')],
          three: [t('SSC and banking', 'SSC aur banking'), t('Book: General awareness', 'Book: General awareness'), t('Notes: Banking terms', 'Notes: Banking terms')],
        },
    schools: {
      one: [t('Science', 'Science'), t('Book: Science textbook', 'Book: Science textbook'), t('Notes: Photosynthesis', 'Notes: Photosynthesis')],
      two: [t('History', 'History'), t('Book: History textbook', 'Book: History textbook'), t('Notes: Important dates', 'Notes: Zaroori dates')],
      three: [t('English', 'English'), t('Book: English reader', 'Book: English reader'), t('Notes: Poems', 'Notes: Poems')],
    },
    pro: {
      one: [t('Cloud certification', 'Cloud certification'), t('Book: Cloud basics', 'Book: Cloud basics'), t('Notes: Storage and networks', 'Notes: Storage aur networks')],
      two: [t('Project management', 'Project management'), t('Book: Running a project', 'Book: Project chalana'), t('Notes: Planning terms', 'Notes: Planning terms')],
      three: [t('Data skills', 'Data skills'), t('Book: Statistics for work', 'Book: Kaam ke liye statistics'), t('Notes: Reading a chart', 'Notes: Chart padhna')],
    },
  };
  const shelf = Object.entries(shelves[audience]) as Array<[Goal, [string, string, string]]>;
  const titles = Object.fromEntries(shelf.flatMap(([id, [, book, notes]]) => [[`${id}-book`, book], [`${id}-notes`, notes]])) as Record<string, string>;
  const goals = shelf.map(([id, [label]]): [Goal, string] => [id, label]);

  const { week, line } = useMemo(() => {
    const top = SHELF.find((x) => x.goal === goal)!.book;
    const plan = (perDay: number) =>
      buildReadingPlan({
        ranked: [...SHELF].sort((a, b) => Number(b.goal === goal) - Number(a.goal === goal)).map((x) => x.book),
        commitments: [],
        settings: { ...NO_PLANNER, minutesPerDay: perDay, daysOff: sundaysOff ? SUNDAY : [], top: top.id },
        minutes: { weekday: perDay, weekend: perDay },
        minutesReadToday: 0,
      });
    const endOf = (perDay: number) => plan(perDay).finishes.find((f) => f.book.id === top.id)?.date;
    const now = endOf(minutes);
    const enough = now ? minutes : MINUTES.find((m) => endOf(m));
    return { week: plan(minutes).days.slice(0, 7), line: { top: top.id, date: now || (enough && endOf(enough)), enough, fits: Boolean(now) } };
  }, [goal, minutes, sundaysOff]);

  const locale = localeOf(lang);
  const weekday = (date: string) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric' }).format(fromKey(date));
  const day = line.date ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(fromKey(line.date)) : '';
  const name = titles[line.top].replace(/^[^:]+:\s*/, '');

  return (
    <section className="lp-planner" id="plan" aria-labelledby="lp-planner">
      <h2 id="lp-planner">{audience === 'pro' ? t('See how a course fits around work', 'Dekho, kaam ke beech course kaise fit hota hai') : t('See how much syllabus fits in your day', 'Dekho, din mein kitna syllabus fit hota hai')}</h2>
      <p className="lp-lead">
        {t('Choose a subject and how long you can read. Mempa lays out four weeks at a time, and changes them when your days change.', 'Subject chuno aur batao kitni der padh sakte ho. Mempa ek baar mein chaar hafte ka plan banati hai, aur din badlein toh plan bhi.')}
      </p>

      <div className="lp-planner-body">
        <div className="lp-planner-ask">
          <fieldset>
            <legend>{audience === 'exams' ? t('What are you preparing for?', 'Kiski taiyaari kar rahe ho?') : t('What are you studying?', 'Kya padh rahe ho?')}</legend>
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
            <legend>{t('Do you study on Sundays?', 'Sunday ko padhte ho?')}</legend>
            <button type="button" aria-pressed={!sundaysOff} onClick={() => setSundaysOff(false)}>{t('Yes', 'Haan')}</button>
            <button type="button" aria-pressed={sundaysOff} onClick={() => setSundaysOff(true)}>{t('No, keep them free', 'Nahi, khaali rakho')}</button>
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
          <dd>{audience === 'exams'
            ? t('Say “keep it simple” or “give me an example first” once, and Plus remembers it.', 'Ek baar bolo “simple rakho” ya “pehle example do”, Plus yaad rakhta hai.')
            : t('Say “keep it simple” or “give me an example first” once, and Mempa remembers it.', 'Ek baar bolo “simple rakho” ya “pehle example do”, Mempa yaad rakhti hai.')}</dd>
        </div>
        <div>
          <dt>{t('You stay in charge', 'Control aapke paas')}</dt>
          <dd>{t('See, correct or delete anything Mempa has learned about you, or turn learning off.', 'Mempa ne jo seekha, dekho, theek karo ya hatao. Seekhna band bhi kar sakte ho.')}</dd>
        </div>
      </dl>
      <p className="lp-note">{t('The titles and lengths are examples. The plan is worked out the same way as in Mempa.', 'Titles aur time sirf example hain. Plan waise hi banta hai jaise Mempa mein.')}</p>
    </section>
  );
}
