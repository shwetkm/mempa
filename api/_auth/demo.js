import crypto from 'node:crypto';
import { handlePreflight, readJsonBody } from '../_lib/sarvamClient.js';
import { createSessionToken, getVerifiedSession, setSessionCookie } from '../_lib/authSession.js';

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * POST /api/auth/demo
 * Authenticates the demo account and mints a signed HttpOnly session cookie
 * isolated from all Google user accounts.
 */
export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = readJsonBody(req);
  // One-click visit from the homepage. Set MEMPA_GUEST_DEMO=off to require the username and password again.
  const asGuest = body.guest === true && process.env.MEMPA_GUEST_DEMO !== 'off';
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '').trim();

  // No built-in password: without both settings, only the one-click visit works.
  const expectedUser = (process.env.MEMPA_DEMO_USERNAME || '').trim().toLowerCase();
  const expectedPass = (process.env.MEMPA_DEMO_PASSWORD || '').trim();

  if (
    !asGuest &&
    (!expectedUser || !expectedPass || !username || !password || !safeEqual(username, expectedUser) || !safeEqual(password, expectedPass))
  ) {
    return res.status(401).json({ error: 'Invalid demo username or password.' });
  }

  const user = {
    sub: 'demo-reader',
    id: 'demo-reader',
    email: 'demo@mempa.online',
    name: asGuest ? 'Guest' : 'Demo reader',
    provider: 'demo',
    // Coming back keeps the same pass, so it does not start the day's allowance again.
    guest: getVerifiedSession(req)?.guest || crypto.randomUUID(),
  };

  const token = createSessionToken(user);
  setSessionCookie(res, token);

  return res.status(200).json({
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      provider: 'demo',
    },
  });
}
