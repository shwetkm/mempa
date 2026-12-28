import { reserveCredits } from './creditGuard.js';

const DEFAULT_BASE = 'https://api.sarvam.ai';
const DEFAULT_TTS_MODEL = 'bulbul:v4-flash';

export function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Sarvam-Api-Key, X-Sarvam-Tts-Model');
}

export function handlePreflight(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function getSarvamConfig(req) {
  const headerKey = typeof req.headers?.['x-sarvam-api-key'] === 'string'
    ? req.headers['x-sarvam-api-key'].trim()
    : '';
  const envKey = (process.env.SARVAM_API_KEY || '').trim();
  const apiKey = headerKey || envKey;

  const headerTtsModel = typeof req.headers?.['x-sarvam-tts-model'] === 'string'
    ? req.headers['x-sarvam-tts-model'].trim()
    : '';
  const ttsModel = headerTtsModel || (process.env.SARVAM_TTS_MODEL || DEFAULT_TTS_MODEL).trim();
  const baseUrl = (process.env.SARVAM_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');

  return {
    apiKey,
    hasKey: Boolean(apiKey),
    keySource: headerKey ? 'session-header' : envKey ? 'server-env' : 'none',
    ttsModel,
    baseUrl,
  };
}

export function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      return JSON.parse(req.body.toString('utf8'));
    } catch {
      return {};
    }
  }
  return {};
}

export async function sarvamFetchJson(url, options, apiKey, timeoutMs = 28_000) {
  const credit = await reserveCredits(url, options);
  if (credit.refused) {
    const data = { message: 'The daily limit is reached.' };
    return { ok: false, status: 429, latencyMs: 0, data, rawText: '' };
  }
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = new Headers(options.headers || {});
    headers.set('api-subscription-key', apiKey);
    const resp = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    const rawText = await resp.text();
    let data = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = { raw: rawText };
    }
    credit.settle(resp.ok, data);
    return {
      ok: resp.ok,
      status: resp.status,
      latencyMs,
      data,
      rawText,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function extractJsonObject(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) return null;
  const json = candidate.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(json);
  } catch {
    // The model sometimes forgets the comma between two lines. The rest of its answer is fine.
    try {
      return JSON.parse(json.replace(/(["\d\]}]|true|false|null)([ \t]*\r?\n\s*)(?="[^"\n]+"\s*:)/g, '$1,$2'));
    } catch {
      return null;
    }
  }
}

export function computeWordOverlap(sourceText, recallText) {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'about',
    'have', 'will', 'what', 'when', 'where', 'which', 'their', 'there', 'here',
    'hai', 'hain', 'aur', 'mein', 'woh', 'yeh', 'kar', 'karta', 'kiya', 'toh',
    'just', 'like', 'very', 'more', 'some', 'than', 'then', 'only', 'also', 'been',
  ]);
  const tokenize = (value) =>
    new Set(
      String(value || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stop.has(w)),
    );
  const src = tokenize(sourceText);
  const rec = tokenize(recallText);
  if (src.size === 0 || rec.size === 0) return { overlapRatio: 0, matchedWords: [], recallWords: rec.size };
  const matched = [...rec].filter((w) => src.has(w));
  const denominator = Math.min(Math.max(src.size * 0.22, 5), 18);
  return {
    overlapRatio: Math.min(1, matched.length / denominator),
    matchedWords: matched.slice(0, 8),
    recallWords: rec.size,
  };
}
