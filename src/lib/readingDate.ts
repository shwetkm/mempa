/** A repeating reading slot in the reader's own calendar, so their phone reminds them even when Mempa is closed. */
export type ReadingDate = { time: string; minutes: number; title: string; details: string; link: string; now?: Date };

const pad = (n: number) => String(n).padStart(2, '0');
/** Local wall-clock time: 9 PM stays 9 PM wherever the reader travels. */
const stamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;

function slot({ time, minutes, now = new Date() }: ReadingDate) {
  const [h, m] = time.split(':').map(Number);
  const start = new Date(now);
  start.setHours(h, m, 0, 0);
  if (start.getTime() <= now.getTime()) start.setDate(start.getDate() + 1);
  // Calendars draw very short events as a sliver that is easy to miss.
  const end = new Date(start.getTime() + Math.max(15, minutes) * 60_000);
  return { start, end };
}

const CALENDAR_KEY = 'mempa_calendar_time_v1';
/** We cannot see their calendar, only that they opened the events for these times. */
export function isInCalendar(times: string[]): boolean {
  try {
    return window.localStorage.getItem(CALENDAR_KEY) === times.join();
  } catch {
    return false;
  }
}
export function markInCalendar(times: string[]) {
  try {
    window.localStorage.setItem(CALENDAR_KEY, times.join());
  } catch {
    // Private mode: they are simply offered it again.
  }
}

export const callLink = () => `${window.location.origin}${import.meta.env.BASE_URL}#/call`;

export function googleCalendarUrl(date: ReadingDate): string {
  const { start, end } = slot(date);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: date.title,
    details: `${date.details}\n\n${date.link}`,
    location: date.link,
    dates: `${stamp(start)}/${stamp(end)}`,
    recur: 'RRULE:FREQ=DAILY',
    ctz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

const escapeText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** Calendar files allow 75 bytes a line, and Hindi letters take three each. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 73) {
      out += '\r\n ';
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

/** For Apple Calendar and Outlook. Alerts at the start, and once more five minutes in. */
export function calendarFile(dates: ReadingDate[]): string {
  const alarm = (date: ReadingDate, trigger: string) => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(date.title)}`,
    `TRIGGER:${trigger}`,
    'END:VALARM',
  ];
  const event = (date: ReadingDate, i: number) => {
    const { start, end } = slot(date);
    return [
      'BEGIN:VEVENT',
      // The same id every time, so adding it again updates the slot instead of doubling it.
      `UID:daily-reading-date${i ? `-${i + 1}` : ''}@mempa`,
      `DTSTAMP:${(date.now || new Date()).toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      'RRULE:FREQ=DAILY',
      `SUMMARY:${escapeText(date.title)}`,
      `DESCRIPTION:${escapeText(`${date.details}\n\n${date.link}`)}`,
      `URL:${date.link}`,
      ...alarm(date, 'PT0S'),
      ...alarm(date, 'PT5M'),
      'END:VEVENT',
    ];
  };
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mempa//Reading date//EN',
    ...dates.flatMap(event),
    'END:VCALENDAR',
  ]
    .map(fold)
    .join('\r\n')
    .concat('\r\n');
}

export function downloadCalendarFile(dates: ReadingDate[]) {
  const url = URL.createObjectURL(new Blob([calendarFile(dates)], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'mempa-reading-date.ics';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
