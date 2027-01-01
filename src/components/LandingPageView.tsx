import { useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import { enterAsGuest, type AuthUser } from '../lib/googleAuth';
import { landingCopy } from '../data/landingCopy';
import { AUDIENCE_PATH, audienceOf } from '../lib/audience';
import { LANGUAGES } from '../lib/languages';
import { CONTACT_EMAIL } from '../lib/plan';
import { useRegion } from '../lib/region';
import { useT, useUiLang } from '../lib/uiText';
import { GoogleButton } from './GoogleButton';
import { LandingFocus } from './LandingFocus';
import { LandingFilm } from './LandingFilm';
import { LandingPilot } from './LandingPilot';
import { LandingPlanner } from './LandingPlanner';
import { LandingPricing } from './LandingPricing';
import { LandingReader } from './LandingReader';
import { LangToggle } from './LangToggle';
import { LanguageOffer } from './LanguageOffer';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';
import { RegionFlags } from './RegionFlags';
import { SignUpDialog } from './SignUpDialog';

type LandingPageViewProps = {
  googleClientId: string | null;
  configured: boolean;
  /** No account is needed here: one tap opens the app */
  guestOpen: boolean;
  onSignedIn: (user: AuthUser) => void;
};

const PLACES = ['how', 'focus', 'plan', 'features', 'pilot', 'privacy', 'pricing', 'questions'];

/** Scrolls by itself, because clicking the same link twice does not change the address. */
function JumpLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={`#/${to}`} onClick={() => setTimeout(() => document.getElementById(to)?.scrollIntoView())}>
      {children}
    </a>
  );
}

