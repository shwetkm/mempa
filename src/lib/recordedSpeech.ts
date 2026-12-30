import clips from '../data/nudgeClips.json';
import { clipName } from './nudgeLines';

const known = new Set<string>(clips);
const isBilingual = (code: string) => code === 'en-IN' || code === 'hi-IN';

/** A line that was recorded ahead of time, as base64. Null means it has to be spoken live. */
export async function recordedSpeech(params: { text: string; languageCode: string; voiceLanguage: string; speaker: string }): Promise<string | null> {
  const { text, languageCode, voiceLanguage, speaker } = params;
  // English inside a Tamil talk is read by the Tamil voice, and that was not recorded.
  if (isBilingual(languageCode) ? !isBilingual(voiceLanguage) : languageCode !== voiceLanguage) return null;
  const name = clipName(languageCode, isBilingual(languageCode) ? speaker : 'own', text.trim());
  if (!known.has(name)) return null;
  try {
    const resp = await fetch(`${import.meta.env.BASE_URL}nudge/${name}.mp3`, { signal: AbortSignal.timeout(4000) });
    if (!resp.ok || !resp.headers.get('content-type')?.startsWith('audio/')) return null;
    const bytes = new Uint8Array(await resp.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary);
  } catch {
    return null;
  }
}
