import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useT } from '../lib/uiText';
import { LangToggle } from './LangToggle';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

const EMAIL = 'mempa.online@gmail.com';
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const joinLink = (plan: string, price: string) =>
  `mailto:${EMAIL}?subject=${encodeURIComponent(`Join Mempa ${plan}`)}&body=${encodeURIComponent(`I would like to join Mempa ${plan} (${price}). Please tell me when it opens.`)}`;

/** Nothing is sold here yet: the paid buttons write an email. */
export function PricingPage() {
  const t = useT();
  const [isYearly, setIsYearly] = useState(true);

  useEffect(() => {
    const before = document.title;
    document.title = 'Mempa plans and prices';
    window.scrollTo(0, 0);
    return () => {
      document.title = before;
    };
  }, []);

  const plans = [
    {
      id: 'Free',
      promise: t('Reminds you', 'Yaad dilati hai'),
      month: 0,
      year: 0,
      was: 0,
      has: [
        t('Your library, reader, highlights and notes', 'Library, reader, highlights aur notes'),
        t('Reading plan and focus timer', 'Reading plan aur focus timer'),
        t('App and email reminders, up to 3 reading times a day', 'App aur email reminders, din mein 3 time tak'),
        t('Read aloud in English', 'English mein sunna'),
        t('A few talks with Mempa, to try it', 'Mempa se kuch baatein, try karne ke liye'),
      ],
    },
    {
      id: 'Plus',
      promise: t('Reads with you', 'Saath padhti hai'),
      month: 149,
      year: 999,
      was: 1499,
      has: [
        t('Everything in Free', 'Free ka sab kuch'),
        t('Talk with Mempa while you read, about 30 sessions a month', 'Padhte waqt Mempa se baat, mahine mein lagbhag 30 sessions'),
        t('AI checks what you remember', 'Jo yaad raha, AI check karti hai'),
        t('Some page scans and audio summaries', 'Kuch page scans aur audio summaries'),
      ],
    },
    {
      id: 'Pro',
      promise: t('Phones you', 'Phone karti hai'),
      month: 399,
      year: 2500,
      was: 3999,
      has: [
        t('Everything in Plus, with higher limits', 'Plus ka sab kuch, zyada limit ke saath'),
        t('20 real phone calls a month', 'Mahine mein 20 asli phone calls'),
        t('Natural voices in 11 Indian languages', '11 Indian bhashaon mein natural awaaz'),
      ],
      note: t('By invitation while we test phone calls.', 'Phone calls test ho rahe hain, isliye abhi invitation se.'),
    },
  ];

  return (
    <div className="lp">
      <header className="lp-header">
        <a className="lp-brand" href="#/">
          <MempaBookmarkLogo size={26} /> mempa
        </a>
        <LangToggle />
      </header>

      <main className="pricing">
        <h1>{t('Finish what you saved to read', 'Jo padhne ke liye save kiya, ab poora karo')}</h1>
        <p className="lp-lead">
          {t('Free reminds you. Plus reads with you. Pro phones you.', 'Free yaad dilata hai. Plus saath padhta hai. Pro phone karta hai.')}
        </p>

        <div className="pricing-switch" role="group" aria-label={t('Billing', 'Billing')}>
          <button type="button" aria-pressed={isYearly} onClick={() => setIsYearly(true)}>{t('Yearly', 'Saal ka')}</button>
          <button type="button" aria-pressed={!isYearly} onClick={() => setIsYearly(false)}>{t('Monthly', 'Mahine ka')}</button>
        </div>

        <div className="pricing-plans">
          {plans.map((plan) => {
            const price = isYearly ? plan.year : plan.month;
            const per = isYearly ? t('a year', 'saal ka') : t('a month', 'mahine ka');
            return (
              <section key={plan.id} data-plan={plan.id} aria-labelledby={`plan-${plan.id}`}>
                <h2 id={`plan-${plan.id}`}>{plan.id}</h2>
                <p className="pricing-promise">{plan.promise}</p>
                <p className="pricing-price">
                  {isYearly && plan.was > 0 && (
                    <s>
                      <span className="sr-only">{t('Regular price', 'Regular price')} </span>
                      {rupees(plan.was)}
                    </s>
                  )}
                  <strong>{rupees(price)}</strong>
                  {price > 0 && <span>{per}</span>}
                </p>
                <p className="pricing-small">
                  {price === 0
                    ? t('No card needed', 'Card ki zaroorat nahi')
                    : isYearly
                      ? t('Launch price', 'Launch price')
                      : t('Yearly costs less', 'Saal ka plan sasta hai')}
                </p>
                {price === 0 ? (
                  <a className="btn lp-cta" href="#/">{t('Start free', 'Free mein shuru karo')}</a>
                ) : (
                  <a className="btn btn-primary lp-cta" href={joinLink(plan.id, `${rupees(price)} ${isYearly ? 'a year' : 'a month'}`)}>
                    {plan.id === 'Pro' ? t('Request Pro', 'Pro ke liye request karo') : t('Join Plus', 'Plus join karo')}
                  </a>
                )}
                <ul>
                  {plan.has.map((line) => (
                    <li key={line}>
                      <Check size={18} aria-hidden="true" />
                      {line}
                    </li>
                  ))}
                </ul>
                {plan.note && <p className="pricing-small">{plan.note}</p>}
              </section>
            );
          })}
        </div>

        <p className="pricing-foot">
          {t('Plus and Pro are opening soon. You pay nothing now: the button writes us an email, and we reply when your plan is ready.', 'Plus aur Pro jaldi khulenge. Abhi kuch pay nahi karna: button se humein email jaata hai, aur plan ready hone par hum jawab denge.')}{' '}
          <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
        </p>
      </main>
    </div>
  );
}
