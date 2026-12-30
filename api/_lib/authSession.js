import crypto from 'node:crypto';

const SESSION_COOKIE_NAME = 'mempa_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 14; // 14 days

function getSessionSecret() {
  const explicit = (process.env.AUTH_SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  if (clientId) {
    return crypto.createHash('sha256').update(`mempa-session:${clientId}`).digest('hex');
  }
  return 'mempa-local-dev-ephemeral-secret';
}

function base64UrlEncode(input) {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

function signPayload(payloadB64) {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function createSessionToken(user) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: String(user.sub || user.id),
    email: String(user.email || ''),
    name: String(user.name || 'Reader'),
    picture: user.picture ? String(user.picture) : undefined,
    provider: user.provider === 'demo' ? 'demo' : 'google',
    // Guests share one sample account, but each has their own daily allowance.
    guest: user.guest ? String(user.guest) : undefined,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC,
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;
  const expected = signPayload(payloadB64);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadB64));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed?.sub || !parsed?.exp || parsed.exp < nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const raw = String(req.headers?.cookie || '');
  const map = {};
  if (!raw) return map;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

/** Trying Mempa needs an account. Set MEMPA_GUEST_DEMO=on to let visitors in without one, for example while developing. */
export const isGuestOpen = () => process.env.MEMPA_GUEST_DEMO === 'on';
const isDemoOpen = () => isGuestOpen() || Boolean(process.env.MEMPA_DEMO_USERNAME && process.env.MEMPA_DEMO_PASSWORD);

export function getVerifiedSession(req) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  const session = verifySessionToken(token);
  // A pass from before accounts were needed no longer opens anything.
  return session?.provider === 'demo' && !isDemoOpen() ? null : session;
}

export function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SEC}`,
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
