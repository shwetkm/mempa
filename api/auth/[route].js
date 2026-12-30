import demo from '../_auth/demo.js';
import google from '../_auth/google.js';
import plan from '../_auth/plan.js';
import region from '../_auth/region.js';

/** One function for the whole group: Vercel's Hobby plan allows 12 per deployment. */
const ROUTES = new Map([
  ['demo', demo],
  ['google', google],
  ['plan', plan],
  ['region', region],
]);

export default async function handler(req, res) {
  const raw = Array.isArray(req.query?.route) ? req.query.route[0] : req.query?.route;
  const run = ROUTES.get(String(raw || '').trim().toLowerCase());
  if (!run) return res.status(404).json({ error: 'Unknown API route.' });
  return run(req, res);
}
