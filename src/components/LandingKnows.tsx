import { Clock3, MessageCircle, Target } from 'lucide-react';
import { useT } from '../lib/uiText';

/** What Mempa learns about a reader, shown next to what it does with it. */
export function LandingKnows() {
  const t = useT();
  const facts = [
    {
      icon: <Target size={20} aria-hidden="true" />,
      name: t('Your goals', 'Aapke goals'),
      fact: t('“I want to be better with money.”', '“Paise sambhalna seekhna hai.”'),
      then: t('Your book on saving comes before the other twenty.', 'Baaki bees se pehle, saving wali book aati hai.'),
    },
    {
      icon: <Clock3 size={20} aria-hidden="true" />,
      name: t('How you read', 'Aap kaise padhte ho'),
      fact: t('You finish most sessions in the evening. Late at night, you stop early.', 'Shaam ko aap aksar poora padhte ho. Raat ko jaldi rukte ho.'),
      then: t('Late nights get shorter reading, so you still finish.', 'Raat ko chhota session, taaki phir bhi poora ho.'),
    },
    {
      icon: <MessageCircle size={20} aria-hidden="true" />,
      name: t('How you like things explained', 'Kaise samjhana pasand hai'),
      fact: t('“Keep it simple, with everyday examples.”', '“Simple rakho, rozmarra ke example ke saath.”'),
      then: t('Mempa explains a hard page your way, in your language.', 'Mushkil page Mempa aapke tareeke se, aapki bhasha mein samjhati hai.'),
    },
  ];
  return (
    <section className="lp-knows" aria-labelledby="lp-knows">
      <h2 id="lp-knows">{t('Mempa gets to know you', 'Mempa aapko jaanne lagti hai')}</h2>
      <p className="lp-lead">
        {t('It remembers what you tell it and notices how you read. Then it changes your reading to suit you.', 'Jo aap batao, yaad rakhti hai. Aap kaise padhte ho, dekhti hai. Phir padhai aapke hisaab se badalti hai.')}
      </p>
      <ol>
        <li aria-hidden="true">
          <span>{t('What Mempa knows about you', 'Mempa aapke baare mein kya jaanti hai')}</span>
          <span>{t('What it does for you', 'Isse aapko kya milta hai')}</span>
        </li>
        {facts.map(({ icon, name, fact, then }) => (
          <li key={name}>
            <div>
              <h3>
                {icon} {name}
              </h3>
              <p>{fact}</p>
            </div>
            <p>{then}</p>
          </li>
        ))}
      </ol>
      <p className="lp-knows-foot">
        {t('This is an example. You can see everything Mempa knows about you, and change or delete any of it.', 'Yeh ek example hai. Mempa aapke baare mein jo bhi jaanti hai, sab dekh sakte ho, badal ya hata sakte ho.')}
      </p>
      <div className="lp-plan">
        <div>
          <h3>{t('50 things saved? Mempa plans your week', '50 cheezein save hain? Mempa hafta plan karti hai')}</h3>
          <p>
            {t(
              'It spreads your books and articles over the days ahead, using what it knows about you. Missed a day? The plan moves with you. Or just say, “Move this to Saturday.”',
              'Jo aapke baare mein jaanti hai, usse aapki books aur articles ko aane wale dinon mein baant deti hai. Ek din chhoot gaya? Plan khud badal jaata hai. Ya bas bolo, “Isse Saturday ko kar do.”',
            )}
          </p>
        </div>
        <ol>
          {[
            [t('Today', 'Aaj'), t('Your book on saving', 'Saving wali book'), t('8 minutes', '8 minute')],
            [t('Tomorrow', 'Kal'), t('The article you saved in June', 'June mein save kiya article'), t('Finish it', 'Poora')],
            [t('Saturday', 'Saturday'), t('Your novel', 'Aapka novel'), t('15 minutes', '15 minute')],
          ].map(([day, what, much]) => (
            <li key={day}>
              <b>{day}</b>
              <span>{what}</span>
              <em>{much}</em>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
