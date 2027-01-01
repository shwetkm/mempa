import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import type { ReaderTheme } from '../types/mempa';
import { useT } from '../lib/uiText';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

const SIZES = { S: 1, M: 1.12, L: 1.3, XL: 1.5 };

/** A page visitors can really change, because a calm reader is easier to feel than to describe. */
export function LandingReader({ isCourse }: { isCourse: boolean }) {
  const t = useT();
  const [theme, setTheme] = useState<ReaderTheme>('paper');
  const [size, setSize] = useState<keyof typeof SIZES>('M');
  const [isAsked, setIsAsked] = useState(false);

  const themes: [ReaderTheme, string][] = [
    ['paper', t('Paper', 'Paper')],
    ['sepia', t('Sepia', 'Sepia')],
    ['night', t('Night', 'Night')],
  ];
  const points = [
    [t('Only the page', 'Sirf page'), t('Go full screen and everything else disappears. No feed, no ads.', 'Full screen karo, baaki sab gayab. Na feed, na ads.')],
    [t('Your place is kept', 'Page yaad rehta hai'), t('Your book opens where you stopped. PDFs, articles and paper books sit on one shelf.', 'Book wahin khulti hai jahan chhodi thi. PDF, article aur paper book, sab ek shelf par.')],
    [t('Eyes tired? Listen', 'Aankhein thak gayi? Suno'), t('Mempa reads the page aloud, in your language if you like.', 'Mempa page padh kar sunati hai, chaho toh aapki bhasha mein.')],
    [t('Mark it by voice', 'Bol kar mark karo'), t('Say “highlight this line” or “add a note”, and Mempa does it. Both stay with the book.', '“Yeh line highlight karo” ya “note likho” bolo, Mempa kar deti hai. Dono book ke saath rehte hain.')],
  ];

  return (
    <section className="lp-reader" aria-labelledby="lp-reader">
      <h2 id="lp-reader">{t('A quiet place to study', 'Padhne ki ek shaant jagah')}</h2>
      <p className="lp-lead">
        {t('This is how a page feels in Mempa. Change it until it suits your eyes.', 'Mempa mein page aisa dikhta hai. Apni aankhon ke hisaab se badal kar dekho.')}
      </p>
      <div className="lp-reader-body">
        <div className="lp-page" data-page-theme={theme}>
          <div className="lp-page-bar">
            <div role="group" aria-label={t('Page colour', 'Page ka rang')}>
              {themes.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}>
                  <i data-swatch={id} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
            <div role="group" aria-label={t('Text size', 'Text ka size')}>
              {(Object.keys(SIZES) as (keyof typeof SIZES)[]).map((s) => (
                <button key={s} type="button" aria-pressed={size === s} onClick={() => setSize(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="lp-page-text" style={{ fontSize: `${SIZES[size]}rem` }}>
            <p>
              {isCourse
                ? t('Nobody finishes a course in one evening. They finish a page, and then they come back.', 'Koi bhi ek shaam mein course poora nahi karta. Ek page poora karta hai, aur phir wapas aata hai.')
                : t('Nobody finishes a syllabus in one evening. They finish a page, and then they come back.', 'Koi bhi ek shaam mein syllabus poora nahi karta. Ek page poora karta hai, aur phir wapas aata hai.')}{' '}
              <button type="button" className="lp-page-line" aria-expanded={isAsked} onClick={() => setIsAsked((v) => !v)}>
                {t('Coming back is the skill.', 'Wapas aana hi asli hunar hai.')}
              </button>{' '}
              {t('The pages take care of themselves.', 'Pages apne aap poore hote jaate hain.')}
            </p>
          </div>
          <div className="lp-page-foot" aria-live="polite">
            {isAsked ? (
              <p>
                <MempaBookmarkLogo size={22} />
                <span>{t('It means the habit matters more than speed. Ten minutes daily beats one long Sunday.', 'Matlab speed se zyada aadat zaroori hai. Roz ke das minute, ek lambe Sunday se behtar hain.')}</span>
              </p>
            ) : (
              <button type="button" onClick={() => setIsAsked(true)}>
                <MessageCircle size={16} aria-hidden="true" /> {t('What does the marked line mean?', 'Mark ki hui line ka matlab kya hai?')}
              </button>
            )}
          </div>
        </div>
        <dl>
          {points.map(([title, body]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
