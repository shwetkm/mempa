import { CalendarDays, Trash2 } from 'lucide-react';
import type { Book, ReadingPlannerSettings } from '../types/mempa';
import { shortTitle } from '../lib/mempaCall';
import { dateKey, fromKey, SHORT_PART } from '../lib/readingPlan';
import { useT, useUiLang } from '../lib/uiText';

/** The reader's own choices from the Plan tab, beside everything else Mempa knows. Removing one undoes it. */
export function PlanMemory({
  settings,
  books,
  onChange,
  onOpenPlan,
}: {
  settings: ReadingPlannerSettings;
  books: Book[];
  onChange: (change: (prev: ReadingPlannerSettings) => ReadingPlannerSettings) => void;
  onOpenPlan: () => void;
}) {
  const t = useT();
  const lang = useUiLang();
  const format = (d: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(`${lang === 'hinglish' ? 'en' : lang === 'od' ? 'or' : lang}-IN`, options).format(d);
  const today = dateKey(new Date());
  const titleOf = (id: string) => {
    const book = books.find((b) => b.id === id && !b.finished && !b.archived);
    return book ? shortTitle(book.title) : null;
  };

  const rows: Array<{ key: string; text: string; undo: (prev: ReadingPlannerSettings) => ReadingPlannerSettings }> = [];
  if (settings.minutesPerDay !== null)
    rows.push({ key: 'minutes', text: t(`You read ${settings.minutesPerDay} minutes a day`, `Aap roz ${settings.minutesPerDay} minute padhte ho`), undo: (p) => ({ ...p, minutesPerDay: null }) });
  for (const day of settings.daysOff)
    rows.push({
      key: `off-${day}`,
      text: t(`No reading on ${format(new Date(2026, 1, 1 + day, 12), { weekday: 'long' })}`, `${format(new Date(2026, 1, 1 + day, 12), { weekday: 'long' })} ko padhai nahi`),
      undo: (p) => ({ ...p, daysOff: p.daysOff.filter((d) => d !== day) }),
    });
  const topTitle = settings.top && titleOf(settings.top);
  if (topTitle) rows.unshift({ key: 'top', text: t(`“${topTitle}” is your top priority`, `“${topTitle}” aapki sabse zaroori hai`), undo: (p) => ({ ...p, top: null }) });
  for (const id of settings.short || []) {
    const title = titleOf(id);
    if (title) rows.push({ key: `short-${id}`, text: t(`“${title}” feels long, so ${SHORT_PART} minutes at a time`, `“${title}” lambi lagti hai, isliye ek baar mein ${SHORT_PART} minute`), undo: (p) => ({ ...p, short: (p.short || []).filter((x) => x !== id) }) });
  }
  for (const id of settings.later) {
    const title = titleOf(id);
    if (title) rows.push({ key: `later-${id}`, text: t(`You do not want “${title}” right now`, `“${title}” abhi nahi padhni`), undo: (p) => ({ ...p, later: p.later.filter((x) => x !== id) }) });
  }
  for (const { bookId, date } of settings.startOn) {
    const title = date >= today && titleOf(bookId);
    if (title) rows.push({ key: `on-${bookId}`, text: t(`“${title}” is for ${format(fromKey(date), { day: 'numeric', month: 'long' })}`, `“${title}” ${format(fromKey(date), { day: 'numeric', month: 'long' })} ke liye hai`), undo: (p) => ({ ...p, startOn: p.startOn.filter((s) => s.bookId !== bookId) }) });
  }

  return (
    <section className="memory-pillar-card" aria-labelledby="plan-memory">
      <div className="memory-pillar-head">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem' }}>
          <CalendarDays size={17} style={{ color: 'var(--brand-forest)', marginBlockStart: '0.15rem', flexShrink: 0 }} aria-hidden="true" />
          <div>
            <h2 id="plan-memory" className="memory-pillar-title">{t('Your reading plan', 'Aapka reading plan')}</h2>
            <p className="memory-pillar-sub">{t('What you chose. Remove one and Mempa decides again.', 'Jo aapne chuna. Hatao, to phir Mempa tay karegi.')}</p>
          </div>
        </div>
        <button type="button" className="recall-link" onClick={onOpenPlan}>
          {t('See your plan', 'Apna plan dekho')}
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="memory-pillar-empty">{t('Nothing yet. Mempa is choosing for you.', 'Abhi kuch nahi. Mempa aapke liye chun rahi hai.')}</p>
      ) : (
        <div className="memory-pref-list">
          {rows.map(({ key, text, undo }) => (
            <div key={key} className="memory-pref-row">
              <span style={{ flex: 1, minInlineSize: 0, fontSize: '0.94rem', lineHeight: 1.48 }}>{text}</span>
              <button type="button" className="btn btn-ghost btn-sm plan-forget" aria-label={t(`Remove: ${text}`, `Hatao: ${text}`)} onClick={() => onChange(undo)}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
