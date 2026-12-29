import { MORNING } from './clockTime.js';

const MAX_TIMES = 3;
const MIN_GAP = 60;
const isTime = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const minuteOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const tidy = (times) => [...new Set(times.filter(isTime))].sort();
const clash = (a, b) => {
  const gap = Math.abs(minuteOf(a) - minuteOf(b));
  return a !== b && Math.min(gap, 1440 - gap) < MIN_GAP;
};
const hasClash = (times) => times.some((a) => times.some((b) => clash(a, b)));

const CHANGES_SOME = /\b(also|too|add|another|keep|stop|remove|cancel|instead|except|bhi|aur ek|hata\w*|band)\b|भी|और एक|हटा|बंद|रखो|जोड़/iu;
const AFTER = /^\s*(a\.?m\b\.?|p\.?m\b\.?|(?:in the )?(?:morning|afternoon|evening)|at night|at noon)/iu;
/** Every clock time in "8 AM, 1 PM and 9 PM" or "सुबह 8 बजे और रात 9 बजे". */
function namedTimes(message) {
  const said = String(message || '');
  const found = [...said.matchAll(/(?<![\d:])(\d{1,2})(?::([0-5]\d))?(?![\d:])(?!\s*(?:min|मिनट|page|पेज))/giu)].filter((m) => Number(m[1]) <= 23);
  // English puts the part of the day after the hour. The Indian languages put it before.
  const parts = found.map((m, i) => {
    const after = said.slice(m.index + m[0].length).match(AFTER)?.[1];
    if (after) return /^a\.?m|morning/iu.test(after) ? 'am' : 'pm';
    const start = i ? found[i - 1].index + found[i - 1][0].length : 0;
    return MORNING.test(said.slice(start, m.index).replace(AFTER, '')) ? 'am' : null;
  });
  return found.map((m, i) => {
    // "8 and 9 PM": the first takes its part of the day from the second.
    const next = found[i + 1];
    const isJoined = next && /^\s*(,|and|or|&)\s*$/iu.test(said.slice(m.index + m[0].length, next.index));
    const part = parts[i] || (isJoined && parts[i + 1]) || 'pm';
    let hour = Number(m[1]);
    if (hour >= 1 && hour <= 11 && part === 'pm') hour += 12;
    if (hour === 12 && part === 'am') hour = 0;
    return `${String(hour).padStart(2, '0')}:${m[2] || '00'}`;
  });
}

const PARTS = (h) => (h < 4 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात');
function inWords(times, lang) {
  const each = times.map((t) => {
    const [h, m] = t.split(':').map(Number);
    const clock = `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
    return lang === 'hi' ? `${PARTS(h)} ${clock} बजे` : `${clock} ${h < 12 ? 'AM' : 'PM'}`;
  });
  return new Intl.ListFormat(`${lang}-IN`, { type: 'conjunction' }).format(each);
}

/** Up to three calls a day. What is set and what Mempa says about it come from the same list, never from a guess. */
export function applyCallTimeRules({ message, tools, text, lang, callContext }) {
  const asks = tools.filter((t) => t.tool === 'update_preferences' && (Array.isArray(t.args?.reminderTimes) || t.args?.reminderTime));
  if (!asks.length || asks.some((t) => t.args.remindersEnabled === false)) return { tools, text };
  const args = Object.assign({}, ...tools.filter((t) => t.tool === 'update_preferences').map((t) => t.args));
  const current = tidy((String(callContext).match(/Daily call: on at ([\d:, ]+)/)?.[1] || '').split(/[, ]+/));

  let times = Array.isArray(args.reminderTimes) ? tidy(args.reminderTimes) : [];
  const named = tidy(namedTimes(message));
  if (named.length > 1 && !CHANGES_SOME.test(String(message))) times = named;
  else if (!times.length && isTime(args.reminderTime)) times = current.length > 1 ? tidy([...current, args.reminderTime]) : [args.reminderTime];
  // A time from before gives way to a new one right next to it.
  const added = times.filter((t) => !current.includes(t));
  times = times.filter((t) => added.includes(t) || !added.some((a) => clash(a, t)));

  const rest = tools.filter((t) => t.tool !== 'update_preferences');
  const { reminderTime: _one, reminderTimes: _all, ...others } = args;
  if (!times.length) return { tools: Object.keys(others).length ? [...rest, { tool: 'update_preferences', args: others }] : rest, text };
  if (times.length > MAX_TIMES || hasClash(times)) {
    const isMany = times.length > MAX_TIMES;
    const ask = {
      en: isMany ? 'I can call you three times a day at most. Which times shall I keep?' : 'I need at least an hour between two calls. Which times would you like?',
      hi: isMany ? 'मैं दिन में ज़्यादा से ज़्यादा तीन बार call कर सकती हूँ। कौन से time रखूँ?' : 'दो calls के बीच कम से कम एक घंटा चाहिए। कौन से time रखूँ?',
    }[lang];
    return { tools: rest, text: ask || text };
  }
  const said = {
    en: `Done. I will call you every day at ${inWords(times, 'en')}.`,
    hi: `ठीक है। मैं रोज़ ${inWords(times, 'hi')} call करूँगी।`,
  }[lang];
  return { tools: [...rest, { tool: 'update_preferences', args: { ...others, remindersEnabled: true, reminderTimes: times } }], text: said || text };
}
