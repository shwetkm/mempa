import { useState, type ReactNode } from 'react';
import { Check, Clock3 } from 'lucide-react';
import { CONTACT_EMAIL, joinLink } from '../lib/plan';
import { useT } from '../lib/uiText';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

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
        t('A four-week plan that adjusts to you', 'Chaar hafte ka plan jo aapke hisaab se badalta hai'),
        t('Calendar reminders for up to 3 reading times a day', 'Din mein 3 reading times tak calendar reminders'),
        t('Read aloud in your device’s voice', 'Device ki awaaz mein sunna'),
        t('Your first few talks with Mempa', 'Mempa se pehli kuch baatein'),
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
        t('Change your plan by talking', 'Bol kar plan badlo'),
        t('Matches your books to your goals by meaning', 'Matlab samajh kar books ko goals se jodna'),
        t('Learns how you like things explained', 'Kaise samjhana pasand hai, yeh seekhna'),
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
        t('20 real phone calls a month, timed to your plan', 'Mahine mein 20 asli phone calls, plan ke time par'),
        t('Whole pages read aloud in Mempa’s natural voice, in 11 languages', 'Poore page Mempa ki natural awaaz mein, 11 bhashaon mein'),
      ],
    },
  ];

  return (
    <section className="lp-pricing" id="pricing" aria-labelledby="lp-pricing-title">
      <div className="lp-pricing-top">
        <div>
          <h2 id="lp-pricing-title">{t('Start free. Pay when you want company.', 'Free mein shuru karo. Saath chahiye, tab pay karo.')}</h2>
          <p>{t('Free plans around your habits. Plus understands you. Pro calls you at the right time.', 'Free aapki aadaton par plan banata hai. Plus aapko samajhta hai. Pro sahi time par phone karta hai.')}</p>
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
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </section>
  );
}
