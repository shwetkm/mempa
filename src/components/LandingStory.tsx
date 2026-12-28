import type { ReactNode } from 'react';
import { Check, Mic, Pause, Phone, PhoneOff, Video } from 'lucide-react';
import { useT } from '../lib/uiText';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

/** What the camera sees, drawn rather than photographed: someone with a book, or just their chair. */
function CameraView({ isHere }: { isHere: boolean }) {
  return (
    <svg viewBox="0 0 200 130" className="story-camera-view">
      <rect width="200" height="130" fill="#d9cfb8" />
      <rect x="138" y="14" width="42" height="50" rx="3" fill="#f3ecd9" />
      <path d="M159 14v50M138 39h42" stroke="#d9cfb8" strokeWidth="3" />
      <path d="M58 130V62q0-14 14-14h56q14 0 14 14v68z" fill="#a4573d" />
      {isHere && (
        <>
          <path d="M52 130q2-42 48-42t48 42z" fill="#0b3b27" />
          <rect x="91" y="72" width="18" height="22" rx="8" fill="#a8724f" />
          <ellipse cx="100" cy="58" rx="20" ry="23" fill="#bd8560" />
          <path d="M78 58q-3-30 22-30t22 30q-5-14-14-17-15 6-30 17z" fill="#231a15" />
          <path d="M91 60q3 2 6 0M103 60q3 2 6 0" stroke="#231a15" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M96 70q4 3 8 0" stroke="#7c4a30" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M100 104q-16-8-34-4v26q18-3 34 4 16-7 34-4v-26q-18-4-34 4z" fill="#fcf9f4" />
          <path d="M100 104v26M73 108q10-1 19 3M73 115q10-1 19 3M127 108q-10-1-19 3M127 115q-10-1-19 3" stroke="#b9b09c" strokeWidth="1.6" fill="none" />
        </>
      )}
    </svg>
  );
}

function Scene({ name, when, title, body, children }: { name: string; when: string; title: string; body: ReactNode; children: ReactNode }) {
  return (
    <li className="story-scene" data-scene={name}>
      <div className="story-stage">{children}</div>
      <div className="story-text">
        <p className="story-when">{when}</p>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
    </li>
  );
}

