import { useRegion } from '../lib/region';
import { useState } from 'react';
import { BellRing, Loader2, Phone } from 'lucide-react';
import { hasDeclinedCalls, setDeclinedCalls } from '../lib/phoneCall';
import { PhoneNumberField } from './PhoneNumberField';
import type { PhoneCallControl } from '../hooks/usePhoneCall';
import { spokenTime, spokenTimes } from '../lib/mempaCall';
import { useT, useUiLang } from '../lib/uiText';

/** What went wrong, in words someone can act on. */
export function usePhoneProblem(control: PhoneCallControl | undefined): string {
  const t = useT();
  const error = control?.error;
  const call = control?.status?.call;
  const saved = control?.status?.saved;
  const times = control?.details.times || [];
  // Same hours as the server: 08:00 to 21:30.
  const isTooLate = Boolean(saved?.daily) && times.some((x) => x < '08:00' || x > '21:30');
  return error === 'number'
      ? t('Enter a 10-digit Indian mobile number.', '10 digit ka Indian mobile number daalo.')
      : error === 'not_listed' || call?.status === 'not_listed'
        ? t('Mempa can only call a few invited numbers for now.', 'Abhi Mempa sirf kuch chune hue numbers par call kar sakti hai.')
        : error === 'time' || isTooLate
          ? t('Mempa calls only between 8 AM and 9:30 PM.', 'Mempa sirf subah 8 se raat 9:30 tak call karti hai.')
          : call?.status === 'month_used'
            ? t('You have used this month’s phone calls. They start again on the 1st.', 'Is mahine ke phone calls khatam. 1 tareekh se phir shuru.')
          : call?.status === 'too_many'
            ? t('That is enough calls for today. Try again tomorrow.', 'Aaj ke liye itne call kaafi hain. Kal phir try karo.')
            : error || call?.status === 'failed'
              ? t('The call did not go through. Please try again.', 'Call nahi lag paya. Phir se try karo.')
              : '';
}

