/**
 * Two things a reader must be able to rely on, whatever the model does on a given turn:
 * "open it" opens the book Mempa just suggested, and a stated goal is saved in the reader's own words.
 */
import { applyCallTimeRules } from './callTimeRules.js';
import { spokenClockTime } from './clockTime.js';

const words = (s) =>
  String(s || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
const setOf = (s) => new Set(words(s));

const OPEN = setOf(
  'open start read begin खोलो खोल खोलिए खोलें खोलना शुरू पढ़ते पढ़ो पढ़ें पढ़ना पढ़ लेते kholo khol kholiye shuru padhte padho padhna padhein ओपन स्टार्ट',
);
const YES = setOf('yes yeah yep sure ok okay fine हाँ हां जी ठीक चलो चलिए haan han haa ji theek thik chalo ओके');
const FILLER = setOf(
  'it this that one please the now let s lets go ahead do then इसे इसको उसे उसको वो वह वही यही यह ये है हैं करो कर करें करते दो दीजिए अब तो फिर भी से ही ise isko use usko wo woh wahi yahi yeh hai hain karo kar karein karte do dijiye ab toh to phir se hi',
);

const isOnly = (message, main, extra) => {
  const w = words(message);
  return w.length > 0 && w.length <= 7 && w.some((x) => main.has(x)) && w.every((x) => main.has(x) || extra.has(x));
};
/** "Open करो", "हाँ, इसे खोलो": asks to open, but names no book. */
export const isBareOpen = (message) => isOnly(message, OPEN, new Set([...FILLER, ...YES]));
export const isBareYes = (message) => isOnly(message, YES, FILLER);

const aliasesOf = (book) =>
  String(book?.title || '')
    .split(/[:(){}·|–—]/)
    .map((p) => words(p).join(' ').replace(/^the /, ''))
    .filter((p) => p.length >= 4);
const mentions = (text, book) => {
  const t = ` ${words(text).join(' ')} `;
  return aliasesOf(book).some((a) => t.includes(` ${a} `));
};

const SET_ASIDE_RE = /अलग रख|हटा|छोड़|set aside|put (?:it )?away|skip|alag rakh|hata/iu;
const START_RE = /शुरू|पढ़|खोल|start|read|open|shuru|padh|khol/iu;

/** The book Mempa last put forward, and whether it asked to start it. */
export function findSuggestedBook(priorTurns, books) {
  const mempaTurns = (priorTurns || []).filter((t) => t.role === 'assistant').slice(-3).reverse();
  for (const [age, turn] of mempaTurns.entries()) {
    const sentences = String(turn.content || '')
      .replace(/\[Completed actions:[\s\S]*$/, '')
      .normalize('NFC')
      .split(/(?<=[।.!?？])\s+/)
      .filter((s) => !SET_ASIDE_RE.test(s));
    const find = (s) => (books || []).find((b) => mentions(s, b));
    const asked = sentences.find((s) => /[?？]/.test(s) && find(s));
    const named = asked || sentences.find(find);
    if (named) {
      const lastSentence = sentences[sentences.length - 1] || '';
      const asksToStart = age === 0 && /[?？]/.test(lastSentence) && START_RE.test(lastSentence);
      return { book: find(named), asksToStart };
    }
  }
  return null;
}

const WANT_RE = /चाहत[ाीे]|\bchaht[aie]\b|\bwant to\b|\bwould like to\b|\bmy goal\b|\bmera (?:goal|lakshya)\b|मेरा (?:goal|लक्ष्य|गोल)/iu;
const GROW_RE = /सीख|समझ|सुधार|बेहतर|बनना|\bseekh|\bsamajh|\bsudhar|\bbehtar|\bban ?na\b|\blearn\b|\bunderstand\b|\bimprove\b|\bbecome\b|\bbetter\b|\bgoal\b|लक्ष्य|गोल/iu;
const NOT_A_GOAL_RE =
  /[?？]|नहीं चाह|nahi chah|\bdon'?t want\b|\bthis\b|\bchapter\b|\bpage\b|\bparagraph\b|\bbook\b|\bkitaab\b|(?:^|\s)(?:इस|इसे|इसको|यह|ये)(?=\s)|चैप्टर|पेज|किताब/iu;

/** "मैं पैसे बचाना सीखना चाहता हूँ" is a goal. "I want to understand this page" is not. */
export function detectStatedGoal(message) {
  const text = String(message || '').normalize('NFC').trim();
  if (text.length < 10 || text.length > 200) return null;
  return WANT_RE.test(text) && GROW_RE.test(text) && !NOT_A_GOAL_RE.test(text) ? text : null;
}

const shortTitle = (book) => String(book.title).split(/[:(·]/)[0].trim();

/** Follows the conversation, because "Okay" and "Open करो" say little about the reader's language. */
const ruleLanguage = (code) => (code === 'hi-IN' ? 'hi' : code === 'en-IN' ? 'en' : 'other');

/** Says honestly whether the shelf has something for a new goal. Null keeps the model's own reply. */
function getGoalReply(goalMatch, books, lang) {
  if (!goalMatch || lang === 'other') return null;
  const best = [...goalMatch].sort((a, b) => b.strength - a.strength)[0];
  const book = best && best.strength >= 2 ? books.find((b) => b.id === best.bookId) : null;
  if (book) {
    return lang === 'hi'
      ? `याद रखूँगी। इसके लिए आपकी shelf पर ${shortTitle(book)} है। शुरू करें?`
      : `I will remember that. ${shortTitle(book)} on your shelf can help. Shall we start it?`;
  }
  return lang === 'hi'
    ? 'याद रखूँगी। अभी आपकी shelf पर इस बारे में कोई किताब नहीं है। ऊपर Add दबाकर कोई link या PDF जोड़ सकते हैं।'
    : 'I will remember that. Nothing on your shelf is really about it yet. You can add a link or PDF with the Add button.';
}

/** Mempa speaks as a woman. The model slips now and then, so its own verbs are corrected here. */
export function speakAsMempa(text) {
  return String(text || '')
    .replace(/(?<=[\u0900-\u097F]\s)रहा हूँ|(?<=[\u0900-\u097F]\s)रहा हूं/gu, 'रही हूँ')
    .replace(/(सक|चाह|कर|समझ|दे|बता|जान|रख)ता (हूँ|हूं)/gu, '$1ती हूँ')
    .replace(/([\u0900-\u097F])(ूँगा|ूंगा|ऊँगा|ऊंगा)(?![\u0900-\u0963])/gu, (_, before, end) => `${before}${end.slice(0, -1)}ी`)
    .replace(/\b(raha) (hoon|hun|hu)\b/giu, 'rahi $2')
    .replace(/\b(kar|de|bata|rakh|khol|le|pooch|puch)(u|oo)nga\b/giu, '$1$2ngi');
}

/** "I want to read this daily" is a request for the daily call, not for a plan with a finish date. */
const DAILY = /\b(daily|every ?day|each day|roz|rozana|har din)\b|रोज़|रोज|हर दिन|डेली|प्रतिदिन/iu;
const READ_OR_CALL = /\b(read|reading|call|remind|padh\w*|yaad dila\w*)\b|पढ़|पढ|कॉल|फ़ोन|फोन|रिमाइंड|याद दिला/iu;
const FINISH_BY = /\b(finish|complete|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday|next)|khatam)\b|खत्म|ख़त्म|पूरी|पूरा|तक/iu;
const REFUSES = /\b(don'?t|do not|stop|cancel|mat|nahi|nahin)\b|मत|नहीं|बंद/iu;
const ASKS_TO_BE_CALLED = /\b(call|remind|yaad dila\w*)\b|कॉल|फ़ोन|फोन|रिमाइंड|याद दिला/iu;
/** "Only 6 minutes a day" sets how much the plan holds. It does not ask for a call. */
export const minutesADay = (message) => {
  const said = String(message || '').normalize('NFC');
  const minutes = said.match(/(\d{1,2})\s*(?:-\s*)?(?:min\w*|मिनट)/iu);
  return minutes && (DAILY.test(said) || /\b(a|per) day\b/i.test(said)) && !ASKS_TO_BE_CALLED.test(said) && !FINISH_BY.test(said) && !/[?？]\s*$/.test(said.trim()) ? Number(minutes[1]) || null : null;
};
export const wantsDailyCall = (message) => {
  const said = String(message || '').normalize('NFC');
  if (minutesADay(said)) return false;
  const has = (re) => re.test(said) || re.test(said.normalize('NFD'));
  return has(DAILY) && has(READ_OR_CALL) && !has(FINISH_BY) && !REFUSES.test(said) && !/[?？]\s*$/.test(said.trim());
};

const OPENERS = new Set(['open_book', 'start_reading_session']);

/** Only a short, plain request about the open book. A named day, a question or a refusal is left to the agent. */
export function asksToStart(message) {
  const said = String(message || '').normalize('NFC').trim();
  if (said.split(/\s+/).length > 9 || /[?？]\s*$/.test(said) || REFUSES.test(said) || DAILY.test(said) || NAMED_DAY.some(([, day]) => day.test(said)) || /\d\s*(?:बजे|baje|am\b|pm\b|:)|\bby\b|बाद|\blater\b/iu.test(said)) return null;
  if (!/\bstart (?:reading|a (?:session|sitting)|my (?:session|reading))\b|\blet'?s (?:start )?read(?:ing)?\b|\bpadhna shuru\b|पढ़ना शुरू|पढ़ना शुरू/iu.test(said)) return null;
  const minutes = Number(said.match(/(\d{1,2})\s*-?\s*(?:min\w*|मिनट)/iu)?.[1]);
  return { minutes: minutes >= 1 ? minutes : null };
}

const PUT_OFF_LINE = /PUT OFF \d+ TIMES: "([^"]*)" \(bookId="([^"]+)"\)/g;
const ASKED_PUT_OFF = /Does it feel too long, or is it not for now|लंबी लग रही है, या अभी नहीं पढ़नी/u;
const TOO_LONG = /\b(too )?(long|big|lamb[ai]|bada|badi)\b|लंब|लम्ब|बड़ी|बड़ा/iu;
const NOT_NOW = /\bnot (for )?(now|right now)\b|don'?t want|\b(abhi nahi|leave it|drop it|skip it)\b|अभी नहीं|नहीं पढ़नी|छोड़/iu;
const WAS_BUSY = /\b(busy|no time|time nahi|just time|neither)\b|समय|टाइम|बिज़ी|बिजी|व्यस्त/iu;
const NAMED_DAY = [
  ['tomorrow', /\b(tomorrow|kal)\b|कल/iu], ['sun', /\bsunday\b|रविवार|संडे/iu], ['mon', /\bmonday\b|सोमवार|मंडे/iu], ['tue', /\btuesday\b|मंगलवार|ट्यूज़डे/iu],
  ['wed', /\bwednesday\b|बुधवार|वेडनेसडे/iu], ['thu', /\bthursday\b|गुरुवार|थर्सडे/iu], ['fri', /\bfriday\b|शुक्रवार|फ्राइडे/iu], ['sat', /\bsaturday\b|शनिवार|सैटरडे/iu],
];

/** A book that keeps being moved is asked about once, and the answer is read here, so neither is left to the model. */
export function applyPutOffRules({ message, tools, text, lang, weekPlan, lastMempaTurn }) {
  const said = String(message || '').normalize('NFC');
  const putOff = [...String(weekPlan || '').matchAll(PUT_OFF_LINE)].map(([, title, id]) => ({ title, id }));

  if (ASKED_PUT_OFF.test(lastMempaTurn) && lang !== 'other') {
    const book = putOff.find((b) => lastMempaTurn.includes(b.title));
    const action = !book ? null : TOO_LONG.test(said) ? 'shorter' : WAS_BUSY.test(said) ? 'keep' : NOT_NOW.test(said) ? 'later' : null;
    if (action) {
      const replies = {
        shorter: ['Then we will read it 5 minutes at a time.', 'ठीक है, इसे एक बार में बस 5 मिनट पढ़ेंगे।'],
        later: ['No problem. I have taken it out of your plan. Bring it back any time.', 'कोई बात नहीं। मैंने इसे plan से हटा दिया है। जब चाहें, वापस ले आइए।'],
        keep: ['That happens. I will keep it where it is.', 'ऐसा होता है। यह plan में वहीं रहेगी।'],
      }[action];
      return { tools: [{ tool: 'plan_reading', args: { action, bookId: book.id } }], text: replies[lang === 'hi' ? 1 : 0] };
    }
  }

  // "Move it to Saturday" names a day, so it must never take the book out of the plan.
  const day = NAMED_DAY.find(([, re]) => re.test(said))?.[0];
  const next = tools.map((t) => (day && t.tool === 'plan_reading' && t.args?.action === 'later' ? { ...t, args: { ...t.args, action: 'move', day, date: undefined } } : t));

  const moved = next.find((t) => t.tool === 'plan_reading' && t.args?.action === 'move');
  const book = moved && putOff.find((b) => b.id === moved.args.bookId);
  if (book && lang !== 'other') {
    const first = lang === 'hi' ? `ठीक है, ${book.title} का दिन बदल दिया।` : `Done, I have moved ${book.title}.`;
    const question = lang === 'hi' ? 'यह कई बार आगे बढ़ चुकी है। लंबी लग रही है, या अभी नहीं पढ़नी?' : 'It has moved a few times now. Does it feel too long, or is it not for now?';
    return { tools: next, text: `${first} ${question}` };
  }
  return { tools: next, text };
}

export function applyConversationRules({ language = 'en-IN', weekPlan = '', message, surface, activeBook, books, priorTurns, toolCalls, reply, goalMatch = null, sessionInProgress = false, isReading = false, callContext = '' }) {
  let tools = [...toolCalls];
  let text = reply;
  const lang = ruleLanguage(language);

  const goal = detectStatedGoal(message);
  if (goal) {
    tools = tools.filter((t) => !(t.tool === 'save_memory' && String(t.args?.facet || '').toLowerCase() === 'priority'));
    tools.push({
      tool: 'save_memory',
      args: { category: 'personal', facet: 'priority', content: goal.replace(/[।.!]+$/, ''), evidenceQuote: goal },
    });
    text = getGoalReply(goalMatch, books, lang) || text;
  }

  const perDay = minutesADay(message);
  if (perDay) {
    tools = tools.filter((t) => !['set_reading_commitment', 'update_preferences', 'schedule_call', 'plan_reading', ...OPENERS].includes(t.tool));
    tools.push({ tool: 'plan_reading', args: { action: 'minutes', minutes: perDay } });
  }

  if (wantsDailyCall(message)) {
    const asked = tools.find((t) => t.tool === 'update_preferences')?.args || {};
    const times = Array.isArray(asked.reminderTimes) && asked.reminderTimes.length > 0 ? asked.reminderTimes : null;
    const time = spokenClockTime(message) || asked.reminderTime;
    const isNow = /\b(now|abhi)\b|अभी/iu.test(message);
    tools = tools.filter((t) => !['set_reading_commitment', 'update_preferences', 'schedule_call'].includes(t.tool) && (isNow || !OPENERS.has(t.tool)));
    tools.push({ tool: 'update_preferences', args: { remindersEnabled: true, ...(times ? { reminderTimes: times } : time ? { reminderTime: time } : {}) } });
    ({ tools, text } = applyCallTimeRules({ message, tools, text, lang, callContext }));
    if (/Phone: number needed/.test(callContext) && tools.some((t) => t.tool === 'update_preferences')) {
      if (lang === 'hi') text = 'बढ़िया! Screen पर time और अपना number डाल दीजिए, मैं रोज़ call करूँगी।';
      if (lang === 'en') text = 'Lovely. Put your time and number on the screen, and I will call you every day.';
    }
  } else {
    ({ tools, text } = applyCallTimeRules({ message, tools, text, lang, callContext }));
  }

  // A plain "okay" must not start a quiz nobody offered.
  const lastMempaTurn = [...(priorTurns || [])].reverse().find((t) => t.role === 'assistant')?.content || '';
  ({ tools, text } = applyPutOffRules({ message, tools, text, lang, weekPlan, lastMempaTurn }));
  const quizOffered = sessionInProgress || /याद|पूछ|remember|recall|quiz|ask you/iu.test(lastMempaTurn.replace(/याद रख/g, ''));
  if (isBareYes(message) && !quizOffered) tools = tools.filter((t) => t.tool !== 'start_recall');

  // While someone is reading, time is added only when they bring it up.
  const talksAboutTime = /\d|minute|मिनट|\bmin\b|\bmore\b|\bless\b|longer|shorter|\btime\b|और|थोड़ा|कम|समय|\baur\b|thoda|\bkam\b/iu.test(message.normalize('NFC'));
  if (sessionInProgress && activeBook && !talksAboutTime && !isBareYes(message)) {
    const kept = tools.filter((t) => !(t.tool === 'start_reading_session' && t.args?.bookId === activeBook.id));
    if (kept.length < tools.length) {
      tools = kept;
      const withoutOffer = text.replace(/(?<=[।.!])\s*[^।.!?？]*[?？]\s*$/u, '').trim();
      if (withoutOffer && !tools.length) text = withoutOffer;
    }
  }

  // "Start reading this for 5 minutes" always starts the timer, even when the model only says it has.
  const start = asksToStart(message);
  if (start && activeBook && !sessionInProgress && !tools.length) {
    tools.push({ tool: 'start_reading_session', args: { bookId: activeBook.id, ...(start.minutes ? { minutes: start.minutes } : {}) } });
  }

  // Mid-page, a closing question pulls people out of the book.
  if (isReading && !tools.length) {
    const statement = text.replace(/(?<=[।.!])\s*[^।.!?？]*[?？]\s*$/u, '').trim();
    if (statement) text = statement;
  }

  // The reason decides how long a book rests, so take it from what the reader said.
  const reason = /boring|bore|बोर|उबाऊ/iu.test(message)
    ? 'boring'
    : /\bhard\b|difficult|mushkil|kathin|मुश्किल|कठिन/iu.test(message)
      ? 'hard'
      : null;
  if (reason) tools = tools.map((t) => (t.tool === 'skip_book' ? { ...t, args: { ...t.args, reason } } : t));

  const suggestion = findSuggestedBook(priorTurns, books);
  const isOnScreen = surface === 'reader' && suggestion?.book?.id === activeBook?.id;
  if (suggestion && !isOnScreen) {
    const otherWork = tools.some((t) => !OPENERS.has(t.tool));
    const agreed = isBareYes(message) && suggestion.asksToStart && !otherWork;
    if (isBareOpen(message) || agreed) {
      const minutes = tools.find((t) => t.tool === 'start_reading_session')?.args?.minutes;
      tools = tools.filter((t) => !OPENERS.has(t.tool));
      tools.push({
        tool: 'start_reading_session',
        args: { bookId: suggestion.book.id, ...(minutes ? { minutes } : {}) },
      });
      const title = shortTitle(suggestion.book);
      if (!mentions(text, suggestion.book)) text = lang === 'hi' ? `ठीक है, ${title} खोल रही हूँ।` : lang === 'en' ? `Okay, opening ${title}.` : `${title}.`;
    }
  }
  return { toolCalls: tools, reply: speakAsMempa(text) };
}
