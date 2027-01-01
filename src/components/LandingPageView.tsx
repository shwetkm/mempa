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
import { LandingInstitutes } from './LandingInstitutes';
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

const PLACES = ['how', 'focus', 'plan', 'features', 'institutes', 'privacy', 'pricing', 'questions'];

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
    [t('Reads what you read', 'Jo aap padhte ho'), t('Notes, PDFs, web articles, EPUBs and paper books', 'Notes, PDF, web articles, EPUB aur paper books')],
    isUs
      ? [t('Talks with you', 'Aapse baat karti hai'), t('Ask a doubt aloud, and answer in your own words', 'Doubt bol kar poochho, aur apne shabdon mein jawab do')]
      : [t('Speaks your language', 'Aapki bhasha mein'), t('English, Hinglish and 10 Indian languages', 'English, Hinglish aur 10 Indian bhashaein')],
    [t('Works where you are', 'Kahin bhi'), t('Any modern browser, on a laptop or phone', 'Laptop ya phone, kisi bhi modern browser mein')],
  ];

  const steps = [
    [
      t('Add your material and pick a time', 'Material daalo aur time chuno'),
      t('Add your notes, a PDF or a textbook, and choose when you want to study.', 'Notes, PDF ya textbook daalo, aur padhne ka time chuno.'),
    ],
    [
      t('Read one part with full attention', 'Ek hissa poore dhyan se padho'),
      t('Your page opens where you stopped. Start with 8 minutes, and Mempa adjusts from there.', 'Page wahin khulta hai jahan chhoda tha. 8 minute se shuru karo, phir Mempa khud adjust karti hai.'),
    ],
    [
      t('Say it without looking', 'Bina dekhe batao'),
      t('Mempa asks one question, checks your answer against your own material, and asks again another day.', 'Mempa ek sawaal poochhti hai, jawab aapke material se milati hai, aur kisi aur din phir poochhti hai.'),
    ],
  ];

  const features = [
    [
      t('Ask the doubt when you have it', 'Doubt aate hi poochho'),
      t('Ask what a line means, by voice or text, without leaving the page. Say “explain that again” as often as you need.', 'Page chhode bina, bol kar ya likh kar poochho. Jitni baar chaho bolo “phir se samjhao”.'),
    ],
    [
      t('Revision comes back on time', 'Revision sahi time par'),
      t('A weak answer comes back the next day. What you know well waits longer.', 'Kamzor jawab agle din phir aata hai. Jo achhe se yaad hai, woh der se.'),
    ],
    [
      t('Told honestly when you are wrong', 'Galat ho toh saaf batati hai'),
      t('Your answer is compared with the text itself, so “almost right” is not counted as right.', 'Jawab text se milaya jaata hai, isliye “lagbhag sahi” ko sahi nahi maana jaata.'),
    ],
    [
      t('Easy to pick up after a break', 'Break ke baad bhi aasaan'),
      t('Miss a day and the plan moves with you. After a few days away, the next session is shorter and starts where you stopped.', 'Ek din chhoot jaaye toh plan khud badal jaata hai. Kuch din ka break ho toh agla session chhota hota hai, aur wahin se shuru jahan chhoda tha.'),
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
      t('Which exams does it work for?', 'Kaunse exams ke liye hai?'),
      t(
        'Any exam with a lot to read. Mempa works from the notes, PDFs and books you add, so it is not tied to one syllabus. It is not connected to any exam body.',
        'Har woh exam jismein bahut padhna hota hai. Mempa aapke daale notes, PDF aur books se kaam karti hai, kisi ek syllabus se nahi. Kisi exam body se juda nahi hai.',
      ),
    ],
    [
      t('Does it have mock tests or question papers?', 'Kya mock tests ya question papers hain?'),
      t(
        'No. Mempa helps you read, understand and remember your material. Keep your test series for timed practice.',
        'Nahi. Mempa material padhne, samajhne aur yaad rakhne mein madad karti hai. Timed practice ke liye apni test series rakho.',
      ),
    ],
    [
      t('Can I add notes from my coaching?', 'Kya coaching ke notes daal sakte hain?'),
      t(
        'Yes, if you are allowed to use them. The PDF file stays on your device. When you ask a question, the text needed to answer it goes to our AI provider, and so does any page you scan.',
        'Haan, agar aapko unhe use karne ki ijaazat hai. PDF file aapke device par rehti hai. Sawaal poochhne par zaroori text hamare AI provider ko jaata hai, aur scan kiya page bhi.',
      ),
    ],
    [
      t('I am under 18. Can I use it?', 'Meri umar 18 se kam hai. Use kar sakte hain?'),
      t(
        'Ask a parent or guardian first, and read the privacy policy with them. Mempa is not for children under 13. You can study with the camera off.',
        'Pehle parent ya guardian se poochho, aur privacy policy saath mein padho. Mempa 13 se kam umar ke bachchon ke liye nahi hai. Camera band karke bhi padh sakte ho.',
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
          <JumpLink to="institutes">{t('For institutes', 'Institutes ke liye')}</JumpLink>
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
            <p className="lp-what">{t('The study companion for competitive exams', 'Competitive exams ka study companion')}</p>
            <h1>{t('Get through the syllabus, and remember it', 'Syllabus poora karo, aur yaad bhi rakho')}</h1>
            <p className="lp-lead">
              {t(
                'Notes, PDFs and thick books pile up before an exam. Mempa plans what to read each day, notices when you get distracted, and checks what you remember.',
                'Exam se pehle notes, PDF aur moti books jama ho jaati hain. Mempa roz ka reading plan banati hai, dhyan bhatke toh pehchaan leti hai, aur check karti hai ki kya yaad raha.',
              )}
            </p>
            <p className="lp-exams">{isUs ? 'SAT · GRE · GMAT · LSAT · MCAT' : 'UPSC · NEET · JEE · GATE · CAT · SSC · Banking'}</p>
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
            <p className="lp-teach">
              <JumpLink to="institutes">{t('Do you teach? See Mempa for coaching centres and edtech', 'Aap padhate ho? Coaching centres aur edtech ke liye Mempa dekho')}</JumpLink>
            </p>
          </div>

          <div className="lp-hero-film">
            <LandingFilm />
            <p className="lp-note">{isUs ? t('The reminder in this film comes from your own calendar.', 'Is film ka reminder aapke apne calendar se aata hai.') : t('The phone call in this film is part of Pro.', 'Is film wala phone call Pro mein milta hai.')}</p>
          </div>
        </section>

        <section className="lp-steps" id="how" aria-labelledby="lp-steps">
          <h2 id="lp-steps">{t('One study session, in three steps', 'Ek study session, teen steps mein')}</h2>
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
          <h2 id="lp-features">{t('From first reading to revision', 'Pehli reading se revision tak')}</h2>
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
        <LandingInstitutes />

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
          <h2>{t('Which chapter will you finish first?', 'Sabse pehle kaunsa chapter poora karoge?')}</h2>
          {isUs ? (
            <p>{t('Start with the one you keep putting off.', 'Usi se shuru karo jo baar baar taalte ho.')}</p>
          ) : (
            <>
              <p>{t('Ask and answer in the language you think in.', 'Jis bhasha mein sochte ho, usi mein poochho aur jawab do.')}</p>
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
          <p>{t('Get through the syllabus, and remember it.', 'Syllabus poora karo, aur yaad bhi rakho.')}</p>
        </div>
        <nav aria-label={t('Product', 'Product')}>
          <h2>{t('Product', 'Product')}</h2>
          <JumpLink to="how">{t('How it works', 'Kaise kaam karta hai')}</JumpLink>
          <JumpLink to="focus">{t('Focus', 'Focus')}</JumpLink>
          <JumpLink to="plan">{t('Planning', 'Planning')}</JumpLink>
          <JumpLink to="features">{t('Features', 'Features')}</JumpLink>
          <JumpLink to="institutes">{t('For institutes', 'Institutes ke liye')}</JumpLink>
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
