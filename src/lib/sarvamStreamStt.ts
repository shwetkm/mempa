import type { SupportedLanguageCode } from '../types/mempa';
import { reportSarvamTelemetry } from './sarvamApi';

export type SttTransportMode = 'sarvam-ws' | 'adaptive-vad-rest';

export type SarvamStreamCallbacks = {
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
  onPartialTranscript?: (text: string) => void;
  onFinalTranscript?: (text: string) => void;
  onError?: (message: string) => void;
};

export function resolveSarvamWsRelayUrl(
  languageCode: SupportedLanguageCode,
  highVadSensitivity = false,
): string | null {
  if (typeof window === 'undefined') return null;
  const configured = (import.meta.env?.VITE_SARVAM_WS_RELAY_URL as string | undefined)?.trim();
  const base = configured
    ? configured
    : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/sarvam-stt`;

  const sep = base.includes('?') ? '&' : '?';
  const params = new URLSearchParams({
    language_code: languageCode,
    mode: 'codemix',
    sample_rate: '16000',
    high_vad_sensitivity: highVadSensitivity ? 'true' : 'false',
  });
  return `${base}${sep}${params.toString()}`;
}

export class SarvamWsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SarvamWsUnavailableError';
  }
}

/**
 * Browser client for our server-side Sarvam Saaras v4 Streaming WebSocket relay (`/ws/sarvam-stt`).
 * Receives live `speech_start`, `speech_end`, and partial/final `transcript` events directly from Sarvam VAD.
 */
export class SarvamStreamingSttSession {
  private ws: WebSocket | null = null;
  private ready = false;
  private pendingChunks: string[] = [];
  private latestTranscript = '';
  private finalSegments: string[] = [];
  private closed = false;
  private speechEndResolver: ((transcript: string) => void) | null = null;

  async connect(
    languageCode: SupportedLanguageCode,
    callbacks: SarvamStreamCallbacks,
    timeoutMs = 2500,
  ): Promise<void> {
    const wsUrl = resolveSarvamWsRelayUrl(languageCode, false);
    if (!wsUrl) {
      throw new SarvamWsUnavailableError('WebSocket unavailable in non-browser environment.');
    }

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.close();
          reject(new SarvamWsUnavailableError('Sarvam WebSocket relay timed out; falling back to Adaptive VAD.'));
        }
      }, timeoutMs);

      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'ready') {
            this.ready = true;
            // Flush any audio chunks captured right during barge-in while WS was handshaking!
            if (this.pendingChunks.length > 0 && ws.readyState === WebSocket.OPEN) {
              const queued = this.pendingChunks.splice(0);
              for (const b64 of queued) {
                ws.send(
                  JSON.stringify({
                    type: 'audio',
                    data: b64,
                    sample_rate: 16000,
                    encoding: 'audio/wav',
                  }),
                );
              }
            }
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              reportSarvamTelemetry({
                apiName: 'Saaras v4 WS VAD',
                model: 'saaras:v4',
                endpoint: '/speech-to-text/ws',
                latencyMs: 0,
                mode: 'live',
                summary: `Streaming WS VAD ready (${languageCode}, vad_signals=true)`,
              });
              resolve();
            }
            return;
          }
          if (msg.type === 'vad') {
            if (msg.event === 'speech_start') {
              callbacks.onSpeechStart?.();
            } else if (msg.event === 'speech_end') {
              callbacks.onSpeechEnd?.();
            }
            return;
          }
          if (msg.type === 'transcript' && typeof msg.text === 'string') {
            const text = msg.text.trim();
            if (!text) return;
            if (msg.isFinal) {
              this.finalSegments.push(text);
              this.latestTranscript = this.finalSegments.join(' ').trim();
              callbacks.onFinalTranscript?.(this.latestTranscript);
              if (this.speechEndResolver) {
                const r = this.speechEndResolver;
                this.speechEndResolver = null;
                r(this.latestTranscript);
              }
            } else {
              this.latestTranscript = [...this.finalSegments, text].join(' ').trim();
              callbacks.onPartialTranscript?.(this.latestTranscript);
            }
            return;
          }
          if (msg.type === 'error') {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              this.close();
              reject(new SarvamWsUnavailableError(msg.message || 'Sarvam WS relay error'));
            } else {
              callbacks.onError?.(msg.message || 'Sarvam streaming STT error');
            }
          }
        } catch {
          // ignore non-JSON frames
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          this.close();
          reject(new SarvamWsUnavailableError('Sarvam WebSocket relay not reachable.'));
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new SarvamWsUnavailableError('Sarvam WebSocket relay closed before ready.'));
        } else if (this.speechEndResolver) {
          const r = this.speechEndResolver;
          this.speechEndResolver = null;
          r(this.latestTranscript);
        }
      };
    });
  }

  sendWavChunk(base64Wav: string) {
    if (this.closed) return;
    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      // Queue up to 12 chunks (~3s) during WS connect so barge-in first words are never dropped
      if (this.pendingChunks.length < 12) {
        this.pendingChunks.push(base64Wav);
      }
      return;
    }
    this.ws.send(
      JSON.stringify({
        type: 'audio',
        data: base64Wav,
        sample_rate: 16000,
        encoding: 'audio/wav',
      }),
    );
  }

  async flushAndFinalize(waitMs = 1800): Promise<string> {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return this.latestTranscript;
    }
    this.ws.send(JSON.stringify({ type: 'flush' }));
    const transcript = await new Promise<string>((resolve) => {
      const timer = window.setTimeout(() => {
        this.speechEndResolver = null;
        resolve(this.latestTranscript);
      }, waitMs);
      this.speechEndResolver = (finalText) => {
        window.clearTimeout(timer);
        resolve(finalText || this.latestTranscript);
      };
    });
    this.close();
    return transcript.trim();
  }

  close() {
    this.closed = true;
    this.ready = false;
    this.pendingChunks = [];
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close(1000, 'Turn complete');
        }
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
