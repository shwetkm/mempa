import { useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import type { AuthUser } from '../lib/googleAuth';
import { LANGUAGES } from '../lib/languages';
import { CONTACT_EMAIL } from '../lib/plan';
import { useRegion } from '../lib/region';
import { useT, useUiLang } from '../lib/uiText';
import { GoogleButton } from './GoogleButton';
import { LandingFocus } from './LandingFocus';
import { LandingFilm } from './LandingFilm';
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
  onSignedIn: (user: AuthUser) => void;
};

const PLACES = ['how', 'focus', 'plan', 'features', 'privacy', 'pricing', 'questions'];

/** Scrolls by itself, because clicking the same link twice does not change the address. */
function JumpLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={`#/${to}`} onClick={() => setTimeout(() => document.getElementById(to)?.scrollIntoView())}>
      {children}
    </a>
  );
}

export function LandingPageView({ googleClientId, configured, onSignedIn }: LandingPageViewProps) {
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

  const googleButton = configured && googleClientId ? (
    <div className="lp-google">
      <GoogleButton clientId={googleClientId} onSignedIn={onSignedIn} onBusy={setBusy} onError={setError} />
      {busy && <Loader2 size={18} className="spin" aria-label={t('Signing in', 'Sign in ho raha hai')} />}
    </div>
  ) : (
    <p className="lp-note">{t('Sign-in is not available right now. Please try again later.', 'Abhi sign in nahi ho pa raha. Thodi der baad try karo.')}</p>
  );

  const facts = [
    [t('Reads what you read', 'Jo aap padhte ho'), t('Web articles, PDFs, EPUBs and paper books', 'Web articles, PDF, EPUB aur paper books')],
    isUs
      ? [t('Talks with you', 'Aapse baat karti hai'), t('A voice you can ask, argue with and answer', 'Ek awaaz jisse poochho, behes karo, jawab do')]
      : [t('Speaks your language', 'Aapki bhasha mein'), t('English, Hinglish and 10 Indian languages', 'English, Hinglish aur 10 Indian bhashaein')],
    [t('Works where you are', 'Kahin bhi'), t('Any modern browser, on a laptop or phone', 'Laptop ya phone, kisi bhi modern browser mein')],
  ];

  const steps = [
    [
      t('Add it and pick a time', 'Daalo aur time chuno'),
      t('Save the report, article or book, and choose when you want to read.', 'Report, article ya book save karo, aur padhne ka time chuno.'),
    ],
    [
      t('Read for a few minutes', 'Kuch minute padho'),
      t('Your page opens where you stopped. Start with 8 minutes, and Mempa adjusts from there.', 'Page wahin khulta hai jahan chhoda tha. 8 minute se shuru karo, phir Mempa khud adjust karti hai.'),
    ],
    [
      t('Say what you remember', 'Jo yaad raha, bolo'),
      t('Mempa asks one question, checks your answer against the text, and asks again another day.', 'Mempa ek sawaal poochhti hai, jawab text se milati hai, aur kisi aur din phir poochhti hai.'),
    ],
  ];

  const features = [
    [
      t('Read together, out loud', 'Bol kar saath padho'),
      t('Talk to Mempa like a friend who has read the page with you. Ask, disagree, or say “explain that again”.', 'Mempa se aise baat karo jaise usne page saath mein padha ho. Poochho, asahmat ho, ya bolo “phir se samjhao”.'),
    ],
    [
      t('Easy to pick up again', 'Wapas shuru karna aasaan'),
      t('Each session ends with one line in your own words. The next one starts by reminding you of it.', 'Har session aapki ek line par khatam hota hai. Agla usi ki yaad dila kar shuru hota hai.'),
    ],
    [
      t('Answers without leaving the page', 'Page chhode bina jawab'),
      t('Ask what a line means, by voice or text. Highlight, take a note or translate a passage the same way.', 'Kisi line ka matlab poochho, bol kar ya likh kar. Highlight, note aur translate bhi aise hi.'),
    ],
    [
      t('Ideas that stay with you', 'Baatein jo yaad rahein'),
      t('Reviews come back just before you forget, and links appear when a new page touches something you read before.', 'Bhoolne se pehle review aata hai, aur naya page kisi purani padhi cheez se jude toh link dikhta hai.'),
    ],
  ];

  const promises = [
    [t('Camera video stays on your device', 'Camera video device par hi rehta hai'), t('It is never recorded, saved or sent.', 'Na record hota hai, na save, na kahin jaata hai.')],
    [t('PDF files stay on your device', 'PDF files device par hi rehti hain'), t('They are kept where you added them.', 'Jahan daali, wahin rehti hain.')],
    [t('No ads, and no selling your data', 'Na ads, na data bechna'), t('Mempa earns from its paid plans.', 'Mempa ki kamai paid plans se hai.')],
    [t('You can see what Mempa knows', 'Mempa kya jaanti hai, sab dekho'), t('Read it, correct it or delete it at any time.', 'Jab chaho dekho, theek karo ya hatao.')],
  ];

  const answers = [
    [
      t('What is Mempa?', 'Mempa kya hai?'),
      t(
        'A reading companion you use in your browser. It has an AI voice you can talk to, and it helps you read a little every day and remember it. It is not a person.',
        'Browser mein chalne wala reading companion. Ismein ek AI voice hai jisse aap baat kar sakte ho. Roz thoda padhne aur yaad rakhne mein madad karti hai. Yeh koi insaan nahi hai.',
      ),
    ],
    [
      t('Can I use it for work documents?', 'Kya office ke documents ke liye use kar sakte hain?'),
      t(
        'Yes. The PDF file stays on your device. When you ask a question, the text needed to answer it goes to our AI provider, and so does any page you scan. Check your company’s rules before adding anything confidential.',
        'Haan. PDF file aapke device par rehti hai. Sawaal poochhne par zaroori text hamare AI provider ko jaata hai, aur scan kiya page bhi. Confidential cheez daalne se pehle company ke rules dekh lo.',
      ),
    ],
    [
      t('Does Mempa call my phone?', 'Kya Mempa mere phone par call karti hai?'),
      isUs ? t(
        'Not in the US yet. For now, your calendar reminds you, with a link that opens your book. When calls open here, Mempa will ring only people who have asked for it, and you can stop at any time.',
        'US mein abhi nahi. Filhaal calendar yaad dilata hai, link se book khulti hai. Calls shuru honge toh sirf unhe jinhone khud maanga ho, aur jab chaho band kar sakte ho.',
      ) : t(
        'Only on Pro, at the time you choose, between 8 AM and 9:30 PM. Pro is by invitation while we test calls. You can stop them at any time, and Mempa forgets your number.',
        'Sirf Pro mein, aapke chune time par, subah 8 se raat 9:30 ke beech. Calls test ho rahe hain, isliye Pro abhi invitation se hai. Jab chaho band karo, Mempa number bhool jaati hai.',
      ),
    ],
    [
      t('How will I remember to read?', 'Padhna yaad kaise rahega?'),
      t(
        'Add your reading times to Google, Apple or Outlook calendar. Each reminder has a link that opens your book. App and email reminders are coming.',
        'Reading time Google, Apple ya Outlook calendar mein daalo. Har reminder mein link hota hai jo book kholta hai. App aur email reminders jaldi aa rahe hain.',
      ),
    ],
    [
      t('Do I need the camera?', 'Kya camera zaroori hai?'),
      t(
        'No. Mempa uses it only if your browser allows it. You can turn it off for one session or for good, and reading works the same.',
        'Nahi. Browser allow kare tabhi use hota hai. Ek session ke liye ya hamesha ke liye band kar sakte ho, padhna waise hi chalega.',
      ),
    ],
    [
      isUs ? t('When can I buy Plus?', 'Plus kab le sakte hain?') : t('When can I buy Plus or Pro?', 'Plus ya Pro kab le sakte hain?'),
      t(
        'Soon. Use the button on the plan you want, and we will write to you when it opens. You pay nothing until then.',
        'Jaldi. Jo plan chahiye uska button dabao, khulne par hum likhenge. Tab tak kuch pay nahi karna.',
      ),
    ],
    [
      t('How do I delete my account?', 'Account kaise delete karein?'),
      t(
        'Email us from the address you signed in with. We delete your account and data within 7 days, and confirm when it is done.',
        'Jis email se sign in kiya, usi se humein likho. 7 din mein account aur data delete karke confirm karenge.',
      ),
    ],
  ];

  return (
    <div className="lp">
      <header className="lp-header">
        <a className="lp-brand" href="#/" onClick={() => window.scrollTo(0, 0)}>
          <MempaBookmarkLogo size={26} /> mempa
        </a>
        <nav aria-label={t('Main', 'Main')}>
          <JumpLink to="how">{t('How it works', 'Kaise kaam karta hai')}</JumpLink>
          <JumpLink to="focus">{t('Focus', 'Focus')}</JumpLink>
          <JumpLink to="plan">{t('Planning', 'Planning')}</JumpLink>
          <JumpLink to="features">{t('Features', 'Features')}</JumpLink>
          <JumpLink to="pricing">{t('Pricing', 'Pricing')}</JumpLink>
        </nav>
        <div className="lp-header-side">
          <RegionFlags />
          {(!isUs || lang !== 'en') && <LangToggle />}
          <button type="button" className="btn btn-primary" onClick={() => setIsSigningUp(true)}>
            {t('Sign up', 'Sign up')}
          </button>
        </div>
      </header>
      <LanguageOffer />

      <main>
        <section className="lp-hero">
          <div>
            <p className="lp-what">{t('The reading companion for busy professionals', 'Busy professionals ka reading companion')}</p>
            <h1>{t('Finish what you saved to read', 'Jo padhne ke liye save kiya, ab poora karo')}</h1>
            <p className="lp-lead">
              {t(
                'Reports, articles and books pile up. Mempa plans a few minutes a day, notices when you get distracted, and helps you remember what mattered.',
                'Reports, articles aur books jama hote rehte hain. Mempa roz ke kuch minute plan karti hai, dhyan bhatke toh pehchaan leti hai, aur zaroori baatein yaad rakhne mein madad karti hai.',
              )}
            </p>
            <div className="lp-actions">{googleButton}</div>
            {problem}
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
            <LandingFilm />
            <p className="lp-note">{isUs ? t('Phone calls, like the one in this film, are not available in the US yet.', 'Is film jaisa phone call US mein abhi nahi milta.') : t('The phone call in this film is part of Pro.', 'Is film wala phone call Pro mein milta hai.')}</p>
          </div>
        </section>

        <section className="lp-steps" id="how" aria-labelledby="lp-steps">
          <h2 id="lp-steps">{t('A few minutes a day, in three steps', 'Roz ke kuch minute, teen steps mein')}</h2>
          <ol>
            {steps.map(([title, body], i) => (
              <li key={title}>
                <span aria-hidden="true">{i + 1}</span>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <LandingFocus />
        <LandingPlanner />

        <section className="lp-features" id="features" aria-labelledby="lp-features">
          <h2 id="lp-features">{t('What gets you to the last page', 'Jo aapko aakhri page tak le jaaye')}</h2>
          <dl>
            {features.map(([name, detail]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <LandingReader />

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

        <LandingPricing
          startButton={
            <button type="button" className="btn lp-cta" onClick={() => setIsSigningUp(true)}>
              {t('Sign up', 'Sign up')}
            </button>
          }
        />

        <section className="lp-answers" id="questions" aria-labelledby="lp-answers">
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
          <h2>{t('What will you finish first?', 'Sabse pehle kya poora karoge?')}</h2>
          {isUs ? (
            <p>{t('Start with the one you keep putting off.', 'Usi se shuru karo jo baar baar taalte ho.')}</p>
          ) : (
            <>
              <p>{t('Read and talk in the language you prefer.', 'Jo bhasha pasand ho, usi mein padho aur baat karo.')}</p>
              <p className="lp-tongues" lang="mul">{LANGUAGES.map((l) => l.native).join(' · ')}</p>
            </>
          )}
          {googleButton}
          {problem}
        </section>
      </main>

      <footer className="lp-footer">
        <div>
          <span className="lp-brand">
            <MempaBookmarkLogo size={24} /> mempa
          </span>
          <p>{t('Finish what you saved to read.', 'Jo save kiya, use poora padho.')}</p>
        </div>
        <nav aria-label={t('Product', 'Product')}>
          <h2>{t('Product', 'Product')}</h2>
          <JumpLink to="how">{t('How it works', 'Kaise kaam karta hai')}</JumpLink>
          <JumpLink to="focus">{t('Focus', 'Focus')}</JumpLink>
          <JumpLink to="plan">{t('Planning', 'Planning')}</JumpLink>
          <JumpLink to="features">{t('Features', 'Features')}</JumpLink>
          <JumpLink to="pricing">{t('Pricing', 'Pricing')}</JumpLink>
          <JumpLink to="questions">{t('Questions', 'Sawaal')}</JumpLink>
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
