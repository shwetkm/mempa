import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Highlighter, MessageCircle, Plus, Video } from 'lucide-react';
import type { AuthUser } from '../lib/googleAuth';
import type { MempaCall } from '../lib/mempaCall';
import { useIsAtLimit } from '../lib/sarvamApi';
import { useT } from '../lib/uiText';
import type { VoiceCompanionTurn } from '../types/mempa';
import { GoogleButton } from './GoogleButton';
import type { CameraSeen } from './MempaCallPanel';

export const TRY_MINUTES = 3;
const STEPS = 5;
/** In poor light the camera may never be sure how someone sits. Leaving the seat still works, so do not wait for ever. */
const SETTLE_MS = 9000;
const isHandheld = () => window.matchMedia('(pointer: coarse)').matches;

/** "Step 2 of 4", for the first visit. */
export function TryStep({ step }: { step: number }) {
  const t = useT();
  return (
    <span className="try-step">
      <span aria-hidden="true">
        {Array.from({ length: STEPS }, (_, i) => (
          <i key={i} data-on={i < step} />
        ))}
      </span>
      {t(`Step ${step} of ${STEPS}`, `Step ${step} / ${STEPS}`)}
    </span>
  );
}

/** Walks a first-time guest through one real call. It only points: the call, the timer and the question are the usual ones. */
export function TryGuide({
  call,
  turns,
  isBusy,
  googleClientId,
  camera,
  onTestCamera,
  onAsk,
  onRemember,
  onEnd,
  onAddOwn,
  onSignedIn,
  onLeave,
  onExit,
}: {
  call: MempaCall;
  turns: VoiceCompanionTurn[];
  isBusy: boolean;
  googleClientId: string | null;
  camera: CameraSeen | null;
  onTestCamera: (isOn: boolean) => void;
  onAsk: (question: string) => void;
  onRemember: () => void;
  /** Straight to the last screen */
  onEnd: () => void;
  onAddOwn: () => void;
  onSignedIn: (user: AuthUser) => void;
  onLeave: () => void;
  /** Back to the homepage */
  onExit: () => void;
}) {
  const t = useT();
  const [part, setPart] = useState<'read' | 'distract' | 'ask'>('read');
  const [caught, setCaught] = useState<string[]>([]);
  const [isWaitOver, setIsWaitOver] = useState(false);
  const [error, setError] = useState('');
  const isAtLimit = useIsAtLimit();
  const readingSince = useRef('');
  if (call.phase === 'reading' && !readingSince.current) readingSince.current = new Date().toISOString();

  const since = turns.filter((x) => readingSince.current && x.createdAt > readingSince.current);
  const askedAt = since.findIndex((x) => x.role === 'user');
  const isAnswered = askedAt >= 0 && since.slice(askedAt).some((x) => x.role === 'mempa') && !isBusy;

  const isWatching = part === 'distract' && call.camera === 'on' && camera?.status === 'on';
  const focus = isWatching ? camera.focus : 'here';
  // Phone, eyes, or an empty chair: the three things people can try.
  const kind = focus === 'here' ? null : focus === 'phone' ? 'phone' : focus === 'away' ? 'away' : 'eyes';
  useEffect(() => {
    if (kind) setCaught((list) => (list.includes(kind) ? list : [...list, kind]));
  }, [kind]);
  useEffect(() => {
    setIsWaitOver(false);
    if (!isWatching) return;
    const timer = window.setTimeout(() => setIsWaitOver(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [isWatching]);
  const isReady = isWatching && (camera.isSettled || isWaitOver || caught.length > 0);
  const toAsk = () => {
    onTestCamera(false);
    setPart('ask');
  };

  const toDistract = () => {
    if (call.camera === 'on') onTestCamera(true);
    setPart('distract');
  };

  const step = call.phase === 'opening' ? 1 : call.phase === 'recall' ? 5 : part === 'read' ? 2 : part === 'distract' ? 3 : 4;
  // Reading on a phone, "pick up your phone" makes no sense.
  const tricks = [
    ...(isHandheld() ? [] : [['phone', t('Pick up your phone', 'Phone uthao')]]),
    ['eyes', isHandheld() ? t('Look away, or close your eyes', 'Kahin aur dekho, ya aankhein band karo') : t('Look away from the screen', 'Screen se nazar hatao')],
    ['away', isHandheld() ? t('Move your face out of the picture', 'Camera ke saamne se hat jao') : t('Leave your chair', 'Kursi se uth jao')],
  ];
  const leave = (
    <button type="button" className="recall-link" onClick={onLeave}>
      {t('Look around first', 'Pehle dekhna hai')}
    </button>
  );

  if (call.phase === 'done')
    return (
      <section className="try-guide" data-end="true" aria-label={t('What next?', 'Ab aage?')}>
        <h2>{t('That is Mempa. What will you read with it?', 'Bas, yahi hai Mempa. Iske saath kya padhoge?')}</h2>
        <p>{t('It does this with your own books, PDFs and web articles. Sign in to save them and set a daily reading time.', 'Aapki books, PDFs aur web articles ke saath bhi yahi hota hai. Save karne aur roz ka time set karne ke liye sign in karo.')}</p>
        <div className="try-guide-actions">
          <button type="button" className="btn btn-primary" onClick={onAddOwn}>
            <Plus size={16} aria-hidden="true" /> {t('Add something of mine', 'Apna kuch daalo')}
          </button>
          {googleClientId && <GoogleButton clientId={googleClientId} onSignedIn={onSignedIn} onError={setError} />}
          <button type="button" className="recall-link" onClick={onLeave}>
            {t('Explore the sample', 'Sample dekho')}
          </button>
          <button type="button" className="recall-link" onClick={onExit}>
            {t('Exit the demo', 'Demo se bahar jao')}
          </button>
        </div>
        <h3>{t('More you can do', 'Aur kya kar sakte ho')}</h3>
        <ul className="try-more">
          <li>{t('Pick a daily time, and Mempa reminds you to read.', 'Roz ka time chuno, Mempa padhne ki yaad dilayegi.')}</li>
          <li>{t('Say “highlight this line” or “add a note” while you read.', 'Padhte hue bolo “yeh line highlight karo” ya “note likho”.')}</li>
          <li>{t('Tap Listen, and it reads the page to you.', 'Listen dabao, toh page padhkar sunayegi.')}</li>
          <li>{t('Talk to it in Hindi, English or 9 other Indian languages.', 'Hindi, English ya 9 aur Indian languages mein baat karo.')}</li>
        </ul>
        {error && (
          <p className="recall-error" role="alert">
            {error}
          </p>
        )}
      </section>
    );

  return (
    <section className="try-guide" aria-label={t('Trying Mempa', 'Mempa try karo')}>
      <div className="try-guide-top">
        <TryStep step={step} />
        {leave}
      </div>
      <p role="status">
        {step === 1
          ? t('Mempa asks if you are ready. Say yes, or tap the button.', 'Mempa poochh rahi hai, taiyaar ho? Haan bolo, ya button dabao.')
          : step === 2
            ? t('Read this short story. The timer runs only while you read.', 'Yeh chhoti kahani padho. Timer sirf padhte waqt chalta hai.')
            : step === 3
              ? !isWatching
                ? call.camera === 'on'
                  ? t('Starting the camera. Your browser may ask you to allow it.', 'Camera shuru ho raha hai. Browser allow karne ko pooch sakta hai.')
                  : t('Now try to get distracted. Mempa notices through your camera and pauses the timer.', 'Ab dhyan bhatkao. Mempa camera se pehchaan legi aur timer rok degi.')
                : kind === 'phone'
                  ? t('Caught you on your phone! The timer is paused. Come back to the page.', 'Pakde gaye, phone haath mein hai! Timer ruka hai. Page par wapas aao.')
                  : kind === 'eyes'
                    ? t('Caught you looking away! The timer is paused. Come back to the page.', 'Pakde gaye, nazar hat gayi! Timer ruka hai. Page par wapas aao.')
                    : kind === 'away'
                      ? t('You left! The timer is paused until you are back.', 'Aap chale gaye! Aane tak timer ruka hai.')
                      : !isReady
                        ? t('Look at the page for a few seconds, so Mempa learns how you sit.', 'Kuch second page ko dekho, taaki Mempa samajh le aap kaise baithte ho.')
                        : caught.length
                          ? t('You are back, so the timer can run again. Try another one, or go on.', 'Aap wapas aa gaye, timer phir chalega. Ek aur try karo, ya aage badho.')
                          : t('Try one of these for about 3 seconds.', 'Inmein se ek, lagbhag 3 second tak karke dekho.')
              : step === 4 && isAtLimit
              ? t('Free voice is finished for today, so Mempa cannot answer right now. Usually you ask about any line here, then say what you remember. It is back tomorrow.', 'Aaj ka free voice khatam ho gaya, toh Mempa abhi jawab nahi de sakti. Yahan aap kisi bhi line ke baare mein poochhte ho, phir batate ho kya yaad raha. Kal phir chalega.')
              : step === 4
              ? isAnswered
                ? t('You can ask like this about any line, any time.', 'Aise kisi bhi line ke baare mein, kabhi bhi poochh sakte ho.')
                : t('Now ask Mempa something. Tap a question, or use your own words.', 'Ab Mempa se kuch poochho. Koi sawaal chuno, ya apne shabdon mein.')
              : t('Say one thing you remember. If it is not quite right, Mempa will help.', 'Ek baat bolo jo yaad rahi. Thoda galat ho, toh Mempa bata degi.')}
      </p>
      {step === 2 && (
        <div className="try-guide-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={toDistract}>
            {t('I have read it', 'Padh liya')} <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      {step === 2 && call.camera === 'on' && (
        <p className="try-private">
          {camera?.status !== 'on'
            ? t('Starting the camera. Your browser may ask you to allow it.', 'Camera shuru ho raha hai. Browser allow karne ko pooch sakta hai.')
            : t('The camera is on so Mempa can notice if you get distracted. The video stays on this device. You can turn it off any time.', 'Camera on hai, taaki dhyan bhatke toh Mempa pehchaan le. Video isi device par rehta hai. Kabhi bhi band kar sakte ho.')}
        </p>
      )}
      {step === 3 && (
        <>
          {isReady && (
            <ul className="try-tricks">
              {tricks.map(([key, label]) => (
                <li key={key} data-done={caught.includes(key)}>
                  <Check size={16} aria-hidden="true" /> {label}
                </li>
              ))}
            </ul>
          )}
          <div className="try-guide-actions">
            {call.camera !== 'on' && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onTestCamera(true)}>
                <Video size={15} aria-hidden="true" /> {t('Turn on the camera', 'Camera on karo')}
              </button>
            )}
            {caught.length > 0 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={toAsk}>
                {t('Next: ask Mempa something', 'Aage: Mempa se kuch poochho')} <ArrowRight size={15} aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className="recall-link" onClick={toAsk}>
                {t('Skip this step', 'Yeh step rehne do')}
              </button>
            )}
          </div>
          <p className="try-private">{t('The video stays on this device. Nothing is recorded or sent.', 'Video isi device par rehta hai. Na record hota hai, na kahin jaata hai.')}</p>
        </>
      )}
      {step === 4 && isAtLimit && (
        <div className="try-guide-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={onEnd}>
            {t('See what is next', 'Aage kya hai, dekho')} <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      {step === 4 && !isAtLimit && (
        <div className="try-guide-actions">
          {isAnswered && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onRemember}>
              {t('Next: what do you remember?', 'Aage: kya yaad raha?')} <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
          {[t('Why did the frog not believe it?', 'Mendhak ne yakeen kyun nahi kiya?'), t('Highlight the most important line', 'Sabse zaroori line highlight karo')].map((q, i) => (
            <button key={q} type="button" className="btn btn-sm" disabled={isBusy} onClick={() => onAsk(q)}>
              {i ? <Highlighter size={15} aria-hidden="true" /> : <MessageCircle size={15} aria-hidden="true" />} {q}
            </button>
          ))}
          {!isAnswered && (
            <button type="button" className="recall-link" onClick={onRemember} disabled={isBusy}>
              {t('Skip', 'Rehne do')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
