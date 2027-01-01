import { CalendarCheck } from 'lucide-react';
import type { ExamGoal } from '../types/mempa';
import type { ExamChapter, ExamPace } from '../lib/exam';
import { useT } from '../lib/uiText';

export type ExamCardProps = {
  exam: ExamGoal;
  pace: ExamPace;
  chapters: ExamChapter[];
  formatDay: (date: string) => string;
  onChange: () => void;
  onMinutes: (minutes: number) => void;
  onAdd: () => void;
  /** Left out where the chapters are already on screen */
  onOpenChapters?: () => void;
};

/** How far along the syllabus is, and whether it will be read in time. */
export function ExamCard({ exam, pace, chapters, formatDay, onChange, onMinutes, onAdd, onOpenChapters }: ExamCardProps) {
  const t = useT();
  const read = chapters.filter((c) => c.isRead).length;
  const remembered = chapters.filter((c) => c.state === 'remembered' || c.state === 'due').length;
  const weak = chapters.filter((c) => c.state === 'weak').length;
  // One piece, because "12 of 26" turns around in some languages and a translation can get it backwards.
  const share = `${read}/${chapters.length}`;
  const { state, daysLeft, finishOn, minutesNeeded } = pace;
  const hours = minutesNeeded && minutesNeeded >= 60 ? Math.floor(minutesNeeded / 60) : 0;
  const rest = (minutesNeeded || 0) % 60;
  const length = hours ? (rest ? t(`${hours} h ${rest} min`, `${hours} ghante ${rest} min`) : hours === 1 ? t('1 hour', '1 ghanta') : t(`${hours} hours`, `${hours} ghante`)) : t(`${minutesNeeded} minutes`, `${minutesNeeded} minute`);

  const line = {
    empty: t('Add your books and notes. Mempa spreads them over the days you have.', 'Apni books aur notes daalo. Mempa unhe bache hue dinon mein baant degi.'),
    done: t('You have read everything once. Now Mempa helps you revise.', 'Sab ek baar padh liya. Ab Mempa revision karayegi.'),
    onTime: t(`At this pace you finish reading on ${finishOn && formatDay(finishOn)}. That leaves time to revise.`, `Isi raftaar se reading ${finishOn && formatDay(finishOn)} ko poori hogi. Revision ka time bachega.`),
    tight: t(`At this pace you finish reading on ${finishOn && formatDay(finishOn)}, which cuts into revision.`, `Isi raftaar se reading ${finishOn && formatDay(finishOn)} ko poori hogi. Revision ka time kam padega.`),
    late: t('At this pace, some of it will not be read before the exam.', 'Isi raftaar se exam se pehle sab nahi padh paoge.'),
    today: t('You have done the work. Go well.', 'Mehnat ho chuki hai. Achhe se dena.'),
    over: t('The exam date has passed. Set the next one, or remove this one.', 'Exam ki date nikal gayi. Agli date daalo, ya ise hatao.'),
  }[state];

  return (
    <section className="exam-card" aria-labelledby="exam-card" data-state={state}>
      <header>
        <h2 id="exam-card">{exam.name}</h2>
        {daysLeft >= 0 && <p>{daysLeft === 0 ? t('Today', 'Aaj') : daysLeft === 1 ? t('Tomorrow', 'Kal') : t(`${daysLeft} days left`, `${daysLeft} din baaki`)}</p>}
      </header>
      {chapters.length > 0 && state !== 'over' && (
        <div className="exam-progress">
          <progress value={read} max={chapters.length} aria-label={t('Chapters read', 'Padhe hue chapters')} />
          <p>
            {t(`${share} chapters read`, `${share} chapters padhe`)}
            {remembered > 0 && ` · ${t(`${remembered} explained`, `${remembered} samjhaye`)}`}
            {weak > 0 && ` · ${weak === 1 ? t('1 needs another look', '1 phir dekhna hai') : t(`${weak} need another look`, `${weak} phir dekhne hain`)}`}
          </p>
        </div>
      )}
      <p>{line}</p>
      {(state === 'late' || state === 'tight') && !minutesNeeded && (
        <p>{t('There is more here than any day can hold. Choose what matters most, and leave the rest out.', 'Itna kisi din mein nahi aayega. Sabse zaroori chuno, baaki chhod do.')}</p>
      )}
      <div className="exam-actions">
        {minutesNeeded && (
          <button type="button" className="btn btn-primary" onClick={() => onMinutes(minutesNeeded)}>
            {t(`Study ${length} a day`, `Roz ${length} padho`)}
          </button>
        )}
        {state === 'empty' && (
          <button type="button" className="btn btn-primary" onClick={onAdd}>
            {t('Add something to read', 'Kuch padhne ke liye daalo')}
          </button>
        )}
        {onOpenChapters && chapters.length > 0 && state !== 'over' && (
          <button type="button" className="btn" onClick={onOpenChapters}>
            {t('See all chapters', 'Saare chapters dekho')}
          </button>
        )}
        <button type="button" className={state === 'over' ? 'btn btn-primary' : 'recall-link'} onClick={onChange}>
          {state === 'over' ? t('Set a new date', 'Nayi date daalo') : t('Change', 'Badlo')}
        </button>
      </div>
    </section>
  );
}

export function ExamInvite({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  return (
    <section className="today-recall exam-invite">
      <div>
        <h2>{t('Preparing for an exam?', 'Exam ki taiyaari hai?')}</h2>
        <p>{t('Set the date. Mempa plans your books up to it and keeps time for revision.', 'Date daalo. Mempa wahan tak ka plan banayegi aur revision ka time rakhegi.')}</p>
      </div>
      <button type="button" className="btn btn-primary" onClick={onOpen}>
        <CalendarCheck size={16} aria-hidden="true" /> {t('Set my exam', 'Mera exam daalo')}
      </button>
    </section>
  );
}