/** One evening, scene by scene, using the sample book so a visitor can try exactly this. */
export function LandingStory() {
  const t = useT();
  const say = (who: 'you' | 'mempa', text: string) => (
    <p className="story-line" data-role={who}>
      <span className="sr-only">{who === 'you' ? t('You', 'Aap') : 'Mempa'}: </span>
      {text}
    </p>
  );
  return (
    <section className="lp-story" aria-labelledby="lp-how">
      <h2 id="lp-how">{t('What happens at your reading time', 'Padhne ke time kya hota hai')}</h2>
      <ol>
        <Scene
          name="call"
          when={t('9:00 PM', 'Raat 9:00')}
          title={t('Your phone rings at the time you chose', 'Aapke chune time par phone bajta hai')}
          body={t('A real call, so it is hard to put off. Mempa names your book and page and asks if you are ready. Say yes, later, or not today. It takes under a minute.', 'Asli call, isliye taalna mushkil. Mempa book aur page bata kar poochhti hai, ready ho? Bolo haan, baad mein, ya aaj nahi. Ek minute bhi nahi lagta.')}
        >
          <div className="story-ring" aria-hidden="true">
            <span className="story-ring-logo">
              <MempaBookmarkLogo size={26} />
            </span>
            <span className="story-ring-name">
              <b>{t('Mempa is calling', 'Mempa ka call')}</b>
              <span>{t('Your page is waiting. Shall we read for 8 minutes?', 'Aapka page wait kar raha hai. 8 minute padhein?')}</span>
            </span>
            <span className="story-ring-buttons">
              <i>
                <PhoneOff size={18} />
              </i>
              <i>
                <Phone size={18} />
              </i>
            </span>
          </div>
        </Scene>

        <Scene
          name="read"
          when={t('9:01 PM', 'Raat 9:01')}
          title={t('Open Mempa. It keeps you company', 'Mempa kholo. Woh saath rahegi')}
          body={t('Open the web app, or tap its notification. Your page is ready. Mempa stays with you quietly while you read, and answers when you ask.', 'Web app kholo, ya uske notification par tap karo. Page ready milega. Aap padho, Mempa chupchaap saath rahegi, aur poochho toh jawab degi.')}
        >
          <div className="story-page" aria-hidden="true">
            <span className="story-browser">
              <MempaBookmarkLogo size={16} /> Mempa
            </span>
            <b>{t('The frog in the well', 'Kuen ka mendhak')}</b>
            {[96, 100, 92, 98, 64, 100, 94, 97, 90].map((width, i) => (
              <i key={i} style={{ inlineSize: `${width}%` }} />
            ))}
            <span className="story-pill">
              <MempaBookmarkLogo size={18} />
              {t('7:42 left', '7:42 baaki')}
              <em>
                <Mic size={14} /> {t('Ask', 'Poochho')}
              </em>
            </span>
          </div>
        </Scene>

        <Scene
          name="camera"
          when={t('9:05 PM', 'Raat 9:05')}
          title={t('You get distracted. It waits for you', 'Dhyan bhatka? Woh ruk jaati hai')}
          body={
            <>
              {t(
                'The camera keeps you company while you read. If you pick up your phone, look away or leave for 5 seconds, Mempa pauses the timer and gently asks you back. You can turn it off any time.',
                'Padhte waqt camera se Mempa saath rehti hai. Jab chaho band kar do. Phone uthao, idhar-udhar dekho ya uth jao, toh 5 second mein Mempa timer rok kar pyaar se wapas bulati hai.',
              )}{' '}
              <strong>
                {t(
                  'The video stays on your device. It is never saved or sent.',
                  'Video aapke device par hi rehta hai. Na save hota hai, na kahin jaata hai.',
                )}
              </strong>
            </>
          }
        >
          <div className="story-cameras" aria-hidden="true">
            <figure>
              <CameraView isHere />
              <figcaption>
                <Video size={15} /> {t('4:10 left', '4:10 baaki')}
              </figcaption>
            </figure>
            <figure data-away="true">
              <CameraView isHere={false} />
              <figcaption>
                <Pause size={15} /> {t('Paused', 'Ruka hua hai')}
              </figcaption>
            </figure>
          </div>
          {say('mempa', t('I have paused the timer. Come back whenever you like.', 'Maine timer rok diya hai. Jab mann ho, aa jaana.'))}
        </Scene>

        <Scene
          name="recall"
          when={t('9:09 PM', 'Raat 9:09')}
          title={t('It asks what you remember', 'Poochhti hai, kya yaad raha')}
          body={t('One question when you finish reading. You answer aloud, and Mempa checks it against the book.', 'Padhne ke baad bas ek sawaal. Aap bol kar jawab do, Mempa book se mila kar batati hai.')}
        >
          {say('mempa', t('That is 8 minutes. A little more, or done for today?', '8 minute ho gaye. Thoda aur, ya aaj ke liye bas?'))}
          {say('you', t('Done for today.', 'Aaj ke liye bas.'))}
          {say('mempa', t('What is one thing you remember?', 'Ek baat batao jo yaad rahi?'))}
          {say('you', t('The frog knew the sea was bigger than his well.', 'Mendhak jaanta tha ki samundar uske kuen se bada hai.'))}
          {say('mempa', t('Not quite. He thought nothing could be bigger than his well.', 'Poora sahi nahi. Usse lagta tha ki uske kuen se bada kuch ho hi nahi sakta.'))}
        </Scene>

        <Scene
          name="next"
          when={t('Next day', 'Agle din')}
          title={t('It asks once more, so it stays', 'Phir poochhti hai, taaki yaad rahe')}
          body={t('What you remember is kept in your own words.', 'Jo yaad raha, woh aapke hi shabdon mein rehta hai.')}
        >
          {say('mempa', t('What did the frog in the well believe?', 'Kuen ka mendhak kya maanta tha?'))}
          {say('you', t('That nothing is bigger than his well.', 'Ki uske kuen se bada kuch nahi hai.'))}
          <p className="story-saved">
            <Check size={16} aria-hidden="true" /> {t('Saved in your own words', 'Aapke shabdon mein save')}
          </p>
        </Scene>
      </ol>
    </section>
  );
}
