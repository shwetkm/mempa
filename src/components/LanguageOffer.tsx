import { useRegion } from '../lib/region';
import { useEffect, useState } from 'react';
import { LANGUAGES, type Lang } from '../lib/languages';
import { fetchConnection } from '../lib/googleAuth';
import { markLangSettled, needsLangOffer, setUiLang, useUiLang } from '../lib/uiText';

/** Asked in the language itself: whoever wants it can read it. */
const ASK: Record<Exclude<Lang, 'en'>, string> = {
  hi: 'Mempa को हिन्दी में देखें?',
  bn: 'Mempa বাংলায় দেখবেন?',
  gu: 'Mempa ગુજરાતીમાં જોવું છે?',
  kn: 'Mempa ಅನ್ನು ಕನ್ನಡದಲ್ಲಿ ನೋಡಬೇಕೇ?',
  ml: 'Mempa മലയാളത്തിൽ കാണണോ?',
  mr: 'Mempa मराठीत पाहायचे आहे का?',
  od: 'Mempa ଓଡ଼ିଆରେ ଦେଖିବେ କି?',
  pa: 'Mempa ਪੰਜਾਬੀ ਵਿੱਚ ਵੇਖਣਾ ਹੈ?',
  ta: 'Mempa-வைத் தமிழில் பார்க்கலாமா?',
  te: 'Mempa ని తెలుగులో చూడాలా?',
};

/** English stays until they say yes. One answer, either way, and it does not ask again. */
export function LanguageOffer() {
  const uiLang = useUiLang();
  const region = useRegion();
  const [offer, setOffer] = useState<Exclude<Lang, 'en'> | null>(null);

  useEffect(() => {
    if (!needsLangOffer()) return;
    let isLive = true;
    void fetchConnection().then(({ lang }) => {
      if (isLive && lang && lang in ASK) setOffer(lang as Exclude<Lang, 'en'>);
    });
    return () => {
      isLive = false;
    };
  }, []);

  const language = LANGUAGES.find((l) => l.lang === offer);
  if (!offer || !language || uiLang !== 'en' || region === 'us') return null;
  return (
    <section className="lang-offer" aria-label="Language">
      <p>
        <b lang={offer === 'od' ? 'or' : offer}>{ASK[offer]}</b>
        <span>Mempa speaks {language.english} too.</span>
      </p>
      <div>
        <button type="button" className="btn btn-primary" lang={offer === 'od' ? 'or' : offer} onClick={() => void setUiLang(offer)}>
          {language.native}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            markLangSettled();
            setOffer(null);
          }}
        >
          Keep English
        </button>
      </div>
    </section>
  );
}
