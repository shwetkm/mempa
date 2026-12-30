import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { useT, useUiLang } from '../lib/uiText';
import { areTooClose, MAX_TIMES, suggestTime, tidyTimes } from '../lib/callTimes';
import { spokenTimes } from '../lib/mempaCall';
import { isInCalendar } from '../lib/readingDate';
import { hasDeclinedCalls, setDeclinedCalls } from '../lib/phoneCall';
import type { PhoneCallControl } from '../hooks/usePhoneCall';
import { CalendarButtons } from './CalendarButtons';
import { PhoneCall, usePhoneProblem } from './PhoneCall';
import { PhoneNumberField } from './PhoneNumberField';

export type DailyCallProps = {
  enabled: boolean;
  /** One to three, earliest first */
  times: string[];
  /** Length of the next sitting, for the calendar slot */
  minutes?: number;
  onChange: (next: { enabled: boolean; times: string[] }) => void;
  phone?: PhoneCallControl;
};

/** The daily reading times, up to three. Mempa rings their phone unless they say no, then this stays out of the way. */
export function DailyCall({ enabled, times, minutes, onChange, phone }: DailyCallProps) {
  const t = useT();
  const lang = useUiLang();
  const [draft, setDraft] = useState(times);
  const [number, setNumber] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const problem = usePhoneProblem(phone);
  const at = spokenTimes(times, lang === 'hinglish' ? 'en' : lang);
  const chosen = tidyTimes(draft);
  const isComplete = draft.every(Boolean) && chosen.length === draft.length;
  const isTooClose = draft.every(Boolean) && (chosen.length < draft.length || areTooClose(chosen));
  const canSet = isComplete && !isTooClose;
  const isChoosing = !enabled || isEditing;
  const canCall = Boolean(phone?.status?.canSave && !phone.status.saved?.daily);
  const offersCall = canCall && !isEditing;
  const hasDaily = Boolean(phone?.status?.saved?.daily);

  const setTime = () => {
    onChange({ enabled: true, times: chosen });
    setIsEditing(false);
  };

  if (isChoosing) {
    return (
      <form
        className="daily-call"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canSet) return;
          // A wrong number should not lose the time they chose.
          if (offersCall && phone && !(await phone.saveDaily(number, chosen))) return;
          // Saved right away, so closing the tab does not lose the new time.
          if (hasDaily && phone && !(await phone.saveDaily('', chosen))) return;
          setTime();
        }}
      >
        <h2>{canCall || hasDaily ? t('When should Mempa call you to read?', 'Padhne ke liye Mempa kab call kare?') : t('When do you want to read?', 'Kab padhna hai?')}</h2>
        <div className="daily-call-times">
          {draft.map((time, i) => (
            <span key={i}>
              <input
                type="time"
                required
                value={time}
                aria-label={draft.length > 1 ? t(`Reading time ${i + 1}`, `Padhne ka time ${i + 1}`) : t('Reading time', 'Padhne ka time')}
                onChange={(e) => setDraft(draft.map((x, j) => (j === i ? e.target.value : x)))}
              />
              {draft.length > 1 && (
                <button type="button" aria-label={t(`Remove time ${i + 1}`, `Time ${i + 1} hatao`)} onClick={() => setDraft(draft.filter((_, j) => j !== i))}>
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
          {draft.length < MAX_TIMES && (
            <button type="button" className="recall-link" onClick={() => setDraft([...draft, suggestTime(draft)])}>
              <Plus size={16} aria-hidden="true" /> {t('Add another time', 'Ek aur time jodo')}
            </button>
          )}
        </div>
        {isTooClose && (
          <p role="alert" className="phone-call-problem">
            {t('Keep at least an hour between two times.', 'Do time ke beech kam se kam ek ghanta rakho.')}
          </p>
        )}
        <div className="daily-call-row">
          {!offersCall && (
            <button type="submit" className="btn btn-primary" disabled={phone?.busy || isTooClose}>
              {draft.length > 1 ? t('Set these times', 'Yeh time rakho') : t('Set this time', 'Yeh time rakho')}
            </button>
          )}
          {isEditing && (
            <button
              type="button"
              className="recall-link"
              onClick={() => {
                onChange({ enabled: false, times });
                setIsEditing(false);
              }}
            >
              {t('Turn it off', 'Band karo')}
            </button>
          )}
        </div>
        {problem && (
          <p role="alert" className="phone-call-problem">
            {problem}
          </p>
        )}
        {offersCall && phone && (
          <>
            <PhoneNumberField value={number} onChange={setNumber} />
            <div className="daily-call-row">
              <button type="submit" className="btn btn-primary" disabled={phone.busy || isTooClose}>
                {phone.busy && <Loader2 size={16} className="spin" />} {t('Call me every day', 'Roz call karo')}
              </button>
              <button
                type="button"
                className="recall-link"
                onClick={() => {
                  if (!canSet) return;
                  setDeclinedCalls(true);
                  setTime();
                }}
              >
                {t('No calls, just use my calendar', 'Call nahi, bas calendar')}
              </button>
            </div>
          </>
        )}
      </form>
    );
  }

  return (
    <div className="daily-call" data-settled={isInCalendar(times)}>
      <div className="daily-call-time">
        <h2>{t(`Every day at ${at}`, `Roz ${at}`)}</h2>
        <button
          type="button"
          className="btn btn-sm"
          aria-label={t('Change or add a time', 'Time badlo ya jodo')}
          onClick={() => {
            setDraft(times);
            setIsEditing(true);
          }}
        >
          {times.length < MAX_TIMES ? t('Change or add', 'Badlo ya jodo') : t('Change', 'Badlo')}
        </button>
      </div>
      {phone && <PhoneCall key={String(hasDeclinedCalls())} control={phone} />}
      <CalendarButtons times={times} minutes={minutes} />
    </div>
  );
}
