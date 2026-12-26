/**
 * Cross-browser microphone recorder that encodes clean 16 kHz mono PCM WAV
 * so Sarvam's Saaras v4 REST endpoint (`POST /speech-to-text`) accepts it
 * reliably across Chrome, Safari, Edge, Firefox, and mobile browsers.
 */
export type RecordedAudio = {
  base64: string;
  mimeType: 'audio/wav';
  durationSec: number;
};

export type VoiceRecorderVadOptions = {
  enabled?: boolean;
  /** Silence duration after speech before auto-ending turn (default 1250ms) */
  silenceMs?: number;
  /** Minimum speech duration required before silence can auto-end (default 320ms) */
  minSpeechMs?: number;
  /** Maximum single-turn duration before auto-ending (default 45000ms) */
  maxDurationMs?: number;
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
  /** Optional real-time 16kHz mono WAV chunk callback (~250ms) for Sarvam WS streaming */
  onChunk?: (base64WavChunk: string) => void;
};

export class WavVoiceRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private silentGain: GainNode | null = null;
  private chunks: Float32Array[] = [];
  private streamBuffer: Float32Array[] = [];
  private streamSamples = 0;
  private startedAt = 0;
  private sampleRate = 44100;
  private rafId: number | null = null;
  private speechStarted = false;
  private speechEndedEmitted = false;
  private speechFirstDetectedAt = 0;
  private lastSpeechAt = 0;
  private noiseFloorRms = 0.008;
  private noiseSamples = 0;

  async start(onLevel?: (level: number) => void, vad?: VoiceRecorderVadOptions): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AudioCtx();
    this.sampleRate = this.audioCtx.sampleRate;
    this.source = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
    this.chunks = [];
    this.streamBuffer = [];
    this.streamSamples = 0;
    this.startedAt = Date.now();
    this.speechStarted = false;
    this.speechEndedEmitted = false;
    this.speechFirstDetectedAt = 0;
    this.lastSpeechAt = 0;
    this.noiseFloorRms = 0.008;
    this.noiseSamples = 0;

    const silenceMs = vad?.silenceMs ?? 1250;
    const minSpeechMs = vad?.minSpeechMs ?? 320;
    const maxDurationMs = vad?.maxDurationMs ?? 45_000;
    const chunkTargetSamples = Math.round(this.sampleRate * 0.25);

    this.processor.onaudioprocess = (event) => {
      const channel = event.inputBuffer.getChannelData(0);
      const copy = new Float32Array(channel);
      this.chunks.push(copy);

      // Stream ~250ms 16kHz WAV chunks to Sarvam WS when onChunk is attached
      if (vad?.onChunk) {
        this.streamBuffer.push(copy);
        this.streamSamples += copy.length;
        if (this.streamSamples >= chunkTargetSamples) {
          const mergedChunk = mergeFloat32(this.streamBuffer);
          this.streamBuffer = [];
          this.streamSamples = 0;
          const down = downsampleTo16k(mergedChunk, this.sampleRate);
          const wav = encodeWav(down, 16000);
          vad.onChunk(arrayBufferToBase64(wav));
        }
      }

      // Adaptive RMS noise-floor Voice Activity Detection (client-side VAD / safety net)
      if (vad?.enabled && !this.speechEndedEmitted) {
        let sq = 0;
        for (let i = 0; i < copy.length; i += 1) {
          sq += copy[i] * copy[i];
        }
        const rms = Math.sqrt(sq / copy.length);
        const now = Date.now();
        const elapsed = now - this.startedAt;

        // Calibrate room noise floor during first 350ms before speech
        if (!this.speechStarted && elapsed < 350) {
          this.noiseSamples += 1;
          this.noiseFloorRms =
            ((this.noiseFloorRms * (this.noiseSamples - 1)) + rms) / this.noiseSamples;
        }

        const speechThreshold = Math.max(0.016, this.noiseFloorRms * 2.6);
        if (rms >= speechThreshold) {
          this.lastSpeechAt = now;
          if (!this.speechStarted) {
            this.speechStarted = true;
            this.speechFirstDetectedAt = now;
            vad.onSpeechStart?.();
          }
        } else if (
          this.speechStarted &&
          now - this.speechFirstDetectedAt >= minSpeechMs &&
          now - this.lastSpeechAt >= silenceMs
        ) {
          this.speechEndedEmitted = true;
          vad.onSpeechEnd?.();
        } else if (elapsed >= maxDurationMs) {
          this.speechEndedEmitted = true;
          vad.onSpeechEnd?.();
        }
      }
    };

    // Connect through a zero-gain node so ScriptProcessor runs without ever echoing mic audio to speakers
    this.silentGain = this.audioCtx.createGain();
    this.silentGain.gain.value = 0;
    this.source.connect(this.analyser);
    this.analyser.connect(this.processor);
    this.processor.connect(this.silentGain);
    this.silentGain.connect(this.audioCtx.destination);

    if (onLevel && this.analyser) {
      const freqData = new Uint8Array(this.analyser.frequencyBinCount);
      const tick = () => {
        if (!this.analyser) return;
        this.analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i += 1) sum += freqData[i];
        const avg = sum / freqData.length / 255;
        onLevel(Math.min(1, avg * 2.2));
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  async stop(): Promise<RecordedAudio> {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const durationSec = Math.max(0.5, (Date.now() - this.startedAt) / 1000);

    try {
      this.processor?.disconnect();
      this.silentGain?.disconnect();
      this.analyser?.disconnect();
      this.source?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      await this.audioCtx?.close();
    } catch {
      // ignore cleanup errors
    }

    const merged = mergeFloat32(this.chunks);
    const downsampled = downsampleTo16k(merged, this.sampleRate);
    const wavBuffer = encodeWav(downsampled, 16000);
    const base64 = arrayBufferToBase64(wavBuffer);

    this.stream = null;
    this.audioCtx = null;
    this.source = null;
    this.processor = null;
    this.silentGain = null;
    this.analyser = null;
    this.chunks = [];

    return {
      base64,
      mimeType: 'audio/wav',
      durationSec: Number(durationSec.toFixed(1)),
    };
  }
}