export function LandingPageView({ googleClientId, configured, guestOpen, onSignedIn }: LandingPageViewProps) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isUs = useRegion() === 'us';
  const lang = useUiLang();
  const [isSigningUp, setIsSigningUp] = useState(false);

  // A shared link to one section opens on it.
  useEffect(() => {
    const place = window.location.hash.replace(/^#\/?/, '');
    if (PLACES.includes(place)) document.getElementById(place)?.scrollIntoView();
  }, []);

  const problem = error && (
    <div role="alert" className="lp-error">
      {error}
    </div>
  );

  const startAsGuest = async () => {
    setBusy(true);
    setError('');
    try {
      onSignedIn(await enterAsGuest());
    } catch {
      setError(t('Mempa could not open. Please try again.', 'Mempa nahi khul paayi. Phir koshish karo.'));
      setBusy(false);
    }
  };
  const startLabel = guestOpen ? t('Start now', 'Abhi shuru karo') : t('Sign up', 'Sign up');
  const begin = () => (guestOpen ? void startAsGuest() : setIsSigningUp(true));

  const googleButton = guestOpen ? (
    <div className="lp-guest">
      <button type="button" className="btn btn-primary lp-cta" disabled={busy} onClick={() => void startAsGuest()}>
        {t('Start without an account', 'Bina account ke shuru karo')}
      </button>
      <p className="lp-note">{t('Everything you add stays in this browser.', 'Jo bhi daaloge, isi browser mein rahega.')}</p>
    </div>
  ) : configured && googleClientId ? (
    <div className="lp-google">
      <GoogleButton clientId={googleClientId} onSignedIn={onSignedIn} onBusy={setBusy} onError={setError} />
      {busy && <Loader2 size={18} className="spin" aria-label={t('Signing in', 'Sign in ho raha hai')} />}
    </div>
  ) : (
    <p className="lp-note">{t('Sign-in is not available right now. Please try again later.', 'Abhi sign in nahi ho pa raha. Thodi der baad try karo.')}</p>
  );

  const audience = audienceOf(window.location.pathname);
  const isExams = audience === 'exams';
  const copy = landingCopy(audience, t, isUs);
  useEffect(() => {
    document.title = isExams ? `Mempa: ${copy.title}` : copy.title;
  }, [copy.title, isExams]);
  const places: Array<[string, string]> = [
    ['how', t('How it works', 'Kaise kaam karta hai')],
    ...(audience === 'schools' ? [] : [['focus', t('Focus', 'Focus')] as [string, string]]),
    ['plan', t('Planning', 'Planning')],
    ['pilot', audience === 'exams' ? t('For coaching', 'Coaching ke liye') : t('Pilot', 'Pilot')],
    isExams ? ['pricing', t('Pricing', 'Pricing')] : ['questions', t('Questions', 'Sawaal')],
  ];
  const pilotButton = (
    <a className="btn btn-primary lp-cta" href={copy.pilot.link}>
      {copy.pilot.action}
    </a>
  );

  const facts = [
    [t('Reads what you read', 'Jo aap padhte ho'), t('Notes, PDFs, web articles, EPUBs and paper books', 'Notes, PDF, web articles, EPUB aur paper books')],
    isUs
      ? [t('Talks with you', 'Aapse baat karti hai'), t('Ask a doubt aloud, and answer in your own words', 'Doubt bol kar poochho, aur apne shabdon mein jawab do')]
      : [t('Speaks your language', 'Aapki bhasha mein'), t('English, Hinglish and 10 Indian languages', 'English, Hinglish aur 10 Indian bhashaein')],
    [t('Works where you are', 'Kahin bhi'), t('Any modern browser, on a laptop or phone', 'Laptop ya phone, kisi bhi modern browser mein')],
  ];

  const promises = [
    [t('Camera video stays on your device', 'Camera video device par hi rehta hai'), t('It is never recorded, saved or sent.', 'Na record hota hai, na save, na kahin jaata hai.')],
    [t('PDF files stay on your device', 'PDF files device par hi rehti hain'), t('They are kept where you added them.', 'Jahan daali, wahin rehti hain.')],
    [t('No ads, and no selling your data', 'Na ads, na data bechna'), t('Mempa earns from its paid plans.', 'Mempa ki kamai paid plans se hai.')],
    [t('You can see what Mempa knows', 'Mempa kya jaanti hai, sab dekho'), t('Read it, correct it or delete it at any time.', 'Jab chaho dekho, theek karo ya hatao.')],
  ];

  return (
    <div className="lp">
      <header className="lp-header">
        <a className="lp-brand" href="#/" onClick={() => window.scrollTo(0, 0)}>
          <MempaBookmarkLogo size={26} /> mempa
        </a>
        <nav aria-label={t('Main', 'Main')}>
          {places.map(([to, name]) => (
            <JumpLink key={to} to={to}>{name}</JumpLink>
          ))}
        </nav>
        <div className="lp-header-side">
          <RegionFlags />
          {(!isUs || lang !== 'en') && <LangToggle />}
          {isExams ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={begin}>
              {startLabel}
            </button>
          ) : (
            <a className="btn btn-primary" href={copy.pilot.link}>
              {t('Contact', 'Contact')}
            </a>
          )}
        </div>
      </header>
      <LanguageOffer />

      <main>
        <section className="lp-hero">
          <div>
            <p className="lp-what">{copy.what}</p>
            <h1>{copy.headline}</h1>
            <p className="lp-lead">{copy.lead}</p>
            <p className="lp-exams">{copy.tags}</p>
            <div className="lp-actions">{isExams ? googleButton : pilotButton}</div>
            {isExams && problem}
            <dl className="lp-facts">
              {facts.map(([name, fact]) => (
                <div key={name}>
                  <Check size={18} aria-hidden="true" />
                  <dt>{name}</dt>
                  <dd>{fact}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="lp-hero-film">
            <LandingFilm audience={audience} />
            <p className="lp-note">
              {isUs || audience === 'schools'
                ? t('The reminder in this film comes from your own calendar.', 'Is film ka reminder aapke apne calendar se aata hai.')
                : isExams
                  ? t('The phone call in this film is part of Pro.', 'Is film wala phone call Pro mein milta hai.')
                  : t('The phone call in this film is by invitation while we test calls.', 'Is film wala phone call abhi invitation se hai, kyunki calls test ho rahe hain.')}
            </p>
          </div>
        </section>

        <section className="lp-steps" id="how" aria-labelledby="lp-steps">
          <h2 id="lp-steps">{copy.stepsTitle}</h2>
          <ol>
            {copy.steps.map(([title, body], i) => (
              <li key={title}>
                <span aria-hidden="true">{i + 1}</span>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
        </section>

        {audience !== 'schools' && <LandingFocus inPlans={isExams} />}
        <LandingPlanner audience={audience} />

        <section className="lp-features" id="features" aria-labelledby="lp-features">
          <h2 id="lp-features">{copy.featuresTitle}</h2>
          <dl>
            {copy.features.map(([name, detail]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <LandingReader isCourse={audience === 'pro'} />
        <LandingPilot pilot={copy.pilot} />

        <section className="lp-private" id="privacy" aria-labelledby="lp-private">
          <div>
            <h2 id="lp-private">{t('Your reading stays yours', 'Aapki reading, aapki hi rahegi')}</h2>
            <p>
              {t(
                'To answer you, Mempa sends what you say and the text it needs to an AI provider. The privacy policy explains what is sent, what is kept and how to delete it.',
                'Jawab dene ke liye aapki baat aur zaroori text ek AI provider ko jaata hai. Kya jaata hai, kya rakha jaata hai aur kaise delete karein, sab privacy policy mein hai.',
              )}
            </p>
            <a href="/privacy">{t('Read the privacy policy', 'Privacy policy padho')}</a>
          </div>
          <dl>
            {promises.map(([name, detail]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        {isExams && (
          <LandingPricing
            startButton={
              <button type="button" className="btn lp-cta" disabled={busy} onClick={begin}>
                {startLabel}
              </button>
            }
          />
        )}

        <section className="lp-answers" id="questions" aria-labelledby="lp-answers">
          <h2 id="lp-answers">{t('Common questions', 'Aksar pooche jaane wale sawaal')}</h2>
          <div>
            {copy.answers.map(([question, answer]) => (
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
          <h2>{copy.closeTitle}</h2>
          {!isExams ? (
            <p>{t('Write to us and we will plan it together.', 'Humein likho, milkar plan karenge.')}</p>
          ) : isUs ? (
            <p>{t('Start with the one you keep putting off.', 'Usi se shuru karo jo baar baar taalte ho.')}</p>
          ) : (
            <>
              <p>{t('Ask and answer in the language you think in.', 'Jis bhasha mein sochte ho, usi mein poochho aur jawab do.')}</p>
              <p className="lp-tongues" lang="mul">{LANGUAGES.map((l) => l.native).join(' · ')}</p>
            </>
          )}
          {isExams ? (
            <>
              {googleButton}
              {problem}
            </>
          ) : (
            <>
              <div className="lp-close-actions">{pilotButton}</div>
              <button type="button" className="recall-link" disabled={busy} onClick={begin}>
                {guestOpen ? t('Open Mempa without an account', 'Bina account ke Mempa kholo') : t('Already have an account? Sign in', 'Account hai? Sign in karo')}
              </button>
            </>
          )}
        </section>
      </main>

      <footer className="lp-footer">
        <div>
          <span className="lp-brand">
            <MempaBookmarkLogo size={24} /> mempa
          </span>
          <p>{copy.headline}.</p>
        </div>
        <nav aria-label={t('Product', 'Product')}>
          <h2>{t('Product', 'Product')}</h2>
          {[...places, ['features', t('Features', 'Features')], ...(isExams ? [['questions', t('Questions', 'Sawaal')]] : [])].map(([to, name]) => (
            <JumpLink key={to} to={to}>{name}</JumpLink>
          ))}
        </nav>
        <nav aria-label={t('Mempa for', 'Mempa kiske liye')}>
          <h2>{t('Mempa for', 'Mempa kiske liye')}</h2>
          <a href={AUDIENCE_PATH.exams}>{t('Competitive exams', 'Competitive exams')}</a>
          <a href={AUDIENCE_PATH.schools}>{t('Schools', 'Schools')}</a>
          <a href={AUDIENCE_PATH.pro}>{t('Professional edtech', 'Professional edtech')}</a>
        </nav>
        <nav aria-label={t('Your data', 'Aapka data')}>
          <h2>{t('Your data', 'Aapka data')}</h2>
          <a href="/privacy">{t('Privacy policy', 'Privacy policy')}</a>
          <a href="/delete-account">{t('Delete your account', 'Account delete karo')}</a>
        </nav>
        <div>
          <h2>{t('Contact', 'Contact')}</h2>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </div>
        <p className="lp-copyright">© 2026 Mempa</p>
      </footer>
      <SignUpDialog open={isSigningUp} onClose={() => setIsSigningUp(false)}>
        {googleButton}
        {problem}
      </SignUpDialog>
    </div>
  );
}
