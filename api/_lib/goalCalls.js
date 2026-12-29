/**
 * "Finish it this week" means the week in the reader's plan, not a date Mempa guesses.
 * Whatever the model chose, these words lead to the same goal every time.
 */
const THIS_WEEK = /\bthis week\b|\bis (hafte|week)\b|इस (हफ़्?ते|हफ्ते|सप्ताह|week|वीक)|(?<![\p{L}\p{M}])(ह्या|या) आठवड|এই সপ্তাহ|આ અઠવાડિય|ਇਸ (ਹਫ਼ਤੇ|ਹਫ਼ਤੇ|ਹਫਤੇ)|ଏହି ସପ୍ତାହ|இந்த வார|ఈ వార|ಈ ವಾರ|ഈ ആഴ്ച/iu;
const NEXT_WEEK = /\bnext week\b|\bagle (hafte|week)\b|अगले (हफ़्?ते|हफ्ते|सप्ताह|week|वीक)|पुढ(च्या|ील) आठवड|(আগামী|পরের|সামনের) সপ্তাহ|આવતા(ં)? અઠવાડિય|ਅਗਲੇ (ਹਫ਼ਤੇ|ਹਫ਼ਤੇ|ਹਫਤੇ)|ଆସନ୍ତା ସପ୍ତାହ|அடுத்த வார|వచ్చే వార|ಮುಂದಿನ ವಾರ|അടുത്ത ആഴ്ച/i;

/** Words that put one book above the rest. */
const FIRST = /priorit|important|\bfirst\b|matters? most|\btop (one|pick|of)\b|sabse|pehle|zaroori|प्राथमिकता|प्रायोरिटी|ज़रूरी|ज़रूरी|जरूरी|पहले|सबसे|महत्त?्?[तव]|आधी|முன்னுரிமை|முக்கிய|முதல|ప్రాధాన్య|ముఖ్య|ముందు|మొదట|ಆದ್ಯತೆ|ಮುಖ್ಯ|ಮೊದಲ|മുൻഗണന|പ്രധാന|ആദ്യ|অগ্রাধিকার|গুরুত্ব|জরুরি|আগে|প্রথম|પ્રાથમિકતા|મહત્ત?્?[તવ]|જરૂરી|પહેલ|ਤਰਜੀਹ|ਜ਼ਰੂਰੀ|ਜ਼ਰੂਰੀ|ਪਹਿਲ|ପ୍ରାଥମିକତା|ଗୁରୁତ୍ୱ|ଜରୁରୀ|ପ୍ରଥମ|ଆଗ/i;

