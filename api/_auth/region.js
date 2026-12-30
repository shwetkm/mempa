import { handlePreflight } from '../_lib/sarvamClient.js';

/** The language most people read at home, by Indian state. States without one Mempa speaks are left out. */
const STATES = {
  bn: ['WB', 'TR'],
  gu: ['GJ', 'DH', 'DN', 'DD'],
  hi: ['UP', 'BR', 'MP', 'RJ', 'HR', 'DL', 'JH', 'HP', 'CH', 'CG', 'CT', 'UK', 'UT'],
  kn: ['KA'],
  ml: ['KL', 'LD'],
  mr: ['MH'],
  od: ['OD', 'OR'],
  pa: ['PB'],
  ta: ['TN', 'PY'],
  te: ['AP', 'TS', 'TG'],
};

/**
 * GET /api/auth/region
 * Where the connection comes from, as read by Vercel: India or not, and a language to suggest for an Indian state. Nothing is kept.
 */
export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  const country = String(req.headers?.['x-vercel-ip-country'] || '').toUpperCase();
  const isIndia = country === 'IN';
  const state = String(req.headers?.['x-vercel-ip-country-region'] || '').toUpperCase();
  const lang = isIndia ? Object.keys(STATES).find((l) => STATES[l].includes(state)) : null;
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({ lang: lang || null, region: /^[A-Z]{2}$/.test(country) ? (isIndia ? 'in' : 'us') : null });
}
