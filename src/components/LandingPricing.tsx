import { useState, type ReactNode } from 'react';
import { Check, Clock3 } from 'lucide-react';
import { useT } from '../lib/uiText';

const EMAIL = 'mempa.online@gmail.com';
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const joinLink = (plan: string, price: string) =>
  `mailto:${EMAIL}?subject=${encodeURIComponent(`Join Mempa ${plan}`)}&body=${encodeURIComponent(`I would like to join Mempa ${plan} (${price}). Please tell me when it opens.`)}`;

/** Nothing is sold here yet: the paid buttons write an email. */
export function LandingPricing({ startButton }: { startButton: ReactNode }) {
  const t = useT();
  const [isYearly, setIsYearly] = useState(true);

  const plans = [
    {
      id: 'Free',
      soon: t('Coming soon: app and email reminders', 'Jaldi: app aur email reminders'),
      promise: t('Keeps you focused', 'Dhyan banaye rakhta hai'),
      month: 0,
      year: 0,
      was: 0,
      has: [
        t('Your library, reader, highlights and notes', 'Library, reader, highlights aur notes'),
        t('Distraction detection, with or without your camera', 'Distraction detection, camera ke saath ya bina'),
        t('Reading plan and focus timer', 'Reading plan aur focus timer'),
        t('Calendar reminders for up to 3 reading times a day', 'Din mein 3 reading times tak calendar reminders'),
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
        t('Natural voices in 10 Indian languages', '10 Indian bhashaon mein natural awaaz'),
      ],
    },
  ];

  return (
    <section className="lp-pricing" id="pricing" aria-labelledby="lp-pricing-title">
      <div className="lp-pricing-top">
        <div>
          <h2 id="lp-pricing-title">{t('Start free. Pay when you want company.', 'Free mein shuru karo. Saath chahiye, tab pay karo.')}</h2>
          <p>{t('Free keeps you focused. Plus reads with you. Pro phones you.', 'Free dhyan banaye rakhta hai. Plus saath padhta hai. Pro phone karta hai.')}</p>
        </div>
        <div className="lp-switch" role="group" aria-label={t('Billing', 'Billing')}>
          <button type="button" aria-pressed={isYearly} onClick={() => setIsYearly(true)}>{t('Yearly', 'Saal ka')}</button>
          <button type="button" aria-pressed={!isYearly} onClick={() => setIsYearly(false)}>{t('Monthly', 'Mahine ka')}</button>
        </div>
      </div>

      <div className="lp-plans">
        {plans.map((plan) => {
          const price = isYearly ? plan.year : plan.month;
          const perMonth = rupees(Math.round(plan.year / 12));
          return (
            <article key={plan.id} data-plan={plan.id} aria-labelledby={`plan-${plan.id}`}>
              <div>
                <h3 id={`plan-${plan.id}`}>{plan.id}</h3>
                <p>{plan.promise}</p>
              </div>
              <div>
                <p className="lp-price">
                  <strong>{rupees(price)}</strong>
                  {price > 0 && <span>{isYearly ? t('a year', 'saal ka') : t('a month', 'mahine ka')}</span>}
                  {isYearly && plan.was > 0 && (
                    <s>
                      <span className="sr-only">{t('Regular price', 'Regular price')} </span>
                      {rupees(plan.was)}
                    </s>
                  )}
                </p>
                <p>
                  {price === 0
                    ? t('No card needed', 'Card ki zaroorat nahi')
                    : isYearly
                      ? t(`Launch price, about ${perMonth} a month`, `Launch price, lagbhag ${perMonth} mahina`)
                      : t(`${rupees(plan.year)} if you pay yearly`, `Saal ka lo toh ${rupees(plan.year)}`)}
                </p>
              </div>
              {price === 0 ? (
                startButton
              ) : (
                <a className="btn btn-primary lp-cta" href={joinLink(plan.id, `${rupees(price)} ${isYearly ? 'a year' : 'a month'}`)}>
                  {plan.id === 'Pro' ? t('Request an invite', 'Invite maango') : t('Join Plus', 'Plus join karo')}
                </a>
              )}
              <ul>
                {plan.has.map((line) => (
                  <li key={line}>
                    <Check size={18} aria-hidden="true" />
                    {line}
                  </li>
                ))}
                {plan.soon && (
                  <li data-soon="true">
                    <Clock3 size={18} aria-hidden="true" />
                    {plan.soon}
                  </li>
                )}
              </ul>
            </article>
          );
        })}
      </div>

      <p className="lp-pricing-foot">
        {t('Plus and Pro open soon, with Pro by invitation while we test phone calls. You pay nothing now. The button writes us an email, and we reply when your plan is ready.', 'Plus aur Pro jaldi khulenge. Phone calls test ho rahe hain, isliye Pro abhi invitation se. Abhi kuch pay nahi karna. Button se humein email jaata hai, aur plan ready hone par hum jawab denge.')}{' '}
        <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
      </p>
    </section>
  );
}
