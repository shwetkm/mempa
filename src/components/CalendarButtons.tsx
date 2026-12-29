import { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { callLink, downloadCalendarFile, googleCalendarUrl, isInCalendar, markInCalendar } from '../lib/readingDate';
import { spokenTime, spokenTimes } from '../lib/mempaCall';
import { useT, useUiLang } from '../lib/uiText';

/** Puts the daily reading time in the reader's own calendar. That reminder is what brings them back. */
export function CalendarButtons({ times, minutes = 15 }: { times: string[]; minutes?: number }) {
  const t = useT();
  const lang = useUiLang();
  const plainLang = lang === 'hinglish' ? 'en' : lang;
  const [opened, setOpened] = useState<string[]>([]);
  const isAdded = times.every((x) => opened.includes(x)) || isInCalendar(times);
  const dates = times.map((time) => ({
    time,
    minutes,
    title: t('Reading date with Mempa', 'Mempa ke saath reading date'),
    details: t('Tap the link and answer the call. A few minutes is enough.', 'Link dabao aur call uthao. Thode se minute kaafi hain.'),
    link: callLink(),
  }));
  const mark = (added: string[]) => {
    const next = [...opened, ...added];
    if (times.every((x) => next.includes(x))) markInCalendar(times);
    setOpened(next);
  };
  const at = spokenTimes(times, plainLang);
  return (
    <div className="reading-date" data-added={isAdded}>
      <p role="status">
        <CalendarPlus size={16} aria-hidden="true" />
        {isAdded
          ? t(`Save it in your calendar, and it reminds you every day at ${at}.`, `Calendar mein save kar lo, woh roz ${at} yaad dilayega.`)
          : t('Add it to your calendar, so it reminds you every day.', 'Calendar mein daalo, taaki woh roz yaad dilaye.')}
      </p>
      {/* Google takes one event per link */}
      {dates.map((date) => (
        <a key={date.time} className="btn btn-sm" href={googleCalendarUrl(date)} target="_blank" rel="noreferrer" onClick={() => mark([date.time])}>
          Google Calendar{dates.length > 1 && `, ${spokenTime(date.time, plainLang)}`}
        </a>
      ))}
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          downloadCalendarFile(dates);
          mark(times);
        }}
      >
        {t('Apple or Outlook', 'Apple ya Outlook')}
      </button>
    </div>
  );
}
