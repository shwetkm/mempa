import { getRegion } from './region';
import { useEffect, useState } from 'react';

export type PlanId = 'free' | 'plus' | 'pro';
export type PlanUse = { plan: PlanId; usedPct: number; calls: { used: number; of: number } | null };

export const CONTACT_EMAIL = 'mempa.online@gmail.com';
/** Nothing is sold yet, so joining writes an email. */
export const joinLink = (plan: string, price?: string) =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Join Mempa ${plan}`)}&body=${encodeURIComponent(`I would like to join Mempa ${plan}${price ? ` (${price})` : ''}. I am in ${getRegion() === 'us' ? 'the United States' : 'India'}. Please tell me when it opens.`)}`;

/** The reader's plan, asked for each time it is shown. Null while loading, or when it cannot be known. */
export function usePlanUse(): PlanUse | null {
  const [use, setUse] = useState<PlanUse | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetch('/api/auth/plan', { signal: stop.signal })
      .then((resp) => (resp.ok ? resp.json() : null))
      .then(setUse)
      .catch(() => undefined);
    return () => stop.abort();
  }, []);
  return use;
}
