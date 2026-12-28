/** One warm voice per language, made for that language. An English voice reading Tamil sounds foreign. */
const VOICES = {
  'en-IN': 'simran_en_customer',
  'hi-IN': 'kavya_hi_conversational',
  'bn-IN': 'roopa_bn_conversational',
  'gu-IN': 'pooja_gu_conversational',
  'kn-IN': 'chaitra_kn_conversation',
  'ml-IN': 'nimisha_ml_companion',
  'mr-IN': 'ishita_mr_conversational',
  'od-IN': 'ipsita_or_customer',
  // Sarvam's Punjabi voices are men, and Mempa speaks as a woman.
  'pa-IN': 'kavya_hi_conversational',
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

/** Keeps the voice someone chose when it can speak this language, and otherwise uses a native one. */
export function speakerFor(languageCode, requested) {
  const tag = String(requested || '').split('_')[1] || '';
  const own = languageCode === 'od-IN' ? 'or' : String(languageCode).slice(0, 2);
  const fits = tag === own || (tag === 'enhi' && (own === 'en' || own === 'hi'));
  return fits ? requested : VOICES[languageCode] || VOICES['en-IN'];
}

/** "।" is left out of the Hindi range: Bengali, Punjabi and Odia use it too. The voice must match the script. Hindi and Marathi share one, so the expected language decides. */
export function languageOfText(text, expected) {
  if (/[\u0900-\u0963\u0966-\u097F]/.test(text)) return expected === 'mr-IN' ? 'mr-IN' : 'hi-IN';
  return SCRIPTS.find(([, script]) => script.test(text))?.[0] || 'en-IN';
}
