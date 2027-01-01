import { useRegion } from '../lib/region';
import { joinLink, usePlanUse } from '../lib/plan';
import { useT } from '../lib/uiText';

/** In Settings: which plan this is, how much of it is left, and the next one up. */
export function PlanBox() {
  const t = useT();
  const region = useRegion();
  const use = usePlanUse();
  if (!use) return null;
  const left = 100 - use.usedPct;
  return (
    <section className="plan-box" aria-labelledby="plan-box">
      <h2 id="plan-box">{use.plan === 'pro' ? t('Your plan: Pro', 'Aapka plan: Pro') : use.plan === 'plus' ? t('Your plan: Plus', 'Aapka plan: Plus') : t('Your plan: Free', 'Aapka plan: Free')}</h2>
      <progress max={100} value={left} aria-labelledby="plan-box-left" />
      <p id="plan-box-left">
        {use.plan === 'free'
          ? left > 0
            ? t(`${left}% of your free talks with Mempa are left. They do not refill.`, `Mempa se free baatcheet ka ${left}% bacha hai. Yeh dobara nahi bharta.`)
            : t('Your free talks are used up. Reading, your plan and distraction detection stay free.', 'Free baatcheet khatam ho gayi. Padhna, plan aur distraction detection free rahenge.')
          : t(`${left}% of this month’s talks are left. They refill on the 1st.`, `Is mahine ki baatcheet ka ${left}% bacha hai. 1 tareekh ko phir bhar jaayega.`)}
      </p>
      {use.calls && <p>{t(`${`${use.calls.used}/${use.calls.of}`} phone calls used this month.`, `Is mahine ${`${use.calls.used}/${use.calls.of}`} phone calls use hue.`)}</p>}
      {use.plan === 'free' && (
        <a className="btn btn-primary" href={joinLink('Plus')}>
          {t('Join Plus', 'Plus join karo')}
        </a>
      )}
      {use.plan === 'plus' && region === 'in' && (
        <a className="btn" href={joinLink('Pro')}>
          {t('Request an invite to Pro', 'Pro ka invite maango')}
        </a>
      )}
    </section>
  );
}
