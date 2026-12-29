import type { SupportedLanguageCode } from '../types/mempa';

// "।" (U+0964) sits in the Hindi block but also ends Bengali, Punjabi and Odia sentences, so it is left out.

/** Short codes for the languages Mempa can speak. Sarvam uses the same codes with "-IN". */
export type Lang = 'en' | 'hi' | 'bn' | 'gu' | 'kn' | 'ml' | 'mr' | 'od' | 'pa' | 'ta' | 'te';

export const LANGUAGES: Array<{ lang: Lang; code: SupportedLanguageCode; english: string; native: string; script: RegExp }> = [
  { lang: 'en', code: 'en-IN', english: 'English', native: 'English', script: /[A-Za-z]/ },
  { lang: 'hi', code: 'hi-IN', english: 'Hindi', native: 'हिन्दी', script: /[\u0900-\u0963\u0966-\u097F]/ },
  { lang: 'bn', code: 'bn-IN', english: 'Bengali', native: 'বাংলা', script: /[\u0980-\u09FF]/ },
  { lang: 'gu', code: 'gu-IN', english: 'Gujarati', native: 'ગુજરાતી', script: /[\u0A80-\u0AFF]/ },
  { lang: 'kn', code: 'kn-IN', english: 'Kannada', native: 'ಕನ್ನಡ', script: /[\u0C80-\u0CFF]/ },
  { lang: 'ml', code: 'ml-IN', english: 'Malayalam', native: 'മലയാളം', script: /[\u0D00-\u0D7F]/ },
  { lang: 'mr', code: 'mr-IN', english: 'Marathi', native: 'मराठी', script: /[\u0900-\u0963\u0966-\u097F]/ },
  { lang: 'od', code: 'od-IN', english: 'Odia', native: 'ଓଡ଼ିଆ', script: /[\u0B00-\u0B7F]/ },
  { lang: 'pa', code: 'pa-IN', english: 'Punjabi', native: 'ਪੰਜਾਬੀ', script: /[\u0A00-\u0A7F]/ },
  { lang: 'ta', code: 'ta-IN', english: 'Tamil', native: 'தமிழ்', script: /[\u0B80-\u0BFF]/ },
  { lang: 'te', code: 'te-IN', english: 'Telugu', native: 'తెలుగు', script: /[\u0C00-\u0C7F]/ },
];

export const LANGUAGE_CHOICES = LANGUAGES.map(({ code, english, native }) => ({
  code,
  label: code === 'en-IN' ? english : `${english} (${native})`,
}));

export const toLang = (code?: string | null): Lang =>
  LANGUAGES.find((l) => l.code === code || l.lang === code)?.lang || 'en';
export const toCode = (lang: Lang) => LANGUAGES.find((l) => l.lang === lang)!.code;

/** Mempa's own voice, the same person in English, Hindi and Hinglish. */
export const MEMPA_VOICE = 'simran_enhi_companion';
export const VOICE_CHOICES = [
  { id: MEMPA_VOICE, label: 'Simran (Mempa)' },
  { id: 'ishita_enhi_companion', label: 'Ishita' },
  { id: 'shubh_enhi_companion', label: 'Shubh' },
];
/** Older saved voices could speak only one language, so the voice changed whenever the language did. */
export const voiceChoice = (saved?: string | null) => VOICE_CHOICES.find((v) => v.id === saved)?.id || MEMPA_VOICE;

const countWords = (text: string, script: RegExp) => text.split(/\s+/).filter((word) => script.test(word)).length;

/** Which language a line is mostly written in; null for English letters. One Hindi title does not make a sentence Hindi. */
export function langOfText(text: string, current: Lang): Lang | null {
  const counts = LANGUAGES.filter((l) => l.lang !== 'en' && l.lang !== (current === 'mr' ? 'hi' : 'mr'))
    .map((l) => ({ lang: l.lang, count: countWords(text, l.script) }))
    .sort((a, b) => b.count - a.count);
  return counts[0].count > 0 && counts[0].count * 2 >= countWords(text, /[A-Za-z]/) ? counts[0].lang : null;
}
