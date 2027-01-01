import type { LandingCopy } from '../data/landingCopy';
import { CONTACT_EMAIL } from '../lib/plan';
import { useT } from '../lib/uiText';

/** For those who bring a whole class or course. It says what is missing too, because nothing is built for groups yet. */
export function LandingPilot({ pilot }: { pilot: LandingCopy['pilot'] }) {
  const t = useT();
  return (
    <section className="lp-pilot" id="pilot" aria-labelledby="lp-pilot">
      <h2 id="lp-pilot">{pilot.title}</h2>
      <p className="lp-lead">{pilot.lead}</p>
      <div className="lp-partners">
        {pilot.cards.map((card) => (
          <article key={card.name}>
            <h3>{card.name}</h3>
            <ul>
              {card.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <p className="lp-partners-foot">{pilot.missing}</p>
      <div className="lp-actions">
        <a className="btn btn-primary lp-cta" href={pilot.link}>{pilot.action}</a>
        <span className="lp-note">
          {t('This writes us an email:', 'Isse humein email jaata hai:')} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </span>
      </div>
    </section>
  );
}
