type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

function playNotes(notes: Array<[hz: number, at: number]>, ctx: AudioContext) {
  for (const [hz, at] of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + at;
    osc.type = 'sine';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.16, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.7);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.75);
  }
}

function createContext(): AudioContext | null {
  const Ctx = window.AudioContext || (window as AudioWindow).webkitAudioContext;
  return Ctx ? new Ctx() : null;
}

export function playChime() {
  const ctx = createContext();
  if (!ctx) return;
  playNotes([[523, 0], [659, 0.18]], ctx);
  window.setTimeout(() => void ctx.close(), 1500);
}

/** Rings until stopped. Browsers may keep it silent until the page has been clicked once. */
export function startRinging(): () => void {
  const ctx = createContext();
  if (!ctx) return () => {};
  const ring = () => playNotes([[587, 0], [740, 0.2], [880, 0.4], [740, 0.9]], ctx);
  ring();
  const timer = window.setInterval(ring, 2600);
  return () => {
    window.clearInterval(timer);
    void ctx.close();
  };
}
