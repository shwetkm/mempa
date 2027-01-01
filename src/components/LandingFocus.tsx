import { useEffect, useRef, useState } from 'react';
import { BookOpen, EyeOff, Lock, MoonStar, Smartphone, UserX } from 'lucide-react';
import { useOtherWindow } from '../hooks/useTabWatch';
import type { FocusState } from '../lib/focusWatch';
import { useT } from '../lib/uiText';

type Pose = Exclude<FocusState, 'down'>;

/** What the camera sees, drawn rather than photographed. */
function Sitter({ pose }: { pose: Pose }) {
  const isTurned = pose === 'turned';
  const isAsleep = pose === 'asleep';
  return (
    <svg viewBox="0 0 200 130" aria-hidden="true">
      <rect width="200" height="130" fill="#d9cfb8" />
      <rect x="138" y="14" width="42" height="50" rx="3" fill="#f3ecd9" />
      <path d="M159 14v50M138 39h42" stroke="#d9cfb8" strokeWidth="3" />
      <path d="M58 130V62q0-14 14-14h56q14 0 14 14v68z" fill="#a4573d" />
      {pose !== 'away' && (
        <>
          <path d="M52 130q2-42 48-42t48 42z" fill="#0b3b27" />
          <rect x="91" y="72" width="18" height="22" rx="8" fill="#a8724f" />
          <g transform={isAsleep ? 'rotate(13 100 84)' : undefined}>
            <ellipse cx="100" cy="58" rx="20" ry="23" fill="#bd8560" />
            <path d="M78 58q-3-30 22-30t22 30q-5-14-14-17-15 6-30 17z" fill="#231a15" />
            <g transform={isTurned ? 'translate(9 -2)' : undefined} stroke="#231a15" strokeWidth="1.8" fill="none" strokeLinecap="round">
              {isTurned ? <path d="M92 60h.01M103 60h.01" strokeWidth="3.6" /> : <path d={isAsleep ? 'M90 61h7M103 61h7' : 'M91 60q3 2 6 0M103 60q3 2 6 0'} />}
              <path d={isAsleep ? 'M98 71h4' : 'M96 70q4 3 8 0'} stroke="#7c4a30" />
            </g>
          </g>
          <path d="M100 104q-16-8-34-4v26q18-3 34 4 16-7 34-4v-26q-18-4-34 4z" fill="#fcf9f4" />
          <path d="M100 104v26M73 108q10-1 19 3M73 115q10-1 19 3M127 108q-10-1-19 3M127 115q-10-1-19 3" stroke="#b9b09c" strokeWidth="1.6" fill="none" />
          {pose === 'phone' && (
            <g>
              <rect x="117" y="82" width="21" height="36" rx="4" fill="#1c1c19" />
              <rect x="119.5" y="85.5" width="16" height="28" rx="1.5" fill="#9fd4ea" />
              <path d="M114 112q-2-9 6-9h9q5 0 5 4t-5 4q5 1 4 5t-6 4h-7q-5 0-6-8z" fill="#bd8560" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}

const START_SECONDS = 8 * 60;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Visitors get distracted on purpose. The poses are drawn, but leaving this tab is really noticed. */
export function LandingFocus({ inPlans }: { inPlans: boolean }) {
  const t = useT();
  const [pose, setPose] = useState<Pose>('here');
  const [left, setLeft] = useState(START_SECONDS);
  const [goneSeconds, setGoneSeconds] = useState(0);
  const isElsewhere = useOtherWindow();
  const [isHidden, setIsHidden] = useState(false);
  const leftAt = useRef(0);
  const isGone = isElsewhere || isHidden;
  const isPaused = isGone || pose !== 'here';

  useEffect(() => {
    const look = () => setIsHidden(document.hidden);
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  useEffect(() => {
    if (isGone) leftAt.current = Date.now();
    else if (leftAt.current) {
      setGoneSeconds(Math.round((Date.now() - leftAt.current) / 1000));
      leftAt.current = 0;
    }
  }, [isGone]);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => setLeft((s) => (s > 1 ? s - 1 : START_SECONDS)), 1000);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const choose = (next: Pose) => {
    setGoneSeconds(0);
    setPose(next);
  };

  const said: Record<Pose, string> = {
    here: t('Reading. The timer is running.', 'Padhna chal raha hai. Timer chalu hai.'),
    phone: t('Paused. Phone in hand?', 'Ruka hua hai. Phone haath mein hai?'),
    turned: t('Paused. Eyes off the page?', 'Ruka hua hai. Nazar page se hati?'),
    away: t('Paused. Come back when you like', 'Ruka hua hai. Jab mann ho, aa jaana'),
    asleep: t('Paused. Eyes closed?', 'Ruka hua hai. Aankhein band hain?'),
  };
  const status = isGone
    ? said.away
    : pose === 'here' && goneSeconds > 1
      ? t(`Welcome back. You left for ${goneSeconds} seconds, and the timer waited.`, `Wapas aa gaye. Aap ${goneSeconds} second bahar the, timer ruka raha.`)
      : said[pose];

  const choices = [
    ['here', BookOpen, t('Read', 'Padho')],
    ['phone', Smartphone, t('Pick up your phone', 'Phone uthao')],
    ['turned', EyeOff, t('Look away', 'Nazar hatao')],
    ['away', UserX, t('Leave your chair', 'Kursi se utho')],
    ['asleep', MoonStar, t('Close your eyes', 'Aankhein band karo')],
  ] as const;

  return (
    <section className="lp-focus" id="focus" aria-labelledby="lp-focus">
      <div>
        <p className="lp-what">{inPlans ? t('Distraction detection, in every plan', 'Distraction detection, har plan mein') : t('Distraction detection', 'Distraction detection')}</p>
        <h2 id="lp-focus">{t('Mempa notices when you drift off', 'Dhyan bhatke, toh Mempa ko pata chal jaata hai')}</h2>
        <p className="lp-lead">
          {t(
            'Pick up your phone or look away for about two seconds, and the timer pauses. Mempa asks you back, and your page is where you left it. A quick glance does not count.',
            'Phone uthaya ya do second nazar hati, toh timer ruk jaata hai. Mempa wapas bulati hai, aur page wahin milta hai. Ek jhalak idhar-udhar dekhna chalta hai.',
          )}
        </p>
        <ul>
          <li>{t('With the camera, it notices your phone, a turned head, closed eyes or an empty chair.', 'Camera se phone, muda hua sar, band aankhein ya khaali kursi pata chalti hai.')}</li>
          <li>{t('Without the camera, it still notices when you switch tabs or windows.', 'Camera ke bina bhi tab ya window badalna pata chal jaata hai.')}</li>
          <li>{t('Reading on paper? It knows that looking down is part of it.', 'Paper book padh rahe ho? Neeche dekhna padhna hi hai, yeh use pata hai.')}</li>
        </ul>
      </div>

      <div className="lp-focus-demo" data-paused={isPaused}>
        <div className="lp-focus-view">
          <Sitter pose={isGone ? 'away' : pose} />
          <span className="lp-focus-clock">
            <span className="sr-only">{t('Time left', 'Bacha hua time')} </span>
            {clock(left)}
          </span>
        </div>
        <p className="lp-focus-status" role="status">{status}</p>
        <div className="lp-focus-choices" role="group" aria-label={t('Try a distraction', 'Dhyan bhatka kar dekho')}>
          {choices.map(([id, Icon, label]) => (
            <button key={id} type="button" aria-pressed={pose === id} onClick={() => choose(id)}>
              <Icon size={17} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        <p className="lp-focus-tab">{t('Now switch to another tab and come back. This one is real.', 'Ab kisi aur tab par jaakar wapas aao. Yeh sach mein kaam karta hai.')}</p>
        <p className="lp-focus-private">
          <Lock size={16} aria-hidden="true" />
          {t('This example does not use your camera. In Mempa, the video never leaves your device.', 'Is example mein camera use nahi hota. Mempa mein bhi video device se bahar nahi jaata.')}
        </p>
      </div>
    </section>
  );
}
