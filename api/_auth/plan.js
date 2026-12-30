import { getVerifiedSession } from '../_lib/authSession.js';
import { planUse } from '../_lib/creditGuard.js';

/** GET: which plan someone is on, and how much of it is used. */
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const session = getVerifiedSession(req);
  if (!session) return res.status(401).json({ error: 'Please sign in first.' });
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json(await planUse(session));
}
