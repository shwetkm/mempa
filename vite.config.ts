import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
// @ts-ignore - local ESM relay module
import { attachSarvamSttWebSocketRelay } from './ws-relay/relayCore.mjs';

function sarvamLocalApiPlugin(mode: string): Plugin {
  return {
    name: 'sarvam-local-api',
    configureServer(server) {
      const env = loadEnv(mode, process.cwd(), '');
      for (const [k, v] of Object.entries(env)) {
        if (!process.env[k] && v) process.env[k] = v;
      }

      if (server.httpServer) {
        attachSarvamSttWebSocketRelay(server.httpServer, { path: '/ws/stt' });
      }

      // The voice detector imports its runtime from /public at run time. Vite adds "?import" and then
      // refuses to serve it, so drop the query and let the file be served as is. Dev only.
      server.middlewares.use((req: IncomingMessage, _res: ServerResponse, next: () => void) => {
        if (req.url?.includes('/vad/') || req.url?.includes('/focus/')) req.url = req.url.split('?')[0];
        next();
      });

      // The live site has a schedule for this. Here, the dev server checks who is due a phone call.
      const calls = setInterval(async () => {
        try {
          const { callMode, placeDueCalls } = await import(pathToFileURL(path.resolve(process.cwd(), 'api/_lib/phoneCalls.js')).href);
          if (callMode() !== 'on') return;
          for (const c of await placeDueCalls()) console.log(`[phone call] ${c.kind}: ${c.status}`);
        } catch (err) {
          console.error('[phone call] check failed:', err instanceof Error ? err.message : err);
        }
      }, 30_000);
      server.httpServer?.on('close', () => clearInterval(calls));

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const urlObj = new URL(req.url || '/', 'http://localhost');
        if (!urlObj.pathname.startsWith('/api/')) {
          return next();
        }

        const relRoute = urlObj.pathname.replace(/^\/api\//, '').replace(/\/+$/, '');
        if (!/^[a-z0-9/-]+$/i.test(relRoute) || relRoute.includes('..') || relRoute.startsWith('_')) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'Unknown API route.' }));
          return;
        }

        try {
          // Grouped routes live in api/_ai, api/_auth and api/_calls, behind a [route].js file on Vercel.
          const grouped = path.resolve(process.cwd(), 'api', `_${relRoute}.js`);
          const filePath = existsSync(grouped) ? grouped : path.resolve(process.cwd(), 'api', `${relRoute}.js`);
          const mod = await import(`${pathToFileURL(filePath).href}?t=${Date.now()}`);
          const handler = mod.default;
          if (typeof handler !== 'function') {
            res.statusCode = 404;
            res.end(JSON.stringify({ error: 'Handler not found.' }));
            return;
          }

          // Collect body buffer & JSON if applicable
          const chunks: Buffer[] = [];
          await new Promise<void>((resolve, reject) => {
            req.on('data', (c: Buffer) => chunks.push(c));
            req.on('end', () => resolve());
            req.on('error', reject);
          });
          const rawBody = Buffer.concat(chunks);
          const contentType = String(req.headers['content-type'] || '');
          let parsedBody: unknown = undefined;
          if (rawBody.length > 0 && contentType.includes('application/json')) {
            try {
              parsedBody = JSON.parse(rawBody.toString('utf8'));
            } catch {
              parsedBody = {};
            }
          } else if (rawBody.length > 0) {
            parsedBody = rawBody;
          }

          const vercelReq = Object.assign(req, {
            query: Object.fromEntries(urlObj.searchParams.entries()),
            body: parsedBody,
            rawBody,
          });

          let statusCode = 200;
          const startedAt = Date.now();
          const vercelRes = Object.assign(res, {
            status(code: number) {
              statusCode = code;
              res.statusCode = code;
              return vercelRes;
            },
            json(payload: unknown) {
              if (!res.headersSent) {
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
              }
              if (relRoute.startsWith('ai/')) {
                const p = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
                const summary =
                  relRoute === 'ai/agent'
                    ? `mode=${p.mode} tools=${Array.isArray(p.toolCalls) ? p.toolCalls.map((t: { tool?: string }) => t.tool).join(',') || 'none' : 'none'} reply="${String(p.reply || '').slice(0, 90)}"`
                    : relRoute === 'ai/stt'
                      ? `mode=${p.mode} transcript="${String(p.transcript || '').slice(0, 90)}"`
                      : relRoute === 'ai/tts'
                        ? `mode=${p.mode} audioBytes=${typeof p.audioBase64 === 'string' ? p.audioBase64.length : 0}`
                        : `mode=${p.mode || 'ok'}`;
                console.log(`[api/${relRoute}] ${statusCode} ${Date.now() - startedAt}ms ${summary}${p.error ? ` err="${p.error}"` : ''}`);
              }
              res.end(JSON.stringify(payload));
              return vercelRes;
            },
            send(payload: string | Buffer) {
              res.end(payload);
              return vercelRes;
            },
          });

          await handler(vercelReq, vercelRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local API execution error',
            }),
          );
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), sarvamLocalApiPlugin(mode)],
  server: {
    port: 5175,
    strictPort: false,
  },
  worker: { format: 'es' },
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/pdfjs-dist')) return 'pdfjs';
          if (id.includes('node_modules/katex')) return 'katex';
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/lucide-react')) return 'icons';
          return undefined;
        },
      },
    },
  },
}));
