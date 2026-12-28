import { useEffect, useRef, useState } from 'react';
import { ArrowRight, MessageCircle, Plus } from 'lucide-react';
import type { AuthUser } from '../lib/googleAuth';
import type { MempaCall } from '../lib/mempaCall';
import { useT } from '../lib/uiText';
import type { VoiceCompanionTurn } from '../types/mempa';
import { GoogleButton } from './GoogleButton';

export const TRY_MINUTES = 3;
const STEPS = 4;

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
  onAsk,
  onRemember,
  onAddOwn,
  onSignedIn,
  onLeave,
}: {
  call: MempaCall;
  turns: VoiceCompanionTurn[];
  isBusy: boolean;
  googleClientId: string | null;
  onAsk: (question: string) => void;
  onRemember: () => void;
  onAddOwn: () => void;
  onSignedIn: (user: AuthUser) => void;
  onLeave: () => void;
}) {
  const t = useT();
  const [hasRead, setHasRead] = useState(false);
  const [error, setError] = useState('');
  const readingSince = useRef('');
  if (call.phase === 'reading' && !readingSince.current) readingSince.current = new Date().toISOString();

  const since = turns.filter((x) => readingSince.current && x.createdAt > readingSince.current);
  const askedAt = since.findIndex((x) => x.role === 'user');
  const isAnswered = askedAt >= 0 && since.slice(askedAt).some((x) => x.role === 'mempa') && !isBusy;
  // Asking before finishing the story counts too.
  useEffect(() => {
    if (askedAt >= 0) setHasRead(true);
  }, [askedAt]);

  const step = call.phase === 'opening' ? 1 : call.phase === 'recall' ? 4 : hasRead ? 3 : 2;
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
        </div>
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
              ? isAnswered
                ? t('You can ask like this about any line, any time.', 'Aise kisi bhi line ke baare mein, kabhi bhi poochh sakte ho.')
                : t('Now ask Mempa something. Tap a question, or use your own words.', 'Ab Mempa se kuch poochho. Koi sawaal chuno, ya apne shabdon mein.')
              : t('Say one thing you remember. If it is not quite right, Mempa will help.', 'Ek baat bolo jo yaad rahi. Thoda galat ho, toh Mempa bata degi.')}
      </p>
      {step === 2 && (
        <div className="try-guide-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setHasRead(true)}>
            {t('I have read it', 'Padh liya')} <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      {step === 3 && (
        <div className="try-guide-actions">
          {isAnswered ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onRemember}>
              {t('Next: what do you remember?', 'Aage: kya yaad raha?')} <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <>
              {[t('Why did the frog not believe it?', 'Mendhak ne yakeen kyun nahi kiya?'), t('What does this story mean?', 'Is kahani ka matlab kya hai?')].map((q) => (
                <button key={q} type="button" className="btn btn-sm" disabled={isBusy} onClick={() => onAsk(q)}>
                  <MessageCircle size={15} aria-hidden="true" /> {q}
                </button>
              ))}
              <button type="button" className="recall-link" onClick={onRemember} disabled={isBusy}>
                {t('Skip', 'Rehne do')}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
