import { useSyncExternalStore } from 'react';
import { LANGUAGES, type Lang } from './languages';
import { loadTranslations, translate } from './translate';

/** The language of the screens. Hinglish is Hindi in English letters, the way many people type. */
export type UiLang = Lang | 'hinglish';

const KEY = 'mempa_ui_lang_v1';
const listeners = new Set<() => void>();
let current: UiLang | null = null;

const isUiLang = (value: string | null): value is UiLang =>
  value === 'hinglish' || LANGUAGES.some((l) => l.lang === value);

function read(): UiLang {
  if (current) return current;
  try {
    const saved = window.localStorage.getItem(KEY);
    current = isUiLang(saved) ? saved : 'en';
  } catch {
    current = 'en';
  }
  return current;
}

export const voiceLangOf = (ui: UiLang): Lang => (ui === 'hinglish' ? 'hi' : ui);

/** Before the first paint, so the page does not flash English first. */
export async function prepareUiLang() {
  const lang = read();
  document.documentElement.lang = lang === 'hinglish' ? 'hi-Latn' : lang === 'od' ? 'or' : lang;
  if (lang !== 'hinglish') await loadTranslations(lang);
}

export async function setUiLang(lang: UiLang) {
  if (lang !== 'hinglish') await loadTranslations(lang);
  current = lang;
  try {
    window.localStorage.setItem(KEY, lang);
  } catch {
    // Private mode: the choice simply lasts for this visit.
  }
  document.documentElement.lang = lang === 'hinglish' ? 'hi-Latn' : lang === 'od' ? 'or' : lang;
  listeners.forEach((l) => l());
}

export function useUiLang(): UiLang {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => 'en' as UiLang,
  );
}

/**
 * Usage: const t = useT(); t('Read now', 'Abhi padho')
 * The other languages are looked up by the English text in src/data/i18n.
 * After changing a line, run `npm run translate` to fill in the missing ones.
 */
export function useT() {
  const lang = useUiLang();
  return (en: string, hinglish: string) =>
    lang === 'en' ? en : lang === 'hinglish' ? hinglish : translate(en, lang);
}
