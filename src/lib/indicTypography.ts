import type { Book, LanguagePreferences, SupportedLanguageCode } from '../types/mempa';

export type IndicScriptClass =
  | ''
  | 'font-hi'
  | 'font-kn'
  | 'font-ta'
  | 'font-te'
  | 'font-bn'
  | 'font-ml';

export type GreetingLocale = 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'bn' | 'ml';

export const LANG_SHORT_NATIVE: Record<string, string> = {
  'en-IN': 'EN',
  'hi-IN': 'हिन्दी',
  'kn-IN': 'ಕನ್ನಡ',
  'ta-IN': 'தமிழ்',
  'te-IN': 'తెలుగు',
  'bn-IN': 'বাংলা',
  'mr-IN': 'मराठी',
  'ml-IN': 'മലയാളം',
  'gu-IN': 'ગુજરાતી',
  'pa-IN': 'ਪੰਜਾਬੀ',
  'od-IN': 'ଓଡ଼ିଆ',
};

export const GREETING_STRINGS: Record<
  GreetingLocale,
  {
    scriptClass: IndicScriptClass;
    shortLabel: string;
    salutation: string;
    headline: string;
    langCode: SupportedLanguageCode;
  }
> = {
  en: {
    scriptClass: '',
    shortLabel: 'EN',
    salutation: 'Welcome back',
    headline: 'What would you like to explore today?',
    langCode: 'en-IN',
  },
  hi: {
    scriptClass: 'font-hi',
    shortLabel: 'हिन्दी',
    salutation: 'नमस्ते',
    headline: 'आज क्या नया सीखना चाहेंगे?',
    langCode: 'hi-IN',
  },
  kn: {
    scriptClass: 'font-kn',
    shortLabel: 'ಕನ್ನಡ',
    salutation: 'ನಮಸ್ಕಾರ',
    headline: 'ಇಂದು ಏನನ್ನು ಹೊಸದಾಗಿ ಕಲಿಯೋಣ?',
    langCode: 'kn-IN',
  },
  ta: {
    scriptClass: 'font-ta',
    shortLabel: 'தமிழ்',
    salutation: 'வணக்கம்',
    headline: 'இன்று புதிதாக எதைப் பற்றி அறிந்துகொள்வோம்?',
    langCode: 'ta-IN',
  },
  te: {
    scriptClass: 'font-te',
    shortLabel: 'తెలుగు',
    salutation: 'నమస్కారం',
    headline: 'ఈ రోజు కొత్తగా ఏమి తెలుసుకుందాం?',
    langCode: 'te-IN',
  },
  bn: {
    scriptClass: 'font-bn',
    shortLabel: 'বাংলা',
    salutation: 'নমস্কার',
    headline: 'আজ নতুন কী নিয়ে ভাবতে চান?',
    langCode: 'bn-IN',
  },
  ml: {
    scriptClass: 'font-ml',
    shortLabel: 'മലയാളം',
    salutation: 'നമസ്കാരം',
    headline: 'ഇന്ന് പുതിയതായി എന്താണ് വായിക്കേണ്ടത്?',
    langCode: 'en-IN',
  },
};

/**
 * Auto-detects Indic Unicode blocks so every passage, note, or knowledge card
 * receives its proper Noto Sans script family and generous 1.65-1.75 line height.
 */
export function detectIndicScriptClass(text?: string | null): IndicScriptClass {
  const raw = String(text || '');
  if (!raw) return '';
  if (/[\u0C80-\u0CFF]/.test(raw)) return 'font-kn';
  if (/[\u0900-\u0963\u0966-\u097F]/.test(raw)) return 'font-hi';
  if (/[\u0B80-\u0BFF]/.test(raw)) return 'font-ta';
  if (/[\u0C00-\u0C7F]/.test(raw)) return 'font-te';
  if (/[\u0980-\u09FF]/.test(raw)) return 'font-bn';
  if (/[\u0D00-\u0D7F]/.test(raw)) return 'font-ml';
  return '';
}

export function getScriptClassForLangCode(code?: string | null): IndicScriptClass {
  switch (code) {
    case 'hi-IN':
    case 'mr-IN':
      return 'font-hi';
    case 'kn-IN':
      return 'font-kn';
    case 'ta-IN':
      return 'font-ta';
    case 'te-IN':
      return 'font-te';
    case 'bn-IN':
      return 'font-bn';
    case 'ml-IN':
      return 'font-ml';
    default:
      return '';
  }
}

export function langCodeToGreetingLocale(code?: string | null): GreetingLocale {
  const lower = String(code || '').toLowerCase();
  if (lower.startsWith('kn')) return 'kn';
  if (lower.startsWith('hi') || lower.startsWith('mr')) return 'hi';
  if (lower.startsWith('ta')) return 'ta';
  if (lower.startsWith('te')) return 'te';
  if (lower.startsWith('bn')) return 'bn';
  if (lower.startsWith('ml')) return 'ml';
  return 'en';
}

/**
 * Implicitly derives the user's natural multilingual reading/explanation/chat state
 * from saved preferences, active/recent book languages, and browser locale — never hardcoded.
 */
export function deriveImplicitMultilingualContext(params: {
  languagePreferences?: LanguagePreferences;
  books: Book[];
  activeBook?: Book | null;
}): {
  readCode: string;
  explainCode: string;
  chatLabel: string;
  readNative: string;
  explainNative: string;
  defaultGreetingLocale: GreetingLocale;
  summaryText: string;
  distinctLanguageCount: number;
} {
  const browserLang =
    typeof navigator !== 'undefined' ? navigator.language || 'en-IN' : 'en-IN';
  const prefs = params.languagePreferences;
  const active = params.activeBook || params.books.find((b) => !b.archived && !b.finished) || params.books[0];

  const readCode = active?.sourceLanguage || active?.language || 'en-IN';
  const explainCode =
    active?.preferredExplanationLanguage ||
    prefs?.preferredExplanationLanguage ||
    (browserLang.toLowerCase().startsWith('en') ? 'en-IN' : browserLang);

  const readNative = LANG_SHORT_NATIVE[readCode] || 'EN';
  const explainNative = LANG_SHORT_NATIVE[explainCode] || 'EN';
  const chatLabel =
    explainNative === 'EN' ? 'EN' : `${explainNative}/EN`;

  // Derive greeting script implicitly: if user has set an Indic explanation/browser language
  // or recently read an Indic book, honor it naturally; otherwise stay warm English.
  const implicitCandidate =
    prefs?.preferredExplanationLanguage ||
    (browserLang && !browserLang.toLowerCase().startsWith('en') ? browserLang : active?.sourceLanguage || 'en-IN');
  const defaultGreetingLocale = langCodeToGreetingLocale(implicitCandidate);

  const distinctLangs = new Set<string>();
  for (const b of params.books) {
    if (b.archived) continue;
    distinctLangs.add(b.sourceLanguage || b.language || 'en-IN');
  }
  if (explainCode) distinctLangs.add(explainCode);

  const summaryText =
    readNative === explainNative
      ? `Read: ${readNative} · Chat: ${chatLabel}`
      : `Read: ${readNative} · Explain: ${explainNative} · Chat: ${chatLabel}`;

  return {
    readCode,
    explainCode,
    chatLabel,
    readNative,
    explainNative,
    defaultGreetingLocale,
    summaryText,
    distinctLanguageCount: Math.max(1, distinctLangs.size),
  };
}
