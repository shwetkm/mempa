import { LANGUAGES } from '../lib/languages';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ArrowRight, Loader2 } from 'lucide-react';
import {
  loadGoogleIdentityScript,
  signInAsGuest,
  signInWithDemoCredentials,
  verifyGoogleCredential,
  type AuthUser,
} from '../lib/googleAuth';
import { useT } from '../lib/uiText';
import { LandingCall } from './LandingCall';
import { LandingFeatures } from './LandingFeatures';
import { LandingReader } from './LandingReader';
import { LandingStory } from './LandingStory';
import { LangToggle } from './LangToggle';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

type LandingPageViewProps = {
  googleClientId: string | null;
  configured: boolean;
  onSignedIn: (user: AuthUser) => void;
  onEnterLocalPreview: () => void;
};

type GoogleIdentity = {
  initialize: (cfg: { client_id: string; callback: (r: { credential?: string }) => void }) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
};

const SARVAM_MODELS = [
  ['sarvam-105b', 'understands the request and takes the action'],
  ['saaras:v4', 'turns speech into text'],
  ['bulbul:v4-flash', 'speaks the reply'],
  ['sarvam-prism', 'checks an explanation against the book'],
  ['sarvam-vision', 'reads scanned pages'],
  ['mayura:v1', 'translates'],
];

