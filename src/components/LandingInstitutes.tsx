import { CONTACT_EMAIL, pilotLink } from '../lib/plan';
import { useRegion } from '../lib/region';
import { useT } from '../lib/uiText';

/** For coaching centres and edtech companies. It says what is missing too, because nothing here is built for groups yet. */
export function LandingInstitutes() {
  const t = useT();
  const isUs = useRegion() === 'us';

  const partners = [
    {
      id: 'coaching',
      name: isUs ? t('Test prep centers', 'Test prep centers') : t('Coaching centres', 'Coaching centres'),
      promise: t('Help students get through the material you already give them.', 'Jo material aap dete ho, students use poora padhein.'),
      has: [
        t('Students add your notes and PDFs, and read a part each day', 'Students aapke notes aur PDF daalte hain, aur roz thoda padhte hain'),
        t('After reading, Mempa asks what they remember and checks it against your text', 'Padhne ke baad Mempa poochhti hai kya yaad raha, aur aapke text se milati hai'),
        isUs
          ? t('Doubts are answered from the page, at any hour', 'Doubts ke jawab page se, kisi bhi waqt')
          : t('Doubts are answered from the page, in English, Hinglish or 10 Indian languages', 'Doubts ke jawab page se, English, Hinglish ya 10 Indian bhashaon mein'),
      ],
      action: t('Plan a pilot with one batch', 'Ek batch ke saath pilot karo'),
      link: pilotLink('coaching centre', 'Exams we teach:\nStudents in the first batch:\nLanguages they study in:'),
    },
    {
      id: 'edtech',
      name: t('Edtech companies', 'Edtech companies'),
      promise: t('Add a study companion to the lessons and notes you publish.', 'Apne lessons aur notes ke saath ek study companion jodo.'),
      has: [
        t('Spoken answers, checked against the source text', 'Bol kar diye jawab, source text se check kiye hue'),
        t('Distraction detection that runs on the student’s own device', 'Distraction detection jo student ke apne device par chalti hai'),
        t('Revision dates based on how well each idea was remembered', 'Revision ki date, kitna yaad raha uske hisaab se'),
      ],
      action: t('Talk about working together', 'Saath kaam karne ki baat karo'),
      link: pilotLink('edtech company', 'What we publish:\nWhat we would like Mempa to do:\nHow many students use it:'),
    },
  ];

  return (
    <section className="lp-institutes" id="institutes" aria-labelledby="lp-institutes">
      <h2 id="lp-institutes">{t('For coaching centres and edtech', 'Coaching centres aur edtech ke liye')}</h2>
      <p className="lp-lead">
        {t('We are looking for the first few coaching centres and edtech companies to try Mempa with their students.', 'Hum pehle kuch coaching centres aur edtech companies dhoondh rahe hain jo apne students ke saath Mempa try karein.')}
      </p>
      <div className="lp-partners">
        {partners.map((p) => (
          <article key={p.id} aria-labelledby={`partner-${p.id}`}>
            <h3 id={`partner-${p.id}`}>{p.name}</h3>
            <p>{p.promise}</p>
            <ul>
              {p.has.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <a className="btn btn-primary lp-cta" href={p.link}>{p.action}</a>
          </article>
        ))}
      </div>
      <p className="lp-partners-foot">
        {t(
          'Not built yet: batch reports, a teacher login and an API. Tell us which one you need first. The buttons write us an email.',
          'Abhi nahi bana: batch reports, teacher login aur API. Batao pehle kya chahiye. Buttons se humein email jaata hai.',
        )}{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </section>
  );
}
