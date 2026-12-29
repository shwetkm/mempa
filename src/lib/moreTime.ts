/** How many more minutes someone asked for, when Mempa has just asked "a little more, or done for today?" */
export const MAX_MORE_MINUTES = 60;

const WORDS: Record<string, number> = {};
const add = (value: number, words: string) => words.split('|').forEach((w) => (WORDS[w.normalize('NFC')] = value));
add(1, 'one|a|ek|एक');
add(2, 'two|a couple of|do|दो');
add(3, 'three|teen|तीन');
add(4, 'four|char|chaar|चार');
add(5, 'five|paanch|panch|पांच|पाँच');
add(6, 'six|chhe|cheh|छह|छः|छे');
add(7, 'seven|saat|सात');
add(8, 'eight|aath|आठ');
add(9, 'nine|nau|नौ');
add(10, 'ten|das|दस');
add(12, 'twelve|barah|बारह');
add(15, 'fifteen|pandrah|पंद्रह|पन्द्रह');
add(20, 'twenty|bees|बीस');
add(25, 'twenty five|pachees|पच्चीस');
add(30, 'thirty|half an hour|half hour|aadha ghanta|aadhe ghante|आधा घंटा|आधा घंटे|आधे घंटे|tees|तीस');
add(40, 'forty|chalis|चालीस');
add(45, 'forty five|paintalis|पैंतालीस');
add(60, 'sixty|an hour|one hour|1 hour|ek ghanta|ek ghante|एक घंटा|एक घंटे|1 घंटा|1 ghanta|saath|साठ');

const either = (words: string[]) => [...words].sort((a, b) => b.length - a.length).join('|');
const NUMBER = `\\d{1,3}|${either(Object.keys(WORDS))}`;
const BEFORE = 'yes|yeah|ok|okay|sure|no|just|only|maybe|give me|add|for|another|read|read for|i want|i need|i will read|i ll read|let s do|let s read|please|haan|ji|theek hai|bas|aur|mujhe|हाँ|हां|जी|ठीक है|नहीं|बस|और|मुझे|थोड़ा|थोड़ा और';
const AFTER = 'more|extra|longer|please|and|aur|padhenge|padhna hai|padhte hain|chahiye|do|de do|kar do|bas|ji|और|पढ़ेंगे|पढ़ूँगा|पढ़ूंगा|पढ़ूँगी|पढ़ूंगी|पढ़ना है|पढ़ते हैं|चाहिए|दो|दे दो|कर दो|बस|जी';
const MINUTES = 'minutes?|mins?|minute|मिनट|मिनिट|मिनट्स';
// The whole reply has to be about the time. "Remind me in 10 minutes" is not, and goes to the agent.
const REPLY = new RegExp(
  `^(?:(?:${BEFORE}) )*(${NUMBER})(?: (?:more|और|aur))?( (?:${MINUTES}))?(?: (?:${AFTER}))*$`.normalize('NFC'),
  'iu',
);

const clamp = (minutes: number) => Math.min(MAX_MORE_MINUTES, Math.max(1, Math.round(minutes)));

export function minutesAsked(text: string): number | null {
  const clean = text
    .normalize('NFC')
    .toLowerCase()
    // Indian digits: ५ and 5 are the same number.
    .replace(/[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/g, (d) => String((d.charCodeAt(0) - 0x66) & 0xf))
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
  const found = clean.match(REPLY);
  if (!found) return null;
  const isDigits = /^\d+$/.test(found[1]);
  const minutes = isDigits ? Number(found[1]) : WORDS[found[1]];
  // "do" and "a" are also ordinary words, so a small number in words needs "minutes" after it.
  if (!minutes || (!isDigits && minutes < 30 && !found[2])) return null;
  return clamp(minutes);
}

const CHOICES = [2, 3, 5, 10, 15, 20, 30, 45, MAX_MORE_MINUTES];
export const fewerMinutes = (now: number) => [...CHOICES].reverse().find((m) => m < now) ?? now;
export const moreMinutes = (now: number) => CHOICES.find((m) => m > now) ?? now;
