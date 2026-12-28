import { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { callLink, downloadCalendarFile, googleCalendarUrl, isInCalendar, markInCalendar } from '../lib/readingDate';
import { spokenTime } from '../lib/mempaCall';
import { useT, useUiLang } from '../lib/uiText';

/** Puts the daily reading time in the reader's own calendar. That reminder is what brings them back. */
export function CalendarButtons({ time, minutes = 15 }: { time: string; minutes?: number }) {
  const t = useT();
  const lang = useUiLang();
  const [addedTime, setAddedTime] = useState('');
  const isAdded = addedTime === time || isInCalendar(time);
  const date = {
    time,
    minutes,
    title: t('Reading date with Mempa', 'Mempa ke saath reading date'),
    details: t('Tap the link and answer the call. A few minutes is enough.', 'Link dabao aur call uthao. Thode se minute kaafi hain.'),
    link: callLink(),
  };
  const mark = () => {
    markInCalendar(time);
    setAddedTime(time);
  };
  const at = spokenTime(time, lang === 'hinglish' ? 'en' : lang);
  return (
    <div className="reading-date" data-added={isAdded}>
      <p role="status">
        <CalendarPlus size={16} aria-hidden="true" />
        {isAdded
          ? t(`Save it in your calendar, and it reminds you every day at ${at}.`, `Calendar mein save kar lo, woh roz ${at} yaad dilayega.`)
          : t('Add it to your calendar, so it reminds you every day.', 'Calendar mein daalo, taaki woh roz yaad dilaye.')}
      </p>
      <a className="btn btn-sm" href={googleCalendarUrl(date)} target="_blank" rel="noreferrer" onClick={mark}>
        Google Calendar
      </a>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          downloadCalendarFile(date);
          mark();
        }}
      >
        {t('Apple or Outlook', 'Apple ya Outlook')}
      </button>
    </div>
  );
}
