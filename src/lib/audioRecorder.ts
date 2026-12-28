import { NoiseGate } from './noiseGate';
/**
 * Cross-browser microphone recorder that encodes clean 16 kHz mono PCM WAV
 * so Sarvam's Saaras v4 REST endpoint (`POST /speech-to-text`) accepts it
 * reliably across Chrome, Safari, Edge, Firefox, and mobile browsers.
 */
import { MicVAD } from '@ricky0123/vad-web';

export type RecordedAudio = {
  base64: string;
  mimeType: 'audio/wav';
  durationSec: number;
  /** How loud the spoken part was */
  level?: number;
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
  /** One short sound the speech model did not recognise. It may be a lone "haan". */
  /** True when Mempa has just asked something, so soft answers should count */
  isAwaitingAnswer?: () => boolean;
  /** A sound was judged to be background noise and dropped */
  onSoundIgnored?: () => void;
  onShortSound?: (audio: RecordedAudio) => void;
  /** Fired immediately when user speaks while Mempa is speaking/thinking */
  onBargeIn?: () => void;
  /** Real-time ~250ms 16kHz mono WAV chunks while in listening mode */
  onChunk?: (base64WavChunk: string) => void;
};

/** Automatic gain is off so distant voices stay quiet. This lifts a kept answer back up for speech-to-text. */
function evenOut(audio: Float32Array): Float32Array {
  let peak = 0;
  for (let n = 0; n < audio.length; n += 1) peak = Math.max(peak, Math.abs(audio[n]));
  if (peak <= 0 || peak >= 0.5) return audio;
  const gain = Math.min(10, 0.8 / peak);
  return audio.map((v) => v * gain);
}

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
  private sileroVad: MicVAD | null = null;
  private usingSilero = false;
  private rafId: number | null = null;
  private sampleRate = 44100;
  private mode: AlwaysOnMode = 'listening';
  private bargeInWatchStartedAt = 0;
  private speakerBleedRms = 0;
  private speakerBleedSamples = 0;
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
  private bargeInScore = 0;
  private gate = new NoiseGate();
  private interrupted = false;
  private burst: Float32Array[] = [];
  private burstLoud = 0;
  private burstQuiet = 0;
  private silenceMs = 1150;
  private minSpeechMs = 320;

  /**
   * The speech model often scores a lone "haan" near zero. This catches one short,
   * loud, unbroken sound by volume alone, and leaves it to speech-to-text to judge.
   */
  private watchForShortSound(frame: Float32Array, rms: number) {
    if (this.mode !== 'listening' || this.speechStarted || !this.callbacks.isAwaitingAnswer?.()) {
      this.burst = [];
      this.burstLoud = 0;
      return;
    }
    this.burst.push(new Float32Array(frame));
    const isLoud = rms > Math.max(0.015, this.noiseFloorRms * 4);
    if (isLoud) {
      this.burstLoud += 1;
      this.burstQuiet = 0;
      return;
    }
    this.burstQuiet += 1;
    const framesPerSecond = 16000 / frame.length;
    // Clicks and taps are far shorter than a word.
    if (this.burstLoud < framesPerSecond * 0.15) {
      if (this.burstQuiet > 2) this.burstLoud = 0;
      if (!this.burstLoud) this.burst = this.burst.slice(-Math.ceil(framesPerSecond * 0.3));
      return;
    }
    if (this.burstQuiet < framesPerSecond * 0.6) return;
    const isShort = this.burstLoud < framesPerSecond * 1.2;
    const audio = new Float32Array(this.burst.reduce((n, f) => n + f.length, 0));
    let offset = 0;
    for (const f of this.burst) {
      audio.set(f, offset);
      offset += f.length;
    }
    this.burst = [];
    this.burstLoud = 0;
    if (!isShort) return;
    this.callbacks.onShortSound?.({
      base64: arrayBufferToBase64(encodeWav(evenOut(audio), 16000)),
      mimeType: 'audio/wav',
      durationSec: Number((audio.length / 16000).toFixed(1)),
    });
  }

  async start(
    callbacks: AlwaysOnVoiceCallbacks,
    opts?: { silenceMs?: number; minSpeechMs?: number },
  ): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }
    this.callbacks = callbacks;
    this.silenceMs = opts?.silenceMs ?? 1150;
    this.minSpeechMs = opts?.minSpeechMs ?? 320;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        // Gain would make a TV across the room as loud as the reader.
        autoGainControl: false,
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
    this.source.connect(this.analyser);

    this.startedAt = Date.now();
    this.mode = 'listening';
    this.resetUtteranceState();

    // Start live mic-level visualizer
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

    // Primary engine: Silero Neural VAD v5 (WebAssembly ONNX) — eliminates background noise false barge-ins!
    const vadBase = `${import.meta.env.BASE_URL}vad/`;
    const activeStream = this.stream;
    try {
      const vad = await MicVAD.new({
        model: 'v5',
        baseAssetPath: vadBase,
        onnxWASMBasePath: vadBase,
        ortConfig: (ort) => {
          ort.env.wasm.numThreads = 1;
          ort.env.logLevel = 'error';
        },
        audioContext: this.audioCtx,
        getStream: async () => activeStream,
        pauseStream: async () => {},
        resumeStream: async () => activeStream,
        // Stricter values drop a lone "haan", which rarely scores above 0.7 for long.
        positiveSpeechThreshold: 0.5,
        negativeSpeechThreshold: 0.35,
        redemptionMs: this.silenceMs,
        minSpeechMs: this.minSpeechMs,
        preSpeechPadMs: 320,
        submitUserSpeechOnPause: false,
        startOnLoad: false,
        onFrameProcessed: (probs, frame) => {
          if (this.mode === 'muted') return;
          let sq = 0;
          for (let i = 0; i < frame.length; i += 1) sq += frame[i] * frame[i];
          const rms = Math.sqrt(sq / Math.max(1, frame.length));
          const now = Date.now();
          const speechProb = probs?.isSpeech ?? 0;
          this.watchForShortSound(frame, rms);

          if (this.mode === 'listening') {
            this.gate.hear({ prob: speechProb, rms });
            this.noiseFloorRms = this.gate.noiseFloor;
          }

          if (this.mode === 'barge_in_watch') {
            const sinceWatch = now - this.bargeInWatchStartedAt;
            // 450ms speaker-onset guard to calibrate speaker echo bleed floor
            if (sinceWatch < 450) {
              this.speakerBleedSamples = Math.min(18, this.speakerBleedSamples + 1);
              this.speakerBleedRms =
                (this.speakerBleedRms * (this.speakerBleedSamples - 1) + rms) /
                this.speakerBleedSamples;
              this.bargeInScore = 0;
              return;
            }
            const isEcho = speechProb < 0.55 && rms < Math.max(0.015, this.speakerBleedRms * 2);
            if (isEcho) this.speakerBleedRms = this.speakerBleedRms * 0.92 + rms * 0.08;
            if (this.gate.isBargeIn({ prob: speechProb, rms }, this.speakerBleedRms)) {
              this.mode = 'listening';
              this.speechStarted = true;
              this.speechFirstAt = now;
              this.lastSpeechAt = now;
              this.gate.startSegment();
              this.gate.hear({ prob: speechProb, rms });
              this.interrupted = true;
              this.callbacks.onBargeIn?.();
              this.callbacks.onSpeechStart?.();
            }
          }
        },
        onSpeechRealStart: () => {
          if (this.mode !== 'listening') return;
          this.speechStarted = true;
          this.speechFirstAt = Date.now();
          this.lastSpeechAt = Date.now();
          this.callbacks.onSpeechStart?.();
        },
        onVADMisfire: () => {
          if (this.mode !== 'listening') return;
          this.speechStarted = false;
          this.interrupted = false;
          this.callbacks.onSoundIgnored?.();
        },
        onSpeechEnd: (audio16k) => {
          if (this.mode !== 'listening') return;
          if (!audio16k || audio16k.length < 16000 * 0.25) {
            this.resetUtteranceState();
            return;
          }
          // Talking over Mempa already passed a stricter test than this one.
          const isAwaiting = this.interrupted || Boolean(this.callbacks.isAwaitingAnswer?.());
          const level = this.gate.level();
          const isForMempa = this.gate.accepts(isAwaiting);
          this.interrupted = false;
          this.gate.startSegment();
          if (!isForMempa) {
            this.resetUtteranceState();
            this.callbacks.onSoundIgnored?.();
            return;
          }
          const wavBuffer = encodeWav(evenOut(audio16k), 16000);
          const recorded: RecordedAudio = {
            base64: arrayBufferToBase64(wavBuffer),
            mimeType: 'audio/wav',
            durationSec: Number(Math.max(0.4, audio16k.length / 16000).toFixed(1)),
            level,
          };
          this.resetUtteranceState();
          this.callbacks.onSpeechEnd?.(recorded);
        },
      });
      this.sileroVad = vad;
      this.usingSilero = true;
      await vad.start();
      return;
    } catch (err) {
      console.warn('[Mempa VAD] Silero neural VAD unavailable, using hardened RMS fallback:', err);
      this.usingSilero = false;
      this.sileroVad = null;
    }

    // Fallback engine (only if WASM/AudioWorklet fails): hardened ScriptProcessor RMS monitor
    this.processor = this.audioCtx.createScriptProcessor(2048, 1, 1);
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

      this.preRoll.push(copy);
      if (this.preRoll.length > 8) this.preRoll.shift();

      if (this.mode === 'listening' && !this.speechStarted && rms < 0.035) {
        this.noiseSamples = Math.min(40, this.noiseSamples + 1);
        this.noiseFloorRms =
          (this.noiseFloorRms * (this.noiseSamples - 1) + rms) / this.noiseSamples;
      }

      if (this.mode === 'barge_in_watch') {
        const sinceWatch = now - this.bargeInWatchStartedAt;
        if (sinceWatch < 450) {
          this.speakerBleedSamples = Math.min(12, this.speakerBleedSamples + 1);
          this.speakerBleedRms =
            (this.speakerBleedRms * (this.speakerBleedSamples - 1) + rms) /
            this.speakerBleedSamples;
          this.bargeInScore = 0;
          return;
        }
        const adaptiveFloor = Math.max(this.noiseFloorRms * 3.2, this.speakerBleedRms * 2.5);
        const bargeThreshold = Math.max(0.036, Math.min(0.14, adaptiveFloor));

        if (rms < bargeThreshold * 0.78) {
          this.speakerBleedRms = this.speakerBleedRms * 0.92 + rms * 0.08;
        }

        if (rms >= bargeThreshold) {
          this.bargeInScore += rms >= bargeThreshold * 1.5 ? 1.3 : 1.0;
          if (this.bargeInScore >= 7) {
            this.bargeInScore = 0;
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
          this.bargeInScore = Math.max(0, this.bargeInScore - 0.6);
        }
        return;
      }

      const speechThreshold = Math.max(0.018, this.noiseFloorRms * 2.8);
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

      if (this.callbacks.onChunk && this.speechStarted && this.streamSamples >= chunkTargetSamples) {
        const mergedChunk = mergeFloat32(this.streamBuffer);
        this.streamBuffer = [];
        this.streamSamples = 0;
        const down = downsampleTo16k(mergedChunk, this.sampleRate);
        const wav = encodeWav(down, 16000);
        this.callbacks.onChunk(arrayBufferToBase64(wav));
      }

      if (
        this.speechStarted &&
        now - this.speechFirstAt >= this.minSpeechMs &&
        now - this.lastSpeechAt >= this.silenceMs
      ) {
        const recorded = this.flushCurrentUtterance();
        this.callbacks.onSpeechEnd?.(recorded);
      }
    };

    this.silentGain = this.audioCtx.createGain();
    this.silentGain.gain.value = 0;
    this.analyser.connect(this.processor);
    this.processor.connect(this.silentGain);
    this.silentGain.connect(this.audioCtx.destination);
  }

  /** Speech-to-text understood this one, so it sets the reader's usual loudness. */
  confirmVoice(level = 0) {
    this.gate.confirmVoice(level);
  }

  rejectSound() {
    this.gate.rejectSound();
  }

  relaxGate() {
    this.gate.relax();
  }

  setMode(next: AlwaysOnMode) {
    this.mode = next;
    this.bargeInScore = 0;
    this.gate.resetBargeIn();
    this.gate.startSegment();
    if (next === 'barge_in_watch') {
      this.bargeInWatchStartedAt = Date.now();
      this.speakerBleedRms = this.noiseFloorRms;
      this.speakerBleedSamples = 0;
    }
    if (next === 'listening') {
      this.resetUtteranceState();
    }
  }

  /** Call right when TTS audio actually starts playing through speakers to calibrate echo bleed cleanly */
  markPlaybackStarted() {
    if (this.mode === 'barge_in_watch') {
      this.bargeInWatchStartedAt = Date.now();
      this.speakerBleedRms = this.noiseFloorRms;
      this.speakerBleedSamples = 0;
      this.bargeInScore = 0;
    }
  }

  getMode(): AlwaysOnMode {
    return this.mode;
  }

  /** Live chunks exist only in the fallback engine; the main one hands over each finished utterance whole. */
  streamsLiveAudio(): boolean {
    return !this.usingSilero;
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
    this.bargeInScore = 0;
  }

  isNeuralVadActive(): boolean {
    return this.usingSilero;
  }

  async destroy(): Promise<void> {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    try {
      await this.sileroVad?.destroy();
    } catch {
      // ignore VAD destroy errors
    }
    this.sileroVad = null;
    this.usingSilero = false;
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
