/**
 * Plays Mempa's voice through Web Audio. An <audio> element joins the system's
 * media controls, so another tab or app that starts playing can pause it mid-sentence.
 */
let sharedContext: AudioContext | null = null;

export class SpeechPlayer {
  onended: (() => void) | null = null;
  paused = true;
  ended = false;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private offset = 0;
  private startedAt = 0;
  private stopped = false;

  /** A sound file, as base64 or as its bytes */
  constructor(private sound: string | ArrayBuffer) {}

  get currentTime(): number {
    if (!this.source || !sharedContext) return this.offset;
    return this.offset + sharedContext.currentTime - this.startedAt;
  }

  /** Starts, or continues from where it was paused. */
  async play(): Promise<void> {
    if (!this.paused || this.ended || this.stopped) return;
    this.paused = false;
    sharedContext ??= new AudioContext();
    const context = sharedContext;
    if (context.state !== 'running') void context.resume().catch(() => {});
    if (!this.buffer) {
      const bytes = typeof this.sound === 'string' ? Uint8Array.from(atob(this.sound), (c) => c.charCodeAt(0)).buffer : this.sound;
      this.buffer = await context.decodeAudioData(bytes);
    }
    // Paused or stopped while it was still decoding.
    if (this.paused || this.stopped || this.source) return;
    const source = context.createBufferSource();
    source.buffer = this.buffer;
    source.connect(context.destination);
    source.onended = () => {
      if (this.source !== source) return;
      this.source = null;
      this.ended = true;
      this.onended?.();
    };
    this.source = source;
    this.startedAt = context.currentTime;
    source.start(0, this.offset);
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.offset = this.currentTime;
    const source = this.source;
    this.source = null;
    source?.stop();
  }

  stop() {
    this.pause();
    this.stopped = true;
  }
}