export function LandingPageView({
  googleClientId,
  configured,
  onSignedIn,
  onEnterLocalPreview,
}: LandingPageViewProps) {
  const t = useT();
  const googleRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [guestFailed, setGuestFailed] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (!configured || !googleClientId) return;
    let cancelled = false;
    void loadGoogleIdentityScript()
      .then(() => {
        const id = (window as unknown as { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;
        if (cancelled || !id || !googleRef.current) return;
        id.initialize({
          client_id: googleClientId,
          callback: async (resp) => {
            if (!resp.credential) return;
            setBusy(true);
            setError('');
            try {
              onSignedIn(await verifyGoogleCredential(resp.credential));
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Google sign-in did not work. Please try again.');
            } finally {
              setBusy(false);
            }
          },
        });
        googleRef.current.innerHTML = '';
        id.renderButton(googleRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: 248,
        });
      })
      .catch(() => {
        if (!cancelled) setError('Google sign-in could not load. You can still try the demo.');
      });
    return () => {
      cancelled = true;
    };
  }, [configured, googleClientId, onSignedIn]);

  const enter = async (signIn: () => Promise<AuthUser>, isGuest: boolean) => {
    setBusy(true);
    setError('');
    try {
      onSignedIn(await signIn());
    } catch (err) {
      setGuestFailed(isGuest);
      setError(err instanceof Error ? err.message : 'That did not work. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const tryButton = (
    <button type="button" className="btn btn-primary lp-cta" disabled={busy} onClick={() => void enter(signInAsGuest, true)}>
      {busy ? <Loader2 size={18} className="spin" /> : null}
      {t('Try it now, no sign-up', 'Abhi try karo, sign-up nahi')}
      <ArrowRight size={18} aria-hidden="true" />
    </button>
  );

  const answers = [
    [
      t('Does Mempa call my phone?', 'Kya Mempa mere phone par call karti hai?'),
      t(
        'Yes, at the time you choose, between 8 AM and 9:30 PM. Only invited numbers for now. Everyone else can use a daily calendar reminder.',
        'Haan, aapke chune hue time par, subah 8 se raat 9:30 ke beech. Abhi sirf chune hue numbers par. Baaki sab roz ka calendar reminder laga sakte hain.',
      ),
    ],
    [
      t('Do I need to install an app?', 'Kya app install karna padega?'),
      t('No. Mempa runs in your browser. The call brings you back to the page you left.', 'Nahi. Mempa browser mein chalti hai. Call aapko wapas usi page par le aata hai.'),
    ],
    [
      t('Who picks the book?', 'Book kaun chunta hai?'),
      t(
        'You add the books. Mempa suggests one for today, based on your goals and what you have started. You can always choose another.',
        'Books aap daalte ho. Aapke goals aur adhoori books dekh kar Mempa aaj ke liye ek batati hai. Aap doosri bhi chun sakte ho.',
      ),
    ],
    [
      t('Which books can I use?', 'Kaunsi books chalengi?'),
      t(
        'Your own. A PDF, a link, or a paper book from your shelf.',
        'Aapki apni. PDF, link, ya shelf par rakhi kaagaz wali book.',
      ),
    ],
    [
      t('Can I read for longer?', 'Zyada der padhna ho toh?'),
      t(
        'Yes, as long as you like. Mempa just checks in when your time is up.',
        'Haan, jitna mann ho. Time poora hone par Mempa bas ek baar poochh leti hai.',
      ),
    ],
    [
      t('Do I need the camera?', 'Kya camera zaroori hai?'),
      t(
        'No. It comes on while you read, once you allow it in your browser. Nothing is recorded or saved. Turn it off for one session or for good, and reading works the same.',
        'Nahi. Browser mein allow karne ke baad padhte waqt on hota hai. Kuch bhi record ya save nahi hota. Ek session ke liye ya hamesha ke liye band kar sakte ho, padhna waise hi chalega.',
      ),
    ],
    [
      t('Can I change the time?', 'Kya time badal sakte hain?'),
      t('Yes. On Today, tap Change next to your reading time. The next call follows the new time.', 'Haan. Today par apne padhne ke time ke paas Badlo dabao. Agla call naye time par aayega.'),
    ],
    [
      t('Can I stop the calls?', 'Kya call band kar sakte hain?'),
      t('Any time, with one tap. Mempa then forgets your number. It never calls on a day you have already read.', 'Jab chaho, ek tap mein. Phir Mempa aapka number bhool jaati hai. Jis din aap padh chuke ho, us din call nahi aata.'),
    ],
  ];

  return (
    <div className="lp">
      <header className="lp-header">
        <span className="lp-brand">
          <MempaBookmarkLogo size={26} /> mempa
        </span>
        <LangToggle />
      </header>

      <main>
        <section className="lp-hero">
          <div>
            <h1>
              {t('Mempa calls. You read. The book gets finished.', 'Mempa call karegi. Aap padhoge. Book poori hogi.')}
            </h1>
            <p className="lp-lead">
              {t(
                'Mempa rings your phone at your reading time. Then open Mempa in your browser: your page is ready, and it keeps you company while you read.',
                'Padhne ke time Mempa aapko phone karegi. Phir browser mein Mempa kholo: page ready milega, aur padhte waqt woh saath rahegi.',
              )}
            </p>
            <div className="lp-actions">
              {tryButton}
              {configured && googleClientId && <div ref={googleRef} className="lp-google" />}
            </div>
            <p className="lp-note">
              {t(
                'Vivekananda’s famous Chicago speech is ready for you. You can speak or type.',
                'Vivekananda ki mashhoor Chicago speech ready hai. Bol sakte ho ya type kar sakte ho.',
              )}{' '}
              {t('Phone calls reach invited numbers for now. More soon.', 'Phone call abhi chune hue numbers par hi aate hain. Jaldi sabke liye.')}
            </p>
            {error && (
              <div role="alert" className="lp-error">
                {error}
                {guestFailed && (
                  <button type="button" className="btn btn-sm" onClick={onEnterLocalPreview}>
                    {t('Open a copy on this device', 'Isi device par kholo')}
                  </button>
                )}
              </div>
            )}
          </div>

          <LandingCall startButton={tryButton} />
        </section>

        <LandingStory />

        <LandingReader />

        <LandingFeatures />

        <section className="lp-answers" aria-labelledby="lp-answers">
          <h2 id="lp-answers">{t('Common questions', 'Aksar pooche jaane wale sawaal')}</h2>
          <div>
            {answers.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <ChevronDown size={20} aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-close">
          <h2>{t('Which book will it be?', 'Kaunsi book poori karni hai?')}</h2>
          <p>{t('Answer in the language you speak at home.', 'Jo bhasha ghar par bolte ho, usi mein jawab do.')}</p>
          <p className="lp-tongues" lang="mul">{LANGUAGES.map((l) => l.native).join(' · ')}</p>
          {tryButton}
        </section>
      </main>

      <footer className="lp-footer">
        <details>
          <summary>{t('Have a demo username?', 'Demo username hai?')}</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (username.trim() && password) {
                void enter(() => signInWithDemoCredentials(username.trim(), password), false);
              }
            }}
          >
            <label>
              Username
              <input value={username} autoComplete="username" onChange={(e) => setUsername(e.target.value)} />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                autoComplete="current-password"
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button type="submit" className="btn btn-sm" disabled={busy}>
              Sign in
            </button>
          </form>
        </details>
        <details>
          <summary>{t('Built with Sarvam AI', 'Sarvam AI se bana hai')}</summary>
          <ul>
            {SARVAM_MODELS.map(([model, job]) => (
              <li key={model}>
                <code>{model}</code> {job}
              </li>
            ))}
          </ul>
        </details>
      </footer>
    </div>
  );
}
