// Records the lines Mempa says when a reader drifts off, so they cost nothing each time. Only new or changed lines are recorded.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { speechPayload } from '../api/_lib/speech.js';
import { SPOKEN_LANGUAGES } from '../api/_lib/voices.js';
import { clipName, everyNudgeLine } from '../src/lib/nudgeLines.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'public/nudge');
const LIST = path.join(ROOT, 'src/data/nudgeClips.json');
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
const key = process.env.SARVAM_API_KEY || read(path.join(ROOT, '.env')).match(/^SARVAM_API_KEY=["']?([^"'\n]+)/m)?.[1];
const VOICES = [...read(path.join(ROOT, 'src/lib/languages.ts')).matchAll(/'(\w+_enhi_companion)'/g)].map((m) => m[1]);

const jobs = SPOKEN_LANGUAGES.flatMap((code) => {
  const lang = code.slice(0, 2);
  const words = lang === 'en' || lang === 'hi' ? null : JSON.parse(read(path.join(ROOT, `src/data/i18n/${lang}.json`)));
  const lines = everyNudgeLine((en, hi) => (lang === 'en' ? en : lang === 'hi' ? hi : words[en]));
  const voices = words ? ['own'] : [...new Set(VOICES)];
  return voices.flatMap((voice) => lines.map((text) => ({ code, voice, text, name: clipName(code, voice, text) })));
});
if (jobs.some((j) => !j.text)) throw new Error('A line has no translation yet. Run npm run translate first.');

async function record({ code, voice, text, name }, attempt = 0) {
  const resp = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-subscription-key': key },
    body: JSON.stringify(speechPayload({ text, languageCode: code, voiceLanguage: code, speaker: voice, model: 'bulbul:v4-flash', talk: true })),
    signal: AbortSignal.timeout(30_000),
  });
  if ((resp.status === 429 || resp.status >= 500) && attempt < 4) {
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    return record({ code, voice, text, name }, attempt + 1);
  }
  if (!resp.ok) throw new Error(`${name}: ${resp.status} ${(await resp.text()).slice(0, 160)}`);
  const audio = (await resp.json()).audios?.[0];
  if (!audio) throw new Error(`${name}: no audio`);
  // Plenty for one voice, and a third of the size.
  const mp3 = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-ac', '1', '-b:a', '64k', '-f', 'mp3', 'pipe:1'], { input: Buffer.from(audio, 'base64') });
  fs.writeFileSync(path.join(OUT, `${name}.mp3`), mp3);
}

fs.mkdirSync(OUT, { recursive: true });
const has = (j) => fs.existsSync(path.join(OUT, `${j.name}.mp3`));
const queue = jobs.filter((j) => !has(j));
const total = queue.length;
if (total && !key) throw new Error('SARVAM_API_KEY is missing.');
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = queue.shift()); ) await record(job).catch((err) => console.log(err.message));
}));
for (const file of fs.readdirSync(OUT)) if (!jobs.some((j) => `${j.name}.mp3` === file)) fs.rmSync(path.join(OUT, file));
fs.writeFileSync(LIST, `${JSON.stringify(jobs.filter(has).map((j) => j.name).sort(), null, 1)}\n`);
if (process.argv.includes('--list')) for (const j of jobs) console.log(JSON.stringify(j));
console.log(`${jobs.filter(has).length} of ${jobs.length} lines ready, ${total} were new`);
process.exit(jobs.every(has) ? 0 : 1);