/** For people whose calendar alert is too easy to ignore: Mempa rings their phone. */
export function PhoneCall({ control }: { control: PhoneCallControl }) {
  const t = useT();
  const lang = useUiLang();
  const region = useRegion();
  const { status, busy, details } = control;
  // Offered open. Where it cannot be saved, it is only a one-time call, so it waits to be asked for.
  const [isOpen, setIsOpen] = useState(!hasDeclinedCalls());
  const [phone, setPhone] = useState('');
  const [wantsOnce, setWantsOnce] = useState(false);
  const problem = usePhoneProblem(control);

  if (!status) return null;
  if (status.mode === 'off' && region === 'us') return <small>{t('Mempa cannot call US phone numbers yet. Add your reading time to your calendar, and it will remind you.', 'Mempa abhi US numbers par call nahi kar sakti. Reading time calendar mein daalo, woh yaad dilayega.')}</small>;
  if (status.mode === 'off') {
    return <small>{t('Coming soon: Mempa rings your phone at your reading time.', 'Jaldi aa raha hai: padhne ke time Mempa aapke phone par call karegi.')}</small>;
  }

  const inWords = (time: string) => spokenTime(time, lang === 'hinglish' ? 'en' : lang);
  const at = spokenTimes(details.times, lang === 'hinglish' ? 'en' : lang);
  const { call, saved } = status;
  const isShown = isOpen && status.canSave;
  const isRinging = saved ? saved.lastStatus === 'ringing' : call?.status === 'ringing';
  const later = saved?.nextCallAt ? new Date(saved.nextCallAt) : null;
  const isRecent = Boolean(saved?.lastAt) && Date.now() - new Date(saved!.lastAt!).getTime() < 3 * 3600_000;

  const news = isRinging
    ? t('Your phone will ring in a moment. Pick up!', 'Phone abhi bajega. Uthao!')
    : later && later.getTime() > Date.now()
      ? (saved?.lastReply === 'later' ? '' : `${t('You missed the call.', 'Call miss ho gaya.')} `) +
        t(
          `Mempa will call you again at ${inWords(`${later.getHours()}:${String(later.getMinutes()).padStart(2, '0')}`)}.`,
          `Mempa ${inWords(`${later.getHours()}:${String(later.getMinutes()).padStart(2, '0')}`)} phir call karegi.`,
        )
      : !isRecent
        ? ''
        : saved?.lastReply === 'yes'
          ? t('You said yes. Your book is ready.', 'Aapne haan bola. Book ready hai.')
          : saved?.lastReply === 'no'
            ? t('Not today, and that is fine. Your book will wait.', 'Aaj nahi, koi baat nahi. Book wait karegi.')
            : saved?.lastStatus === 'no_answer' || saved?.lastStatus === 'busy'
              ? t('Mempa rang, but you could not pick up.', 'Mempa ne call kiya tha, par baat nahi ho payi.')
              : '';

  return (
    <div className="phone-call">
      {saved && (
        <>
          <div className="daily-call-row">
            <span className="phone-call-on">
              <Phone size={16} aria-hidden="true" />
              {t('Mempa will call the number ending in', 'Mempa is number par call karegi:')} {saved.ending}
            </span>
          </div>
          <div className="daily-call-row">
            {!saved.daily && status.canSave && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void control.saveDaily('')}>
                {t(`Call me every day at ${at}`, `Roz ${at} call karo`)}
              </button>
            )}
            <button type="button" className="recall-link" disabled={busy || isRinging} onClick={() => void control.ringNow('')}>
              {t('Call me now', 'Abhi call karo')}
            </button>
            <button type="button" className="recall-link" disabled={busy} onClick={() => {
                setDeclinedCalls(true);
                setIsOpen(false);
                void control.stop();
              }}>
              {t('Stop these calls', 'Yeh call band karo')}
            </button>
          </div>
        </>
      )}
      {saved && status.pushKey && control.pageAlert !== 'none' && (
        <div className="page-ready">
          {control.pageAlert === 'on' && (
            <p>
              <BellRing size={16} aria-hidden="true" />
              {t('While your phone rings, your page will be waiting on this device. Tap it to start.', 'Phone bajega, tab aapka page isi device par ready milega. Tap karo aur shuru.')}
            </p>
          )}
          {control.pageAlert === 'ask' && (
            <>
              <p>{t('One last step: let Mempa bring up your page here when it calls.', 'Bas ek kaam aur: call aate hi aapka page yahan khul sake, iski permission do.')}</p>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void control.keepPageReady()}>
                {busy && <Loader2 size={16} className="spin" />} {t('Keep my page ready', 'Mera page ready rakho')}
              </button>
              {control.alertFailed && (
                <p role="alert">{t('That did not work in this browser. You can still open Mempa yourself after the call.', 'Is browser mein yeh nahi chala. Call ke baad Mempa khud khol sakte ho.')}</p>
              )}
            </>
          )}
          {control.pageAlert === 'blocked' && (
            <p>{t('Notifications are blocked here. Allow them in your browser settings, so your page is ready after the call.', 'Yahan notifications band hain. Browser settings mein allow karo, taaki call ke baad page ready mile.')}</p>
          )}
          {control.pageAlert === 'home-screen' && (
            <p>{t('On iPhone, tap Share, then Add to Home Screen, and open Mempa from there. Then your page can be ready after the call.', 'iPhone par Share dabao, phir Add to Home Screen, aur Mempa wahin se kholo. Tab call ke baad page ready milega.')}</p>
          )}
        </div>
      )}
      {!saved && !isShown && !wantsOnce && (
        <button
          type="button"
          className="recall-link phone-call-start"
          onClick={() => {
            setDeclinedCalls(false);
            setIsOpen(true);
            setWantsOnce(true);
          }}
        >
          <Phone size={16} aria-hidden="true" /> {t('Ring my phone', 'Mere phone par call karo')}
        </button>
      )}
      {!saved && (isShown || wantsOnce) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void (status.canSave ? control.saveDaily(phone) : control.ringNow(phone));
          }}
        >
          <PhoneNumberField value={phone} onChange={setPhone} />
          <div className="daily-call-row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy && <Loader2 size={16} className="spin" />}{' '}
              {status.canSave ? t(`Call me every day at ${at}`, `Roz ${at} call karo`) : t('Call me now', 'Abhi call karo')}
            </button>
            {status.canSave && (
              <button type="button" className="recall-link" disabled={busy || !phone.trim()} onClick={() => void control.ringNow(phone)}>
                {t('Call me now', 'Abhi call karo')}
              </button>
            )}
            <button
              type="button"
              className="recall-link"
              onClick={() => {
                setDeclinedCalls(true);
                setIsOpen(false);
                setWantsOnce(false);
              }}
            >
              {t('No calls', 'Call nahi chahiye')}
            </button>
          </div>
        </form>
      )}
      <div role="status">
        {problem ? <p className="phone-call-problem">{problem}</p> : news && <p>{news}</p>}
        {!problem && call?.status === 'practice' && (
          <>
            <p>{t('Practice only: your phone will not ring. Mempa would say:', 'Yeh sirf practice hai, phone nahi bajega. Mempa yeh bolti:')}</p>
            <blockquote>{call.line}</blockquote>
          </>
        )}
      </div>
    </div>
  );
}
