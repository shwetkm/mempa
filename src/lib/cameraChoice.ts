/** The camera is on while reading unless the reader said otherwise. The browser still asks its own permission first. */
export type CameraState = 'on' | 'asking' | 'off';
/** What to do when someone wants it off: this sitting, every sitting, or neither after all */
export type CameraAnswer = 'session' | 'always' | 'keep';

const CHOICE_KEY = 'mempa_camera_v1';
const INTRO_KEY = 'mempa_camera_intro_v1';
const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Private mode: the choice lasts as long as the page does.
  }
};

export const savedCameraState = (): CameraState => (read(CHOICE_KEY) ? 'off' : 'on');
export const saveCameraAnswer = (answer: CameraAnswer) => write(CHOICE_KEY, answer === 'keep' ? null : answer);
/** "Only this time" ends when the next sitting begins. It outlives a reload, so the camera never returns by surprise. */
export const startNewCameraSitting = () => {
  if (read(CHOICE_KEY) === 'session') write(CHOICE_KEY, null);
};
export const hasMetCamera = () => read(INTRO_KEY) === '1';
export const markCameraMet = () => write(INTRO_KEY, '1');

const has = (re: RegExp, text: string) => re.test(text.normalize('NFC').toLowerCase());
const CAMERA = /camera|कैमर|कॅमेर|ক্যামের|કેમેર|ਕੈਮਰ|କ୍ୟାମେର|கேமரா|కెమెరా|ಕ್ಯಾಮೆರಾ|ക്യാമറ|\bvideo\b|वीडियो/u;
const OFF = /\boff\b|\bstop\b|disable|opt.?out|\bband\b|\bhata|बंद|बन्द|ऑफ|हटा|বন্ধ|બંધ|ਬੰਦ|ବନ୍ଦ|ஆஃப்|நிறுத்த|ఆఫ్|ఆపు|ಆಫ್|ನಿಲ್ಲಿಸ|ഓഫ്|നിർത്ത/u;
const ON = /\b(turn|switch|put).*\bon\b|\bon (karo|kar do|rakho)\b|\bcamera on\b|chalu|start|enable|चालू|ऑन|on कर|চালু|ચાલુ|ਚਾਲੂ|ਆਨ|ଅନ୍|ஆன்|ఆన్|ಆನ್|ഓൺ/u;
const QUESTION = /[?？]|\b(why|what|does|is|are|kya|kyun|kaise)\b|क्या|क्यों|कैसे/u;

export function cameraCommand(text: string): 'off' | 'on' | null {
  if (!has(CAMERA, text) || has(QUESTION, text) || text.trim().split(/\s+/).length > 10) return null;
  return has(OFF, text) ? 'off' : has(ON, text) ? 'on' : null;
}

const ALWAYS = /always|every|never|permanent|until|forever|hamesha|har (baar|session)|kabhi|हमेशा|हर बार|हर session|हर सेशन|कभी|जब तक|সবসময়|প্রতিবার|હંમેશા|દર વખતે|नेहमी|प्रत्येक|ਹਮੇਸ਼ਾ|ਹਰ ਵਾਰ|ସବୁବେଳେ|எப்பவும்|எப்போதும்|ఎప్పుడూ|ప్రతిసారి|ಯಾವಾಗಲೂ|ಪ್ರತಿ|എപ്പോഴും|എല്ലാ/u;
const SESSION = /session|this time|just now|only|today|for now|sirf|is baar|iss baar|\baaj\b|abhi|सिर्फ|इस बार|इसी|आज|अभी|सेशन|শুধু|এবার|આ વખતે|ફક્ત|फक्त|यावेळी|ਸਿਰਫ਼|ਇਸ ਵਾਰ|କେବଳ|ଏଥର|இந்த|மட்டும்|ఈసారి|మాత్రమే|ಈ ಬಾರಿ|ಮಾತ್ರ|ഇത്തവണ|മാത്രം/u;
const KEEP = /\bkeep\b|leave it|stay on|never ?mind|cancel|^(no|nope|nahi|nahin|नहीं|नही|जी नहीं)\b|^(नहीं|जी नहीं)|rehne do|on rakh|रहने दो|रहने दीजिए|चालू|on रख/u;

/** The answer to "off for this session, or every session?" */
export function cameraAnswer(text: string): CameraAnswer | null {
  if (text.trim().split(/\s+/).length > 14) return null;
  if (has(/\bkeep\b.*\bon\b|on rakh|चालू रख|on रख|रहने दो|rehne do/u, text)) return 'keep';
  if (has(ALWAYS, text)) return 'always';
  if (has(SESSION, text)) return 'session';
  if (has(KEEP, text)) return 'keep';
  // A plain "yes, turn it off" gets the smaller of the two.
  return has(/^(yes|yeah|sure|haan|ji|हाँ|हां|जी)/u, text) || has(OFF, text) ? 'session' : null;
}
