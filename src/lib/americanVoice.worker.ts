import * as ort from 'onnxruntime-web/webgpu';
import vocab from '../data/kokoroVocab.json';

/** Kokoro, an open-source voice (Apache 2.0). It runs on the reader's graphics chip, away from the page so nothing stutters. */
const VERSION = 'mempa-american-voice-1';
const PARTS = ['kokoro.0', 'kokoro.1', 'kokoro.2', 'kokoro.3'];
const SIZE = 82_963_871;
const RATE = 24_000;
const LONGEST = 500;

type Ask = { id: number; load: string } | { id: number; say: string };
let session: ort.InferenceSession | null = null;
let style = new Float32Array();

async function download(base: string, onBytes: (n: number) => void) {
  const store = await caches.open(VERSION);
  // An older voice is of no use to anyone.
  for (const key of await caches.keys()) if (key.startsWith('mempa-american-voice-') && key !== VERSION) await caches.delete(key);
  const get = async (name: string) => {
    const url = new URL(`voice/${name}`, base).href;
    const kept = await store.match(url);
    if (kept) return new Uint8Array(await kept.arrayBuffer());
    const resp = await fetch(url);
    if (!resp.ok || !resp.body || resp.headers.get('content-type')?.includes('text/html')) throw new Error(`${name}: ${resp.status}`);
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    const reader = resp.body.getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      chunks.push(next.value);
      onBytes(next.value.length);
    }
    const whole = new Blob(chunks);
    await store.put(url, new Response(whole));
    return new Uint8Array(await whole.arrayBuffer());
  };
  const [voice, ...parts] = await Promise.all(['af_heart.bin', ...PARTS].map(get));
  const model = new Uint8Array(SIZE);
  let at = 0;
  for (const part of parts) {
    if (at + part.length > SIZE) throw new Error('The voice file is the wrong size.');
    model.set(part, at);
    at += part.length;
  }
  if (at !== SIZE) {
    await caches.delete(VERSION);
    throw new Error('The voice file is the wrong size.');
  }
  return { voice: new Float32Array(voice.buffer), model };
}

async function speak(phonemes: string): Promise<Float32Array> {
  const tokens = [...phonemes].map((c) => (vocab as Record<string, number>)[c]).filter((n) => n !== undefined).slice(0, LONGEST);
  const ids = BigInt64Array.from([0, ...tokens, 0].map(BigInt));
  const out = await session!.run({
    input_ids: new ort.Tensor('int64', ids, [1, ids.length]),
    style: new ort.Tensor('float32', style.slice(tokens.length * 256, tokens.length * 256 + 256), [1, 256]),
    speed: new ort.Tensor('float32', [1], [1]),
  });
  return (await Object.values(out)[0].getData()) as Float32Array;
}

/** A sound file at a steady loudness. Throws if the graphics chip gave back silence or noise. */
function toWav(sound: Float32Array): ArrayBuffer {
  let sum = 0;
  let peak = 0;
  for (const v of sound) {
    sum += v * v;
    peak = Math.max(peak, Math.abs(v));
  }
  const level = Math.sqrt(sum / sound.length);
  if (!(level > 0.005 && peak < 4)) throw new Error('This graphics chip cannot run the voice.');
  const gain = Math.min(0.1 / level, 0.95 / peak);
  const view = new DataView(new ArrayBuffer(44 + sound.length * 2));
  const word = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  view.setUint32(4, 36 + sound.length * 2, true);
  word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, sound.length * 2, true);
  for (let i = 0; i < sound.length; i += 1) view.setInt16(44 + i * 2, sound[i] * gain * 32767, true);
  return view.buffer;
}

async function load(base: string) {
  let got = 0;
  let told = 0;
  const { voice, model } = await download(base, (n) => {
    got += n;
    const percent = Math.min(99, Math.floor((got / SIZE) * 100));
    if (percent > told) postMessage({ percent: (told = percent) });
  });
  style = voice;
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  session = await ort.InferenceSession.create(model, { executionProviders: ['webgpu'] });
  // The first line is slow while the chip gets ready, so it is said here, to nobody. The second shows the real speed.
  const hello = 'hˈaɪ, aɪm mˈɛmpə. lˈɛts ɹˈiːd fɚɹ ɐ fjˈuː mˈɪnɪts.';
  toWav(await speak(hello));
  const start = performance.now();
  const seconds = (await speak(hello)).length / RATE;
  return (performance.now() - start) / 1000 / seconds;
}

// One at a time: the chip cannot say two lines at once.
let queue: Promise<unknown> = Promise.resolve();
onmessage = ({ data }: MessageEvent<Ask>) => {
  queue = queue.then(async () => {
    try {
      const result = 'load' in data ? await load(data.load) : toWav(await speak(data.say));
      postMessage({ id: data.id, result }, result instanceof ArrayBuffer ? { transfer: [result] } : undefined);
    } catch (err) {
      postMessage({ id: data.id, error: err instanceof Error ? err.message : String(err) });
    }
  });
};
