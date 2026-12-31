import { useSyncExternalStore } from 'react';
import { getRegion } from './region';

/**
 * Mempa's American voice, for the US. It runs on the reader's own computer, so it costs nothing per word.
 * It needs a graphics chip and one 90 MB download, so phones and older computers keep the usual voice.
 */
export type AmericanVoice = { state: 'no' | 'off' | 'waiting' | 'loading' | 'ready'; percent: number };

const CHOICE = 'mempa_american_voice_v1';
const HAVE = 'mempa_american_voice_have_v1';
/** Slower than this, and there would be gaps between sentences. */
const TOO_SLOW = 0.6;
/** Long enough apart to be a new conversation */
const NEW_TALK_MS = 3 * 60_000;
const REST_MS = 10 * 60_000;

const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode: it is asked again next time.
  }
};

type Device = Navigator & {
  gpu?: { requestAdapter(): Promise<unknown> };
  deviceMemory?: number;
  userAgentData?: { mobile?: boolean };
  connection?: { saveData?: boolean; effectiveType?: string };
};

function mayRun(): boolean {
  const device = navigator as Device;
  const isPhone = device.userAgentData?.mobile || /Android|iPhone|iPad|Mobile/i.test(device.userAgent) || (/Mac/.test(device.userAgent) && device.maxTouchPoints > 1);
  return Boolean(device.gpu && 'caches' in window && !isPhone && (device.deviceMemory ?? 8) >= 4 && read(HAVE) !== 'cannot');
}

let now: AmericanVoice | null = null;
const listeners = new Set<() => void>();
const get = () => (now ??= { state: !mayRun() ? 'no' : read(CHOICE) === 'off' ? 'off' : 'waiting', percent: 0 });
const set = (next: Partial<AmericanVoice>) => {
  now = { ...get(), ...next };
  listeners.forEach((tell) => tell());
};
export const useAmericanVoice = () =>
  useSyncExternalStore((tell) => {
    listeners.add(tell);
    return () => listeners.delete(tell);
  }, get);

let worker: Worker | null = null;
let loading: Promise<boolean> | null = null;
let nextId = 0;
let resting = 0;
const waiting = new Map<number, { resolve: (value: never) => void; reject: (err: Error) => void }>();

function close(reason: string) {
  worker?.terminate();
  worker = null;
  loading = null;
  window.clearTimeout(resting);
  waiting.forEach((w) => w.reject(new Error(reason)));
  waiting.clear();
}

function ask<T>(message: { load: string } | { say: string }): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./americanVoice.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ id?: number; percent?: number; result?: never; error?: string }>) => {
      if (data.percent) return set({ percent: data.percent });
      const w = waiting.get(data.id!);
      waiting.delete(data.id!);
      if (data.error) w?.reject(new Error(data.error));
      else w?.resolve(data.result!);
    };
    worker.onerror = () => {
      close('The voice stopped.');
      if (get().state !== 'off') set({ state: 'no' });
    };
  }
  // It holds a lot of memory, so it is let go when nobody is talking.
  window.clearTimeout(resting);
  resting = window.setTimeout(() => {
    if (get().state !== 'ready') return;
    close('Resting.');
    set({ state: 'waiting' });
  }, REST_MS);
  return new Promise<T>((resolve, reject) => {
    const id = (nextId += 1);
    waiting.set(id, { resolve: resolve as (value: never) => void, reject });
    worker!.postMessage({ id, ...message });
  });
}

/** Gets the voice ready in the background. Safe to call often. */
export function prepareAmericanVoice(asked = false): Promise<boolean> {
  const { state } = get();
  if (state === 'ready') return Promise.resolve(true);
  if (state === 'no' || state === 'off' || getRegion() !== 'us') return Promise.resolve(false);
  const link = (navigator as Device).connection;
  if (!asked && read(HAVE) !== 'yes' && (link?.saveData || /2g|3g/.test(link?.effectiveType || ''))) return Promise.resolve(false);
  return (loading ??= (async () => {
    set({ state: 'loading', percent: 0 });
    try {
      if (!(await (navigator as Device).gpu!.requestAdapter())) throw new Error('cannot run: no graphics chip');
      const slowness = await ask<number>({ load: new URL(import.meta.env.BASE_URL, window.location.origin).href });
      if (slowness > TOO_SLOW) throw new Error('cannot run: too slow');
      write(HAVE, 'yes');
      set({ state: 'ready', percent: 100 });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      close(message);
      // A dropped download may work next time. A chip that cannot do it never will.
      if (/cannot run/.test(message)) write(HAVE, 'cannot');
      if (get().state !== 'off') set({ state: 'no' });
      return false;
    }
  })());
}

export function chooseAmericanVoice(on: boolean) {
  write(CHOICE, on ? 'on' : 'off');
  talk = null;
  if (on) {
    if (get().state === 'off') set({ state: 'waiting' });
    void prepareAmericanVoice(true);
  } else if (get().state !== 'no') {
    set({ state: 'off', percent: 0 });
    close('Switched off.');
  }
}

let talk: { american: boolean; at: number } | null = null;
/** Whether this line is said in the American voice. Mempa never becomes someone else in the middle of a conversation. */
export async function speaksAmerican(): Promise<boolean> {
  if (getRegion() !== 'us') return false;
  const preparing = prepareAmericanVoice();
  if (!talk || Date.now() - talk.at > NEW_TALK_MS) {
    // Already downloaded: waking it up takes a moment, and is worth the wait.
    if (get().state === 'loading' && read(HAVE) === 'yes') await Promise.race([preparing, new Promise((r) => window.setTimeout(r, 6000))]);
    talk = { american: get().state === 'ready', at: Date.now() };
  }
  talk.at = Date.now();
  return talk.american && get().state === 'ready';
}

/** Short pieces start sooner, and longer ones sound smoother, so only the first is a single sentence. */
export function pieces(sentences: string[], longest = 220): string[] {
  const cut = sentences.flatMap((s) => {
    const out: string[] = [];
    let rest = s;
    while (rest.length > 480) {
      const head = rest.slice(0, 480);
      const at = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; ')) + 1 || head.lastIndexOf(' ') || 480;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    return [...out, rest].filter(Boolean);
  });
  return cut.reduce<string[]>((all, s, i) => {
    const last = all[all.length - 1];
    if (i > 1 && last.length + s.length < longest) all[all.length - 1] = `${last} ${s}`;
    else all.push(s);
    return all;
  }, []);
}

/** The line as sound, piece by piece. The next piece is made while this one plays. */
export async function* americanSpeech(text: string): AsyncGenerator<ArrayBuffer> {
  const resp = await fetch('/api/ai/phonemes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(6000),
  });
  if (!resp.ok) throw new Error(`phonemes: ${resp.status}`);
  const lines = pieces(((await resp.json()) as { sentences: string[] }).sentences);
  const make = (line?: string) => {
    const sound = line ? ask<ArrayBuffer>({ say: line }) : null;
    // Handled when it is its turn. If the reader interrupts, it never is.
    sound?.catch(() => undefined);
    return sound;
  };
  let sound = make(lines[0]);
  for (let i = 0; sound; i += 1) {
    const ready = await sound;
    sound = make(lines[i + 1]);
    yield ready;
  }
}
