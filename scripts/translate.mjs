/**
 * Fills in missing screen and call translations with Sarvam: `npm run translate`.
 * Reads every t('English', 'Hinglish') and say('English', 'हिन्दी') in src, keeps lines that are already
 * translated (so hand corrections are safe), and removes lines that are no longer used.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'src/data/i18n');
const LANGS = { hi: 'Hindi', bn: 'Bengali', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', mr: 'Marathi', od: 'Odia', pa: 'Punjabi', ta: 'Tamil', te: 'Telugu' };
const SCRIPT = { hi: /[\u0900-\u097F]/, mr: /[\u0900-\u097F]/, bn: /[\u0980-\u09FF]/, pa: /[\u0A00-\u0A7F]/, gu: /[\u0A80-\u0AFF]/, od: /[\u0B00-\u0B7F]/, ta: /[\u0B80-\u0BFF]/, te: /[\u0C00-\u0C7F]/, kn: /[\u0C80-\u0CFF]/, ml: /[\u0D00-\u0D7F]/ };
const BATCH = 24;

function collect() {
  const found = new Map();
  const add = (en, hint, spoken) => {
    if (!/[a-z]{2}/i.test(en.replace(/\{\d\}/g, ''))) return;
    if (!found.has(en) || (spoken && !found.get(en).spoken)) found.set(en, { hint: hint || found.get(en)?.hint || '', spoken });
  };
  const isText = (n) =>
    ts.isStringLiteralLike(n) || ts.isTemplateExpression(n) ||
    (ts.isParenthesizedExpression(n) && isText(n.expression)) ||
    (ts.isConditionalExpression(n) && isText(n.whenTrue) && isText(n.whenFalse));
  const texts = (n, spoken) => {
    if (ts.isStringLiteralLike(n)) return [n.text];
    if (ts.isParenthesizedExpression(n)) return texts(n.expression, spoken);
    if (ts.isConditionalExpression(n)) return [...texts(n.whenTrue, spoken), ...texts(n.whenFalse, spoken)];
    if (!ts.isTemplateExpression(n)) return [];
    let out = n.head.text;
    n.templateSpans.forEach((span, i) => {
      if (ts.isConditionalExpression(span.expression)) texts(span.expression, spoken).forEach((x) => add(x, '', spoken));
      out += `{${i}}${span.literal.text}`;
    });
    return [out];
  };
  const files = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  for (const file of files) {
    const source = ts.createSourceFile(file, fs.readFileSync(path.join(ROOT, 'src', file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const holdsPairs = /(sessionPlan|bookPick|PrimaryNavShell|NotThisOneDialog|FloatingVoiceDock|MyMemoryView|LandingPageView)\.tsx?$/.test(file);
    const visit = (n) => {
      let pair = null;
      let spoken = false;
      if (ts.isCallExpression(n) && n.arguments.length >= 2 && ['t', 'say', 'callLine'].includes(n.expression.getText())) {
        pair = n.arguments;
        spoken = n.expression.getText() !== 't';
      } else if (holdsPairs && ts.isArrayLiteralExpression(n) && n.elements.length === 2 && n.elements.every(isText)) {
        // Only pairs that are typed as [English, Hinglish]: both must read like words, not ids or units.
        pair = n.elements;
      }
      if (pair) {
        const en = texts(pair[0], spoken);
        const hints = texts(pair[1], spoken);
        en.forEach((x, i) => add(x, hints[i] || hints[0], spoken));
      }
      ts.forEachChild(n, visit);
    };
    visit(source);
  }
  // Model names in the footer stay as they are.
  for (const en of found.keys()) if (/^(sarvam|bulbul|saaras|mayura)[-:\w.]*$/.test(en)) found.delete(en);
  return found;
}

const env = fs.existsSync(path.join(ROOT, '.env')) ? fs.readFileSync(path.join(ROOT, '.env'), 'utf8') : '';
const key = process.env.SARVAM_API_KEY || env.match(/^SARVAM_API_KEY=["']?([^"'\n]+)/m)?.[1];

const prompt = (language) => `You translate a reading app called Mempa into ${language}, for ordinary people. Mempa is a friendly voice companion that calls people so they read a little each day.
- Write the way people really speak ${language} today: short, warm and simple, never formal or literary. Keep common English words such as book, call, timer, PDF, link, mic, camera, calendar in ${language} script or English, whichever is more usual.
- The name must stay exactly as "Mempa" in English letters, even in the middle of a sentence. Never spell it in another script. Keep every placeholder such as {0} exactly once each, placed where ${language} needs it. Keep quote marks and a leading comma if there is one.
- The person using the app: polite form, and never assume their gender. If ${language} verbs show gender, reword so they do not. Mempa speaks as a woman when she says "I".
- "spoken" lines are said aloud on a call. The rest are buttons and labels, so keep those as short as the English.
- "sense" is a Hindi version, only to show the meaning.
Return ONLY a JSON object from each id to its ${language} text.`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = new Set();

async function ask(lang, batch, attempt = 0) {
  const items = batch.map(([en, info], i) => ({ id: String(i), english: en, sense: info.hint, spoken: info.spoken }));
  const resp = await fetch('https://api.sarvam.ai/v2/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-subscription-key': key },
    body: JSON.stringify({
      model: 'sarvam-105b', reasoning_effort: 'none', response_format: { type: 'json_object' }, temperature: 0.2, max_tokens: 6000,
      messages: [{ role: 'system', content: prompt(LANGS[lang]) }, { role: 'user', content: JSON.stringify(items) }],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (resp.status === 429 && attempt < 6) {
    await wait(2000 * (attempt + 1) + Math.random() * 1500);
    return ask(lang, batch, attempt + 1);
  }
  if (!resp.ok) throw new Error(`Sarvam ${resp.status}`);
  const text = (await resp.json()).choices?.[0]?.message?.content || '';
  const out = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  const slots = (s) => (s.match(/\{\d\}/g) || []).sort().join();
  return batch.flatMap(([en], i) => {
    const line = String(out[String(i)] ?? '').trim();
    const isGood = line && (!en.includes('Mempa') || line.includes('Mempa')) && slots(line) === slots(en) && (SCRIPT[lang].test(line) || en.replace(/\{\d\}/g, '').length < 7);
    return isGood ? [[en, en.startsWith(',') && !line.startsWith(',') ? `, ${line}` : line]] : [];
  });
}

const lines = collect();
if (process.argv.includes('--list')) {
  for (const [en, info] of lines) console.log(`${info.spoken ? '* ' : '  '}${en}`);
  process.exit(0);
}
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2).filter((a) => LANGS[a]);
let isIncomplete = false;
await Promise.all(
  (only.length ? only : Object.keys(LANGS)).map(async (lang) => {
    const file = path.join(OUT, `${lang}.json`);
    const have = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    const done = Object.fromEntries([...lines.keys()].filter((en) => have[en]).map((en) => [en, have[en]]));
    for (let round = 0; round < 4; round++) {
      const missing = [...lines].filter(([en]) => !done[en]);
      if (!missing.length) break;
      if (!key) throw new Error('SARVAM_API_KEY is missing.');
      // One awkward line can spoil a whole answer, so each round asks for fewer at a time.
      const size = [BATCH, 8, 3, 1][round];
      const batches = [];
      for (let i = 0; i < missing.length; i += size) batches.push(missing.slice(i, i + size));
      for (let i = 0; i < batches.length; i += 2) {
        const results = await Promise.allSettled(batches.slice(i, i + 2).map((b) => ask(lang, b)));
        results.forEach((r) => r.status === 'fulfilled' ? r.value.forEach(([en, out]) => (done[en] = out)) : problems.add(String(r.reason?.message).slice(0, 120)));
      }
      fs.writeFileSync(file, `${JSON.stringify(done, null, 1)}\n`);
    }
    fs.writeFileSync(file, `${JSON.stringify(done, null, 1)}\n`);
    const left = [...lines.keys()].filter((en) => !done[en]);
    if (left.length) isIncomplete = true;
    console.log(`${lang}: ${Object.keys(done).length}/${lines.size}${left.length ? ` missing: ${left.slice(0, 5).join(' | ')}` : ''}`);
  }),
);
if (problems.size) console.log('Problems:', [...problems].join(' | '));
process.exit(isIncomplete ? 1 : 0);
