import { relaxed } from './relaxed.js';
import { sayRead } from './sayRead.js';
import { voiceFor } from './voices.js';

/**
 * Sarvam reads most numbers, dates and short forms well by itself.
 * This rewrites only what it was heard to get wrong. The words on screen never change.
 */
const WORDS = {
  'en-IN': { min: 'minutes', min1: 'minute', hr: 'hours', hr1: 'hour', per: 'per', to: 'to', page: 'page', pages: 'pages', rupee: 'rupee', rupees: 'rupees', paise: 'paise', plus: 'plus' },
  'hi-IN': { min: 'मिनट', hr: 'घंटे', hr1: 'घंटा', per: 'प्रति', to: 'से', page: 'पेज', rupee: 'रुपया', rupees: 'रुपये', paise: 'पैसे', plus: 'प्लस' },
  'bn-IN': { min: 'মিনিট', hr: 'ঘণ্টা', per: 'প্রতি', to: 'থেকে', page: 'পৃষ্ঠা', rupees: 'টাকা', paise: 'পয়সা', plus: 'প্লাস' },
  'gu-IN': { min: 'મિનિટ', hr: 'કલાક', per: 'પ્રતિ', to: 'થી', page: 'પાનું', pages: 'પાનાં', rupees: 'રૂપિયા', paise: 'પૈસા', plus: 'પ્લસ' },
  'kn-IN': { min: 'ನಿಮಿಷ', hr: 'ಗಂಟೆ', per: 'ಪ್ರತಿ', to: 'ರಿಂದ', page: 'ಪುಟ', pages: 'ಪುಟಗಳು', rupees: 'ರೂಪಾಯಿ', paise: 'ಪೈಸೆ', plus: 'ಪ್ಲಸ್' },
  'ml-IN': { min: 'മിനിറ്റ്', hr: 'മണിക്കൂർ', per: 'ഒരു', to: 'മുതൽ', page: 'പേജ്', pages: 'പേജുകൾ', rupees: 'രൂപ', paise: 'പൈസ', plus: 'പ്ലസ്' },
  'mr-IN': { min: 'मिनिटे', min1: 'मिनिट', hr: 'तास', per: 'प्रति', to: 'ते', page: 'पान', pages: 'पाने', rupees: 'रुपये', paise: 'पैसे', plus: 'प्लस' },
  'od-IN': { min: 'ମିନିଟ୍', hr: 'ଘଣ୍ଟା', per: 'ପ୍ରତି', to: 'ରୁ', page: 'ପୃଷ୍ଠା', rupees: 'ଟଙ୍କା', paise: 'ପଇସା', plus: 'ପ୍ଲସ୍' },
  'pa-IN': { min: 'ਮਿੰਟ', hr: 'ਘੰਟੇ', hr1: 'ਘੰਟਾ', per: 'ਪ੍ਰਤੀ', to: 'ਤੋਂ', page: 'ਪੰਨਾ', pages: 'ਪੰਨੇ', rupees: 'ਰੁਪਏ', paise: 'ਪੈਸੇ', plus: 'ਪਲੱਸ' },
  'ta-IN': { min: 'நிமிடங்கள்', min1: 'நிமிடம்', hr: 'மணி நேரம்', per: 'ஒரு', to: 'முதல்', page: 'பக்கம்', pages: 'பக்கங்கள்', rupees: 'ரூபாய்', paise: 'பைசா', plus: 'ப்ளஸ்' },
  'te-IN': { min: 'నిమిషాలు', min1: 'నిమిషం', hr: 'గంటలు', hr1: 'గంట', per: 'ప్రతి', to: 'నుండి', page: 'పేజీ', pages: 'పేజీలు', rupees: 'రూపాయలు', paise: 'పైసలు', plus: 'ప్లస్' },
};

