import { handlePreflight, readJsonBody } from '../_lib/sarvamClient.js';
import {
  clearSessionCookie,
  createSessionToken,
  getVerifiedSession,
  isGuestOpen,
  setSessionCookie,
} from '../_lib/authSession.js';

const DEFAULT_MEMPA_GOOGLE_CLIENT_ID =
  '599889274149-qnpnvgrbqosih9m5sefbke8eh6ms45tp.apps.googleusercontent.com';

function getGoogleClientId() {
  return (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.VITE_GOOGLE_CLIENT_ID ||
    DEFAULT_MEMPA_GOOGLE_CLIENT_ID
  ).trim();
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  const googleClientId = getGoogleClientId();

  // GET /api/auth/google -> returns current verified session + public Google Client ID
  if (req.method === 'GET') {
    const session = getVerifiedSession(req);
    return res.status(200).json({
      authenticated: Boolean(session),
      googleClientId: googleClientId || null,
      configured: Boolean(googleClientId),
      guestOpen: isGuestOpen(),
      user: session
        ? {
            id: session.sub,
            email: session.email,
            name: session.name,
            picture: session.picture,
            provider: session.provider === 'demo' ? 'demo' : 'google',
          }
        : null,
    });
  }

  // DELETE /api/auth/google -> clears HttpOnly session cookie
  if (req.method === 'DELETE') {
    clearSessionCookie(res);
    return res.status(200).json({ authenticated: false, signedOut: true });
  }

  // POST /api/auth/google -> verifies Google ID Token server-side & mints signed HttpOnly cookie
  if (req.method === 'POST') {
    if (!googleClientId) {
      return res.status(503).json({
        error: 'GOOGLE_CLIENT_ID is not configured on the server.',
        configured: false,
      });
    }

    const body = readJsonBody(req);
    const credential = String(body.credential || '').trim();
    if (!credential) {
      return res.status(400).json({ error: 'Missing Google ID token credential.' });
    }

    try {
      const verifyUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`;
      const verifyRes = await fetch(verifyUrl);
      if (!verifyRes.ok) {
        return res.status(401).json({ error: 'Google ID token verification failed.' });
      }
      const info = await verifyRes.json();

      if (info.aud !== googleClientId) {
        return res.status(401).json({ error: 'Google token audience mismatch.' });
      }
      if (info.email_verified !== 'true' && info.email_verified !== true) {
        return res.status(401).json({ error: 'Google account email is not verified.' });
      }
      if (!info.sub || !info.email) {
        return res.status(401).json({ error: 'Incomplete Google account profile.' });
      }

      const user = {
        sub: String(info.sub),
        id: String(info.sub),
        email: String(info.email),
        name: String(info.name || info.email.split('@')[0]),
        picture: info.picture ? String(info.picture) : undefined,
        provider: 'google',
      };

      const token = createSessionToken(user);
      setSessionCookie(res, token);

      return res.status(200).json({
        authenticated: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          picture: user.picture,
          provider: 'google',
        },
      });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Could not verify Google sign-in right now.',
      });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
