import { readJsonBody } from '../_lib/sarvamClient.js';
import { callStore, isResultKey, readResult, wakeFor } from '../_lib/phoneCalls.js';

/** Sarvam reports here after each call. Only the outcome is kept, never the words that were said. */
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const userId = String(req.query?.u || '');
  if (!userId || !isResultKey(userId, req.query?.k)) return res.status(401).json({ error: 'Not allowed' });
  const store = await callStore();
  const row = store ? await store.get(userId) : null;
  const body = readJsonBody(req);
  // Ignore repeats and older calls, so a "later" is never booked twice.
  if (row?.lastStatus === 'ringing' && (!row.lastAttempt || row.lastAttempt === body?.attempt_id)) {
    await store.save(userId, readResult({ status: body.status, variables: body.final_agent_variables }, row.tries));
    await wakeFor(await store.get(userId));
  }
  return res.status(200).json({ ok: true });
}
