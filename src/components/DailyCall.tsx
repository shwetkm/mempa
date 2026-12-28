import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useT, useUiLang } from '../lib/uiText';
import { spokenTime } from '../lib/mempaCall';
import { isInCalendar } from '../lib/readingDate';
import { hasDeclinedCalls, setDeclinedCalls } from '../lib/phoneCall';
import type { PhoneCallControl } from '../hooks/usePhoneCall';
import { CalendarButtons } from './CalendarButtons';
import { PhoneCall, usePhoneProblem } from './PhoneCall';
import { PhoneNumberField } from './PhoneNumberField';

export type DailyCallProps = {
  enabled: boolean;
  time: string;
  /** Length of the next sitting, for the calendar slot */
  minutes?: number;
  onChange: (next: { enabled: boolean; time: string }) => void;
  onTry?: () => void;
  phone?: PhoneCallControl;
};

/** The daily reading time. Mempa rings their phone unless they say no, then this stays out of the way. */
export function DailyCall({ enabled, time, minutes, onChange, onTry, phone }: DailyCallProps) {
  const t = useT();
  const lang = useUiLang();
  const [draft, setDraft] = useState(time);
  const [number, setNumber] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const problem = usePhoneProblem(phone);
  const at = spokenTime(time, lang === 'hinglish' ? 'en' : lang);
  const isChoosing = !enabled || isEditing;
  const canCall = Boolean(phone?.status?.canSave && !phone.status.saved?.daily);
  const offersCall = canCall && !isEditing;
  const hasDaily = Boolean(phone?.status?.saved?.daily);

  const setTime = () => {
    onChange({ enabled: true, time: draft });
    setIsEditing(false);
  };

  const tryCall = onTry && (
    <button type="button" className="recall-link" onClick={onTry}>
      {t('Try a call on this screen', 'Isi screen par call try karo')}
    </button>
  );

  if (isChoosing) {
    return (
      <form
        className="daily-call"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!draft) return;
          // A wrong number should not lose the time they chose.
          if (offersCall && phone && !(await phone.saveDaily(number, draft))) return;
          // Saved right away, so closing the tab does not lose the new time.
          if (hasDaily && phone && !(await phone.saveDaily('', draft))) return;
          setTime();
        }}
      >
        <h2>{t('When should Mempa call you to read?', 'Padhne ke liye Mempa kab call kare?')}</h2>
        <div className="daily-call-row">
          <input type="time" required value={draft} aria-label={t('Reading time', 'Padhne ka time')} onChange={(e) => setDraft(e.target.value)} />
          {!offersCall && (
            <button type="submit" className="btn btn-primary" disabled={phone?.busy}>
              {t('Set this time', 'Yeh time rakho')}
            </button>
          )}
          {isEditing && (
            <button
              type="button"
              className="recall-link"
              onClick={() => {
                onChange({ enabled: false, time });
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
              <button type="submit" className="btn btn-primary" disabled={phone.busy}>
                {phone.busy && <Loader2 size={16} className="spin" />} {t('Call me every day', 'Roz call karo')}
              </button>
              <button
                type="button"
                className="recall-link"
                onClick={() => {
                  if (!draft) return;
                  setDeclinedCalls(true);
                  setTime();
                }}
              >
                {t('No calls, just use my calendar', 'Call nahi, bas calendar')}
              </button>
            </div>
          </>
        )}
        {!isEditing && tryCall}
      </form>
    );
  }

  return (
    <div className="daily-call" data-settled={isInCalendar(time)}>
      <div className="daily-call-time">
        <h2>{t(`Every day at ${at}`, `Roz ${at}`)}</h2>
        <button
          type="button"
          className="btn btn-sm"
          aria-label={t('Change the time', 'Time badlo')}
          onClick={() => {
            setDraft(time);
            setIsEditing(true);
          }}
        >
          {t('Change', 'Badlo')}
        </button>
      </div>
      {phone && <PhoneCall key={String(hasDeclinedCalls())} control={phone} />}
      <CalendarButtons time={time} minutes={minutes} />
      {tryCall}
    </div>
  );
}