/** "Want to finish", said plainly. Not a question about it, and not a refusal. */
const FINISH = /\bfinish\b|\bcomplete\b|khatam|poor[ai] kar|ख़त्म|ख़त्म|खत्म|पूर[ाी] कर|फिनिश|முடிக்க|పూర్తి చే|ಮುಗಿಸ|തീർക്ക|শেষ কর|પૂર[ુંી]+ કર|संपव|पूर्ण कर|ਖ਼ਤਮ|ਖਤਮ|ਪੂਰ[ਾੀ] ਕਰ|ଶେଷ କର/iu;
const NOT_A_WISH = /\?|^\s*(did|do|does|can|could|will|would|what|which|when|how|is|are|have|if)\b|\b(not|don'?t|won'?t|can'?t|cannot|nahi|nahin|mat|kya)\b|नहीं|मत |क्या|नको|மாட்ட|வேண்டாம்|முடியாது|వద్దు|లేను|ಬೇಡ|ಆಗಲ್ಲ|വേണ്ട|না(\s|$)|નથી|નહીં|નહિ|ਨਹੀਂ|ନାହିଁ/iu;

const LOCALES = ['en-IN', 'hi-IN', 'bn-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'gu-IN', 'pa-IN', 'or-IN'];
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** Each weekday as it is said, without the ending that changes in a sentence. */
const DAY_NAMES = DAY_KEYS.map((_, day) =>
  LOCALES.map((locale) => {
    const name = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(new Date(2026, 1, 1 + day, 12)).normalize('NFC').toLowerCase();
    return locale === 'en-IN' ? name : name.slice(0, Math.max(4, name.length - 2));
  }),
);
/** The one weekday they named, or null. */
function namedDay(text) {
  const said = text.toLowerCase();
  const days = DAY_KEYS.filter((_, i) => DAY_NAMES[i].some((name) => said.includes(name)));
  return days.length === 1 ? days[0] : null;
}

const wordsOf = (text) => new Set(String(text || '').normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || []);
const COMMON = new Set(['the', 'and', 'for', 'this', 'that', 'with', 'from', 'your', 'you', 'our', 'how', 'what', 'are', 'week', 'next', 'month', 'finish', 'read', 'book', 'article', 'want', 'top', 'into', 'its']);
/** The one book whose title they said the most of. A tie names nobody. */
function namedBook(books, text) {
  const said = wordsOf(text);
  const scored = books
    .map((book) => ({ book, hits: [...wordsOf(book.title)].filter((w) => !COMMON.has(w) && said.has(w)).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  return scored.length && scored[0].hits !== scored[1]?.hits ? scored[0].book : null;
}

const isPlan = (call, action) => call.tool === 'plan_reading' && call.args?.action === action;

export function settleGoalCalls(toolCalls, message, books = [], reply = '') {
  const text = String(message || '').normalize('NFC');
  // "Not next week, this week": only the week they want counts.
  const wanted = text.replace(/\bnot (this|next) week\b/gi, ' ').replace(/(this|next|is|agle|इस|अगले) (week|hafte|हफ़्?ते|हफ्ते|सप्ताह)( तक)? (nahi|nahin|नहीं)/gi, ' ');
  const [isThis, isNext] = [THIS_WEEK.test(wanted), NEXT_WEEK.test(wanted)];
  let calls = toolCalls;
  // Both weeks named, as in "move it from this week to next": the model's own choice stands.
  if (isThis !== isNext) {
    const by = isThis ? 'this_week' : 'next_week';
    calls = calls.map((call) =>
      isPlan(call, 'finish') || (call.tool === 'set_reading_commitment' && call.args?.bookId)
        ? { ...call, tool: 'plan_reading', args: { action: 'finish', bookId: call.args.bookId, ...(call.args.title ? { title: call.args.title } : {}), by } }
        : call,
    );
  }
  // Now and then Mempa agrees in words and sets nothing.
  if (!calls.length && isThis !== isNext && FINISH.test(wanted) && !NOT_A_WISH.test(wanted)) {
    const book = namedBook(books, text);
    if (book) calls = [{ tool: 'plan_reading', args: { action: 'finish', bookId: book.id, by: isThis ? 'this_week' : 'next_week' } }];
  }
  // A named day is the day they meant. The week around it must not replace it.
  const day = namedDay(text);
  if (day) {
    calls = calls.map((call) => (call.tool === 'set_reading_commitment' && call.args?.targetDate ? { ...call, args: { ...call.args, targetDay: day } } : call));
    if (isThis === isNext && calls.some((call) => call.tool === 'set_reading_commitment')) calls = calls.filter((call) => !isPlan(call, 'finish'));
  }
  // Without a name, the app would take whichever book is open.
  calls = calls.map((call) => {
    if (!(isPlan(call, 'finish') || isPlan(call, 'top')) || call.args.bookId || call.args.title) return call;
    const book = namedBook(books, text) || namedBook(books, reply);
    return book ? { ...call, args: { ...call.args, bookId: book.id } } : call;
  });
  const seen = new Set();
  calls = calls.filter((call) => {
    if (!isPlan(call, 'finish')) return true;
    const key = call.args.bookId || call.args.title;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Wanting to finish one book must not push out the one they put first.
  if (calls.some((call) => isPlan(call, 'finish') || call.tool === 'set_reading_commitment') && !FIRST.test(text)) calls = calls.filter((call) => !isPlan(call, 'top'));
  // A book put first in the plan is already remembered there, not as a goal in life.
  return calls.some((call) => isPlan(call, 'top')) ? calls.filter((call) => !(call.tool === 'save_memory' && call.args?.facet === 'priority')) : calls;
}

const WHEN = {
  'en-IN': { this_week: 'this week', next_week: 'next week', month: 'within a month' },
  'hi-IN': { this_week: 'इस हफ्ते', next_week: 'अगले हफ्ते', month: 'एक महीने में' },
};
/** What Mempa says about a goal, taken from the goal itself. Null leaves her own words. */
export function goalReply({ toolCalls, books = [], language }) {
  const when = WHEN[language];
  if (!when || !toolCalls.length || !toolCalls.every((call) => isPlan(call, 'finish') || isPlan(call, 'top'))) return null;
  const ids = new Set(toolCalls.map((call) => call.args.bookId));
  const title = ids.size === 1 && books.find((book) => ids.has(book.id))?.title;
  if (!title) return null;
  const isHindi = language === 'hi-IN';
  const finish = toolCalls.find((call) => isPlan(call, 'finish'));
  const said = [];
  if (toolCalls.some((call) => isPlan(call, 'top'))) said.push(isHindi ? `ठीक है। “${title}” अब आपकी सबसे ज़रूरी है।` : `Done. “${title}” is now your top priority.`);
  if (finish) {
    const by = when[finish.args.by];
    if (!by) return null;
    said.push(isHindi ? `“${title}” ${by} पूरा करने के लिए आपके प्लान में है।` : `“${title}” is in your plan to finish ${by}.`);
  }
  return said.join(' ');
}
