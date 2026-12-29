import { langOfText, LANGUAGES, type Lang } from './languages';

/** The language a conversation is in. It is chosen once and kept, so a stray word never changes how Mempa speaks. */
export type TalkLanguage = { lang: Lang; heard: number; candidate: Lang | null };

export const startTalk = (lang: Lang): TalkLanguage => ({ lang, heard: 0, candidate: null });

const NAMES: Array<[Lang, RegExp]> = [
  ['en', /\b(english|angrezi)\b|अंग्रेज़ी|अंग्रेजी|इंग्लिश/iu],
  ['hi', /\b(hindi|hinglish)\b|हिंदी|हिन्दी|हिंग्लिश/iu],
  ['mr', /\bmarathi\b|मराठी/iu],
  ...LANGUAGES.filter((l) => !['en', 'hi', 'mr'].includes(l.lang)).map((l): [Lang, RegExp] => [l.lang, new RegExp(`\\b${l.english}\\b|${l.native}`, 'iu')]),
];
const ASKS_TO_TALK = /\b(speak|talk|reply|switch|continue|bolo|boliye|baat)\b|बोल|बात कर|जवाब द/iu;
const HINGLISH = /\b(hai|hain|hoon|nahi|nahin|mein|mujhe|kya|kyun|kaise|karo|karna|kar|aur|toh|yeh|woh|aap|mera|meri|padh\w*|chahiye|raha|rahi|tha|thi|ki|ka|ke|ko|se)\b/giu;

/** "Speak in Hindi" changes the conversation. "Explain this in Hindi" is about one answer only. */
export function askedToSpeak(text: string): Lang | null {
  if (!ASKS_TO_TALK.test(text) || text.trim().split(/\s+/).length > 9) return null;
  const named = NAMES.filter(([, name]) => name.test(text));
  return named.length === 1 ? named[0][0] : null;
}

function langOfSpeech(text: string, current: Lang): Lang {
  const written = langOfText(text, current);
  if (written) return written;
  return new Set((text.match(HINGLISH) || []).map((word) => word.toLowerCase())).size >= 2 ? 'hi' : 'en';
}

/**
 * The first full sentence can set the language. After that it takes two in a row, or asking for it,
 * because one misheard sentence or a quoted line should not turn an English talk into Hindi.
 */
export function hearLanguage(talk: TalkLanguage, text: string): TalkLanguage {
  const asked = askedToSpeak(text);
  if (asked) return { lang: asked, heard: talk.heard + 1, candidate: null };
  const words = text.trim().split(/\s+/).length;
  const lang = langOfSpeech(text, talk.lang);
  if (lang === talk.lang) return words < 2 ? talk : { ...talk, heard: talk.heard + 1, candidate: null };
  // Languages such as Tamil say in three words what English says in five.
  if (words < (lang === 'en' || lang === 'hi' ? 4 : 3)) return talk;
  if (talk.heard === 0 || talk.candidate === lang) return { lang, heard: talk.heard + 1, candidate: null };
  return { ...talk, heard: talk.heard + 1, candidate: lang };
}
