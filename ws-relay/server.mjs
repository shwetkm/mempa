import http from 'node:http';
import { attachSarvamSttWebSocketRelay } from './relayCore.mjs';

const PORT = Number(process.env.PORT || process.env.WS_RELAY_PORT || 8788);

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'mempa-sarvam-stt-ws-relay',
        hasApiKey: Boolean((process.env.SARVAM_API_KEY || '').trim()),
      }),
    );
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'Connect via WebSocket at /ws/sarvam-stt' }));
});

attachSarvamSttWebSocketRelay(server, { path: '/ws/sarvam-stt' });

server.listen(PORT, () => {
  console.log(`[mempa-ws-relay] Sarvam Saaras v4 STT WebSocket relay listening on :${PORT}/ws/sarvam-stt`);
});
