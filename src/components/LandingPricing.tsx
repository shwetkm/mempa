import { useRegion } from '../lib/region';
import { useState, type ReactNode } from 'react';
import { Check, Clock3 } from 'lucide-react';
import { CONTACT_EMAIL, joinLink } from '../lib/plan';
import { useT } from '../lib/uiText';

/** Launch prices. `was` is the regular price in India; the US has no earlier price to strike out. */
const PRICES = {
  in: { plus: { month: 99, monthWas: 149, year: 999, yearWas: 1499 }, pro: { month: 249, monthWas: 399, year: 2500, yearWas: 3999 } },
  us: { plus: { month: 5, monthWas: 0, year: 39, yearWas: 0 }, pro: null },
};

/** Nothing is sold here yet: the paid buttons write an email. */
export function LandingPricing({ startButton }: { startButton: ReactNode }) {
  const t = useT();
  const region = useRegion();
  const isUs = region === 'us';
  const [isYearly, setIsYearly] = useState(true);
  const prices = PRICES[region];
  const money = (n: number) => (isUs ? `$${Number.isInteger(n) ? n : n.toFixed(2)}` : `₹${n.toLocaleString('en-IN')}`);

  const plans = [
    {
      id: 'Free',
      soon: t('Coming soon: app and email reminders', 'Jaldi: app aur email reminders'),
      promise: t('Keeps you focused', 'Dhyan banaye rakhta hai'),
      month: 0,
      monthWas: 0,
      year: 0,
      yearWas: 0,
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
      ...prices.plus,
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
      ...(prices.pro || { month: null, monthWas: 0, year: null, yearWas: 0 }),
      has: [
        t('Everything in Plus, with higher limits', 'Plus ka sab kuch, zyada limit ke saath'),
        isUs ? t('Real phone calls, once we can offer them in the US', 'Asli phone calls, jab US mein shuru honge') : t('20 real phone calls a month, timed to your plan', 'Mahine mein 20 asli phone calls, plan ke time par'),
        isUs ? t('Whole pages read aloud in Mempa’s natural voice', 'Poore page Mempa ki natural awaaz mein') : t('Whole pages read aloud in Mempa’s natural voice, in 11 languages', 'Poore page Mempa ki natural awaaz mein, 11 bhashaon mein'),
      ],
    },
  ];

  return (
    <section className="lp-pricing" id="pricing" aria-labelledby="lp-pricing-title">
      <div className="lp-pricing-top">
        <div>
          <h2 id="lp-pricing-title">{t('Start free. Pay when you want company.', 'Free mein shuru karo. Saath chahiye, tab pay karo.')}</h2>
          <p>{isUs ? t('Free plans around your habits. Plus understands you and reads with you.', 'Free aapki aadaton par plan banata hai. Plus aapko samajhta hai aur saath padhta hai.') : t('Free plans around your habits. Plus understands you. Pro calls you at the right time.', 'Free aapki aadaton par plan banata hai. Plus aapko samajhta hai. Pro sahi time par phone karta hai.')}</p>
        </div>
        <div className="lp-switch" role="group" aria-label={t('Billing', 'Billing')}>
          <button type="button" aria-pressed={isYearly} onClick={() => setIsYearly(true)}>{t('Yearly', 'Saal ka')}</button>
          <button type="button" aria-pressed={!isYearly} onClick={() => setIsYearly(false)}>{t('Monthly', 'Mahine ka')}</button>
        </div>
      </div>

      <div className="lp-plans">
        {plans.map((plan) => {
          const price = isYearly ? plan.year : plan.month;
          const was = isYearly ? plan.yearWas : plan.monthWas;
          const perMonth = money(isUs ? (plan.year || 0) / 12 : Math.round((plan.year || 0) / 12));
          return (
            <article key={plan.id} data-plan={plan.id} aria-labelledby={`plan-${plan.id}`}>
              <div>
                <h3 id={`plan-${plan.id}`}>{plan.id}</h3>
                <p>{plan.promise}</p>
              </div>
              <div>
                <p className="lp-price">
                  {was > 0 && (
                    <s>
                      <span className="sr-only">{t('Regular price', 'Regular price')} </span>
                      {money(was)}
                    </s>
                  )}
                  <strong>{price === null ? t('Coming later', 'Baad mein') : money(price)}</strong>
                  {price !== null && price > 0 && <span>{isYearly ? t('a year', 'saal ka') : t('a month', 'mahine ka')}</span>}
                </p>
                <p>
                  {price === null
                    ? t('Price to be announced', 'Price baad mein batayenge')
                    : price === 0
                    ? t('No card needed', 'Card ki zaroorat nahi')
                    : isYearly
                      ? t(`Launch price, about ${perMonth} a month`, `Launch price, lagbhag ${perMonth} mahina`)
                      : was > 0
                        ? t(`Launch price, or ${money(plan.year || 0)} a year`, `Launch price, ya saal ka ${money(plan.year || 0)}`)
                        : t(`${money(plan.year || 0)} if you pay yearly`, `Saal ka lo toh ${money(plan.year || 0)}`)}
                </p>
              </div>
              {price === 0 ? (
                startButton
              ) : (
                <a className="btn btn-primary lp-cta" href={joinLink(plan.id, price === null ? undefined : `${money(price)} ${isYearly ? 'a year' : 'a month'}`)}>
                  {price === null ? t('Tell me when it opens', 'Khule toh batana') : plan.id === 'Pro' ? t('Request an invite', 'Invite maango') : t('Join Plus', 'Plus join karo')}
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
        {isUs ? t('Plus opens soon. You pay nothing now. The button writes us an email, and we reply when your plan is ready. Sales tax may be added.', 'Plus jaldi khulega. Abhi kuch pay nahi karna. Button se humein email jaata hai, aur plan ready hone par hum jawab denge. Sales tax alag lag sakta hai.') : t('Plus and Pro open soon, with Pro by invitation while we test phone calls. You pay nothing now. The button writes us an email, and we reply when your plan is ready.', 'Plus aur Pro jaldi khulenge. Phone calls test ho rahe hain, isliye Pro abhi invitation se. Abhi kuch pay nahi karna. Button se humein email jaata hai, aur plan ready hone par hum jawab denge.')}{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </section>
  );
}
