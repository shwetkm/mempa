import { useEffect, useRef, useState } from 'react';
import type { Book, ExamGoal } from '../types/mempa';
import { examDates } from '../lib/exam';
import { shortTitle } from '../lib/mempaCall';
import { dateKey, fromKey } from '../lib/readingPlan';
import { useRegion } from '../lib/region';
import { useT } from '../lib/uiText';

const LENGTHS = [30, 45, 60, 90, 120, 180, 240, 300, 360, 480];
const EXAMS = {
  in: ['UPSC Prelims', 'NEET UG', 'JEE Main', 'JEE Advanced', 'GATE', 'CAT', 'SSC CGL', 'IBPS PO', 'CUET', 'Class 10 boards', 'Class 12 boards'],
  us: ['SAT', 'ACT', 'GRE', 'GMAT', 'LSAT', 'MCAT'],
};

/** Which exam, when, how long each day, and what has to be read for it. */
export function ExamDialog({
  open,
  exam,
  minutesPerDay,
  books,
  formatDay,
  onSave,
  onRemove,
  onClose,
}: {
  open: boolean;
  exam: ExamGoal | null;
  minutesPerDay: number | null;
  books: Book[];
  formatDay: (date: string) => string;
  onSave: (exam: ExamGoal, minutesPerDay: number) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="mempa-dialog recall exam-dialog" aria-labelledby="exam-title" onClose={() => open && onClose()}>
      <h1 id="exam-title">{exam ? t('Your exam', 'Aapka exam') : t('Which exam are you preparing for?', 'Kis exam ki taiyaari hai?')}</h1>
      {open && <ExamForm exam={exam} minutesPerDay={minutesPerDay} books={books} formatDay={formatDay} onSave={onSave} onRemove={onRemove} onClose={onClose} />}
    </dialog>
  );
}

function ExamForm({ exam, minutesPerDay, books, formatDay, onSave, onRemove, onClose }: Omit<Parameters<typeof ExamDialog>[0], 'open'>) {
  const t = useT();
  const region = useRegion();
  const now = new Date();
  const inDays = (days: number) => dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12));
  const today = inDays(0);
  const [name, setName] = useState(exam?.name || '');
  const [date, setDate] = useState(exam?.date || '');
  const [minutes, setMinutes] = useState(minutesPerDay && (exam || minutesPerDay >= LENGTHS[0]) ? minutesPerDay : 120);
  const [leftOut, setLeftOut] = useState(exam?.leftOut || []);
  const isGood = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(fromKey(date).getTime()) && date > today && date <= inDays(365 * 4);
  const next: ExamGoal = { name: name.trim().slice(0, 60), date, setOn: exam?.date === date ? exam.setOn : today, leftOut };
  const dates = isGood ? examDates(next, now) : null;
  const lengths = LENGTHS.includes(minutes) ? LENGTHS : [...LENGTHS, minutes].sort((a, b) => a - b);
  const lengthName = (m: number) => {
    const hours = Math.floor(m / 60);
    if (m < 60) return t(`${m} minutes`, `${m} minute`);
    if (m % 60) return t(`${hours} h ${m % 60} min`, `${hours} ghante ${m % 60} min`);
    return hours === 1 ? t('1 hour', '1 ghanta') : t(`${hours} hours`, `${hours} ghante`);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (next.name && isGood) onSave(next, minutes);
      }}
    >
      <label>
        {t('Exam', 'Exam')}
        <input value={name} onChange={(e) => setName(e.target.value)} list="exam-names" maxLength={60} required autoComplete="off" />
        <datalist id="exam-names">
          {EXAMS[region].map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </label>
      <div className="exam-pair">
        <label>
          {t('Exam date', 'Exam ki date')}
          <input type="date" value={date} min={inDays(1)} max={inDays(365 * 4)} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label>
          {t('Time to study each day', 'Roz kitna padh sakte ho')}
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {lengths.map((m) => (
              <option key={m} value={m}>
                {lengthName(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p role="status">
        {date && !isGood
          ? t('Choose a date after today.', 'Aaj ke baad ki date chuno.')
          : dates && dates.revisionDays > 0
            ? t(
                `${dates.daysLeft} days left. Mempa plans to finish the reading by ${formatDay(dates.readBy)}, and keeps the last ${dates.revisionDays} days for revision.`,
                `${dates.daysLeft} din baaki. Mempa ${formatDay(dates.readBy)} tak reading poori karne ka plan banayegi, aur aakhri ${dates.revisionDays} din revision ke liye rakhegi.`,
              )
            : dates
              ? t(`${dates.daysLeft} days left.`, `${dates.daysLeft} din baaki.`)
              : t('Take the date from the official notice. You can change it later.', 'Date official notice se dekho. Baad mein badal sakte ho.')}
      </p>
      {books.length > 0 && (
        <fieldset>
          <legend>{t('What do you have to read for it?', 'Iske liye kya padhna hai?')}</legend>
          {books.map((b) => (
            <label key={b.id}>
              <input type="checkbox" checked={!leftOut.includes(b.id)} onChange={(e) => setLeftOut(e.target.checked ? leftOut.filter((id) => id !== b.id) : [...leftOut, b.id])} />
              {shortTitle(b.title)}
            </label>
          ))}
        </fieldset>
      )}
      <div className="book-plan-end">
        <button type="submit" className="btn btn-primary" disabled={!next.name || !isGood}>
          {t('Make my plan', 'Mera plan banao')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          {t('Cancel', 'Rehne do')}
        </button>
        {exam && (
          <button type="button" className="recall-link" onClick={onRemove}>
            {t('Remove this exam', 'Yeh exam hatao')}
          </button>
        )}
      </div>
    </form>
  );
}
