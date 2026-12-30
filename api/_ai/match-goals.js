import { withCredits } from '../_lib/creditGuard.js';
import { getSarvamConfig, handlePreflight, readJsonBody } from '../_lib/sarvamClient.js';
import { matchGoals } from '../_lib/goalMatch.js';

/** fits: null means "no live answer", and the app keeps matching on shared words. */
async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = readJsonBody(req);
  return res.status(200).json({ fits: await matchGoals(getSarvamConfig(req), body.goals, body.books) });
}

// Without it, goals are still matched by the words they share with a book.
export default withCredits(handler, { needs: 'plus', otherwise: { fits: null } });
