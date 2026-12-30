/**
 * What each plan may spend. Rupees are what Mempa pays its AI provider, tax included.
 * Free gets one taste that never refills; Plus and Pro refill on the first of the month.
 */
export const PLANS = {
  free: { trialRupees: 10, calls: 0 },
  plus: { monthRupees: 150, calls: 0 },
  pro: { monthRupees: 250, calls: 20 },
};
const ORDER = Object.keys(PLANS);

/** Finds a value for one email in a setting written as "name@example.com:value, other@example.com:value". */
export function settingFor(email, setting) {
  const wanted = String(email || '').trim().toLowerCase();
  if (!wanted) return null;
  for (const entry of String(setting || '').split(',')) {
    const at = entry.lastIndexOf(':');
    if (at > 0 && entry.slice(0, at).trim().toLowerCase() === wanted) return entry.slice(at + 1).trim() || null;
  }
  return null;
}

/** Until payments exist, paid plans are given by hand in MEMPA_PLANS. Anyone with their own allowance in MEMPA_MEMBER_RUPEES has everything. */
export function planOf(session) {
  if (!session || session.provider === 'demo') return 'free';
  const given = String(settingFor(session.email, process.env.MEMPA_PLANS) || '').toLowerCase();
  if (PLANS[given]) return given;
  return settingFor(session.email, process.env.MEMPA_MEMBER_RUPEES) === null ? 'free' : 'pro';
}

export const planAllows = (plan, needed) => ORDER.indexOf(plan) >= ORDER.indexOf(needed);
