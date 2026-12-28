/**
 * Decides whether a sound is the reader talking to Mempa or just the room.
 * Three clues: is it speech, does it stand out from the room, and is it about
 * as loud as this reader usually is. A TV across the room fails the last one.
 */
export type GateFrame = { prob: number; rms: number };

const FRAME_MS = 32;
const percentile = (values: number[], p: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
};

/** Only a loudness number, kept on this device, so the next call starts already tuned. */
const VOICE_LEVEL_KEY = 'mempa_voice_level_v1';
const readVoiceLevel = (): number => {
  try {
    const saved = Number(window.localStorage.getItem(VOICE_LEVEL_KEY));
    return saved > 0 && saved < 1 ? saved : 0;
  } catch {
    return 0;
  }
};

export class NoiseGate {
  private room: number[] = [];
  private segment: GateFrame[] = [];
  private voiceLevel = readVoiceLevel();
  private strictness = 1;
  private bargeScore = 0;
  noiseFloor = 0.004;

  /** Every frame while Mempa is quiet. Learns the room and remembers the current sound. */
  hear(frame: GateFrame) {
    this.segment.push(frame);
    if (this.segment.length > 1000) this.segment.shift();
    if (frame.prob < 0.3) {
      this.room.push(frame.rms);
      if (this.room.length > 120) this.room.shift();
      // High enough to cover a fan or traffic, low enough to skip single clicks.
      if (this.room.length >= 10) this.noiseFloor = Math.min(0.12, Math.max(0.001, percentile(this.room, 0.7)));
    }
  }

  startSegment() {
    this.segment = this.segment.slice(-12);
  }

  /** Loudness of the spoken part of the current sound. */
  level(): number {
    return percentile(this.segment.filter((f) => f.prob >= 0.5).map((f) => f.rms), 0.6);
  }

  /** When Mempa has asked something, a soft answer counts. Otherwise the bar is higher. */
  accepts(isAwaitingAnswer: boolean): boolean {
    const voiced = this.segment.filter((f) => f.prob >= 0.5);
    const level = this.level();
    if (isAwaitingAnswer) {
      return voiced.length > 0 && level >= Math.max(0.006, this.noiseFloor * 1.8, this.voiceLevel * 0.25);
    }
    const sureness = voiced.reduce((n, f) => n + f.prob, 0) / Math.max(1, voiced.length);
    return (
      voiced.length * FRAME_MS >= 350 &&
      sureness >= 0.75 &&
      level >= Math.max(0.01, this.noiseFloor * 3, this.voiceLevel * 0.45) * this.strictness
    );
  }

  resetBargeIn() {
    this.bargeScore = 0;
  }

  /** True once someone has clearly talked over Mempa for about 0.4 seconds. */
  isBargeIn(frame: GateFrame, speakerEcho: number): boolean {
    const floor = Math.max(0.015, this.noiseFloor * 3.5, speakerEcho * 2.1, this.voiceLevel * 0.5) * this.strictness;
    if (frame.prob >= 0.85 && frame.rms >= floor) this.bargeScore += 1;
    else this.bargeScore = Math.max(0, this.bargeScore - 0.5);
    if (this.bargeScore < 12) return false;
    this.bargeScore = 0;
    return true;
  }

  /** The words made sense, so this is how loud the reader is. */
  confirmVoice(level: number) {
    if (level <= 0) return;
    this.voiceLevel = this.voiceLevel ? this.voiceLevel * 0.7 + level * 0.3 : level;
    this.strictness = 1;
    try {
      window.localStorage.setItem(VOICE_LEVEL_KEY, this.voiceLevel.toFixed(4));
    } catch {
      // Private mode: it is learned again next time.
    }
  }

  /** The reader tapped the mic, so they may be quieter than remembered. */
  relax() {
    this.voiceLevel *= 0.6;
    this.strictness = 1;
  }

  /** It got through but held no words: be harder to convince for a while. */
  rejectSound() {
    this.strictness = Math.min(2, this.strictness * 1.25);
  }
}
