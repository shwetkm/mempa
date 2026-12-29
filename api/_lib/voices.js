/** Mempa is one person in English, Hindi and Hinglish. Each other language has one native voice. */
const MEMPA = 'shalini_enhi_companion';
const VOICES = {
  'en-IN': MEMPA,
  'hi-IN': MEMPA,
  'bn-IN': 'roopa_bn_conversational',
  'gu-IN': 'pooja_gu_conversational',
  'kn-IN': 'chaitra_kn_conversation',
  'ml-IN': 'nimisha_ml_companion',
  'mr-IN': 'ishita_mr_conversational',
  'od-IN': 'ipsita_or_customer',
  // Sarvam's Punjabi voices are men, and Mempa speaks as a woman.
  'pa-IN': MEMPA,
  'ta-IN': 'nila_ta_customer',
  'te-IN': 'kavitha_te_conversation',
};

const SCRIPTS = [
  ['bn-IN', /[\u0980-\u09FF]/],
  ['pa-IN', /[\u0A00-\u0A7F]/],
  ['gu-IN', /[\u0A80-\u0AFF]/],
  ['od-IN', /[\u0B00-\u0B7F]/],
  ['ta-IN', /[\u0B80-\u0BFF]/],
  ['te-IN', /[\u0C00-\u0C7F]/],
  ['kn-IN', /[\u0C80-\u0CFF]/],
  ['ml-IN', /[\u0D00-\u0D7F]/],
];

export const SPOKEN_LANGUAGES = Object.keys(VOICES);

const isBilingual = (speaker) => /_enhi_/.test(String(speaker || ''));
const speaksEnglishOrHindi = (code) => code === 'en-IN' || code === 'hi-IN';

/**
 * The voice belongs to the conversation, not to the line: an English title in a Tamil talk is still read by the Tamil voice.
 * Older saved choices could speak only one language, so they become Mempa's own voice.
 */
export function voiceFor(languageCode, { chosen, voiceLanguage } = {}) {
  const own = isBilingual(chosen) ? chosen : MEMPA;
  if (!speaksEnglishOrHindi(languageCode)) return VOICES[languageCode] || own;
  if (voiceLanguage && !speaksEnglishOrHindi(voiceLanguage)) return VOICES[voiceLanguage] || own;
  return own;
}

/**
 * Which language a line is mostly written in. One Hindi title does not make an English sentence Hindi.
 * "।" is left out of the Hindi range: Bengali, Punjabi and Odia use it too. Hindi and Marathi share a script, so the expected language decides.
 */
export function languageOfText(text, expected) {
  const line = String(text || '');
  const words = (re) => line.split(/\s+/).filter((word) => re.test(word)).length;
  const deva = words(/[\u0900-\u0963\u0966-\u097F]/);
  const [best, count] = [[expected === 'mr-IN' ? 'mr-IN' : 'hi-IN', deva], ...SCRIPTS.map(([code, script]) => [code, words(script)])].sort((a, b) => b[1] - a[1])[0];
  // Indian languages borrow many English words, so a third of the words is enough.
  return count > 0 && count * 2 >= words(/[A-Za-z]/) ? best : 'en-IN';
}
