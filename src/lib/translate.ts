import type { Lang } from './languages';

/** English line -> translation. `{0}` marks a part that changes, such as a number or a title. */
type Lines = Record<string, string>;
type Pattern = { re: RegExp; order: number[]; out: string };
type Dictionary = { exact: Map<string, string>; patterns: Pattern[] };

const files = import.meta.glob<{ default: Lines }>('../data/i18n/*.json');
const loaded = new Map<Lang, Dictionary>();
const loading = new Map<Lang, Promise<void>>();

export function buildDictionary(lines: Lines): Dictionary {
  const exact = new Map<string, string>();
  const patterns: Array<Pattern & { weight: number }> = [];
  for (const [en, out] of Object.entries(lines)) {
    if (!/\{\d\}/.test(en)) {
      exact.set(en, out);
      continue;
    }
    const order: number[] = [];
    const source = en
      .split(/(\{\d\})/)
      .map((piece) => {
        const slot = piece.match(/^\{(\d)\}$/);
        if (!slot) return piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        order.push(Number(slot[1]));
        return '([\\s\\S]+?)';
      })
      .join('');
    patterns.push({ re: new RegExp(`^${source}$`), order, out, weight: en.replace(/\{\d\}/g, '').length });
  }
  // The most specific line wins.
  patterns.sort((a, b) => b.weight - a.weight);
  return { exact, patterns };
}

export function translateWith(dictionary: Dictionary, text: string, depth = 0): string | null {
  const exact = dictionary.exact.get(text);
  if (exact !== undefined) return exact;
  for (const { re, order, out } of dictionary.patterns) {
    const found = text.match(re);
    if (!found) continue;
    return out.replace(/\{(\d)\}/g, (_, slot) => {
      const value = found[order.indexOf(Number(slot)) + 1] ?? '';
      // Parts such as "in the evening" have their own line. Titles and numbers stay as they are.
      return depth < 2 ? dictionary.exact.get(value) ?? value : value;
    });
  }
  // Reasons are built from short clauses: "You are 10% in, and it fits your goal: …."
  if (depth === 0 && text.endsWith('.')) {
    const done = translateClauses(dictionary, text.slice(0, -1));
    if (done) return `${done}.`;
  }
  return null;
}

/** A goal can contain ", and " itself, so every place to split is tried. */
function translateClauses(dictionary: Dictionary, text: string): string | null {
  const one = (clause: string) =>
    // Clauses are stored in lower case. Trying that first stops "{0} minutes" from claiming the whole sentence.
    translateWith(dictionary, clause.charAt(0).toLowerCase() + clause.slice(1), 1) ??
    translateWith(dictionary, clause, 1);
  for (let at = text.indexOf(', and '); at !== -1; at = text.indexOf(', and ', at + 1)) {
    const first = one(text.slice(0, at));
    const rest = first && translateClauses(dictionary, text.slice(at + 6));
    if (rest) return `${first}, ${rest}`;
  }
  return one(text);
}

export function loadTranslations(lang: Lang): Promise<void> {
  if (lang === 'en' || loaded.has(lang)) return Promise.resolve();
  const file = files[`../data/i18n/${lang}.json`];
  if (!file) return Promise.resolve();
  const existing = loading.get(lang);
  if (existing) return existing;
  const job = file()
    .then((m) => void loaded.set(lang, buildDictionary(m.default)))
    // Offline: English for now, and it tries again next time.
    .catch(() => undefined)
    .finally(() => loading.delete(lang));
  loading.set(lang, job);
  return job;
}

export function translate(text: string, lang: Lang): string {
  const dictionary = loaded.get(lang);
  return (dictionary && translateWith(dictionary, text)) ?? text;
}
