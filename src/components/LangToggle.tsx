import { Languages } from 'lucide-react';
import { LANGUAGES } from '../lib/languages';
import { setUiLang, useUiLang, type UiLang } from '../lib/uiText';

export function LangToggle() {
  const lang = useUiLang();
  return (
    <label className="lang-pick">
      <Languages size={16} aria-hidden="true" />
      <select aria-label="Language" value={lang} onChange={(e) => void setUiLang(e.target.value as UiLang)}>
        <option value="en">English</option>
        <option value="hinglish">Hinglish</option>
        {LANGUAGES.filter((l) => l.lang !== 'en').map((l) => (
          <option key={l.lang} value={l.lang}>
            {l.native}
          </option>
        ))}
      </select>
    </label>
  );
}
