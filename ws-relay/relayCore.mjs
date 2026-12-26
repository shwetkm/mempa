import { WebSocketServer, WebSocket } from 'ws';

const SARVAM_WS_BASE = 'wss://api.sarvam.ai/speech-to-text/ws';

function normalizeSarvamEvent(raw) {
  const out = [];
  if (!raw || typeof raw !== 'object') return out;

  const eventType = String(
    raw.type || raw.event || raw.vad_signal || raw.data?.signal_type || raw.data?.event || '',
  ).toLowerCase();

  if (
    eventType === 'speech_start' ||
    eventType === 'start_speech' ||
    raw.data?.signal_type === 'START_SPEECH'
  ) {
    out.push({ type: 'vad', event: 'speech_start' });
  } else if (
    eventType === 'speech_end' ||
    eventType === 'end_speech' ||
    raw.data?.signal_type === 'END_SPEECH'
  ) {
    out.push({ type: 'vad', event: 'speech_end' });
  }

  const transcript =
    raw.data?.transcript ??
    raw.transcript ??
    raw.text ??
    (typeof raw.data === 'string' ? raw.data : '');

  if (typeof transcript === 'string' && transcript.trim().length > 0) {
    const isPartial =
      eventType === 'partial' ||
      eventType === 'interim' ||
      raw.is_final === false ||
      raw.data?.is_final === false;
    out.push({
      type: 'transcript',
      text: transcript.trim(),
      isFinal: !isPartial,
      languageCode: raw.data?.language_code || raw.language_code || undefined,
    });
  }

  if (eventType === 'error' || raw.error) {
    out.push({
      type: 'error',
      message: String(raw.error?.message || raw.message || raw.error || 'Sarvam STT WebSocket error'),
    });
  }

  return out;
}

/**
 * Attaches a secure server-side WebSocket relay at `/ws/sarvam-stt` to any Node HTTP server
 * (Vite dev server OR standalone Cloud Run / Node production relay).
 * Keeps `SARVAM_API_KEY` strictly on the server — never exposed to browser clients.
 */
export function attachSarvamSttWebSocketRelay(httpServer, options = {}) {
  const relayPath = options.path || '/ws/sarvam-stt';
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      if (urlObj.pathname !== relayPath) return;

      wss.handleUpgrade(req, socket, head, (clientWs) => {
        wss.emit('connection', clientWs, req, urlObj);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs, _req, urlObj) => {
    const apiKey = (process.env.SARVAM_API_KEY || '').trim();
    if (!apiKey) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          code: 'NO_API_KEY',
          message: 'Server SARVAM_API_KEY is not configured for WebSocket STT relay.',
        }),
      );
      clientWs.close(1011, 'SARVAM_API_KEY missing');
      return;
    }

    const lang = urlObj.searchParams.get('language_code') || 'en-IN';
    const mode = urlObj.searchParams.get('mode') || 'codemix';
    const highVad = urlObj.searchParams.get('high_vad_sensitivity') === 'true' ? 'true' : 'false';
    const sampleRate = urlObj.searchParams.get('sample_rate') || '16000';

    const upstreamParams = new URLSearchParams({
      model: 'saaras:v4',
      'language-code': lang,
      language_code: lang,
      mode,
      sample_rate: sampleRate,
      vad_signals: 'true',
      high_vad_sensitivity: highVad,
    });

    const upstreamUrl = `${SARVAM_WS_BASE}?${upstreamParams.toString()}`;
    const upstreamWs = new WebSocket(upstreamUrl, {
      headers: {
        'Api-Subscription-Key': apiKey,
      },
    });

    const pendingQueue = [];
    let upstreamReady = false;

    const safeSendClient = (payload) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    upstreamWs.on('open', () => {
      upstreamReady = true;
      safeSendClient({
        type: 'ready',
        model: 'saaras:v4',
        vad: 'sarvam-ws',
        languageCode: lang,
      });
      while (pendingQueue.length > 0 && upstreamWs.readyState === WebSocket.OPEN) {
        upstreamWs.send(pendingQueue.shift());
      }
    });

    upstreamWs.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString('utf8'));
        const events = normalizeSarvamEvent(parsed);
        for (const ev of events) {
          safeSendClient(ev);
        }
      } catch {
        // ignore non-JSON frames
      }
    });

    upstreamWs.on('error', (err) => {
      safeSendClient({
        type: 'error',
        code: 'UPSTREAM_ERROR',
        message: err instanceof Error ? err.message : 'Sarvam WebSocket upstream error',
      });
    });

    upstreamWs.on('close', (code, reason) => {
      safeSendClient({
        type: 'closed',
        code,
        reason: reason ? reason.toString('utf8') : '',
      });
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close(1000, 'Upstream closed');
      }
    });

    clientWs.on('message', (msg) => {
      try {
        const parsed = JSON.parse(msg.toString('utf8'));
        let forward = null;
        if (parsed.type === 'audio' && typeof parsed.data === 'string') {
          forward = JSON.stringify({
            audio: {
              data: parsed.data,
              sample_rate: String(parsed.sample_rate || 16000),
              encoding: parsed.encoding || 'audio/wav',
            },
          });
        } else if (parsed.type === 'flush') {
          forward = JSON.stringify({ flush_signal: true });
        }
        if (!forward) return;

        if (upstreamReady && upstreamWs.readyState === WebSocket.OPEN) {
          upstreamWs.send(forward);
        } else if (pendingQueue.length < 24) {
          pendingQueue.push(forward);
        }
      } catch {
        // ignore malformed client messages
      }
    });

    const cleanup = () => {
      if (
        upstreamWs.readyState === WebSocket.OPEN ||
        upstreamWs.readyState === WebSocket.CONNECTING
      ) {
        upstreamWs.close(1000, 'Client disconnected');
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  return wss;
}