const HI_HOURS = ['', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह'];
const SCALES = {
  cr: ['crore', 'करोड़'], crore: ['crore', 'करोड़'], crores: ['crore', 'करोड़'],
  l: ['lakh', 'लाख'], lac: ['lakh', 'लाख'], lakh: ['lakh', 'लाख'], lakhs: ['lakh', 'लाख'],
  k: ['thousand', 'हज़ार'], m: ['million', 'मिलियन'], mn: ['million', 'मिलियन'], million: ['million', 'मिलियन'],
  b: ['billion', 'बिलियन'], bn: ['billion', 'बिलियन'], billion: ['billion', 'बिलियन'],
};

/** Written short, said in full. Capitals matter: "Rd" is a road, "rd" ends "3rd". */
const SHORT_FORMS = [
  [/\bRd\b(?:\.(?=\s+[a-z0-9]))?/g, 'Road'], [/\bGovt\b(?:\.(?=\s+[a-z0-9]))?/gi, 'Government'], [/\bDept\b(?:\.(?=\s+[a-z0-9]))?/gi, 'Department'], [/\bPvt\b(?:\.(?=\s+[a-z0-9]))?/gi, 'Private'], [/\bLtd\b(?:\.(?=\s+[a-z0-9]))?/gi, 'Limited'],
  [/\bFigs?\.\s*(?=\d)/gi, 'figure '], [/\bEds?\.\s*(?=\d)/gi, 'edition '], [/\bIIT-JEE\b/g, 'IIT, J E E'],
  [/\bPIN\b/g, 'pin'], [/\ba\.k\.a\.?/gi, 'also known as'], [/\bw\/o\b/gi, 'without'], [/\bw\/\s?(?=[a-z])/gi, 'with '],
  [/\bFY\s?'?(\d{2})\b(?![-–/])/g, 'financial year 20$1'], [/\bFY\s?(20\d{2})\b(?![-–/])/g, 'financial year $1'],
];

const digits = (value) => value.replace(/\D/g, '').split('').join(' ');
const inPairs = (value) => {
  const only = value.replace(/\D/g, '');
  return only.length === 10 ? `${digits(only.slice(0, 5))}, ${digits(only.slice(5))}` : digits(only);
};

function sayHindiClock(text) {
  return text.replace(/(?<!\d)(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?(\s*बजे)?/g, (all, h, m, half, baje) => {
    const hour = Number(h);
    if ((!half && !baje) || hour < 1 || hour > 12) return all;
    const part = !half ? '' : /am/i.test(half) ? 'सुबह ' : hour === 12 || hour < 4 ? 'दोपहर ' : hour < 8 ? 'शाम ' : 'रात ';
    const next = HI_HOURS[(hour % 12) + 1];
    if (m === '00') return `${part}${HI_HOURS[hour]} बजे`;
    if (m === '15') return `${part}सवा ${HI_HOURS[hour]} बजे`;
    if (m === '30') return `${part}${hour === 1 ? 'डेढ़' : hour === 2 ? 'ढाई' : `साढ़े ${HI_HOURS[hour]}`} बजे`;
    if (m === '45') return `${part}पौने ${next} बजे`;
    return part && !baje ? `${part}${h}:${m} बजे` : all;
  });
}

export function toSpokenText(raw, languageCode = 'en-IN') {
  const w = WORDS[languageCode] || WORDS['en-IN'];
  const isEnglish = languageCode === 'en-IN';
  const isHindi = languageCode === 'hi-IN';
  const minutes = (n) => (Number(n) === 1 && w.min1) || w.min;
  const hours = (n) => (Number(n) === 1 && w.hr1) || w.hr;
  let out = String(raw || '').normalize('NFC');

  // Marks made for the eye
  out = out
    .replace(/\[([^\]]+)\]\(https?:[^)]*\)/g, '$1')
    .replace(/\[\d{1,3}\]/g, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/(\*\*|__|`)/g, '')
    .replace(/^\s*(?:#{1,6}|[-•])\s+/gm, '');

  // Web and email addresses
  out = out
    .replace(/https?:\/\/(?:www\.)?([^\s/]+)\S*/gi, '$1')
    .replace(/\b([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)\b/g, (_, name, site) => `${name.replace(/\./g, ' dot ')} at ${site.replace(/\./g, ' dot ')}`);

  // Phone numbers and codes, one digit at a time
  out = out
    .replace(/(?<![\d₹$€£.,])(\+91[\s-]?|0)?([6-9]\d{4})[\s-]?(\d{5})(?!\d|[.,]\d)/g, (_, code, a, b) => `${code?.startsWith('+') ? `${w.plus} 9 1, ` : code ? '0 ' : ''}${inPairs(a + b)}`)
    .replace(/(?<!\d)(1800)[\s-]?(\d{3})[\s-]?(\d{3,4})(?!\d)/g, (_, a, b, c) => [a, b, c].map(digits).join(', '))
    .replace(/\b(OTP|PIN(?: code)?|pincode|PNR|ISBN)((?:\s+(?:is|no\.?|number|है))?[\s:]*)((?:\d[\s-]?){3,12}\d)(?!\d)/gi, (_, word, gap, code) => `${word}${gap}${digits(code)}`);

  // Money
  out = out.replace(/\bUSD\s?(?=\d)/g, '$').replace(/\bEUR\s?(?=\d)/g, '€').replace(/\bGBP\s?(?=\d)/g, '£');
  out = out.replace(
    /(?:₹|\bRs\.?|\bINR)\s?(\d+(?:,\d+)*)(?:\.(\d+))?(?:\s?(crores?|cr|lakhs?|lac|million|mn|billion|bn|[klmb])\b\.?)?(?:\s?\/-)?/gi,
    (_, whole, part, scale) => {
      const named = scale && SCALES[scale.toLowerCase()]?.[isEnglish ? 0 : isHindi ? 1 : 0];
      if (named) return `${whole}${part ? `.${part}` : ''} ${named} ${w.rupees}`;
      const unit = whole === '1' ? w.rupee || w.rupees : w.rupees;
      if (part?.length === 2) return Number(part) ? `${whole} ${unit} ${Number(part)} ${w.paise}` : `${whole} ${unit}`;
      return `${whole}${part ? `.${part}` : ''} ${unit}`;
    },
  );
  if (isEnglish) {
    out = out.replace(/\$(\d+(?:,\d+)*)\.(\d{2})\b(?!\s?(?:k|m|bn?|million|billion|trillion)\b)/gi, (_, a, b) => `${a} ${a === '1' ? 'dollar' : 'dollars'}${Number(b) ? ` ${Number(b)} cents` : ''}`);
  }

  // How long, and which pages
  out = out
    .replace(/(?<![A-Za-z$€£])(\d+(?:\.\d+)?)\s*m\s*\/\s*([A-Za-z\u0900-\u0D7F]+)/g, (_, n, unit) => `${n} ${minutes(n)} ${w.per} ${unit}`)
    .replace(/(?<![A-Za-z$€£])(\d+)\s*[–—-]\s*(\d+)\s*(?:[Mm]ins?|m)\b/g, (_, a, b) => `${a} ${w.to} ${b} ${w.min}`)
    .replace(/(?<![A-Za-z$€£])(\d+)\s*h(?:rs?)?\s*(\d+)\s*m(?:ins?)?\b/g, (_, h, m) => `${h} ${hours(h)} ${m} ${minutes(m)}`)
    .replace(/(?<![A-Za-z$€£])~?(\d+(?:\.\d+)?)\s*(?:[Mm]ins?|m)\b(?!\s*(?:tall|long|wide|deep|high|away|race|sprint)\b)/g, (_, n) => `${n} ${minutes(n)}`)
    .replace(/(?<![A-Za-z$€£])(\d+(?:\.\d+)?)\s*(?:hrs?|h)\b/g, (_, n) => `${n} ${hours(n)}`)
    .replace(/\bpp\.?\s*(\d+)\s*[–—-]\s*(\d+)\b/gi, (_, a, b) => `${w.pages || w.page} ${a} ${w.to} ${b}`)
    .replace(/\bpp?\.\s*(?=\d)/g, `${w.page} `);

  // 8/10 is a score, not eight tenths
  if (isEnglish || isHindi) {
    out = out.replace(/(?<![\d/])(\d{1,3})\/(5|10|20|25|50|100)(?![\d/])/g, (all, a, b) => (Number(a) > Number(b) || (a === '1' && b === '5') ? all : isHindi ? `${b} में से ${a}` : `${a} out of ${b}`));
  }
  if (isHindi) out = sayHindiClock(out);

  out = out.replace(/(^|\s)#(?=\d)/g, isHindi ? '$1नंबर ' : '$1number ');
  if (isEnglish) out = out.replace(/(^|\s)~(?=\d)/g, '$1about ');
  // Regional voices read a bare year digit by digit. With a comma they say it as a number.
  if (!isEnglish && !isHindi) out = out.replace(/(?<![\d.,/:₹-])(1[1-9]|20)(\d{2})(?![\d/:-]|[.,]\d)/g, (_, a, b) => `${a[0]},${a[1]}${b}`);
  for (const [short, full] of SHORT_FORMS) out = out.replace(short, full);

  return sayRead(out).replace(/[ \t]{2,}/g, ' ').trim();
}

/** Full-quality sound. As MP3 a long reply is about 1 MB; uncompressed it would be over the live site's 4.5 MB limit. */
export const SOUND = { speech_sample_rate: 48000, output_audio_codec: 'mp3' };
export const SOUND_TYPE = 'audio/mpeg';

/**
 * Every line Mempa says is built here, so it always has the same voice and the same way of reading.
 * `talk` marks Mempa's own words, which may be said in a more relaxed way. A book may not.
 */
export function speechPayload({ text, languageCode, voiceLanguage, speaker, model, pace = 1, dictId, limit = 2400, talk = false }) {
  const spoken = toSpokenText(String(text || '').slice(0, limit), languageCode);
  return {
    text: (talk && languageCode === 'en-IN' ? relaxed(spoken) : spoken).slice(0, 2450),
    language_code: languageCode,
    model,
    speaker: voiceFor(languageCode, { chosen: speaker, voiceLanguage }),
    pace,
    ...SOUND,
    enable_preprocessing: true,
    ...(dictId ? { dict_id: dictId } : {}),
  };
}
