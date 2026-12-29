/**
 * What Mempa says after changing how the page looks. The words come from the change itself: left to the model,
 * it sometimes said "bigger" while making text smaller, or that it could not do what it had just done.
 */
const LINES = {
  bigger: ['I made the text a bit bigger.', 'मैंने अक्षर थोड़े बड़े कर दिए।'],
  smaller: ['I made the text a bit smaller.', 'मैंने अक्षर थोड़े छोटे कर दिए।'],
  biggest: ['The text is the biggest it can be now.', 'अक्षर अब सबसे बड़े हैं।'],
  smallest: ['The text is the smallest it can be now.', 'अक्षर अब सबसे छोटे हैं।'],
  normal: ['The text is back to its normal size.', 'अक्षर फिर से normal size में हैं।'],
  zoomIn: ['I zoomed in a bit.', 'मैंने page थोड़ा बड़ा कर दिया।'],
  zoomOut: ['I zoomed out a bit.', 'मैंने page थोड़ा छोटा कर दिया।'],
  zoomNormal: ['The page is back to its normal size.', 'Page फिर से normal size में है।'],
  noBigger: ['The text is already the biggest.', 'अक्षर पहले से सबसे बड़े हैं।'],
  noSmaller: ['The text is already the smallest.', 'अक्षर पहले से सबसे छोटे हैं।'],
  paper: ['The page is white like paper now.', 'Page अब सफ़ेद है, काग़ज़ जैसा।'],
  sepia: ['The page is a warm sepia now.', 'Page अब हल्के sepia रंग का है।'],
  night: ['The page is dark now.', 'Page अब dark है।'],
  fullOn: ['You are in full screen now.', 'अब full screen है।'],
  fullOff: ['Full screen is off now.', 'Full screen बंद कर दिया।'],
  listen: ['I will read it to you now.', 'मैं अभी पढ़कर सुनाती हूँ।'],
};
const SIZES = { l: 'bigger', m: 'normal', s: 'smallest', xl: 'biggest' };

const DENIES =
  /\b(can(?:no|')t|can’t|cannot|unable|not able|(?:do not|don't|don’t) have (?:a|any|the) (?:way|control|option|ability))\b|नहीं (?:कर|बदल|बढ़ा|घटा) ?(?:सक|पा)|পার(?:ি|ছি|ব) না|શક(?:તી|તો|ું) નથી|શકું નહીં|ಸಾಧ್ಯವಿಲ್ಲ|ಆಗುವುದಿಲ್ಲ|കഴിയില്ല|സാധിക്കില്ല|शकत नाही|ପାରିବି ନାହିଁ|ਨਹੀਂ ਕਰ ਸਕ|முடியாது|இயலாது|చేయలేను|సాధ్యం కాదు/i;

export function readerLine(args = {}, look = '', isPdf = false) {
  const asked = String(args.textSize || '').toLowerCase();
  const size = SIZES[asked] || asked;
  const keys = [];
  if (LINES[size] && isPdf) keys.push(size === 'normal' ? 'zoomNormal' : /^big/.test(size) ? 'zoomIn' : 'zoomOut');
  else if (/^big/.test(size) && look.includes('It cannot go bigger')) keys.push('noBigger');
  else if (/^small/.test(size) && look.includes('It cannot go smaller')) keys.push('noSmaller');
  else if (LINES[size]) keys.push(size);
  const colour = String(args.pageColour || '').toLowerCase();
  if (['paper', 'sepia', 'night'].includes(colour)) keys.push(colour);
  if (typeof args.fullScreen === 'boolean') keys.push(args.fullScreen ? 'fullOn' : 'fullOff');
  if (args.listen === true) keys.push('listen');
  return keys.length ? [0, 1].map((i) => keys.map((k) => LINES[k][i]).join(' ')) : null;
}

// Only as a request: "the letters are too small" asks for the opposite.
const SMALLER = /\b(?:reduce|decrease|shrink|smaller)\b|(?:छोट[ेाी]|कम)\s*(?:सा\s*|से\s*)?(?:कर|बना)|घटा|\bchh?ot[aei]\s*(?:kar|bana)|\bkam\s*kar/i;
const BIGGER = /\b(?:increase|enlarge|bigger|larger)\b|(?:ब\u0921\u093C[ेाी]|ज्यादा|ज\u093C्यादा)\s*(?:सा\s*|से\s*)?(?:कर|बना)|ब\u0922\u093Cा|\bbad[aei]\s*(?:kar|bana)|\bbadha/i;
/** Letters, font or text, in every language Mempa speaks */
const LETTERS = /\b(?:fonts?|text|letters?|akshar)\b|फ[़]?[ॉो]न्ट|फ[़]?ॉंट|फ़ॉन्ट|अक्षर|எழுத்|ஃபாண்ட்|అక్షర|ఫాంట్|ಅಕ್ಷರ|ಫಾಂಟ್|അക്ഷര|ഫോണ്ട്|অক্ষর|ফন্ট|અક્ષર|ફોન્ટ|ଅକ୍ଷର|ଫଣ୍ଟ|ਅੱਖਰ|ਫੌਂਟ/i;
export const SIZE_WISHES = ['bigger', 'smaller', 'normal', 'biggest', 'smallest'];
export const mentionsLetters = (message) => LETTERS.test(String(message || '').normalize('NFC'));

/** One change per request, in the direction they asked for. */
export function settleReaderCalls(toolCalls, message) {
  const at = toolCalls.findIndex((x) => x.tool === 'adjust_reader');
  if (at < 0) return toolCalls;
  const args = Object.assign({}, ...toolCalls.filter((x) => x.tool === 'adjust_reader').map((x) => x.args || {}).reverse());
  const text = String(message || '').normalize('NFC');
  const isSmaller = SMALLER.test(text);
  const isBigger = BIGGER.test(text);
  if (isSmaller !== isBigger) {
    if (isSmaller && /^(bigg|xl$|l$)/i.test(args.textSize || '')) args.textSize = 'smaller';
    if (isBigger && /^(small|s$)/i.test(args.textSize || '')) args.textSize = 'bigger';
  }
  return toolCalls.flatMap((x, i) => (x.tool !== 'adjust_reader' ? [x] : i === at ? [{ ...x, args }] : []));
}

/** The line to say instead of the model's, or null to keep the model's. `isEnglish` lines still need putting into their language. */
export function readerReply({ message, reply, toolCalls, look, isPdf, language }) {
  if (toolCalls?.length !== 1 || toolCalls[0].tool !== 'adjust_reader') return null;
  const line = readerLine(toolCalls[0].args, look, isPdf);
  if (!line) return null;
  const words = String(reply || '').trim().split(/\s+/).filter(Boolean).length;
  const isKnown = language === 'en-IN' || language === 'hi-IN';
  const isLimit = / already the /.test(line[0]);
  // They may have asked for something else in the same breath, and the reply answers it.
  const asksMore = /\band\b|\baur\b|(?:^|\s)और\s|\?.*\S/i.test(String(message || '')) || words > 22;
  const isWrong = !words || DENIES.test(reply) || (!asksMore && (isLimit || isKnown));
  return isWrong ? { line: language === 'hi-IN' ? line[1] : line[0], isEnglish: !isKnown } : null;
}
