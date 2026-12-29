/** Short things people say on a call. Anything else goes to the agent. */
const clean = (text: string) =>
  text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

const LEAD = '(?:(?:बस|bas|हाँ|हां|जी|अच्छा|ठीक है|नहीं|haan|ji|achha|theek hai|nahi|ok|okay|no|yes|mempa|मेम्पा) )*';
const phrase = (options: string) => new RegExp(`^${LEAD}(?:${options})$`, 'iu');
const matcher = (re: RegExp) => (text: string) => re.test(clean(text).normalize('NFC'));
const nfc = (s: string) => s.normalize('NFC');

const YES = nfc(
  'every day|yes|yeah|yep|sure|रोज़|हर दिन|रोज़ पढ़ेंगे|पढ़ेंगे|पढ़ते हैं|roz|roz padhenge|padhenge|ok|okay|alright|let s go|let s start|start|go ahead|please do|हाँ|हां|जी|ठीक है|चलो|चलिए|शुरू|शुरू करो|शुरू करें|शुरू करते हैं|कर दो|कर देना|करना|पक्का|haan|haan ji|theek hai|chalo|shuru karo|shuru karte hain|kar do|pakka|yup|absolutely|definitely|of course|why not|sounds good|please|let s read|let s begin|let s do it|i m ready|i am ready|बिल्कुल|ज़रूर|हाँ जी|हां जी|bilkul|zaroor',
);
/** People rarely say just "yes": "yeah yeah sure", "yes please", "हाँ हाँ, चलो" */
export const isYes = matcher(phrase(`(?:${YES})(?: (?:${YES}))*`));
/** Said instead of "yes" when Mempa asks whether to start */
export const isReadingNow = matcher(
  phrase(
    nfc(
      '(?:i am|i m|we are|we re) (?:already |now |just )?reading(?: now| it| already)?|reading|(?:i |i have |i ve |we |we have )?(?:already |just )?started(?: reading)?|(?:i |i ll |i will |let me )(?:start |just )?read(?:ing)?(?: now)?|(?:मैं |हम )?(?:अभी )?पढ़ (?:रहा|रही|रहे) (?:हूँ|हूं|हैं)|(?:मैंने )?(?:पढ़ना )?शुरू कर (?:दिया|दिया है|चुका हूँ|चुकी हूँ)|(?:main |hum )?(?:abhi )?padh (?:raha|rahi|rahe) (?:hoon|hun|hu|hain)|(?:maine )?(?:padhna )?shuru kar diya(?: hai)?',
    ),
  ),
);
export const isNo = (text: string) =>
  new RegExp(nfc('^(?:no|nope|no thanks|not really|नहीं|नहीं नहीं|जी नहीं|मत करो|मत करना|रहने दो|nahi|nahin|rehne do|mat karo)$'), 'iu').test(clean(text));
export const isMore = matcher(
  phrase(nfc('more|a little more|a bit more|keep going|continue|और|थोड़ा और|और पढ़ना है|थोड़ा और पढ़ना है|जारी रखो|aur|thoda aur|aur padhna hai|thoda aur padhna hai')),
);
export const isLater = matcher(
  phrase(
    nfc(
      'later|not now|call (?:me )?later|call (?:me )?back(?: later)?|i am busy|i m busy|busy|बाद में|अभी नहीं|बाद में (?:करो|करना|call करो|call करना|कॉल करना)|अभी busy हूँ|अभी बिज़ी हूँ|baad mein|baad mein (?:karo|karna|call karo|call karna)|abhi nahi|abhi busy hoon',
    ),
  ),
);
export const isStop = matcher(
  phrase(
    nfc(
      'stop|done|i am done|i m done|done for today|that s all|that s enough|that s it|enough|bye|goodbye|bye bye|end (?:the )?call|hang up|बस|बस करो|बस हो गया|हो गया|आज के लिए (?:बस|हो गया|इतना ही|बस इतना)|इतना ही|रुक जाओ|बंद करो|call (?:काट दो|रख दो|बंद करो)|कॉल (?:काट दो|रख दो|बंद करो)|बाय|bas|bas karo|bas ho gaya|ho gaya|aaj ke liye (?:bas|ho gaya|itna hi)|itna hi|band karo|ruk jao|call (?:kaat do|rakh do)',
    ),
  ),
);
export const isSkipQuestion = matcher(
  phrase(
    nfc(
      'skip|cancel|never mind|leave it|not now|i don t know|don t know|रहने दो|रहने दीजिए|छोड़ो|छोड़ दो|अभी नहीं|बाद में|पता नहीं|याद नहीं|याद नहीं है|मुझे याद नहीं|मुझे नहीं पता|rehne do|chhodo|chhod do|abhi nahi|baad mein|pata nahi|yaad nahi|yaad nahi hai|mujhe nahi pata',
    ),
  ),
);
export const isRepeat = matcher(
  phrase(
    nfc(
      'repeat|repeat that|say (?:that|it) again|what was the question|फिर से (?:बोलो|पूछो|पूछिए|बताओ)|दोबारा (?:बोलो|पूछो)|सवाल क्या था|phir se (?:bolo|poochho|pucho)|dobara (?:bolo|poochho|pucho)|sawaal kya tha',
    ),
  ),
);
export const isAnotherQuestion = matcher(
  phrase(nfc('another question|ask (?:me )?something else|different question|दूसरा सवाल|दूसरा सवाल पूछो|कुछ और पूछो|doosra sawaal|dusra sawal|kuch aur poochho')),
);

/** Mempa has just asked something, even if one more sentence followed: "Try this one? You are 45% in." */
export const asksSomething = (text: string) =>
  (text.trim().match(/[^.!?？।]+[.!?？।]*["”’)]*/gu) || []).slice(-2).some((sentence) => /[?？]\s*["”’)]*\s*$/u.test(sentence));
