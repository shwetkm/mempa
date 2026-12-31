import { phonemize } from 'phonemizer';
import { getVerifiedSession } from '../_lib/authSession.js';
import { readJsonBody } from '../_lib/sarvamClient.js';

const PUNCTUATION = /(\s*[;:,.!?—…"“”()]+\s*)/;

/** Things the phoneme maker would read out letter by letter, or not at all. */
export function speakable(text) {
  return text
    .replace(/[*_#`~[\]{}<>|]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[«»]/g, '"')
    .replace(/\s[–-]\s|–/g, ' — ')
    .replace(/\b(\d{1,2}):00\b/g, '$1')
    .replace(/\b(\d{1,2}):0(\d)\b/g, '$1 oh $2')
    .replace(/\b(\d{1,2}):(\d{2})\b/g, '$1 $2')
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/\$(\d+)(?:\.(\d\d))?(?![\d.]*\d)/g, (_, n, cents) => `${n} ${n === '1' ? 'dollar' : 'dollars'}${Number(cents) ? ` and ${Number(cents)} cents` : ''}`)
    .replace(/(\d)%/g, '$1 percent')
    .replace(/(\d)\.(?=\d)/g, '$1 point ')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/\bDr\.(?=\s[A-Z])/g, 'Doctor')
    .replace(/\bMr\.(?=\s[A-Z])/g, 'Mister')
    .replace(/\bMrs\.(?=\s[A-Z])/g, 'Missus')
    .replace(/\bMs\.(?=\s[A-Z])/g, 'Miss')
    .replace(/\be\.g\./gi, 'for example')
    .replace(/\bi\.e\./gi, 'that is')
    // Names like Shweta are read out letter by letter otherwise.
    .replace(/\bShw(?=[aeiou])/g, 'Schw')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function phonemesOf(sentence) {
  const parts = await Promise.all(
    speakable(sentence)
      .split(PUNCTUATION)
      .map(async (part, i) => (i % 2 ? part : part.trim() ? (await phonemize(part, 'en-us')).join(' ') : '')),
  );
  return parts.join('').replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').replace(/(?<=nˈaɪn)ti(?!ː)/g, 'di').trim();
}

/**
 * POST {text}: how each sentence sounds in American English, for the voice that runs on the reader's own computer.
 * This stays on the server because eSpeak, inside phonemizer, is GPL and must not be shipped in the page.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!getVerifiedSession(req)) return res.status(401).json({ error: 'Please sign in first.' });
  const text = String(readJsonBody(req).text || '').slice(0, 900);
  const sentences = [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)].map((s) => s.segment).filter((s) => /[a-z0-9]/i.test(s));
  if (!sentences.length) return res.status(400).json({ error: 'Nothing to say.' });
  return res.status(200).json({ sentences: await Promise.all(sentences.map(phonemesOf)) });
}