function mergeFloat32(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function downsampleTo16k(buffer: Float32Array, inputRate: number): Float32Array {
  const targetRate = 16000;
  if (inputRate <= targetRate) return buffer;
  const ratio = inputRate / targetRate;
  const newLen = Math.round(buffer.length / ratio);
  const out = new Float32Array(newLen);
  let offsetOut = 0;
  let offsetIn = 0;
  while (offsetOut < newLen) {
    const nextIn = Math.round((offsetOut + 1) * ratio);
    let acc = 0;
    let count = 0;
    for (let i = offsetIn; i < nextIn && i < buffer.length; i += 1) {
      acc += buffer[i];
      count += 1;
    }
    out[offsetOut] = count > 0 ? acc / count : 0;
    offsetOut += 1;
    offsetIn = nextIn;
  }
  return out;
}

function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export type AlwaysOnMode = 'listening' | 'barge_in_watch' | 'muted';

export type AlwaysOnVoiceCallbacks = {
  onLevel?: (level: number) => void;
  onSpeechStart?: () => void;
  onSpeechEnd?: (recorded: RecordedAudio) => void;
  /** Fired immediately when user speaks while Mempa is speaking/thinking */
  onBargeIn?: () => void;
  /** Real-time ~250ms 16kHz mono WAV chunks while in listening mode */
  onChunk?: (base64WavChunk: string) => void;
};

/**
 * Full-duplex Always-On microphone monitor with hardware Acoustic Echo Cancellation (AEC),
 * rolling ~370ms pre-speech buffer (so first syllables aren't clipped), adaptive noise-floor VAD,
 * and instant voice barge-in detection while Mempa is speaking.
 */
export class AlwaysOnVoiceMonitor {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private silentGain: GainNode | null = null;
  private rafId: number | null = null;
  private sampleRate = 44100;
  private mode: AlwaysOnMode = 'listening';
  private bargeInWatchStartedAt = 0;
  private callbacks: AlwaysOnVoiceCallbacks = {};

  private preRoll: Float32Array[] = [];
  private utteranceChunks: Float32Array[] = [];
  private streamBuffer: Float32Array[] = [];
  private streamSamples = 0;

  private noiseFloorRms = 0.008;
  private noiseSamples = 0;
  private startedAt = 0;
  private speechStarted = false;
  private speechFirstAt = 0;
  private lastSpeechAt = 0;
  private bargeInFrames = 0;
  private silenceMs = 1150;
  private minSpeechMs = 260;

  async start(
    callbacks: AlwaysOnVoiceCallbacks,
    opts?: { silenceMs?: number; minSpeechMs?: number },
  ): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }
    this.callbacks = callbacks;
    this.silenceMs = opts?.silenceMs ?? 1150;
    this.minSpeechMs = opts?.minSpeechMs ?? 260;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
    this.sampleRate = this.audioCtx.sampleRate;
    this.source = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);

    this.startedAt = Date.now();
    this.mode = 'listening';
    this.resetUtteranceState();

    const chunkTargetSamples = Math.round(this.sampleRate * 0.25);

    this.processor.onaudioprocess = (event) => {
      if (this.mode === 'muted') return;
      const channel = event.inputBuffer.getChannelData(0);
      const copy = new Float32Array(channel);

      let sq = 0;
      for (let i = 0; i < copy.length; i += 1) {
        sq += copy[i] * copy[i];
      }
      const rms = Math.sqrt(sq / copy.length);
      const now = Date.now();

      // Keep ~370ms rolling pre-speech buffer so barge-in / onset never clips the first syllable
      this.preRoll.push(copy);
      if (this.preRoll.length > 4) this.preRoll.shift();

      // Calibrate ambient noise floor smoothly when idle/silent
      if (this.mode === 'listening' && !this.speechStarted && rms < 0.04) {
        this.noiseSamples = Math.min(40, this.noiseSamples + 1);
        this.noiseFloorRms =
          (this.noiseFloorRms * (this.noiseSamples - 1) + rms) / this.noiseSamples;
      }

      if (this.mode === 'barge_in_watch') {
        // Give 400ms grace right after TTS playback begins so speaker startup transients never self-interrupt,
        // and require sustained close-mic speech (4 consecutive frames ~370ms above speaker bleed floor)
        if (now - this.bargeInWatchStartedAt < 400) {
          this.bargeInFrames = 0;
          return;
        }
        const bargeThreshold = Math.max(0.085, this.noiseFloorRms * 6.5);
        if (rms >= bargeThreshold) {
          this.bargeInFrames += 1;
          if (this.bargeInFrames >= 4) {
            this.bargeInFrames = 0;
            this.mode = 'listening';
            this.utteranceChunks = [...this.preRoll];
            this.streamBuffer = [...this.preRoll];
            this.streamSamples = this.preRoll.reduce((s, c) => s + c.length, 0);
            this.speechStarted = true;
            this.speechFirstAt = now;
            this.lastSpeechAt = now;
            this.callbacks.onBargeIn?.();
            this.callbacks.onSpeechStart?.();
          }
        } else {
          this.bargeInFrames = 0;
        }
        return;
      }

      // Active listening mode
      const speechThreshold = Math.max(0.015, this.noiseFloorRms * 2.5);
      if (rms >= speechThreshold) {
        this.lastSpeechAt = now;
        if (!this.speechStarted) {
          this.speechStarted = true;
          this.speechFirstAt = now;
          this.utteranceChunks = [...this.preRoll];
          this.streamBuffer = [...this.preRoll];
          this.streamSamples = this.preRoll.reduce((s, c) => s + c.length, 0);
          this.callbacks.onSpeechStart?.();
        } else {
          this.utteranceChunks.push(copy);
          this.streamBuffer.push(copy);
          this.streamSamples += copy.length;
        }
      } else if (this.speechStarted) {
        this.utteranceChunks.push(copy);
        this.streamBuffer.push(copy);
        this.streamSamples += copy.length;
      }

      // Stream ~250ms 16kHz WAV chunks while speech is active
      if (this.callbacks.onChunk && this.speechStarted && this.streamSamples >= chunkTargetSamples) {
        const mergedChunk = mergeFloat32(this.streamBuffer);
        this.streamBuffer = [];
        this.streamSamples = 0;
        const down = downsampleTo16k(mergedChunk, this.sampleRate);
        const wav = encodeWav(down, 16000);
        this.callbacks.onChunk(arrayBufferToBase64(wav));
      }

      // Auto-end turn after post-speech silence
      if (
        this.speechStarted &&
        now - this.speechFirstAt >= this.minSpeechMs &&
        now - this.lastSpeechAt >= this.silenceMs
      ) {
        const recorded = this.flushCurrentUtterance();
        this.callbacks.onSpeechEnd?.(recorded);
      }
    };

    // Connect through a zero-gain node so ScriptProcessor runs without ever echoing mic audio to speakers
    this.silentGain = this.audioCtx.createGain();
    this.silentGain.gain.value = 0;
    this.source.connect(this.analyser);
    this.analyser.connect(this.processor);
    this.processor.connect(this.silentGain);
    this.silentGain.connect(this.audioCtx.destination);

    if (this.analyser) {
      const freqData = new Uint8Array(this.analyser.frequencyBinCount);
      const tick = () => {
        if (!this.analyser) return;
        if (this.mode !== 'muted') {
          this.analyser.getByteFrequencyData(freqData);
          let sum = 0;
          for (let i = 0; i < freqData.length; i += 1) sum += freqData[i];
          const avg = sum / freqData.length / 255;
          this.callbacks.onLevel?.(Math.min(1, avg * 2.2));
        } else {
          this.callbacks.onLevel?.(0);
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  setMode(next: AlwaysOnMode) {
    this.mode = next;
    this.bargeInFrames = 0;
    if (next === 'barge_in_watch') {
      this.bargeInWatchStartedAt = Date.now();
    }
    if (next === 'listening') {
      this.resetUtteranceState();
    }
  }

  getMode(): AlwaysOnMode {
    return this.mode;
  }

  isRunning(): boolean {
    return Boolean(this.stream && this.audioCtx);
  }

  flushCurrentUtterance(): RecordedAudio {
    const durationSec = Math.max(
      0.4,
      (Date.now() - (this.speechFirstAt || this.startedAt)) / 1000,
    );
    const merged = mergeFloat32(this.utteranceChunks);
    const downsampled = downsampleTo16k(merged, this.sampleRate);
    const wavBuffer = encodeWav(downsampled, 16000);
    const base64 = arrayBufferToBase64(wavBuffer);
    this.resetUtteranceState();
    return {
      base64,
      mimeType: 'audio/wav',
      durationSec: Number(durationSec.toFixed(1)),
    };
  }

  private resetUtteranceState() {
    this.utteranceChunks = [];
    this.streamBuffer = [];
    this.streamSamples = 0;
    this.speechStarted = false;
    this.speechFirstAt = 0;
    this.lastSpeechAt = 0;
    this.bargeInFrames = 0;
  }

  async destroy(): Promise<void> {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    try {
      this.processor?.disconnect();
      this.silentGain?.disconnect();
      this.analyser?.disconnect();
      this.source?.disconnect();
      this.stream?.getTracks().forEach((t) => t.stop());
      await this.audioCtx?.close();
    } catch {
      // ignore cleanup errors
    }
    this.stream = null;
    this.audioCtx = null;
    this.source = null;
    this.processor = null;
    this.silentGain = null;
    this.analyser = null;
    this.preRoll = [];
    this.resetUtteranceState();
  }
}
